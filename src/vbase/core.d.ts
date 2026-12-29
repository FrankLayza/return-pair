export interface LivingPage {
  add(part: { name: string; step(time: number, dt: number): void }): void;
  progress(el: HTMLElement): number;
  start(): void;
  pause(): void;
  destroy(): void;
}
export function createPage(
  root: HTMLElement,
  options?: { fps?: number },
): LivingPage;

interface Spring {
  x: number;
  v: number;
}
export function spring(x?: number): Spring;
export function pull(
  s: Spring,
  to: number,
  stiffness: number,
  damping: number,
  dt: number,
): number;
