export type Provider = {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  on?(event: string, listener: () => void): void;
  removeListener?(event: string, listener: () => void): void;
};
export const genesis = '0x6d3c66c5357ec91d5c43af47e234a939b22557cbb552dc45bebbceeed90fbe34';
export const isTestnet = (id: unknown) => id === '0x61' || id === 97;
export async function walletInfo(provider: Provider) {
  const call = (method: string, params: unknown[] = []) => provider.request({ method, params });
  const accounts = await call('eth_requestAccounts');
  if (!Array.isArray(accounts) || typeof accounts[0] !== 'string' || !/^0x[0-9a-f]{40}$/i.test(accounts[0]))
    throw Error('Unlock your wallet and select an account.');
  const account = accounts[0].toLowerCase();
  if (!isTestnet(await call('eth_chainId'))) throw Error('Switch your wallet to BSC Testnet (97), then reconnect.');
  const block = await call('eth_getBlockByNumber', ['0x0', false]) as { hash?: string } | null;
  if (block?.hash !== genesis) throw Error('Could not verify BSC Testnet genesis. Check the wallet network.');
  const wei = await call('eth_getBalance', [account, 'latest']);
  const current = await call('eth_accounts');
  if (!isTestnet(await call('eth_chainId')) || !Array.isArray(current) || current[0]?.toLowerCase() !== account)
    throw Error('Wallet changed. Connect again.');
  if (typeof wei !== 'string' || !/^0x[0-9a-f]+$/i.test(wei)) throw Error('Balance unavailable. Reconnect to retry.');
  return { account, wei: BigInt(wei) };
}
