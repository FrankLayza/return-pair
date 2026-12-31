import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

import { openRefundAttempts } from '../server/refund-attempts.ts';

const approved = {
  orderId: 'order-1',
  idempotencyKey: 'approval-1',
  amount: '5000000000000000',
  asset: 'native:97',
  destinationFingerprint: 'fingerprint-1',
  approvedBy: 'merchant-1',
};

test('same approval returns its original durable attempt after restart', (t) => {
  // #given an isolated persistent store; #when the same approval is replayed after reopen;
  // #then the original attempt and reservation survive.
  const dir = mkdtempSync(join(tmpdir(), 'return-pair-attempt-'));
  const path = join(dir, 'attempts.sqlite');
  const first = openRefundAttempts(path);
  const attempt = first.reserve(approved);
  first.close();
  const reopened = openRefundAttempts(path);
  t.after(() => { reopened.close(); rmSync(dir, { recursive: true }); });
  assert.deepEqual(reopened.reserve(approved), attempt);
});

test('a second approval for the same order cannot reserve another attempt', (t) => {
  // #given a reserved refund; #when another key is submitted; #then only one attempt exists.
  const store = openRefundAttempts(':memory:');
  t.after(store.close);
  store.reserve(approved);
  assert.throws(() => store.reserve({ ...approved, idempotencyKey: 'approval-2' }), /existing attempt/i);
});

test('two independent database connections cannot reserve different refunds for one order', (t) => {
  // #given a shared SQLite file; #when two connections reserve; #then the second is refused.
  const dir = mkdtempSync(join(tmpdir(), 'return-pair-attempt-'));
  const path = join(dir, 'attempts.sqlite');
  const first = openRefundAttempts(path);
  const second = openRefundAttempts(path);
  t.after(() => { first.close(); second.close(); rmSync(dir, { recursive: true }); });
  first.reserve(approved);
  assert.throws(() => second.reserve({ ...approved, idempotencyKey: 'approval-2' }), /existing attempt/i);
});

test('an unknown submission outcome remains locked across restart', (t) => {
  // #given a submission in progress; #when its response is lost and the store reopens;
  // #then another approval cannot create a send.
  const dir = mkdtempSync(join(tmpdir(), 'return-pair-attempt-'));
  const path = join(dir, 'attempts.sqlite');
  const first = openRefundAttempts(path);
  const attempt = first.reserve(approved);
  first.markSubmitting(attempt.id);
  first.markOutcomeUnknown(attempt.id);
  first.close();
  const reopened = openRefundAttempts(path);
  t.after(() => { reopened.close(); rmSync(dir, { recursive: true }); });
  assert.equal(reopened.get(attempt.id)?.status, 'outcome_unknown');
  assert.throws(() => reopened.reserve({ ...approved, idempotencyKey: 'approval-2' }), /existing attempt/i);
});

test('an idempotency key cannot be reused with different settlement terms', (t) => {
  // #given an existing reservation; #when its destination is changed; #then it is rejected.
  const store = openRefundAttempts(':memory:');
  t.after(store.close);
  store.reserve(approved);
  assert.throws(() => store.reserve({ ...approved, destinationFingerprint: 'other' }), /different terms/i);
});

test('a missing or nonpositive amount cannot reserve a refund', (t) => {
  // #given invalid monetary terms; #when reserving; #then no attempt is stored.
  const store = openRefundAttempts(':memory:');
  t.after(store.close);
  assert.throws(() => store.reserve({ ...approved, amount: '0' }), /amount/i);
  assert.equal(store.getForOrder(approved.orderId), null);
});

test('an outcome cannot be declared unknown before submission starts', (t) => {
  // #given a reserved but unsent attempt; #when marking it unknown; #then state stays reserved.
  const store = openRefundAttempts(':memory:');
  t.after(store.close);
  const attempt = store.reserve(approved);
  assert.throws(() => store.markOutcomeUnknown(attempt.id), /state/i);
  assert.equal(store.get(attempt.id)?.status, 'reserved');
});

const TX_HASH = '0x' + 'ab'.repeat(32);

test('a submitting attempt confirms only with a transaction hash and records audit events', (t) => {
  // #given a reserved attempt moved to submitting; #when confirmed without evidence
  // then with a hash; #then only the evidenced transition lands and events show the path.
  const store = openRefundAttempts(':memory:');
  t.after(store.close);
  const attempt = store.reserve(approved);
  store.markSubmitting(attempt.id);
  assert.throws(() => store.markConfirmed(attempt.id, 'not-a-hash'), /transaction hash/i);
  assert.equal(store.get(attempt.id)?.status, 'submitting');
  const confirmed = store.markConfirmed(attempt.id, TX_HASH.toUpperCase().replace('0X', '0x'));
  assert.equal(confirmed.status, 'confirmed');
  assert.equal(confirmed.txHash, TX_HASH);
  assert.deepEqual(
    store.listEvents(attempt.id).map((e) => [e.fromStatus, e.toStatus]),
    [[null, 'reserved'], ['reserved', 'submitting'], ['submitting', 'confirmed']],
  );
});

