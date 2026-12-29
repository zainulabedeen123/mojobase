import { createHash } from 'node:crypto';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createClient } from './index';
import { mobileAuth } from './mobile';

const baseUrl = 'https://example.mojobase.dev';
const user = { id: 'qa-user', email: 'user@example.org' };
const code = 'af'.repeat(32);
const link = baseUrl + '/auth/mobile/callback?insforge_code=' + code;
const session = { user, accessToken: 'access', refreshToken: 'refresh' };

function setup(values = new Map<string, string>(), origin = baseUrl) {
  const storage = {
    getItem: vi.fn(async (k: string) => values.get(k) ?? null),
    setItem: vi.fn(async (k: string, v: string) => {
      values.set(k, v);
    }),
    removeItem: vi.fn(async (k: string) => {
      values.delete(k);
    }),
  };
  const openURL = vi.fn(async (_url: string) => undefined);
  const fetch = vi.fn(async (url: RequestInfo | URL, _init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    if (path === '/api/auth/oauth/google') {
      return Response.json({ authUrl: 'https://accounts.google.com/o/oauth2/v2/auth' });
    }
    if (path === '/api/auth/sessions/current') {
      return Response.json({ user });
    }
    return Response.json(session);
  });
  const client = createClient({
    baseUrl: origin,
    anonKey: 'anon',
    fetch,
    isServerMode: true,
    retryCount: 0,
  });
  const mobile = mobileAuth(client, { storage, openURL });
  return { mobile, storage, openURL, client, fetch, values };
}

