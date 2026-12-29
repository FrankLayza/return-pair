import assert from 'node:assert/strict';
import { rehearsal } from './rehearsal.mjs';

try {
  let checked = false, lostResponse = false;
  const lifecycle = [];
  const result = await rehearsal({
    onBuyerExit(stage, pid) {
      assert.ok(Number.isInteger(pid) && pid !== process.pid);
      lifecycle.push(stage);
    },
    async submitRefund(submit, payload) {
      lifecycle.push('refund');
      await submit(payload);
      lostResponse = true;
      throw Error('Submission response lost');
    },
    async beforeRefund({ submit, payload, getBlock, checkFunds }) {
      assert.deepEqual(lifecycle, ['checkout'], 'Buyer must exit before refund');
      const block = await getBlock();
      const c = payload.signedFeeCommitment;
      const withQuote = change => ({ ...payload, signedFeeCommitment: { ...c, ...change } });
      await assert.rejects(submit(withQuote({ expiration: Date.now() - 1000 })), { name: 'FeeCommitmentExpired' });
      await assert.rejects(submit(withQuote({ feeAmount: (BigInt(c.feeAmount) + 1n).toString() })), /HTTP 400.*Invalid fee commitment/);
      assert.throws(() => checkFunds(BigInt(c.feeAmount) - 1n), /Insufficient fee reserve/);
      assert.equal(await getBlock(), block);
      checked = true;
    },
  });
  assert.deepEqual(lifecycle, ['checkout', 'refund', 'recovery']);
  console.log('PASS: checkout process exited before refund; fresh buyer process restored the encrypted checkout.');
  assert.ok(lostResponse && result.reconciled, 'Did not reconcile the lost refund response');
  assert.equal(result.operatorTransactions, 3);
  console.log('PASS: located the refund without the returned hash, with exactly three operator transactions.');
  assert.ok(checked, 'Missing rejection checks');
  console.log('PASS: expired or altered quote and insufficient refund reserve blocked before broadcast.');
  assert.equal(result.chainId, 97);
  assert.equal(result.registered, 2);
  assert.equal(result.vaultAfterDeposit, 6_500_000_000_000_000n);
  assert.equal(result.buyerDiscovered, result.vaultAfterDeposit);
  assert.equal(result.receiptCount, 1);
  assert.ok(result.registryRoot > 0n);
  assert.equal(result.registryRoot, result.mockRoot);
  console.log('PASS: two registrations, mined deposit, encrypted discovery and mock ASP publication.');
  assert.equal(result.payment, 5000000000000000n);
  assert.equal(result.refund, result.payment);
  assert.equal(result.quotes.length, 3);
  assert.ok(result.quotes.every(fee => fee > 0n));
  assert.equal(result.feesCollected, result.quotes[0] + result.quotes[1]);
  assert.equal(result.replayBlocked, true);
  assert.ok(result.operatorNet.every(amount => amount >= 0n), 'Rehearsal quote below measured cost');
  console.log('PASS: paid and refunded the full amount, funded two relay fees and rejected replay.');
  assert.equal(result.recoveredSpend, 3800000000000000n);
  assert.equal(result.refundChange, 1200000000000000n - result.quotes[2]);
  assert.equal(result.finalVault, 8500000000000000n - result.feesCollected - result.quotes[2]);
  console.log('PASS: recovered refund spent from a reloaded request; change and vault balance match.');
  process.exit(0);
} catch (error) {
  // Do not dump transaction payloads, witness data or SDK objects on failure.
  console.error(error.name, (error.shortMessage ?? error.message).split('\n')[0].replace(/0x[0-9a-f]{40,}/gi, '[redacted]').slice(0,190));
  console.error(error.stack?.split('\n').filter(l => l.includes('/experiments/')).slice(0,4).join('\n'));
  process.exit(1);
}
