import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { useChat } from './useChat';
import type { Msg, MediaJobInput } from './types';
import MessageList from './MessageList';
import MessageMenu from './MessageMenu';
import Composer from './Composer';
import Viewer from './Viewer';
import PushPrompt from './PushPrompt';
import { snippet } from './Bubble';
import Avatar from '../../ui/Avatar';
import Wall from '../../ui/Wall';
import StickerPanel from '../stickers/StickerPanel';
import { usePrefs } from '../../lib/prefs';
import './chat.css';

type Chat = ReturnType<typeof useChat>;

type Props = {
  chat: Chat;
  avatarRef: RefObject<HTMLSpanElement | null>;
  avatarHidden: boolean;
  onOpenProfile: () => void;
  onHeart: (id: string, x: number, y: number) => void;
};

export default function ChatScreen({ chat, avatarRef, avatarHidden, onOpenProfile, onHeart }: Props) {
  const prefs = usePrefs();
  const root = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<Msg | null>(null);
  const [reply, setReply] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [viewer, setViewer] = useState<number | null>(null);
  const [stickers, setStickers] = useState(false);

  // Высота нижней панели нужна списку: сообщения проходят под ней, а последнее не прячется
  useLayoutEffect(() => {
    const d = dock.current;
    const r = root.current;
    if (!d || !r) return;
    const set = () => r.style.setProperty('--dock-h', d.offsetHeight + 'px');
    set();
    const ro = new ResizeObserver(set);
    ro.observe(d);
    return () => ro.disconnect();
  }, []);

  const partnerName = chat.partner?.display_name || 'Собеседник';
  const authorOf = (m: Msg) => (m.sender_id === chat.me ? 'Вы' : partnerName);
  const answer = (m: Msg) => {
    setReply(m);
    setEditing(null);
    setMenu(null);
  };

  const gallery = chat.messages.filter(
    (m) => (m.type === 'image' || m.type === 'video') && !m.deleted_at && (m.media_path || m.local?.url)
  );

  const openMedia = (id: string) => {
    const i = gallery.findIndex((m) => m.id === id);
    if (i >= 0) setViewer(i);
  };

  const copy = async (m: Msg) => {
    try {
      await navigator.clipboard.writeText(m.body ?? '');
      chat.notify('Скопировано');
    } catch {
      chat.notify('Не удалось скопировать');
    }
  };

  const sendMedia = (job: MediaJobInput) => {
    chat.sendMedia({ ...job, replyTo: reply?.id ?? null });
    setReply(null);
  };

  return (
    <div className="chat" ref={root}>
      <Wall wall={prefs.wall} />

      <header className="chat__top">
        <button className="chat__who" onClick={onOpenProfile} aria-label={'Профиль: ' + partnerName}>
          <span ref={avatarRef} className={avatarHidden ? 'chat__avatar hidden' : 'chat__avatar'}>
            <Avatar profile={chat.partner} size={48} online={chat.partnerOnline} />
          </span>
          <span className="chat__names">
            <b>{partnerName}</b>
            {chat.partnerTyping ? (
              <small className="typing">печатает<i /><i /><i /></small>
            ) : (
              <small>{chat.partnerOnline ? 'в сети' : 'не в сети'}</small>
            )}
          </span>
        </button>
      </header>

      <div className="chat__body">
        {chat.loadError ? <div className="chat__banner">{chat.loadError}</div> : <PushPrompt notify={chat.notify} />}
        <MessageList
          messages={chat.messages}
          me={chat.me}
          partner={chat.partner}
          partnerReadAt={chat.partnerReadAt}
          hasMore={chat.hasMore}
          loading={chat.loading}
          loadMore={chat.loadMore}
          onMenu={setMenu}
          onReply={answer}
          onReact={chat.react}
          onRetry={chat.retry}
          onDiscard={chat.discard}
          onOpenMedia={openMedia}
          onHeart={onHeart}
        />
      </div>

      <div className="chat__dock" ref={dock}>
        <Composer
          replyId={reply?.id ?? null}
          replyName={reply ? authorOf(reply) : null}
          replyText={reply ? snippet(reply) : null}
          editing={!!editing}
          editText={editing ? editing.body : null}
          onSend={(text, effect) => {
            chat.send(text, reply?.id ?? null, effect ?? null);
            setReply(null);
          }}
          onSaveEdit={(text) => {
            if (editing && text.trim() !== (editing.body ?? '').trim()) void chat.edit(editing.id, text);
            setEditing(null);
          }}
          onCancelContext={() => {
            setReply(null);
            setEditing(null);
          }}
          onSendMedia={sendMedia}
          onTyping={chat.typing}
          onOpenStickers={() => setStickers(true)}
          notify={chat.notify}
        />
      </div>

      {menu && (
        <MessageMenu
          msg={menu}
          me={chat.me}
          onClose={() => setMenu(null)}
          onReact={(e) => void chat.react(menu.id, e)}
          onReply={() => answer(menu)}
          onCopy={() => {
            void copy(menu);
            setMenu(null);
          }}
          onEdit={() => {
            setEditing(menu);
            setReply(null);
            setMenu(null);
          }}
          onDelete={() => void chat.remove(menu.id)}
        />
      )}

      {stickers && (
        <StickerPanel
          me={chat.me}
          notify={chat.notify}
          onClose={() => setStickers(false)}
          onPick={(st, url) => {
            void chat.sendSticker(st.id, reply?.id ?? null, url);
            setReply(null);
            setStickers(false);
          }}
        />
      )}

      {viewer !== null && gallery[viewer] && (
        <Viewer items={gallery} index={viewer} onIndex={setViewer} onClose={() => setViewer(null)} />
      )}
    </div>
  );
}