beforeEach(async () => {
  vi.stubGlobal('crypto', (await import('node:crypto')).webcrypto);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('verified Google handoff', () => {
  it('uses the S256 verifier after a cold start and only exchanges once', async () => {
    const a = setup();
    await a.mobile.signInWithGoogle();
    const start = new URL(String(a.fetch.mock.calls[0][0]));
    expect(start.searchParams.get('redirect_uri')).toBe(a.mobile.callbackURL);
    expect(a.openURL).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth');
    const b = setup(a.values);
    expect(await Promise.all([b.mobile.handleURL(link), b.mobile.handleURL(link)])).toEqual([
      user,
      null,
    ]);
    expect(b.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = b.fetch.mock.calls[0];
    expect(url).toBe(baseUrl + '/api/auth/oauth/exchange?client_type=mobile');
    const payload = JSON.parse(String(init?.body));
    expect(payload.code).toBe(code);
    expect(payload.code_verifier).toMatch(/^[\w-]{43}$/);
    expect(start.href).not.toContain(payload.code_verifier);
    expect(createHash('sha256').update(payload.code_verifier).digest('base64url')).toBe(
      start.searchParams.get('code_challenge')
    );
    expect([...b.values.values()]).toEqual(['refresh']);
    expect((await b.client.auth.getCurrentUser()).data.user).toEqual(user);
    expect(b.fetch.mock.calls[1][1]?.headers).toMatchObject({ Authorization: 'Bearer access' });
  });

  it('accepts native crypto without browser crypto', async () => {
    const a = setup();
    vi.stubGlobal('crypto', undefined);
    const custom = mobileAuth(a.client, {
      storage: a.storage,
      openURL: a.openURL,
      crypto: {
        randomBytes: async (n) => new Uint8Array(n).fill(255),
        sha256: async (v) => createHash('sha256').update(v).digest(),
      },
    });
    await custom.signInWithGoogle();
    expect(await custom.handleURL(link)).toEqual(user);
  });

  it.each([
    link.replace('https', 'http'),
    link.replace('example.', 'another.'),
    link.replace('/callback', '/callback/'),
    link.replace('example.', 'evil@style.'),
    link + '#fragment',
    link + '&insforge_code=' + code,
    link.slice(0, -1),
    link.replace('callback', 'other/../callback'),
  ])('ignores malformed links %s', async (url) => {
    const a = setup();
    await a.mobile.signInWithGoogle();
    expect(await a.mobile.handleURL(url)).toBeNull();
    expect(a.fetch).toHaveBeenCalledTimes(1);
    expect(a.values.size).toBe(1);
  });

  it('isolates projects, expires stale attempts and handles denial', async () => {
    vi.useFakeTimers();
    const a = setup();
    await a.mobile.signInWithGoogle();
    const b = setup(a.values, 'https://other.mojobase.dev');
    expect(await b.mobile.handleURL(link.replace('example.', 'other.'))).toBeNull();
    vi.advanceTimersByTime(16 * 60000);
    await expect(a.mobile.handleURL(link)).rejects.toThrow('expired');
    await a.mobile.signInWithGoogle();
    await expect(a.mobile.handleURL(link + '&error=denied')).rejects.toThrow('cancelled');
    expect(a.values.size).toBe(0);
    await a.mobile.signInWithGoogle();
    await a.mobile.cancel();
    expect(await a.mobile.handleURL(link)).toBeNull();
  });

  it('rejects unsafe origins, browser clients and untrusted authorization URLs', async () => {
    expect(() => setup(undefined, 'http://example.org')).toThrow('HTTPS');
    const a = setup();
    expect(() => mobileAuth(createClient({ baseUrl }), a)).toThrow('isServerMode');
    a.fetch.mockResolvedValueOnce(
      Response.json({ authUrl: 'https://accounts.google.com.evil.example/' })
    );
    await expect(a.mobile.signInWithGoogle()).rejects.toThrow('origin');
    expect(a.openURL).not.toHaveBeenCalled();
  });

  it('cleans up when browser launch or secure storage fails', async () => {
    const a = setup();
    a.openURL.mockRejectedValueOnce(Error('cannot open'));
    await expect(a.mobile.signInWithGoogle()).rejects.toThrow('cannot open');
    expect(a.values.size).toBe(0);
    await a.mobile.signInWithGoogle();
    a.storage.setItem.mockRejectedValueOnce(Error('locked'));
    await expect(a.mobile.handleURL(link)).rejects.toThrow('locked');
    expect(a.values.size).toBe(0);
    expect((await a.client.auth.getCurrentUser()).data.user).toBeNull();
  });

  it('rotates refresh tokens before expiry and clears on sign-out', async () => {
    vi.useFakeTimers();
    const a = setup();
    await a.mobile.signInWithGoogle();
    const exp = Math.floor(Date.now() / 1000) + 120;
    a.fetch.mockResolvedValueOnce(
      Response.json({ ...session, accessToken: 'a.' + btoa(JSON.stringify({ exp })) + '.c' })
    );
    await a.mobile.handleURL(link);
    a.fetch.mockResolvedValueOnce(Response.json({ ...session, refreshToken: 'rotated' }));
    await vi.advanceTimersByTimeAsync(61000);
    expect(a.fetch.mock.calls[2][0]).toBe(baseUrl + '/api/auth/refresh?client_type=mobile');
    expect([...a.values.values()]).toEqual(['rotated']);
    const b = setup(a.values);
    await b.mobile.restoreSession();
    expect(JSON.parse(String(b.fetch.mock.calls[0][1]?.body))).toEqual({ refreshToken: 'rotated' });
    await b.mobile.signOut();
    expect(b.values.size).toBe(0);
    expect(await b.mobile.restoreSession()).toBeNull();
  });

  it('keeps credentials on network failure but drops rejected refresh tokens', async () => {
    const a = setup();
    await a.mobile.signInWithGoogle();
    await a.mobile.handleURL(link);
    a.fetch.mockRejectedValueOnce(Error('network'));
    await expect(a.mobile.restoreSession()).rejects.toThrow();
    expect(a.values.size).toBe(1);
    a.fetch.mockResolvedValueOnce(
      Response.json({ error: 'AUTH_UNAUTHORIZED', message: 'Expired' }, { status: 401 })
    );
    await expect(a.mobile.restoreSession()).rejects.toThrow();
    expect(a.values.size).toBe(0);
  });
});
