import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
