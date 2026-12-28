/**
 * Hosted pages and magic links deliver sign-ins to a URL that anyone can put in a link, so
 * unlike the older flows they must never fall back to "any URL" when no allowlist exists.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockPool } = vi.hoisted(() => ({ mockPool: { query: vi.fn() } }));

vi.mock('../../src/infra/database/database.manager', () => ({
  DatabaseManager: { getInstance: () => ({ getPool: () => mockPool }) },
}));
vi.mock('../../src/utils/logger', () => ({
  default: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import { AuthConfigService } from '../../src/services/auth/auth-config.service';
import { isHostedAuthUrl } from '../../src/services/auth/hosted-auth-urls';
import { getSharedOAuthProviders } from '../../src/utils/environment';

const service = AuthConfigService.getInstance();
const allow = (urls: string[]) =>
  mockPool.query.mockResolvedValue({ rows: [{ allowedRedirectUrls: urls }] });

beforeEach(() => {
  vi.stubEnv('API_BASE_URL', 'https://ref.mojobase.dev');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('validateHostedRedirectUrl', () => {
  it('refuses external URLs while no allowlist is configured', async () => {
    allow([]);
    expect(await service.validateHostedRedirectUrl('https://evil.example/')).toBe(false);
  });

  it.each([
    'http://localhost:3000/x',
    'http://127.0.0.1:5173/',
    'https://ref.mojobase.dev/auth/signed-in',
  ])('always accepts %s', async (url) => {
    allow([]);
    expect(await service.validateHostedRedirectUrl(url)).toBe(true);
  });

  it('follows the allowlist once there is one', async () => {
    allow(['https://app.example/**']);
    expect(await service.validateHostedRedirectUrl('https://app.example/home')).toBe(true);
    expect(await service.validateHostedRedirectUrl('https://evil.example/home')).toBe(false);
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', 'https://localhost.evil.example/', 'nope'])(
    'refuses %s',
    async (url) => {
      allow([]);
      expect(await service.validateHostedRedirectUrl(url)).toBe(false);
    }
  );
});

describe('isHostedAuthUrl', () => {
  it('matches only the hosted pages on this origin', () => {
    expect(isHostedAuthUrl('https://ref.mojobase.dev/auth/sign-in?a=b')).toBe(true);
    expect(isHostedAuthUrl('https://ref.mojobase.dev/api/anything')).toBe(false);
    expect(isHostedAuthUrl('https://ref.mojobase.dev.evil.example/auth/sign-in')).toBe(false);
    expect(isHostedAuthUrl('http://ref.mojobase.dev/auth/sign-in')).toBe(false);
  });
});

describe('getSharedOAuthProviders', () => {
  it('lists only known providers from SHARED_OAUTH_PROVIDERS', () => {
    vi.stubEnv('AWS_INSTANCE_PROFILE_NAME', '');
    vi.stubEnv('SHARED_OAUTH_PROVIDERS', ' Google, nope');
    expect(getSharedOAuthProviders()).toEqual(['google']);
    vi.stubEnv('SHARED_OAUTH_PROVIDERS', '');
    expect(getSharedOAuthProviders()).toEqual([]);
  });
});
