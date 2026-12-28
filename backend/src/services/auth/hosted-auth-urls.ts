import { getApiBaseUrl } from '@/utils/environment.js';

/**
 * Hosted pages that may appear as a redirect target of our own flows: verification and
 * reset links return to the first two, test sign-ins end on the last.
 */
const HOSTED_REDIRECT_PATHS = ['/auth/sign-in', '/auth/reset-password', '/auth/signed-in'];

const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

function parseUrl(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

export function isHostedAuthUrl(url: string): boolean {
  const target = parseUrl(url);
  const base = parseUrl(getApiBaseUrl());
  return (
    !!target &&
    !!base &&
    target.origin === base.origin &&
    HOSTED_REDIRECT_PATHS.includes(target.pathname)
  );
}

export function isLoopbackUrl(url: string): boolean {
  const target = parseUrl(url);
  return (
    !!target &&
    (target.protocol === 'http:' || target.protocol === 'https:') &&
    LOOPBACK_HOSTS.includes(target.hostname)
  );
}
