import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Msg } from './types';
import { downloadFile, fmtDur, fmtSize, useSignedUrl } from '../../lib/media';
import { claimPlayback } from './playback';
import { getSticker } from '../stickers/data';
import StickerArt from '../stickers/StickerArt';
import Icon from '../../ui/Icon';
import './media.css';

type Props = { msg: Msg; mine: boolean; meta: ReactNode; onOpen: (id: string) => void };

function ratioBox(w?: number, h?: number): number {
  if (!w || !h) return 1;
  return Math.min(2, Math.max(0.5, w / h));
}

function Sending({ on }: { on: boolean }) {
  return on ? <span className="mspin" aria-label="Загрузка" /> : null;
}

function useThumb(msg: Msg) {
  const remote = useSignedUrl('chat-media', msg.local?.thumb ? null : msg.media_meta.thumb);
  return msg.local?.thumb ?? remote;
}

function ImageMedia({ msg, meta, onOpen }: Props) {
  const thumb = useThumb(msg);
  const [loaded, setLoaded] = useState(false);
  const m = msg.media_meta;
  return (
    <button className="mimg" style={{ aspectRatio: String(ratioBox(m.w, m.h)) }} onClick={() => onOpen(msg.id)} onPointerDown={(e) => e.stopPropagation()}>
      {thumb && <img src={thumb} alt="" draggable={false} className={loaded ? 'in' : ''} onLoad={() => setLoaded(true)} />}
      <Sending on={msg.status === 'sending'} />
      <span className="mpill">{meta}</span>
    </button>
  );
}

function VideoMedia({ msg, meta, onOpen }: Props) {
  const thumb = useThumb(msg);
  const [loaded, setLoaded] = useState(false);
  const m = msg.media_meta;
  return (
    <button className="mimg" style={{ aspectRatio: String(ratioBox(m.w, m.h)) }} onClick={() => onOpen(msg.id)} onPointerDown={(e) => e.stopPropagation()}>
      {thumb && <img src={thumb} alt="" draggable={false} className={loaded ? 'in' : ''} onLoad={() => setLoaded(true)} />}
      <span className="mplay"><Icon name="play" size={26} /></span>
      {m.duration ? <span className="mdur">{fmtDur(m.duration)}</span> : null}
      <Sending on={msg.status === 'sending'} />
      <span className="mpill">{meta}</span>
    </button>
  );
}

function FileMedia({ msg, meta }: Props) {
  const m = msg.media_meta;
  const name = m.name || 'Файл';
  const ext = (name.includes('.') ? name.split('.').pop() : '')?.slice(0, 4).toUpperCase() || 'FILE';
  const [busy, setBusy] = useState(false);
  const open = async () => {
    if (!msg.media_path || busy) return;
    setBusy(true);
    try {
      await downloadFile('chat-media', msg.media_path, name);
    } finally {
      window.setTimeout(() => setBusy(false), 800);
    }
  };
  return (
    <button className="mfile" onClick={open} onPointerDown={(e) => e.stopPropagation()} disabled={msg.status === 'sending'}>
      <span className="mfile__ico">{msg.status === 'sending' ? <span className="mspin small" /> : ext}</span>
      <span className="mfile__txt">
        <b>{name}</b>
        <small>{m.size ? fmtSize(m.size) : ''}</small>
      </span>
      <span className="mfile__dl"><Icon name="download" size={20} /></span>
      <span className="mfile__meta">{meta}</span>
    </button>
  );
}

function defaultWave(id: string): number[] {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return Array.from({ length: 40 }, (_, i) => 6 + ((h >> (i % 24)) & 15) + ((i * 7) % 9));
}

