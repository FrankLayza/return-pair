import test from "node:test";
import assert from "node:assert/strict";
import { localRelayerConfig } from "../experiments/chain97.mjs";

const address = (n: number) => `0x${n.toString(16).padStart(40, "0")}`;
const contracts = { entrypoint: address(1), relay: address(2), poolVault: address(3) };

test("chain 97 rehearsal accepts only a local chain with distinct contract addresses", () => {
  const config = localRelayerConfig(97, contracts);
  assert.equal(config.id, 97);
  assert.equal(config.rpc_url, "http://127.0.0.1:8545");
  assert.equal(config.supported_assets[0].ticker, "tBNB");
  assert.throws(() => localRelayerConfig(56, contracts));
  assert.throws(() => localRelayerConfig(97, { ...contracts, relay: address(0) }));
  assert.throws(() => localRelayerConfig(97, { ...contracts, relay: contracts.poolVault }));
  assert.throws(() => localRelayerConfig(97, { ...contracts, poolVault: "0x123" }));
});
