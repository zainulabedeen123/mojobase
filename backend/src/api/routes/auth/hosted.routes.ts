import { Router, Request, Response, NextFunction } from 'express';
import {
  ERROR_CODES,
  completeHostedSignInRequestSchema,
  type AuthRedirectResponse,
} from '@insforge/shared-schemas';
import { AuthService } from '@/services/auth/auth.service.js';
import { OAuthPKCEService } from '@/services/auth/oauth-pkce.service.js';
import { TokenManager } from '@/infra/security/token.manager.js';
import { AppError } from '@/utils/errors.js';
import { successResponse } from '@/utils/response.js';

const router = Router();

// POST /api/auth/hosted/complete - Hand a sign-in from the hosted pages to the app
// The hosted page trades the session it just obtained for a one-time code bound to the
// app's PKCE challenge, the same hand-off social sign-in uses. It asks for the refresh
// token, not the access token, so a leaked short-lived token can't mint a new session.
router.post('/complete', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const validationResult = completeHostedSignInRequestSchema.safeParse(req.body);
    if (!validationResult.success) {
      throw new AppError(
        validationResult.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join(', '),
        400,
        ERROR_CODES.INVALID_INPUT
      );
    }

    const { refreshToken, redirectTo, codeChallenge } = validationResult.data;
    await AuthService.getInstance().assertHostedRedirectUrl(redirectTo);

    const payload = TokenManager.getInstance().verifyRefreshToken(refreshToken);
    if (payload.sessionType !== 'user') {
      throw new AppError('Invalid refresh session type', 401, ERROR_CODES.AUTH_UNAUTHORIZED);
    }

    const url = new URL(redirectTo);
    url.searchParams.set(
      'insforge_code',
      OAuthPKCEService.getInstance().createCode({
        userId: payload.sub,
        codeChallenge,
        provider: 'email',
      })
    );

    const response: AuthRedirectResponse = { redirectTo: url.toString() };
    successResponse(res, response);
  } catch (error) {
    next(error);
  }
});

export default router;