function VoiceMedia({ msg, meta }: Props) {
  const m = msg.media_meta;
  const wave = m.wave && m.wave.length ? m.wave : defaultWave(msg.id);
  const remote = useSignedUrl('chat-media', msg.local?.url ? null : msg.media_path);
  const src = msg.local?.url ?? remote;
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [rate, setRate] = useState(1);
  const total = m.duration || 0;

  const toggle = async () => {
    const a = audio.current;
    if (!a || !src) return;
    if (a.paused) {
      claimPlayback(a);
      try {
        await a.play();
      } catch {
        /* браузер не дал воспроизвести */
      }
    } else a.pause();
  };

  const seek = (e: React.PointerEvent<HTMLDivElement>) => {
    const a = audio.current;
    if (!a || !src) return;
    const r = e.currentTarget.getBoundingClientRect();
    const k = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const dur = isFinite(a.duration) && a.duration > 0 ? a.duration : total;
    if (dur) a.currentTime = k * dur;
  };

  const cycle = () => {
    const next = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
    setRate(next);
    if (audio.current) audio.current.playbackRate = next;
  };

  const ratio = total ? Math.min(1, pos / total) : 0;
  return (
    <div className="mvoice" onPointerDown={(e) => e.stopPropagation()}>
      <audio
        ref={audio}
        src={src ?? undefined}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setPos(0);
        }}
        onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
      />
      <button className="mvoice__play" onClick={toggle} aria-label={playing ? 'Пауза' : 'Слушать'} disabled={!src}>
        {msg.status === 'sending' ? <span className="mspin small" /> : <Icon name={playing ? 'pause' : 'play'} size={20} />}
      </button>
      <div className="mvoice__body">
        <div className="mwave" onPointerDown={seek}>
          {wave.map((v, i) => (
            <i key={i} className={i / wave.length <= ratio ? 'on' : ''} style={{ height: Math.max(12, (v / 31) * 100) + '%' }} />
          ))}
        </div>
        <div className="mvoice__row">
          <span>{fmtDur(playing || pos > 0 ? pos : total)}</span>
          <button className="mvoice__rate" onClick={cycle}>{rate === 1 ? '1×' : rate === 1.5 ? '1,5×' : '2×'}</button>
          <span className="mvoice__meta">{meta}</span>
        </div>
      </div>
    </div>
  );
}

function CircleMedia({ msg, meta }: Props) {
  const thumb = useThumb(msg);
  const remote = useSignedUrl('chat-media', msg.local?.url ? null : msg.media_path);
  const src = msg.local?.url ?? remote;
  const video = useRef<HTMLVideoElement>(null);
  const ring = useRef<SVGCircleElement>(null);
  const raf = useRef(0);
  const [playing, setPlaying] = useState(false);
  const total = msg.media_meta.duration || 0;

  const tick = () => {
    const v = video.current;
    if (v && ring.current) {
      const d = isFinite(v.duration) && v.duration > 0 ? v.duration : total || 1;
      ring.current.style.strokeDashoffset = String(301.6 * (1 - Math.min(1, v.currentTime / d)));
    }
    raf.current = requestAnimationFrame(tick);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const toggle = async () => {
    const v = video.current;
    if (!v || !src) return;
    if (v.paused) {
      claimPlayback(v);
      v.muted = false;
      try {
        await v.play();
      } catch {
        /* браузер не дал воспроизвести */
      }
    } else v.pause();
  };

  return (
    <button className={playing ? 'mcircle playing' : 'mcircle'} onClick={toggle} onPointerDown={(e) => e.stopPropagation()} aria-label="Видеосообщение">
      <video
        ref={video}
        src={src ?? undefined}
        poster={thumb ?? undefined}
        playsInline
        preload="metadata"
        onPlay={() => {
          setPlaying(true);
          cancelAnimationFrame(raf.current);
          raf.current = requestAnimationFrame(tick);
        }}
        onPause={() => {
          setPlaying(false);
          cancelAnimationFrame(raf.current);
        }}
        onEnded={() => {
          setPlaying(false);
          cancelAnimationFrame(raf.current);
          if (video.current) video.current.currentTime = 0;
          if (ring.current) ring.current.style.strokeDashoffset = '301.6';
        }}
      />
      <svg className="mcircle__ring" viewBox="0 0 100 100" aria-hidden="true">
        <circle ref={ring} cx="50" cy="50" r="48" strokeDasharray="301.6" strokeDashoffset="301.6" />
      </svg>
      {!playing && <span className="mplay"><Icon name="play" size={26} /></span>}
      {total ? <span className="mdur">{fmtDur(total)}</span> : null}
      <Sending on={msg.status === 'sending'} />
      <span className="mpill">{meta}</span>
    </button>
  );
}

function StickerMedia({ msg, meta }: Props) {
  const [path, setPath] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (!msg.sticker_id) {
      setPath(null);
      return;
    }
    void getSticker(msg.sticker_id).then((s) => alive && setPath(s?.storage_path ?? null));
    return () => {
      alive = false;
    };
  }, [msg.sticker_id]);
  const remote = useSignedUrl('stickers', msg.local?.url ? null : path);
  const url = msg.local?.url ?? remote;
  return (
    <div className="msticker">
      {url && path ? <StickerArt url={url} path={path} /> : <span className="msticker__ph" />}
      <span className="mpill">{meta}</span>
    </div>
  );
}

export default function MediaContent(p: Props) {
  switch (p.msg.type) {
    case 'image': return <ImageMedia {...p} />;
    case 'video': return <VideoMedia {...p} />;
    case 'file': return <FileMedia {...p} />;
    case 'voice': return <VoiceMedia {...p} />;
    case 'circle': return <CircleMedia {...p} />;
    case 'sticker': return <StickerMedia {...p} />;
    default: return null;
  }
}
