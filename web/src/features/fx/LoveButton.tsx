import { useRef, useState } from 'react';
import type { RefObject } from 'react';
import { FxIcon } from './FxLayer';
import { haptic } from '../../lib/haptics';
import type { FxHandle, FxKind } from './FxLayer';
import type { LoveKind } from '../../lib/prefs';

const KINDS: LoveKind[] = ['heart', 'kiss', 'love', 'hug', 'sparkle'];

type Props = {
  kind: LoveKind;
  onKind: (k: LoveKind) => void;
  fx: RefObject<FxHandle | null>;
  onSend: (kind: LoveKind, count: number) => void;
  size?: 'md' | 'lg';
};

// Зажмите кнопку: пока держите, летят сердечки и растёт счётчик. Отпустили - отправлено.
// Короткое нажатие открывает выбор: сердечки, поцелуи, влюблённость, объятия, блёстки.
export default function LoveButton({ kind, onKind, fx, onSend, size = 'md' }: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  const [count, setCount] = useState(0);
  const [holding, setHolding] = useState(false);
  const [picker, setPicker] = useState(false);
  const st = useRef({ timer: 0, tick: 0, count: 0, holding: false, down: false });

  const finish = (send: boolean) => {
    const s = st.current;
    window.clearTimeout(s.timer);
    window.clearInterval(s.tick);
    const c = s.count;
    s.count = 0;
    s.holding = false;
    s.down = false;
    setHolding(false);
    setCount(0);
    if (send && c > 0) onSend(kind, c);
  };

  const emit = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    fx.current?.particle(kind as FxKind, x, y, size === 'lg' ? 'up' : 'down');
    fx.current?.particle(kind as FxKind, x, y, size === 'lg' ? 'up' : 'down');
  };

  const onDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const s = st.current;
    s.down = true;
    s.timer = window.setTimeout(() => {
      s.holding = true;
      setHolding(true);
      setPicker(false);
      s.tick = window.setInterval(() => {
        if (s.count >= 100) {
          finish(true);
          return;
        }
        s.count++;
        setCount(s.count);
        emit();
        if (s.count % 4 === 0) haptic(8);
      }, 90);
    }, 220);
  };

  const onUp = () => {
    const s = st.current;
    if (s.holding) finish(true);
    else if (s.down) {
      window.clearTimeout(s.timer);
      s.down = false;
      setPicker((p) => !p);
    }
  };

  return (
    <div className={size === 'lg' ? 'love love--lg' : 'love'}>
      {picker && <div className="love__backdrop" onPointerDown={() => setPicker(false)} />}
      <button
        ref={ref}
        className={holding ? 'love__btn hold' : 'love__btn'}
        aria-label="Отправить любовь: зажмите"
        onPointerDown={onDown}
        onPointerUp={onUp}
        onPointerCancel={() => finish(true)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <FxIcon kind={kind as FxKind} color="#fff" />
        {holding && count > 0 && <i className="love__count">×{count}</i>}
      </button>
      {picker && (
        <div className="love__picker" role="menu">
          {KINDS.map((k) => (
            <button
              key={k}
              role="menuitem"
              className={k === kind ? 'on' : ''}
              aria-label={k}
              onClick={() => {
                onKind(k);
                setPicker(false);
              }}
            >
              <FxIcon kind={k as FxKind} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
