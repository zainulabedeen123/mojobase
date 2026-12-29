import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express, { type RequestHandler } from 'express';
import request from 'supertest';

const pool = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('@/infra/database/database.manager.js', () => ({
  DatabaseManager: { getInstance: () => ({ getPool: () => pool }) },
}));
vi.mock('@/api/middlewares/auth.js', () => ({
  verifyAdmin: ((req, res, next) => {
    if (req.headers.authorization === 'admin') {
      next();
    } else {
      res.sendStatus(401);
    }
  }) satisfies RequestHandler,
}));
vi.mock('@/utils/logger.js', () => ({ default: { info: vi.fn(), error: vi.fn() } }));

import { mobilePublic, mobileAdmin } from '../../src/api/routes/auth/mobile-links.routes';
import { AuthConfigService } from '../../src/services/auth/auth-config.service';
import { emptyMobileLinks, callbackPath } from '../../src/services/auth/mobile-links';

const app = express();
app.use(express.json());
app.use(mobilePublic);
const route = '/api/auth/mobile-links';
app.use(route, mobileAdmin);
const asset = '/.well-known/assetlinks.json';
const apple = '/.well-known/apple-app-site-association';
const origin = 'https://demo.mojobase.dev';
const links = {
  android: { name: 'Demo', packageName: 'org.example.demo', fingerprints: ['ab'.repeat(32)] },
  ios: { name: 'Demo', prefix: 'ABCDE12345', bundleId: 'org.example.demo' },
};
const service = AuthConfigService.getInstance();
const save = (next: unknown) =>
  request(app).put(route).set('Authorization', 'admin').send({ previous: emptyMobileLinks, next });

beforeEach(() => {
  vi.stubEnv('API_BASE_URL', origin);
  pool.query
    .mockReset()
    .mockResolvedValue({
      rows: [{ mobile_links: null, allowedRedirectUrls: ['https://example.org/home'] }],
      rowCount: 1,
    });
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('mobile registrations', () => {
  it('does not publish files or accept the new target by default', async () => {
    for (const url of [asset, apple, callbackPath]) await request(app).get(url).expect(404);
    expect(await service.validateHostedRedirectUrl(origin + callbackPath)).toBe(false);
    expect(await service.validateRedirectUrl('https://example.org/home')).toBe(true);
  });
  it('limits registration and retrieval to admins', async () => {
    await request(app).get(route).expect(401);
    await request(app).put(route).send({}).expect(401);
    expect(pool.query).not.toHaveBeenCalled();
    const { body } = await request(app).get(route).set('Authorization', 'admin').expect(200);
    expect(body).toEqual({ links: emptyMobileLinks, callback: origin + callbackPath });
  });
  it.each([
    { android: { ...links.android, packageName: 'bad/id' } },
    { android: { ...links.android, fingerprints: ['ff'] } },
    { ios: { ...links.ios, bundleId: 'org.*' } },
    { ios: { ...links.ios, prefix: 'short' } },
    { extra: true },
  ])('rejects invalid registration %j', async (update) => {
    await save({ ...links, ...update }).expect(400);
    expect(pool.query).not.toHaveBeenCalled();
  });
  it('normalizes fingerprints and checks for conflicting edits', async () => {
    const { body } = await save(links).expect(200);
    expect(body.links.android.fingerprints).toEqual([Array(32).fill('AB').join(':')]);
    pool.query.mockResolvedValue({ rowCount: 0 });
    await save(links).expect(409);
  });
  it('publishes only public association fields in the correct formats', async () => {
    pool.query.mockResolvedValue({ rows: [{ mobile_links: links }] });
    const response = await request(app)
      .get(asset)
      .expect(200)
      .expect('Content-Type', /application\/json/);
    expect(response.body).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'org.example.demo',
          sha256_cert_fingerprints: [Array(32).fill('AB').join(':')],
        },
      },
    ]);
    const ios = await request(app)
      .get(apple)
      .expect(200)
      .expect('Content-Type', /application\/json/);
    expect(ios.body).toEqual({
      applinks: {
        details: [{ appIDs: ['ABCDE12345.org.example.demo'], components: [{ '/': callbackPath }] }],
      },
    });
  });
  it('supports one platform and exact project callbacks without adding web redirects', async () => {
    pool.query.mockResolvedValue({
      rows: [
        {
          mobile_links: { ...links, ios: null },
          allowedRedirectUrls: ['https://example.org/home'],
        },
      ],
    });
    await request(app).get(asset).expect(200);
    await request(app).get(apple).expect(404);
    for (const method of ['validateHostedRedirectUrl', 'validateRedirectUrl'] as const) {
      expect(await service[method](origin + callbackPath)).toBe(true);
      expect(await service[method]('https://other.mojobase.dev' + callbackPath)).toBe(false);
      expect(await service[method](origin + callbackPath + '?next=other')).toBe(false);
    }
  });
  it('does not reflect credentials in the fallback or send a redirect', async () => {
    pool.query.mockResolvedValue({ rows: [{ mobile_links: links }] });
    const result = await request(app)
      .get(callbackPath + '?insforge_code=private-code&error=test-error')
      .expect(200)
      .expect('Cache-Control', 'no-store')
      .expect('Referrer-Policy', 'no-referrer');
    expect(result.text).not.toMatch(/private-code|test-error/);
    expect(result.headers.location).toBeUndefined();
    expect(result.headers['content-security-policy']).toContain("default-src 'none'");
  });
});
