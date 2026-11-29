import { forwardRef, useImperativeHandle, useRef } from 'react';
import './fx.css';

export type FxKind = 'heart' | 'kiss' | 'love' | 'hug' | 'sparkle' | 'confetti';

export type FxHandle = {
  // одна частица из точки экрана (координаты окна)
  particle: (kind: FxKind, x: number, y: number, dir?: 'down' | 'up' | 'burst') => void;
  // фонтан снизу экрана: проигрывается count частиц, ждём окончания
  stream: (kind: FxKind, count: number) => Promise<void>;
  // взрыв вокруг точки
  burstAt: (kind: FxKind, x: number, y: number, n?: number) => void;
};

const COLORS: Record<FxKind, string[]> = {
  heart: ['#FF2998', '#FF5C8A', '#FF2D55', '#FF7AB8'],
  kiss: ['#FF2D55', '#E5195E', '#FF5C8A'],
  love: ['#FF2998', '#FF8FC4', '#A84DFF'],
  hug: ['#A84DFF', '#FF2998', '#FFB020'],
  sparkle: ['#FFD32A', '#FFF1A8', '#FFFFFF', '#FF9F1C'],
  confetti: ['#FF2998', '#FFD32A', '#397BEA', '#A84DFF', '#2BD16B']
};

const HEART = 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z';

export function shapeSvg(kind: FxKind): string {
  switch (kind) {
    case 'heart':
      return `<svg viewBox="0 0 24 24"><path fill="currentColor" d="${HEART}"/><path d="M6.4 6.4c1-.9 2.4-1 3.2-.2" stroke="#fff" stroke-opacity=".6" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>`;
    case 'kiss':
      return `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M2.5 12.2C5 8.2 8.2 6.4 12 8.4c3.8-2 7-.2 9.500 3.800-2.500 4.600-6 6.300-9.500 6.300s-7-1.700-9.500-6.300z"/><path d="M3.200 12.300q8.800 2.600 17.600 0" stroke="#fff" stroke-opacity=".55" stroke-width="1.300" fill="none" stroke-linecap="round"/></svg>`;
    case 'love':
      return `<svg viewBox="0 0 24 24"><path fill="currentColor" d="${HEART}"/><g transform="translate(13.500 -1.500) scale(.42)"><path fill="#FFD1E8" d="${HEART}"/></g><path d="M6.400 6.400c1-.9 2.400-1 3.200-.2" stroke="#fff" stroke-opacity=".6" stroke-width="1.500" fill="none" stroke-linecap="round"/></svg>`;
    case 'hug':
      return `<svg viewBox="0 0 24 24"><path d="${HEART}" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linejoin="round"/><g transform="translate(7.200 6.200) scale(.4)"><path fill="currentColor" d="${HEART}"/></g></svg>`;
    case 'sparkle':
      return `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 1.500l2.600 7.900L22.500 12l-7.900 2.600L12 22.500l-2.600-7.900L1.500 12l7.900-2.600z"/></svg>`;
    default:
      return `<svg viewBox="0 0 10 16"><rect width="10" height="16" rx="2.500" fill="currentColor"/></svg>`;
  }
}

export function FxIcon({ kind, color }: { kind: FxKind; color?: string }) {
  return <span className="fxicon" style={{ color: color ?? COLORS[kind][0] }} dangerouslySetInnerHTML={{ __html: shapeSvg(kind) }} />;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

const FxLayer = forwardRef<FxHandle>(function FxLayer(_p, ref) {
  const el = useRef<HTMLDivElement>(null);

  const spawn = (kind: FxKind, x: number, y: number, dir: 'down' | 'up' | 'burst') => {
    const layer = el.current;
    if (!layer || layer.childElementCount > 140) return;
    const rect = layer.getBoundingClientRect();
    const reduce = document.documentElement.dataset.motion === 'reduced';
    const big = kind !== 'confetti' && Math.random() < 0.12;
    const size = kind === 'confetti' ? rand(7, 12) : big ? rand(54, 72) : rand(20, 42);
    const p = document.createElement('div');
    p.className = 'fx__p';
    p.style.left = x - rect.left + 'px';
    p.style.top = y - rect.top + 'px';
    p.style.width = size + 'px';
    p.style.height = (kind === 'confetti' ? size * 1.6 : size) + 'px';
    p.style.color = pick(COLORS[kind]);
    p.innerHTML = shapeSvg(kind);
    layer.appendChild(p);

    let vx: number, vy: number;
    if (dir === 'down') { vx = rand(-140, 140); vy = rand(180, 520); }
    else if (dir === 'up') { vx = rand(-90, 90); vy = -rand(260, 640); }
    else { const a = rand(0, Math.PI * 2); const s = rand(80, 220); vx = Math.cos(a) * s; vy = Math.sin(a) * s - 40; }
    const rot = rand(-50, 50) * (kind === 'confetti' ? 8 : 1);
    const dur = reduce ? 600 : rand(1400, 2600);
    const sway = rand(-30, 30);
    const at = (t: number, s: number, o: number) => ({
      offset: t,
      opacity: o,
      transform: `translate(calc(-50% + ${vx * t + sway * Math.sin(t * 6)}px), calc(-50% + ${vy * t + (dir === 'burst' ? 90 * t * t : 0)}px)) scale(${s}) rotate(${rot * t}deg)`
    });
    const anim = p.animate([at(0, 0.2, 0), at(0.14, 1.08, 1), at(0.7, 1, 1), at(1, 0.8, 0)], {
      duration: dur,
      easing: 'cubic-bezier(.2,.7,.3,1)',
      fill: 'forwards'
    });
    anim.onfinish = () => p.remove();
  };

  useImperativeHandle(ref, () => ({
    particle: (kind, x, y, dir = 'down') => spawn(kind, x, y, dir),
    burstAt: (kind, x, y, n = 18) => {
      for (let i = 0; i < n; i++) spawn(kind, x, y, 'burst');
    },
    stream: (kind, count) =>
      new Promise<void>((resolve) => {
        const layer = el.current;
        if (!layer) return resolve();
        const total = Math.min(count, 120);
        const dur = Math.min(6000, Math.max(900, total * 60));
        const step = 70;
        const ticks = Math.ceil(dur / step);
        let i = 0;
        let emitted = 0;
        const timer = window.setInterval(() => {
          i++;
          const target = Math.round((total * i) / ticks);
          const r = layer.getBoundingClientRect();
          while (emitted < target) {
            spawn(kind, r.left + r.width * rand(0.08, 0.92), r.bottom - 30, 'up');
            emitted++;
          }
          if (i >= ticks) {
            window.clearInterval(timer);
            window.setTimeout(resolve, 1400);
          }
        }, step);
      })
  }));

  return <div className="fx" ref={el} aria-hidden="true" />;
});

export default FxLayer;
