import test from 'node:test';
import assert from 'node:assert/strict';
import handler, { setLocalStoreAdapter } from '../api/router.js';
import { seedCars } from '../src/data.js';

let store;
function fresh() {
  store = {
    cars: [{ ...structuredClone(seedCars[0]), purchaseCost: 12345 }],
    users: [],
    orders: [],
    reviews: [],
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
    status(value) {
      this.statusCode = value;
      return this;
    },
    json(data) {
      this.data = data;
      return this;
    },
  };
  await handler(req, res);
  return { status: res.statusCode, data: res.data, headers: res.headers };
}
process.env.JWT_SECRET = 'test-only-secret-over-thirty-two-characters';
process.env.ADMIN_EMAIL = 'owner@example.test';
process.env.ADMIN_BOOTSTRAP_SECRET = 'test-only-owner-setup';
const customer = {
  mode: 'register',
  name: 'Test customer',
  email: 'customer@example.test',
  password: 'Test-password-1234',
  phone: '+996700000001',
  terms: 'on',
};
async function owner() {
  await request('auth/owner/setup', {
    name: 'Test owner',
    email: process.env.ADMIN_EMAIL,
    password: 'Owner-password-1234',
    adminSecret: process.env.ADMIN_BOOTSTRAP_SECRET,
  });
  return (
    await request('auth', { email: process.env.ADMIN_EMAIL, password: 'Owner-password-1234' })
  ).data.token;
}

test('public catalog and leads do not depend on account signing configuration', async () => {
  fresh();
  const before = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  const signing = process.env.JWT_SECRET;
  delete process.env.JWT_SECRET;
  const original = console.error;
  console.error = () => {};
  try {
    assert.equal((await request('cars')).status, 200);
    assert.equal(
      (await request('contact', { name: 'Test lead', phone: customer.phone })).status,
      201,
    );
    const result = await request('auth', customer);
    assert.equal(result.status, 503);
    assert.equal(result.data.code, 'ACCOUNT_UNAVAILABLE');
    assert.doesNotMatch(result.data.error, /JWT|ADMIN_EMAIL|Vercel/);
  } finally {
    process.env.JWT_SECRET = signing;
    process.env.NODE_ENV = before || 'test';
    console.error = original;
  }
});

test('missing persistent storage gives friendly errors and truthful health', async () => {
  const before = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  const url = process.env.TFA_STORE_URL,
    token = process.env.TFA_STORE_TOKEN;
  delete process.env.TFA_STORE_URL;
  delete process.env.TFA_STORE_TOKEN;
  setLocalStoreAdapter(null);
  const original = console.error;
  console.error = () => {};
  try {
    const result = await request('contact', { name: 'Test lead', phone: customer.phone });
    assert.equal(result.status, 503);
    assert.equal(result.data.code, 'STORAGE_UNAVAILABLE');
    assert.doesNotMatch(result.data.error, /TFA_STORE|Upstash|Vercel/);
    const health = await request('health');
    assert.equal(health.data.ready, false);
    assert.equal(health.data.inquiries, false);
    assert.doesNotMatch(JSON.stringify(health.data), /secret|token|owner@example/);
  } finally {
    if (url === undefined) delete process.env.TFA_STORE_URL;
    else process.env.TFA_STORE_URL = url;
    if (token === undefined) delete process.env.TFA_STORE_TOKEN;
    else process.env.TFA_STORE_TOKEN = token;
    process.env.NODE_ENV = before || 'test';
    console.error = original;
  }
});

