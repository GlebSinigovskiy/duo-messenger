import { readableOn } from '../lib/color';
import { useSignedUrl } from '../lib/media';

type P = { id?: string; display_name?: string; avatar_path?: string | null } | null;

const TINTS: [string, string][] = [
  ['#FF2998', '#FF6A5C'],
  ['#397BEA', '#28C3F0'],
  ['#A84DFF', '#5B6CFF'],
  ['#FFD32A', '#FF9F1C']
];

function hash(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

export default function Avatar({
  profile,
  size = 44,
  online,
  localUrl
}: {
  profile: P;
  size?: number;
  online?: boolean;
  localUrl?: string | null;
}) {
  const name = profile?.display_name?.trim() || '?';
  const [a, b] = TINTS[hash(profile?.id || name) % TINTS.length];
  const initial = (Array.from(name)[0] ?? '?').toUpperCase();
  const remote = useSignedUrl('avatars', localUrl ? null : profile?.avatar_path);
  const img = localUrl ?? remote;
  return (
    <span
      className="avatar"
      style={{
        width: size,
        height: size,
        background: `linear-gradient(135deg, ${a}, ${b})`,
        color: readableOn(a),
        fontSize: Math.round(size * 0.42)
      }}
    >
      {initial}
      {img && <img className="avatar__img" src={img} alt="" draggable={false} />}
      {online !== undefined && <i className={online ? 'avatar__dot on' : 'avatar__dot'} />}
    </span>
  );
}
