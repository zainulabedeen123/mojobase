// Local demonstration only. No Google secret, admin key or database connection.
import { createServer } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const page = readFileSync(new URL('./frontend-oauth-example.html', import.meta.url), 'utf8');
const random = () => randomBytes(32).toString('base64url');
const ttl = 600;
const cookie = (value) =>
  'mb_demo=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + (value ? ttl : 0);

export function demo(project, request = fetch) {
  if (!/^https:\/\/[a-z0-9-]+\.mojobase\.dev\/?$/.test(project)) {
    throw new Error('Pass the HTTPS project URL from Connect, without a path.');
  }
  const base = new URL(project).origin;
  const records = new Map();
  async function api(path, options = {}) {
    const response = await request(base + '/api/auth/' + path, {
      ...options, redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('Request failed');
    return response.json();
  }

  return createServer(async (req, res) => {
    const origin = 'http://127.0.0.1:' + req.socket.localPort;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
    const redirect = (location) => res.writeHead(303, { Location: location }).end();
    const id = /(?:^|; *)mb_demo=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
    for (const [key, entry] of records) if (entry.until <= Date.now()) records.delete(key);
    const record = records.get(id);
    function rotate(data) {
      records.delete(id);
      const key = data ? random() : '';
      if (data) records.set(key, { ...data, until: Date.now() + ttl * 1000 });
      res.setHeader('Set-Cookie', cookie(key));
    }
    try {
      const url = new URL(req.url, origin);
      if (req.headers.host !== new URL(origin).host || url.origin !== origin ||
          (req.method === 'POST' && req.headers.origin !== origin)) {
        return res.writeHead(403).end();
      }
      const route = req.method + ' ' + url.pathname;
      if (route === 'POST /logout') {
        rotate(null);
        return redirect('/');
      }
      if (route === 'POST /hosted' || route === 'POST /google') {
        const verifier = random();
        const query = new URLSearchParams({
          redirect_uri: origin + '/callback',
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        });
        let target = base + '/auth/sign-in?' + query;
        if (route === 'POST /google') {
          const { authUrl } = await api('oauth/google?' + query);
          if (new URL(authUrl).origin !== 'https://accounts.google.com') throw new Error();
          target = authUrl;
        }
        rotate({ verifier });
        return redirect(target);
      }
      if (route === 'GET /callback') {
        const code = url.searchParams.get('insforge_code');
        if (!record?.verifier) return redirect('/?failed=1');
        rotate(null); // consume this browser's pending attempt before awaiting any network I/O
        if (!code || url.searchParams.has('error')) return redirect('/?failed=1');
        const { accessToken } = await api('oauth/exchange?client_type=server', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code, code_verifier: record.verifier }),
        });
        if (!accessToken) throw new Error();
        rotate({ accessToken });
        return redirect('/');
      }
      if (route !== 'GET /') return res.writeHead(404).end();
      let status = url.searchParams.has('failed') ? 'Sign-in did not finish. Please retry.' :
        'Choose a sign-in method. Use the same tab until you return here.';
      if (record?.accessToken) {
        const { user } = await api('sessions/current', {
          headers: { Authorization: 'Bearer ' + record.accessToken },
        });
        if (!user?.id) throw new Error();
        status = 'Signed in. Verified project user ' + String(user.id).replace(/[^a-zA-Z0-9-]/g, '');
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(page.replace('{{status}}', status)
        .replace('{{signedOut}}', record?.accessToken ? 'hidden' : '')
        .replace('{{signedIn}}', record?.accessToken ? '' : 'hidden'));
    } catch {
      rotate(null);
      return redirect('/?failed=1');
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  demo(process.argv[2]).listen(4317, '127.0.0.1', () => console.log('Open http://127.0.0.1:4317/'));
}
