import { useState, type ReactNode } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { Brand } from './pair-ui';
import type { Role } from './wallet';
import './welcome.css';

const tickets = [
  { role: 'customer', art: 'bloom', detail: 'View your bookings and save a private return request for each seat.' },
  { role: 'merchant', art: 'case', detail: 'Send workshop invitations and manage each reserved seat.' },
] as const;

export function Welcome({ choose, busy, error, retry, children }: {
  choose: (role: Role, mode: 'signup' | 'signin') => void;
  busy: boolean;
  error: string;
  retry: () => void;
  children: ReactNode;
}) {
  const [returning, setReturning] = useState(false);
  const action = returning ? 'Sign in' : 'Sign up';
  return (
    <div className="booking-app welcome">
      <a className="skip" href="#roles">Skip to accounts</a>
      <header className="pair-header">
        <Brand />
        <div className="welcome-switch">
          <span>{returning ? 'New to Return Pair?' : 'Already have an account?'}</span>
          <button className="pair-ink" onClick={() => setReturning(!returning)}>
            {returning ? 'Sign up' : 'Sign in'}
          </button>
        </div>
      </header>
      <main id="roles" tabIndex={-1}>
        <h1>{returning ? 'Welcome back' : 'Create your account'}</h1>
        <p aria-live="polite">{returning ? 'Choose the account you use for workshops.' : 'Are you joining a workshop or hosting one?'}</p>
        <div className="welcome-pair" aria-busy={busy}>
          {tickets.map(({ role, art, detail }) => (
            <button key={role} className={`welcome-ticket ${role}`} disabled={busy}
              aria-haspopup="dialog" aria-label={`${action} as ${role}`} aria-describedby={`${role}-detail`}
              onClick={() => choose(role, returning ? 'signin' : 'signup')}>
              <span className="welcome-art"><img src={`/${art}.webp`} alt="" /></span>
              <span className="welcome-copy">
                <strong>{role === 'customer' ? 'Customer' : 'Merchant'}</strong>
                <span id={`${role}-detail`}>{detail}</span>
              </span>
              <span className="welcome-stub">{action} as {role}<ArrowRight size={20} aria-hidden /></span>
            </button>
          ))}
        </div>
        {error && <div role="alert">{error} <button className="rp-text" disabled={busy} onClick={retry}>Retry</button></div>}
        <p className="welcome-note" role="status"><ShieldCheck size={17} aria-hidden />
          {busy ? 'Checking your session...' : 'BSC Testnet \u00b7 No payment or network fee to sign in.'}
        </p>
      </main>
      {children}
    </div>
  );
}
