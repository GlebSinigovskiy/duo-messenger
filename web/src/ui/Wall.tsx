import { useEffect, useState } from 'react';
import type { Wall as WallPrefs } from '../lib/prefs';
import { idbGet } from '../lib/idb';
import { DEFAULT_WALL, wallCss } from '../lib/wallpapers';

function useWallpaperUrl(kind: WallPrefs['kind'], ver: number): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (kind !== 'custom') {
      setUrl(null);
      return;
    }
    let alive = true;
    let made: string | null = null;
    idbGet<Blob>('wallpaper')
      .then((b) => {
        if (!alive || !b) return;
        made = URL.createObjectURL(b);
        setUrl(made);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [kind, ver]);
  return url;
}

// Фон переписки: встроенный градиент или своё фото, с размытием и затемнением
export default function Wall({ wall }: { wall: WallPrefs }) {
  const url = useWallpaperUrl(wall.kind, wall.ver);
  let bg = DEFAULT_WALL;
  if (wall.kind === 'preset') bg = wallCss(wall.preset);
  if (wall.kind === 'custom' && url) bg = `url(${url}) center / cover no-repeat`;
  return (
    <div className="wall" aria-hidden="true">
      <div className="wall__img" style={{ background: bg, filter: wall.blur ? `blur(${wall.blur}px)` : undefined }} />
      <div className="wall__dim" style={{ opacity: wall.dim / 100 }} />
    </div>
  );
}
