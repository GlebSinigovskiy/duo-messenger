import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { Profile } from '../chat/types';
import Avatar from '../../ui/Avatar';
import Icon from '../../ui/Icon';
import LoveButton from '../fx/LoveButton';
import type { FxHandle } from '../fx/FxLayer';
import { reducedMotion } from '../../lib/prefs';
import type { LoveKind } from '../../lib/prefs';
import './profile.css';

type Props = {
  open: boolean;
  avatarRef: RefObject<HTMLSpanElement | null>;
  partner: Profile | null;
  online: boolean;
  fx: RefObject<FxHandle | null>;
  loveKind: LoveKind;
  onLoveKind: (k: LoveKind) => void;
  onSendLove: (k: LoveKind, count: number) => void;
  onBack: () => void;
  onOpenSettings: () => void;
  onExited: () => void;
};

// Профиль открывается «из аватара»: аватар из шапки чата перелетает в центр и растёт,
// а экран раскрывается кругом из того места, где он был.
export default function ProfileScreen(p: Props) {
  const root = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  const exiting = useRef(false);

  const geometry = () => {
    const r = root.current;
    const h = hero.current;
    const o = p.avatarRef.current?.getBoundingClientRect();
    if (!r || !h || !o) return null;
    const box = r.getBoundingClientRect();
    const t = h.getBoundingClientRect();
    const x = o.left + o.width / 2 - box.left;
    const y = o.top + o.height / 2 - box.top;
    const R = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y)) + 12;
    return { o, t, x, y, R, from: `translate(${o.left - t.left}px, ${o.top - t.top}px) scale(${o.width / t.width})` };
  };

  // открытие
  useLayoutEffect(() => {
    const g = geometry();
    if (!g || reducedMotion()) {
      setShown(true);
      return;
    }
    const a1 = root.current!.animate(
      [{ clipPath: `circle(${g.o.width / 2}px at ${g.x}px ${g.y}px)` }, { clipPath: `circle(${g.R}px at ${g.x}px ${g.y}px)` }],
      { duration: 640, easing: 'cubic-bezier(0.22, 0.8, 0.2, 1)' }
    );
    const a2 = hero.current!.animate([{ transform: g.from }, { transform: 'translate(0px, 0px) scale(1)' }], {
      duration: 720,
      easing: 'cubic-bezier(0.2, 1.12, 0.3, 1)'
    });
    const t = requestAnimationFrame(() => setShown(true));
    return () => {
      cancelAnimationFrame(t);
      a1.cancel();
      a2.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // закрытие
  useEffect(() => {
    if (p.open || exiting.current) return;
    exiting.current = true;
    setShown(false);
    const g = geometry();
    if (!g || reducedMotion()) {
      p.onExited();
      return;
    }
    const a1 = root.current!.animate(
      [{ clipPath: `circle(${g.R}px at ${g.x}px ${g.y}px)` }, { clipPath: `circle(${g.o.width / 2}px at ${g.x}px ${g.y}px)` }],
      { duration: 480, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', fill: 'forwards' }
    );
    hero.current!.animate([{ transform: 'translate(0px, 0px) scale(1)' }, { transform: g.from }], {
      duration: 480,
      easing: 'cubic-bezier(0.5, 0, 0.2, 1)',
      fill: 'forwards'
    });
    a1.onfinish = () => p.onExited();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.open]);

  const name = p.partner?.display_name || 'Собеседник';
  const status = p.partner?.status?.trim();

  return (
    <div ref={root} className={shown ? 'profile in' : 'profile'}>
      <div className="profile__bar">
        <button className="roundbtn" onClick={p.onBack} aria-label="Назад к чату">
          <Icon name="back" />
        </button>
        <button className="roundbtn" onClick={p.onOpenSettings} aria-label="Настройки">
          <Icon name="gear" />
        </button>
      </div>

      <div className="profile__hero">
        <div ref={hero} className="profile__avatar">
          <Avatar profile={p.partner} size={176} />
        </div>
        <h2 className="profile__name">{name}</h2>
        <p className="profile__online">
          <i className={p.online ? 'dot on' : 'dot'} />
          {p.online ? 'в сети' : 'не в сети'}
        </p>
        {status && <p className="profile__status">{status}</p>}
        <div className="profile__love">
          <LoveButton kind={p.loveKind} onKind={p.onLoveKind} fx={p.fx} onSend={p.onSendLove} size="lg" />
          <small>Зажмите, чтобы отправить любовь</small>
        </div>
      </div>

      <div className="profile__sheet">
        <h3>Общие медиа</h3>
        <p className="profile__empty">Фото, видео, файлы и голосовые, которыми вы обменяетесь, появятся здесь.</p>
      </div>
    </div>
  );
}
