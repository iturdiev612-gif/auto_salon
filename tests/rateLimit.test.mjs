import test from 'node:test';
import assert from 'node:assert/strict';
import { enforceRateLimit } from '../server/rateLimit.js';

test('Vercel rate limits use shared expiring counters and never store raw addresses', async () => {
  const before = { node: process.env.NODE_ENV, vercel: process.env.VERCEL };
  process.env.NODE_ENV = 'production';
  process.env.VERCEL = '1';
  let commands = [];
  try {
    const req = { method: 'POST', headers: { 'x-forwarded-for': '192.0.2.123' } };
    const command = async (value) => {
      commands.push(value);
      return 31;
    };
    await assert.rejects(
      () => enforceRateLimit(req, 'auth', command),
      (error) => error.status === 429,
    );
    assert.equal(commands[0][0], 'EVAL');
    assert.match(commands[0][1], /EXPIRE/);
    assert.doesNotMatch(commands[0][3], /192\.0\.2/);
    await enforceRateLimit({ ...req, method: 'GET' }, 'auth', command);
    assert.equal(commands.length, 1);
    await enforceRateLimit(req, 'orders', command);
    assert.equal(commands.length, 1);
  } finally {
    if (before.node === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = before.node;
    if (before.vercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = before.vercel;
  }
});
