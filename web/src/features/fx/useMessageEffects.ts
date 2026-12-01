import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { Msg } from '../chat/types';
import type { FxHandle, FxKind } from './FxLayer';
import { haptic } from '../../lib/haptics';
import { sfx } from '../../lib/sfx';

const KEY = 'duo:fxplayed:v1';
const KIND: Record<string, FxKind> = { heart: 'heart', kiss: 'kiss', sparkles: 'sparkle', confetti: 'confetti' };

function loadPlayed(): Set<string> {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(KEY) || '[]'));
  } catch {
    return new Set();
  }
}

// Проигрывает эффекты сообщений (сердечки, поцелуи, блёстки, конфетти) вокруг пузыря.
// Каждый эффект играет один раз; если приложение было закрыто, играют недавние по очереди.
export function useMessageEffects(messages: Msg[], me: string, fx: RefObject<FxHandle | null>) {
  const played = useRef<Set<string>>(loadPlayed());
  const queue = useRef<Msg[]>([]);
  const busy = useRef(false);

  const drain = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      while (queue.current.length > 0) {
        if (document.visibilityState !== 'visible') break;
        const m = queue.current.shift()!;
        await new Promise((r) => window.setTimeout(r, 280)); // даём пузырю появиться на экране
        const el = document.querySelector('[data-mid="' + m.id + '"] .bub');
        const r = el?.getBoundingClientRect();
        let x = window.innerWidth / 2;
        let y = window.innerHeight / 2;
        if (r && r.bottom > 0 && r.top < window.innerHeight) {
          x = r.left + r.width / 2;
          y = r.top + r.height / 2;
        }
        const kind = KIND[m.effect ?? ''] ?? 'heart';
        fx.current?.burstAt(kind, x, y, kind === 'confetti' ? 42 : 24);
        haptic([14, 40, 14]);
        sfx.love();
        await new Promise((r2) => window.setTimeout(r2, 1500));
      }
    } finally {
      busy.current = false;
    }
  };

  useEffect(() => {
    const now = Date.now();
    let changed = false;
    for (const m of messages) {
      if (!m.effect || m.deleted_at || played.current.has(m.id)) continue;
      const age = now - new Date(m.created_at).getTime();
      played.current.add(m.id);
      changed = true;
      const fresh = m.sender_id === me ? age < 20000 : age < 86400000;
      if (fresh) queue.current.push(m);
    }
    if (changed) {
      try {
        localStorage.setItem(KEY, JSON.stringify([...played.current].slice(-300)));
      } catch {
        /* не критично */
      }
    }
    void drain();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void drain();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
