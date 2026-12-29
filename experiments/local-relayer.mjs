// Loopback harness for the pinned upstream EVM services. The local operator
// signs via Anvil RPC; no account material is imported by this adapter.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { HTTPClient, RelayerInteractor, AddressSchema, NATIVE_ASSET_ADDRESS } from '@0xbow/privacy-pools-v2-sdk';
import { localRelayerConfig } from './chain97.mjs';
import { viem } from './local-pool.mjs';

const root = join(tmpdir(), 'opencode/return-pair-v2-pinned/upstream/packages/relayer/relayer');
const require = createRequire(join(root, 'package.json'));
const host = '127.0.0.1';
const json = value => JSON.stringify(value, (_, v) => typeof v === 'bigint' ? String(v) : v);

// EIP-712 transfer commitment from EVMChainService (the domain is the relay
// contract even though the private transfer processor is the operator).
function typed(pool, { data, asset, expiration, feeAmount }) {
  return { domain: { name: 'Privacy Pools Relayer', version: '1', chainId: 97, verifyingContract: pool.relay.address },
    types: { RelayTransferCommitment: [ { name: 'data', type: 'bytes' }, { name: 'asset', type: 'address' },
      { name: 'expiration', type: 'uint256' }, { name: 'amountReceived', type: 'uint256' } ] },
    primaryType: 'RelayTransferCommitment', message: { data, asset, expiration: BigInt(expiration), amountReceived: BigInt(feeAmount) } };
}
function verify(pool, commitment) {
  return viem.verifyTypedData({ ...typed(pool, commitment), address: pool.operator, signature: commitment.signedRelayerCommitment });
}
function handlers(pool) {
  require('ts-node').register({ transpileOnly: true, project: join(root, 'tsconfig.json'), scope: true, scopeDir: root });
  const { EvmQuoteService } = require('./src/quote/evm/evm.quote.service.ts');
  const { EvmRelayService } = require('./src/relay/evm/evm.relay.service.ts');
  const { EVMChainService } = require('./src/chain.service/evm.chain.service.ts');
  const { EvmContractService } = require('./src/sdk/evm.contract.service.ts');
  const { zEvmSafeChainConfig } = require('./src/config/evm/evm.config.schemas.ts');
  const { QuoteController } = require('./src/quote/quote.controller.ts');
  const { RelayController } = require('./src/relay/relay.controller.ts');
  const { TransferQuoteValidationPipe } = require('./src/quote/quote-validation.pipe.ts');
  const { TransferValidationPipe } = require('./src/relay/relay-validation.pipe.ts');
  const cfg = zEvmSafeChainConfig.parse({ ...localRelayerConfig(pool.chainId, { entrypoint: pool.entry.address,
    relay: pool.relay.address, poolVault: pool.vault.address }), rpc_url: pool.rpcUrl,
    // Local only. Upstream prices 850k gas for every shape, while the
    // two-input refund measured ~1.008M at ~1.03 gwei on this fixture.
    flat_fee_amount: '200000000000000' });
  const config = {
    chainConfig: () => cfg, chainId: () => cfg.id, nativeCurrency: () => cfg.native_currency,
    rpcUrl: () => cfg.rpc_url, relayContractAddress: () => cfg.relay_contract,
    entrypointContractAddress: () => cfg.entrypoint_contract, poolVaultContractAddress: () => cfg.pool_vault_contract,
    feeReceiverAddress: () => pool.operator, processorAddress: () => pool.operator,
    relayGasCapMultiplier: () => BigInt(cfg.relay_gas_cap_multiplier), quoteExpirationMs: () => cfg.quote_expiration_ms,
    flatFeeAmount: () => cfg.flat_fee_amount,
    asset: address => {
      const asset = cfg.supported_assets.find(item => viem.isAddressEqual(item.address, address));
      if (!asset) throw Error('Unsupported asset');
      return asset;
    },
  };
  const noop = () => {};
  const log = { log: noop, info: noop, warn: noop, error: noop, debug: noop, turbo: noop };
  const operator = viem.createWalletClient({ account: pool.operator, chain: pool.wallet.chain,
    transport: viem.http(pool.rpcUrl, { retryCount: 0 }) });
  class LocalChain extends EVMChainService {
    async signer() { return operator; }
    // Upstream nonce reconciliation requires a configured signing credential.
    // Let Anvil assign nonces for the single sequential local operator instead.
    async broadcast(_client, wallet, _action, send) {
      if (wallet !== operator) throw Error('Unexpected transaction signer');
      return send({});
    }
    async signRelayTransferCommitment(c) { return operator.signTypedData(typed(pool, c)); }
    async verifyRelayTransferCommitment(c) { return Date.now() < c.expiration && verify(pool, c); }
  }
  const chain = new LocalChain({ chainId: cfg.id }, log, config);
  const contract = new EvmContractService(chain, config, log);
  const quote = new EvmQuoteService(config, log, chain, undefined, contract);
  const relay = new EvmRelayService(log, contract, chain, config);
  const quoteController = new QuoteController(quote), quotePipe = new TransferQuoteValidationPipe(quote);
  const relayController = new RelayController(relay), relayPipe = new TransferValidationPipe(relay);
  return new Map([
    ['/v1/quote/evm/97/transfer', body => quoteController.getTransferQuote(quotePipe.transform(body))],
    ['/v1/relay/evm/97/transfer', body => relayController.transfer(relayPipe.transform(body))],
  ]);
}
export async function withRelayer(pool, run) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(pool.rpcUrl) || pool.chainId !== 97 ||
      await pool.client.getChainId() !== 97) throw Error('Expected local chain 97');
  const routes = handlers(pool);
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    const handler = routes.get(req.url);
    if (req.method !== 'POST' || !handler || req.headers['content-type']?.split(';')[0] !== 'application/json') {
      res.writeHead(404).end('{}'); return;
    }
    try {
      let text = '';
      for await (const chunk of req) {
        if (text.length + chunk.length > 65536) throw Error('Body too large');
        text += chunk;
      }
      const result = await handler(JSON.parse(text));
      res.end(json(result));
    } catch (e) {
      const badQuote = e.message === "The provided transfer fee commitment couldn't be verified";
      const status = e.getStatus?.() ?? (e.name === 'ZodError' ? 400 : 500);
      res.writeHead(status).end(json({ message: badQuote ? 'Invalid fee commitment' : 'Local relay rejected request' }));
    }
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(0, host, ok));
  try {
    return await run(transferClient(pool, `http://${host}:${server.address().port}`));
  } finally {
    await new Promise(ok => { server.close(ok); server.closeIdleConnections(); });
  }
}

