import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Msg } from './types';
import { downloadFile, fmtDur, fmtSize, useSignedUrl } from '../../lib/media';
import { claimPlayback, releasePlayback } from './playback';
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
  const slot = useRef<HTMLDivElement>(null);
  const progressRing = useRef<SVGCircleElement>(null);
  const [playing, setPlaying] = useState(false);
  const [outside, setOutside] = useState(false);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(false);
  const total = duration || msg.media_meta.duration || 0;
  const [opened, setOpened] = useState(false);
  const [dockLeft, setDockLeft] = useState(false);
  const [dockY, setDockY] = useState<number | null>(null);
  const [dragX, setDragX] = useState<number | null>(null);
  const gesture = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const moved = useRef(false);
  const floating = opened && playing && outside;

  useEffect(() => {
    const element = video.current;
    return () => {
      if (element) releasePlayback(element);
    };
  }, []);

  useEffect(() => {
    const element = video.current;
    const ring = progressRing.current;
    if (!opened || !element || !ring || total <= 0) return;

    let frame = 0;
    const paint = () => {
      const progress = Math.min(1, Math.max(0, element.currentTime / total));
      ring.setAttribute('stroke-dashoffset', String(1 - progress));
    };
    const animate = () => {
      paint();
      frame = requestAnimationFrame(animate);
    };

    paint();
    if (playing) frame = requestAnimationFrame(animate);
    element.addEventListener('seeking', paint);
    element.addEventListener('seeked', paint);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener('seeking', paint);
      element.removeEventListener('seeked', paint);
    };
  }, [opened, playing, total]);

  useEffect(() => {
    const element = video.current;
    if (!element || opened || !src) return;
    element.muted = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void element.play().catch(() => undefined);
      else element.pause();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [opened, src]);

  useEffect(() => {
    const anchor = slot.current;
    const list = anchor?.closest('.list');
    const chat = list?.closest('.chat');
    if (!opened || !playing || !anchor || !list || !chat) return;

    const header = chat.querySelector('.chat__top');
    const dock = chat.querySelector('.chat__dock');
    const visibleFraction = 0.35;
    let observer: IntersectionObserver | undefined;
    const observe = () => {
      observer?.disconnect();
      const top = header?.getBoundingClientRect().height ?? 0;
      const bottom = dock?.getBoundingClientRect().height ?? 0;
      observer = new IntersectionObserver(([entry]) => {
        setOutside(entry.intersectionRatio < visibleFraction);
      }, { root: list, rootMargin: `-${top}px 0px -${bottom}px 0px`, threshold: visibleFraction });
      observer.observe(anchor);
    };
    const resize = new ResizeObserver(observe);
    if (header) resize.observe(header);
    if (dock) resize.observe(dock);
    observe();
    return () => { observer?.disconnect(); resize.disconnect(); };
  }, [playing, opened]);

  const updateDuration = (v: HTMLVideoElement) => {
    setDuration(Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0);
  };

  const resetCircle = (element: HTMLVideoElement) => {
    element.pause();
    element.muted = true;
    element.currentTime = 0;
    setOpened(false);
    setPlaying(false);
    setOutside(false);
    setWaiting(false);
    setPosition(0);
    setDragX(null);
    gesture.current = null;
  };

  const toggle = async () => {
    const v = video.current;
    if (!v || !src) return;
    if (!opened || v.paused) {
      if (!opened) { v.currentTime = 0; setPosition(0); setOpened(true); v.loop = false; }
      if (v.error) {
        setFailed(false);
        v.load();
      }
      claimPlayback(v, () => resetCircle(v));
      v.muted = false;
      try {
        await v.play();
      } catch {
        /* браузер не дал воспроизвести */
      }
    } else v.pause();
  };

  const seek = (seconds: number) => {
    const v = video.current;
    if (!v || !total) return;
    v.currentTime = Math.min(total, Math.max(0, seconds));
    setPosition(v.currentTime);
  };

  return (
    <div className="mround">
      <div className="mcircle__slot" ref={slot}>
        {floating && thumb && <img src={thumb} alt="" draggable={false} />}
        <div className={floating ? 'mcircle floating' : 'mcircle'} style={floating ? {
            left: dragX ?? (dockLeft ? 14 : undefined), right: dragX !== null || dockLeft ? 'auto' : undefined,
            top: dockY === null ? undefined : `clamp(var(--hdr-h), ${dockY}px, calc(var(--app-h) - var(--dock-h) - clamp(92px, 28vw, 128px)))`
          } : undefined}
          onPointerDown={(e) => {
            moved.current = false;
            if (floating || (e.target instanceof Element && e.target.closest('.mcircle__seek'))) e.stopPropagation();
            if (!floating || !e.isPrimary) return;
            const rect = e.currentTarget.getBoundingClientRect();
            gesture.current = { x: e.clientX, y: e.clientY, left: rect.left, top: rect.top };
          }}
          onPointerMove={(e) => {
            const start = gesture.current;
            if (!floating || !start || !e.isPrimary) return;
            const dx = e.clientX - start.x, dy = e.clientY - start.y;
            if (!moved.current && Math.hypot(dx, dy) < 6) return;
            moved.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragX(Math.max(0, Math.min(window.innerWidth - e.currentTarget.offsetWidth, start.left + dx)));
            setDockY(start.top + dy);
            setDockLeft(start.left + dx + e.currentTarget.offsetWidth / 2 < window.innerWidth / 2);
          }}
          onPointerUp={() => { gesture.current = null; setDragX(null); }}
          onPointerCancel={() => { gesture.current = null; setDragX(null); }}
          onClickCapture={(e) => { if (moved.current && e.detail) { e.stopPropagation(); moved.current = false; } }}>
          <button className="mcircle__toggle" onClick={toggle} aria-label={opened && playing ? 'Пауза видеосообщения' : 'Воспроизвести видеосообщение'} disabled={!src}>
            <video
              ref={video}
              src={src ?? undefined}
              poster={thumb ?? undefined}
              muted={!opened}
              loop={!opened}
              playsInline
              preload="metadata"
              onLoadedMetadata={(e) => updateDuration(e.currentTarget)}
              onDurationChange={(e) => updateDuration(e.currentTarget)}
              onTimeUpdate={(e) => { if (opened) setPosition(e.currentTarget.currentTime); }}
              onPlay={() => setPlaying(true)}
              onPlaying={() => setWaiting(false)}
              onWaiting={(e) => setWaiting(!e.currentTarget.paused)}
              onCanPlay={() => setWaiting(false)}
              onPause={() => { setPlaying(false); setOutside(false); setWaiting(false); }}
              onEnded={(e) => {
                releasePlayback(e.currentTarget);
                resetCircle(e.currentTarget);
              }}
              onError={() => { setPlaying(false); setWaiting(false); setFailed(true); }}
            />
          </button>
          {opened && total > 0 && (
            <svg className="mcircle__ring" viewBox="0 0 100 100">
              <circle ref={progressRing} className="mcircle__progress" cx="50" cy="50" r="46" pathLength="1" strokeDasharray="1" strokeDashoffset="1" aria-hidden="true" />
              <circle
                className="mcircle__seek"
                cx="50" cy="50" r="46"
                tabIndex={0}
                role="slider"
                aria-label="Перемотка видеосообщения"
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={Math.min(position, total)}
                aria-valuetext={fmtDur(position) + ' из ' + fmtDur(total)}
                onClick={(event) => {
                  const bounds = event.currentTarget.ownerSVGElement?.getBoundingClientRect();
                  if (!bounds) return;
                  const x = event.clientX - bounds.left - bounds.width / 2;
                  const y = event.clientY - bounds.top - bounds.height / 2;
                  const turn = Math.atan2(x, -y) / (2 * Math.PI);
                  seek(((turn + 1) % 1) * total);
                }}
                onKeyDown={(event) => {
                  const now = video.current?.currentTime ?? position;
                  if (event.key === 'Home') seek(0);
                  else if (event.key === 'End') seek(total);
                  else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') seek(now + 5);
                  else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') seek(now - 5);
                  else return;
                  event.preventDefault();
                }}
              />
            </svg>
          )}
          {failed && <span className="mcircle__error">Видео не загрузилось</span>}
          <Sending on={waiting || msg.status === 'sending'} />
        </div>
      </div>
      <div className="mround__info">
        {total > 0 && <span className="mround__duration">{fmtDur(opened ? Math.ceil(Math.max(0, total - position)) : total)}</span>}
        <span className="mround__meta">{meta}</span>
      </div>
    </div>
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
