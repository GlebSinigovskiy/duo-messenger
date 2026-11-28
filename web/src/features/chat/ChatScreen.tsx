import { useState } from 'react';
import type { useChat } from './useChat';
import type { Msg } from './types';
import MessageList from './MessageList';
import MessageMenu from './MessageMenu';
import Composer from './Composer';
import Avatar from '../../ui/Avatar';
import './chat.css';

type Chat = ReturnType<typeof useChat>;

export default function ChatScreen({ chat, onOpenProfile }: { chat: Chat; onOpenProfile: () => void }) {
  const [menu, setMenu] = useState<Msg | null>(null);
  const [reply, setReply] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);

  const partnerName = chat.partner?.display_name || 'Собеседник';
  const authorOf = (m: Msg) => (m.sender_id === chat.me ? 'Вы' : partnerName);
  const status = chat.partnerOnline ? 'в сети' : 'не в сети';

  const copy = async (m: Msg) => {
    try {
      await navigator.clipboard.writeText(m.body ?? '');
      chat.notify('Скопировано');
    } catch {
      chat.notify('Не удалось скопировать');
    }
  };

  return (
    <div className="chat">
      <header className="chat__top">
        <button className="chat__who" onClick={onOpenProfile} aria-label={'Профиль: ' + partnerName}>
          <Avatar profile={chat.partner} size={46} online={chat.partnerOnline} />
          <span className="chat__names">
            <b>{partnerName}</b>
            <small className={chat.partnerOnline ? 'on' : ''}>{status}</small>
          </span>
        </button>
      </header>

      {chat.loadError && <div className="chat__banner">{chat.loadError}</div>}

      <div className="chat__body">
        <svg className="chat__deco" viewBox="0 0 400 800" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
          <path className="deco-ink" d="M400 330c-52-6-96 30-96 86s44 92 96 86z" />
          <path className="deco-line" d="M300 70c-58 30-96 96-60 150s112 40 160-8" />
          <path className="deco-line" d="M20 520c40-52 120-60 150-8s-10 120-80 118" />
          <circle className="deco-dot" cx="372" cy="150" r="7" />
        </svg>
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
        />
      </div>

      <Composer
        replyName={reply ? authorOf(reply) : null}
        replyText={reply ? (reply.deleted_at ? 'Сообщение удалено' : reply.body) : null}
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
    </div>
  );
}
