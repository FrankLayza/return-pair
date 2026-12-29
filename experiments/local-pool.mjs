// Disposable local deployment only. No RPC URL, fork, wallet file or signing key input.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { NATIVE_ASSET_ADDRESS } from '@0xbow/privacy-pools-v2-sdk';

const base = join(tmpdir(), 'opencode', 'return-pair-v2-pinned');
const packages = join(base, 'upstream', 'packages');
const aspDir = join(packages, 'mock-asp');
const host = '127.0.0.1';
const chainId = 97;
export const viem = createRequire(join(aspDir, 'package.json'))('viem');
const { encodeFunctionData, keccak256, stringToHex, http } = viem;

async function freePort() {
  const server = createServer();
  await new Promise((ok, fail) => server.once('error', fail).listen(0, host, ok));
  const port = server.address().port;
  await new Promise(ok => server.close(ok));
  return port;
}

async function artifact(name, folder = `${name}.sol`) {
  return JSON.parse(await readFile(join(packages, 'contracts/out', folder, `${name}.json`), 'utf8'));
}
function link({ object, linkReferences }, libs) {
  let code = object.slice(2);
  for (const file of Object.values(linkReferences)) {
    for (const [name, locations] of Object.entries(file)) {
      for (const { start, length } of locations) {
        if (!libs[name] || length !== 20) throw Error(`Missing library ${name}`);
        code = code.slice(0, start * 2) + libs[name].slice(2) + code.slice((start + length) * 2);
      }
    }
  }
  if (!/^[a-f0-9]+$/i.test(code)) throw Error('Invalid contract bytecode');
  return `0x${code}`;
}

export function localAccess(rpcUrl) {
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(rpcUrl)) throw Error('Expected local RPC');
  const chain = viem.defineChain({ id: chainId, name: 'Anvil rehearsal',
    nativeCurrency: { name: 'Local', symbol: 'LOCAL', decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } });
  const config = { chain, transport: http(rpcUrl, { retryCount: 0 }), cacheTime: 0, pollingInterval: 60 };
  const client = viem.createPublicClient(config);
  const wallet = viem.createWalletClient(config);
  async function confirm(hash) {
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 15000 });
    if (receipt.status !== 'success') throw Error(`Reverted at local block ${receipt.blockNumber}`);
    return receipt;
  }
  const read = (contract, functionName, args = []) => client.readContract({ ...contract, functionName, args });
  const write = async (contract, functionName, args, account, value = 0n) => {
    const { request } = await client.simulateContract({ ...contract, account, functionName, args, value });
    return confirm(await wallet.writeContract({ ...request, gas: 8000000n }));
  };
  const events = (receipt, contract, eventName) => viem.parseEventLogs({ abi: contract.abi, eventName,
    logs: receipt.logs.filter(log => viem.isAddressEqual(contract.address, log.address)), strict: true }).map(log => log.args);
  return { client, wallet, confirm, read, write, events };
}

