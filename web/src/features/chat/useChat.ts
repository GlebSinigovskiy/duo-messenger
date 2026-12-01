import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import type { MediaJobInput, MediaKind, Msg, Profile, Reaction } from './types';
import { baseMime, extFor, removeFiles, uploadBlob } from '../../lib/media';
import { sfx } from '../../lib/sfx';

const PAGE = 50;
const SELECT = '*, message_reactions(user_id, emoji)';
const CACHE_KEY = 'duo:cache:v1';
const OUTBOX_KEY = 'duo:outbox:v1';

type Row = Omit<Msg, 'reactions' | 'status'> & { message_reactions?: Reaction[] };
type OutItem = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  reply_to: string | null;
  created_at: string;
  effect?: string | null;
};

const ts = (m: { created_at: string }) => new Date(m.created_at).getTime();

function fromRow(r: Row): Msg {
  const { message_reactions, ...rest } = r;
  return { ...rest, reactions: message_reactions ?? [] };
}

function sortMsgs(list: Msg[]): Msg[] {
  return list.sort((a, b) => ts(a) - ts(b) || (a.id < b.id ? -1 : 1));
}

function mergeMsgs(prev: Msg[], incoming: Msg[]): Msg[] {
  const map = new Map(prev.map((m) => [m.id, m]));
  for (const m of incoming) map.set(m.id, m);
  return sortMsgs([...map.values()]);
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* память переполнена: кеш не критичен */
  }
}

function outToMsg(o: OutItem): Msg {
  return {
    id: o.id,
    conversation_id: o.conversation_id,
    sender_id: o.sender_id,
    client_id: o.id,
    type: 'text',
    body: o.body,
    media_path: null,
    media_meta: {},
    sticker_id: null,
    reply_to: o.reply_to,
    created_at: o.created_at,
    edited_at: null,
    deleted_at: null,
    effect: o.effect ?? null,
    reactions: [],
    status: 'sending'
  };
}

// Ошибка связи (а не отказ базы): сообщение остаётся в очереди и уйдёт позже
function isNetworkError(e: { code?: string; message?: string }): boolean {
  return !e.code || /fetch|network|timeout|load failed/i.test(e.message ?? '');
}

