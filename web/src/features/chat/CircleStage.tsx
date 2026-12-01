import { useEffect, useRef } from 'react';
import Icon from '../../ui/Icon';
import { fmtDur } from '../../lib/media';
import './circle.css';

type Props = {
  preview: HTMLVideoElement;
  mirrored: boolean;
  phase: 'ready' | 'holding' | 'locked';
  ms: number;
  maxMs: number;
  cancelling: boolean;
  finished: boolean;
  onFlip: () => void;
  onRecord: () => void;
  onSend: () => void;
  onCancel: () => void;
};

// Круглое окно записи видеосообщения
export default function CircleStage(p: Props) {
  const video = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = video.current;
    if (!host) return;
    host.append(p.preview);
    void p.preview.play().catch(() => undefined);
    return () => p.preview.remove();
  }, [p.preview]);

  const recording = p.phase !== 'ready';
  const k = Math.min(1, p.ms / p.maxMs);
  return (
    <div className={'cstage cstage--' + p.phase + (p.cancelling ? ' cancelling' : '')}>
      <div className="cstage__disc">
        <div ref={video} className={p.mirrored ? 'cstage__preview mirror' : 'cstage__preview'} />
        <svg viewBox="0 0 100 100" className="cstage__ring" aria-hidden="true">
          <circle cx="50" cy="50" r="48.5" strokeDasharray="304.7" strokeDashoffset={304.7 * (1 - (recording ? k : 0))} />
        </svg>
        {recording && <span className="cstage__time">{!p.finished && <i />}{fmtDur(p.ms / 1000)}</span>}
      </div>

      {p.phase === 'holding' && <p className="cstage__hint">{p.cancelling ? 'Отпустите, чтобы отменить' : 'Влево: отмена. Вверх: зафиксировать'}</p>}

      {p.phase === 'ready' && (
        <div className="cstage__ctl">
          <button className="cbtn" onClick={p.onCancel} aria-label="Закрыть"><Icon name="close" /></button>
          <button className="cbtn rec" onClick={p.onRecord} aria-label="Начать запись"><i /></button>
          <button className="cbtn" onClick={p.onFlip} aria-label="Сменить камеру"><Icon name="flip" /></button>
        </div>
      )}
      {p.phase === 'locked' && (
        <div className="cstage__ctl">
          <button className="cbtn" onClick={p.onCancel} aria-label="Удалить"><Icon name="trash" /></button>
          <button className="cbtn send" onClick={p.onSend} aria-label="Отправить"><Icon name="send" /></button>
        </div>
      )}
    </div>
  );
}
