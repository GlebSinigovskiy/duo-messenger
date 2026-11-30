// Edge Function «send-push»: отправляет push-уведомление собеседнику о новом сообщении
// или о «любви». Её вызывает база данных (триггер из 007_push_triggers.sql).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'https://glebsinigovskiy.github.io/duo-messenger/',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!
);

const LABELS: Record<string, string> = {
  image: 'Фото',
  video: 'Видео',
  voice: 'Голосовое сообщение',
  circle: 'Видеосообщение',
  file: 'Файл',
  sticker: 'Стикер'
};

Deno.serve(async (req) => {
  // Защита: принимаем только запросы с общим секретом, который знает база
  if (req.headers.get('x-webhook-secret') !== Deno.env.get('WEBHOOK_SECRET')) {
    return new Response('forbidden', { status: 403 });
  }

  let payload: { table?: string; record?: Record<string, unknown> };
  try {
    payload = await req.json();
  } catch {
    return new Response('bad request', { status: 400 });
  }

  const rec = payload.record;
  if (!rec || !rec.conversation_id || !rec.sender_id) return new Response('skip');

  const { data: sender } = await supabase.from('profiles').select('display_name').eq('id', rec.sender_id as string).maybeSingle();
  const name = sender?.display_name || 'Two';

  let body = '';
  let tag = '';
  if (payload.table === 'messages') {
    if (rec.deleted_at) return new Response('skip');
    body = rec.type === 'text' ? String(rec.body ?? '').slice(0, 160) : LABELS[String(rec.type)] ?? 'Сообщение';
  } else if (payload.table === 'love_events') {
    body = 'Любовь ×' + String(rec.count ?? '');
    tag = 'love';
  } else {
    return new Response('skip');
  }

  const { data: members } = await supabase
    .from('conversation_members')
    .select('user_id, muted')
    .eq('conversation_id', rec.conversation_id as string)
    .neq('user_id', rec.sender_id as string);
  const ids = (members ?? []).filter((m) => !m.muted).map((m) => m.user_id);
  if (ids.length === 0) return new Response('no recipients');

  const { data: subs } = await supabase.from('push_subscriptions').select('id, endpoint, p256dh, auth').in('user_id', ids);
  const message = JSON.stringify({ title: name, body, url: './', tag });

  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, message, {
          TTL: 3600,
          urgency: 'high'
        });
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) {
          await supabase.from('push_subscriptions').delete().eq('id', s.id); // подписка устарела
        } else {
          console.error('push failed', code, (e as Error).message);
        }
      }
    })
  );

  return new Response('ok');
});
