import { ArrowDown, ArrowUp, ArrowUpRight, Play, Plus, ShieldCheck } from 'lucide-react';
import { ActionArrow, Brand, Film, MotionButton, useMotion } from './pair-ui';
import { Story, faq } from './story';

export function Home() {
  const [paused, setPaused] = useMotion();
  return <div className={`pair-home ${paused ? 'still' : ''}`} id="top">
    <a className="skip" href="#content">Skip to content</a>
    <header className="pair-header">
      <Brand />
      <nav aria-label="Main">
        <a href="#how">How it works</a><a href="#privacy">Privacy</a><a href="#questions">FAQ</a><a href="/app/bookings">My bookings</a>
      </nav>
      <a className="pair-ink" href="/app">Open app <ArrowUpRight size={17} aria-hidden /></a>
    </header>
    <main id="content" tabIndex={-1}>
      <section className="pair-hero">
        <Film name="lead" paused={paused} />
        <div className="pair-intro">
          <h1>Private payments.<br />Offline refunds.</h1>
          <p>Give every workshop booking a way back. Pair a return request at checkout so you can refund a guest even after they close the tab.</p>
          <div className="pair-choices">
            <a className="pair-ink" href="/app/merchant">Create a booking link <ActionArrow /></a>
            <a className="pair-watch" href="/demo"><Play size={16} aria-hidden />Try the demo</a>
          </div>
          <small><ShieldCheck size={17} aria-hidden />Testnet preview. Payments are paused.</small>
        </div>
        <a className="pair-jump" href="#how">How it works <ArrowDown size={16} aria-hidden /></a>
        <MotionButton paused={paused} toggle={() => setPaused(!paused)} />
      </section>
      <Story />
      <section className="pair-privacy" id="privacy">
        <div>
          <h2>Skip the wallet<br />address exchange.</h2>
          <p>A guest saves a private return request with their booking. If you cancel, you already have the destination. There’s no need to ask for a wallet address over email.</p>
          <p>Return Pair stores your sign-in address. The organizer sees the booking, price and paired requests. A refund always needs their approval and funding.</p>
          <a className="pair-ink" href="/app">Open app <ActionArrow /></a>
        </div>
      </section>
      <section className="pair-faq" id="questions">
        <h2>Questions</h2>
        <div>{faq.map(([q,a]) => <details key={q}>
          <summary>{q}<Plus size={19} aria-hidden /></summary><p>{a}</p>
        </details>)}</div>
      </section>
    </main>
    <footer className="pair-footer"><Brand /><a href="/app/bookings">My bookings</a><a href="#top">Back to top <ArrowUp size={17} aria-hidden /></a></footer>
  </div>;
}