test('confirmed is terminal: no further transition and no second attempt for the order', (t) => {
  // #given a confirmed refund; #when another approval or transition is attempted;
  // #then the confirmed attempt stays the only one.
  const store = openRefundAttempts(':memory:');
  t.after(store.close);
  const attempt = store.reserve(approved);
  store.markSubmitting(attempt.id);
  store.markConfirmed(attempt.id, TX_HASH);
  assert.throws(() => store.markOutcomeUnknown(attempt.id), /state/i);
  assert.throws(() => store.reconcileConfirmed(attempt.id, TX_HASH), /state/i);
  assert.throws(() => store.reserve({ ...approved, idempotencyKey: 'approval-2' }), /existing attempt/i);
  assert.equal(store.getActiveForOrder(approved.orderId)?.id, attempt.id);
});

test('an unknown outcome reconciles to confirmed or conclusively failed, never skipping evidence', (t) => {
  // #given a lost submission response; #when reconciled with a hash; #then confirmed.
  // #given a lost response with no hash; #when failed without a reason code; #then refused.
  const store = openRefundAttempts(':memory:');
  t.after(store.close);
  const attempt = store.reserve(approved);
  store.markSubmitting(attempt.id);
  store.markOutcomeUnknown(attempt.id);
  assert.throws(() => store.reconcileFailedVerified(attempt.id, 'Timeout!'), /reason code/i);
  assert.equal(store.get(attempt.id)?.status, 'outcome_unknown');
  const reconciled = store.reconcileConfirmed(attempt.id, TX_HASH);
  assert.equal(reconciled.status, 'confirmed');
  assert.equal(reconciled.txHash, TX_HASH);
});

test('only a conclusively failed attempt releases the order for a fresh approval', (t) => {
  // #given an attempt conclusively failed by the provider; #when a new approval key is
  // submitted; #then a new attempt is reserved while the old one remains failed.
  // #when the original key is replayed; #then the failed attempt itself is returned.
  const store = openRefundAttempts(':memory:');
  t.after(store.close);
  const failed = store.reserve(approved);
  store.markSubmitting(failed.id);
  store.markOutcomeUnknown(failed.id);
  store.reconcileFailedVerified(failed.id, 'provider_rejected_never_settles');
  assert.equal(store.getActiveForOrder(approved.orderId), null);
  assert.deepEqual(store.reserve(approved), store.get(failed.id));
  const fresh = store.reserve({ ...approved, idempotencyKey: 'approval-2' });
  assert.notEqual(fresh.id, failed.id);
  assert.equal(store.get(failed.id)?.status, 'failed');
  assert.equal(store.get(failed.id)?.failureReason, 'provider_rejected_never_settles');
  assert.equal(store.getForOrder(approved.orderId)?.id, fresh.id);
  assert.throws(() => store.reserve({ ...approved, idempotencyKey: 'approval-3' }), /existing attempt/i);
});

test('a v1 store migrates to v2 without losing the locked attempt', (t) => {
  // #given a database at user_version 1 with an unknown-outcome attempt;
  // #when reopened by the v2 store; #then the attempt survives and stays locked.
  const dir = mkdtempSync(join(tmpdir(), 'return-pair-attempt-'));
  const path = join(dir, 'attempts.sqlite');
  const v1 = new DatabaseSync(path);
  v1.exec(`CREATE TABLE refund_attempts (
    id TEXT PRIMARY KEY, orderId TEXT NOT NULL UNIQUE, idempotencyKey TEXT NOT NULL UNIQUE,
    amount TEXT NOT NULL, asset TEXT NOT NULL, destinationFingerprint TEXT NOT NULL,
    approvedBy TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('reserved','submitting','outcome_unknown')),
    createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
  ); PRAGMA user_version=1`);
  v1.prepare(`INSERT INTO refund_attempts VALUES(?,?,?,?,?,?,?,'outcome_unknown',?,?)`)
    .run('attempt-v1', approved.orderId, approved.idempotencyKey, approved.amount, approved.asset,
      approved.destinationFingerprint, approved.approvedBy, 1000, 1000);
  v1.close();
  const store = openRefundAttempts(path);
  t.after(() => { store.close(); rmSync(dir, { recursive: true }); });
  assert.equal(store.get('attempt-v1')?.status, 'outcome_unknown');
  assert.equal(store.get('attempt-v1')?.txHash, null);
  assert.throws(() => store.reserve({ ...approved, idempotencyKey: 'approval-2' }), /existing attempt/i);
  assert.equal(store.reconcileConfirmed('attempt-v1', TX_HASH).status, 'confirmed');
});
