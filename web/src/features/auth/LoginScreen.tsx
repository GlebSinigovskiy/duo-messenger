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
      <svg className="login__deco" viewBox="0 0 400 420" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
        <path className="l-ink" d="M400 120c-64-6-110 40-100 100s56 92 100 84z" />
        <path className="l-line" d="M40 80c70-50 170-30 190 40" />
        <circle className="l-dot" cx="330" cy="60" r="9" />
      </svg>

      <div className="login__head">
        <h1>Duo<i>.</i></h1>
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
