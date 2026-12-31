import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { openAccounts } from '../server/accounts.ts';
import { openLinks } from '../server/links.ts';
import { openDemo } from '../server/demo.ts';
import { createLinksHandler } from '../server/http/links.ts';
import { createDemoHandler } from '../server/http/demo.ts';

const host = '127.0.0.1:5199';
const origin = `http://${host}`;

function mockReq(body: unknown, headers: Record<string, string> = {}) {
  const req = Readable.from([Buffer.from(JSON.stringify(body))]) as Readable & {
    method: string;
    headers: Record<string, string>;
  };
  req.method = 'POST';
  req.headers = {
    origin,
    host,
    'content-type': 'application/json',
    ...headers,
  };
  return req;
}

function mockRes() {
  const res = {
    statusCode: 200,
    headers: new Map<string, string>(),
    body: '',
    setHeader(name: string, value: string) {
      this.headers.set(name.toLowerCase(), value);
    },
    end(chunk?: string) {
      if (chunk) this.body += chunk;
      return this;
    },
  };
  return res;
}

test('links handler returns 200 null profile for an anonymous session', async (t) => {
  const accounts = openAccounts(':memory:');
  const links = openLinks(':memory:');
  t.after(() => {
    accounts.close();
    links.close();
  });
  const handler = createLinksHandler(accounts, links);
  const res = mockRes();
  await handler(mockReq({ action: 'profile' }) as never, res as never);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body, 'null');
});

test('links handler rejects a cross-origin request with 403', async (t) => {
  const accounts = openAccounts(':memory:');
  const links = openLinks(':memory:');
  t.after(() => {
    accounts.close();
    links.close();
  });
  const handler = createLinksHandler(accounts, links);
  const res = mockRes();
  await handler(
    mockReq({ action: 'profile' }, { origin: 'http://127.0.0.1:6000' }) as never,
    res as never,
  );
  assert.equal(res.statusCode, 403);
  assert.equal(res.body, '{}');
});

test('links handler returns 409 for an unknown booking action', async (t) => {
  const accounts = openAccounts(':memory:');
  const links = openLinks(':memory:');
  t.after(() => {
    accounts.close();
    links.close();
  });
  const handler = createLinksHandler(accounts, links);
  const res = mockRes();
  await handler(mockReq({ action: 'nope' }) as never, res as never);
  assert.equal(res.statusCode, 409);
  assert.deepEqual(JSON.parse(res.body), { error: 'Unknown booking action.' });
});

test('links handler returns 401 for merchant list without a session', async (t) => {
  const accounts = openAccounts(':memory:');
  const links = openLinks(':memory:');
  t.after(() => {
    accounts.close();
    links.close();
  });
  const handler = createLinksHandler(accounts, links);
  const res = mockRes();
  await handler(mockReq({ action: 'list' }) as never, res as never);
  assert.equal(res.statusCode, 401);
  assert.deepEqual(JSON.parse(res.body), { error: 'Sign in to your merchant account again.' });
});

test('demo handler lists simulated bookings without touching booking links', async (t) => {
  const store = openDemo(':memory:');
  const accounts = openAccounts(':memory:');
  const links = openLinks(':memory:');
  t.after(() => {
    store.close();
    accounts.close();
    links.close();
  });
  const handler = createDemoHandler(store);
  const res = mockRes();
  await handler(mockReq({ type: 'list' }) as never, res as never);
  assert.equal(res.statusCode, 200);
  const bookings = JSON.parse(res.body) as Array<{ buyer: string; state: string }>;
  assert.equal(bookings.length, 2);
  assert.ok(bookings.every((b) => b.buyer === 'Alice' || b.buyer === 'Bob'));
  // Booking namespace is untouched by the demo lifecycle.
  assert.deepEqual(links.list('anyone'), []);
});

test('demo handler rejects wrong origin with 403', async (t) => {
  const store = openDemo(':memory:');
  t.after(store.close);
  const handler = createDemoHandler(store);
  const res = mockRes();
  await handler(
    mockReq({ type: 'list' }, { origin: 'http://127.0.0.1:6000' }) as never,
    res as never,
  );
  assert.equal(res.statusCode, 403);
  assert.deepEqual(JSON.parse(res.body), { error: 'Use the local demo page.' });
});
