import { useState } from 'react';
import type { Msg } from './types';
import Icon from '../../ui/Icon';
import './menu.css';

const EMOJIS = ['❤️', '😂', '😮', '🥺', '🔥', '👍', '👅'];

type Props = {
  msg: Msg;
  me: string;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onCopy: () => void;
  onEdit: () => void;
  onDelete: () => void;
};

export default function MessageMenu(p: Props) {
  const { msg } = p;
  const mine = msg.sender_id === p.me;
  const deleted = !!msg.deleted_at;
  const myReaction = msg.reactions.find((r) => r.user_id === p.me)?.emoji;
  const [confirm, setConfirm] = useState(false);

  return (
    <div className="menu" onPointerDown={p.onClose}>
      <div className="menu__sheet" onPointerDown={(e) => e.stopPropagation()} role="dialog" aria-label="Действия с сообщением">
        {!deleted && (
          <div className="menu__emojis">
            {EMOJIS.map((e) => (
              <button
                key={e}
                className={e === myReaction ? 'on' : ''}
                onClick={() => {
                  p.onReact(e);
                  p.onClose();
                }}
              >
                {e}
              </button>
            ))}
          </div>
        )}
        <div className="menu__list">
          {!deleted && (
            <button onClick={p.onReply}>
              <Icon name="reply" size={20} />
              Ответить
            </button>
          )}
          {!deleted && msg.type === 'text' && (
            <button onClick={p.onCopy}>
              <Icon name="copy" size={20} />
              Копировать
            </button>
          )}
          {mine && !deleted && msg.type === 'text' && (
            <button onClick={p.onEdit}>
              <Icon name="edit" size={20} />
              Изменить
            </button>
          )}
          {mine && !deleted && (
            <button
              className="danger"
              onClick={() => {
                if (confirm) {
                  p.onDelete();
                  p.onClose();
                } else setConfirm(true);
              }}
            >
              <Icon name="trash" size={20} />
              {confirm ? 'Точно удалить?' : 'Удалить'}
            </button>
          )}
        </div>
        <button className="menu__cancel" onClick={p.onClose}>
          Закрыть
        </button>
      </div>
    </div>
  );
}
