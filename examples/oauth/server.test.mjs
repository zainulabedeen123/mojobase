import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { demo } from './server.mjs';

const project = 'https://example.mojobase.dev';
const cookieOf = (response) => response.headers.get('set-cookie').split(';')[0];

async function fixture(t) {
  let challenge;
  let exchanges = 0;
  const server = demo(project, async (address, options) => {
    const url = new URL(address);
    assert.equal(url.origin, project);
    if (url.pathname === '/api/auth/oauth/google') {
      challenge = url.searchParams.get('code_challenge');
      return Response.json({ authUrl: 'https://accounts.google.com/test' });
    }
    if (url.pathname === '/api/auth/oauth/exchange') {
      exchanges++;
      assert.equal(url.searchParams.get('client_type'), 'server');
      const body = JSON.parse(options.body);
      assert.equal(body.code, 'once');
      assert.equal(createHash('sha256').update(body.code_verifier).digest('base64url'), challenge);
      return Response.json({ accessToken: 'demo-token', refreshToken: 'demo-refresh' });
    }
    assert.equal(url.pathname, '/api/auth/sessions/current');
    assert.equal(options.headers.Authorization, 'Bearer demo-token');
    return Response.json({ user: { id: 'user-123' } });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const visit = (path, cookie = '', method = 'GET', source = origin) =>
    fetch(origin + path, { method, headers: { cookie, origin: source }, redirect: 'manual' });
  return { visit, origin, exchanges: () => exchanges, setChallenge: (c) => (challenge = c) };
}

for (const entry of ['/hosted', '/google']) {
  test(entry + ' binds the exchange to the initiating browser and clears the session', async (t) => {
    const app = await fixture(t);
    const start = await app.visit(entry, '', 'POST');
    assert.equal(start.status, 303);
    assert.match(start.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
    const url = new URL(start.headers.get('location'));
    if (entry === '/hosted') {
      assert.equal(url.origin + url.pathname, project + '/auth/sign-in');
      assert.equal(url.searchParams.get('redirect_uri'), app.origin + '/callback');
      app.setChallenge(url.searchParams.get('code_challenge'));
    } else {
      assert.equal(url.origin, 'https://accounts.google.com');
    }
    const path = '/callback?insforge_code=once';
    const attempt = cookieOf(start);
    assert.equal((await app.visit(path)).headers.get('location'), '/?failed=1');
    const done = await app.visit(path, attempt);
    assert.equal(done.headers.get('location'), '/');
    const session = cookieOf(done);
    assert.notEqual(session, attempt);
    await app.visit(path, attempt);
    assert.equal(app.exchanges(), 1);
    const html = await (await app.visit('/', session)).text();
    assert.match(html, /Verified project user user-123/);
    assert.doesNotMatch(html + session, /demo-token|demo-refresh/);
    await app.visit('/logout', session, 'POST');
    assert.doesNotMatch(await (await app.visit('/', session)).text(), /user-123/);
  });
}

test('cancel consumes pending state and cross-origin form requests are rejected', async (t) => {
  const app = await fixture(t);
  assert.equal((await app.visit('/google', '', 'POST', 'https://other.example')).status, 403);
  const attempt = cookieOf(await app.visit('/hosted', '', 'POST'));
  const result = await app.visit('/callback?error=access_denied', attempt);
  assert.equal(result.headers.get('location'), '/?failed=1');
  await app.visit('/callback?insforge_code=once', attempt);
  assert.equal(app.exchanges(), 0);
});
