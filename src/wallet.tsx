import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronRight, LogOut, RefreshCw, QrCode, Wallet, X } from 'lucide-react';
import { type Provider, walletInfo, isTestnet } from './testnet';

export type Role = 'merchant' | 'customer';
export type Profile = { role: Role; address: string };
const viteProjectId = (import.meta as { env?: Record<string, string | undefined> }).env
  ?.VITE_REOWN_PROJECT_ID;
const projectId =
  (typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_REOWN_PROJECT_ID : undefined)?.trim() ||
  viteProjectId?.trim();
const canPair = !!projectId && /^[a-f0-9]{32}$/i.test(projectId);
type Choice = { name: string; provider: Provider; disconnect?: () => Promise<void> };
export type Connection = Choice & Awaited<ReturnType<typeof walletInfo>>;
export type Intent = 'signup' | 'signin' | 'connect';
export class Notice extends Error {}
export class SignedOut extends Notice {}
export async function api(action: string, data = {}) {
  const response = await fetch('/api/links', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...data }),
  });
  const value = await response.json();
  if (response.status === 401) throw new SignedOut(value.error);
  if (!response.ok) throw new Notice(value.error || 'Booking unavailable. Refresh to check its status.');
  return value;
}
export function balance(wei: bigint) {
  const digits = (wei % 10n ** 18n).toString().padStart(18, '0').replace(/0+$/, '');
  return `${wei / 10n ** 18n}${digits ? '.' + digits : ''} tBNB`;
}
export const short = (address: string) => address.slice(0, 6) + '\u2026' + address.slice(-4);

// Discover names and provider handles only. No wallet RPC until the user chooses one.
function useChoices() {
  const [choices, setChoices] = useState<Choice[]>([]);
  const announced = useRef<Choice[]>([]);
  function refresh() {
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    if (announced.current.length) return;
    const fallback = (window as Window & { ethereum?: Provider }).ethereum;
    setChoices(
      fallback && typeof fallback.request === 'function'
        ? [{ name: 'Browser wallet', provider: fallback }]
        : [],
    );
  }
  useEffect(() => {
    function receive(event: Event) {
      const { info, provider } = (event as CustomEvent).detail ?? {};
      if (typeof info?.name !== 'string' || !info.name.trim() || typeof provider?.request !== 'function')
        return;
      if (announced.current.some((c) => c.provider === provider)) return;
      announced.current = [...announced.current, { name: info.name.trim().slice(0, 48), provider }];
      setChoices(announced.current);
    }
    window.addEventListener('eip6963:announceProvider', receive);
    refresh();
    return () => window.removeEventListener('eip6963:announceProvider', receive);
  }, []);
  return { choices, refresh };
}

export async function checkWallet(wallet: Connection) {
  const accounts = await wallet.provider.request({ method: 'eth_accounts' });
  if (
    !Array.isArray(accounts) ||
    accounts[0]?.toLowerCase() !== wallet.account ||
    !isTestnet(await wallet.provider.request({ method: 'eth_chainId' }))
  )
    throw new Notice('Wallet changed. Connect again.');
}

