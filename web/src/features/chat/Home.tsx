import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { useOnline } from '../../lib/useOnline';

type Profile = { id: string; display_name: string; status: string };

// Временный экран проверки: подтверждает, что вход работает и что правила RLS
// пропускают нас к своим данным. Настоящий чат будет на этапе 6.
export default function Home({ session }: { session: Session }) {
  const online = useOnline();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [conversationId, setConversationId] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const p = await supabase
          .from('profiles')
          .select('id, display_name, status')
          .eq('id', session.user.id)
          .maybeSingle();
        const c = await supabase
          .from('conversation_members')
          .select('conversation_id')
          .limit(1)
          .maybeSingle();
        if (!alive) return;
        if (p.error) setError(p.error.message);
        else setProfile(p.data as Profile | null);
        if (c.error) setError(c.error.message);
        else setConversationId(c.data ? (c.data.conversation_id as string) : null);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => { alive = false; };
  }, [session.user.id]);

  const conversationText =
    conversationId === undefined ? '...' : conversationId ? 'найден' : 'не найден';

  return (
    <main className="screen">
      <div className="topbar">
        <span>Duo / Check</span>
        <span><i className={online ? 'dot' : 'dot off'} />{online ? 'Online' : 'Offline'}</span>
      </div>

      <ul className="spec">
        <li>
          <span className="n">01</span>
          <span><span className="k">Сессия</span><span className="v">{session.user.email}</span></span>
        </li>
        <li>
          <span className="n">02</span>
          <span><span className="k">Профиль</span><span className="v">{profile ? profile.display_name || 'без имени' : '...'}</span></span>
        </li>
        <li>
          <span className="n">03</span>
          <span><span className="k">Диалог</span><span className="v">{conversationText}</span></span>
        </li>
      </ul>

      <p className="error" role="alert">{error}</p>
      <div className="spacer" />
      <button className="btn quiet" onClick={() => supabase.auth.signOut()}>Выйти</button>
      <div className="caption">v0.1 / этап 3 / проверка входа</div>
    </main>
  );
}
