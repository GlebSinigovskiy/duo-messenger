import { useEffect, useState } from 'react';
import type { Msg } from '../chat/types';
import { supabase } from '../../lib/supabase';
import { downloadFile, fmtSize, useSignedUrl } from '../../lib/media';
import MediaContent from '../chat/MediaContent';
import Viewer from '../chat/Viewer';
import Icon from '../../ui/Icon';
import './shared.css';

type Tab = 'media' | 'files' | 'voice';

function Thumb({ msg, onOpen }: { msg: Msg; onOpen: () => void }) {
  const url = useSignedUrl('chat-media', msg.media_meta.thumb);
  const [loaded, setLoaded] = useState(false);
  return (
    <button className="sgrid__item" onClick={onOpen} aria-label={msg.type === 'video' ? 'Видео' : 'Фото'}>
      {url && <img src={url} alt="" draggable={false} className={loaded ? 'in' : ''} onLoad={() => setLoaded(true)} />}
      {msg.type === 'video' && <span className="sgrid__play"><Icon name="play" size={18} /></span>}
    </button>
  );
}

const dateFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' });

// Общие медиа: фото и видео сеткой, отдельно файлы и голосовые
export default function SharedMedia({ convId }: { convId: string | null }) {
  const [items, setItems] = useState<Msg[] | null>(null);
  const [tab, setTab] = useState<Tab>('media');
  const [viewer, setViewer] = useState<number | null>(null);

  useEffect(() => {
    if (!convId) return;
    let alive = true;
    void supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', convId)
      .in('type', ['image', 'video', 'file', 'voice'])
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(200)
      .then(({ data }) => {
        if (alive) setItems(((data ?? []) as Omit<Msg, 'reactions'>[]).map((r) => ({ ...r, reactions: [] })));
      });
    return () => {
      alive = false;
    };
  }, [convId]);

  const media = (items ?? []).filter((m) => m.type === 'image' || m.type === 'video');
  const files = (items ?? []).filter((m) => m.type === 'file');
  const voices = (items ?? []).filter((m) => m.type === 'voice');

  const tabs: { id: Tab; label: string; n: number }[] = [
    { id: 'media', label: 'Фото и видео', n: media.length },
    { id: 'files', label: 'Файлы', n: files.length },
    { id: 'voice', label: 'Голосовые', n: voices.length }
  ];

  return (
    <div className="shared">
      <h3>Общие медиа</h3>
      <div className="shared__tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            {t.label}
            {t.n > 0 && <i>{t.n}</i>}
          </button>
        ))}
      </div>

      {items === null && <p className="shared__empty">Загрузка…</p>}

      {items !== null && tab === 'media' &&
        (media.length ? (
          <div className="sgrid">
            {media.map((m, i) => (
              <Thumb key={m.id} msg={m} onOpen={() => setViewer(i)} />
            ))}
          </div>
        ) : (
          <p className="shared__empty">Фото и видео пока нет.</p>
        ))}

      {items !== null && tab === 'files' &&
        (files.length ? (
          <div className="sfiles">
            {files.map((m) => (
              <button key={m.id} className="sfile" onClick={() => m.media_path && void downloadFile('chat-media', m.media_path, m.media_meta.name || 'file')}>
                <span className="sfile__ico">{((m.media_meta.name || '').split('.').pop() || 'FILE').slice(0, 4).toUpperCase()}</span>
                <span className="sfile__txt">
                  <b>{m.media_meta.name || 'Файл'}</b>
                  <small>{m.media_meta.size ? fmtSize(m.media_meta.size) + ' · ' : ''}{dateFmt.format(new Date(m.created_at))}</small>
                </span>
                <Icon name="download" size={20} />
              </button>
            ))}
          </div>
        ) : (
          <p className="shared__empty">Файлов пока нет.</p>
        ))}

      {items !== null && tab === 'voice' &&
        (voices.length ? (
          <div className="svoices">
            {voices.map((m) => (
              <div key={m.id} className="svoice">
                <MediaContent msg={m} mine={false} meta={<time>{dateFmt.format(new Date(m.created_at))}</time>} onOpen={() => undefined} />
              </div>
            ))}
          </div>
        ) : (
          <p className="shared__empty">Голосовых пока нет.</p>
        ))}

      {viewer !== null && media[viewer] && <Viewer items={media} index={viewer} onIndex={setViewer} onClose={() => setViewer(null)} />}
    </div>
  );
}