export function WalletDialog({
  role,
  intent,
  wallet,
  profile,
  onConnect,
  onVerified,
  onDisconnect,
  onClose,
}: {
  role: Role;
  intent: Intent;
  wallet?: Connection;
  profile?: Profile;
  onConnect: (value: Connection) => void;
  onVerified: (value: Profile) => void;
  onDisconnect: () => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const active = useRef(true);
  const pairing = useRef<AbortController | undefined>(undefined);
  const pending = useRef(false);
  const { choices, refresh } = useChoices();
  const opener = useRef<HTMLElement | null>(null);
  const [wrong, setWrong] = useState<Choice>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [mode, setMode] = useState(intent);
  const signing = mode !== 'connect';
  const title =
    mode === 'signup'
      ? `Sign up as ${role}`
      : mode === 'signin'
        ? `Sign in as ${role}`
        : wallet
          ? 'Connected wallet'
          : 'Connect wallet';
  useEffect(() => {
    const el = dialog.current!;
    opener.current = document.activeElement as HTMLElement;
    el.showModal();
    return () => {
      active.current = false;
      pairing.current?.abort();
      el.close();
    };
  }, []);
  function close() {
    active.current = false;
    pairing.current?.abort();
    dialog.current?.close();
    opener.current?.focus();
    onClose();
  }
  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setError('');
    try {
      await action();
    } catch (err) {
      const code = (err as { code?: number })?.code;
      setError(
        code === 4001
          ? 'Request declined. Try again when ready.'
          : code === 4902
            ? 'Add BSC Testnet (chain 97) in your wallet, then try again.'
            : err instanceof Notice ||
                (err instanceof Error &&
                  /^(Switch your|Could not verify|Wallet changed|Balance unavailable|Unlock your)/.test(
                    err.message,
                  ))
              ? err.message
              : 'Check your wallet for a pending request, then retry.',
      );
    } finally {
      pending.current = false;
      setStatus('');
    }
  }
  async function sign(connection: Connection) {
    setStatus('Preparing your sign-in message...');
    await checkWallet(connection);
    if (!active.current) return;
    const { nonce, message } = await api('challenge', { mode, role, address: connection.account });
    if (!active.current) return;
    setStatus('Review the message in your wallet.');
    const hex = Array.from(new TextEncoder().encode(message), (b) => b.toString(16).padStart(2, '0')).join(
      '',
    );
    const signature = await connection.provider.request({
      method: 'personal_sign',
      params: ['0x' + hex, connection.account],
    });
    if (!active.current) return;
    await checkWallet(connection);
    if (!active.current) return;
    setStatus('Verifying your signature...');
    const verified = await api('verify', { nonce, signature });
    if (active.current) {
      onVerified(verified);
      close();
    }
  }
  async function choose(choice: Choice, switchChain = false) {
    const { provider } = choice;
    if (switchChain) {
      setStatus('Approve the switch in your wallet.');
      await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x61' }] });
    }
    if (!active.current) return;
    setStatus('Checking BSC Testnet...');
    if (!isTestnet(await provider.request({ method: 'eth_chainId' }))) {
      if (choice.disconnect) throw new Notice('Select BSC Testnet in your mobile wallet and reconnect.');
      setWrong(choice);
      return;
    }
    if (!active.current) return;
    setStatus('Approve the connection in your wallet.');
    const connection = {
      ...choice,
      ...(await walletInfo({
        request(args) {
          if (!active.current) return Promise.reject(new Notice('Connection cancelled.'));
          return provider.request(args);
        },
      })),
    };
    if (!active.current) return;
    if (profile && connection.account !== profile.address)
      throw new Notice('Connect your signed-in address or sign out to use another account.');
    setWrong(undefined);
    onConnect(connection);
    if (!signing) close();
    else requestAnimationFrame(() => dialog.current?.querySelector<HTMLButtonElement>('.pair-ink')?.focus());
  }
  async function pair() {
    if (!canPair) return;
    const controller = new AbortController();
    pairing.current = controller;
    setStatus('Opening WalletConnect...');
    const el = dialog.current!;
    let choice: Choice | null;
    try {
      const { connectReown } = await import('./reown');
      if (!active.current) return;
      // A native modal makes AppKit's portal inert. Yield the top layer while pairing.
      const timeout = setTimeout(() => controller.abort(), 300000);
      try {
        choice = await connectReown(projectId, controller.signal, () => el.close());
      } finally {
        clearTimeout(timeout);
      }
    } catch (e) {
      throw new Notice(e instanceof RangeError
        ? 'Choose a wallet that supports BSC Testnet and message signing.'
        : 'WalletConnect could not pair. Try again or use a browser wallet.');
    } finally {
      pairing.current = undefined;
      if (active.current && !el.open) el.showModal();
    }
    if (!active.current) return;
    if (!choice) throw new Notice('Pairing cancelled. Choose a wallet to try again.');
    try {
      await choose(choice);
    } catch (e) {
      await choice.disconnect?.().catch(() => {});
      throw e;
    }
  }
  const finalizing = status === 'Verifying your signature...' || status === 'Signing out...';
  return (
    <dialog
      ref={dialog}
      className="rp-wallet"
      aria-labelledby="wallet-title"
      aria-describedby="wallet-purpose"
      onCancel={(e) => {
        e.preventDefault();
        if (!finalizing) close();
      }}
    >
      <div className="rp-wallet-head">
        <h2 id="wallet-title">{title}</h2>
        <button type="button" aria-label="Close wallet" disabled={finalizing} onClick={close}>
          <X size={20} aria-hidden />
        </button>
      </div>
      <p id="wallet-purpose">
        {signing
          ? 'Sign one message on BSC Testnet. Return Pair stores your wallet address for sign-in. The other party won’t see it on the ticket.'
          : wallet
            ? 'BSC Testnet (97)'
            : 'Choose a wallet to check your address and tBNB balance on BSC Testnet.'}
      </p>
      {wallet ? (
        <>
          <div className="rp-wallet-account">
            <strong>{wallet.name}</strong>
            <code>{wallet.account}</code>
            <span>{balance(wallet.wei)}</span>
          </div>
          {signing && (
            <button className="pair-ink" disabled={!!status} onClick={() => run(() => sign(wallet))}>
              Sign message <ArrowRight size={18} aria-hidden />
            </button>
          )}
          <button
            className="rp-text"
            disabled={!!status}
            onClick={() =>
              run(async () => {
                setStatus('Signing out...');
                await onDisconnect();
                close();
              })
            }
          >
            <LogOut size={17} aria-hidden />
            {profile ? 'Sign out and disconnect' : 'Disconnect wallet'}
          </button>
        </>
      ) : wrong ? (
        <>
          <p className="rp-wallet-note">
            {wrong.name} is on another network. Switch to chain 97 to continue.
          </p>
          <button className="pair-ink" disabled={!!status} onClick={() => run(() => choose(wrong, true))}>
            Switch to BSC Testnet
          </button>
          <button
            className="rp-text"
            disabled={!!status}
            onClick={() => {
              setWrong(undefined);
              setError('');
            }}
          >
            Choose another wallet
          </button>
        </>
      ) : (
        <>
        {choices.length ? (
        <div className="rp-wallet-list">
          {choices.map((c, i) => (
            <button type="button" disabled={!!status} key={i} onClick={() => run(() => choose(c))}>
              <Wallet size={19} aria-hidden />
              <bdi>{c.name}</bdi>
              <ChevronRight size={18} aria-hidden />
            </button>
          ))}
        </div>
      ) : (
        <>
          <p className="rp-wallet-note">
            {canPair ? 'No browser wallet detected.' : 'Enable a wallet extension that supports BSC Testnet, then check again.'}
          </p>
          <button className="rp-text" disabled={!!status} onClick={refresh}>
            <RefreshCw size={16} aria-hidden />
            Check again
          </button>
        </>
      )}
        <div className="rp-wallet-list">
          <button type="button" disabled={!canPair || !!status} onClick={() => run(pair)}>
            <QrCode size={20} aria-hidden /> WalletConnect <ChevronRight size={18} aria-hidden />
          </button>
          <p>{canPair ? 'Scan a QR code or open a mobile wallet through Reown.' : 'QR pairing is unavailable on this site.'}</p>
        </div>
        </>
      )}
      <p role="status">{status}</p>
      <p role="alert">{error}</p>
      {signing && (
        <button
          className="rp-text"
          disabled={!!status}
          onClick={() => {
            setMode(mode === 'signup' ? 'signin' : 'signup');
            setError('');
          }}
        >
          {mode === 'signup' ? 'Already registered? Sign in' : 'New here? Sign up'}
        </button>
      )}
      <small>
        {wallet && !signing
          ? 'Saved requests stay in this browser after you disconnect.'
          : 'No payment, transaction or network fee.'}
      </small>
    </dialog>
  );
}
