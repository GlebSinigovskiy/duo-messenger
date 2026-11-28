import { readableOn } from '../lib/color';

type P = { id?: string; display_name?: string } | null;

const TINTS = ['#FF2998', '#397BEA', '#A84DFF', '#FFD32A'];

function hash(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

export default function Avatar({ profile, size = 44, online }: { profile: P; size?: number; online?: boolean }) {
  const name = profile?.display_name?.trim() || '?';
  const bg = TINTS[hash(profile?.id || name) % TINTS.length];
  const initial = (Array.from(name)[0] ?? '?').toUpperCase();
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, background: bg, color: readableOn(bg), fontSize: Math.round(size * 0.42) }}
    >
      {initial}
      {online !== undefined && <i className={online ? 'avatar__dot on' : 'avatar__dot'} />}
    </span>
  );
}
