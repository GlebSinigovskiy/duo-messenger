import { useState } from 'react';
import type { RefObject } from 'react';
import type { useChat } from './useChat';
import type { Msg, MediaJobInput } from './types';
import MessageList from './MessageList';
import MessageMenu from './MessageMenu';
import Composer from './Composer';
import Viewer from './Viewer';
import { snippet } from './Bubble';
import Avatar from '../../ui/Avatar';
import Wall from '../../ui/Wall';
import LoveButton from '../fx/LoveButton';
import type { FxHandle } from '../fx/FxLayer';
import { setPrefs, usePrefs } from '../../lib/prefs';
import './chat.css';

type Chat = ReturnType<typeof useChat>;

type Props = {
  chat: Chat;
  fx: RefObject<FxHandle | null>;
  avatarRef: RefObject<HTMLSpanElement | null>;
  avatarHidden: boolean;
  onSendLove: (kind: import('../../lib/prefs').LoveKind, count: number) => void;
  onOpenProfile: () => void;
};

export default function ChatScreen({ chat, fx, avatarRef, avatarHidden, onSendLove, onOpenProfile }: Props) {
  const prefs = usePrefs();
  const [menu, setMenu] = useState<Msg | null>(null);
  const [reply, setReply] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [viewer, setViewer] = useState<number | null>(null);

  const partnerName = chat.partner?.display_name || 'Собеседник';
  const authorOf = (m: Msg) => (m.sender_id === chat.me ? 'Вы' : partnerName);
  const status = chat.partnerOnline ? 'в сети' : 'не в сети';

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
    <div className="chat">
      <Wall wall={prefs.wall} />
      <header className="chat__top">
        <button className="chat__who" onClick={onOpenProfile} aria-label={'Профиль: ' + partnerName}>
          <span ref={avatarRef} className={avatarHidden ? 'chat__avatar hidden' : 'chat__avatar'}>
            <Avatar profile={chat.partner} size={48} online={chat.partnerOnline} />
          </span>
          <span className="chat__names">
            <b>{partnerName}</b>
            <small className={chat.partnerOnline ? 'on' : ''}>{status}</small>
          </span>
        </button>
        <LoveButton kind={prefs.loveKind} onKind={(loveKind) => setPrefs({ loveKind })} fx={fx} onSend={onSendLove} />
      </header>

      {chat.loadError && <div className="chat__banner">{chat.loadError}</div>}

      <div className="chat__body">
        <MessageList
          messages={chat.messages}
          me={chat.me}
          partner={chat.partner}
          partnerReadAt={chat.partnerReadAt}
          hasMore={chat.hasMore}
          loading={chat.loading}
          loadMore={chat.loadMore}
          onMenu={setMenu}
          onReact={chat.react}
          onRetry={chat.retry}
          onDiscard={chat.discard}
          onOpenMedia={openMedia}
        />
      </div>

      <Composer
        replyName={reply ? authorOf(reply) : null}
        replyText={reply ? snippet(reply) : null}
        editing={!!editing}
        editText={editing ? editing.body : null}
        onSend={(text) => {
          chat.send(text, reply?.id ?? null);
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
        notify={chat.notify}
      />

      {menu && (
        <MessageMenu
          msg={menu}
          me={chat.me}
          onClose={() => setMenu(null)}
          onReact={(e) => void chat.react(menu.id, e)}
          onReply={() => {
            setReply(menu);
            setEditing(null);
            setMenu(null);
          }}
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

      {viewer !== null && gallery[viewer] && (
        <Viewer items={gallery} index={viewer} onIndex={setViewer} onClose={() => setViewer(null)} />
      )}
    </div>
  );
}
