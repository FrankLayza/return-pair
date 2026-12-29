// Read-only. Neither signing nor an endpoint override is supported.
import { genesis } from '../src/testnet.ts';
const nodes = ['https://bsc-testnet-rpc.publicnode.com', 'https://data-seed-prebsc-1-s1.bnbchain.org:8545'];
const address = process.argv[2];
if (address && !/^0x[a-f0-9]{40}$/i.test(address)) throw Error('Supply only a public address.');
async function inspect(url: string) {
  async function rpc(method: string, params: unknown[] = []) {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 1, jsonrpc: '2.0', method, params }), signal: AbortSignal.timeout(12000) });
    const { result } = await response.json();
    if (!response.ok || result == null) throw Error('RPC unavailable');
    return result;
  }
  if (await rpc('eth_chainId') !== '0x61' || (await rpc('eth_getBlockByNumber', ['0x0', false])).hash !== genesis)
    throw Error('Wrong network');
  const [block, gas, balance] = await Promise.all([rpc('eth_blockNumber'), rpc('eth_gasPrice'),
    address ? rpc('eth_getBalance', [address, 'latest']) : null]);
  console.log(new URL(url).host, 'BSC Testnet 97, block', Number(block), 'gas price (wei)', BigInt(gas).toString(),
    'local deployment gas at this price (wei)', (23700072n * BigInt(gas)).toString(),
    balance === null ? 'No deployer supplied' : `balance (wei) ${BigInt(balance)}`);
}
const results = await Promise.allSettled(nodes.map(inspect));
results.forEach((r, i) => { if (r.status === 'rejected') { console.error(nodes[i], r.reason.message); process.exitCode = 1; } });
