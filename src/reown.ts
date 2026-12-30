import { createAppKit, type AppKit } from '@reown/appkit';
import { EthersAdapter } from '@reown/appkit-adapter-ethers';
import { bscTestnet } from '@reown/appkit/networks';
import type { Provider } from './testnet';

let kit: AppKit | undefined;
const rpc = 'https://bsc-testnet-rpc.publicnode.com';

// Load on demand. The public metadata must never contain an invitation URL.
function create(projectId: string) {
  const options = {
    projectId,
    adapters: [new EthersAdapter()],
    networks: [bscTestnet],
    defaultNetwork: bscTestnet,
    basic: true,
    allowUnsupportedChain: false,
    metadata: {
      name: 'Return Pair', description: 'Private workshop bookings on BSC Testnet',
      url: location.origin, icons: [location.origin + '/mark.svg'],
    },
    themeMode: 'light',
    themeVariables: { '--w3m-accent': '#513892', '--w3m-font-family': '"DM Sans Variable", sans-serif' },
    enableInjected: false,
    enableEIP6963: false,
    enableCoinbase: false,
    enableBaseAccount: false,
    enableReconnect: false,
    enableWalletConnect: true,
    features: { analytics: false, email: false, socials: false, swaps: false, onramp: false, send: false, history: false },
    customRpcUrls: { 'eip155:97': [{ url: rpc }] },
    universalProviderConfigOverride: {
      methods: { eip155: ['personal_sign'] },
      chains: { eip155: ['eip155:97'] },
      rpcMap: { 'eip155:97': rpc },
    },
  };
  // AppKit 2.0.0 accepts `basic` at runtime but omits it from CreateAppKit's
  // public type. Basic mode is required here to keep the picker wallet-only.
  return createAppKit(options as unknown as Parameters<typeof createAppKit>[0]);
}

export async function connectReown(projectId: string, signal: AbortSignal, beforeOpen: () => void) {
  const modal = kit ??= create(projectId);
  await modal.ready();
  signal.throwIfAborted();
  const provider = await modal.getUniversalProvider();
  if (!provider) throw Error('WalletConnect unavailable');
  signal.throwIfAborted();
  if (!provider.session) {
    // AppKit closes after pairing, just before it publishes the account to its UI.
    // Check the approved session itself; modal closure alone can also be cancellation.
    await new Promise<void>((resolve, reject) => {
      let opened = false;
      function finish(error?: unknown) {
        unsubscribe();
        signal.removeEventListener('abort', abort);
        if (error) reject(error);
        else resolve();
      }
      function abort() {
        finish(signal.reason);
        void modal.close();
      }
      const unsubscribe = modal.subscribeState(({ open }) => {
        if (open) opened = true;
        else if (opened) finish();
      });
      signal.addEventListener('abort', abort, { once: true });
      beforeOpen();
      void modal.open({ view: 'Connect' }).catch(finish);
    });
  }
  signal.throwIfAborted();
  const session = provider.session;
  if (!session) return null;
  const approved = Object.values(session.namespaces).some((ns) =>
    ns.accounts.some((a) => a.startsWith('eip155:97:')) && ns.methods.includes('personal_sign'),
  );
  if (!approved) {
    await modal.disconnect();
    throw new RangeError('BSC Testnet approval required');
  }
  if ((await provider.request({ method: 'eth_chainId' })) !== 97) provider.setDefaultChain('eip155:97');
  return {
    name: session.peer.metadata.name || 'WalletConnect',
    provider: provider as Provider,
    disconnect: () => modal.disconnect(),
  };
}
