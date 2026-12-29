import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, CalendarDays, Pause, Play, Ticket } from 'lucide-react';
import './pair.css';

export function LogoIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 256 256"
      fill="currentColor"
      className="w-7 h-7"
    >
      <path d="M 128.005 191.173 C 128.448 156.208 156.93 128 192 128 L 192 64 L 128 64 C 128 99.346 99.346 128 64 128 L 64 192 L 128 192 Z M 192 256 L 64 256 C 28.654 256 0 227.346 0 192 L 0 64 L 64 64 L 64 0 L 192 0 C 227.346 0 256 28.654 256 64 L 256 192 L 192 192 Z" />
    </svg>
  );
}
export function Brand({ halo = false }: { halo?: boolean }) {
  const name = halo ? "Halo" : "Return Pair";
  return (
    <a
      aria-label={name + " home"}
      href={halo ? "/halo" : "/"}
      className="wordmark inline-flex items-center gap-2.5 text-2xl font-medium tracking-tight text-black"
    >
      <LogoIcon />
      {name}
    </a>
  );
}
export function useMotion() {
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const m = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPaused(m.matches);
    m.addEventListener('change', update);
    return () => m.removeEventListener('change', update);
  }, []);
  return [paused, setPaused] as const;
}

export function Film({ name, paused }: { name: string; paused: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current!;
    const update = () => {
      if (paused || document.hidden || !visible) video.pause();
      else void video.play().catch(() => {});
    };
    let visible = false;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(video);
    document.addEventListener("visibilitychange", update);
    video.pause();
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      video.pause();
    };
  }, [paused]);
  return (
    <video
      ref={ref}
      className="absolute inset-0 w-full h-full object-cover"
      aria-hidden="true"
      autoPlay={!paused && name === "lead"}
      loop
      muted
      playsInline
      poster={"/" + name + ".webp"}
      preload={!paused && name === "lead" ? "auto" : "none"}
      src={"/" + name + ".mp4"}
    />
  );
}

export function MotionButton({ paused, toggle }: { paused: boolean; toggle: () => void }) {
  return <button className="pair-motion" aria-label={paused ? 'Play motion' : 'Pause motion'} type="button" onClick={toggle}>
    {paused ? <Play size={17} /> : <Pause size={17} />}
  </button>;
}
export function ActionArrow() {
  return <span className="pair-arrow" aria-hidden><ArrowRight size={19} /></span>;
}

export function Pass({ title, studio, date, children, label = 'One seat' }: {
  title: string; studio: string; date?: string; children?: ReactNode; label?: string;
}) {
  return <article className="pair-pass" aria-label="Workshop ticket">
    <div className="pair-band"><Ticket size={19} aria-hidden />{label}<span>BSC Testnet</span></div>
    <div className="pair-print">
      <h2>{title || 'Your workshop'}</h2>
      <p>{studio || 'Organizer name'}</p>
      {date && <p className="pair-date"><CalendarDays size={17} aria-hidden />{date}</p>}
    </div>
    {children || <div className="pair-perf"><span>Seat price</span><strong>0.005 tBNB</strong></div>}
  </article>;
}
