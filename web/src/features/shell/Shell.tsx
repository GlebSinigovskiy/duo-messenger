import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useChat } from '../chat/useChat';
import ChatScreen from '../chat/ChatScreen';
import ProfileScreen from '../profile/ProfileScreen';
import SettingsScreen from '../settings/SettingsScreen';
import FxLayer from '../fx/FxLayer';
import type { FxHandle } from '../fx/FxLayer';
import { useLove } from '../fx/useLove';
import { usePresence } from '../../lib/usePresence';
import { setPrefs, usePrefs } from '../../lib/prefs';
import { supabase } from '../../lib/supabase';
import { syncPushSubscription } from '../../lib/push';

// Слои: 0 - чат, 1 - профиль собеседника, 2 - настройки.
// Системная кнопка «Назад» на Android закрывает верхний слой, а не само приложение.
export default function Shell({ session }: { session: Session }) {
  const chat = useChat(session);
  const prefs = usePrefs();
  const fx = useRef<FxHandle>(null);
  const avatarRef = useRef<HTMLSpanElement>(null);
  const [layer, setLayer] = useState(0);
  const [profMounted, setProfMounted] = useState(false);
  const sett = usePresence(layer >= 2);

  const love = useLove({
    convId: chat.convId,
    me: chat.me,
    partnerName: chat.partner?.display_name ?? '',
    fx,
    notify: chat.notify
  });

  const open = useCallback((to: 1 | 2) => {
    history.pushState({ duo: to }, '');
    if (to === 1) setProfMounted(true);
    setLayer(to);
  }, []);
  const back = useCallback(() => history.back(), []);

  // Если уведомления уже разрешены, тихо обновляем подписку этого устройства
  useEffect(() => {
    void syncPushSubscription(chat.me);
  }, [chat.me]);

  useEffect(() => {
    const onPop = () => setLayer((l) => Math.max(0, l - 1));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  return (
    <div className="app">
      <ChatScreen chat={chat} avatarRef={avatarRef} avatarHidden={profMounted} onOpenProfile={() => open(1)} />
      {profMounted && (
        <ProfileScreen
          open={layer >= 1}
          avatarRef={avatarRef}
          partner={chat.partner}
          online={chat.partnerOnline}
          fx={fx}
          loveKind={prefs.loveKind}
          onLoveKind={(loveKind) => setPrefs({ loveKind })}
          onSendLove={love.send}
          convId={chat.convId}
          onBack={back}
          onOpenSettings={() => open(2)}
          onExited={() => setProfMounted(false)}
        />
      )}
      {sett.mounted && (
        <SettingsScreen
          shown={sett.shown}
          mine={chat.mine}
          email={session.user.email ?? ''}
          userId={chat.me}
          notify={chat.notify}
          onBack={back}
          onSaveProfile={chat.updateMyProfile}
          onSetAvatar={chat.setAvatar}
          onSignOut={() => void supabase.auth.signOut()}
        />
      )}
      <FxLayer ref={fx} />
      {chat.toast && <div className="toast" role="status">{chat.toast}</div>}
    </div>
  );
}
