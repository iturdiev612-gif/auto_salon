import test from 'node:test';
import assert from 'node:assert/strict';
import handler, { setLocalStoreAdapter } from '../api/router.js';
import { seedCars } from '../src/data.js';
import { validEmail, validDate, bishkekDay } from '../server/validation.js';
import { getSaved } from '../src/lib/storage.js';

process.env.JWT_SECRET = 'sale-audit-test-secret-more-than-thirty-two-characters';
process.env.ADMIN_EMAIL = 'owner@example.test';
process.env.ADMIN_BOOTSTRAP_SECRET = 'private-test-setup-code';
let store;
function fresh() {
  store = {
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
}
async function request(path, body, token, method = body ? 'POST' : 'GET', headers = {}) {
  const req = {
    url: '/api/' + path,
    method,
    body,
    headers: {
      host: 'localhost',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
      ...headers,
    },
  };
  const res = {
    statusCode: 200,
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(value) {
      this.data = value;
      return this;
    },
  };
  await handler(req, res);
  return { status: res.statusCode, data: res.data, headers: res.headers };
}
async function owner() {
  await request('auth/owner/setup', {
    email: process.env.ADMIN_EMAIL,
    password: 'Owner-test-password!23',
    adminSecret: process.env.ADMIN_BOOTSTRAP_SECRET,
  });
  return (
    await request('auth', { email: process.env.ADMIN_EMAIL, password: 'Owner-test-password!23' })
  ).data.token;
}
async function customer() {
  return (
    await request('auth', {
      mode: 'register',
      name: 'Customer',
      email: 'customer@example.test',
      password: 'Customer-test-password!23',
      phone: '+996700123456',
      terms: 'on',
    })
  ).data.token;
}

test('readiness requires a real owner account, not just an environment email', async () => {
  fresh();
  assert.equal((await request('health')).data.owner, false);
  const beforeSetup = await request('auth', {
    email: process.env.ADMIN_EMAIL,
    password: 'Owner-test-password!23',
    ownerLogin: true,
  });
  assert.equal(beforeSetup.status, 409);
  assert.equal(beforeSetup.data.code, 'OWNER_NOT_CONFIGURED');
  await owner();
  assert.equal((await request('health')).data.owner, true);
});

test('retrying a saved purchase returns the same receipt and consumes its coupon only once', async () => {
  fresh();
  const admin = await owner(),
    client = await customer();
  await request(
    'admin/coupons',
    { code: 'ONCE10', type: 'percent', value: 10, usageLimit: 1 },
    admin,
  );
  const body = {
    items: [1],
    name: 'Customer',
    phone: '+996700123456',
    email: 'customer@example.test',
    address: 'Bishkek, Test Street 10',
    payment: 'cash',
    couponCode: 'ONCE10',
  };
  const headers = { 'idempotency-key': 'test-order-request-123456' };
  const first = await request('orders', body, client, 'POST', headers);
  const retry = await request('orders', body, client, 'POST', headers);
  assert.equal(first.status, 201);
  assert.equal(retry.status, 200);
  assert.equal(retry.data.reference, first.data.reference);
  assert.equal(store.orders.length, 1);
  assert.equal(store.coupons[0].uses, 1);
  assert.equal(
    (await request('orders', { ...body, email: 'customer@example.test(comment)' }, client)).status,
    400,
  );
});

test('calendar, recipient, money and image validation reject malformed business data', async () => {
  fresh();
  const admin = await owner();
  assert.equal(validEmail('buyer+car@example.test'), true);
  assert.equal(validEmail('victim@example.test(comment)'), false);
  assert.equal(validEmail('a'.repeat(65) + '@example.test'), false);
  assert.equal(validEmail('user@-invalid.test'), false);
  assert.equal(validDate('2026-02-30'), false);
  assert.equal(validDate('2024-02-29'), true);
  assert.equal(bishkekDay(new Date('2026-11-24T18:30:00Z')), '2026-11-25');
  assert.equal(
    (
      await request(
        'admin/expenses',
        { amount: 50, date: '2026-02-30', description: 'Invalid date' },
        admin,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await request(
        'admin/expenses',
        { amount: 1e300, date: '2026-11-25', description: 'Overflow' },
        admin,
      )
    ).status,
    400,
  );
  assert.equal(
    (await request('admin/coupons', { code: 'BADDATE', value: 10, expiresAt: '2026-02-30' }, admin))
      .status,
    400,
  );
  assert.equal(
    (await request('admin/coupons', { code: 'BADLIMIT', value: 10, usageLimit: 1.5 }, admin))
      .status,
    400,
  );
  assert.equal((await request('cars/1', { images: 'not-an-array' }, admin, 'PUT')).status, 400);
  assert.equal(
    (await request('cars/1', { engine: { invalid: 'metadata' } }, admin, 'PUT')).status,
    400,
  );
  store.cars[0].supplierSecret = 'private supplier data';
  assert.equal((await request('cars')).data[0].supplierSecret, undefined);
  await request('cars/1', { supplierSecret: 'injected', rating: 999 }, admin, 'PUT');
  assert.equal(store.cars[0].supplierSecret, 'private supplier data');
  assert.notEqual(store.cars[0].rating, 999);
  assert.equal(
    (await request('cars/1', { image: 'javascript:alert(1)' }, admin, 'PUT')).status,
    400,
  );
  assert.equal(
    (
      await request(
        'cars/1',
        { image: '/cars/camry.jpg', images: ['https://example.test/car.jpg'] },
        admin,
        'PUT',
      )
    ).status,
    200,
  );
});

test('showroom order status emails use the same configured Resend provider as account emails', async () => {
  fresh();
  const client = await customer(),
    admin = await owner();
  const saved = await request(
    'orders',
    { items: [1], phone: '+996700123456', address: 'Test address, Bishkek' },
    client,
  );
  const before = globalThis.fetch;
  process.env.RESEND_API_KEY = 'fake-test-only';
  process.env.MAIL_FROM = 'sender@example.test';
  let sent;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails');
    sent = JSON.parse(options.body);
    return { ok: true };
  };
  try {
    const changed = await request(
      'admin/orders/' + saved.data.reference,
      { status: 'preparing' },
      admin,
      'PATCH',
    );
    assert.equal(changed.data.orderNotification.sent, true);
    assert.equal(sent.to[0], 'customer@example.test');
  } finally {
    globalThis.fetch = before;
    delete process.env.RESEND_API_KEY;
    delete process.env.MAIL_FROM;
  }
});

test('corrupt and older browser preferences do not crash the catalogue', () => {
  let value;
  globalThis.localStorage = { getItem: () => JSON.stringify(value) };
  try {
    value = ['1', null, {}, 2, 2, -1];
    assert.deepEqual(getSaved('tfa-cart', []), [1, 2]);
    value = [
      null,
      { label: 'Saved', query: { category: 'missing', brand: { bad: true }, search: 'Camry' } },
      'bad',
    ];
    assert.deepEqual(getSaved('tfa-searches', []), [
      {
        label: 'Saved',
        query: {
          brand: '',
          body: '',
          search: 'Camry',
          maxPrice: '',
          category: 'passenger',
          sort: 'popular',
        },
      },
    ]);
    value = 'unsupported';
    assert.equal(getSaved('tfa-lang', 'ru'), 'ru');
  } finally {
    delete globalThis.localStorage;
  }
});
