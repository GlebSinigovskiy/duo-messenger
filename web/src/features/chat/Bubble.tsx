import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import type { Msg } from './types';
import { fmtTime } from '../../lib/format';
import Icon from '../../ui/Icon';
import { haptic } from '../../lib/haptics';
import MediaContent from './MediaContent';
import './bubble.css';

export type GroupPos = 'single' | 'first' | 'middle' | 'last';

type Props = {
  msg: Msg;
  me: string;
  pos: GroupPos;
  replyTo: Msg | null;
  replyAuthor: string;
  read: boolean;
  onMenu: (m: Msg) => void;
  onReply: (m: Msg) => void;
  onReact: (id: string, emoji: string) => void;
  onRetry: (id: string) => void;
  onDiscard: (id: string) => void;
  onJump: (id: string) => void;
  onOpenMedia: (id: string) => void;
  onHeart: (id: string, x: number, y: number) => void;
};

const EMOJI_ONLY = /^[\p{Extended_Pictographic}\uFE0F\u200D\u{1F3FB}-\u{1F3FF}\s]+$/u;
const REPLY_DISTANCE = 58;

// Одно-три эмодзи без текста показываем крупно и без пузыря
function isBigEmoji(body: string): boolean {
  const t = body.trim();
  if (!t || !EMOJI_ONLY.test(t)) return false;
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: object) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter;
  const count = Seg
    ? Array.from(new Seg(undefined, { granularity: 'grapheme' }).segment(t)).filter((s) => s.segment.trim()).length
    : Array.from(t.replace(/\s/g, '')).length;
  return count >= 1 && count <= 3;
}

export function snippet(m: Msg): string {
  if (m.deleted_at) return 'Сообщение удалено';
  if (m.type === 'text') return m.body ?? '';
  const names: Record<string, string> = { image: 'Фото', video: 'Видео', voice: 'Голосовое сообщение', circle: 'Видеосообщение', file: 'Файл', sticker: 'Стикер' };
  return names[m.type] ?? 'Вложение';
}

