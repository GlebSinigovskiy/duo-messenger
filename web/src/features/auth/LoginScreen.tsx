import { useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { useOnline } from '../../lib/useOnline';

function explain(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'Неверная почта или пароль';
  if (m.includes('failed to fetch') || m.includes('network') || m.includes('fetch')) {
    return 'Нет связи с сервером. Проверьте интернет';
  }
  if (m.includes('rate limit') || m.includes('too many')) return 'Слишком много попыток. Подождите минуту';
  return message;
}

export default function LoginScreen() {
  const online = useOnline();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (!email.trim() || !password) {
      setError('Введите почту и пароль');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password
      });
      if (authError) setError(explain(authError.message));
      // при успехе App сам покажет следующий экран
    } catch (err) {
      setError(explain(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="screen">
      <div className="topbar">
        <span>Duo / Private</span>
        <span><i className={online ? 'dot' : 'dot off'} />{online ? 'Online' : 'Offline'}</span>
      </div>

      <h1 className="logo">DUO<i>.</i></h1>
      <p className="lead">Закрытый мессенджер для двоих. Вход только для своих.</p>

      <form onSubmit={onSubmit} noValidate>
        <div className="field">
          <label htmlFor="email">Почта</label>
          <input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="password">Пароль</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <p className="error" role="alert">{error}</p>
        <button className="btn" type="submit" disabled={busy || !online}>
          {busy ? 'Вход...' : 'Войти'}
        </button>
      </form>

      <div className="spacer" />
      <div className="caption">v0.1 / этап 3</div>
    </main>
  );
}
