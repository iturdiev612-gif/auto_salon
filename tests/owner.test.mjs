import test from 'node:test';
import assert from 'node:assert/strict';
import handler, { setLocalStoreAdapter } from '../api/router.js';
import { ownerFinance } from '../server/finance.js';

process.env.JWT_SECRET = 'owner-feature-test-secret-longer-than-32-chars';
process.env.ADMIN_EMAIL = 'owner@example.test';
process.env.ADMIN_BOOTSTRAP_SECRET = 'owner-feature-test-bootstrap';
let store;
const fresh = () => {
  store = {
    cars: [],
    _catalogAdditionsVersion: 3,
    users: [],
    orders: [],
    bookings: [],
    expenses: [],
  };
  setLocalStoreAdapter({
    read: async () => structuredClone(store),
    write: async (value) => {
      store = structuredClone(value);
    },
  });
};
async function request(path, body, token, method = body ? 'POST' : 'GET') {
  const req = {
    url: '/api/' + path,
    method,
    body,
    headers: { host: 'localhost', ...(token ? { authorization: 'Bearer ' + token } : {}) },
  };
  const res = {
    statusCode: 200,
    setHeader() {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.data = data;
      return this;
    },
  };
  await handler(req, res);
  return { status: res.statusCode, data: res.data };
}
async function signOwner() {
  await request('auth/owner/setup', {
    email: process.env.ADMIN_EMAIL,
    name: 'Owner',
    password: 'Owner-test-password!234',
    adminSecret: process.env.ADMIN_BOOTSTRAP_SECRET,
  });
  return (
    await request('auth', { email: process.env.ADMIN_EMAIL, password: 'Owner-test-password!234' })
  ).data.token;
}
async function customer(email = 'customer@example.test') {
  return (
    await request('auth', {
      mode: 'register',
      name: 'Customer',
      email,
      password: 'Customer-test-password!234',
      phone: '+996700000001',
      terms: 'on',
    })
  ).data.token;
}
const lead = {
  name: 'Test renter',
  phone: '+996700000001',
  kind: 'rent',
  car: 'Аренда авто',
  reason: 'Нужен седан',
  details: { Автомобиль: 'Toyota Camry', 'С даты': '2026-12-01', 'По дату': '2026-12-05' },
};

test('owner approves structured requests; forged approvals and private customer reads are blocked', async () => {
  fresh();
  const client = await customer(),
    other = await customer('other@example.test'),
    admin = await signOwner();
  const created = await request(
    'bookings',
    {
      ...lead,
      status: 'approved',
      ownerNote: 'FORGED',
      reviewedBy: 'attacker',
      userEmail: 'other@example.test',
      details: { ...lead.details, secret: 'FORGED' },
    },
    client,
  );
  assert.equal(created.status, 201);
  const reference = created.data.reference;
  assert.equal(store.bookings[0].status, 'new');
  assert.equal(store.bookings[0].userEmail, 'customer@example.test');
  assert.equal(store.bookings[0].ownerNote, undefined);
  assert.equal(store.bookings[0].details.secret, undefined);
  assert.equal(
    (await request('admin/bookings/' + reference, { status: 'approved' }, client, 'PATCH')).status,
    403,
  );
  assert.equal((await request('admin/owner', null, client)).status, 403);
  assert.equal((await request('admin/stats')).status, 401);
  assert.equal(
    (await request('admin/bookings/' + reference, { status: 'rejected' }, admin, 'PATCH')).status,
    400,
  );
  const decision = await request(
    'admin/bookings/' + reference,
    {
      status: 'approved',
      decisionMessage: 'Ждём вас в салоне',
      ownerNote: 'Внутренняя маржа 20%',
      expectedRevision: 0,
    },
    admin,
    'PATCH',
  );
  assert.equal(decision.status, 200);
  assert.equal(decision.data.reviewedBy, process.env.ADMIN_EMAIL);
  assert.equal(decision.data.history.length, 1);
  assert.equal(
    (
      await request(
        'admin/bookings/' + reference,
        { status: 'closed', expectedRevision: 0 },
        admin,
        'PATCH',
      )
    ).status,
    409,
  );
  const own = await request('me/bookings', null, client);
  assert.equal(own.data[0].status, 'approved');
  assert.equal(own.data[0].decisionMessage, 'Ждём вас в салоне');
  assert.equal(own.data[0].ownerNote, undefined);
  assert.equal(own.data[0].reviewedBy, undefined);
  assert.equal(own.data[0].history, undefined);
  assert.deepEqual((await request('me/bookings', null, other)).data, []);
  const privatePanel = await request('admin/owner', null, admin);
  assert.equal(privatePanel.data.private.approved, 1);
  assert.equal(privatePanel.data.activity[0].actor, process.env.ADMIN_EMAIL);
  assert.doesNotMatch(
    JSON.stringify(privatePanel.data),
    /passwordHash|salt|JWT_SECRET|BOOTSTRAP|test-bootstrap/,
  );
});

