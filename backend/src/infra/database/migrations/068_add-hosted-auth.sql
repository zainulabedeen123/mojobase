-- Migration 068: Hosted sign-in pages and magic-link sign-in.
--
-- 1. Per-method switches for email sign-in, all on by default so existing projects
--    keep accepting passwords and one-time codes.
-- 2. Branding for the hosted pages at /auth/sign-in and /auth/sign-up.
-- 3. The PKCE challenge of the browser that asked for a magic link. Following the link
--    yields a one-time code that only that browser can exchange for a session.

ALTER TABLE auth.config
  ADD COLUMN IF NOT EXISTS password_sign_in_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS email_code_sign_in_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS magic_link_sign_in_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS app_name TEXT,
  ADD COLUMN IF NOT EXISTS app_logo_url TEXT,
  ADD COLUMN IF NOT EXISTS brand_color TEXT;

ALTER TABLE auth.email_otps
  ADD COLUMN IF NOT EXISTS code_challenge TEXT;

INSERT INTO email.templates (template_type, subject, body_html)
VALUES (
  'sign-in-link',
  'Your sign-in link',
  '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,sans-serif;max-width:600px;margin:0 auto;padding:40px 20px;color:#1a1a1a;"><div style="text-align:center;padding:32px;background:#f9fafb;border-radius:12px;border:1px solid #e5e7eb;"><h2 style="margin:0 0 8px;font-size:20px;font-weight:600;">Sign in to your account</h2><p style="margin:0 0 24px;color:#6b7280;font-size:14px;">Click the button below to sign in. Open it in the same browser you started from.</p><a href="{{ link }}" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 32px;border-radius:8px;margin-bottom:24px;">Sign in</a><p style="margin:0;color:#9ca3af;font-size:12px;">This link works once and expires in 15 minutes. If you didn''t ask for it, you can ignore this email.</p></div></body></html>'
)
ON CONFLICT (template_type) DO NOTHING;
