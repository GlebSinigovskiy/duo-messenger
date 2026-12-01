import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Msg, Profile } from './types';
import { dayKey, dayLabel } from '../../lib/format';
import Bubble from './Bubble';
import type { GroupPos } from './Bubble';
import Icon from '../../ui/Icon';

type Props = {
  messages: Msg[];
  me: string;
  partner: Profile | null;
  partnerReadAt: string | null;
  hasMore: boolean;
  loading: boolean;
  loadMore: () => Promise<void>;
  onMenu: (m: Msg) => void;
  onReply: (m: Msg) => void;
  onReact: (id: string, emoji: string) => void;
  onRetry: (id: string) => void;
  onDiscard: (id: string) => void;
  onOpenMedia: (id: string) => void;
  onHeart: (id: string, x: number, y: number) => void;
};

const GROUP_MS = 5 * 60 * 1000;
const t = (m: Msg) => new Date(m.created_at).getTime();

export default function MessageList(p: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const restore = useRef<number | null>(null);
  const first = useRef(true);
  const [unseen, setUnseen] = useState(0);
  const [away, setAway] = useState(false);

  const last = p.messages.length ? p.messages[p.messages.length - 1] : null;
  const lastId = last?.id ?? '';

  // После подгрузки старой истории сохраняем позицию прокрутки
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && restore.current !== null) {
      el.scrollTop += el.scrollHeight - restore.current;
      restore.current = null;
    }
  }, [p.messages]);

  // Новое последнее сообщение: прокручиваем вниз, если мы и так внизу или оно наше
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !last) return;
    const mineLast = last.sender_id === p.me;
    if (first.current || stick.current || mineLast) {
      const smooth = !first.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
      first.current = false;
    } else if (last.sender_id !== p.me) {
      setUnseen((n) => n + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId]);

  // Клавиатура изменила высоту окна: остаёмся внизу
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild); // высота поля ввода меняет отступ списка
    return () => ro.disconnect();
  }, []);

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
    stick.current = near;
    setAway(!near);
    if (near) setUnseen(0);
  };

  const toBottom = () => {
    const el = ref.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  const jump = (id: string) => {
    const el = ref.current?.querySelector('[data-mid="' + id + '"]');
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('flash');
    window.setTimeout(() => el.classList.remove('flash'), 1300);
  };

  const more = async () => {
    const el = ref.current;
    if (el) restore.current = el.scrollHeight;
    await p.loadMore();
  };

  const byId = new Map(p.messages.map((m) => [m.id, m]));
  const readTs = p.partnerReadAt ? new Date(p.partnerReadAt).getTime() : 0;
  const items: ReactNode[] = [];

  p.messages.forEach((m, i) => {
    const prev = p.messages[i - 1];
    const next = p.messages[i + 1];
    const sameDayPrev = !!prev && dayKey(prev.created_at) === dayKey(m.created_at);
    const sameDayNext = !!next && dayKey(next.created_at) === dayKey(m.created_at);
    if (!prev || !sameDayPrev) {
      items.push(
        <div key={'d' + m.id} className="daysep">
          <span>{dayLabel(m.created_at)}</span>
        </div>
      );
    }
    const joinPrev = !!prev && sameDayPrev && prev.sender_id === m.sender_id && t(m) - t(prev) < GROUP_MS;
    const joinNext = !!next && sameDayNext && next.sender_id === m.sender_id && t(next) - t(m) < GROUP_MS;
    const pos: GroupPos = joinPrev ? (joinNext ? 'middle' : 'last') : joinNext ? 'first' : 'single';
    const target = m.reply_to ? byId.get(m.reply_to) ?? null : null;
    items.push(
      <Bubble
        key={m.id}
        msg={m}
        me={p.me}
        pos={pos}
        replyTo={target}
        replyAuthor={target ? (target.sender_id === p.me ? 'Вы' : p.partner?.display_name || 'Собеседник') : ''}
        read={m.sender_id === p.me && !m.status && readTs >= t(m)}
        onMenu={p.onMenu}
        onReply={p.onReply}
        onReact={p.onReact}
        onRetry={p.onRetry}
        onDiscard={p.onDiscard}
        onJump={jump}
        onOpenMedia={p.onOpenMedia}
        onHeart={p.onHeart}
      />
    );
  });

  return (
    <div className="listwrap">
    <div className="list" ref={ref} onScroll={onScroll}>
      <div className="list__inner">
        {p.hasMore && (
          <button className="list__more" onClick={more}>
            Показать раньше
          </button>
        )}
        {!p.loading && p.messages.length === 0 && (
          <div className="list__empty">
            <b>Здесь пока тихо</b>
            <span>Напишите первое сообщение. Нажмите и удерживайте сообщение, чтобы ответить, изменить или поставить реакцию.</span>
          </div>
        )}
        {items}
      </div>
    </div>
    <button className={away ? 'list__down in' : 'list__down'} onClick={toBottom} aria-label="Вниз">
      <Icon name="down" size={20} />
      {unseen > 0 && <i>{unseen}</i>}
    </button>
    </div>
  );
}
