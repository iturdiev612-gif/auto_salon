import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, preview } from 'vite';
import { setLocalStoreAdapter } from '../api/router.js';
import { seedCars } from '../src/data.js';
import config, { apiPlugin } from '../vite.config.js';

const root = fileURLToPath(new URL('../', import.meta.url));
function isolatedStore() {
  let store = {
    cars: structuredClone(seedCars),
    users: [],
    orders: [],
    bookings: [],
    _catalogAdditionsVersion: 3,
  };
  setLocalStoreAdapter({
    read: async () => structuredClone(store),
    write: async (value) => {
      store = structuredClone(value);
    },
  });
  process.env.JWT_SECRET = 'http-test-secret-at-least-thirty-two-characters';
  process.env.ADMIN_EMAIL = 'http-owner@example.test';
  process.env.ADMIN_BOOTSTRAP_SECRET = 'http-test-only-setup';
}

test('development HTTP protects private files, rejects malformed bodies and keeps a cookie session', async () => {
  const privateFixture = path.join(root, 'data', 'http-private-fixture.json');
  await mkdir(path.dirname(privateFixture), { recursive: true });
  await writeFile(privateFixture, JSON.stringify({ privateHttpFixture: true }));
  const server = await createServer({
    ...config,
    root,
    configFile: false,
    plugins: [apiPlugin()],
    server: { ...config.server, host: '127.0.0.1', port: 0, strictPort: true, ws: false },
  });
  await server.listen();
  isolatedStore();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  try {
    for (const url of [
      '/data/store.json',
      '/data%2Fstore.json',
      '/.env.local',
      '/@fs/' + privateFixture.replaceAll('\\', '/'),
    ]) {
      const response = await fetch(origin + url);
      assert.notEqual(response.status, 200, url);
      assert.doesNotMatch(await response.text(), /passwordHash|JWT_SECRET=|mikasa\./);
    }
    const health = await fetch(origin + '/api/health');
    assert.match(health.headers.get('content-type'), /application\/json/);
    assert.equal((await health.json()).accounts, true);
    assert.equal(
      (
        await fetch(origin + '/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '[]',
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await fetch(origin + '/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{broken',
        })
      ).status,
      400,
    );
    const registered = await fetch(origin + '/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'register',
        name: 'HTTP customer',
        email: 'http-client@example.test',
        password: 'HTTP-test-password!23',
        phone: '+996700123456',
        terms: 'on',
      }),
    });
    assert.equal(registered.status, 200);
    const cookie = registered.headers.get('set-cookie').split(';')[0];
    const profile = await fetch(origin + '/api/me', { headers: { cookie } });
    assert.equal(profile.status, 200);
    assert.equal((await profile.json()).email, 'http-client@example.test');
    assert.equal((await fetch(origin + '/api/admin/owner', { headers: { cookie } })).status, 403);
    const parallel = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        fetch(origin + '/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'Parallel ' + index, phone: '+996700123456' }),
        }),
      ),
    );
    assert.ok(parallel.every((response) => response.status === 201));
  } finally {
    await server.close();
    await rm(privateFixture, { force: true });
  }
});

test('production preview serves JSON API, security headers and persistent session cookies', async () => {
  const outDir = path.join(root, '.vite-cache-tests', 'preview-fixture');
  await mkdir(outDir, { recursive: true });
  await writeFile(
    path.join(outDir, 'index.html'),
    '<!doctype html><html><body>Preview fixture</body></html>',
  );
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  const server = await preview({
    ...config,
    root,
    configFile: false,
    plugins: [apiPlugin()],
    build: { outDir },
    preview: { ...config.preview, host: '127.0.0.1', port: 0, strictPort: true },
  });
  isolatedStore();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  try {
    const response = await fetch(origin + '/api/health');
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /application\/json/);
    assert.equal((await response.json()).accounts, true);
    const page = await fetch(origin + '/admin');
    assert.equal(page.headers.get('x-frame-options'), 'DENY');
    assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    const result = await fetch(origin + '/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'register',
        name: 'Preview customer',
        email: 'preview@example.test',
        password: 'Preview-test-password!23',
        phone: '+996700123456',
        terms: 'on',
      }),
    });
    assert.equal(result.status, 200);
    assert.match(result.headers.get('set-cookie'), /HttpOnly/);
    assert.match(result.headers.get('set-cookie'), /Secure/);
    const me = await fetch(origin + '/api/me', {
      headers: { cookie: result.headers.get('set-cookie').split(';')[0] },
    });
    assert.equal(me.status, 200);
  } finally {
    server.httpServer.closeAllConnections();
    await new Promise((resolve) => server.httpServer.close(resolve));
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});
