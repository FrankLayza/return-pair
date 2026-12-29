import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as sdk from '@0xbow/privacy-pools-v2-sdk';
import { withRelayer } from './local-relayer.mjs';
import { readPair } from '../server/requests.ts';
import { withLocalPool } from './local-pool.mjs';
import { services, register, deposit, requestStore, active, receive, appendLeaves, send, noteEvents } from './pool-session.mjs';

function aspState(pool) {
  const { leaves, publishedRoot } = pool.asp.getState();
  return { leaves, publishedRoot };
}

// Resolve only on process exit. A returned payment hash alone does not
// establish that the buyer has actually gone offline.
function visit(job, respond, onExit) {
  return new Promise((resolve, reject) => {
    const child = fork(new URL('./buyer.mjs', import.meta.url), [], { serialization: 'advanced', timeout: 120000 });
    let result, failure;
    child.on('error', reject);
    child.on('message', async message => {
      try {
        if (message.type === 'done') result = message.result;
        else child.send(await respond(message));
      } catch (error) {
        failure = error;
        child.kill();
      }
    });
    child.once('exit', status => {
      if (failure || status !== 0 || !result) return reject(failure ?? Error(`Buyer ${job.stage} failed`));
      try { onExit?.(job.stage, child.pid); resolve(result); } catch (error) { reject(error); }
    });
    child.send(job);
  });
}

export async function rehearsal({ beforeRefund, submitRefund, onBuyerExit } = {}) {
  const svc = await services();
  return withLocalPool(local => withRelayer(local, async pool => {
    const merchant = await register(pool, svc, pool.merchant);
    const merchantStore = requestStore(svc, merchant);
    const charge = await merchantStore.issue();
    const trees = { stateLeaves: [], keystoreLeaves: [merchant.leaf] };
    const { chainId, rpcUrl, buyer, operator, vault, registry, keystore, entry, relay, relayUrl } = pool;
    const config = { chainId, rpcUrl, buyer, operator, vault, registry, keystore, entry, relay, relayUrl,
      aspPublicKey: pool.asp.publicKeyHex };
    const balance = () => pool.client.getBalance({ address: operator });
    const transactions = () => pool.client.getTransactionCount({ address: operator });
    const startingNonce = await transactions();
    const before = await balance();
    const dir = await mkdtemp(join(tmpdir(), 'return-pair-buyer-'));
    // Stand-in for a user-held unlock code. Only the runner retains it across visits.
    const code = randomBytes(32);
    const job = { config, file: join(dir, 'checkout.bin'), code, order: randomUUID(), charge };
    try {
      let pair, feeNote, vaultAfterDeposit;
      async function respond(message) {
        if (message.type === 'approve') {
          const { published, txId, root } = await pool.asp.approveLabel(message.label);
          return { approval: { published, txId, root }, state: aspState(pool) };
        }
        assert.ok(message.type === 'pair' && !pair && charge === message.charge);
        pair = readPair(charge, message.destination, sdk.NATIVE_ASSET_ADDRESS);
        trees.keystoreLeaves.push(message.leaf);
        const receipt = await pool.confirm(message.depositHash);
        appendLeaves(pool, receipt, trees.stateLeaves);
        assert.equal(merchant.scan(noteEvents(pool, receipt)).length, 0);
        vaultAfterDeposit = await pool.client.getBalance({ address: vault.address });
        const reserve = await deposit(pool, svc, merchant, 2000000000000000n);
        appendLeaves(pool, reserve.receipt, trees.stateLeaves);
        feeNote = await active(pool, svc, merchant.ownerAddress, reserve.note);
        return { charge, destination: message.destination, trees, state: aspState(pool) };
      }
      const paid = await visit({ ...job, stage: 'checkout', aspState: aspState(pool) }, respond, onBuyerExit);
      const paidReceipt = await pool.confirm(paid.hash);
      appendLeaves(pool, paidReceipt, trees.stateLeaves);
      const payment = await receive(pool, svc, merchant, merchantStore, pair.charge, paidReceipt);
      const returned = await send(pool, svc, trees, merchant, [payment, feeNote], pair.destination, beforeRefund, submitRefund);
      const cost = receipt => receipt.gasUsed * receipt.effectiveGasPrice;
      const feesCollected = await balance() - before + cost(paidReceipt) + returned.cost;
      await assert.rejects(pool.client.simulateContract({ ...vault, functionName: 'transact',
        account: operator, args: returned.args }),
        error => /PoolVault_(CommitmentAlreadyUsed|NullifierAlreadySpent)/.test(error.message));
      const spend = 3800000000000000n;
      const next = sdk.parsePaymentRequest(await merchantStore.issue(spend));
      const spent = await visit({ ...job, stage: 'recovery', refundHash: returned.receipt.transactionHash,
        trees, next, aspState: aspState(pool) }, () => { throw Error('Unexpected recovery request'); }, onBuyerExit);
      const spentReceipt = await pool.confirm(spent.hash);
      const secondPayment = await receive(pool, svc, merchant, merchantStore, next, spentReceipt, spend);
      const quotes = [paid.fee, returned.fee, spent.fee];
      const operatorNet = [paid.fee - cost(paidReceipt), returned.fee - returned.cost, spent.fee - cost(spentReceipt)];
      assert.equal(await balance() - before, operatorNet.reduce((sum, amount) => sum + amount, 0n));
      return { chainId: await pool.client.getChainId(), registered: new Set(trees.keystoreLeaves).size,
        buyerDiscovered: paid.buyerDiscovered, vaultAfterDeposit, registryRoot: paid.registryRoot,
        mockRoot: paid.mockRoot, receiptCount: paid.receiptCount, payment: BigInt(payment.value),
        refund: spent.refund, feesCollected, quotes, operatorNet, replayBlocked: true,
        reconciled: returned.reconciled, operatorTransactions: await transactions() - startingNonce,
        recoveredSpend: BigInt(secondPayment.value), refundChange: spent.refundChange,
        finalVault: await pool.client.getBalance({ address: vault.address }) };
    } finally {
      code.fill(0);
      await rm(dir, { recursive: true, force: true });
    }
  }));
}
