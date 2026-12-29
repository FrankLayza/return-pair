import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Check, Copy, ArrowUpRight, ArrowRight, RefreshCw, LockKeyhole, Ticket, Wallet, CircleAlert } from 'lucide-react';
import { Brand } from './Landing';
import { walletInfo, type Provider } from './testnet';
import './workshops.css';

type Link = { id: string; studio: string; title: string; start: number; charge: string;
  status: 'open' | 'paired' | 'cancelled' | 'expired'; destination: string | null };
const linkPath = (id: string) => '/book/' + id;
const buyer = location.pathname.startsWith('/book');
const id = location.pathname.split('/')[2];
const dateLabel = (time: number) => time ? new Date(time).toLocaleString(undefined, {
  dateStyle: 'medium', timeStyle: 'short' }) : 'Date and time';
const provider = () => (window as Window & { ethereum?: Provider }).ethereum;
const statusLabel = { open: 'Awaiting buyer', paired: 'Return request saved', cancelled: 'Booking closed', expired: 'Booking expired' };
class Notice extends Error {}
async function api(action: string, data = {}) {
  const response = await fetch('/api/links', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...data }) });
  const value = await response.json();
  if (!response.ok) throw new Notice(value.error || 'Booking unavailable. Refresh to check its status.');
  return value;
}
function Pass({ title, studio, start }: Pick<Link, 'title' | 'studio' | 'start'>) {
  return <article className="rp-pass" aria-label="Workshop ticket">
    <div className="rp-pass-top"><Ticket aria-hidden /> One seat <span>BSC Testnet</span></div>
    <h2>{title || 'Your workshop'}</h2><p>{studio || 'Organizer'}</p>
    <p className="rp-time"><CalendarDays size={18} aria-hidden />{dateLabel(start)}</p>
    <div className="rp-stub"><span>Seat price</span><strong>0.005 tBNB</strong></div>
  </article>;
}
function Terms() {
  return <div className="rp-terms"><LockKeyhole size={19} aria-hidden /><div><h3>Private returns</h3>
    <p>The organizer can use the saved request for a full refund if they cancel. Refunds require their approval and funding.</p>
    <p>Keep this browser’s site data. Reconnecting a wallet alone cannot restore a private request.</p></div></div>;
}
export function Workshops() {
  const [wallet, setWallet] = useState<Awaited<ReturnType<typeof walletInfo>>>();
  const [links, setLinks] = useState<Link[]>([]);
  const [busy, setBusy] = useState('Loading');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [closing, setClosing] = useState('');
  const [title, setTitle] = useState(''), [studio, setStudio] = useState(''), [when, setWhen] = useState('');
  const generation = useRef(0);
  const lock = useRef(false);
  const draft = useRef<{ key: string; request: string } | null>(null);
  const link = links[0];
  const start = new Date(when).getTime();
  async function perform(label: string, action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(label); setError(''); setCopied('');
    try { await action(); }
    catch (e) { setError(e instanceof Notice ? e.message : 'Could not confirm the action. Refresh bookings before retrying.'); }
    finally { setBusy(''); lock.current = false; }
  }
  async function load() { setLinks(buyer ? [await api('view', { id })] : await api('list')); }
  useEffect(() => {
    void perform('Loading', load);
    const p = provider();
    function invalidate() { generation.current++; setWallet(undefined); setError('Wallet changed. Connect again.'); }
    const events = ['accountsChanged', 'chainChanged', 'disconnect'];
    events.forEach(event => p?.on?.(event, invalidate));
    return () => events.forEach(event => p?.removeListener?.(event, invalidate));
  }, []);
  async function connect() {
    const p = provider();
    if (!p) throw new Notice('Open this page in a browser with a wallet extension enabled.');
    setWallet(undefined);
    try { setWallet(await walletInfo(p)); }
    catch (e) { throw new Notice(e instanceof Error && /^(Switch your|Could not verify|Wallet changed|Balance unavailable|Unlock your)/.test(e.message)
      ? e.message : 'Connection declined or unavailable. Unlock your wallet and retry.'); }
  }
  async function prepare() {
    if (!wallet) throw new Notice('Connect a BSC Testnet wallet to create a private request.');
    const version = generation.current;
    const details = { title: title.trim(), studio: studio.trim(), start };
    if (!buyer && (!start || start <= Date.now())) throw new Notice('Choose a future workshop date.');
    const key = JSON.stringify([wallet.account, buyer ? id : details]);
    if (draft.current?.key !== key) {
      try {
        // circomlibjs loads blake-hash, which expects the browser Buffer polyfill.
        if (!('Buffer' in globalThis)) Object.assign(globalThis, { Buffer: (await import('buffer/')).Buffer });
        const { issue } = await import('./requestVault.js');
        draft.current = { key, request: await issue(wallet.account) };
      } catch { throw new Notice('Could not save and reopen your private request. Enable site storage and retry.'); }
    }
    const p = provider();
    const accounts = await p?.request({ method: 'eth_accounts' });
    if (await p?.request({ method: 'eth_chainId' }) !== '0x61' || !Array.isArray(accounts) ||
        accounts[0]?.toLowerCase() !== wallet.account || version !== generation.current) throw new Notice('Wallet changed. Connect again.');
    const request = draft.current.request;
    const result: Link = buyer ? await api('pair', { id, destination: request }) : await api('create', { ...details, charge: request });
    if (buyer ? result.destination !== request || result.charge !== link.charge : result.charge !== request)
      throw new Notice('Request mismatch. Stop and contact the organizer.');
    draft.current = null;
    setLinks(current => [result, ...current.filter(item => item.id !== result.id)]);
    if (!buyer) { setTitle(''); setWhen(''); }
    requestAnimationFrame(() => document.getElementById('rp-records')?.focus());
  }
  return <div className="workspace">
    <a className="skip" href="#work">Skip to bookings</a>
    <header><Brand /><button className="rp-wallet" disabled={!!busy} onClick={() => perform('Connecting', connect)}>
      <Wallet size={18} aria-hidden />{wallet ? wallet.account.slice(0,6) + '…' + wallet.account.slice(-4) : 'Connect wallet'}</button></header>
    <main id="work">
      <div className="rp-heading"><div><h1>{buyer ? 'Your booking' : 'Workshop links'}</h1>
        <p>{buyer ? 'Check your seat and prepare a private return request.' : 'Create a single-use checkout for one guest.'}</p></div>
        <button className="rp-text" disabled={!!busy} onClick={() => perform('Refreshing', load)}><RefreshCw size={16} aria-hidden />Refresh</button></div>
      <div className="rp-notice"><CircleAlert size={19} aria-hidden /><div><strong>BSC Testnet · Payments paused</strong>
        <p>Booking links and private requests work locally. Pool deployment is pending. No funds will move.</p>
        {wallet && <p>{Number(wallet.wei) / 1e18} tBNB available in connected wallet</p>}</div></div>
      <div role="alert">{error}</div><div role="status">{busy && busy + '…'}</div>
      {buyer ? link && <div className="rp-layout"><Pass {...link} /><section className="rp-detail" id="rp-records" tabIndex={-1}>
        <h2>{link.status === 'open' ? 'Prepare your return' : link.status === 'paired' && !link.destination ? 'Link already used' : statusLabel[link.status]}</h2>
        <dl><div><dt>Payment</dt><dd>Unpaid</dd></div><div><dt>Refund</dt><dd>No payment to refund</dd></div></dl>
        <Terms />{link.status === 'open' && <><p>Only the intended guest should claim this link. Saving a request uses the single seat.</p>
        <button className="rp-action" disabled={!!busy} onClick={() => perform('Saving request', prepare)}>Save return request <ArrowRight aria-hidden /></button></>}</section></div>
        : <><div className="rp-layout"><form onSubmit={event => { event.preventDefault(); void perform('Creating link', prepare); }}>
          <h2>New booking</h2>
          <label>Workshop name<input required minLength={2} maxLength={70} placeholder="e.g. Handbound journals" value={title} onChange={e => setTitle(e.target.value)} /></label>
          <label>Organizer name<input required minLength={2} maxLength={70} autoComplete="organization" placeholder="Studio or organizer" value={studio} onChange={e => setStudio(e.target.value)} /></label>
          <label>Starts · {Intl.DateTimeFormat().resolvedOptions().timeZone}<input type="datetime-local" required value={when} onChange={e => setWhen(e.target.value)} /></label>
          <button disabled={!!busy} className="rp-action">Create booking link <ArrowRight aria-hidden /></button>
        </form><div><Pass {...{ title, studio, start }} /><Terms /></div></div>
        <section id="rp-records" tabIndex={-1}><h2>Links in this browser</h2>
          <p>Share only with your guest. Local links open on this computer. Use a separate browser profile for the guest.</p>
          {!links.length && !busy && !error && <p>No booking links yet.</p>}
          {links.map(item => <article key={item.id} className="rp-row"><div><h3>{item.title}</h3><p>{dateLabel(item.start)} · {statusLabel[item.status]}</p></div>
            <div className="rp-actions"><a href={linkPath(item.id)}>View checkout <ArrowUpRight size={16} aria-hidden /></a>
              {['open','paired'].includes(item.status) && <>{item.status === 'open' && <button disabled={!!busy} onClick={() => perform('Copying', async () => {
                await navigator.clipboard.writeText(location.origin + linkPath(item.id)); setCopied(item.id);
              })}>{copied === item.id ? <><Check size={16} aria-hidden />Copied</> : <><Copy size={16} aria-hidden />Copy link</>}</button>}
              {closing === item.id ? <><button className="rp-danger" disabled={!!busy} onClick={() => perform('Closing', async () => {
                await api('cancel', { id: item.id }); setClosing(''); await load();
              })}>Confirm closure</button><button onClick={() => setClosing('')}>Keep open</button></> : <button onClick={() => setClosing(item.id)}>Close link</button>}</>}
            </div></article>)}
        </section></>}
    </main>
  </div>;
}