test('contact and service enquiries persist before success and are private to the owner', async () => {
  fresh();
  const first = await request('contact', { name: 'Test lead', phone: customer.phone });
  const second = await request('bookings', {
    name: 'Test renter',
    phone: customer.phone,
    car: 'Аренда авто',
    reason: 'Test enquiry',
    reference: 'FORGED',
    status: 'closed',
    id: 'forged',
  });
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.equal(store.bookings.length, 2);
  assert.notEqual(first.data.reference, second.data.reference);
  assert.notEqual(second.data.reference, 'FORGED');
  assert.equal(store.bookings[0].status, 'new');
  assert.notEqual(store.bookings[0].id, 'forged');
  assert.equal((await request('admin/bookings')).status, 401);
  const client = (await request('auth', customer)).data.token;
  assert.equal((await request('admin/bookings', null, client)).status, 403);
  const admin = await owner();
  const loaded = await request('admin/bookings', null, admin);
  assert.equal(loaded.data.length, 2);
  const changed = await request(
    'admin/bookings/' + first.data.reference,
    { status: 'contacted' },
    admin,
    'PATCH',
  );
  assert.equal(changed.data.status, 'contacted');
  assert.equal((await request('contact', { name: '', phone: customer.phone })).status, 400);
  assert.equal(
    (await request('bookings', { name: 'Test', phone: customer.phone, carId: 999 })).status,
    400,
  );
});

test('failed persistence never produces a successful enquiry confirmation', async () => {
  fresh();
  setLocalStoreAdapter({
    read: async () => structuredClone(store),
    write: async () => {
      throw Error('private-storage-internals');
    },
  });
  const original = console.error;
  console.error = () => {};
  try {
    const result = await request('contact', { name: 'Test', phone: customer.phone });
    assert.equal(result.status, 500);
    assert.doesNotMatch(result.data.error, /private-storage/);
  } finally {
    console.error = original;
  }
});

test('purchase costs are private in public inventory and customer order history', async () => {
  fresh();
  const cars = await request('cars');
  assert.equal('purchaseCost' in cars.data[0], false);
  const client = (await request('auth', customer)).data.token;
  const saved = await request(
    'orders',
    {
      items: [1],
      name: customer.name,
      phone: customer.phone,
      address: 'Test delivery address',
      payment: 'cash',
    },
    client,
  );
  const tracked = await request('orders/' + saved.data.reference, null, client);
  assert.equal('purchaseCost' in tracked.data.items[0], false);
  const history = await request('me/orders', null, client);
  assert.equal('purchaseCost' in history.data[0].items[0], false);
  const admin = await owner();
  assert.equal((await request('admin/cars', null, admin)).data[0].purchaseCost, 12345);
});

test('deleted users cannot keep using old signed sessions', async () => {
  fresh();
  const client = (await request('auth', customer)).data.token;
  store.users = [];
  assert.equal((await request('me', null, client)).status, 401);
});

test('cross-site form submissions are rejected before saving', async () => {
  fresh();
  const result = await request('contact', { name: 'Test', phone: customer.phone }, null, 'POST', {
    origin: 'https://other.example',
  });
  assert.equal(result.status, 403);
  assert.equal(store.bookings.length, 0);
});

test('incoming orders do not become revenue until showroom handover and bad inventory edits are rejected', async () => {
  fresh();
  const client = (await request('auth', customer)).data.token;
  const saved = await request(
    'orders',
    {
      items: [1],
      name: customer.name,
      phone: customer.phone,
      address: 'Test delivery address',
      payment: 'cash',
    },
    client,
  );
  const admin = await owner();
  assert.equal((await request('admin/stats', null, admin)).data.revenue, 0);
  await request('admin/orders/' + saved.data.reference, { status: 'completed' }, admin, 'PATCH');
  const stats = (await request('admin/stats', null, admin)).data;
  assert.equal(stats.revenue, store.cars[0].price);
  assert.equal(stats.completedOrders, 1);
  const oldPrice = store.cars[0].price;
  assert.equal((await request('cars/1', { price: -1 }, admin, 'PUT')).status, 400);
  assert.equal(store.cars[0].price, oldPrice);
  assert.equal(
    (await request('cars/1', { price: oldPrice + 100, image: '/cars/camry.jpg' }, admin, 'PUT'))
      .status,
    200,
  );
});