export default function Bubble(p: Props) {
  const { msg: m } = p;
  const mine = m.sender_id === p.me;
  const deleted = !!m.deleted_at;
  const timer = useRef<number | undefined>(undefined);
  const origin = useRef<{ id: number; x: number; y: number; swiping: boolean } | null>(null);
  const [drag, setDrag] = useState(0);
  const suppressClick = useRef(false);
  const lastTap = useRef(0);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const cancel = () => {
    window.clearTimeout(timer.current);
    origin.current = null;
    setDrag(0);
  };
  const canMenu = !m.status;

  const onDown = (e: PointerEvent) => {
    if (e.isPrimary) suppressClick.current = false;
    if (!canMenu || !e.isPrimary || e.button !== 0) return;
    if (e.target instanceof Element && e.target.closest('.mwave, input, video[controls]')) return;
    origin.current = { id: e.pointerId, x: e.clientX, y: e.clientY, swiping: false };
    timer.current = window.setTimeout(() => {
      origin.current = null;
      lastTap.current = 0;
      suppressClick.current = true;
      haptic(12);
      p.onMenu(m);
    }, 420);
  };
  const onUp = (e: PointerEvent) => {
    const pending = origin.current;
    if (!pending || pending.id !== e.pointerId) return;
    cancel();
    if (!canMenu || deleted) return;
    if (pending.swiping) {
      if (Math.abs(e.clientX - pending.x) >= REPLY_DISTANCE) {
        haptic(12);
        p.onReply(m);
      }
      return;
    }
    const now = Date.now();
    if (now - lastTap.current < 320) {
      lastTap.current = 0;
      p.onHeart(m.id, e.clientX, e.clientY);
    } else lastTap.current = now;
  };
  const onMove = (e: PointerEvent) => {
    const o = origin.current;
    if (!o || o.id !== e.pointerId) return;
    const dx = e.clientX - o.x;
    const dy = e.clientY - o.y;
    if (!o.swiping) {
      if (Math.hypot(dx, dy) <= 10) return;
      if (deleted || Math.abs(dx) < Math.abs(dy) * 1.3) {
        cancel();
        return;
      }
      window.clearTimeout(timer.current);
      o.swiping = true;
      lastTap.current = 0;
      suppressClick.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    setDrag(Math.sign(dx) * Math.min(64, Math.abs(dx) * 0.72));
  };

  // реакции, сгруппированные по эмодзи
  const groups: { emoji: string; count: number; mine: boolean }[] = [];
  for (const r of m.reactions) {
    const g = groups.find((x) => x.emoji === r.emoji);
    if (g) {
      g.count += 1;
      g.mine = g.mine || r.user_id === p.me;
    } else groups.push({ emoji: r.emoji, count: 1, mine: r.user_id === p.me });
  }

  const big = !deleted && m.type === 'text' && !!m.body && !p.replyTo && isBigEmoji(m.body);
  const isMedia = !deleted && m.type !== 'text';

  const meta = (
    <span className="bub__meta">
      {m.edited_at && !deleted && <em>изм.</em>}
      <time>{fmtTime(m.created_at)}</time>
      {mine && !deleted && (
        <span className={'bub__state' + (p.read ? ' read' : '') + (m.status === 'failed' ? ' failed' : '')}>
          {m.status === 'sending' ? <Icon name="clock" size={13} /> : m.status === 'failed' ? '!' : <Icon name={p.read ? 'checks' : 'check'} size={14} />}
        </span>
      )}
    </span>
  );

  const cls = [
    'msg',
    mine ? 'msg--me' : 'msg--them',
    'msg--' + p.pos,
    groups.length ? 'msg--reacted' : '',
    big ? 'msg--big' : '',
    isMedia ? 'msg--media msg--t-' + m.type : '',
    deleted ? 'msg--deleted' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={cls}
      data-mid={m.id}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onLostPointerCapture={(e) => {
        if (e.target === e.currentTarget) cancel();
      }}
      onClickCapture={(e) => {
        if (e.detail && suppressClick.current) {
          e.preventDefault();
          e.stopPropagation();
          suppressClick.current = false;
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (canMenu && !suppressClick.current) {
          cancel();
          p.onMenu(m);
        }
      }}
    >
      <div className={'bub' + (drag ? ' swiping' : '')} style={drag ? { translate: drag + 'px' } : undefined}>
        {drag !== 0 && <span className={'bub__swipe' + (drag < 0 ? ' right' : '')} aria-hidden="true"><Icon name="reply" size={20} /></span>}
        {p.replyTo && !deleted && (
          <button
            className="bub__quote"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => p.onJump(p.replyTo!.id)}
          >
            <b>{p.replyAuthor}</b>
            <span>{snippet(p.replyTo)}</span>
          </button>
        )}
        {isMedia ? (
          <MediaContent msg={m} mine={mine} meta={meta} onOpen={p.onOpenMedia} />
        ) : (
          <p className="bub__text">
            {deleted ? 'Сообщение удалено' : m.body}
            {meta}
          </p>
        )}
      </div>

      {groups.length > 0 && (
        <div className="bub__reacts" onPointerDown={(e) => e.stopPropagation()}>
          {groups.map((g) => (
            <button
              key={g.emoji}
              className={g.mine ? 'chip on' : 'chip'}
              onClick={() => p.onReact(m.id, g.emoji)}
            >
              <span>{g.emoji}</span>
              {g.count > 1 && <i>{g.count}</i>}
            </button>
          ))}
        </div>
      )}

      {m.status === 'failed' && (
        <div className="bub__failed">
          <span>Не отправлено</span>
          <button onClick={() => p.onRetry(m.id)}>Повторить</button>
          <button onClick={() => p.onDiscard(m.id)}>Удалить</button>
        </div>
      )}
    </div>
  );
}
