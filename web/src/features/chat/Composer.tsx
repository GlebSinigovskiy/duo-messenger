import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import Icon from '../../ui/Icon';
import './composer.css';

type Props = {
  replyName: string | null;
  replyText: string | null;
  editing: boolean;
  editText: string | null;
  onSend: (text: string) => void;
  onSaveEdit: (text: string) => void;
  onCancelContext: () => void;
};

export default function Composer(p: Props) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);
  const coarse = useRef(window.matchMedia('(pointer: coarse)').matches);

  // Вошли в режим правки: подставляем текст сообщения
  useEffect(() => {
    if (p.editing && p.editText !== null) {
      setText(p.editText);
      ref.current?.focus();
    }
  }, [p.editing, p.editText]);

  useEffect(() => {
    if (p.replyName) ref.current?.focus();
  }, [p.replyName]);

  // Поле растёт вместе с текстом (до пяти строк)
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 132) + 'px';
  }, [text]);

  const can = text.trim().length > 0;

  const submit = () => {
    if (!can) return;
    if (p.editing) p.onSaveEdit(text);
    else p.onSend(text);
    setText('');
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !coarse.current) {
      e.preventDefault();
      submit();
    }
  };

  const ctx = p.editing ? 'Изменение сообщения' : p.replyName;
  const ctxText = p.editing ? p.editText : p.replyText;

  return (
    <div className="composer">
      {ctx && (
        <div className="composer__ctx">
          <span className="composer__bar" />
          <div>
            <b>{p.editing ? ctx : 'Ответ: ' + ctx}</b>
            <span>{ctxText}</span>
          </div>
          <button
            aria-label="Отменить"
            onClick={() => {
              p.onCancelContext();
              if (p.editing) setText('');
            }}
          >
            <Icon name="close" size={18} />
          </button>
        </div>
      )}
      <div className="composer__row">
        <textarea
          ref={ref}
          rows={1}
          value={text}
          placeholder="Сообщение…"
          enterKeyHint="send"
          autoCapitalize="sentences"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
        />
        <button
          className={can ? 'composer__send in' : 'composer__send'}
          aria-label={p.editing ? 'Сохранить' : 'Отправить'}
          tabIndex={can ? 0 : -1}
          onPointerDown={(e) => e.preventDefault()}
          onClick={submit}
        >
          <Icon name={p.editing ? 'check' : 'send'} size={22} />
        </button>
      </div>
    </div>
  );
}
