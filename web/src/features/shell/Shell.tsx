import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useChat } from '../chat/useChat';
import ChatScreen from '../chat/ChatScreen';
import ProfileScreen from '../profile/ProfileScreen';
import SettingsScreen from '../settings/SettingsScreen';
import FxLayer from '../fx/FxLayer';
import type { FxHandle } from '../fx/FxLayer';
import { useLove } from '../fx/useLove';
import { useMessageEffects } from '../fx/useMessageEffects';
import { usePresence } from '../../lib/usePresence';
import { setPrefs, usePrefs } from '../../lib/prefs';
import { supabase } from '../../lib/supabase';
import { dismissChatNotifications, syncPushSubscription } from '../../lib/push';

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

  useMessageEffects(chat.messages, chat.me, fx);

  // Двойное касание по сообщению: ставим сердечко и запускаем небольшой салют
  const onHeart = useCallback(
    (id: string, x: number, y: number) => {
      const m = chat.messages.find((v) => v.id === id);
      if (m && !m.reactions.some((r) => r.user_id === chat.me && r.emoji === '❤️')) void chat.react(id, '❤️');
      fx.current?.burstAt('heart', x, y, 9);
    },
    [chat]
  );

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
    const onPop = (event: PopStateEvent) => {
      const next = event.state?.duo ?? 0;
      if (next >= 1) setProfMounted(true);
      setLayer(next);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const viewingChat = layer === 0;

  useEffect(() => {
    const worker = navigator.serviceWorker;
    if (!worker) return;
    let active = true;
    const isViewingChat = () => active && viewingChat && document.visibilityState === 'visible';
    const clear = () => {
      if (isViewingChat()) void dismissChatNotifications(isViewingChat);
    };
    const onWorkerMessage = (event: MessageEvent) => {
      if (event.data?.type === 'two:push-shown') clear();
      if (event.data?.type === 'two:open-chat' && layer > 0) history.go(-layer);
    };
    clear();
    worker.addEventListener('controllerchange', clear);
    worker.addEventListener('message', onWorkerMessage);
    document.addEventListener('visibilitychange', clear);
    window.addEventListener('focus', clear);
    return () => {
      active = false;
      worker.removeEventListener('controllerchange', clear);
      worker.removeEventListener('message', onWorkerMessage);
      document.removeEventListener('visibilitychange', clear);
      window.removeEventListener('focus', clear);
    };
  }, [layer, viewingChat]);

  return (
    <div className="app">
      <ChatScreen chat={chat} avatarRef={avatarRef} avatarHidden={profMounted} onOpenProfile={() => open(1)} onHeart={onHeart} />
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
