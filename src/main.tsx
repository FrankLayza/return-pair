import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ArrowLeft,
  Check,
  ChevronDown,
  X,
  Plus,
  RotateCw,
  Store,
  Ticket,
  ShieldCheck,
  Play,
  Sun,
  CalendarDays,
  MapPin,
  UserRound,
  FlaskConical,
  ArrowLeftRight,
} from "lucide-react";
import { spring, pull } from "./vbase/core.js";
import type { Booking } from "../server/demo.ts";
import "@fontsource-variable/dm-sans";
import "./index.css";
import { Landing } from "./Landing";
import { Brand } from "./PairUI";
import "./style.css";
import { Workshops } from "./Workshops";

const names = ["Bob", "Alice"];
const short = (id: string) => id.slice(0, 8).toUpperCase();
const price = "0.005 tBNB";
const labels = {
  open: "Awaiting payment",
  paid: "Paid",
  checking: "Checking refund",
  sent: "Refund sent",
  received: "Refund received",
};
const steps = ["Pay", "Refund", "Confirm"];

function EventTicket({ order }: { order: Booking }) {
  const day = new Date(order.created + 86400000).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  return (
    <article className="pass" aria-label="Workshop ticket">
      <img src="/fieldwork.webp" alt="" width="1680" height="736" />
      <div className="studio">
        <Sun />
        Fieldwork Studio
      </div>
      <div className="pass-body">
        <h2>Landscape printmaking</h2>
        <p>
          <CalendarDays />
          {day} <span aria-hidden="true">/</span> 10:00 AM to 12:00 PM
        </p>
        <p>
          <MapPin />
          Studio 04, The Print House
        </p>
      </div>
      <div className="stub">
        <span>
          <Ticket />1 seat for {order.buyer}
        </span>
        <code>#{short(order.id)}</code>
      </div>
    </article>
  );
}

// The endpoints stay put. Only a confirmed action moves the token in the app.
function Route({
  buyer,
  reverse,
  moving,
}: {
  buyer: string;
  reverse: boolean;
  moving: boolean;
}) {
  const track = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = track.current!;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    if (!moving || media.matches) return;
    const position = spring(0);
    let frame = 0,
      last = performance.now();
    function stop() {
      cancelAnimationFrame(frame);
      node.style.removeProperty("--distance");
    }
    function advance(now: number) {
      const x = pull(position, 1, 95, 1, Math.min(0.04, (now - last) / 1000));
      last = now;
      node.style.setProperty("--distance", String(x));
      if (x < 0.997) frame = requestAnimationFrame(advance);
      else stop();
    }
    node.style.setProperty("--distance", "0");
    frame = requestAnimationFrame(advance);
    media.addEventListener("change", stop);
    return () => {
      stop();
      media.removeEventListener("change", stop);
    };
  }, [moving, reverse, buyer]);
  return (
    <div
      className="route"
      role="img"
      aria-label={
        reverse
          ? `Fieldwork Studio to ${buyer}`
          : `${buyer} to Fieldwork Studio`
      }
    >
      <span>
        <i>
          <UserRound />
        </i>
        {buyer}
      </span>
      <span
        ref={track}
        className={
          "rail" + (reverse ? " reverse" : "") + (moving ? " moving" : "")
        }
      >
        <i>
          <ArrowRight />
        </i>
      </span>
      <span>
        <i>
          <Store />
        </i>
        Fieldwork Studio
      </span>
    </div>
  );
}

function Walkthrough({ buyer, phase }: { buyer: string; phase: number }) {
  const guide = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  const slides = [
    [
      `Pay as ${buyer}`,
      `Select Pay ${price} to reserve one seat. The booking saves a separate return request so the studio can refund ${buyer} later.`,
    ],
    [
      "Refund as the studio",
      `Imagine the workshop is cancelled. Switch to merchant, choose Cancel & refund, then approve the refund. ${buyer} can be offline.`,
    ],
    [
      "Check the refund",
      `Return to ${buyer} and select Sync refund. Look for Refund received on the same ticket. The studio never had to ask for a wallet address.`,
    ],
  ];
  return (
    <>
      <button
        className="guide-button"
        onClick={() => {
          setStep(phase === 3 ? 0 : phase);
          guide.current?.showModal();
        }}
      >
        <Play />
        Walkthrough
      </button>
      <dialog ref={guide} aria-labelledby="guide-title">
        <button
          className="close"
          aria-label="Close walkthrough"
          onClick={() => guide.current?.close()}
        >
          <X />
        </button>
        <div aria-live="polite">
          <small>Example {step + 1} of 3</small>
          <h2 id="guide-title">{slides[step][0]}</h2>
          <Route key={step} buyer={buyer} reverse={step !== 0} moving />
          <p>{slides[step][1]}</p>
        </div>
        <div className="guide-actions">
          <button disabled={!step} onClick={() => setStep(step - 1)}>
            <ArrowLeft />
            Back
          </button>
          <button
            className="primary"
            onClick={() =>
              step === 2 ? guide.current?.close() : setStep(step + 1)
            }
          >
            {step === 2 ? "Close guide" : "Next"}
            <ArrowRight />
          </button>
        </div>
      </dialog>
    </>
  );
}

