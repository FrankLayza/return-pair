// One disposable buyer process per checkout or return visit. Only public
// request data, chain evidence and test measurements go back to the runner.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import * as sdk from '@0xbow/privacy-pools-v2-sdk';
import { localAccess } from './local-pool.mjs';
import { transferClient } from './local-relayer.mjs';
import { services, register, session, deposit, requestStore, active, receive, send, noteEvents } from './pool-session.mjs';
import { loadRecovery, saveRecovery } from './buyer-recovery.mjs';
import { readPair } from '../server/requests.ts';

async function exchange(message) {
  const reply = once(process, 'message');
  process.send(message);
  return (await reply)[0];
}

async function run({ stage, config, aspState, file, code, order, charge, refundHash, trees, next }) {
  const access = localAccess(config.rpcUrl);
  assert.equal(await access.client.getChainId(), 97);
  const info = await access.client.request({ method: 'anvil_nodeInfo' });
  assert.ok(!info.forkConfig?.forkUrl);
  const asp = { publicKeyHex: config.aspPublicKey, getState: () => aspState,
    async approveLabel(label) {
      const response = await exchange({ type: 'approve', label });
      aspState = response.state;
      return response.approval;
    } };
  const pool = transferClient({ ...config, ...access, asp }, config.relayUrl);
  const svc = await services();
  const scope = { owner: pool.buyer, chainId: pool.chainId, vault: pool.vault.address, order };
  async function restore() {
    const saved = await loadRecovery(file, code, scope);
    const buyer = session(svc, saved.identity);
    assert.ok(buyer.ownerAddress === scope.owner && saved.charge === charge);
    const storage = new sdk.InMemoryStorageService();
    await storage.set(saved.key, saved.value);
    const store = requestStore(svc, buyer, storage);
    const [record] = await (await store.open()).getOpenRequests();
    const destination = sdk.parsePaymentRequest(saved.destination);
    assert.ok(record && record.paymentId === destination.paymentId &&
      record.noteAddressHashes[0] === destination.noteAddressHashes[0] &&
      record.paymentPubKey === destination.paymentPubKey && record.tag === destination.tag &&
      record.amount === destination.amount && record.tokenId === destination.tokenId);
    return { buyer, store, destination };
  }
  if (stage === 'checkout') {
    const original = await register(pool, svc, pool.buyer);
    const funding = await deposit(pool, svc, original, 6500000000000000n);
    const storage = new sdk.InMemoryStorageService();
    // Capture the serialized SDK state via its storage interface, before Pay.
    let snapshot;
    const store = requestStore(svc, original, {
      get: key => storage.get(key),
      async set(key, value) { snapshot = { key, value }; await storage.set(key, value); },
    });
    const destination = await store.issue();
    const pair = readPair(charge, destination, sdk.NATIVE_ASSET_ADDRESS);
    await saveRecovery(file, code, scope, { identity: original.identity, charge, destination, ...snapshot });
    const { buyer } = await restore();
    assert.ok(buyer.leaf === original.leaf);
    const ack = await exchange({ type: 'pair', charge, destination, leaf: buyer.leaf,
      depositHash: funding.receipt.transactionHash });
    assert.ok(ack.charge === charge && ack.destination === destination);
    aspState = ack.state;
    const input = await active(pool, svc, buyer.ownerAddress, funding.note);
    const paid = await send(pool, svc, ack.trees, buyer, [input], pair.charge);
    return { hash: paid.receipt.transactionHash, fee: paid.fee, buyerDiscovered: BigInt(input.value),
      registryRoot: funding.registryRoot, mockRoot: funding.mockRoot, receiptCount: funding.receiptCount };
  }
  assert.equal(stage, 'recovery');
  const { buyer, store, destination } = await restore();
  const receipt = await pool.confirm(refundHash);
  const refund = await receive(pool, svc, buyer, store, destination, receipt);
  const spent = await send(pool, svc, trees, buyer, [refund], next);
  const [change] = buyer.scan(noteEvents(pool, spent.receipt));
  const [settled] = pool.events(spent.receipt, pool.vault, 'Transacted');
  assert.equal(BigInt(change.commitment), settled.outputCommitments[0]);
  return { hash: spent.receipt.transactionHash, fee: spent.fee, refund: BigInt(refund.value),
    refundChange: BigInt(change.value) };
}

try {
  const [job] = await once(process, 'message');
  const result = await run(job);
  process.send({ type: 'done', result }, () => process.exit(0));
} catch (error) {
  // Never forward SDK diagnostics, secrets, or serialized checkout state.
  const frame = error.stack?.match(/(?:buyer|pool-session|buyer-recovery)\.mjs:\d+:\d+/)?.[0];
  console.error('Buyer operation failed:', error.name, frame);
  process.exit(1);
}
