// Edge Function «send-push»: отправляет push-уведомление собеседнику о новом сообщении
// или о «любви». Её вызывает база данных (триггер из 007_push_triggers.sql).
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

// Ключ доступа к базе: если в Secrets есть SB_SECRET_KEY, берём его, иначе стандартный
const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SB_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
);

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

// Ответ с понятной причиной: его текст виден в таблице net._http_response
const fail = (step: string, message: string) => new Response(`ERROR ${step}: ${message}`, { status: 500 });

Deno.serve(async (req) => {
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
  if (!rec || !rec.conversation_id || !rec.sender_id) return new Response('skip: no record');

  const senderRes = await supabase.from('profiles').select('display_name').eq('id', rec.sender_id as string).maybeSingle();
  if (senderRes.error) return fail('profile', senderRes.error.message);
  const name = senderRes.data?.display_name || 'Two';

  let body = '';
  let tag = '';
  if (payload.table === 'messages') {
    if (rec.deleted_at) return new Response('skip: deleted');
    body = rec.type === 'text' ? String(rec.body ?? '').slice(0, 160) : LABELS[String(rec.type)] ?? 'Сообщение';
  } else if (payload.table === 'love_events') {
    body = 'Любовь ×' + String(rec.count ?? '');
    tag = 'love';
  } else {
    return new Response('skip: table');
  }

  const membersRes = await supabase
    .from('conversation_members')
    .select('user_id, muted')
    .eq('conversation_id', rec.conversation_id as string)
    .neq('user_id', rec.sender_id as string);
  if (membersRes.error) return fail('members', membersRes.error.message);

  const ids = (membersRes.data ?? []).filter((m) => !m.muted).map((m) => m.user_id);
  if (ids.length === 0) return new Response(`no recipients (found ${membersRes.data?.length ?? 0} members)`);

  const subsRes = await supabase.from('push_subscriptions').select('id, endpoint, p256dh, auth').in('user_id', ids);
  if (subsRes.error) return fail('subscriptions', subsRes.error.message);
  const subs = subsRes.data ?? [];
  if (subs.length === 0) return new Response('no subscriptions: recipient has not enabled notifications');

  const message = JSON.stringify({ title: name, body, url: './', tag });
  let sent = 0;
  const errors: string[] = [];

  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, message, {
          TTL: 3600,
          urgency: 'high'
        });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) {
          await supabase.from('push_subscriptions').delete().eq('id', s.id); // подписка устарела
          errors.push('expired subscription removed');
        } else {
          errors.push(`${code ?? '?'}: ${(e as Error).message}`);
        }
      }
    })
  );

  return new Response(`sent ${sent}/${subs.length}` + (errors.length ? ' | ' + errors.join(' | ') : ''));
});
