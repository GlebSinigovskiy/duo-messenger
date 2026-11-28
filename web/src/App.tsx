import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { useViewportFrame } from './lib/useViewport';
import LoginScreen from './features/auth/LoginScreen';
import Shell from './features/shell/Shell';

export default function App() {
  useViewportFrame();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (!ready) return <div className="app boot" />;
  return session ? <Shell key={session.user.id} session={session} /> : <div className="app"><LoginScreen /></div>;
}
