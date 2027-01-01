import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { openLinks } from '../server/links.ts';
import { PRICE } from '../server/demo.ts';
import { participant } from '../experiments/local-pair.mjs';

test('one workshop link pairs once, remains private to its sessions and can be closed only by its organizer', async t => {
  const store = openLinks(':memory:');
  t.after(store.close);
  const charge = await (await participant().connect()).request();
  const request = await (await participant().connect()).request();
  const details = { title: 'Bookbinding', studio: 'Folio', start: Date.now() + 3600000, charge };
  const link = store.create('host', details);
  assert.equal(store.create('host', details).id, link.id);
  assert.deepEqual(store.list('other'), []);
  assert.equal(store.view('other', link.id).title, details.title);
  assert.throws(() => store.cancel('other', link.id));
  assert.throws(() => store.pair('buyer', link.id, charge));
  const paired = store.pair('buyer', link.id, request);
  assert.equal(paired.destination, request);
  assert.equal(store.pair('buyer', link.id, request).destination, request);
  assert.equal(store.list('host')[0].destination, request);
  assert.ok(!store.view('other', link.id).destination);
  assert.throws(() => store.pair('other', link.id, request));
  store.cancel('host', link.id);
  assert.equal(store.view('buyer', link.id).status, 'cancelled');
  assert.throws(() => store.pair('buyer', link.id, request));
});

test('payment summary is server-derived and never claims settlement', async t => {
  // #given an open then paired link; #when viewed; #then payment is not_started
  // with the authoritative price and no attempt or hash, then not_applicable after close.
  const store = openLinks(':memory:');
  t.after(store.close);
  const charge = await (await participant().connect()).request();
  const request = await (await participant().connect()).request();
  const before = Date.now();
  const link = store.create('host', { title: 'Bookbinding', studio: 'Folio', start: before + 3600000, charge });
  assert.ok(link.createdAt >= before);
  assert.equal(link.pairedAt, 0);
  assert.deepEqual(link.payment, {
    status: 'not_started', reason: 'payments_paused', amount: PRICE, asset: 'tBNB', chainId: 97, attemptId: null, txHash: null,
  });
  assert.deepEqual(link.refund, { status: 'none', reason: 'no_payment_made' });
  const paired = store.pair('buyer', link.id, request);
  assert.ok(paired.pairedAt >= link.createdAt);
  assert.equal(paired.payment.status, 'not_started');
  store.cancel('host', link.id);
  const closed = store.view('host', link.id);
  assert.equal(closed.payment.status, 'not_applicable');
  assert.equal(closed.payment.reason, 'booking_closed');
});

test('an expired link reports an expired payment summary', async t => {
  // #given a link whose workshop start/deadline passes; #when viewed; #then both
  // link and payment statuses are expired, still without any attempt.
  const store = openLinks(':memory:');
  t.after(store.close);
  const charge = await (await participant().connect()).request();
  const link = store.create('host', { title: 'Bookbinding', studio: 'Folio', start: Date.now() + 1200, charge });
  await new Promise((resolve) => setTimeout(resolve, 1300));
  const viewed = store.view('host', link.id);
  assert.equal(viewed.status, 'expired');
  assert.equal(viewed.payment.status, 'expired');
  assert.equal(viewed.payment.reason, 'request_expired');
  assert.equal(viewed.payment.txHash, null);
});

test('a pre-timestamp store migrates in place with unknown times as zero', async t => {
  // #given a user_version 0 database with the old links shape; #when reopened;
  // #then rows survive, timestamps read 0 (unknown), and pairing still works.
  const dir = mkdtempSync(join(tmpdir(), 'return-pair-links-'));
  const path = join(dir, 'links.sqlite');
  const charge = await (await participant().connect()).request();
  const request = await (await participant().connect()).request();
  const legacy = new DatabaseSync(path);
  legacy.exec(`CREATE TABLE links(id TEXT PRIMARY KEY, host TEXT NOT NULL, title TEXT NOT NULL,
    studio TEXT NOT NULL, start INTEGER NOT NULL, charge TEXT NOT NULL, chargeSlot TEXT UNIQUE NOT NULL,
    deadline INTEGER NOT NULL, buyer TEXT, destination TEXT, returnSlot TEXT UNIQUE, closed INTEGER DEFAULT 0)`);
  const chargeSlot = BigInt(JSON.parse(charge).noteAddressHashes[0]).toString();
  const start = Date.now() + 3600000;
  legacy.prepare('INSERT INTO links(id,host,title,studio,start,charge,chargeSlot,deadline) VALUES(?,?,?,?,?,?,?,?)')
    .run('legacy-1', 'host', 'Bookbinding', 'Folio', start, charge, chargeSlot, start);
  legacy.close();
  const store = openLinks(path);
  t.after(() => { store.close(); rmSync(dir, { recursive: true }); });
  const viewed = store.view('host', 'legacy-1');
  assert.equal(viewed.createdAt, 0);
  assert.equal(viewed.payment.status, 'not_started');
  const paired = store.pair('buyer', 'legacy-1', request);
  assert.ok(paired.pairedAt > 0);
  assert.equal(paired.createdAt, 0);
});

