import crypto from 'crypto';
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AuthService } from '@/services/auth/auth.service.js';
import { AuthConfigService } from '@/services/auth/auth-config.service.js';
import { SecretService } from '@/services/secrets/secret.service.js';
import { renderHostedAuthPage, type HostedAuthPageData, type HostedAuthView } from './page.js';
import { HOSTED_AUTH_SCRIPT } from './client-script.js';
import { HOSTED_AUTH_STYLES } from './styles.js';

/**
 * Hosted sign-in pages, served by every project at /auth/*.
 *
 * An app sends the browser to /auth/sign-in?redirect_uri=…&code_challenge=… and gets it
 * back at redirect_uri with a one-time insforge_code to exchange (PKCE), exactly like
 * social sign-in. Opened without parameters, the page signs in to itself so the project
 * owner can try it.
 */
const router = Router();
const authService = AuthService.getInstance();
const authConfigService = AuthConfigService.getInstance();

const targetSchema = z.object({
  redirect_uri: z.string().url(),
  code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

const sendAsset = (type: string, body: string) => (_req: Request, res: Response) => {
  res.set('Cache-Control', 'no-cache').type(type).send(body);
};

router.get('/assets/hosted-auth.js', sendAsset('application/javascript', HOSTED_AUTH_SCRIPT));
router.get('/assets/hosted-auth.css', sendAsset('text/css', HOSTED_AUTH_STYLES));

async function resolveTarget(
  query: Request['query']
): Promise<Pick<HostedAuthPageData, 'target' | 'problem'>> {
  if (query.redirect_uri === undefined && query.code_challenge === undefined) {
    return { target: null, problem: null };
  }

  const parsed = targetSchema.safeParse(query);
  if (!parsed.success) {
    return {
      target: null,
      problem: {
        title: 'This sign-in link is incomplete',
        message:
          'The app must open this page with a redirect_uri and a PKCE code_challenge. The Mojobase SDK adds both when you call auth.redirectToSignIn().',
      },
    };
  }

  const { redirect_uri: redirectUri, code_challenge: codeChallenge } = parsed.data;
  if (!(await authConfigService.validateHostedRedirectUrl(redirectUri))) {
    return {
      target: null,
      problem: {
        title: 'This app is not allowed to sign you in',
        message: `${redirectUri} is not one of this project's allowed redirect URLs. If this is your app, add it under Authentication > Settings in the Mojobase dashboard.`,
      },
    };
  }

  return { target: { redirectUri, codeChallenge }, problem: null };
}

const servePage =
  (view: HostedAuthView) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const [config, { target, problem }, anonKey] = await Promise.all([
        authService.getPublicMetadata(),
        resolveTarget(req.query),
        SecretService.getInstance().getSecretByKey('ANON_KEY'),
      ]);

      const nonce = crypto.randomBytes(16).toString('base64');
      res
        .status(problem ? 400 : 200)
        .set({
          'Content-Security-Policy': [
            "default-src 'none'",
            "script-src 'self'",
            `style-src 'self' 'nonce-${nonce}'`,
            "img-src 'self' https: data:",
            "connect-src 'self'",
            "base-uri 'none'",
            "form-action 'none'",
            "frame-ancestors 'none'",
          ].join('; '),
          'X-Frame-Options': 'DENY',
          'X-Content-Type-Options': 'nosniff',
          // Tokens and codes travel in these URLs; keep them out of Referer headers.
          'Referrer-Policy': 'no-referrer',
          'Cache-Control': 'no-store',
        })
        .type('html')
        .send(renderHostedAuthPage({ view, target, problem, config, anonKey }, nonce));
    } catch (error) {
      next(error);
    }
  };

router.get('/sign-in', servePage('sign-in'));
router.get('/sign-up', servePage('sign-up'));
router.get('/reset-password', servePage('reset-password'));
router.get('/magic-link', servePage('magic-link'));
router.get('/signed-in', servePage('signed-in'));

export default router;
