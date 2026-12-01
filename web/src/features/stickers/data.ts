import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { processSticker, removeFiles, uploadBlob } from '../../lib/media';

export type StickerPack = { id: string; owner_id: string; title: string; created_at: string };
export type Sticker = { id: string; pack_id: string; storage_path: string; emoji: string | null; is_animated: boolean; sort_order: number };

const byId = new Map<string, Promise<Sticker | null>>();

// Данные одного стикера по id (с кешем): нужны, чтобы показать стикер в переписке
export function getSticker(id: string): Promise<Sticker | null> {
  let p = byId.get(id);
  if (!p) {
    p = (async () => {
      const { data } = await supabase.from('stickers').select('*').eq('id', id).maybeSingle();
      return (data as Sticker | null) ?? null;
    })();
    byId.set(id, p);
    void p.then((s) => {
      if (!s) byId.delete(id);
    });
  }
  return p;
}

export async function loadStickers(): Promise<{ packs: StickerPack[]; stickers: Sticker[] }> {
  const [p, s] = await Promise.all([
    supabase.from('sticker_packs').select('*').order('created_at', { ascending: true }),
    supabase.from('stickers').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: true })
  ]);
  return { packs: (p.data ?? []) as StickerPack[], stickers: (s.data ?? []) as Sticker[] };
}

export async function createPack(me: string, title: string): Promise<StickerPack | null> {
  const { data, error } = await supabase
    .from('sticker_packs')
    .insert({ owner_id: me, title: title.trim().slice(0, 60) })
    .select('*')
    .single();
  return error ? null : (data as StickerPack);
}

export async function addStickers(me: string, packId: string, files: File[]): Promise<number> {
  const last = await supabase.from('stickers').select('sort_order').eq('pack_id', packId).order('sort_order', { ascending: false }).limit(1);
  let order = ((last.data?.[0] as { sort_order?: number } | undefined)?.sort_order ?? -1) + 1;
  let ok = 0;
  for (const f of files.slice(0, 30)) {
    try {
      const { blob, ext } = await processSticker(f);
      const id = crypto.randomUUID();
      const path = me + '/' + packId + '/' + id + '.' + ext;
      await uploadBlob('stickers', path, blob);
      const { error } = await supabase.from('stickers').insert({ id, pack_id: packId, storage_path: path, sort_order: order++ });
      if (error) {
        removeFiles('stickers', [path]);
        continue;
      }
      ok++;
    } catch {
      /* пропускаем файл, который не удалось обработать */
    }
  }
  return ok;
}

type TelegramSticker = { id: string; emoji: string | null; ext: 'webp' | 'webm' | 'tgs' };
type TelegramPack = { title: string; stickers: TelegramSticker[] };
const stickerMime = { webp: 'image/webp', webm: 'video/webm', tgs: 'application/gzip' };

async function telegramRequest<T>(body: { name: string; fileId?: string }): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>('import-telegram-stickers', { body });
  if (error instanceof FunctionsHttpError) {
    const detail = await error.context.json().catch(() => null);
    if (error.context.status === 404 && detail?.code === 'NOT_FOUND') {
      throw new Error('Импорт Telegram ещё не развёрнут в Supabase');
    }
    throw new Error(typeof detail?.message === 'string' ? detail.message : 'Не удалось загрузить набор Telegram');
  }
  if (error || !data) throw new Error('Не удалось связаться с сервером импорта');
  return data;
}

export async function importTelegramPack(me: string, link: string, progress: (done: number, total: number) => void) {
  const name = /^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/addstickers\/([a-z][a-z0-9_]{0,63})\/?(?:[?#].*)?$/i.exec(link.trim())?.[1];
  if (!name) throw new Error('Вставьте ссылку вида t.me/addstickers/НазваниеНабора');

  const pack = await telegramRequest<TelegramPack>({ name });
  const packId = crypto.randomUUID();
  const rows = pack.stickers.map((sticker, index) => {
    const id = crypto.randomUUID();
    return {
      id,
      pack_id: packId,
      storage_path: me + '/' + packId + '/' + id + '.' + sticker.ext,
      emoji: sticker.emoji,
      is_animated: sticker.ext !== 'webp',
      sort_order: index,
    };
  });
  if (!rows.length) throw new Error('В наборе Telegram нет стикеров');

  let done = 0;
  let savingPack = false;
  const uploaded: string[] = [];
  progress(done, rows.length);
  try {
    for (let start = 0; start < rows.length; start += 4) {
      const batch = rows.slice(start, start + 4);
      const results = await Promise.allSettled(batch.map(async (row) => {
        const sticker = pack.stickers[row.sort_order];
        const file = await telegramRequest<Blob>({ name, fileId: sticker.id });
        if (!(file instanceof Blob) || !file.size) throw new Error('Сервер не вернул файл стикера');
        await uploadBlob('stickers', row.storage_path, file.slice(0, file.size, stickerMime[sticker.ext]));
        uploaded.push(row.storage_path);
        progress(++done, rows.length);
      }));
      const failure = results.find((result) => result.status === 'rejected');
      if (failure) throw failure.reason;
    }
    savingPack = true;
    const { error: packError } = await supabase.from('sticker_packs').insert({
      id: packId, owner_id: me, title: pack.title.trim().slice(0, 60) || name,
    });
    if (packError) throw new Error('Не удалось сохранить набор');
    const { error } = await supabase.from('stickers').insert(rows);
    if (error) throw new Error('Не удалось сохранить стикеры');
    return { id: packId, count: rows.length };
  } catch (error) {
    if (savingPack) await supabase.from('sticker_packs').delete().eq('id', packId);
    if (uploaded.length) await supabase.storage.from('stickers').remove(uploaded);
    throw error;
  }
}

export async function deleteSticker(st: Sticker): Promise<boolean> {
  const { error } = await supabase.from('stickers').delete().eq('id', st.id);
  if (error) return false;
  removeFiles('stickers', [st.storage_path]);
  byId.delete(st.id);
  return true;
}

export async function deletePack(pack: StickerPack, stickers: Sticker[]): Promise<boolean> {
  const { error } = await supabase.from('sticker_packs').delete().eq('id', pack.id);
  if (error) return false;
  removeFiles('stickers', stickers.filter((s) => s.pack_id === pack.id).map((s) => s.storage_path));
  return true;
}
