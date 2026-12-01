import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const maxStickerSize = 2 * 1024 * 1024;

type TelegramSticker = { file_id: string; emoji?: string; is_animated: boolean; is_video: boolean };
type StickerSet = { title: string; sticker_type: string; stickers: TelegramSticker[] };

function errorResponse(status: number, message: string) {
  return Response.json({ message }, { status, headers: cors });
}

async function telegram<T>(token: string, method: string, parameters: Record<string, string>): Promise<T | null> {
  const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(parameters),
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  });
  const data = await response.json() as { ok: boolean; result?: T };
  if (response.status === 400) return null;
  if (!response.ok || !data.ok || !data.result) throw new Error('Telegram request failed');
  return data.result;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (request.method !== 'POST') return errorResponse(405, 'Нужен POST-запрос');

  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return errorResponse(401, 'Войдите в Two');

  try {
    const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user } } = await client.auth.getUser(authorization.slice(7));
    if (!user) return errorResponse(401, 'Войдите в Two');
    const member = await client.from('conversation_members')
      .select('conversation_id').eq('user_id', user.id).limit(1).maybeSingle();
    if (member.error) return errorResponse(503, 'Не удалось проверить доступ к чату');
    if (!member.data) return errorResponse(403, 'Импорт доступен участникам чата');

    const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
    if (!token) return errorResponse(503, 'Импорт Telegram ещё не настроен в Supabase');

    const body = await request.json().catch(() => null);
    const name = body?.name;
    const fileId = body?.fileId;
    if (typeof name !== 'string' || !/^[a-z][a-z0-9_]{0,63}$/i.test(name) ||
      (fileId !== undefined && (typeof fileId !== 'string' || fileId.length > 256))) {
      return errorResponse(400, 'Неверная ссылка на набор Telegram');
    }

    const pack = await telegram<StickerSet>(token, 'getStickerSet', { name });
    if (!pack || !pack.stickers.length) return errorResponse(404, 'Набор Telegram не найден');
    if (pack.sticker_type !== 'regular') return errorResponse(400, 'Нужна ссылка на набор обычных стикеров');

    if (fileId === undefined) return Response.json({
      title: pack.title,
      stickers: pack.stickers.map((sticker) => ({
        id: sticker.file_id,
        emoji: sticker.emoji ?? null,
        ext: sticker.is_animated ? 'tgs' : sticker.is_video ? 'webm' : 'webp',
      })),
    }, { headers: cors });

    const sticker = pack.stickers.find((item) => item.file_id === fileId);
    if (!sticker) return errorResponse(404, 'Набор изменился. Откройте ссылку снова');
    const ext = sticker.is_animated ? 'tgs' : sticker.is_video ? 'webm' : 'webp';
    const file = await telegram<{ file_path?: string; file_size?: number }>(token, 'getFile', { file_id: sticker.file_id });
    const path = file?.file_path;
    if (!path || !/^[\w/-]+\.(webp|tgs|webm)$/.test(path) || !path.endsWith('.' + ext)) {
      return errorResponse(502, 'Telegram не вернул файл стикера');
    }
    if ((file?.file_size ?? 0) > maxStickerSize) return errorResponse(413, 'Стикер превышает 2 МБ');
    const asset = await fetch('https://api.telegram.org/file/bot' + token + '/' + path, {
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    });
    if (!asset.ok) return errorResponse(502, 'Telegram не отдал файл стикера');
    const bytes = await asset.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > maxStickerSize) return errorResponse(413, 'Неверный размер файла стикера');
    return new Response(bytes, { headers: { ...cors, 'Content-Type': 'application/octet-stream' } });
  } catch {
    return errorResponse(502, 'Не удалось загрузить стикеры из Telegram. Попробуйте позже');
  }
});
