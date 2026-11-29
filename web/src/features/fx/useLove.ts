import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { supabase } from '../../lib/supabase';
import type { FxHandle, FxKind } from './FxLayer';
import type { LoveKind } from '../../lib/prefs';

type LoveRow = { id: string; sender_id: string; kind: LoveKind; count: number };

// Отправка и приём «любви». События получателя хранятся в базе, поэтому
// если приложение было закрыто, анимация сыграет при следующем открытии, по очереди.
export function useLove(opts: {
  convId: string | null;
  me: string;
  partnerName: string;
  fx: RefObject<FxHandle | null>;
  notify: (t: string) => void;
}) {
  const { convId, me, partnerName, fx, notify } = opts;
  const queue = useRef<LoveRow[]>([]);
  const busy = useRef(false);
  const nameRef = useRef(partnerName);
  nameRef.current = partnerName;

  const drain = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      while (queue.current.length > 0) {
        if (document.visibilityState !== 'visible') break;
        const ev = queue.current.shift()!;
        notify((nameRef.current || 'Собеседник') + ': любовь ×' + ev.count);
        await fx.current?.stream(ev.kind as FxKind, ev.count);
        await supabase.from('love_events').update({ seen_at: new Date().toISOString() }).eq('id', ev.id);
        await new Promise((r) => window.setTimeout(r, 450));
      }
    } finally {
      busy.current = false;
    }
  }, [fx, notify]);

  const enqueue = useCallback(
    (row: LoveRow) => {
      if (queue.current.some((q) => q.id === row.id)) return;
      queue.current.push(row);
      void drain();
    },
    [drain]
  );

  useEffect(() => {
    if (!convId) return;
    let alive = true;

    const loadUnseen = async () => {
      const { data } = await supabase
        .from('love_events')
        .select('id, sender_id, kind, count')
        .eq('conversation_id', convId)
        .neq('sender_id', me)
        .is('seen_at', null)
        .order('created_at', { ascending: true })
        .limit(20);
      if (alive && data) (data as LoveRow[]).forEach(enqueue);
    };
    void loadUnseen();

    const ch = supabase
      .channel('love:' + convId)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'love_events', filter: 'conversation_id=eq.' + convId },
        (payload) => {
          const row = payload.new as LoveRow;
          if (row.sender_id !== me) enqueue(row);
        }
      )
      .subscribe();

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadUnseen();
        void drain();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
      void supabase.removeChannel(ch);
    };
  }, [convId, me, enqueue, drain]);

  const send = useCallback(
    async (kind: LoveKind, count: number) => {
      if (!convId) return;
      const { error } = await supabase.from('love_events').insert({
        conversation_id: convId,
        sender_id: me,
        kind,
        count: Math.min(200, Math.max(1, count))
      });
      if (error) notify('Не удалось отправить');
      else notify('Любовь отправлена ×' + count);
    },
    [convId, me, notify]
  );

  return { send };
}
