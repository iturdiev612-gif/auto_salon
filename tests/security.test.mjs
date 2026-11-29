import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, scryptSync } from 'node:crypto';
import handler, { setLocalStoreAdapter } from '../api/router.js';
import { hashPassword, verifyPassword, tokenFor, userFromToken } from '../server/auth.js';
import { publicOrder } from '../server/runtime.js';
import { enforceRateLimit } from '../server/rateLimit.js';
import { assertPublicEnvironment } from '../config/public-env.js';
import { isLocalPath } from '../src/lib/navigation.js';
import { seedCars } from '../src/data.js';

let store;
function fresh() {
  store = {
    cars: [structuredClone(seedCars[0])],
    users: [],
    orders: [],
    _catalogAdditionsVersion: 3,
  };
  setLocalStoreAdapter({
    read: async () => structuredClone(store),
    write: async (value) => {
      store = structuredClone(value);
    },
  });
}
async function request(route, body, token, method = body ? 'POST' : 'GET', headers = {}) {
  const req = {
    url: '/api/' + route,
    method,
    body,
    headers: {
      host: 'localhost',
      ...headers,
      ...(token ? { authorization: 'Bearer ' + token } : {}),
    },
  };
  const res = {
    statusCode: 200,
    headers: {},
    setHeader(key, value) {
      this.headers[key] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.data = data;
      return this;
    },
    end() {
      return this;
    },
  };
  await handler(req, res);
  return res;
}
const client = {
  mode: 'register',
  email: 'security@example.test',
  password: 'Security-test-password!',
  name: 'Security test',
  phone: '+996700000001',
  terms: 'on',
};

test('password derivation stays compatible with saved hashes and rejects wrong passwords', async () => {
  const salt = 'test-salt';
  const passwordHash = await hashPassword(client.password, salt);
  assert.equal(passwordHash, scryptSync(client.password, salt, 64).toString('hex'));
  assert.equal(await verifyPassword(client.password, { salt, passwordHash }), true);
  assert.equal(await verifyPassword('wrong-password', { salt, passwordHash }), false);
  assert.equal(await verifyPassword(client.password, { salt, passwordHash: 'broken' }), false);
});