test('all request kinds validate their structured data and never claim failed persistence succeeded', async () => {
  fresh();
  assert.equal(
    (await request('bookings', { ...lead, details: { ...lead.details, 'По дату': '2026-11-01' } }))
      .status,
    400,
  );
  assert.equal(
    (
      await request('bookings', {
        ...lead,
        kind: 'sell',
        details: { 'Марка и модель': 'Camry', Год: '2020', 'Цена, $': '-1' },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request('bookings', {
        ...lead,
        kind: 'find',
        details: { 'Марка и модель': 'Camry', 'Бюджет, $': 'NaN' },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request('bookings', {
        ...lead,
        kind: 'showroom',
        details: { 'Название автосалона': 'Test', Город: 'Бишкек' },
      })
    ).status,
    201,
  );
  assert.equal((await request('bookings', { ...lead, email: 'bad' })).status, 400);
  assert.equal((await request('bookings', { ...lead, kind: 'owner' })).status, 400);
});

test('owner profile whitelist and ownership transfer block old owner financial access', async () => {
  fresh();
  const admin = await signOwner();
  const changed = await request(
    'admin/owner',
    {
      name: 'New name',
      phone: '+996700123456',
      company: 'Private company',
      position: 'Директор',
      email: 'attacker@example.test',
      role: 'user',
      passwordHash: 'forged',
    },
    admin,
    'PATCH',
  );
  assert.equal(changed.status, 200);
  assert.equal(changed.data.profile.name, 'New name');
  assert.equal(changed.data.profile.email, 'owner@example.test');
  assert.equal(store.users[0].role, 'admin');
  assert.notEqual(store.users[0].passwordHash, 'forged');
  store.orders.push({
    reference: 'PRIVATE',
    email: 'another@example.test',
    items: [{ purchaseCost: 100 }],
    total: 200,
    status: 'confirmed',
  });
  process.env.ADMIN_EMAIL = 'new-owner@example.test';
  try {
    assert.equal((await request('admin/owner', null, admin)).status, 403);
    assert.equal((await request('admin/stats', null, admin)).status, 403);
    assert.equal((await request('orders/PRIVATE', null, admin)).status, 404);
    assert.equal((await request('me', null, admin)).data.role, 'user');
  } finally {
    process.env.ADMIN_EMAIL = 'owner@example.test';
  }
});

test('notification failures keep saved requests and decisions; private notes never enter emails', async () => {
  fresh();
  const admin = await signOwner();
  const original = globalThis.fetch;
  process.env.RESEND_API_KEY = 'test-only';
  process.env.MAIL_FROM = 'sender@example.test';
  const messages = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://api.resend.com/emails');
    messages.push(JSON.parse(options.body));
    return { ok: true };
  };
  try {
    const created = await request('bookings', { ...lead, email: 'client@example.test' });
    assert.equal(created.status, 201);
    assert.equal(messages[0].to[0], process.env.ADMIN_EMAIL);
    const reference = created.data.reference;
    const changed = await request(
      'admin/bookings/' + reference,
      { status: 'approved', decisionMessage: 'Можно приехать', ownerNote: 'SECRET_MARGIN' },
      admin,
      'PATCH',
    );
    assert.equal(changed.data.decisionNotification.sent, true);
    assert.equal(messages[1].to[0], 'client@example.test');
    assert.doesNotMatch(messages[1].text, /SECRET_MARGIN/);
    globalThis.fetch = async () => ({ ok: false });
    const rejected = await request(
      'admin/bookings/' + reference,
      { status: 'rejected', decisionMessage: 'Недоступно' },
      admin,
      'PATCH',
    );
    assert.equal(rejected.status, 200);
    assert.equal(rejected.data.status, 'rejected');
    assert.equal(rejected.data.decisionNotification.sent, false);
  } finally {
    globalThis.fetch = original;
    delete process.env.RESEND_API_KEY;
    delete process.env.MAIL_FROM;
  }
});

test('financial periods use delivery dates, Bishkek boundaries, comparable periods and actual costs', () => {
  const delivered = (total, cost, date) => ({
    status: 'delivered',
    total,
    createdAt: '2020-01-01',
    deliveredAt: date,
    items: [{ purchaseCost: cost }],
  });
  const data = {
    orders: [
      delivered(1000, 600, '2026-11-24T02:00:00Z'),
      delivered(500, 300, '2026-11-15T02:00:00Z'),
      delivered(200, 100, '2026-10-01T02:00:00Z'),
      delivered(100, 20, '2026-11-23T19:00:00Z'),
      { status: 'confirmed', total: 999999, items: [] },
    ],
    expenses: [{ date: '2026-11-24', amount: 1200 }],
  };
  const result = ownerFinance(data, new Date('2026-11-23T20:00:00Z'));
  const week = result.periods.week;
  assert.equal(week.start, '2026-11-18');
  assert.equal(week.end, '2026-11-24');
  assert.equal(week.revenue, 1100);
  assert.equal(week.previous.revenue, 500);
  assert.equal(week.growth, 120);
  assert.equal(week.cost, 620);
  assert.equal(week.profit, -720);
  assert.equal(week.units, 2);
  assert.equal(result.periods.month.revenue, 1600);
  assert.equal(result.periods.month.previous.revenue, 200);
  assert.equal(result.periods.month.growth, 700);
  assert.equal(
    result.periods.month.series.reduce((sum, item) => sum + item.revenue, 0),
    1600,
  );
  assert.equal(result.monthly.at(-1).revenue, 1600);
  assert.equal(result.revenue, 1800);
  assert.equal(result.completedOrders, 4);
  const empty = ownerFinance({ orders: [], expenses: [] }, new Date('2026-11-24'));
  assert.equal(empty.periods.week.growth, null);
  assert.equal(empty.periods.week.profit, 0);
  const partial = ownerFinance(
    {
      orders: [
        {
          ...delivered(500, 200, '2026-11-24'),
          items: [{ purchaseCost: 200 }, { purchaseCost: 0 }],
        },
      ],
      expenses: [],
    },
    new Date('2026-11-24'),
  );
  assert.equal(partial.periods.week.cost, 200);
  assert.equal(partial.periods.week.unknownCostOrders, 1);
});

test('dedicated owner sign-in rejects customer credentials and preserves normal customer login', async () => {
  fresh();
  await customer();
  await signOwner();
  const denied = await request('auth', {
    email: 'customer@example.test',
    password: 'Customer-test-password!234',
    ownerLogin: true,
  });
  assert.equal(denied.status, 403);
  assert.equal(denied.data.code, 'OWNER_ACCOUNT_REQUIRED');
  assert.equal(denied.data.token, undefined);
  const regular = await request('auth', {
    email: 'customer@example.test',
    password: 'Customer-test-password!234',
  });
  assert.equal(regular.status, 200);
  assert.equal(regular.data.user.role, 'user');
  const owner = await request('auth', {
    email: process.env.ADMIN_EMAIL,
    password: 'Owner-test-password!234',
    ownerLogin: true,
  });
  assert.equal(owner.status, 200);
  assert.equal(owner.data.user.role, 'admin');
  assert.equal((await request('admin/owner', null, owner.data.token)).status, 200);
  const wrongEntrance = await request('auth', {
    email: process.env.ADMIN_EMAIL,
    password: 'Owner-test-password!234',
    customerLogin: true,
  });
  assert.equal(wrongEntrance.status, 403);
  assert.equal(wrongEntrance.data.code, 'CUSTOMER_ACCOUNT_REQUIRED');
  assert.equal(wrongEntrance.data.token, undefined);
  const count = store.users.length;
  assert.equal(
    (
      await request('auth', {
        mode: 'register',
        ownerLogin: true,
        email: 'new@example.test',
        password: 'Customer-test-password!234',
        terms: 'on',
        phone: '+996700000001',
      })
    ).status,
    400,
  );
  assert.equal(store.users.length, count);
});

test('similar customer and owner emails remain separate and the exact owner credentials open the panel', async () => {
  fresh();
  const previousEmail = process.env.ADMIN_EMAIL;
  process.env.ADMIN_EMAIL = 'owner.ackerman@example.test';
  try {
    await customer('owner.akerman@example.test');
    await signOwner();
    const denied = await request('auth', {
      email: 'owner.akerman@example.test',
      password: 'Customer-test-password!234',
      ownerLogin: true,
    });
    assert.equal(denied.status, 403);
    assert.equal(denied.data.code, 'OWNER_ACCOUNT_REQUIRED');
    assert.equal(denied.data.token, undefined);
    const owner = await request('auth', {
      email: ' OWNER.ACKERMAN@EXAMPLE.TEST ',
      password: 'Owner-test-password!234',
      ownerLogin: true,
    });
    assert.equal(owner.status, 200);
    assert.equal(owner.data.user.email, process.env.ADMIN_EMAIL);
    assert.equal(owner.data.user.role, 'admin');
    assert.equal((await request('admin/owner', null, owner.data.token)).status, 200);
    assert.equal(
      (
        await request('auth', {
          email: process.env.ADMIN_EMAIL,
          password: 'Wrong-owner-password',
          ownerLogin: true,
        })
      ).status,
      401,
    );
    const ordinary = await request('auth', {
      email: 'owner.akerman@example.test',
      password: 'Customer-test-password!234',
      role: 'admin',
    });
    assert.equal(ordinary.status, 200);
    assert.equal(ordinary.data.user.role, 'user');
    assert.equal((await request('admin/owner', null, ordinary.data.token)).status, 403);
  } finally {
    process.env.ADMIN_EMAIL = previousEmail;
  }
});
