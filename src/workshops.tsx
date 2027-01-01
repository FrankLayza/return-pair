'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ArrowUpRight, RefreshCw, LockKeyhole, Wallet, Info } from 'lucide-react';
import { Brand, ActionArrow, Film, MotionButton, Pass, useMotion } from './pair-ui';
import {
  api,
  balance,
  checkWallet,
  Notice,
  short,
  SignedOut,
  WalletDialog,
  type Connection,
  type Intent,
  type Profile,
  type Role,
} from './wallet';
import './workshops.css';
import { Welcome } from './welcome';

type Link = {
  id: string;
  studio: string;
  title: string;
  start: number;
  charge: string;
  status: 'open' | 'paired' | 'cancelled' | 'expired';
  destination: string | null;
  createdAt: number;
  pairedAt: number;
  closedAt: number;
  destinationFingerprint: string | null;
  payment: {
    status: 'not_started' | 'expired' | 'not_applicable';
    reason: 'payments_paused' | 'request_expired' | 'booking_closed';
    amount: string;
    asset: 'tBNB';
    chainId: 97;
    attemptId: string | null;
    txHash: string | null;
  };
  refund: { status: 'none'; reason: 'no_payment_made' };
};
const paymentLabel: Record<Link['payment']['status'], string> = {
  not_started: 'Not started',
  expired: 'Expired — no payment made',
  not_applicable: 'Not applicable — booking closed',
};
type Overview = {
  total: number;
  awaitingBuyer: number;
  returnSaved: number;
  closed: number;
  expired: number;
  funnel: { created: number; paired: number };
  createdLast7Days: { label: string; count: number }[];
};
type LinkEventView = { type: 'created' | 'paired' | 'cancelled'; actor: 'merchant' | 'customer'; at: number };
const eventLabel: Record<LinkEventView['type'], string> = {
  created: 'Booking link created',
  paired: 'Return destination saved',
  cancelled: 'Booking closed by organizer',
};
function LinksBarChart({ days }: { days: Overview['createdLast7Days'] }) {
  const max = Math.max(1, ...days.map((d) => d.count));
  const total = days.reduce((sum, d) => sum + d.count, 0);
  const height = 140;
  return (
    <svg
      viewBox="0 0 560 210"
      role="img"
      aria-label={`Booking links created per day over the last 7 days. ${total} created.`}
    >
      {[0, 0.5, 1].map((fraction) => (
        <g key={fraction}>
          <line x1="36" x2="552" y1={170 - height * fraction} y2={170 - height * fraction} stroke="#ddd7f2" strokeDasharray="3 5" />
          <text x="30" y={174 - height * fraction} textAnchor="end" fontSize="11" fill="#696577">
            {Math.round(max * fraction)}
          </text>
        </g>
      ))}
      {days.map((day, index) => {
        const barHeight = (day.count / max) * height;
        const x = 52 + index * 72;
        return (
          <g key={index}>
            <rect x={x} y={170 - barHeight} width="42" height={Math.max(barHeight, day.count ? 6 : 0)} rx="12" fill="#513892">
              <title>{`${day.label}: ${day.count} ${day.count === 1 ? 'link' : 'links'} created`}</title>
            </rect>
            <text x={x + 21} y="194" textAnchor="middle" fontSize="12" fill="#696577">
              {day.label}
            </text>
          </g>
        );
      })}
      <line x1="36" x2="552" y1="170" y2="170" stroke="#b9b2d8" />
    </svg>
  );
}
function StatusDonut({ overview }: { overview: Overview }) {
  const segments = [
    { label: 'Waiting for guest', value: overview.awaitingBuyer, color: '#513892' },
    { label: 'Return saved', value: overview.returnSaved, color: '#9d8cff' },
    { label: 'Closed', value: overview.closed, color: '#c9c2e8' },
    { label: 'Expired', value: overview.expired, color: '#e3def5' },
  ];
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  let offset = circumference / 4;
  return (
    <div className="rp-donut-wrap">
      <svg
        viewBox="0 0 160 160"
        width="160"
        height="160"
        role="img"
        aria-label={`Link status distribution. ${overview.total} links in total.`}
      >
        <circle cx="80" cy="80" r={radius} fill="none" stroke="#eeeaf9" strokeWidth="22" />
        {overview.total > 0 &&
          segments.map((segment) => {
            const length = (segment.value / overview.total) * circumference;
            const dashOffset = offset;
            offset -= length;
            return (
              <circle
                key={segment.label}
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke={segment.color}
                strokeWidth="22"
                strokeDasharray={`${Math.max(length - 1.5, 0)} ${circumference}`}
                strokeDashoffset={dashOffset}
              >
                <title>{`${segment.label}: ${segment.value}`}</title>
              </circle>
            );
          })}
        <text x="80" y="79" textAnchor="middle" fontSize="26" fontWeight="650" fill="#241d3d">
          {overview.total}
        </text>
        <text x="80" y="99" textAnchor="middle" fontSize="12" fill="#696577">
          links
        </text>
      </svg>
      <ul className="rp-legend">
        {segments.map((segment) => (
          <li key={segment.label}>
            <span className="rp-dot" style={{ background: segment.color }} aria-hidden />
            {segment.label}: <strong>{segment.value}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
function BookingFunnel({ funnel }: { funnel: Overview['funnel'] }) {
  const percent = funnel.created ? Math.round((funnel.paired / funnel.created) * 100) : 0;
  return (
    <div className="rp-funnel">
      <div className="rp-funnel-row">
        <span className="rp-funnel-label">
          Links created<strong>{funnel.created}</strong>
        </span>
        <span className="rp-funnel-bar" style={{ width: '100%' }} aria-hidden />
        <span>100%</span>
      </div>
      <div className="rp-funnel-row">
        <span className="rp-funnel-label">
          Return saved<strong>{funnel.paired}</strong>
        </span>
        <span className="rp-funnel-bar paired" style={{ width: `${Math.max(percent, funnel.paired ? 4 : 0)}%` }} aria-hidden />
        <span>{percent}%</span>
      </div>
    </div>
  );
}
const paymentReason: Record<Link['payment']['reason'], string> = {
  payments_paused: 'Payments are paused. No payment has been submitted for this booking.',
  request_expired: 'The payment request expired before any payment was submitted.',
  booking_closed: 'This booking was closed before any payment was submitted.',
};
const linkPath = (id: string) => '/book/' + id;
const dateLabel = (time: number) =>
  time
    ? new Date(time).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'Date and time';
const statusLabel = {
  open: 'Awaiting buyer',
  paired: 'Return request saved',
  cancelled: 'Booking closed',
  expired: 'Booking expired',
};
function TicketPreview({ title, studio, start }: Pick<Link, 'title' | 'studio' | 'start'>) {
  const [paused, setPaused] = useMotion();
  return (
    <div className={`rp-stage ${paused ? 'still' : ''}`}>
      <Film name="lead" paused={paused} />
      <Pass title={title} studio={studio} date={dateLabel(start)} />
      <MotionButton paused={paused} toggle={() => setPaused(!paused)} />
    </div>
  );
}
function Terms() {
  return (
    <div className="rp-terms">
      <LockKeyhole size={17} aria-hidden />
      <p>Keep this browser's site data. Your wallet alone can't restore a private request.</p>
    </div>
  );
}
export function Workshops({
  route,
  bookingId,
}: { route: 'entry' | 'merchant' | 'bookings' | 'buyer' | 'merchantDetail'; bookingId?: string }) {
  const buyer = route === 'buyer';
  const merchantDetail = route === 'merchantDetail';
  const entry = route === 'entry';
  const bookings = route === 'bookings';
  const id = bookingId ?? '';
  const [wallet, setWallet] = useState<Connection>();
  const [session, setSession] = useState<Profile>();
  const [selected, setSelected] = useState<Role>('customer');
  const role = entry ? session?.role ?? selected : buyer || bookings ? 'customer' : 'merchant';
  const historyPage = !buyer && role === 'customer';
  const profile = session?.role === role ? session : undefined;
  const [intent, setIntent] = useState<Intent>();
  const [links, setLinks] = useState<Link[]>([]);
  const [busy, setBusy] = useState('Loading');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [closing, setClosing] = useState('');
  const [vaultStatus, setVaultStatus] = useState('');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [detailEvents, setDetailEvents] = useState<LinkEventView[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [title, setTitle] = useState(''),
    [studio, setStudio] = useState(''),
    [when, setWhen] = useState('');
  const generation = useRef(0);
  const lock = useRef(false);
  const draft = useRef<{ key: string; request: string } | null>(null);
  const link = links[0];
  const start = new Date(when).getTime();
  async function perform(label: string, action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(label);
    setError('');
    setCopied('');
    try {
      await action();
    } catch (e) {
      if (e instanceof SignedOut) clearAccount();
      setError(
        e instanceof Notice ? e.message : 'Could not confirm the action. Refresh bookings before retrying.',
      );
    } finally {
      setBusy('');
      lock.current = false;
    }
  }
  function clearAccount() {
    generation.current++;
    draft.current = null;
    setWallet(undefined);
    setSession(undefined);
    setCopied('');
    setClosing('');
    setVaultStatus('');
    setOverview(null);
    setDetailEvents([]);
    if (buyer) setLinks((current) => current.map((item) => ({ ...item, destination: null })));
    else setLinks([]);
  }
  async function load() {
    const version = generation.current;
    const account: Profile | null = await api('profile');
    let rows: Link[] = [];
    let events: LinkEventView[] = [];
    let counts: Overview | null = null;
    if (buyer) {
      rows = [await api('view', { id })];
    } else if (merchantDetail) {
      if (account?.role === 'merchant') {
        const detail = await api('detail', { id, address: account.address });
        events = detail.events ?? [];
        rows = [detail];
      }
    } else if (account && (entry || account.role === role)) {
      rows = await api(account.role === 'customer' ? 'bookings' : 'list', {
        address: account.address,
        ...(account.role === 'merchant' ? { query, status: statusFilter || undefined } : {}),
      });
      if (account.role === 'merchant')
        counts = await api('overview', { address: account.address });
    }
    if (version !== generation.current) return;
    if (wallet && account && account.address !== wallet.account) setWallet(undefined);
    setSession(account ?? undefined);
    setLinks(rows);
    setDetailEvents(events);
    setOverview(counts);
  }
  async function logout(keepSession = false) {
    if (!keepSession) await api('logout');
    if (keepSession) setWallet(undefined);
    else clearAccount();
    if (wallet?.disconnect) {
      try { await wallet.disconnect(); }
      catch { setError('Check your mobile wallet and disconnect Return Pair there.'); }
    }
  }
  useEffect(() => {
    void perform('Loading', load);
  }, []);
  useEffect(() => {
    if (!wallet) return;
    const p = wallet.provider;
    function invalidate() {
      clearAccount();
      setIntent(undefined);
      setError('Wallet changed. Connect again.');
      if (session)
        void api('logout').catch(() => setError('Could not sign out. Refresh and sign out before leaving.'));
    }
    const events = ['accountsChanged', 'chainChanged', 'disconnect'];
    events.forEach((e) => p.on?.(e, invalidate));
    return () => events.forEach((e) => p.removeListener?.(e, invalidate));
  }, [wallet, session]);
  function open(intent: Intent) {
    setError('');
    setIntent(intent);
  }
  async function prepare() {
    if (!profile || !wallet) return open(profile ? 'connect' : 'signup');
    const address = profile.address;
    if (wallet.account !== address) throw new Notice('Connect the wallet used to sign in.');
    const version = generation.current;
    const details = { title: title.trim(), studio: studio.trim(), start };
    if (!buyer && (!start || start <= Date.now())) throw new Notice('Choose a future workshop date.');
    const key = JSON.stringify([wallet.account, buyer ? id : details]);
    if (draft.current?.key !== key) {
      try {
        // circomlibjs loads blake-hash, which expects the browser Buffer polyfill.
        if (!('Buffer' in globalThis))
          Object.assign(globalThis, { Buffer: (await import('buffer/')).Buffer });
        const { issue } = await import('./request-vault.js');
        draft.current = { key, request: await issue(wallet.account) };
      } catch {
        throw new Notice('Could not save and reopen your private request. Enable site storage and retry.');
      }
    }
    await checkWallet(wallet);
    if (generation.current !== version) throw new Notice('Wallet changed. Connect again.');
    const request = draft.current.request;
    const result: Link = buyer
      ? await api('pair', { id, address, destination: request })
      : await api('create', { address, ...details, charge: request });
    if (generation.current !== version) return;
    if (buyer ? result.destination !== request || result.charge !== link.charge : result.charge !== request)
      throw new Notice('Request mismatch. Stop and contact the organizer.');
    draft.current = null;
    setLinks((current) => [result, ...current.filter((item) => item.id !== result.id)]);
    if (!buyer) {
      setTitle('');
      setWhen('');
      const counts: Overview = await api('overview', { address });
      if (generation.current === version) setOverview(counts);
    }
    requestAnimationFrame(() => document.getElementById('rp-records')?.focus());
  }
  async function checkSaved() {
    if (!profile || !link?.destination) return;
    if (!wallet) return open('connect');
    if (wallet.account !== profile.address) throw new Notice('Connect the wallet used to sign in.');
    if (!('Buffer' in globalThis))
      Object.assign(globalThis, { Buffer: (await import('buffer/')).Buffer });
    const { hasSaved } = await import('./request-vault.js');
    const found = await hasSaved(wallet.account, link.destination);
    setVaultStatus(
      found
        ? 'Verified on this device: your saved return request matches this booking and can be reloaded here.'
        : 'Not found on this device. Wallet sign-in restores your booking list, not the private request. Clearing site data loses it — do not pay again; contact the organizer if you need help.',
    );
  }
  useEffect(() => {
    document.title = `Return Pair | ${entry && !session ? 'Choose account' : buyer ? 'Workshop checkout' : merchantDetail ? 'Booking detail' : historyPage ? 'My bookings' : 'Workshop links'}`;
  }, [session, historyPage]);
  const dialog = intent && (
        <WalletDialog
          role={role}
          intent={intent}
          wallet={wallet}
          profile={profile}
          onConnect={setWallet}
          onClose={() => setIntent(undefined)}
          onDisconnect={() => logout(!!session && !profile)}
          onVerified={(account) => {
            setSession(account);
            void perform('Loading', load);
          }}
        />
      );
  if (entry && !session) return (
    <Welcome busy={!!busy} error={error} retry={() => perform('Refreshing', load)}
      choose={(next, mode) => { setSelected(next); open(mode); }}>
      {dialog}
    </Welcome>
  );
  return (
    <div className="booking-app">
      <a className="skip" href="#work">
        Skip to bookings
      </a>
      <header className="pair-header">
        <Brand />
        <nav aria-label="Workshop">
          <a href="/#how">How it works</a>
          <a href="/#questions">FAQ</a>
        </nav>
        <button className="pair-ink" aria-haspopup="dialog" disabled={!!busy} onClick={() => open('connect')}>
          <Wallet size={17} aria-hidden />
          {wallet ? short(wallet.account) : 'Connect wallet'}
        </button>
      </header>
      {dialog}
      <main id="work">
        <div className="rp-heading">
          <div>
            <h1>{buyer ? 'Your booking' : merchantDetail ? 'Booking detail' : historyPage ? 'My bookings' : 'Workshop links'}</h1>
            <p>
              {buyer
                ? 'Check the booking before saving a private return request.'
                : merchantDetail
                  ? 'This booking\u2019s link, payment and lifecycle record.'
                  : historyPage
                    ? 'Open a workshop invitation to save a return request.'
                    : 'Create one link for each guest. Each link reserves a single seat.'}
            </p>
          </div>
          <div className="rp-network">
            <span>
              <Info size={16} aria-hidden />
              BSC Testnet &middot; Payments paused
            </span>
            <p>
              {wallet
                ? `${wallet.wei > 0n && wallet.wei < 1000000000000n ? '<0.000001 tBNB' : balance(wallet.wei)} available in connected wallet`
                : 'Local requests only. No funds will move.'}
            </p>
          </div>
        </div>
        <div className="rp-access">
          <div>
            <strong>
              {profile
                ? `Signed in as ${role}`
                : role === 'merchant'
                  ? 'Merchant account'
                  : 'Customer account'}
            </strong>
            <p>
              {profile
                ? short(profile.address)
                : role === 'merchant'
                  ? 'Save and manage your workshop links with a wallet.'
                  : 'Keep your bookings together with a wallet.'}
            </p>
          </div>
          <div className="rp-account-actions">
            <a href={historyPage ? '/app/merchant' : '/app/bookings'}>
              {historyPage ? 'Merchant workspace' : 'My bookings'}
            </a>
            {profile ? (
              <button className="rp-text" disabled={!!busy} onClick={() => perform('Signing out', logout)}>
                Sign out
              </button>
            ) : (
              <>
                <button className="rp-text" disabled={!!busy} onClick={() => open('signin')}>
                  Sign in
                </button>
                <button className="pair-ink" disabled={!!busy} onClick={() => open('signup')}>
                  Sign up as {role}
                </button>
              </>
            )}
          </div>
        </div>
        {session && !profile && (
          <div className="rp-other-role">
            <p>
              Continuing as a {role} will end your active {session.role} session in this browser.
            </p>
            <button className="rp-text" disabled={!!busy} onClick={() => perform('Signing out', logout)}>
              Sign out
            </button>
          </div>
        )}
        <div className="rp-feedback" role="alert">
          {error}
        </div>
        <div className="rp-feedback" role="status">
          {busy && busy + '\u2026'}
        </div>
        {buyer && !link && !busy && (
          <button className="rp-text" onClick={() => perform('Refreshing', load)}>
            Retry booking <RefreshCw size={16} aria-hidden />
          </button>
        )}
        {historyPage ? (
          profile && (
            <section className="rp-history">
              <div className="rp-record-head">
                <h2>Saved workshops</h2>
                <button disabled={!!busy} className="rp-text" onClick={() => perform('Refreshing', load)}>
                  Refresh
                </button>
              </div>
              {!busy && !links.length && <p>No bookings yet. Ask the organizer for a booking link.</p>}
              {links.map((item) => (
                <article key={item.id} className="rp-row">
                  <div>
                    <h3>{item.title}</h3>
                    <p>
                      {item.studio} &middot; {dateLabel(item.start)} &middot; {statusLabel[item.status]} &middot; Payment:{' '}
                      {paymentLabel[item.payment.status].toLowerCase()}
                    </p>
                  </div>
                  <a className="rp-text" href={linkPath(item.id)}>
                    View checkout <ArrowUpRight size={16} aria-hidden />
                  </a>
                </article>
              ))}
              <Terms />
            </section>
          )
        ) : buyer ? (
          link && (
            <div className="rp-layout">
              <TicketPreview {...link} />
              <section className="rp-detail" id="rp-records" tabIndex={-1}>
                <h2>
                  {link.status === 'open'
                    ? 'Prepare your return'
                    : link.status === 'paired' && !link.destination
                      ? 'Link already used'
                      : statusLabel[link.status]}
                </h2>
                <dl>
                  <div>
                    <dt>Payment amount</dt>
                    <dd>
                      {balance(BigInt(link.payment.amount))} &middot; BSC Testnet (97)
                    </dd>
                  </div>
                  <div>
                    <dt>Payment</dt>
                    <dd>{paymentLabel[link.payment.status]}</dd>
                  </div>
                  <div>
                    <dt>Transaction</dt>
                    <dd>
                      {link.payment.txHash
                        ? link.payment.txHash
                        : 'No transaction — nothing has been submitted'}
                    </dd>
                  </div>
                  <div>
                    <dt>Refund</dt>
                    <dd>None — no payment has been made, so there is nothing to refund</dd>
                  </div>
                </dl>
                <p>{paymentReason[link.payment.reason]}</p>
                <h3>Timeline</h3>
                <ol>
                  <li>
                    Booking link created
                    {link.createdAt ? ` · ${dateLabel(link.createdAt)}` : ' · before timestamps were kept'}
                  </li>
                  <li>
                    Return destination saved
                    {link.pairedAt
                      ? ` · ${dateLabel(link.pairedAt)}`
                      : link.status === 'paired'
                        ? ' · saved (time not recorded)'
                        : ' · not yet'}
                  </li>
                  <li>Payment: {paymentLabel[link.payment.status].toLowerCase()}</li>
                </ol>
                {link.destination && profile && (
                  <>
                    <button
                      className="rp-text"
                      disabled={!!busy}
                      onClick={() => perform('Checking this device', checkSaved)}
                    >
                      <RefreshCw size={16} aria-hidden /> Check this device for my saved return
                    </button>
                    {vaultStatus && <p role="status">{vaultStatus}</p>}
                  </>
                )}
                {link.destination && !profile && (
                  <p>Sign in with the matching customer wallet to check whether your saved return is on this device.</p>
                )}
                <p>
                  The organizer must approve and fund any refund. Saving a request gives them a private
                  destination to use if they cancel.
                </p>
                <Terms />
                {link.status === 'open' && (
                  <>
                    <p>
                      Only the intended guest should claim this link. Saving a request uses the single seat.
                    </p>
                    <button
                      className="pair-ink rp-action"
                      disabled={!!busy}
                      onClick={() => perform('Saving request', prepare)}
                    >
                      {!profile
                        ? 'Sign up to save your return'
                        : !wallet
                          ? 'Connect to save your return'
                          : 'Save return request'}{' '}
                      <ActionArrow />
                    </button>
                  </>
                )}
                <button className="rp-text" disabled={!!busy} onClick={() => perform('Refreshing', load)}>
                  <RefreshCw size={16} aria-hidden />
                  Refresh booking
                </button>
              </section>
            </div>
          )
        ) : merchantDetail ? (
          profile ? (
            link ? (
              <section className="rp-detail" id="rp-records" tabIndex={-1}>
                <h2>{link.title}</h2>
                <p>
                  {link.studio} &middot; {dateLabel(link.start)}
                </p>
                <dl>
                  <div>
                    <dt>Booking status</dt>
                    <dd>{statusLabel[link.status]}</dd>
                  </div>
                  <div>
                    <dt>Payment amount</dt>
                    <dd>
                      {balance(BigInt(link.payment.amount))} &middot; BSC Testnet (97)
                    </dd>
                  </div>
                  <div>
                    <dt>Payment</dt>
                    <dd>{paymentLabel[link.payment.status]}</dd>
                  </div>
                  <div>
                    <dt>Transaction</dt>
                    <dd>
                      {link.payment.txHash
                        ? link.payment.txHash
                        : 'No transaction — nothing has been submitted'}
                    </dd>
                  </div>
                  <div>
                    <dt>Refund</dt>
                    <dd>None — no payment has been made, so there is nothing to refund</dd>
                  </div>
                  <div>
                    <dt>Return destination fingerprint</dt>
                    <dd>{link.destinationFingerprint ?? 'Not saved yet'}</dd>
                  </div>
                </dl>
                <p>{paymentReason[link.payment.reason]}</p>
                <h3>Lifecycle</h3>
                {detailEvents.length ? (
                  <ol>
                    {detailEvents.map((event, index) => (
                      <li key={index}>
                        {eventLabel[event.type]} &middot;{' '}
                        {event.at ? dateLabel(event.at) : 'time not recorded'} &middot; {event.actor}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p>No lifecycle events recorded for this booking.</p>
                )}
                {['open', 'paired'].includes(link.status) && (
                  <div className="rp-actions">
                    {link.status === 'open' && (
                      <button
                        disabled={!!busy}
                        onClick={() =>
                          perform('Copying', async () => {
                            await navigator.clipboard.writeText(location.origin + linkPath(link.id));
                            setCopied(link.id);
                          })
                        }
                      >
                        {copied === link.id ? (
                          <>
                            <Check size={16} aria-hidden /> Copied
                          </>
                        ) : (
                          <>
                            <Copy size={16} aria-hidden /> Copy link
                          </>
                        )}
                      </button>
                    )}
                    {closing === link.id ? (
                      <>
                        <button
                          className="rp-danger"
                          disabled={!!busy}
                          onClick={() =>
                            perform('Closing', async () => {
                              await api('cancel', { id: link.id, address: profile.address });
                              setClosing('');
                              await load();
                            })
                          }
                        >
                          Confirm closure
                        </button>
                        <button onClick={() => setClosing('')}>Keep open</button>
                      </>
                    ) : (
                      <button onClick={() => setClosing(link.id)}>Close link</button>
                    )}
                  </div>
                )}
                <div className="rp-actions">
                  <a href={linkPath(link.id)}>
                    Open guest checkout <ArrowUpRight size={16} aria-hidden />
                  </a>
                </div>
                <a className="rp-text" href="/app/merchant">
                  Back to all bookings
                </a>
              </section>
            ) : (
              !busy && (
                <button className="rp-text" onClick={() => perform('Refreshing', load)}>
                  Retry booking <RefreshCw size={16} aria-hidden />
                </button>
              )
            )
          ) : (
            <section>
              <h2>Sign in as merchant</h2>
              <p>Booking details are only visible to the organizer who created the link.</p>
              <button className="pair-ink rp-action" disabled={!!busy} onClick={() => open('signin')}>
                Sign in as merchant <ActionArrow />
              </button>
            </section>
          )
        ) : (
          <>
            <div className="rp-layout">
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void perform('Creating link', prepare);
                }}
              >
                <h2>New booking</h2>
                <p>One seat costs 0.005 tBNB.</p>
                <label>
                  Workshop name
                  <input
                    required
                    minLength={2}
                    maxLength={70}
                    placeholder="e.g. Handbound journals"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <label>
                  Organizer name
                  <input
                    required
                    minLength={2}
                    maxLength={70}
                    autoComplete="organization"
                    placeholder="Studio or organizer"
                    value={studio}
                    onChange={(e) => setStudio(e.target.value)}
                  />
                </label>
                <label>
                  Starts · {Intl.DateTimeFormat().resolvedOptions().timeZone}
                  <input
                    type="datetime-local"
                    required
                    value={when}
                    onChange={(e) => setWhen(e.target.value)}
                  />
                </label>
                <button disabled={!!busy} className="pair-ink rp-action">
                  {!profile
                    ? 'Sign up to create a link'
                    : !wallet
                      ? 'Connect to create a link'
                      : 'Create booking link'}{' '}
                  <ActionArrow />
                </button>
                <Terms />
              </form>
              <TicketPreview {...{ title, studio, start }} />
            </div>
            {profile && (
              <section id="rp-records" tabIndex={-1}>
                <div className="rp-record-head">
                  <h2>Your workshop links</h2>
                  <button className="rp-text" disabled={!!busy} onClick={() => perform('Refreshing', load)}>
                    <RefreshCw size={16} aria-hidden />
                    Refresh
                  </button>
                </div>
                <p>
                  Share only with your guest. Local links open on this computer. Use a separate browser
                  profile for the guest.
                </p>
                {overview && (
                  <>
                    <div className="rp-overview" aria-label="Workshop link overview">
                      <div>
                        <strong>{overview.awaitingBuyer}</strong>
                        <span>Waiting for guest — no one has claimed these links yet</span>
                      </div>
                      <div>
                        <strong>{overview.returnSaved}</strong>
                        <span>Return saved — guest saved a return; payment not started</span>
                      </div>
                      <div>
                        <strong>{overview.closed}</strong>
                        <span>Closed by you before payment</span>
                      </div>
                      <div>
                        <strong>{overview.expired}</strong>
                        <span>Expired — start time passed</span>
                      </div>
                    </div>
                    <p>Counts are booking-link states from your saved links, not payments. Total: {overview.total}.</p>
                    <div className="rp-charts">
                      <div className="rp-chart-card">
                        <h3>Booking links created</h3>
                        <p className="rp-chart-sub">Last 7 days, from saved link timestamps</p>
                        <LinksBarChart days={overview.createdLast7Days} />
                      </div>
                      <div className="rp-chart-card">
                        <h3>Link status</h3>
                        <p className="rp-chart-sub">Share of your {overview.total} saved links</p>
                        <StatusDonut overview={overview} />
                      </div>
                    </div>
                    <div className="rp-chart-card rp-funnel-card">
                      <h3>From link to saved return</h3>
                      <p className="rp-chart-sub">
                        Every link you created, and how many guests went on to save a private return request
                      </p>
                      <BookingFunnel funnel={overview.funnel} />
                    </div>
                    <form
                      className="rp-filters"
                      role="search"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void perform('Searching', load);
                      }}
                    >
                      <label>
                        Search your links
                        <input
                          type="search"
                          name="booking-search"
                          placeholder="Workshop or organizer name"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                        />
                      </label>
                      <label>
                        Status
                        <select
                          name="booking-status"
                          value={statusFilter}
                          onChange={(e) => setStatusFilter(e.target.value)}
                        >
                          <option value="">All statuses</option>
                          <option value="open">Awaiting guest</option>
                          <option value="paired">Return saved</option>
                          <option value="cancelled">Closed</option>
                          <option value="expired">Expired</option>
                        </select>
                      </label>
                      <button className="rp-text" disabled={!!busy}>
                        Search
                      </button>
                    </form>
                  </>
                )}
                {!links.length && !busy && !error && (
                  <p>{query || statusFilter ? 'No booking links match this search.' : 'No booking links yet.'}</p>
                )}
                {links.map((item) => (
                  <article key={item.id} className="rp-row">
                    <div>
                      <h3>{item.title}</h3>
                      <p>
                        {dateLabel(item.start)} · {statusLabel[item.status]}
                      </p>
                    </div>
                    <div className="rp-actions">
                      <a href={`/app/merchant/${item.id}`}>
                        View booking <ArrowUpRight size={16} aria-hidden />
                      </a>
                      {['open', 'paired'].includes(item.status) && (
                        <>
                          {item.status === 'open' && (
                            <button
                              disabled={!!busy}
                              onClick={() =>
                                perform('Copying', async () => {
                                  await navigator.clipboard.writeText(location.origin + linkPath(item.id));
                                  setCopied(item.id);
                                })
                              }
                            >
                              {copied === item.id ? (
                                <>
                                  <Check size={16} aria-hidden />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy size={16} aria-hidden />
                                  Copy link
                                </>
                              )}
                            </button>
                          )}
                          {closing === item.id ? (
                            <>
                              <button
                                className="rp-danger"
                                disabled={!!busy}
                                onClick={() =>
                                  perform('Closing', async () => {
                                    await api('cancel', { id: item.id, address: profile.address });
                                    setClosing('');
                                    await load();
                                  })
                                }
                              >
                                Confirm closure
                              </button>
                              <button onClick={() => setClosing('')}>Keep open</button>
                            </>
                          ) : (
                            <button onClick={() => setClosing(item.id)}>Close link</button>
                          )}
                        </>
                      )}
                    </div>
                  </article>
                ))}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
