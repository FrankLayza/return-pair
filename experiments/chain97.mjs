// Public fields only for the upstream zEvmSafeChainConfig. No signing or submission.
export function localRelayerConfig(chainId, { entrypoint, relay, poolVault }) {
  if (chainId !== 97) throw new Error("Expected the local chain 97 rehearsal");
  const addresses = [entrypoint, relay, poolVault];
  if (addresses.some(a => typeof a !== "string" || !/^0x[0-9a-f]{40}$/i.test(a) || BigInt(a) === 0n) ||
      new Set(addresses.map(a => a.toLowerCase())).size !== addresses.length) {
    throw new Error("Supply three distinct nonzero contract addresses");
  }
  return {
    id: chainId, name: "return-pair-local-97", rpc_url: "http://127.0.0.1:8545",
    entrypoint_contract: entrypoint, relay_contract: relay, pool_vault_contract: poolVault,
    native_currency: { name: "Test BNB", symbol: "tBNB", decimals: 18 },
    supported_assets: [{
      address: "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
      ticker: "tBNB", quoter: "Native", decimals: 18,
    }],
    quote_expiration_ms: 120000,
  };
}
