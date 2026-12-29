import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as sdk from '@0xbow/privacy-pools-v2-sdk';
import { circuitFiles } from './rehearsal-circuits.mjs';
import { withRelayer } from './local-relayer.mjs';
import { PRICE } from '../server/demo.ts';
import { readPair } from '../server/requests.ts';
import { withLocalPool, viem } from './local-pool.mjs';

const tokenId = sdk.NATIVE_ASSET_ADDRESS;
const hex = sdk.bigintToHex;
const dir = fileURLToPath(new URL('../.data/circuits/', import.meta.url));
async function services() {
  await mkdir(dir, { recursive: true });
  const cryptoService = new sdk.CryptoService();
  const hashService = await sdk.PoseidonHashService.create();
  const noteComputationService = new sdk.NoteComputationService({ cryptoService, hashService });
  const shared = { cryptoService, hashService, noteComputationService,
    addressFieldConverter: new sdk.EvmAddressFieldConverter(), addressSchema: sdk.AddressSchema,
    addressEqualityComparator: new sdk.EvmAddressEqualityComparator(), contextHashService: new sdk.EvmContextHashService() };
  return { ...shared, scanner: new sdk.EvmNoteDiscoveryService(shared),
    witnessPreparationService: new sdk.WitnessPreparationService({ ...shared, merkleService: new sdk.MerkleService({ hashService }) }),
    proofService: new sdk.ProofService({ groth16Prover: new sdk.Groth16Prover(), circuitArtifacts: circuitFiles(dir) }) };
}
async function register(pool, svc, ownerAddress) {
  const viewing = svc.cryptoService.generateEphemeralKeyPair();
  const privateNullifyingKey = svc.cryptoService.generateSecret();
  const privateRevocableKey = svc.cryptoService.generateSecret();
  const auth = svc.noteComputationService.computeAuthDigest(privateRevocableKey);
  const nullHash = svc.hashService.hash([privateNullifyingKey]);
  const receipt = await pool.write(pool.keystore, 'setAuthPolicy', [BigInt(auth), BigInt(nullHash)], ownerAddress);
  const [leaf] = pool.events(receipt, pool.keystore, 'LeafInserted');
  await pool.write(pool.keystore, 'setViewingKey', [viewing.publicKey], ownerAddress);
  assert.equal(await pool.read(pool.keystore, 'viewingKeys', [ownerAddress]), viewing.publicKey);
  assert.equal(await pool.read(pool.keystore, 'nullifyingKeys', [ownerAddress]), BigInt(nullHash));
  return { ownerAddress, privateNullifyingKey, privateRevocableKey, leaf: hex(leaf._newLeaf),
    keystoreManager: { getViewingKeyPair: () => viewing },
    scan: events => svc.scanner.scanCatchAll(events, viewing.privateKey, ownerAddress) };
}
function noteEvents(pool, receipt) {
  return pool.events(receipt, pool.vault, 'Note').map(({ hint, data }) => ({ hint, ...sdk.decodeNoteData(data),
    blockNumber: hex(receipt.blockNumber), txHash: receipt.transactionHash }));
}
async function deposit(pool, svc, person, amount) {
  const { entry, asp, vault, registry, read, write, events } = pool;
  const session = new sdk.PoolSessionDeposit({ ...svc, ownerAddress: person.ownerAddress,
    keystoreManager: person.keystoreManager, aspClient: { getASPPublicKey: async () => asp.publicKeyHex },
    entrypointInteractor: {
      async getAssetConfig(asset) {
        const cfg = await read(entry, 'assets', [asset]);
        if (!Array.isArray(cfg)) return cfg;
        const [enabled, minAmount, vettingFeeBPS, maxRelayFee] = cfg;
        return { enabled, minAmount, vettingFeeBPS, maxRelayFee };
      },
      encodeDeposit: (proof, data, cipher, value) => ({ args: [proof, data, cipher], value }),
    } });
  const { depositTx, pendingNote } = await session.prepareDeposit({ tokenId, value: hex(amount) });
  const receipt = await write(entry, 'deposit', depositTx.args, person.ownerAddress, BigInt(depositTx.value));
  const deposits = events(receipt, vault, 'Deposited');
  assert.equal(deposits[0].outputCommitment, BigInt(pendingNote.commitment));
  assert.equal(deposits[0].depositedValue, amount);
  assert.equal(events(receipt, registry, 'LabelRegistered').length, 1);
  const [note] = person.scan(noteEvents(pool, receipt));
  assert.equal(BigInt(note.commitment), deposits[0].outputCommitment);
  assert.equal(note.label, pendingNote.label);
  const approval = await asp.approveLabel(note.label);
  assert.ok(approval.published && approval.txId);
  const registryRoot = await read(registry, 'latestASPRoot');
  assert.equal(registryRoot, BigInt(approval.root));
  return { receipt, note, registryRoot, mockRoot: BigInt(asp.getState().publishedRoot), receiptCount: deposits.length };
}
const reserveAmount = 2000000000000000n;
function requestStore(svc, person) {
  const storage = new sdk.InMemoryStorageService();
  async function open() {
    const requests = new sdk.PaymentRequestService({ ...svc, ownerAddress: person.ownerAddress,
      keystoreManager: person.keystoreManager, storageAdapter: new sdk.PaymentRequestStorageAdapter(97, storage, person.ownerAddress) });
    await requests.loadFromStorage();
    return requests;
  }
  return { open, async issue(price = BigInt(PRICE)) {
    const requests = await open();
    const { paymentId, noteAddressHashes, amount, tokenId: asset, tag, paymentPubKey, expiresAt } =
      await requests.generate({ amount: hex(price), tokenId, slots: 1 });
    return sdk.serializePaymentRequest({ paymentId, noteAddressHashes, amount, tokenId: asset, tag, paymentPubKey, expiresAt });
  } };
}
async function active(pool, svc, ownerAddress, note) {
  const created = await pool.read(pool.vault, 'commitments', [BigInt(note.commitment)]);
  assert.ok(created > 0n);
  const noteAddressHash = svc.noteComputationService.computeNoteAddressHash(ownerAddress, note.noteSecret);
  return { ...note, noteAddressHash, tokenId, ownerAddress, isOwned: true, status: 'ACTIVE',
    createdAtBlock: hex(created), spentAtBlock: null };
}
async function receive(pool, svc, person, store, request, receipt, expected = BigInt(PRICE)) {
  const requests = await store.open();
  const [saved] = (await requests.getOpenRequests()).filter(record => record.paymentId === request.paymentId);
  assert.ok(saved && saved.tag === request.tag && saved.noteAddressHashes[0] === request.noteAddressHashes[0]);
  const found = svc.scanner.scanPaymentRequests(noteEvents(pool, receipt), [saved]);
  assert.equal(found.length, 1);
  const [note] = found;
  const [transfer] = pool.events(receipt, pool.vault, 'Transacted');
  assert.ok(transfer.outputCommitments.includes(BigInt(note.commitment)));
  assert.equal(BigInt(note.value), expected);
  assert.equal(BigInt(note.value), BigInt(saved.amount));
  assert.ok(viem.isAddressEqual(note.tokenId, tokenId));
  const input = await active(pool, svc, person.ownerAddress, note);
  assert.equal(input.noteAddressHash, saved.noteAddressHashes[0]);
  await requests.markFulfilled(note.paymentId, { commitment: note.commitment, value: note.value, noteAddressHash: input.noteAddressHash });
  assert.equal((await (await store.open()).getOpenRequests()).length, 0);
  return input;
}
function appendLeaves(pool, receipt, leaves) {
  const [batch] = pool.events(receipt, pool.vault, 'LeavesInserted');
  assert.equal(BigInt(batch._startIndex), BigInt(leaves.length));
  leaves.push(...batch._newLeaves.map(v => hex(v)));
}
function output(svc, sender, label, amount, request) {
  const notes = svc.noteComputationService;
  const noteSecret = svc.cryptoService.generateSecret();
  const noteAddressHash = request?.noteAddressHashes[0] ?? notes.computeNoteAddressHash(sender.ownerAddress, noteSecret);
  const payload = { label, value: hex(amount), tokenId, noteAddressHash };
  const note = { ...payload, commitment: notes.computeFullCommitment(payload), status: 'PENDING',
    isOwned: !request, ownerAddress: request ? viem.zeroAddress : sender.ownerAddress,
    noteSecret: request ? viem.zeroHash : noteSecret };
  const data = request ? notes.generatePaymentRequestNoteData(payload, request.paymentPubKey, request.tag) :
    notes.generateNoteData({ label, value: note.value, tokenId, noteSecret }, sender.keystoreManager.getViewingKeyPair().publicKey);
  return { note, data };
}
// Search only the local vault from the submission boundary. Missing or
// ambiguous evidence stays unresolved; never send again to resolve a timeout.
async function reconcile(pool, fromBlock, signals) {
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const matches = await new Promise((resolve, reject) => {
    let stop;
    function finish(error, events) {
      clearTimeout(timer);
      stop?.();
      if (error) reject(error);
      else resolve(events);
    }
    const timer = setTimeout(() => finish(Error('Transfer unresolved: no matching vault event')), 15000);
    stop = pool.client.watchContractEvent({ ...pool.vault, eventName: 'Transacted', fromBlock,
      strict: true, poll: true, pollingInterval: 120, onError: finish,
      onLogs(logs) {
        const found = logs.filter(({ args, removed }) => !removed && viem.isAddressEqual(args.caller, pool.operator) &&
          same(args.nullifierHashes, signals[0]) && same(args.outputCommitments, signals[1]) &&
          args.withdrawnValue === signals[5][0] && BigInt(args.asset) === signals[6][0]);
        if (found.length === 1) finish(null, found);
        else if (found.length > 1) finish(Error('Transfer unresolved: multiple matching events'));
      } });
  });
  const receipt = await pool.confirm(matches[0].transactionHash);
  assert.equal(receipt.blockHash, matches[0].blockHash);
  return receipt;
}
async function send(pool, svc, trees, sender, inputs, request, beforeSubmit, submitOverride) {
  assert.ok(BigInt(request.expiresAt) > BigInt(Date.now()));
  const price = BigInt(request.amount);
  const commitment = await pool.quote(inputs.length, inputs.length + 1);
  const fee = BigInt(commitment.feeAmount);
  // The first label covers the entire recipient slot. A second deposit can
  // cover the merchant's fee without reducing the customer's refund.
  const available = BigInt(inputs[0].value);
  function checkFunds(reserve) {
    if (available < price || reserve < fee) throw Error('Insufficient fee reserve');
  }
  checkFunds(inputs.length === 1 ? available - price : BigInt(inputs[1].value));
  const changes = inputs.map(({ value, label }, i) =>
    output(svc, sender, label, BigInt(value) - (i ? fee : price + (inputs.length === 1 ? fee : 0n))));
  const recipient = output(svc, sender, inputs[0].label, price, request);
  const data = [...changes, recipient].map(item => item.data);
  const params = { processor: pool.operator, data: commitment.data };
  const context = svc.contextHashService.computeTransactContext(params, data);
  const witness = await svc.witnessPreparationService.buildTransactWitness({ ...trees,
    aspLeaves: pool.asp.getState().leaves.map(v => hex(BigInt(v))), inputNotes: inputs,
    changeNotes: changes.map(item => item.note), recipientNotes: [recipient.note],
    ownerAddress: sender.ownerAddress, privateNullifyingKey: sender.privateNullifyingKey,
    privateRevocableKey: sender.privateRevocableKey, tokenId, amountOut: hex(fee), tokenIdOut: tokenId, context });
  const n = inputs.length, m = data.length;
  const proof = await svc.proofService.proveTransact(witness, n, m);
  assert.ok(await svc.proofService.verifyTransact(proof, n, m));
  const formatted = svc.proofService.formatForChain(proof);
  const flat = formatted.pubSignals;
  assert.equal(flat.length, n + m + 6);
  assert.deepEqual(flat.slice(n, n + m), [...changes, recipient].map(item => BigInt(item.note.commitment)));
  formatted.pubSignals = [flat.slice(0, n), flat.slice(n, n + m), ...flat.slice(n + m).map(v => [v])];
  const args = [formatted, params, data];
  const payload = { proof, noteData: data, signedFeeCommitment: commitment, inputNullifierNumber: n, outputCommitmentNumber: m };
  await beforeSubmit?.({ submit: pool.submit, payload, checkFunds, getBlock: () => pool.client.getBlockNumber() });
  if (BigInt(request.expiresAt) <= BigInt(Date.now())) throw Error('Request expired while proving');
  const fromBlock = await pool.client.getBlockNumber();
  let receipt, reconciled = false;
  try {
    const hash = submitOverride ? await submitOverride(pool.submit, payload) : await pool.submit(payload);
    receipt = await pool.confirm(hash);
  } catch (error) {
    if (error.name === 'FeeCommitmentExpired' || /HTTP 400:/.test(error.message)) throw error;
    receipt = await reconcile(pool, fromBlock, formatted.pubSignals);
    reconciled = true;
  }
  assert.ok(viem.isAddressEqual(receipt.from, pool.operator) && viem.isAddressEqual(receipt.to, pool.vault.address));
  appendLeaves(pool, receipt, trees.stateLeaves);
  const [transfer] = pool.events(receipt, pool.vault, 'Transacted');
  assert.equal(transfer.withdrawnValue, fee);
  assert.deepEqual(transfer.outputCommitments, formatted.pubSignals[1]);
  assert.ok(viem.isAddressEqual(transfer.caller, pool.operator));
  assert.deepEqual(transfer.nullifierHashes, formatted.pubSignals[0]);
  for (const nullifier of transfer.nullifierHashes) assert.ok(await pool.read(pool.vault, 'spentNullifiers', [nullifier]));
  const cost = receipt.gasUsed * receipt.effectiveGasPrice;
  console.log(`Confirmed ${n}x${m}: ${receipt.gasUsed} gas, cost ${cost} wei, operator net ${fee - cost} wei.`);
  return { receipt, args, fee, cost, reconciled };
}
export async function rehearsal({ beforeRefund, submitRefund } = {}) {
  const svc = await services();
  return withLocalPool(local => withRelayer(local, async pool => {
    const buyer = await register(pool, svc, pool.buyer);
    const merchant = await register(pool, svc, pool.merchant);
    const trees = { stateLeaves: [], keystoreLeaves: [buyer.leaf, merchant.leaf] };
    const { receipt, note, registryRoot, mockRoot, receiptCount } = await deposit(pool, svc, buyer, 6500000000000000n);
    appendLeaves(pool, receipt, trees.stateLeaves);
    assert.equal(merchant.scan(noteEvents(pool, receipt)).length, 0);
    const vaultAfterDeposit = await pool.client.getBalance({ address: pool.vault.address });
    const reserve = await deposit(pool, svc, merchant, reserveAmount);
    appendLeaves(pool, reserve.receipt, trees.stateLeaves);
    const buyerStore = requestStore(svc, buyer), merchantStore = requestStore(svc, merchant);
    const { charge, destination } = readPair(await merchantStore.issue(), await buyerStore.issue(), tokenId);
    const balance = () => pool.client.getBalance({ address: pool.operator });
    const transactions = () => pool.client.getTransactionCount({ address: pool.operator });
    const startingNonce = await transactions();
    const before = await balance();
    const paid = await send(pool, svc, trees, buyer, [await active(pool, svc, buyer.ownerAddress, note)], charge);
    const payment = await receive(pool, svc, merchant, merchantStore, charge, paid.receipt);
    const feeNote = await active(pool, svc, merchant.ownerAddress, reserve.note);
    // No buyer session, signer or request storage is supplied to the merchant.
    const returned = await send(pool, svc, trees, merchant, [payment, feeNote], destination, beforeRefund, submitRefund);
    // The returning buyer fetches the confirmed receipt independently.
    const recovered = await pool.client.getTransactionReceipt({ hash: returned.receipt.transactionHash });
    assert.equal(recovered.status, 'success');
    const refund = await receive(pool, svc, buyer, buyerStore, destination, recovered);
    const feesCollected = await balance() - before + paid.cost + returned.cost;
    await assert.rejects(pool.client.simulateContract({ ...pool.vault, functionName: 'transact',
      account: pool.operator, args: returned.args }),
      error => /PoolVault_(CommitmentAlreadyUsed|NullifierAlreadySpent)/.test(error.message));
    const spend = 3800000000000000n;
    const next = sdk.parsePaymentRequest(await merchantStore.issue(spend));
    const spent = await send(pool, svc, trees, buyer, [refund], next);
    const secondPayment = await receive(pool, svc, merchant, merchantStore, next, spent.receipt, spend);
    const [change] = buyer.scan(noteEvents(pool, spent.receipt));
    const [settled] = pool.events(spent.receipt, pool.vault, 'Transacted');
    assert.equal(BigInt(change.commitment), settled.outputCommitments[0]);
    const quotes = [paid.fee, returned.fee, spent.fee];
    assert.equal(await balance() - before + paid.cost + returned.cost + spent.cost, paid.fee + returned.fee + spent.fee);
    return { chainId: await pool.client.getChainId(), registered: new Set(trees.keystoreLeaves).size,
      buyerDiscovered: BigInt(note.value), vaultAfterDeposit, registryRoot, mockRoot, receiptCount,
      payment: BigInt(payment.value), refund: BigInt(refund.value), feesCollected, quotes, operatorNet: [paid, returned, spent].map(tx => tx.fee - tx.cost), replayBlocked: true,
      reconciled: returned.reconciled, operatorTransactions: await transactions() - startingNonce,
      recoveredSpend: BigInt(secondPayment.value), refundChange: BigInt(change.value),
      finalVault: await pool.client.getBalance({ address: pool.vault.address }) };
  }));
}
