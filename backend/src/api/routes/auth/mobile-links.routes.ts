import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { verifyAdmin } from '@/api/middlewares/auth.js';
import { AuthConfigService } from '@/services/auth/auth-config.service.js';
import {
  androidAssociation,
  appleAssociation,
  callbackPath,
  mobileCallback,
  mobileLinksSchema,
} from '@/services/auth/mobile-links.js';

const config = AuthConfigService.getInstance();
const update = z.object({ previous: mobileLinksSchema, next: mobileLinksSchema }).strict();
export const mobileAdmin = Router();
mobileAdmin.get('/', verifyAdmin, async (_req, res, next) => {
  try {
    res
      .set('Cache-Control', 'no-store')
      .json({ links: await config.getMobileLinks(), callback: mobileCallback() });
  } catch (error) {
    next(error);
  }
});

mobileAdmin.put('/', verifyAdmin, async (req, res, next) => {
  try {
    const parsed = update.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'INVALID_INPUT', message: parsed.error.issues[0].message });
      return;
    }
    const { previous, next: links } = parsed.data;
    if ((links.android || links.ios) && !mobileCallback().startsWith('https://')) {
      res.status(400).json({
        error: 'INVALID_INPUT',
        message: 'Configure an HTTPS project URL before enabling mobile links.',
      });
      return;
    }
    if (!(await config.updateMobileLinks(previous, links))) {
      res
        .status(409)
        .json({ error: 'CONFLICT', message: 'Mobile settings changed. Reload before editing.' });
      return;
    }
    res.set('Cache-Control', 'no-store').json({ links, callback: mobileCallback() });
  } catch (error) {
    next(error);
  }
});

export const mobilePublic = Router({ caseSensitive: true, strict: true });
for (const path of ['/.well-known/assetlinks.json', '/.well-known/apple-app-site-association']) {
  mobilePublic.get(path, async (_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    try {
      const { android, ios } = await config.getMobileLinks();
      const file = path.endsWith('.json')
        ? android && androidAssociation(android)
        : ios && appleAssociation(ios);
      if (!file) {
        res.status(404).json({ message: 'No app registered for this platform.' });
        return;
      }
      res.json(file);
    } catch (error) {
      next(error);
    }
  });
}

// Normally the OS handles the link. Never reflect the code, load remote assets,
// or redirect to an unverified scheme when the browser handles it instead.
mobilePublic.get(callbackPath, async (_req, res, next) => {
  const nonce = randomBytes(16).toString('base64');
  res.set({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy':
      "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; script-src 'nonce-" +
      nonce +
      "'; style-src 'nonce-" +
      nonce +
      "'",
  });
  try {
    const links = await config.getMobileLinks();
    if (!links.android && !links.ios) {
      res.status(404).type('text').send('Mobile sign-in is not enabled.');
      return;
    }
    res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Return to your app · Mojobase</title>
<script nonce="${nonce}">history.replaceState(null,'',location.pathname)</script>
<style nonce="${nonce}">body{font:17px/1.55 system-ui;background:#11111b;color:#f7f7fc;max-width:26rem;margin:14vh auto;padding:24px}small{color:#c4b5fd}h1{line-height:1.2}p{color:#d1d1df}</style></head>
<body><main><small>MOJOBASE</small><h1>Return to your app</h1>
<p>This browser could not open the app. Close this tab and start sign-in again from the installed app.</p>
<p>If this keeps happening, check that the app can open supported links. Do not share this URL.</p></main></body></html>`);
  } catch (error) {
    next(error);
  }
});
