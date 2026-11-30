import { useEffect, useState } from 'react';
import { enablePush, pushState } from '../../lib/push';
import type { PushState } from '../../lib/push';
import './pushprompt.css';

// Плашка в чате: предлагает включить уведомления (браузер разрешает запрос только после нажатия кнопки)
export default function PushPrompt({ notify }: { notify: (t: string) => void }) {
  const [state, setState] = useState<PushState | null>(null);
  const [hidden, setHidden] = useState(() => localStorage.getItem('duo:pushdismiss') === '1');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void pushState().then(setState);
  }, []);

  if (hidden || !state) return null;
  if (state === 'on' || state === 'denied' || state === 'unsupported' || state === 'nokey') return null;

  const dismiss = () => {
    localStorage.setItem('duo:pushdismiss', '1');
    setHidden(true);
  };

  if (state === 'ios-install') {
    return (
      <div className="pushbar" role="status">
        <span>Чтобы получать уведомления на iPhone, добавьте приложение на экран «Домой»: «Поделиться» → «На экран Домой».</span>
        <button onClick={dismiss}>Понятно</button>
      </div>
    );
  }

  const enable = async () => {
    setBusy(true);
    const r = await enablePush();
    setBusy(false);
    if (r === 'ok') {
      notify('Уведомления включены');
      setState('on');
    } else if (r === 'denied') {
      notify('Уведомления запрещены в настройках браузера');
      setState('denied');
    } else notify('Не удалось включить уведомления');
  };

  return (
    <div className="pushbar" role="status">
      <span>Включить уведомления о новых сообщениях?</span>
      <div>
        <button className="go" onClick={enable} disabled={busy}>{busy ? '…' : 'Включить'}</button>
        <button onClick={dismiss}>Позже</button>
      </div>
    </div>
  );
}
