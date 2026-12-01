import { useCallback, useEffect, useRef, useState } from 'react';
import { useSignedUrl } from '../../lib/media';
import { addStickers, createPack, deletePack, deleteSticker, loadStickers } from './data';
import type { Sticker, StickerPack } from './data';
import Icon from '../../ui/Icon';
import './stickers.css';

type Props = {
  me: string;
  onPick: (st: Sticker, url: string | null) => void;
  onClose: () => void;
  notify: (t: string) => void;
};

function StickerItem({ st, edit, onPick, onRemove }: { st: Sticker; edit: boolean; onPick: (url: string | null) => void; onRemove: () => void }) {
  const url = useSignedUrl('stickers', st.storage_path);
  return (
    <button className={edit ? 'stk__item edit' : 'stk__item'} onClick={() => (edit ? onRemove() : onPick(url))} aria-label="Стикер">
      {url && <img src={url} alt="" draggable={false} />}
      {edit && <span className="stk__x"><Icon name="close" size={14} /></span>}
    </button>
  );
}

export default function StickerPanel({ me, onPick, onClose, notify }: Props) {
  const [data, setData] = useState<{ packs: StickerPack[]; stickers: Sticker[] } | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const reload = useCallback(async () => {
    const d = await loadStickers();
    setData(d);
    setActive((a) => (a && d.packs.some((p) => p.id === a) ? a : d.packs[0]?.id ?? null));
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const pack = data?.packs.find((p) => p.id === active) ?? null;
  const items = data?.stickers.filter((s) => s.pack_id === active) ?? [];
  const own = pack?.owner_id === me;

  const create = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    const p = await createPack(me, title);
    setBusy(false);
    if (!p) {
      notify('Не удалось создать набор');
      return;
    }
    setCreating(false);
    setTitle('');
    await reload();
    setActive(p.id);
  };

  const add = async (files: FileList | null) => {
    if (!files || !pack) return;
    setBusy(true);
    const n = await addStickers(me, pack.id, Array.from(files));
    setBusy(false);
    if (file.current) file.current.value = '';
    notify(n ? 'Добавлено стикеров: ' + n : 'Не удалось добавить стикеры');
    await reload();
  };

  const removeSticker = async (st: Sticker) => {
    if (await deleteSticker(st)) await reload();
    else notify('Не удалось удалить стикер');
  };

  const removePack = async () => {
    if (!pack || !data) return;
    if (!confirmDel) {
      setConfirmDel(true);
      return;
    }
    setConfirmDel(false);
    if (await deletePack(pack, data.stickers)) await reload();
    else notify('Не удалось удалить набор');
  };

  return (
    <div className="stk" onPointerDown={onClose}>
      <div className="stk__sheet" onPointerDown={(e) => e.stopPropagation()} role="dialog" aria-label="Стикеры">
        <header className="stk__head">
          <h3>Стикеры</h3>
          {own && items.length > 0 && (
            <button className={edit ? 'stk__edit on' : 'stk__edit'} onClick={() => setEdit((v) => !v)}>
              {edit ? 'Готово' : 'Изменить'}
            </button>
          )}
          <button className="roundbtn small" onClick={onClose} aria-label="Закрыть"><Icon name="close" size={18} /></button>
        </header>

        <div className="stk__tabs">
          {(data?.packs ?? []).map((p) => (
            <button key={p.id} className={p.id === active ? 'on' : ''} onClick={() => { setActive(p.id); setEdit(false); setConfirmDel(false); }}>
              {p.title}
            </button>
          ))}
          <button className="new" onClick={() => setCreating(true)}><Icon name="plus" size={16} />Набор</button>
        </div>

        {creating && (
          <div className="stk__new">
            <input value={title} maxLength={60} placeholder="Название набора" onChange={(e) => setTitle(e.target.value)} autoFocus />
            <button className="btn" onClick={create} disabled={!title.trim() || busy}>{busy ? '…' : 'Создать'}</button>
          </div>
        )}

        <div className="stk__grid">
          {data === null && <p className="stk__empty">Загрузка…</p>}
          {data !== null && data.packs.length === 0 && !creating && (
            <p className="stk__empty">Стикеров пока нет. Создайте набор и добавьте в него картинки: PNG, WebP или JPG.</p>
          )}
          {pack && items.length === 0 && <p className="stk__empty">В наборе пока пусто.</p>}
          {items.map((st) => (
            <StickerItem key={st.id} st={st} edit={edit} onPick={(url) => onPick(st, url)} onRemove={() => void removeSticker(st)} />
          ))}
        </div>

        {pack && own && (
          <footer className="stk__foot">
            <button className="btn" onClick={() => file.current?.click()} disabled={busy}>{busy ? 'Загружаю…' : 'Добавить стикеры'}</button>
            <button className="btn quiet" onClick={removePack}>{confirmDel ? 'Точно удалить набор?' : 'Удалить набор'}</button>
            <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => void add(e.target.files)} />
          </footer>
        )}
      </div>
    </div>
  );
}