test('development sessions cannot be forged with the old built-in secret', () => {
  const old = process.env.JWT_SECRET;
  delete process.env.JWT_SECRET;
  try {
    const token = tokenFor({ email: client.email, name: client.name, role: 'user' });
    const [header, payload] = token.split('.');
    const signature = createHmac('sha256', 'local-only-change-this-secret')
      .update(`${header}.${payload}`)
      .digest('base64url');
    assert.equal(
      userFromToken({ headers: { authorization: `Bearer ${header}.${payload}.${signature}` } }),
      null,
    );
    assert.equal(
      userFromToken({ headers: { authorization: `Bearer ${token}` } }).sub,
      client.email,
    );
    assert.equal(userFromToken({ headers: { authorization: `Bearer ${token}.extra` } }), null);
  } finally {
    if (old === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = old;
  }
});

test('customer order views exclude internal fields and old delivery addresses', () => {
  const result = publicOrder({
    reference: 'TFA-TEST',
    ownerNote: 'private',
    idempotencyKey: 'private',
    address: 'old private address',
    items: [{ name: 'Car', price: 5, purchaseCost: 1, supplierSecret: 'private' }],
  });
  assert.deepEqual(result, { reference: 'TFA-TEST', items: [{ name: 'Car', price: 5 }] });
});

test('unknown public environment variables are rejected without printing their values', () => {
  assert.doesNotThrow(() =>
    assertPublicEnvironment({ JWT_SECRET: 'private', VITE_2GIS_API_KEY: 'public' }),
  );
  assert.throws(
    () => assertPublicEnvironment({ VITE_JWT_SECRET: 'must-not-appear' }),
    (error) =>
      error.message.includes('VITE_JWT_SECRET') && !error.message.includes('must-not-appear'),
  );
});

test('redirect validation permits local routes and rejects cross-site and control characters', () => {
  for (const value of ['/order', '/order-status?reference=TFA-TEST', '/#catalog'])
    assert.equal(isLocalPath(value), true);
  for (const value of [
    '//evil.test',
    'https://evil.test',
    '/\\evil.test',
    '/\nsecret',
    '/ secret',
    null,
  ])
    assert.equal(isLocalPath(value), false);
});

test('malformed API bodies and unknown endpoints receive JSON errors', async () => {
  fresh();
  for (const body of [[], 'text', true, Buffer.from('{}')])
    assert.equal((await request('auth', body)).statusCode, 400);
  const missing = await request('does-not-exist');
  assert.equal(missing.statusCode, 404);
  assert.equal(typeof missing.data.error, 'string');
});

test('cross-site requests are blocked even when the browser omits Origin', async () => {
  fresh();
  const result = await request('contact', { name: 'Test', phone: client.phone }, null, 'POST', {
    'sec-fetch-site': 'cross-site',
  });
  assert.equal(result.statusCode, 403);
  assert.equal(store.bookings?.length || 0, 0);
});

test('checkout needs no delivery address and only accepts showroom order stages', async () => {
  fresh();
  process.env.JWT_SECRET = 'security-test-only-long-secret-over-thirty-two';
  const token = (await request('auth', client)).data.token;
  const created = await request(
    'orders',
    { items: [1], phone: client.phone, address: 'must not be collected' },
    token,
  );
  assert.equal(created.statusCode, 201);
  assert.equal(store.orders[0].address, undefined);
  assert.equal(store.orders[0].fulfillment, 'showroom');
  process.env.ADMIN_EMAIL = 'security-owner@example.test';
  process.env.ADMIN_BOOTSTRAP_SECRET = 'test-only-bootstrap';
  await request('auth/owner/setup', {
    email: process.env.ADMIN_EMAIL,
    password: 'Security-owner-password!',
    adminSecret: process.env.ADMIN_BOOTSTRAP_SECRET,
  });
  const owner = (
    await request('auth', { email: process.env.ADMIN_EMAIL, password: 'Security-owner-password!' })
  ).data.token;
  for (const status of ['on_the_way', 'nearby', 'delivered'])
    assert.equal(
      (await request('admin/orders/' + created.data.reference, { status }, owner, 'PATCH'))
        .statusCode,
      400,
    );
  const completed = await request(
    'admin/orders/' + created.data.reference,
    { status: 'completed' },
    owner,
    'PATCH',
  );
  assert.equal(completed.statusCode, 200);
  assert.ok(completed.data.completedAt);
});

test('self-hosted production rate limits use the socket peer and ignore forged forwarding headers', async () => {
  const previous = { ...process.env };
  process.env.NODE_ENV = 'production';
  delete process.env.VERCEL;
  for (const key of [
    'TFA_STORE_URL',
    'TFA_STORE_TOKEN',
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN',
    'KV_REST_API_URL',
    'KV_REST_API_TOKEN',
  ])
    delete process.env[key];
  try {
    for (let index = 0; index < 30; index++)
      await enforceRateLimit(
        {
          method: 'POST',
          headers: { 'x-forwarded-for': `spoof-${index}` },
          socket: { remoteAddress: '192.0.2.20' },
        },
        'auth',
        () => assert.fail('Local limit must not call Redis'),
      );
    await assert.rejects(
      () =>
        enforceRateLimit(
          {
            method: 'POST',
            headers: { 'x-forwarded-for': 'new-spoof' },
            socket: { remoteAddress: '192.0.2.20' },
          },
          'auth',
          () => {},
        ),
      (error) => error.status === 429,
    );
    await enforceRateLimit(
      { method: 'POST', headers: {}, socket: { remoteAddress: '192.0.2.21' } },
      'auth',
      () => {},
    );
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key];
    Object.assign(process.env, previous);
  }
});

test('invalid shared rate counters fail closed', async () => {
  const before = { node: process.env.NODE_ENV, vercel: process.env.VERCEL };
  process.env.NODE_ENV = 'production';
  process.env.VERCEL = '1';
  try {
    for (const count of [null, 0, -1, 'invalid'])
      await assert.rejects(
        () => enforceRateLimit({ method: 'POST', headers: {} }, 'auth', async () => count),
        (error) => error.code === 'STORAGE_UNAVAILABLE',
      );
  } finally {
    if (before.node === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = before.node;
    if (before.vercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = before.vercel;
  }
});

test('OAuth state rejects forged callbacks before contacting a provider', async () => {
  fresh();
  process.env.GOOGLE_CLIENT_ID = 'test-client';
  process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
  process.env.GOOGLE_OAUTH_CALLBACK_URL = 'http://localhost/api/oauth/google/callback';
  const original = globalThis.fetch;
  globalThis.fetch = () => assert.fail('Mismatched state must not reach OAuth provider');
  try {
    const result = await request(
      'oauth/google/callback?code=forged&state=wrong',
      null,
      null,
      'GET',
      { cookie: 'tfa_oauth_google=expected' },
    );
    assert.equal(result.statusCode, 302);
    assert.equal(result.headers.Location, '/login?oauth_error=1');
  } finally {
    globalThis.fetch = original;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_OAUTH_CALLBACK_URL;
  }
});
