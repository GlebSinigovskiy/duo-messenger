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
