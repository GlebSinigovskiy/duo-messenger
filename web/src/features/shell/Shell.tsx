import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useChat } from '../chat/useChat';
import ChatScreen from '../chat/ChatScreen';
import ProfileScreen from '../profile/ProfileScreen';
import SettingsScreen from '../settings/SettingsScreen';
import { usePresence } from '../../lib/usePresence';
import { supabase } from '../../lib/supabase';

// Слои: 0 - чат, 1 - профиль собеседника, 2 - настройки.
// Системная кнопка «Назад» на Android закрывает верхний слой, а не само приложение.
export default function Shell({ session }: { session: Session }) {
  const chat = useChat(session);
  const [layer, setLayer] = useState(0);
  const prof = usePresence(layer >= 1);
  const sett = usePresence(layer >= 2);

  const open = useCallback((to: 1 | 2) => {
    history.pushState({ duo: to }, '');
    setLayer(to);
  }, []);
  const back = useCallback(() => history.back(), []);

  useEffect(() => {
    const onPop = () => setLayer((l) => Math.max(0, l - 1));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  return (
    <div className="app">
      <ChatScreen chat={chat} onOpenProfile={() => open(1)} />
      {prof.mounted && (
        <ProfileScreen
          shown={prof.shown}
          partner={chat.partner}
          online={chat.partnerOnline}
          onBack={back}
          onOpenSettings={() => open(2)}
        />
      )}
      {sett.mounted && (
        <SettingsScreen
          shown={sett.shown}
          mine={chat.mine}
          email={session.user.email ?? ''}
          onBack={back}
          onSaveProfile={chat.updateMyProfile}
          onSignOut={() => void supabase.auth.signOut()}
        />
      )}
      {chat.toast && <div className="toast" role="status">{chat.toast}</div>}
    </div>
  );
}
