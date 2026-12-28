// "Sign in with Google" for project users through the platform's OAuth client: only the
// project itself can start it, only Google-verified emails come back, and each result is
// signed for one project and one login attempt.
import './helpers/env.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';

const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const sign = (claims, secret) => {
  const data = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}`;
  return `${data}.${crypto.createHmac('sha256', secret).update(data).digest('base64url')}`;
};
const inOneMinute = () => Math.floor(Date.now() / 1000) + 60;

let idToken; // claims Google answers with, on top of the valid defaults
let nonce;
const google = http.createServer((req, res) => {
  req.resume().on('end', () => {
    res.setHeader('content-type', 'application/json');
    const claims = {
      iss: 'https://accounts.google.com',
      aud: 'cid',
      sub: 'g-1',
      email: 'ada@example.com',
      email_verified: true,
      name: 'Ada',
      nonce,
      exp: inOneMinute(),
      ...idToken,
    };
    res.end(JSON.stringify({ id_token: `${b64({})}.${b64(claims)}.sig` }));
  });
});

const REF = 'abcdefghijklmnop';
const SECRET = 'project-jwt-secret';
let mod, config;

before(async () => {
  await new Promise((r) => google.listen(0, r));
  Object.assign(process.env, {
    GOOGLE_AUTH_CLIENT_ID: 'cid',
    GOOGLE_AUTH_CLIENT_SECRET: 'csecret',
    GOOGLE_OAUTH_TOKEN_URL: `http://127.0.0.1:${google.address().port}/token`,
  });
  ({ config } = await import('../src/config.js'));
  const { users, projects } = await import('../src/store.js');
  users.create('u1', 'owner@example.com', 'x');
  const secrets = { jwtSecret: SECRET, apiKey: 'k' };
  projects.insert({ ref: REF, ownerId: 'u1', name: 'A', status: 'ready', dbPort: 1, secrets });
  mod = await import('../src/google-signin.js');
});
after(() => google.close());
beforeEach(() => (idToken = {}));

const FLOW_ID = 'f'.repeat(64);
const query = (over = {}) => ({
  project_id: REF,
  flow_id: FLOW_ID,
  sign: sign({ sub: REF, exp: inOneMinute() }, SECRET),
  redirect_uri: `https://${REF}.${config.baseDomain}/api/auth/oauth/shared/callback/state`,
  ...over,
});
function start() {
  const url = new URL(mod.startGoogleSignIn(query()));
  nonce = url.searchParams.get('nonce');
  return url;
}
const finish = async (state, over) =>
  new URL(await mod.finishGoogleSignIn({ state, code: 'c', ...over }));

test('returns the verified identity, signed for this project and login attempt', async () => {
  const url = start();
  assert.equal(url.searchParams.get('client_id'), 'cid');
  assert.equal(
    url.searchParams.get('redirect_uri'),
    `${config.consoleOrigin}/api/auth/google/callback`
  );

  const back = await finish(url.searchParams.get('state'));
  assert.equal(back.hostname, `${REF}.${config.baseDomain}`);
  assert.equal(back.searchParams.get('success'), 'true');
  const [head, body, sig] = back.searchParams.get('token').split('.');
  assert.equal(
    sig,
    crypto.createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url')
  );
  const claims = JSON.parse(Buffer.from(body, 'base64url'));
  assert.equal(claims.type, 'shared_oauth_identity');
  assert.equal(claims.projectId, REF);
  assert.equal(claims.sid, FLOW_ID);
  assert.equal(claims.identity.email, 'ada@example.com');
  // A project must not accept this as a user's access token.
  assert.equal(claims.sub, undefined);
});

test('a state works once', async () => {
  const state = start().searchParams.get('state');
  await finish(state);
  await assert.rejects(finish(state), /expired/);
  await assert.rejects(finish('forged'), /expired/);
});

test('only the project itself can start a sign-in', () => {
  const bad = [
    { sign: undefined },
    { sign: sign({ sub: REF, exp: inOneMinute() }, 'other-secret') },
    { sign: sign({ sub: 'otherproject', exp: inOneMinute() }, SECRET) },
    { sign: sign({ sub: REF, exp: 1 }, SECRET) },
    { sign: `${b64({ alg: 'none' })}.${b64({ sub: REF, exp: inOneMinute() })}.` },
    { project_id: 'nosuchproject000' },
  ];
  for (const over of bad)
    assert.throws(() => mod.startGoogleSignIn(query(over)), { status: 401 }, JSON.stringify(over));
});

test('results only go to the project’s own callback', () => {
  const bad = [
    'https://evil.example/api/auth/oauth/shared/callback/x',
    `https://${REF}.${config.baseDomain}.evil.example/api/auth/oauth/shared/callback/x`,
    `http://${REF}.${config.baseDomain}/api/auth/oauth/shared/callback/x`,
    `https://${REF}.${config.baseDomain}/elsewhere`,
    'nope',
  ];
  for (const redirect_uri of bad)
    assert.throws(() => mod.startGoogleSignIn(query({ redirect_uri })), { status: 400 });
});

test('refuses unverified emails, foreign ID tokens and cancelled sign-ins', async () => {
  const cases = [
    [{ email_verified: false }, {}, /no verified email/],
    [{ aud: 'someone-else' }, {}, /did not complete/],
    [{ nonce: 'other' }, {}, /did not complete/],
    [{ exp: 1 }, {}, /did not complete/],
    [{}, { code: undefined, error: 'access_denied' }, /cancelled/],
  ];
  for (const [claims, over, message] of cases) {
    idToken = claims;
    const back = await finish(start().searchParams.get('state'), over);
    assert.equal(back.searchParams.get('success'), 'false');
    assert.equal(back.searchParams.get('token'), null);
    assert.match(back.searchParams.get('error'), message);
  }
});