export async function withLocalPool(run) {
  const { startEvmMockAsp } = await import(pathToFileURL(join(aspDir, 'dist/evm.js')));
  const port = await freePort();
  const rpcUrl = `http://${host}:${port}`;
  const access = localAccess(rpcUrl);
  const { client, wallet, confirm } = access;
  const exe = join(base, 'tools/node_modules/@foundry-rs/anvil-win32-amd64/bin/anvil.exe');
  const proc = spawn(exe, ['--quiet', '--host', host, '--port', String(port), '--chain-id', '97', '--accounts', '7'],
    { stdio: 'ignore', windowsHide: true });
  let asp, startupError;
  proc.on('error', error => { startupError = error; });
  const close = () => proc.kill();
  process.once('exit', close);
  try {
    for (let i = 0; i < 80; i++) {
      if (startupError || proc.exitCode !== null) throw Error('Local Anvil failed to launch');
      if (await client.getChainId().catch(() => 0) === chainId) break;
      await delay(50);
    }
    const info = await client.request({ method: 'anvil_nodeInfo' });
    if (proc.exitCode !== null || await client.getChainId() !== chainId || info.forkConfig?.forkUrl ||
        await client.getBlockNumber() !== 0n) throw Error('Expected fresh, unforked Anvil chain 97');
    const [admin, postman, buyer, merchant, operator, collector] = await wallet.getAddresses();
    const write = (contract, name, args, account = admin, value) => access.write(contract, name, args, account, value);
    let deploymentGas = 0n;
    const libs = {};
    async function deploy(name, args = [], folder) {
      const { abi, bytecode } = await artifact(name, folder);
      // The upstream via-IR test build exceeds EIP-170 for Poseidon. Use the
      // dependency's official deployment bytecode under normal EVM limits.
      if (name === 'PoseidonT3' || name === 'PoseidonT4') {
        const poseidon = createRequire(join(packages, 'contracts/package.json'))('poseidon-solidity');
        bytecode.object = poseidon[name].bytecode;
      }
      const data = viem.encodeDeployData({ abi, bytecode: link(bytecode, libs), args });
      const receipt = await confirm(await wallet.sendTransaction({ account: admin, data, gas: 15000000n }));
      const address = receipt.contractAddress;
      if (!address || !await client.getCode({ address })) throw Error(`Missing ${name}`);
      deploymentGas += receipt.gasUsed;
      return { abi, address };
    }
    for (const name of ['PoseidonT3', 'PoseidonT4', 'LeanIMT']) libs[name] = (await deploy(name)).address;
    const router = await deploy('AccessRouter', [admin, admin, [], admin, [admin], [admin], admin, postman]);
    async function proxy(name, args) {
      const impl = await deploy(name, [router.address]);
      const init = encodeFunctionData({ abi: impl.abi, functionName: 'initialize', args });
      const { address } = await deploy('ERC1967Proxy', [impl.address, init]);
      return { address, abi: impl.abi };
    }
    const verifier = async prefix => (await deploy('Groth16Verifier', [], `${prefix}groth16_verifier.sol`)).address;
    async function transactVerifier(n, m) {
      const { address, abi } = await deploy('Groth16Verifier', [], `transact_${n}x${m}/groth16_verifier.sol`);
      const selector = viem.toFunctionSelector(abi.find(fn => fn.name === 'verifyProof'));
      return [n, m, [address, selector]];
    }
    const registry = await proxy('ASPRegistry', []);
    const keystore = await proxy('Keystore', [3600n, 1000000n]);
    const vault = await proxy('PoolVault', [64, [
      await transactVerifier(1, 2), await transactVerifier(2, 3),
    ], registry.address, keystore.address,
      await verifier('ragequit/'), await verifier(''), 1000000n]);
    const entry = await proxy('Entrypoint', [vault.address]);
    deploymentGas += (await write(router, 'grantRole', [keccak256(stringToHex('DEPOSITOR_ROLE')), entry.address])).gasUsed;
    deploymentGas += (await write(entry, 'setAssetConfiguration', [NATIVE_ASSET_ADDRESS, [true, 1n, 0n, 0n]])).gasUsed;
    const announcer = await deploy('ERC5564Announcer');
    const relay = await deploy('PrivacyPoolRelay', [vault.address, entry.address, announcer.address]);
    asp = await startEvmMockAsp({ host, port: 0, rpcUrl, chainId, aspRegistryAddress: registry.address,
      entrypointAddress: entry.address, signer: { kind: 'impersonate', address: postman } });
    console.log(`Local chain 97: deployment and configuration ${deploymentGas} gas, mock ASP started.`);
    return await run({ ...access, chainId, rpcUrl, admin, buyer, merchant, operator, collector, asp,
      vault, registry, keystore, entry, write, relay });
  } finally {
    try { await asp?.stop(); } finally { close(); process.off('exit', close); }
  }
}