function RequestDetails({ order }: { order: Booking }) {
  return (
    <details className="requests">
      <summary>
        Request details
        <ChevronDown />
      </summary>
      <dl>
        <div>
          <dt>Payment request</dt>
          <dd>
            <code>{short(order.charge)}</code>
          </dd>
        </div>
        <div>
          <dt>Return request</dt>
          <dd>
            <code>{short(order.destination)}</code>
          </dd>
        </div>
        {order.attempt && (
          <div>
            <dt>Refund reference</dt>
            <dd>
              <code>{short(order.attempt)}</code>
            </dd>
          </div>
        )}
      </dl>
      <p>
        The payment and return requests belong to this booking. The studio can
        only send a refund to the saved return request.
      </p>
    </details>
  );
}

function instructions(order: Booking, merchant: boolean) {
  const { buyer, state } = order;
  if (merchant) {
    switch (state) {
      case "open":
        return [
          "Waiting for payment",
          `Return to ${buyer} to pay for the seat. You can approve a refund after payment.`,
        ];
      case "paid":
        return [
          `Refund ${buyer}’s booking`,
          `The workshop was cancelled. Send the refund to the saved return request while ${buyer} is offline.`,
        ];
      case "checking":
        return [
          "Checking refund",
          "Confirmation was interrupted. Check the original attempt before doing anything else.",
        ];
      case "sent":
        return [
          "Refund sent",
          `Return to ${buyer} and sync this booking to check that the refund arrived.`,
        ];
      case "received":
        return [
          "Refund received",
          `${buyer} confirmed the refund. This booking cannot be refunded again.`,
        ];
    }
  }
  switch (state) {
    case "open":
      return [
        `Book as ${buyer}`,
        `Pay for one seat. Then switch to the studio to refund ${buyer} without asking for a wallet address.`,
      ];
    case "paid":
      return [
        "Booking confirmed",
        `Now imagine the studio cancels the workshop. Switch to the merchant to refund ${buyer}.`,
      ];
    case "checking":
      return [
        "Confirmation pending",
        "Switch to the studio to check the existing refund. You won’t need to send another payment.",
      ];
    case "sent":
      return [
        "Check your refund",
        "The studio sent a refund while you were away. Sync this booking to check for it.",
      ];
    case "received":
      return [
        "Refund received",
        `The full amount came back to ${buyer} through the saved return request. No wallet address was shared with support.`,
      ];
  }
}
function App() {
  const [merchant, setRole] = useState(location.hash === "#merchant");
  const [buyer, setBuyer] = useState(
    sessionStorage.getItem("buyer") || names[0],
  );
  const [orders, setOrders] = useState<Booking[]>([]);
  const [selected, setSelected] = useState(
    sessionStorage.getItem("selected") || "",
  );
  useEffect(() => {
    sessionStorage.setItem("selected", selected);
    sessionStorage.setItem("buyer", buyer);
  }, [selected, buyer]);
  const [pending, setPending] = useState("");
  const [loaded, setLoaded] = useState(false);
  const busy = !!pending;
  const [error, setError] = useState("");
  const [target, setTarget] = useState<Booking | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const guideFocus = useRef(false);
  useEffect(() => {
    if (!busy && guideFocus.current) {
      guideFocus.current = false;
      heading.current?.focus({ preventScroll: true });
      if (
        heading.current &&
        (heading.current.getBoundingClientRect().top < 0 || window.scrollY > 40)
      )
        window.scrollTo(0, 0);
    }
  }, [busy, merchant, orders, selected, buyer]);
  const mine = orders.filter((b) => b.buyer === buyer);
  const order = mine.find((b) => b.id === selected) || mine[0];
  async function run(type: string, b?: Booking, lose = false) {
    if (busy) return;
    if (type !== "list") guideFocus.current = true;
    setPending(type);
    setError("");
    try {
      const response = await fetch("/api/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          buyer,
          id: b?.id,
          request: b?.charge,
          destination: b?.destination,
          lose,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error);
        return;
      }
      setLoaded(true);
      setOrders(result);
      if (type === "new") setSelected(result[0].id);
      if (b && ["refund", "check", "pay", "sync"].includes(type)) {
        setBuyer(b.buyer);
        setSelected(b.id);
      }
    } catch {
      setError(
        "Couldn’t confirm the result. Refresh bookings before taking another action.",
      );
    } finally {
      setPending("");
    }
  }
  useEffect(() => {
    void run("list");
    function followRole() {
      if (location.hash !== "#content") {
        dialog.current?.close();
        setRole(location.hash === "#merchant");
      }
    }
    window.addEventListener("hashchange", followRole);
    return () => window.removeEventListener("hashchange", followRole);
  }, []);
  function changeRole(next: boolean) {
    guideFocus.current = true;
    history.replaceState(null, "", next ? "#merchant" : "#buyer");
    setRole(next);
    void run("list");
  }
  const phase =
    !order || order.state === "open"
      ? 0
      : order.state === "paid" || order.state === "checking"
        ? 1
        : order.state === "sent"
          ? 2
          : 3;
  const [title, hint] = order
    ? instructions(order, merchant)
    : [
        error
          ? "Bookings unavailable"
          : !loaded || busy
            ? "Loading demo..."
            : "Start your demo",
        "",
      ];
  const state = order?.state;
  const reverse =
    state === "checking" || phase >= 2 || (merchant && state === "paid");
  const others = orders.filter((b) => b.id !== order?.id);
  const pendingText: Record<string, string> = {
    pay: "Confirming payment...",
    refund: "Sending refund...",
    check: "Checking status...",
    sync: "Checking refund...",
    list: "Loading bookings...",
    new: "Creating booking...",
  };
  function choose(b: Booking) {
    setSelected(b.id);
    setBuyer(b.buyer);
    guideFocus.current = true;
  }
  function nextAction() {
    if (merchant) {
      if (state === "paid")
        return { label: "Cancel & refund", click: () => setTarget(order) };
      if (state === "checking")
        return { label: "Check status", click: () => run("check", order) };
      return { label: `Return to ${buyer}`, click: () => changeRole(false) };
    }
    switch (state) {
      case "open":
        return { label: `Pay ${price}`, click: () => run("pay", order) };
      case "paid":
      case "checking":
        return { label: "Switch to merchant", click: () => changeRole(true) };
      case "sent":
        return { label: "Sync refund", click: () => run("sync", order) };
      default:
        return { label: "New booking", click: () => run("new") };
    }
  }
  const action = nextAction();
  useEffect(() => {
    if (target) dialog.current?.showModal();
  }, [target]);
  return (
    <div className="demo">
      <a className="skip" href="#content">
        Skip to booking
      </a>
      <header>
        <div className="bar">
          <Brand />
          <ol aria-label="Demo progress" className="steps">
            {steps.map((name, i) => (
              <li
                key={name}
                aria-current={phase === i ? "step" : undefined}
                className={i < phase ? "done" : ""}
              >
                <span>{i < phase ? <Check /> : i + 1}</span>
                {name}
              </li>
            ))}
          </ol>
          <Walkthrough buyer={buyer} phase={phase} />
        </div>
      </header>
      <main className="workspace" id="content" tabIndex={-1}>
        <div className="toolbar">
          <nav aria-label="Demo role" className={merchant ? "studio-view" : ""}>
            {["Buyer", "Merchant"].map((name, i) => (
              <button
                key={name}
                aria-pressed={merchant === !!i}
                disabled={busy}
                onClick={() => changeRole(!!i)}
              >
                {i ? <Store /> : <UserRound />}
                {name}
              </button>
            ))}
          </nav>
          <span className="mode">
            <FlaskConical />
            Local simulation
          </span>
        </div>
        {error && (
          <div role="alert" className="error">
            {error}
            <button disabled={busy} onClick={() => run("list")}>
              <RotateCw />
              Refresh bookings
            </button>
          </div>
        )}
        <p className="sr-only" role="status">
          {pendingText[pending]}
        </p>
        {!order ? (
          <div className="empty">
            <h1>{title}</h1>
            {loaded && !busy && !error && (
              <button className="primary" onClick={() => run("new")}>
                Start a booking
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="booking-sheet" key={order.id}>
              <EventTicket order={order} />
              <section className="decision" aria-labelledby="decision-title">
                <div aria-live="polite" className="decision-copy" key={title}>
                  <h1 id="decision-title" ref={heading} tabIndex={-1}>
                    {merchant ? "Workshop bookings" : title}
                  </h1>
                  {merchant && <h2>{title}</h2>}
                  <p>{hint}</p>
                </div>
                <div className="total">
                  <span>
                    {reverse
                      ? "Full refund"
                      : state === "paid"
                        ? "Paid"
                        : "Total due"}
                  </span>
                  <strong>
                    0.005 <small>tBNB</small>
                  </strong>
                </div>
                <Route
                  buyer={buyer}
                  reverse={reverse}
                  moving={
                    state === "sent" ||
                    state === "received" ||
                    (!merchant && state === "paid")
                  }
                />
                <button
                  className="primary"
                  disabled={busy || !!error}
                  onClick={action.click}
                >
                  {pendingText[pending] || action.label}
                  <span>
                    {busy ? (
                      <RotateCw />
                    ) : phase === 3 && !merchant ? (
                      <Plus />
                    ) : (
                      <ArrowRight />
                    )}
                  </span>
                </button>
                <div className="safety">
                  <ShieldCheck />
                  {state === "open"
                    ? "Demo tokens only. No wallet needed."
                    : state === "checking"
                      ? "One refund attempt saved."
                      : phase === 3
                        ? "Refund confirmed on this booking."
                        : "Return request saved at checkout."}
                </div>
              </section>
            </div>
            <div className="tools">
              <RequestDetails key={order.id} order={order} />
              {merchant ? (
                <button disabled={busy} onClick={() => run("list")}>
                  <RotateCw />
                  Refresh bookings
                </button>
              ) : (
                <div className="buyer-tools">
                  {mine.length > 1 && (
                    <select
                      aria-label="Booking"
                      value={order.id}
                      disabled={busy}
                      onChange={(e) =>
                        choose(mine.find((b) => b.id === e.target.value)!)
                      }
                    >
                      {mine.map((b) => (
                        <option key={b.id} value={b.id}>
                          #{short(b.id)} / {labels[b.state]}
                        </option>
                      ))}
                    </select>
                  )}
                  <div className="switch" role="group" aria-label="Demo buyer">
                    <ArrowLeftRight />
                    Demo buyer{" "}
                    {names.map((name) => (
                      <button
                        key={name}
                        aria-pressed={name === buyer}
                        disabled={busy}
                        onClick={() => {
                          if (buyer === name) return;
                          setBuyer(name);
                          setSelected("");
                          guideFocus.current = true;
                          void run("list");
                        }}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                  {phase !== 3 && (phase > 0 || error) && (
                    <button disabled={busy} onClick={() => run("new")}>
                      <Plus />
                      New booking
                    </button>
                  )}
                </div>
              )}
            </div>
            {merchant && others.length > 0 && (
              <section className="other-bookings">
                <h2>Other bookings</h2>
                {others.map((b) => (
                  <article className="other" key={b.id}>
                    <strong>{b.buyer}</strong>
                    <code>#{short(b.id)}</code>
                    <span>{price}</span>
                    <span>{labels[b.state]}</span>
                    <button
                      disabled={busy}
                      onClick={() => choose(b)}
                      aria-label={`View ${b.buyer} booking ${short(b.id)}`}
                    >
                      View <ArrowRight />
                    </button>
                  </article>
                ))}
              </section>
            )}
          </>
        )}
      </main>
      <dialog
        ref={dialog}
        aria-labelledby="confirm"
        onClose={() => setTarget(null)}
      >
        {target && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const lost = new FormData(e.currentTarget).has("lost");
              dialog.current?.close();
              void run("refund", target, lost);
            }}
          >
            <button
              type="button"
              className="close"
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
            <small>Fieldwork Studio</small>
            <h2 id="confirm">Cancel {target.buyer}’s booking?</h2>
            <p>
              Cancel one seat for Landscape printmaking and return {price} to{" "}
              {target.buyer}. This can only be done once.
            </p>
            <dl>
              <div>
                <dt>Booking</dt>
                <dd>
                  <code>#{short(target.id)}</code>
                </dd>
              </div>
              <div>
                <dt>Return request</dt>
                <dd>
                  <code>{short(target.destination)}</code>
                </dd>
              </div>
            </dl>
            <label>
              <input name="lost" type="checkbox" />
              Simulate lost confirmation
            </label>
            <button type="submit" className="primary" disabled={busy}>
              Approve refund <ArrowRight />
            </button>
          </form>
        )}
      </dialog>
    </div>
  );
}
const demo = /^\/demo\/?$/.test(location.pathname);
const inApp = /^\/(app|book)(\/|$)/.test(location.pathname);
const halo = location.pathname.replace(/\/$/, "") === "/halo";
if (halo) document.title = "USD Halo | Design preview";
if (inApp) document.title = "Return Pair | Workshop checkout";
createRoot(document.getElementById("root")!).render(
  inApp ? <Workshops /> : demo ? <App /> : <Landing halo={halo} />,
);