export function transferClient(pool, relayUrl) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(relayUrl) || pool.chainId !== 97) throw Error('Expected local relayer');
  const info = { name: 'Local EVM relayer', url: relayUrl, status: 'active',
    chainType: 'evm', chainId: 97, address: pool.operator, processorAddress: pool.operator };
  const sdk = new RelayerInteractor({ addressSchema: AddressSchema, relayers: [info],
    httpClient: new HTTPClient({ timeout: 30000, retryAttempts: 0 }) });
  return { ...pool, relayUrl,
    async quote(inputs, outputs) {
      const result = await sdk.getTransferQuote(info, { asset: NATIVE_ASSET_ADDRESS, commit: true, inputs, outputs });
      const c = result.feeCommitment;
      if (!viem.isAddressEqual(c.asset, NATIVE_ASSET_ADDRESS) || c.expiration <= Date.now() ||
          BigInt(c.feeAmount) <= 0n || c.feeAmount !== result.feeAmount || !await verify(pool, c)) {
        throw Error('Invalid local transfer quote');
      }
      console.log(`Signed ${inputs}x${outputs} quote: ${c.feeAmount} wei at ${result.gasPrice} wei/gas.`);
      return c;
    },
    submit: payload => sdk.relayTransfer(info, payload),
  };
}