test('merchant overview counts link states and list filters by owner, text and status', async t => {
  // #given links in open, paired and closed states across two hosts;
  // #when the owner asks for overview and filtered lists; #then counts match
  // persisted states only and other hosts' rows never appear.
  const store = openLinks(':memory:');
  t.after(store.close);
  const mk = async (title: string) => (await participant().connect()).request().then(charge =>
    store.create('host', { title, studio: 'Folio', start: Date.now() + 3600000, charge }));
  const a = await mk('Bookbinding basics');
  const b = await mk('Journal workshop');
  const c = await mk('Bookbinding advanced');
  const other = store.create('other-host', { title: 'Bookbinding basics', studio: 'Folio', start: Date.now() + 3600000, charge: await (await participant().connect()).request() });
  store.pair('buyer', b.id, await (await participant().connect()).request());
  store.cancel('host', c.id);
  const overview = store.overview('host');
  assert.deepEqual(
    { total: overview.total, awaitingBuyer: overview.awaitingBuyer, returnSaved: overview.returnSaved, closed: overview.closed, expired: overview.expired },
    { total: 3, awaitingBuyer: 1, returnSaved: 1, closed: 1, expired: 0 },
  );
  assert.deepEqual(overview.funnel, { created: 3, paired: 1 });
  assert.equal(overview.createdLast7Days.length, 7);
  assert.equal(overview.createdLast7Days.reduce((sum, day) => sum + day.count, 0), 3);
  assert.equal(overview.createdLast7Days[6].count, 3);
  const otherOverview = store.overview('other-host');
  assert.equal(otherOverview.total, 1);
  assert.equal(otherOverview.funnel.paired, 0);
  assert.deepEqual(store.list('host', { query: 'bookbinding' }).map(l => l.id).sort(), [a.id, c.id].sort());
  assert.deepEqual(store.list('host', { status: 'paired' }).map(l => l.id), [b.id]);
  assert.deepEqual(store.list('host', { query: 'folio', status: 'cancelled' }).map(l => l.id), [c.id]);
  assert.equal(store.list('host', { query: 'no-such-workshop' }).length, 0);
  assert.throws(() => store.list('host', { status: 'bogus' }), /filter/i);
  assert.ok(!store.list('host').some(l => l.id === other.id));
});

test('merchant detail is owner-only and carries lifecycle events and a destination fingerprint', async t => {
  // #given a paired then closed booking; #when its host opens detail and another
  // merchant tries; #then only the host sees events/fingerprint and re-close is idempotent.
  const store = openLinks(':memory:');
  t.after(store.close);
  const charge = await (await participant().connect()).request();
  const request = await (await participant().connect()).request();
  const link = store.create('host', { title: 'Bookbinding', studio: 'Folio', start: Date.now() + 3600000, charge });
  assert.equal(store.view('buyer', link.id).destinationFingerprint, null);
  store.pair('buyer', link.id, request);
  const detail = store.detail('host', link.id);
  assert.equal(detail.status, 'paired');
  assert.ok(detail.destinationFingerprint && detail.destinationFingerprint.length === 16);
  assert.deepEqual(detail.events.map(e => [e.type, e.actor]), [['created', 'merchant'], ['paired', 'customer']]);
  assert.throws(() => store.detail('other-host', link.id), /unavailable/i);
  assert.throws(() => store.pair('buyer', link.id, request) && store.detail('other-host', link.id), /unavailable/i);
  store.cancel('host', link.id);
  const closed = store.cancel('host', link.id);
  assert.ok(closed.closedAt > 0);
  const after = store.detail('host', link.id);
  assert.deepEqual(after.events.map(e => e.type), ['created', 'paired', 'cancelled']);
  assert.equal(after.events.filter(e => e.type === 'cancelled').length, 1);
  assert.equal(after.payment.status, 'not_applicable');
});
