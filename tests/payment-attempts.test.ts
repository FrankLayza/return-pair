import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { openPaymentAttempts } from '../server/payment-attempts.ts';

const reserved = {
  orderId: 'link-order-1',
  idempotencyKey: 'payment-approval-1',
  amount: '5000000000000000',
  asset: 'tBNB',
  chainId: '97',
  chargeFingerprint: 'charge-fingerprint-1',
  initiatedBy: 'customer-1',
};

const TX_HASH = '0x' + 'cd'.repeat(32);

test('same approval returns its original durable attempt after restart', (t) => {
  // #given a persistent store; #when the same approval replays after reopen;
  // #then the original attempt and reservation survive unchanged.
  const dir = mkdtempSync(join(tmpdir(), 'return-pair-payment-'));
  const path = join(dir, 'attempts.sqlite');
  const first = openPaymentAttempts(path);
  const attempt = first.reserve(reserved);
  first.close();
  const reopened = openPaymentAttempts(path);
  t.after(() => { reopened.close(); rmSync(dir, { recursive: true }); });
  assert.deepEqual(reopened.reserve(reserved), attempt);
});

test('another approval key cannot reserve while an attempt is active', (t) => {
  // #given a reserved payment; #when a second key is submitted; #then refused.
  const store = openPaymentAttempts(':memory:');
  t.after(store.close);
  store.reserve(reserved);
  assert.throws(() => store.reserve({ ...reserved, idempotencyKey: 'payment-approval-2' }), /existing attempt/i);
});

test('non-97 chains and invalid amounts cannot reserve', (t) => {
  // #given invalid terms; #when reserving; #then nothing is stored.
  const store = openPaymentAttempts(':memory:');
  t.after(store.close);
  assert.throws(() => store.reserve({ ...reserved, chainId: '56' }), /chain 97/i);
  assert.throws(() => store.reserve({ ...reserved, amount: '0' }), /amount/i);
  assert.equal(store.getForOrder(reserved.orderId), null);
});

test('confirmation requires a transaction hash and is terminal', (t) => {
  // #given a submitting attempt; #when confirmed without evidence then with a
  // hash; #then only the evidenced transition lands and no second attempt follows.
  const store = openPaymentAttempts(':memory:');
  t.after(store.close);
  const attempt = store.reserve(reserved);
  store.markSubmitting(attempt.id);
  assert.throws(() => store.markConfirmed(attempt.id, '0x1234'), /transaction hash/i);
  assert.equal(store.get(attempt.id)?.status, 'submitting');
  const confirmed = store.markConfirmed(attempt.id, TX_HASH);
  assert.equal(confirmed.status, 'confirmed');
  assert.equal(confirmed.txHash, TX_HASH);
  assert.deepEqual(store.listEvents(attempt.id).map((e) => e.toStatus), ['reserved', 'submitting', 'confirmed']);
  assert.throws(() => store.reserve({ ...reserved, idempotencyKey: 'payment-approval-2' }), /existing attempt/i);
});

test('unknown outcome stays locked; only conclusive failure releases the order', (t) => {
  // #given a lost submission response; #when a fresh approval is attempted;
  // #then it is refused until reconciliation proves failure, after which a new
  // key may reserve while the failed attempt remains on record.
  const store = openPaymentAttempts(':memory:');
  t.after(store.close);
  const attempt = store.reserve(reserved);
  store.markSubmitting(attempt.id);
  store.markOutcomeUnknown(attempt.id);
  assert.throws(() => store.reserve({ ...reserved, idempotencyKey: 'payment-approval-2' }), /existing attempt/i);
  store.reconcileFailedVerified(attempt.id, 'relayer_rejected_never_settles');
  assert.equal(store.getActiveForOrder(reserved.orderId), null);
  const fresh = store.reserve({ ...reserved, idempotencyKey: 'payment-approval-2' });
  assert.notEqual(fresh.id, attempt.id);
  assert.equal(store.get(attempt.id)?.status, 'failed');
  assert.equal(store.getForOrder(reserved.orderId)?.id, fresh.id);
});

test('listStuck returns submitting and unknown attempts oldest first, excluding reserved', (t) => {
  // #given reserved, submitting and unknown attempts on different orders;
  // #when listing stuck candidates; #then reserved is excluded.
  const store = openPaymentAttempts(':memory:');
  t.after(store.close);
  const a = store.reserve({ ...reserved, orderId: 'order-a', idempotencyKey: 'key-a' });
  const b = store.reserve({ ...reserved, orderId: 'order-b', idempotencyKey: 'key-b' });
  store.reserve({ ...reserved, orderId: 'order-c', idempotencyKey: 'key-c' });
  store.markSubmitting(a.id);
  store.markSubmitting(b.id);
  store.markOutcomeUnknown(b.id);
  assert.deepEqual(store.listStuck().map((x) => x.id), [a.id, b.id]);
  assert.deepEqual(store.listStuck(1).map((x) => x.id), [a.id]);
});
