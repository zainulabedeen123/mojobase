import type { InsForgeClient } from './client';
import type { AuthRefreshResponse } from './types';
import { getJwtExpiration } from './lib/jwt';

export interface MobileOptions {
  /** Use Keychain or Keystore-backed storage, never unencrypted preferences. */
  storage: {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
    removeItem(key: string): Promise<void>;
  };
  /** Resolve when the system browser has opened, not when the user returns. */
  openURL(url: string): Promise<unknown>;
  /** Supply native crypto when the runtime does not implement Web Crypto. */
  crypto?: {
    randomBytes(length: number): Promise<Uint8Array>;
    sha256(ascii: string): Promise<Uint8Array>;
  };
  onRefreshError?: (error: unknown) => void;
}

// Do not depend on Buffer, btoa or TextEncoder in a native runtime.
function encode(bytes: Uint8Array) {
  if (bytes.length !== 32) {
    throw new Error('Expected 32 bytes from the crypto adapter');
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let bits = 0,
    count = 0,
    result = '';
  for (const byte of bytes) {
    bits = (bits << 8) | byte;
    count += 8;
    while (count >= 6) {
      count -= 6;
      result += alphabet[(bits >>> count) & 63];
    }
  }
  if (count) {
    result += alphabet[(bits << (6 - count)) & 63];
  }
  return result;
}

const webCrypto = {
  async randomBytes(length: number) {
    return globalThis.crypto.getRandomValues(new Uint8Array(length));
  },
  async sha256(ascii: string) {
    const bytes = Uint8Array.from([...ascii], (c) => c.charCodeAt(0));
    return new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
  },
};

export interface MobileAuth {
  readonly callbackURL: string;
  signInWithGoogle(): Promise<void>;
  handleURL(url: string): Promise<AuthRefreshResponse['user'] | null>;
  restoreSession(): Promise<AuthRefreshResponse['user'] | null>;
  refreshSession(): Promise<AuthRefreshResponse['user'] | null>;
  cancel(): Promise<void>;
  signOut(): Promise<void>;
  stopAutoRefresh(): void;
}

/** Create one helper per project and keep it for the lifetime of the app. */
export function mobileAuth(client: InsForgeClient, options: MobileOptions): MobileAuth {
  const http = client.getHttpClient();
  const project = new URL(http.baseUrl);
  if (
    project.protocol !== 'https:' ||
    project.port ||
    project.username ||
    project.password ||
    project.pathname !== '/' ||
    project.search ||
    project.hash ||
    !client.auth.isServerMode()
  ) {
    throw new Error('Use a dedicated HTTPS project origin and isServerMode: true');
  }
  const callbackURL = project.origin + '/auth/mobile/callback';
  const prefix = 'mojobase.' + project.hostname;
  const pending = prefix + '.google';
  const refreshKey = prefix + '.refresh';
  const { storage, crypto = webCrypto } = options;
  const control = { skipAuthRefresh: true, credentials: 'omit', redirect: 'error' } as const;
  let timer: ReturnType<typeof setTimeout> | undefined;

  // Cold-start delivery and the running app's URL listener can receive the same link.
  let tail = Promise.resolve();
  function serial<T>(work: () => Promise<T>): Promise<T> {
    const result = tail.then(work);
    tail = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }

  function stopAutoRefresh() {
    clearTimeout(timer);
    timer = undefined;
  }

  async function clearSession() {
    stopAutoRefresh();
    client.setAccessToken(null);
    http.setRefreshToken(null);
    await storage.removeItem(refreshKey);
  }

  async function save(
    session: AuthRefreshResponse,
    refreshed: boolean
  ): Promise<AuthRefreshResponse['user']> {
    if (!session?.user?.id || !session.accessToken || !session.refreshToken) {
      throw new Error('Incomplete mobile session');
    }
    try {
      await storage.setItem(refreshKey, session.refreshToken);
    } catch (error) {
      await clearSession();
      throw error;
    }
    stopAutoRefresh();
    client.setAccessToken(session.accessToken, refreshed ? 'tokenRefreshed' : 'signedIn');
    const expiry = getJwtExpiration(session.accessToken);
    if (expiry) {
      const delay = Math.min(2147483647, Math.max(10000, expiry.getTime() - Date.now() - 60000));
      timer = setTimeout(() => {
        void restoreSession().catch((error) => options.onRefreshError?.(error));
      }, delay);
    }
    return session.user;
  }

  function restoreSession() {
    return serial(async () => {
      const refreshToken = await storage.getItem(refreshKey);
      if (!refreshToken) {
        return null;
      }
      try {
        const session = await http.post<AuthRefreshResponse>(
          '/api/auth/refresh?client_type=mobile',
          { refreshToken },
          control
        );
        return await save(session, true);
      } catch (error) {
        const status = (error as { statusCode?: number })?.statusCode;
        if (status === 401 || status === 403) {
          await clearSession();
        }
        throw error;
      }
    });
  }

  function signInWithGoogle() {
    return serial(async () => {
      await storage.removeItem(pending);
      const verifier = encode(await crypto.randomBytes(32));
      const challenge = encode(await crypto.sha256(verifier));
      const { authUrl } = await http.get<{ authUrl: string }>('/api/auth/oauth/google', {
        ...control,
        params: { redirect_uri: callbackURL, code_challenge: challenge },
      });
      const provider = new URL(authUrl);
      if (
        provider.origin !== 'https://accounts.google.com' ||
        provider.username ||
        provider.password
      ) {
        throw new Error('Unexpected Google authorization origin');
      }
      await storage.setItem(pending, JSON.stringify({ verifier, created: Date.now() }));
      try {
        await options.openURL(provider.href);
      } catch (error) {
        await storage.removeItem(pending);
        throw error;
      }
    });
  }

  /** Returns null for unrelated links or deliveries without a pending attempt. */
  function handleURL(url: string) {
    return serial(async () => {
      if (!url.startsWith(callbackURL + '?') || /[#\r\n\t]/.test(url)) {
        return null;
      }
      const params = new URL(url).searchParams;
      const codes = params.getAll('insforge_code');
      if (!params.has('error') && (codes.length !== 1 || !/^[a-fA-F0-9]{64}$/.test(codes[0]))) {
        return null;
      }
      const raw = await storage.getItem(pending);
      if (!raw) {
        return null;
      }
      await storage.removeItem(pending);
      if (params.has('error')) {
        throw new Error('Google sign-in cancelled or denied');
      }
      const { verifier, created } = JSON.parse(raw);
      const age = Date.now() - created;
      if (
        !Number.isFinite(created) ||
        age < 0 ||
        age > 15 * 60000 ||
        typeof verifier !== 'string' ||
        !/^[\w-]{43}$/.test(verifier)
      ) {
        throw new Error('Sign-in expired. Start a new attempt.');
      }
      const session = await http.post<AuthRefreshResponse>(
        '/api/auth/oauth/exchange?client_type=mobile',
        { code: codes[0], code_verifier: verifier },
        control
      );
      return save(session, false);
    });
  }

  function signOut() {
    return serial(async () => {
      stopAutoRefresh();
      try {
        await client.auth.signOut();
      } finally {
        try {
          await storage.removeItem(pending);
        } finally {
          await clearSession();
        }
      }
    });
  }
  return {
    callbackURL,
    signInWithGoogle,
    handleURL,
    restoreSession,
    refreshSession: restoreSession,
    cancel: () => serial(() => storage.removeItem(pending)),
    signOut,
    stopAutoRefresh,
  };
}
