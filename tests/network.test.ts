import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walletInfo, genesis } from '../src/testnet.ts';

test('wallet checks never request a balance outside BSC testnet or keep a changed account', async () => {
  const account = '0x' + 'a'.repeat(40);
  let chain: string | number = '0x38', current = account, reads = 0;
  const wallet = { async request({ method }: { method: string }) {
    if (method === 'eth_requestAccounts') return [account];
    if (method === 'eth_accounts') return [current];
    if (method === 'eth_chainId') return chain;
    if (method === 'eth_getBlockByNumber') return { hash: genesis };
    if (method === 'eth_getBalance') { reads++; return '0x1'; }
    throw Error('Unexpected request');
  } };
  await assert.rejects(walletInfo(wallet), /BSC Testnet/);
  assert.equal(reads, 0);
  chain = '0x61';
  assert.deepEqual(await walletInfo(wallet), { account, wei: 1n });
  chain = 56;
  await assert.rejects(walletInfo(wallet), /BSC Testnet/);
  assert.equal(reads, 1);
  chain = 97;
  assert.deepEqual(await walletInfo(wallet), { account, wei: 1n });
  current = '0x' + 'b'.repeat(40);
  await assert.rejects(walletInfo(wallet), /changed/);
});