export function useChat(session: Session) {
  const me = session.user.id;

  const [convId, setConvId] = useState<string | null>(null);
  const [mine, setMine] = useState<Profile | null>(null);
  const [partner, setPartner] = useState<Profile | null>(null);
  const [messages, setMessages] = useState<Msg[]>(() =>
    mergeMsgs(readJson<Msg[]>(CACHE_KEY, []), readJson<OutItem[]>(OUTBOX_KEY, []).map(outToMsg))
  );
  const [partnerReadAt, setPartnerReadAt] = useState<string | null>(null);
  const [partnerOnline, setPartnerOnline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [toast, setToast] = useState('');
  const [visibleTick, setVisibleTick] = useState(0);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const typingTimer = useRef(0);
  const lastTyping = useRef(0);

  const outbox = useRef<OutItem[]>(readJson<OutItem[]>(OUTBOX_KEY, []));
  const jobs = useRef(new Map<string, MediaJobInput & { replyTo: string | null }>());
  const flushing = useRef(false);
  const firstSync = useRef(true);
  const partnerId = useRef<string | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const messagesRef = useRef<Msg[]>(messages);
  messagesRef.current = messages;
  const convIdRef = useRef<string | null>(null);
  convIdRef.current = convId;

  const notify = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast((t) => (t === text ? '' : t)), 3200);
  }, []);

  const saveOutbox = () => writeJson(OUTBOX_KEY, outbox.current);

  // ---------- Загрузка ----------
  const sync = useCallback(async () => {
    try {
      const c = await supabase.from('conversation_members').select('conversation_id').limit(1).maybeSingle();
      if (c.error) throw c.error;
      if (!c.data) {
        setConvId(null);
        setLoadError('Диалог не найден. Проверьте, что выполнен файл 004 в Supabase.');
        return;
      }
      const cid = c.data.conversation_id as string;
      setConvId(cid);

      const [ps, mem, ms] = await Promise.all([
        supabase.from('profiles').select('id, display_name, status, avatar_path'),
        supabase.from('conversation_members').select('user_id, last_read_at').eq('conversation_id', cid),
        supabase
          .from('messages')
          .select(SELECT)
          .eq('conversation_id', cid)
          .order('created_at', { ascending: false })
          .limit(PAGE)
      ]);
      if (ps.error) throw ps.error;
      if (mem.error) throw mem.error;
      if (ms.error) throw ms.error;

      const profiles = ps.data as Profile[];
      setMine(profiles.find((p) => p.id === me) ?? null);
      const other = profiles.find((p) => p.id !== me) ?? null;
      setPartner(other);
      partnerId.current = other?.id ?? null;

      const pm = (mem.data as { user_id: string; last_read_at: string }[]).find((x) => x.user_id !== me);
      setPartnerReadAt(pm?.last_read_at ?? null);

      const rows = (ms.data as Row[]).map(fromRow);
      setMessages((prev) => mergeMsgs(prev, rows));
      if (firstSync.current) {
        setHasMore(rows.length === PAGE);
        firstSync.current = false;
      }
      setLoadError('');
    } catch (e) {
      const msg = e instanceof Error ? e.message : (e as { message?: string }).message ?? String(e);
      setLoadError(navigator.onLine ? msg : 'Нет интернета: показана сохранённая переписка');
    } finally {
      setLoading(false);
    }
  }, [me]);

  const loadMore = useCallback(async () => {
    if (!convId) return;
    const oldest = messagesRef.current.find((m) => !m.status);
    if (!oldest) return;
    const { data, error } = await supabase
      .from('messages')
      .select(SELECT)
      .eq('conversation_id', convId)
      .lt('created_at', oldest.created_at)
      .order('created_at', { ascending: false })
      .limit(PAGE);
    if (error) {
      notify('Не удалось загрузить историю');
      return;
    }
    const rows = (data as Row[]).map(fromRow);
    setMessages((prev) => mergeMsgs(prev, rows));
    setHasMore(rows.length === PAGE);
  }, [convId, notify]);

  // ---------- Отправка ----------
  const flush = useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    try {
      while (outbox.current.length > 0) {
        const item = outbox.current[0];
        const res = await supabase
          .from('messages')
          .insert({
            id: item.id,
            client_id: item.id,
            conversation_id: item.conversation_id,
            sender_id: item.sender_id,
            type: 'text',
            body: item.body,
            reply_to: item.reply_to,
            ...(item.effect ? { effect: item.effect } : {})
          })
          .select(SELECT)
          .single();

        if (res.error) {
          if (res.error.code === '23505') {
            // сообщение уже сохранено раньше, просто подтягиваем его
            const got = await supabase.from('messages').select(SELECT).eq('id', item.id).maybeSingle();
            if (got.data) setMessages((prev) => mergeMsgs(prev, [fromRow(got.data as Row)]));
          } else if (isNetworkError(res.error)) {
            break; // нет связи: оставляем в очереди, повторим позже
          } else {
            outbox.current.shift();
            saveOutbox();
            setMessages((prev) => prev.map((m) => (m.id === item.id ? { ...m, status: 'failed' } : m)));
            notify('Сообщение не отправлено');
            continue;
          }
        } else {
          const saved = fromRow(res.data as Row);
          setMessages((prev) => mergeMsgs(prev, [saved]));
        }
        outbox.current.shift();
        saveOutbox();
      }
    } finally {
      flushing.current = false;
    }
  }, [notify]);

  const send = useCallback(
    (text: string, replyTo: string | null, effect: string | null = null) => {
      const body = text.trim();
      if (!body || !convId) return;
      const item: OutItem = {
        id: crypto.randomUUID(),
        conversation_id: convId,
        sender_id: me,
        body,
        reply_to: replyTo,
        created_at: new Date().toISOString(),
        effect
      };
      outbox.current.push(item);
      saveOutbox();
      setMessages((prev) => mergeMsgs(prev, [outToMsg(item)]));
      sfx.send();
      void flush();
    },
    [convId, me, flush]
  );

  const retry = useCallback(
    (id: string) => {
      const m = messagesRef.current.find((x) => x.id === id);
      if (m && jobs.current.has(id)) {
        setMessages((prev) => prev.map((x) => (x.id === id ? { ...x, status: 'sending' } : x)));
        void runJob(id);
        return;
      }
      if (!m || !m.body) return;
      outbox.current.push({
        id: m.id,
        conversation_id: m.conversation_id,
        sender_id: m.sender_id,
        body: m.body,
        reply_to: m.reply_to,
        created_at: m.created_at,
        effect: m.effect
      });
      saveOutbox();
      setMessages((prev) => prev.map((x) => (x.id === id ? { ...x, status: 'sending' } : x)));
      void flush();
    },
    [flush]
  );

  const discard = useCallback((id: string) => {
    jobs.current.delete(id);
    outbox.current = outbox.current.filter((o) => o.id !== id);
    saveOutbox();
    setMessages((prev) => prev.filter((m) => m.id !== id));
  }, []);

  // ---------- Правка, удаление, реакции ----------
  const edit = useCallback(
    async (id: string, body: string) => {
      const text = body.trim();
      if (!text) return;
      const before = messagesRef.current.find((m) => m.id === id);
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, body: text, edited_at: new Date().toISOString() } : m))
      );
      const { error } = await supabase.from('messages').update({ body: text }).eq('id', id);
      if (error) {
        if (before) setMessages((prev) => prev.map((m) => (m.id === id ? before : m)));
        notify('Не удалось изменить сообщение');
      }
    },
    [notify]
  );

  const remove = useCallback(
    async (id: string) => {
      const before = messagesRef.current.find((m) => m.id === id);
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, deleted_at: new Date().toISOString(), body: null } : m))
      );
      const { error } = await supabase.from('messages').update({ deleted_at: new Date().toISOString() }).eq('id', id);
      if (error) {
        if (before) setMessages((prev) => prev.map((m) => (m.id === id ? before : m)));
        notify('Не удалось удалить сообщение');
      }
    },
    [notify]
  );

  const react = useCallback(
    async (id: string, emoji: string) => {
      const msg = messagesRef.current.find((m) => m.id === id);
      if (!msg || msg.status) return;
      const mineNow = msg.reactions.find((r) => r.user_id === me);
      const setReactions = (list: Reaction[]) =>
        setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, reactions: list } : m)));
      const others = msg.reactions.filter((r) => r.user_id !== me);

      let error: { message: string } | null = null;
      if (mineNow && mineNow.emoji === emoji) {
        setReactions(others);
        ({ error } = await supabase.from('message_reactions').delete().eq('message_id', id).eq('user_id', me));
      } else if (mineNow) {
        setReactions([...others, { user_id: me, emoji }]);
        ({ error } = await supabase.from('message_reactions').update({ emoji }).eq('message_id', id).eq('user_id', me));
      } else {
        setReactions([...others, { user_id: me, emoji }]);
        ({ error } = await supabase.from('message_reactions').insert({ message_id: id, user_id: me, emoji }));
      }
      if (error) {
        setReactions(msg.reactions);
        notify('Не удалось поставить реакцию');
      }
    },
    [me, notify]
  );

  // ---------- Фото, видео, голосовые, кружки, файлы ----------
  const runJob = useCallback(
    async (id: string) => {
      const job = jobs.current.get(id);
      const cid = convIdRef.current;
      if (!job || !cid) return;
      try {
        const base = cid + '/' + me + '/' + id;
        const path = base + '.' + extFor(job.blob.type, job.fileName);
        await uploadBlob('chat-media', path, job.blob);
        let thumbPath: string | undefined;
        if (job.thumb) {
          thumbPath = base + '_t.jpg';
          await uploadBlob('chat-media', thumbPath, job.thumb);
        }
        const meta = { ...job.meta, thumb: thumbPath, mime: job.meta.mime ?? baseMime(job.blob.type) };
        const res = await supabase
          .from('messages')
          .insert({
            id,
            client_id: id,
            conversation_id: cid,
            sender_id: me,
            type: job.kind,
            media_path: path,
            media_meta: meta,
            reply_to: job.replyTo
          })
          .select(SELECT)
          .single();
        if (res.error && res.error.code !== '23505') throw res.error;
        if (res.data) {
          const saved = fromRow(res.data as Row);
          setMessages((prev) => {
            const old = prev.find((m) => m.id === id);
            return mergeMsgs(prev, [{ ...saved, local: old?.local }]);
          });
        } else {
          setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, status: undefined } : m)));
        }
        jobs.current.delete(id);
      } catch {
        setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, status: 'failed' } : m)));
        notify(navigator.onLine ? 'Не удалось отправить файл' : 'Нет интернета: нажмите «Повторить», когда появится связь');
      }
    },
    [me, notify]
  );

  const sendMedia = useCallback(
    (input: MediaJobInput & { replyTo: string | null }) => {
      const cid = convIdRef.current;
      if (!cid) return;
      const id = crypto.randomUUID();
      jobs.current.set(id, input);
      const kind: MediaKind = input.kind;
      const msg: Msg = {
        id,
        conversation_id: cid,
        sender_id: me,
        client_id: id,
        type: kind,
        body: null,
        media_path: null,
        media_meta: { ...input.meta },
        sticker_id: null,
        reply_to: input.replyTo,
        created_at: new Date().toISOString(),
        edited_at: null,
        deleted_at: null,
        effect: null,
        reactions: [],
        status: 'sending',
        local: {
          url: URL.createObjectURL(input.blob),
          thumb: input.thumb ? URL.createObjectURL(input.thumb) : undefined
        }
      };
      setMessages((prev) => mergeMsgs(prev, [msg]));
      sfx.send();
      void runJob(id);
    },
    [me, runJob]
  );

  const sendSticker = useCallback(
    async (stickerId: string, replyTo: string | null, localUrl?: string | null) => {
      const cid = convIdRef.current;
      if (!cid) return;
      const id = crypto.randomUUID();
      const msg: Msg = {
        id,
        conversation_id: cid,
        sender_id: me,
        client_id: id,
        type: 'sticker',
        body: null,
        media_path: null,
        media_meta: {},
        sticker_id: stickerId,
        reply_to: replyTo,
        created_at: new Date().toISOString(),
        edited_at: null,
        deleted_at: null,
        effect: null,
        reactions: [],
        status: 'sending',
        local: localUrl ? { url: localUrl } : undefined
      };
      setMessages((prev) => mergeMsgs(prev, [msg]));
      sfx.send();
      const res = await supabase
        .from('messages')
        .insert({ id, client_id: id, conversation_id: cid, sender_id: me, type: 'sticker', sticker_id: stickerId, reply_to: replyTo })
        .select(SELECT)
        .single();
      if (res.error && res.error.code !== '23505') {
        setMessages((prev) => prev.filter((m) => m.id !== id));
        notify('Не удалось отправить стикер');
        return;
      }
      if (res.data) {
        const saved = fromRow(res.data as Row);
        setMessages((prev) => {
          const old = prev.find((m) => m.id === id);
          return mergeMsgs(prev, [{ ...saved, local: old?.local }]);
        });
      }
    },
    [me, notify]
  );

  // Сообщаем собеседнику «печатает…» (не чаще раза в 2,5 секунды)
  const typing = useCallback(() => {
    const now = Date.now();
    if (now - lastTyping.current < 2500) return;
    lastTyping.current = now;
    void channelRef.current?.send({ type: 'broadcast', event: 'typing', payload: {} });
  }, []);

  const setAvatar = useCallback(
    async (blob: Blob) => {
      try {
        const old = mine?.avatar_path ?? null;
        const path = me + '/' + Date.now() + '.jpg';
        await uploadBlob('avatars', path, blob);
        const { error } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', me);
        if (error) throw error;
        setMine((p) => (p ? { ...p, avatar_path: path } : p));
        if (old) removeFiles('avatars', [old]);
        return true;
      } catch {
        notify('Не удалось сменить аватар');
        return false;
      }
    },
    [me, mine, notify]
  );

  const updateMyProfile = useCallback(
    async (patch: { display_name?: string; status?: string }) => {
      const { error } = await supabase.from('profiles').update(patch).eq('id', me);
      if (error) {
        notify('Не удалось сохранить профиль');
        return false;
      }
      setMine((p) => (p ? { ...p, ...patch } : p));
      return true;
    },
    [me, notify]
  );

  // ---------- Первая загрузка ----------
  useEffect(() => {
    void sync().then(() => flush());
  }, [sync, flush]);

  // ---------- Realtime ----------
  useEffect(() => {
    if (!convId) return;

    const patchReactions = (messageId: string, userId: string, emoji: string | null) =>
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          const rest = m.reactions.filter((r) => r.user_id !== userId);
          return { ...m, reactions: emoji ? [...rest, { user_id: userId, emoji }] : rest };
        })
      );

    const channel = supabase
      .channel('chat:' + convId, { config: { presence: { key: me } } })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages', filter: 'conversation_id=eq.' + convId },
        (payload) => {
          if (payload.eventType === 'DELETE') return;
          const row = payload.new as Omit<Msg, 'reactions' | 'status'>;
          if (payload.eventType === 'INSERT' && row.sender_id !== me) {
            setPartnerTyping(false);
            if (document.visibilityState === 'visible') sfx.receive();
          }
          setMessages((prev) => {
            const existing = prev.find((m) => m.id === row.id);
            return mergeMsgs(prev, [{ ...row, reactions: existing?.reactions ?? [], local: existing?.local }]);
          });
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const old = payload.old as { message_id?: string; user_id?: string };
          if (old.message_id && old.user_id) patchReactions(old.message_id, old.user_id, null);
        } else {
          const r = payload.new as { message_id: string; user_id: string; emoji: string };
          patchReactions(r.message_id, r.user_id, r.emoji);
        }
      })
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'conversation_members', filter: 'conversation_id=eq.' + convId },
        (payload) => {
          const r = payload.new as { user_id: string; last_read_at: string };
          if (r.user_id !== me) setPartnerReadAt(r.last_read_at);
        }
      )
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, (payload) => {
        const row = payload.new as Profile;
        if (row.id === me) setMine((p) => (p ? { ...p, ...row } : p));
        else setPartner((p) => (p ? { ...p, ...row } : p));
      })
      .on('broadcast', { event: 'typing' }, () => {
        setPartnerTyping(true);
        window.clearTimeout(typingTimer.current);
        typingTimer.current = window.setTimeout(() => setPartnerTyping(false), 3200);
      })
      .on('presence', { event: 'sync' }, () => {
        const pid = partnerId.current;
        setPartnerOnline(!!pid && pid in channel.presenceState());
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void channel.track({ at: Date.now() });
          void sync().then(() => flush()); // догоняем всё, что пропустили без связи
        }
      });

    channelRef.current = channel;

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void channel.track({ at: Date.now() });
        void sync().then(() => flush());
        setVisibleTick((t) => t + 1);
      } else {
        void channel.untrack();
      }
    };
    const onOnline = () => {
      void sync().then(() => flush());
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [convId, me, sync, flush]);

  // Когда загрузился профиль собеседника, пересчитываем «в сети»
  useEffect(() => {
    const ch = channelRef.current;
    if (ch && partner) setPartnerOnline(partner.id in ch.presenceState());
  }, [partner]);

  // ---------- Статус «прочитано» ----------
  const newestFromPartner = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].sender_id !== me && !messages[i].status) return messages[i].created_at;
    }
    return null;
  }, [messages, me]);

  const newestOverall = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) if (!messages[i].status) return messages[i].created_at;
    return null;
  }, [messages]);

  const markedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!convId || !newestFromPartner || !newestOverall) return;
    if (document.visibilityState !== 'visible') return;
    if (markedRef.current === newestFromPartner) return;
    markedRef.current = newestFromPartner;
    void supabase
      .from('conversation_members')
      .update({ last_read_at: newestOverall })
      .eq('conversation_id', convId)
      .eq('user_id', me)
      .then(({ error }) => {
        if (error) markedRef.current = null;
      });
  }, [convId, me, newestFromPartner, newestOverall, visibleTick]);

  // ---------- Кеш на устройстве ----------
  useEffect(() => {
    const t = window.setTimeout(() => {
      writeJson(
        CACHE_KEY,
        messages.filter((m) => !m.status).slice(-100).map(({ local: _local, ...m }) => m)
      );
    }, 600);
    return () => window.clearTimeout(t);
  }, [messages]);

  return {
    me,
    convId,
    mine,
    partner,
    messages,
    partnerReadAt,
    partnerOnline,
    loading,
    hasMore,
    loadError,
    toast,
    send,
    sendMedia,
    sendSticker,
    typing,
    partnerTyping,
    setAvatar,
    retry,
    discard,
    edit,
    remove,
    react,
    loadMore,
    updateMyProfile,
    notify
  };
}
