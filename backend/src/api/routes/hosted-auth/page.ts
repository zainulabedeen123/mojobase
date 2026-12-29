import type { GetPublicAuthConfigResponse } from '@insforge/shared-schemas';

export type HostedAuthView = 'sign-in' | 'sign-up' | 'reset-password' | 'magic-link' | 'signed-in';

export interface HostedAuthPageData {
  view: HostedAuthView;
  /** Where the sign-in is handed to. Null when the page is opened on its own (test mode). */
  target: { redirectUri: string; codeChallenge: string } | null;
  /** Set when the page can't be used as opened; replaces the form. */
  problem: { title: string; message: string } | null;
  config: GetPublicAuthConfigResponse;
  /** The project's public client key, which password sign-up requires. */
  anonKey: string | null;
}

const DEFAULT_BRAND_COLOR = '#18181b';

const TITLES: Record<HostedAuthView, string> = {
  'sign-in': 'Sign in',
  'sign-up': 'Create your account',
  'reset-password': 'Reset your password',
  'magic-link': 'Sign in',
  'signed-in': 'Signed in',
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** JSON that stays inert inside a <script> element, whatever strings it carries. */
function serializeForScript(value: unknown): string {
  return JSON.stringify(value).replace(
    /[<>&\u2028\u2029]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
}

/** Black or white, whichever reads better on the brand color (WCAG relative luminance). */
export function readableTextColor(hex: string): string {
  const [r, g, b] = [1, 3, 5]
    .map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.179 ? '#000000' : '#ffffff';
}

export function renderHostedAuthPage(data: HostedAuthPageData, nonce: string): string {
  const { appName, appLogoUrl, brandColor } = data.config;
  const brand = /^#[0-9a-f]{6}$/i.test(brandColor ?? '')
    ? (brandColor as string)
    : DEFAULT_BRAND_COLOR;
  const title = appName ? `${TITLES[data.view]} · ${appName}` : TITLES[data.view];
  const logo = appLogoUrl
    ? `<img class="logo" src="${escapeHtml(appLogoUrl)}" alt="${escapeHtml(appName ?? '')}">`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="/auth/assets/hosted-auth.css">
<style nonce="${nonce}">:root{--brand:${brand};--on-brand:${readableTextColor(brand)}}</style>
</head>
<body>
<main class="card">
${logo}
<div id="app" aria-live="polite"><noscript>Turn on JavaScript to sign in.</noscript></div>
</main>
<p class="footer">Secured by <a href="https://mojobase.dev" rel="noreferrer">Mojobase</a> · <a href="https://mojobase.dev/privacy" target="_blank" rel="noopener noreferrer">Privacy policy</a></p>
<script type="application/json" id="page-data">${serializeForScript(data)}</script>
<script src="/auth/assets/hosted-auth.js" defer></script>
</body>
</html>`;
}
