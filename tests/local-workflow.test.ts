import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { PRICE } from '../server/demo.ts';
import { openLinks } from '../server/links.ts';
import { openPaymentAttempts } from '../server/payment-attempts.ts';
import { openRefundAttempts } from '../server/refund-attempts.ts';
import { reconcilePayments, reconcileRefunds } from '../server/reconcile.ts';
import { participant } from '../experiments/local-pair.mjs';

// Application-level workflow with explicit test doubles: the chain/relayer
// probe below is a fake. Nothing here touches a chain, settles funds, or
// proves Privacy Pools behaviour — it proves the app's own booking, attempt
// and reconciliation state machines compose without duplicates or lost locks.
const TX_HASH = '0x' + '12'.repeat(32);
const fingerprint = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 16);

test('booking to refund lifecycle: unknown outcomes lock, reconciliation resolves, duplicates never reserve', async (t) => {
  // #given a merchant link claimed by a customer who saved a return request;
  // #when the payment response is lost and later reconciled by probe evidence;
  // #then the merchant sees the lifecycle, cancellation records events, and
  // refund approval is durable, duplicate-safe and restart-safe.
  const dir = mkdtempSync(join(tmpdir(), 'return-pair-workflow-'));
  const links = openLinks(':memory:');
  const payments = openPaymentAttempts(join(dir, 'payments.sqlite'));
  const refunds = openRefundAttempts(join(dir, 'refunds.sqlite'));
  const closeQuietly = (store: { close: () => void }) => { try { store.close(); } catch { /* already closed */ } };
  const reopened: { close: () => void }[] = [];
  t.after(() => {
    for (const store of reopened) closeQuietly(store);
    closeQuietly(links); closeQuietly(payments); closeQuietly(refunds);
    rmSync(dir, { recursive: true });
  });

  const charge = await (await participant().connect()).request();
  const destination = await (await participant().connect()).request();
  const link = links.create('host', { title: 'Bookbinding', studio: 'Folio', start: Date.now() + 3600000, charge });
  assert.equal(link.payment.status, 'not_started');
  links.pair('buyer', link.id, destination);
  assert.equal(links.overview('host').funnel.paired, 1);

  // Payment attempt: reserved before any (simulated) submission, then the
  // response is lost. Unknown probes change nothing; a second approval key
  // is refused while the first attempt is unresolved.
  const payment = payments.reserve({
    orderId: link.id, idempotencyKey: 'pay-1', amount: PRICE, asset: 'tBNB', chainId: '97',
    chargeFingerprint: fingerprint(charge), initiatedBy: 'buyer',
  });
  payments.markSubmitting(payment.id);
  payments.markOutcomeUnknown(payment.id);
  assert.throws(
    () => payments.reserve({ orderId: link.id, idempotencyKey: 'pay-2', amount: PRICE, asset: 'tBNB', chainId: '97', chargeFingerprint: fingerprint(charge), initiatedBy: 'buyer' }),
    /existing attempt/i,
  );
  const stillUnknown = await reconcilePayments(payments, async () => ({ outcome: 'unknown' }));
  assert.equal(stillUnknown.unknown, 1);
  assert.equal(payments.get(payment.id)?.status, 'outcome_unknown');
  const confirmed = await reconcilePayments(payments, async () => ({ outcome: 'confirmed', txHash: TX_HASH }));
  assert.equal(confirmed.confirmed, 1);
  assert.equal(payments.get(payment.id)?.txHash, TX_HASH);

  // Cancellation by the owning merchant only; lifecycle is visible in detail.
  assert.throws(() => links.cancel('someone-else', link.id));
  links.cancel('host', link.id);
  const detail = links.detail('host', link.id);
  assert.deepEqual(detail.events.map((e) => e.type), ['created', 'paired', 'cancelled']);
  assert.equal(detail.destinationFingerprint, fingerprint(destination));
  assert.throws(() => links.detail('someone-else', link.id), /unavailable/i);

  // Refund approval: same key replays to the same attempt; a lost response
  // stays locked until a probe conclusively fails it, after which a fresh
  // approval may reserve and then confirm — never two active attempts.
  const refundTerms = {
    orderId: link.id, idempotencyKey: 'refund-1', amount: PRICE, asset: 'native:97',
    destinationFingerprint: fingerprint(destination), approvedBy: 'host',
  };
  const refund = refunds.reserve(refundTerms);
  assert.equal(refunds.reserve(refundTerms).id, refund.id);
  assert.throws(() => refunds.reserve({ ...refundTerms, idempotencyKey: 'refund-2' }), /existing attempt/i);
  refunds.markSubmitting(refund.id);
  refunds.markOutcomeUnknown(refund.id);
  const failedPass = await reconcileRefunds(refunds, async () => ({ outcome: 'failed', reasonCode: 'provider_rejected_never_settles' }));
  assert.equal(failedPass.failed, 1);
  const fresh = refunds.reserve({ ...refundTerms, idempotencyKey: 'refund-2' });
  assert.notEqual(fresh.id, refund.id);
  refunds.markSubmitting(fresh.id);
  const settled = await reconcileRefunds(refunds, async () => ({ outcome: 'confirmed', txHash: TX_HASH }));
  assert.equal(settled.confirmed, 1);
  assert.equal(refunds.get(fresh.id)?.status, 'confirmed');
  assert.throws(() => refunds.reserve({ ...refundTerms, idempotencyKey: 'refund-3' }), /existing attempt/i);

  // Merchant visibility after restart: reopen both attempt stores from disk;
  // terminal states and locks survive, duplicates remain impossible.
  payments.close();
  refunds.close();
  const payments2 = openPaymentAttempts(join(dir, 'payments.sqlite'));
  const refunds2 = openRefundAttempts(join(dir, 'refunds.sqlite'));
  reopened.push(payments2, refunds2);
  assert.equal(payments2.get(payment.id)?.status, 'confirmed');
  assert.equal(refunds2.get(fresh.id)?.status, 'confirmed');
  assert.equal(refunds2.get(refund.id)?.status, 'failed');
  assert.equal(payments2.listStuck().length, 0);
  assert.equal(refunds2.listStuck().length, 0);
});
