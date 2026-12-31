'use client';

import { useEffect, useState, useRef } from "react";
import {
  ArrowRight,
  ArrowUp,
  Pause,
  Play,
  X,
} from "lucide-react";
import { createPage } from "./vbase/core.js";
import { tilt } from "./vbase/tilt.js";
import { Brand, Film, useMotion } from "./pair-ui";
import { Home } from "./home";

const brands = [
  ["Stripe", "Georgia,serif", 700, "-.02em", 15],
  ["COINBASE", "Arial,sans-serif", 900, ".08em", 13],
  ["Uniswap", "Trebuchet MS,sans-serif", 600, ".01em", 15],
  ["AAVE", "Courier New,monospace", 700, ".12em", 13],
  ["Compound", "Palatino,Book Antiqua,serif", 400, "-.01em", 16],
  ["MakerDAO", "Impact,Arial Narrow,sans-serif", 400, ".04em", 14],
  ["Chainlink", "Verdana,sans-serif", 700, "-.03em", 13],
] as const;
const backers = [
  ["Fundamental Labs", "Times New Roman,serif", 400, ".02em", 14],
  ["KUCOIN", "Arial Black,sans-serif", 900, ".08em", 16],
  ["NGC", "Impact,sans-serif", 700, ".05em", 18],
  ["NxGen", "Georgia,serif", 600, "-.02em", 17],
  ["Matter Labs", "Helvetica,sans-serif", 700, "-.01em", 15],
  ["DEXTOOLS", "Verdana,sans-serif", 700, ".06em", 14],
  ["NGRAVE", "Courier New,monospace", 700, ".18em", 14],
  ["Polychain", "Palatino,serif", 500, ".03em", 15],
] as const;
function Ticker({ wide = false }: { wide?: boolean }) {
  const items = wide ? backers : brands;
  return (
    <div
      className={
        "overflow-hidden ticker " +
        (wide ? "md:col-span-3" : "w-full max-w-md mt-24")
      }
    >
      <div className={wide ? "backers-track" : "marquee-track"}>
        {[0, 1].map((n) => (
          <div
            key={n}
            aria-hidden={n === 1}
            className="flex items-center shrink-0"
          >
            {items.map(
              ([title, fontFamily, fontWeight, letterSpacing, fontSize]) => (
                <span
                  key={title}
                  className={
                    "shrink-0 whitespace-nowrap " +
                    (wide ? "mx-10 text-black/50" : "mx-7 text-black/60")
                  }
                  style={{
                    fontFamily,
                    fontWeight,
                    letterSpacing,
                    fontSize,
                    fontStyle: title === "Uniswap" ? "italic" : "normal",
                  }}
                >
                  {title}
                </span>
              ),
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
const content = [
  [
    "Savings that bloom",
    "Gain steady returns as your dollar tokens are routed into top-performing DeFi strategies.",
  ],
  [
    "Always fluid,\nalways pegged.",
    "Keep fully dollar-anchored with on-demand access to funds — no lockups or waits.",
  ],
  [
    "Fully\nautomated",
    "Skip the task of tuning positions yourself. USD Halo runs in the background for you.",
  ],
];
const haloLinks = [
  ["Network", "network"],
  ["Ecosystem", "ecosystem"],
  ["Rewards", "rewards"],
  ["Help", "help"],
  ["News", "news"],
];
function Circle() {
  return (
    <span className="bg-white text-black rounded-full p-2">
      <ArrowRight className="w-5 h-5" />
    </span>
  );
}
export function Landing({ halo = false }: { halo?: boolean }) {
  return halo ? <Halo /> : <Home />;
}

function Halo() {
  const root = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const [paused, setPaused] = useMotion();
  const [topic, setTopic] = useState("");
  function preview(value: string) {
    setTopic(value);
    dialog.current?.showModal();
  }
  useEffect(() => {
    if (paused) return;
    const page = createPage(root.current!, { fps: 45 });
    const tiles = root.current!.querySelectorAll<HTMLElement>("[data-tilt]");
    tiles.forEach((tile) => page.add(tilt(page, tile)));
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) active.add(e.target);
          else active.delete(e.target);
        }
        if (active.size) page.start();
        else page.pause();
      },
      { rootMargin: "100px" },
    );
    const active = new Set<Element>();
    tiles.forEach((tile) => observer.observe(tile));

    return () => {
      observer.disconnect();
      page.destroy();
      tiles.forEach((tile) => tile.style.removeProperty("transform"));
    };
  }, [paused]);
  const navButton = (
    <button className="top-action" onClick={() => preview("Open Wallet")}>
      Open Wallet
    </button>
  );
  return (
    <div
      ref={root}
      className={
        "landing flex flex-col bg-[#F5F5F5] " +
        (paused ? "still " : "") +
        "halo"
      }
    >
      <a className="skip" href="#content">
        Skip to content
      </a>
      <div
        id="top"
        className="first h-screen flex flex-col overflow-hidden relative"
      >
        <nav
          aria-label="Main"
          className="absolute top-0 left-0 right-0 z-20 px-6 py-5"
        >
          <div className="max-w-[88rem] mx-auto flex items-center justify-between">
            <Brand halo />
            <div className="hidden md:flex gap-8 text-base font-medium text-gray-700">
              {haloLinks.map(([title, id]) =>
                ["help", "news"].includes(id) ? (
                  <button
                    key={id}
                    onClick={() => preview(title)}
                    className="hover:text-black transition-colors duration-200"
                  >
                    {title}
                  </button>
                ) : (
                  <a
                    key={id}
                    href={"#" + id}
                    className="hover:text-black transition-colors duration-200"
                  >
                    {title}
                  </a>
                ),
              )}
            </div>
            {navButton}
          </div>
        </nav>
        <div
          id="content"
          tabIndex={-1}
          className="first-pad flex-1 px-6 pt-20 pb-6 flex items-end"
        >
          <section
            className="hero relative w-full max-w-[88rem] mx-auto rounded-2xl overflow-hidden"
            style={{ height: "calc(100vh - 96px)" }}
          >
            <Film name="lead" paused={paused} />
            <div className="hero-copy relative z-10 flex flex-col items-start justify-start h-full p-12 pt-36">
              <h1
                className="text-black text-5xl md:text-6xl font-medium leading-tight max-w-xl mb-4"
                style={{ letterSpacing: "-0.04em" }}
              >
                Your Wealth<br />Works
              </h1>
              <p
                className="text-black/70 text-base md:text-lg max-w-md mb-8 leading-relaxed"
                style={{
                  fontFamily: "'Inter',ui-sans-serif,system-ui,sans-serif",
                }}
              >
                An automated, reward-powered digital dollar built for native passive earnings and effortless connection into DeFi.
              </p>
              <button className="pill md:text-lg" onClick={() => preview("Join us")}>
                Join us <Circle />
              </button>
              <Ticker />
            </div>
            <button
              type="button"
              aria-label={paused ? "Play motion" : "Pause motion"}
              className="motion-btn absolute z-10 bottom-5 right-5 rounded-full bg-white/90 hover:bg-white p-3.5"
              onClick={() => setPaused(!paused)}
            >
              {paused ? <Play size={17} /> : <Pause size={17} />}
            </button>
          </section>
        </div>
      </div>
      <main className="bg-[#F5F5F5]">
        <section id="network" className="px-6 py-24 max-w-[88rem] mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-12 mb-16 items-start">
            <div>
              <h2 className="text-4xl md:text-5xl leading-tight mb-8">
                Meet USD Halo.
              </h2>
              <a className="pill" href="#practice">
                Discover it <Circle />
              </a>
            </div>
            <p className="text-black/70 text-2xl md:text-3xl leading-relaxed">
              USD Halo is a reward-earning dollar coin that lets your savings grow while remaining tied to the U.S. dollar.
            </p>
          </div>
          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            id="rewards"
          >
            {content.map(([title, body], i) => (
              <div
                key={i}
                data-tilt="5"
                className={
                  "feature rounded-2xl p-7 min-h-80 flex flex-col justify-between " +
                  (i
                    ? "bg-[#2B2644] text-white"
                    : "lg:col-span-2 bg-cover bg-center bloom")
                }
              >
                <h3 className="text-2xl font-medium leading-snug whitespace-pre-line">
                  {title}
                </h3>
                <p
                  className={
                    "text-base max-w-xs " +
                    (i ? "text-white/60" : "text-black/70")
                  }
                >
                  {body}
                </p>
              </div>
            ))}
          </div>
        </section>
          <section
            id="ecosystem"
            className="px-6 max-w-[88rem] mx-auto grid grid-cols-1 md:grid-cols-4 gap-8 items-center"
          >
            <p className="text-black/70 leading-relaxed">
              Funded by premier partners
              <br />
              and forward-thinking leaders.
            </p>
            <Ticker wide />
          </section>
        <section
          id="practice"
          className="px-6 py-24 max-w-[88rem] mx-auto grid grid-cols-1 md:grid-cols-2 gap-8 items-start"
        >
          <div className="md:pr-12 md:pt-2">
            <p className="text-black/60 text-sm mb-2">
              USD Halo in Practice
            </p>
            <h2 className="text-5xl md:text-6xl leading-none mb-6 tracking-[-0.04em]">
              Use modes
            </h2>
            <p className="text-black/70 leading-relaxed max-w-sm">
              USD Halo powers a wide range of modes for builders, companies and treasuries wanting safe and rewarding stablecoin integrations plus more
            </p>
          </div>
          <div className="relative rounded-3xl overflow-hidden min-h-[720px] use-film">
            <Film name="case" paused={paused} />
            <div className="relative z-10 p-10 md:p-12">
              <h3 className="text-4xl md:text-5xl leading-tight mb-5">
                Commerce
              </h3>
              <p className="text-black/70 max-w-md mb-8">
                Lift customer retention by offering USD Halo, a trusted dollar-backed stablecoin with strong yields, letting your patrons earn with zero effort on your platform.
              </p>
              <a
                className="inline-flex items-center gap-3 group font-medium"
                href="#rewards"
              >
                <span className="w-9 h-9 rounded-full bg-white/80 backdrop-blur flex items-center justify-center group-hover:bg-white transition-colors duration-200">
                  <ArrowRight size={16} />
                </span>
                Know more
              </a>
            </div>
          </div>
        </section>
      </main>
      <footer className="max-w-[88rem] mx-auto w-full px-6 py-8 border-t border-zinc-300 flex flex-wrap justify-between items-center gap-6">
        <Brand halo />
          <small>
            Design preview · Illustrative claims and brands · No financial
            services
          </small>
        <a href="#top" className="flex items-center gap-2">
          Back to top <ArrowUp size={17} />
        </a>
      </footer>
      <dialog
        ref={dialog}
        aria-labelledby="preview-title"
        className="p-8 rounded-2xl m-auto w-[92vw] max-w-sm"
      >
        <button
          aria-label="Close"
          className="float-right p-2 hover:bg-zinc-100 rounded-full"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <h2 id="preview-title" className="text-2xl mb-3">
          {topic}
        </h2>
        <p>
          Design preview.{" "}
          {topic === "News"
            ? "There are no announcements yet."
            : topic === "Help"
              ? "Explore the rewards and commerce examples on this page."
              : "Wallet access and enrollment are unavailable. No funds or personal details are collected."}
        </p>
      </dialog>
    </div>
  );
}
