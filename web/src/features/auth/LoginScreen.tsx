import { useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { useOnline } from '../../lib/useOnline';
import './login.css';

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
      const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (authError) setError(explain(authError.message));
    } catch (err) {
      setError(explain(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <div className="login__hero" aria-hidden="true" />

      <div className="login__head">
        <h1>Two<i>.</i></h1>
        <p>Только для двоих</p>
      </div>

      <form onSubmit={onSubmit} noValidate>
        <label className="field">
          <span>Почта</span>
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Пароль</span>
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <p className="login__error" role="alert">{error || (!online ? 'Нет интернета' : '')}</p>
        <button className="btn" type="submit" disabled={busy || !online}>
          {busy ? 'Входим…' : 'Войти'}
        </button>
      </form>
    </main>
  );
}
