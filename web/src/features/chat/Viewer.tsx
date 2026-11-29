import { useEffect, useRef, useState } from 'react';
import type { Msg } from './types';
import { downloadFile, useSignedUrl } from '../../lib/media';
import { claimPlayback } from './playback';
import Icon from '../../ui/Icon';
import './viewer.css';

type Props = { items: Msg[]; index: number; onIndex: (i: number) => void; onClose: () => void };

// Просмотр фото и видео на весь экран: листать свайпом влево и вправо, закрыть свайпом вниз
export default function Viewer({ items, index, onIndex, onClose }: Props) {
  const msg = items[index];
  const remote = useSignedUrl('chat-media', msg?.local?.url ? null : msg?.media_path);
  const src = msg?.local?.url ?? remote;
  const poster = msg?.local?.thumb;
  const video = useRef<HTMLVideoElement>(null);
  const drag = useRef<{ x: number; y: number; on: boolean } | null>(null);
  const [off, setOff] = useState({ x: 0, y: 0 });

  const go = (d: number) => {
    const n = index + d;
    if (n >= 0 && n < items.length) onIndex(n);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, items.length]);

  useEffect(() => {
    if (video.current) claimPlayback(video.current);
  }, [src]);

  if (!msg) return null;

  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, video')) return;
    drag.current = { x: e.clientX, y: e.clientY, on: true };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d?.on) return;
    setOff({ x: e.clientX - d.x, y: e.clientY - d.y });
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (off.y > 110 && Math.abs(off.y) > Math.abs(off.x)) onClose();
    else if (off.x < -80) go(1);
    else if (off.x > 80) go(-1);
    setOff({ x: 0, y: 0 });
  };

  const fade = Math.max(0.35, 1 - Math.max(0, off.y) / 400);
  const name = msg.media_meta.name || (msg.type === 'video' ? 'video.mp4' : 'photo.jpg');

  return (
    <div className="viewer" style={{ background: `rgba(0,0,0,${0.94 * fade})` }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="viewer__bar">
        <button className="viewer__btn" onClick={onClose} aria-label="Закрыть"><Icon name="close" /></button>
        <span>{index + 1} / {items.length}</span>
        <button
          className="viewer__btn"
          aria-label="Сохранить"
          onClick={() => msg.media_path && void downloadFile('chat-media', msg.media_path, name)}
          disabled={!msg.media_path}
        >
          <Icon name="download" />
        </button>
      </div>

      <div className="viewer__stage" style={{ transform: `translate(${off.x}px, ${off.y}px) scale(${1 - Math.min(0.15, Math.abs(off.y) / 1500)})` }}>
        {msg.type === 'video' ? (
          <video key={msg.id} ref={video} src={src ?? undefined} poster={poster} controls playsInline autoPlay className="viewer__media" />
        ) : (
          <img key={msg.id} src={src ?? poster} alt="" draggable={false} className="viewer__media" />
        )}
      </div>

      {index > 0 && <button className="viewer__nav left" onClick={() => go(-1)} aria-label="Назад"><Icon name="left" /></button>}
      {index < items.length - 1 && <button className="viewer__nav right" onClick={() => go(1)} aria-label="Дальше"><Icon name="right" /></button>}
    </div>
  );
}
