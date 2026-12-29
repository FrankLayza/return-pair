import { test } from "node:test";
import assert from "node:assert/strict";
import { PRICE, WINDOW_MS } from "../server/demo.ts";
import { DEFAULT_REQUEST_EXPIRY_MS } from "@0xbow/privacy-pools-v2-sdk";
import { readPair } from "../server/requests.ts";

// Non-spendable schema fixtures only. The token is illustrative.
const token = "0x" + "00".repeat(20);
const now = Date.UTC(2026, 11, 28);
const hex = (n: number) => "0x" + n.toString(16).padStart(64, "0");
const sample = (i: number) => ({
  paymentId: hex(i),
  noteAddressHashes: [hex(i + 1)],
  amount: "0x" + BigInt(PRICE).toString(16),
  tokenId: token,
  tag: hex(i + 2),
  paymentPubKey: hex(i + 3),
  expiresAt: "0x" + (now + WINDOW_MS).toString(16),
});
const first = sample(1),
  second = sample(11);
const read = (other: object) =>
  readPair(JSON.stringify(first), JSON.stringify(other), token, now);

test("v2 checkout accepts two distinct single-slot requests with enough time to cancel", () => {
  assert.equal(DEFAULT_REQUEST_EXPIRY_MS, WINDOW_MS);
  assert.deepEqual(read(second), { charge: first, destination: second });
});
test("v2 checkout rejects malformed, overlapping, mispriced, wrong-token or short-lived requests", () => {
  for (const patch of [
    { expiresAt: undefined },
    { paymentId: first.paymentId },
    { noteAddressHashes: first.noteAddressHashes },
    { tag: first.tag },
    { paymentPubKey: first.paymentPubKey },
    { noteAddressHashes: [hex(12), hex(13)] },
    { amount: "0x01" },
    { tokenId: "0x" + "11".repeat(20) },
    { expiresAt: "0x" + (now + 86400000).toString(16) },
  ]) {
    assert.throws(() => read({ ...second, ...patch }), /Invalid request pair/);
  }
  assert.throws(() => read({}), /Invalid request pair/);
});
