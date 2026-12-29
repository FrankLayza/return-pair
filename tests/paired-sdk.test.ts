import test from "node:test";
import assert from "node:assert/strict";
import { NATIVE_ASSET_ADDRESS } from "@0xbow/privacy-pools-v2-sdk";
import { readPair } from "../server/requests.ts";
import { participant } from "../experiments/local-pair.mjs";

test("SDK: buyer and merchant exchange only public, distinct single-slot requests", async () => {
  const charge = await (await participant().connect()).request();
  const refund = await (await participant().connect()).request();
  const pair = readPair(charge, refund, NATIVE_ASSET_ADDRESS);
  for (const request of [charge, refund]) {
    assert.deepEqual(Object.keys(JSON.parse(request)).sort(), [
      "amount", "expiresAt", "noteAddressHashes", "paymentId", "paymentPubKey", "tag", "tokenId",
    ]);
  }
  assert.notEqual(pair.charge.paymentId, pair.destination.paymentId);
  assert.equal(BigInt(pair.destination.amount), 5_000_000_000_000_000n);
});

test("SDK: merchant discovers payment; offline buyer restores and discovers one full refund", async () => {
  const buyer = participant();
  const merchant = await participant().connect();
  const checkout = await buyer.connect();
  const { charge, destination } = readPair(
    await merchant.request(), await checkout.request(), NATIVE_ASSET_ADDRESS,
  );
  const payment = checkout.localEvent(charge);
  assert.equal(await checkout.discover(payment, charge), false);
  assert.equal(await merchant.discover(payment, charge), true);

  // No calls to the buyer while the merchant creates the return event.
  const refund = merchant.localEvent(destination);
  assert.equal(await merchant.discover(refund, destination), false);
  assert.equal(await (await participant().connect()).discover(refund, destination), false);
  const restored = await buyer.connect();
  assert.equal(await restored.discover(payment, destination), false);
  assert.equal(await restored.discover(refund, destination), true);
  // Simulate losing the confirmation after the SDK has persisted fulfillment.
  assert.equal(await (await buyer.connect()).discover(refund, destination), false);
});

test("SDK: lost request data, underpayment, changed commitment and expiry fail closed", async () => {
  const owner = participant();
  const recipient = await owner.connect();
  const sender = await participant().connect();
  const { destination } = readPair(
    await sender.request(), await recipient.request(), NATIVE_ASSET_ADDRESS,
  );
  const refund = sender.localEvent(destination);
  const short = { ...destination, amount: `0x${"0".repeat(63)}1` };
  const shortEvent = sender.localEvent(short);
  assert.equal(await recipient.discover(shortEvent, destination), false);
  assert.equal(await recipient.discover(shortEvent, short), false);
  assert.equal(await recipient.discover({ ...refund, commitment: shortEvent.commitment }, destination), false);
  assert.throws(() => sender.localEvent(destination, Number(BigInt(destination.expiresAt!)) + 1), /expired/);
  const noBackup = await owner.connect({ restoreRequests: false });
  assert.equal(await noBackup.discover(refund, destination), false);
  assert.equal(await (await owner.connect()).discover(refund, destination), true);
});
