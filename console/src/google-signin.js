// "Sign in with Google" for every project through one platform-owned OAuth client,
// so project owners don't have to create their own in Google Cloud.
//
//   project backend --> GET <internal console>/auth/v1/shared/google   (start)
//   browser         --> Google --> <console>/api/auth/google/callback  (finish)
//                   --> https://<ref>.<domain>/api/auth/oauth/shared/callback/<state>
//
// The start call proves it comes from the project with a JWT signed by that project's
// JWT_SECRET. The answer carries the Google identity in a JWT signed with the same
// secret and tied to the one login attempt (flow_id), so no other project and no
// browser can forge or replay it.
import crypto from 'node:crypto';
import { config } from './config.js';
import { projects } from './store.js';
import { projectHost } from './project-stack.js';

const FLOW_TTL_MS = 10 * 60_000;
const MAX_FLOWS = 10_000;
const CALLBACK_PATH = '/api/auth/oauth/shared/callback/';

export class GoogleSignInError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export const googleSignInConfigured = () =>
  !!(config.googleSignIn.clientId && config.googleSignIn.clientSecret);
export const googleRedirectUri = () => `${config.consoleOrigin}/api/auth/google/callback`;

// state -> { ref, redirectUri, flowId, nonce, expiresAt }. In memory on purpose: a
// console restart only means that people who are mid sign-in have to start over.
const flows = new Map();

function rememberFlow(flow) {
  const now = Date.now();
  // Insertion order is expiry order, so everything stale sits at the front.
  for (const [state, f] of flows) {
    if (f.expiresAt > now && flows.size < MAX_FLOWS) break;
    flows.delete(state);
  }
  const state = crypto.randomBytes(32).toString('base64url');
  flows.set(state, { ...flow, expiresAt: now + FLOW_TTL_MS });
  return state;
}

function takeFlow(state) {
  const flow = typeof state === 'string' ? flows.get(state) : undefined;
  flows.delete(state);
  return flow && flow.expiresAt > Date.now() ? flow : null;
}

const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const hs256 = (data, secret) => crypto.createHmac('sha256', secret).update(data).digest();

function signJwt(payload, secret) {
  const data = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}`;
  return `${data}.${hs256(data, secret).toString('base64url')}`;
}

function decodePart(part) {
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

function verifyJwt(token, secret) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  if (decodePart(parts[0])?.alg !== 'HS256') return null;
  const expected = hs256(`${parts[0]}.${parts[1]}`, secret);
  const actual = Buffer.from(parts[2], 'base64url');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  const claims = decodePart(parts[1]);
  return claims && typeof claims.exp === 'number' && claims.exp * 1000 > Date.now() ? claims : null;
}

function isProjectCallback(ref, redirectUri) {
  try {
    const u = new URL(redirectUri);
    return u.origin === `https://${projectHost(ref)}` && u.pathname.startsWith(CALLBACK_PATH);
  } catch {
    return false;
  }
}

// Start: called by a project's backend. Returns the Google consent URL.
export function startGoogleSignIn(query) {
  if (!googleSignInConfigured())
    throw new GoogleSignInError('Google sign-in is not configured on this platform', 501);
  const ref = String(query.project_id || '');
  const project = projects.get(ref);
  const claims = project && verifyJwt(query.sign, project.secrets.jwtSecret);
  if (!claims || claims.sub !== ref)
    throw new GoogleSignInError('This request is not signed by the project', 401);
  const flowId = String(query.flow_id || '');
  if (!/^[0-9a-f]{64}$/.test(flowId)) throw new GoogleSignInError('Invalid flow_id');
  const redirectUri = String(query.redirect_uri || '');
  if (!isProjectCallback(ref, redirectUri)) throw new GoogleSignInError('Invalid redirect_uri');

  const nonce = crypto.randomBytes(16).toString('base64url');
  const state = rememberFlow({ ref, redirectUri, flowId, nonce });
  const u = new URL(config.googleSignIn.authUrl);
  u.search = new URLSearchParams({
    client_id: config.googleSignIn.clientId,
    redirect_uri: googleRedirectUri(),
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
    state,
    nonce,
  }).toString();
  return u.toString();
}

async function fetchIdentity(code, nonce) {
  const res = await fetch(config.googleSignIn.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.googleSignIn.clientId,
      client_secret: config.googleSignIn.clientSecret,
      code,
      grant_type: 'authorization_code',
      redirect_uri: googleRedirectUri(),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.id_token)
    throw new Error(`Google token exchange failed: ${body.error || `HTTP ${res.status}`}`);

  // The ID token came straight from Google over TLS, which OpenID Connect accepts in
  // place of checking its signature (Core 1.0, section 3.1.3.7).
  const claims = decodePart(String(body.id_token).split('.')[1]);
  if (
    !claims?.sub ||
    !['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss) ||
    claims.aud !== config.googleSignIn.clientId ||
    claims.nonce !== nonce ||
    !(claims.exp * 1000 > Date.now())
  )
    throw new Error('Google returned an ID token that is not for this sign-in');
  // Projects link Google users to existing accounts by email, so it must be proven.
  if (!claims.email || claims.email_verified !== true)
    throw new GoogleSignInError('Your Google account has no verified email address');
  return {
    providerId: claims.sub,
    email: claims.email,
    name: claims.name || '',
    avatar: claims.picture || '',
  };
}

// Finish: Google sent the browser back. Returns the project URL to redirect to.
export async function finishGoogleSignIn(query) {
  const flow = takeFlow(query.state);
  if (!flow)
    throw new GoogleSignInError('This sign-in has expired. Go back to the app and try again.');
  const back = new URL(flow.redirectUri);
  try {
    if (query.error || typeof query.code !== 'string')
      throw new GoogleSignInError(
        query.error === 'access_denied'
          ? 'Google sign-in was cancelled'
          : 'Google sign-in did not complete'
      );
    const identity = await fetchIdentity(query.code, flow.nonce);
    const project = projects.get(flow.ref);
    if (!project) throw new GoogleSignInError('This project no longer exists', 404);
    const now = Math.floor(Date.now() / 1000);
    const token = signJwt(
      {
        type: 'shared_oauth_identity',
        projectId: flow.ref,
        provider: 'google',
        sid: flow.flowId,
        identity,
        jti: crypto.randomUUID(),
        iat: now,
        exp: now + 120,
      },
      project.secrets.jwtSecret
    );
    back.searchParams.set('success', 'true');
    back.searchParams.set('token', token);
  } catch (e) {
    if (!(e instanceof GoogleSignInError))
      console.error(
        JSON.stringify({
          level: 'error',
          ref: flow.ref,
          msg: 'google sign-in failed',
          error: e.message,
        })
      );
    back.searchParams.set('success', 'false');
    back.searchParams.set(
      'error',
      e instanceof GoogleSignInError ? e.message : 'Google sign-in did not complete'
    );
  }
  return back.toString();
}
