import assert from 'node:assert/strict';
import { test } from 'node:test';

import { openPaymentAttempts } from '../server/payment-attempts.ts';
import { openRefundAttempts } from '../server/refund-attempts.ts';
import { reconcilePayments, reconcileRefunds, type ProbeResult } from '../server/reconcile.ts';

const TX_HASH = '0x' + 'ef'.repeat(32);

let clock = 1000;
function paymentStoreWith(status: 'submitting' | 'outcome_unknown') {
  const store = openPaymentAttempts(':memory:', () => (clock += 1000));
  const attempt = store.reserve({
    orderId: 'link-order-1', idempotencyKey: 'payment-1', amount: '5000000000000000',
    asset: 'tBNB', chainId: '97', chargeFingerprint: 'fp-1', initiatedBy: 'customer-1',
  });
  store.markSubmitting(attempt.id);
  if (status === 'outcome_unknown') store.markOutcomeUnknown(attempt.id);
  return { store, attempt };
}

test('worker confirms a submitting payment only from probe evidence', async (t) => {
  // #given a submitting payment; #when the probe reports a verified hash;
  // #then the attempt confirms with that hash recorded.
  const { store, attempt } = paymentStoreWith('submitting');
  t.after(store.close);
  const report = await reconcilePayments(store, async () => ({ outcome: 'confirmed', txHash: TX_HASH }));
  assert.deepEqual(report, { examined: 1, confirmed: 1, failed: 0, unknown: 0, errors: 0 });
  assert.equal(store.get(attempt.id)?.status, 'confirmed');
  assert.equal(store.get(attempt.id)?.txHash, TX_HASH);
});

test('worker leaves unknown outcomes locked and marks submitting as explicitly unknown', async (t) => {
  // #given submitting payments whose probe cannot decide; #when reconciled;
  // #then they become outcome_unknown and a second pass still sends nothing.
  const { store, attempt } = paymentStoreWith('submitting');
  t.after(store.close);
  const probe = async (): Promise<ProbeResult> => ({ outcome: 'unknown' });
  const first = await reconcilePayments(store, probe);
  assert.equal(first.unknown, 1);
  assert.equal(store.get(attempt.id)?.status, 'outcome_unknown');
  const second = await reconcilePayments(store, probe);
  assert.equal(second.unknown, 1);
  assert.equal(store.get(attempt.id)?.status, 'outcome_unknown');
  assert.equal(store.listEvents(attempt.id).length, 3);
});

test('worker reconciles an unknown refund to conclusive failure', async (t) => {
  // #given a refund whose submission response was lost; #when the probe proves
  // the attempt can never settle; #then it records failed with the reason.
  const store = openRefundAttempts(':memory:');
  t.after(store.close);
  const attempt = store.reserve({
    orderId: 'order-1', idempotencyKey: 'refund-1', amount: '5000000000000000',
    asset: 'native:97', destinationFingerprint: 'fp-1', approvedBy: 'merchant-1',
  });
  store.markSubmitting(attempt.id);
  store.markOutcomeUnknown(attempt.id);
  const report = await reconcileRefunds(store, async () => ({ outcome: 'failed', reasonCode: 'provider_rejected_never_settles' }));
  assert.deepEqual(report, { examined: 1, confirmed: 0, failed: 1, unknown: 0, errors: 0 });
  assert.equal(store.get(attempt.id)?.status, 'failed');
  assert.equal(store.get(attempt.id)?.failureReason, 'provider_rejected_never_settles');
});

test('a throwing probe resolves nothing and is counted as an error', async (t) => {
  // #given a stuck payment; #when the probe throws (RPC/relayer down);
  // #then the attempt remains locked and the error is reported, not guessed.
  const { store, attempt } = paymentStoreWith('outcome_unknown');
  t.after(store.close);
  const report = await reconcilePayments(store, async () => { throw new Error('RPC unavailable'); });
  assert.deepEqual(report, { examined: 1, confirmed: 0, failed: 0, unknown: 1, errors: 1 });
  assert.equal(store.get(attempt.id)?.status, 'outcome_unknown');
});

test('worker honours the batch limit', async (t) => {
  // #given two stuck payments; #when reconciled with limit 1; #then only the
  // oldest attempt is examined in this pass.
  const { store, attempt } = paymentStoreWith('submitting');
  t.after(store.close);
  const other = store.reserve({
    orderId: 'link-order-2', idempotencyKey: 'payment-2', amount: '5000000000000000',
    asset: 'tBNB', chainId: '97', chargeFingerprint: 'fp-2', initiatedBy: 'customer-1',
  });
  store.markSubmitting(other.id);
  const seen: string[] = [];
  const report = await reconcilePayments(store, async (a) => { seen.push(a.id); return { outcome: 'unknown' }; }, 1);
  assert.equal(report.examined, 1);
  assert.deepEqual(seen, [attempt.id]);
});
