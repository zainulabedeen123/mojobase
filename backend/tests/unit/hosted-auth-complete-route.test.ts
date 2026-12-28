import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';

const mocks = vi.hoisted(() => ({
  assertHostedRedirectUrl: vi.fn(),
  verifyRefreshToken: vi.fn(),
  createCode: vi.fn(),
}));

vi.mock('@/services/auth/auth.service.js', () => ({
  AuthService: {
    getInstance: () => ({ assertHostedRedirectUrl: mocks.assertHostedRedirectUrl }),
  },
}));
vi.mock('@/services/auth/oauth-pkce.service.js', () => ({
  OAuthPKCEService: { getInstance: () => ({ createCode: mocks.createCode }) },
}));
vi.mock('@/infra/security/token.manager.js', () => ({
  TokenManager: { getInstance: () => ({ verifyRefreshToken: mocks.verifyRefreshToken }) },
}));

import router from '../../src/api/routes/auth/hosted.routes';
import { AppError } from '../../src/utils/errors';

const BODY = {
  refreshToken: 'refresh',
  redirectTo: 'https://app.example/home?tab=1',
  codeChallenge: 'c'.repeat(43),
};

function complete(body: unknown): Promise<{ body?: unknown; error?: AppError }> {
  return new Promise((resolve) => {
    const req = { url: '/complete', method: 'POST', headers: {}, query: {}, body };
    const res: Record<string, unknown> = { json: (data: unknown) => resolve({ body: data }) };
    res.status = () => res;
    router(
      req as unknown as Request,
      res as unknown as Response,
      ((error: AppError) => resolve({ error })) as NextFunction
    );
  });
}

describe('POST /api/auth/hosted/complete', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.verifyRefreshToken.mockReturnValue({ sub: 'user-1', sessionType: 'user' });
    mocks.createCode.mockReturnValue('one-time');
  });

  it('returns the app URL with a code bound to its PKCE challenge', async () => {
    const { body } = await complete(BODY);

    expect(body).toEqual({ redirectTo: 'https://app.example/home?tab=1&insforge_code=one-time' });
    expect(mocks.createCode).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', codeChallenge: BODY.codeChallenge })
    );
  });

  it('mints nothing for a URL that is not allowed', async () => {
    mocks.assertHostedRedirectUrl.mockRejectedValue(new AppError('no', 400, 'INVALID_INPUT'));

    expect((await complete(BODY)).error?.statusCode).toBe(400);
    expect(mocks.createCode).not.toHaveBeenCalled();
  });

  it('refuses an admin session', async () => {
    mocks.verifyRefreshToken.mockReturnValue({ sub: 'admin', sessionType: 'admin' });

    expect((await complete(BODY)).error?.statusCode).toBe(401);
    expect(mocks.createCode).not.toHaveBeenCalled();
  });

  it('refuses a malformed challenge', async () => {
    expect((await complete({ ...BODY, codeChallenge: 'short' })).error?.statusCode).toBe(400);
  });
});
