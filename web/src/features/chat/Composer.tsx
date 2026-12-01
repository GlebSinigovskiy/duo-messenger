import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import Icon from '../../ui/Icon';
import { haptic } from '../../lib/haptics';
import type { IconName } from '../../ui/Icon';
import CircleStage from './CircleStage';
import { FxIcon } from '../fx/FxLayer';
import type { FxKind } from '../fx/FxLayer';
import type { MediaJobInput } from './types';
import { MAX_UPLOAD, baseMime, extFor, fmtDur, processImage, videoInfo } from '../../lib/media';
import { mediaErrorText, openCamera, startVoice } from '../../lib/recorders';
import type { Camera, Rec } from '../../lib/recorders';
import './composer.css';

type Props = {
  replyId: string | null;
  replyName: string | null;
  replyText: string | null;
  editing: boolean;
  editText: string | null;
  onSend: (text: string, effect?: string | null) => void;
  onTyping: () => void;
  onOpenStickers: () => void;
  onSaveEdit: (text: string) => void;
  onCancelContext: () => void;
  onSendMedia: (job: MediaJobInput) => void;
  notify: (t: string) => void;
};

type RecUi = { type: 'voice' | 'circle'; phase: 'holding' | 'locked'; ms: number; level: number; dx: number; lock: number; cancelling: boolean; finished?: boolean };
type Mode = 'voice' | 'circle';

// Эффекты сообщений. Само сообщение остаётся обычным, эффект - дополнительная анимация у получателя.
const EFFECTS: { id: string; label: string; kind: FxKind }[] = [
  { id: 'heart', label: 'Сердечки', kind: 'heart' },
  { id: 'kiss', label: 'Поцелуи', kind: 'kiss' },
  { id: 'sparkles', label: 'Блёстки', kind: 'sparkle' },
  { id: 'confetti', label: 'Конфетти', kind: 'confetti' }
];

// Приложение лишь предлагает эффект, а отправляет его только после нажатия
function suggestEffect(t: string): string | null {
  if (/люблю|любим|обожаю|скучаю|❤|💕|😍|🥰|i love you/i.test(t)) return 'heart';
  if (/целую|чмок|поцел|😘|kiss/i.test(t)) return 'kiss';
  if (/поздравля|с днём рождения|с днем рождения|ура+(?![а-яё])|congrat|🎉/i.test(t)) return 'confetti';
  if (/красив|прекрасн|волшебн|✨/i.test(t)) return 'sparkles';
  return null;
}

const MAX_VOICE = 300000;
const MAX_CIRCLE = 60000;
const QUICK_EMOJI = (
  '😀 😄 😅 😂 🤣 🥹 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😚 😋 😜 🤪 🤭 🫣 🤔 😏 😎 ' +
  '😐 🥺 😢 😭 😤 😳 😴 🥱 🤗 🫶 ❤️ 🩷 💕 💓 💖 💘 💗 💞 💝 💔 ❤️‍🔥 ' +
  '🤍 🖤 💙 💜 🤎 💚 💛 🧡 💋 🫂 👍 👋 🙌 👏 ✌️ ✨ 🎉 🔥 ⭐ 🌙 🌞 ' +
  '🌸 🌷 🌹 🥀 🍓 🍒 🍫 ☕ 🐱 🐶 🐻 🐼 🐰 🦊 🦋 🎀 💌 🫠'
).split(' ');

export default function Composer(p: Props) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem('duo:micmode') === 'circle' ? 'circle' : 'voice'));
  const [menu, setMenu] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const emojiCaret = useRef<number | null>(null);
  const emojiTouchHandled = useRef(false);
  const [rec, setRec] = useState<RecUi | null>(null);
  const [cam, setCam] = useState<Camera | null>(null);
  const [levels, setLevels] = useState<number[]>([]);
  const [dismissed, setDismissed] = useState('');
  const [effMenu, setEffMenu] = useState(false);
  const sendHold = useRef({ timer: 0, long: false });

  const ta = useRef<HTMLTextAreaElement>(null);
  const coarse = useRef(window.matchMedia('(pointer: coarse)').matches);
  const recRef = useRef<RecUi | null>(null);
  const voice = useRef<Rec | null>(null);
  const camera = useRef<Camera | null>(null);
  const cameraRequest = useRef(0);
  const camRec = useRef<Rec | null>(null);
  const g = useRef({ x: 0, y: 0, timer: 0, started: false, held: false, locked: false, cancel: false, suppress: false });
  const inputs = {
    gallery: useRef<HTMLInputElement>(null),
    shot: useRef<HTMLInputElement>(null),
    video: useRef<HTMLInputElement>(null),
    file: useRef<HTMLInputElement>(null)
  };

  const update = (fn: (r: RecUi) => RecUi) => {
    if (!recRef.current) return;
    const next = fn(recRef.current);
    recRef.current = next;
    setRec(next);
  };
  const clearRec = () => {
    recRef.current = null;
    setRec(null);
    setLevels([]);
  };

  useEffect(() => {
    if (p.editing && p.editText !== null) {
      setText(p.editText);
      ta.current?.focus();
    }
  }, [p.editing, p.editText]);

  useEffect(() => {
    if (p.replyId) ta.current?.focus();
  }, [p.replyId]);

  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    if (emojiCaret.current !== null) {
      el.setSelectionRange(emojiCaret.current, emojiCaret.current);
      emojiCaret.current = null;
    }
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 132) + 'px';
  }, [text]);

  function insertEmoji(emoji: string) {
    const input = ta.current;
    if (!input) return;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const next = text.slice(0, start) + emoji + text.slice(end);
    const caret = start + emoji.length;
    if (next === text) input.setSelectionRange(caret, caret);
    else {
      emojiCaret.current = caret;
      setText(next);
    }
    p.onTyping();
  }

  function toggleEmoji() {
    setEmojiOpen((open) => !open);
    setMenu(false);
    setEffMenu(false);
  }

  useEffect(
    () => () => {
      cameraRequest.current++;
      voice.current?.cancel();
      camRec.current?.cancel();
      camera.current?.close();
    },
    []
  );

  const can = text.trim().length > 0;
  const recording = !!rec;

  const suggestion = !p.editing && !recording && text.trim().length >= 3 && text !== dismissed ? suggestEffect(text) : null;

  const submit = (effect: string | null = null) => {
    if (!can) return;
    setEmojiOpen(false);
    if (p.editing) p.onSaveEdit(text);
    else p.onSend(text, effect);
    setText('');
    setEffMenu(false);
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !coarse.current) {
      e.preventDefault();
      submit();
    }
  };

  // ---------- Вложения ----------
  const handleFiles = async (files: FileList | null, kind: 'image' | 'video' | 'file') => {
    if (!files) return;
    setMenu(false);
    for (const f of Array.from(files).slice(0, 10)) {
      try {
        if (f.size > MAX_UPLOAD) {
          p.notify('«' + f.name + '» больше 50 МБ');
          continue;
        }
        if (kind === 'image') {
          const r = await processImage(f);
          p.onSendMedia({
            kind: 'image',
            blob: r.blob,
            thumb: r.thumb,
            meta: { w: r.width, h: r.height, mime: 'image/jpeg', size: r.blob.size, name: f.name },
            fileName: 'photo.jpg'
          });
        } else if (kind === 'video') {
          const info = await videoInfo(f);
          p.onSendMedia({
            kind: 'video',
            blob: f,
            thumb: info.poster,
            meta: { w: info.width, h: info.height, duration: info.duration, mime: baseMime(f.type) || 'video/mp4', size: f.size, name: f.name },
            fileName: f.name
          });
        } else {
          p.onSendMedia({
            kind: 'file',
            blob: f,
            thumb: null,
            meta: { name: f.name, size: f.size, mime: baseMime(f.type) },
            fileName: f.name
          });
        }
      } catch {
        p.notify('Не удалось обработать «' + f.name + '»');
      }
    }
    Object.values(inputs).forEach((r) => {
      if (r.current) r.current.value = '';
    });
  };

  // ---------- Запись ----------
  const toggleMode = () => {
    const next: Mode = mode === 'voice' ? 'circle' : 'voice';
    setMode(next);
    localStorage.setItem('duo:micmode', next);
    haptic(10);
  };

  const closeCamera = () => {
    cameraRequest.current++;
    camera.current?.close();
    camera.current = null;
    camRec.current = null;
    setCam(null);
  };

  const acquireCamera = async (facing: Camera['facing']) => {
    closeCamera();
    const request = cameraRequest.current;
    try {
      const current = await openCamera(facing);
      if (cameraRequest.current !== request) {
        current.close();
        return null;
      }
      camera.current = current;
      setCam(current);
      return current;
    } catch (error) {
      if (cameraRequest.current !== request) return null;
      throw error;
    }
  };

  const recordCircle = async (current: Camera) => {
    const ctl = await current.record((ms) => {
      if (camera.current === current) update((r) => ({ ...r, ms }));
    }, MAX_CIRCLE);
    if (camera.current !== current) {
      void ctl.finished.catch(() => undefined);
      ctl.cancel();
      return;
    }
    camRec.current = ctl;
    void ctl.finished.then(() => {
      if (camRec.current === ctl) update((r) => ({ ...r, finished: true, phase: 'locked', cancelling: false }));
    }, () => {
      if (camRec.current !== ctl) return;
      closeCamera();
      clearRec();
      p.notify('Запись кружка прервалась. Попробуйте ещё раз');
    });
  };

  const beginHold = async () => {
    const s = g.current;
    s.started = true;
    const type = mode;
    const next: RecUi = { type, phase: 'holding', ms: 0, level: 0, dx: 0, lock: 0, cancelling: false };
    recRef.current = next;
    setRec(next);
    try {
      if (type === 'voice') {
        voice.current = await startVoice(
          (ms) => update((r) => ({ ...r, ms })),
          (level) => {
            update((r) => ({ ...r, level }));
            setLevels((a) => [...a.slice(-39), level]);
          },
          MAX_VOICE
        );
      } else {
        const c = await acquireCamera('user');
        if (!c) return;
        await recordCircle(c);
      }
    } catch (err) {
      if (type === 'circle' && (err as { name?: string })?.name === 'AbortError') return;
      s.started = false;
      closeCamera();
      clearRec();
      p.notify(mediaErrorText(err));
      return;
    }
    // отпустили палец, пока шёл запрос разрешения: запись остаётся включённой
    if (!s.held && !s.locked) {
      s.locked = true;
      update((r) => ({ ...r, phase: 'locked' }));
    }
  };

  const stopAndSend = async (send: boolean) => {
    const cur = recRef.current;
    if (!cur) return;
    const ctl = cur.type === 'voice' ? voice.current : camRec.current;
    const activeCamera = camera.current;
    voice.current = null;
    camRec.current = null;
    clearRec();
    if (!ctl) {
      closeCamera();
      return;
    }
    if (!send) {
      ctl.cancel();
      closeCamera();
      return;
    }
    try {
      const recording = ctl.stop();
      if (activeCamera) setCam(null);
      const res = await recording;
      if (activeCamera && camera.current === activeCamera) closeCamera();
      if (res.duration < 0.9) {
        p.notify('Слишком короткая запись');
        return;
      }
      if (cur.type === 'voice') {
        p.onSendMedia({
          kind: 'voice',
          blob: res.blob,
          thumb: null,
          meta: { duration: res.duration, wave: res.wave, mime: baseMime(res.mime), size: res.blob.size },
          fileName: 'voice.' + extFor(res.mime)
        });
      } else {
        const info = await videoInfo(res.blob, true);
        p.onSendMedia({
          kind: 'circle',
          blob: res.blob,
          thumb: info.poster,
          meta: { duration: Math.min(MAX_CIRCLE / 1000, info.duration || res.duration), w: info.width, h: info.height, mime: baseMime(res.mime), size: res.blob.size },
          fileName: 'circle.' + extFor(res.mime)
        });
      }
    } catch {
      if (activeCamera && camera.current === activeCamera) closeCamera();
      p.notify('Не удалось сохранить запись');
    }
  };

  const onMicDown = (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const s = g.current;
    s.x = e.clientX;
    s.y = e.clientY;
    s.held = true;
    s.started = false;
    s.cancel = false;
    s.suppress = false;
    if (recRef.current?.phase === 'locked') return; // в зафиксированном режиме кнопка отправляет
    s.locked = false;
    s.timer = window.setTimeout(() => void beginHold(), 230);
  };

  const onMicMove = (e: PointerEvent<HTMLButtonElement>) => {
    const s = g.current;
    if (!s.started || s.locked) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    s.cancel = dx < -90;
    update((r) => ({ ...r, dx: Math.min(0, dx), lock: Math.min(1, Math.max(0, -dy / 80)), cancelling: s.cancel }));
    if (dy < -80) {
      s.locked = true;
      s.cancel = false;
      haptic(15);
      update((r) => ({ ...r, phase: 'locked', dx: 0, lock: 1, cancelling: false }));
    }
  };

  const onMicUp = () => {
    const s = g.current;
    s.held = false;
    window.clearTimeout(s.timer);
    if (recRef.current?.phase === 'locked' && !s.started) {
      void stopAndSend(true); // повторное нажатие в зафиксированном режиме = отправить
      return;
    }
    if (!s.started) {
      toggleMode(); // короткое нажатие меняет микрофон на камеру и обратно
      return;
    }
    if (s.locked) return;
    if (recRef.current?.type === 'circle' && !camRec.current && !s.cancel) {
      s.locked = true;
      update((r) => ({ ...r, phase: 'locked' }));
      return;
    }
    void stopAndSend(!s.cancel);
  };

  // «+» → «Видеокружок»: сначала предпросмотр с выбором камеры, потом запись
  const openCircleReady = async (facing: 'user' | 'environment' = 'user') => {
    setMenu(false);
    try {
      await acquireCamera(facing);
    } catch (err) {
      closeCamera();
      p.notify(mediaErrorText(err));
    }
  };

  const startReadyRecording = async () => {
    const c = camera.current;
    if (!c || recRef.current) return;
    const next: RecUi = { type: 'circle', phase: 'locked', ms: 0, level: 0, dx: 0, lock: 1, cancelling: false };
    recRef.current = next;
    setRec(next);
    try {
      await recordCircle(c);
    } catch (err) {
      if (camera.current !== c) return;
      closeCamera();
      clearRec();
      p.notify(mediaErrorText(err));
    }
  };

  const ctx = p.editing ? 'Изменение сообщения' : p.replyName;
  const ctxText = p.editing ? p.editText : p.replyText;

  const attach: { icon: IconName; label: string; run: () => void }[] = [
    { icon: 'sticker', label: 'Стикеры', run: () => { setMenu(false); p.onOpenStickers(); } },
    { icon: 'image', label: 'Фото из галереи', run: () => inputs.gallery.current?.click() },
    { icon: 'camera', label: 'Сделать фото', run: () => inputs.shot.current?.click() },
    { icon: 'video', label: 'Видео из галереи', run: () => inputs.video.current?.click() },
    { icon: 'circle', label: 'Видеокружок', run: () => void openCircleReady() },
    { icon: 'file', label: 'Файл', run: () => inputs.file.current?.click() }
  ];

  return (
    <div className="composer">
      {cam && (
        <CircleStage
          preview={cam.preview}
          mirrored={cam.facing === 'user'}
          phase={rec?.phase ?? 'ready'}
          ms={rec?.ms ?? 0}
          maxMs={MAX_CIRCLE}
          cancelling={!!rec?.cancelling}
          finished={!!rec?.finished}
          onFlip={() => void openCircleReady(cam.facing === 'user' ? 'environment' : 'user')}
          onRecord={() => void startReadyRecording()}
          onSend={() => void stopAndSend(true)}
          onCancel={() => {
            if (recRef.current) void stopAndSend(false);
            else closeCamera();
          }}
        />
      )}

      {ctx && !recording && (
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

      {menu && (
        <>
          <div className="composer__backdrop" onClick={() => setMenu(false)} />
          <div className="attach" role="menu">
            {attach.map((a, i) => (
              <button key={a.label} role="menuitem" style={{ animationDelay: i * 30 + 'ms' }} onClick={a.run}>
                <span className="attach__ico"><Icon name={a.icon} size={20} /></span>
                {a.label}
              </button>
            ))}
          </div>
        </>
      )}

      {suggestion && (
        <div className="fxchip" role="status">
          <FxIcon kind={EFFECTS.find((e) => e.id === suggestion)!.kind} />
          <span>Добавить эффект «{EFFECTS.find((e) => e.id === suggestion)!.label}»?</span>
          <button className="go" onClick={() => submit(suggestion)}>Отправить</button>
          <button onClick={() => setDismissed(text)} aria-label="Не нужно"><Icon name="close" size={16} /></button>
        </div>
      )}

      {effMenu && (
        <>
          <div className="composer__backdrop" onPointerDown={() => setEffMenu(false)} />
          <div className="effmenu" role="menu">
            {EFFECTS.map((e) => (
              <button key={e.id} role="menuitem" onClick={() => submit(e.id)}>
                <FxIcon kind={e.kind} />
                {e.label}
              </button>
            ))}
            <button role="menuitem" className="plain" onClick={() => submit(null)}>Без эффекта</button>
          </div>
        </>
      )}

      {emojiOpen && !recording && (
        <div className="composer__emoji-grid" id="composer-emoji" role="group" aria-label="Эмодзи">
          {QUICK_EMOJI.map((emoji) => (
            <button key={emoji} type="button" onPointerDown={(event) => event.preventDefault()} onClick={() => insertEmoji(emoji)}>
              {emoji}
            </button>
          ))}
        </div>
      )}

      <div className={recording ? 'composer__row recording' : 'composer__row'}>
        <button
          className={menu ? 'composer__plus open' : 'composer__plus'}
          aria-label="Вложения"
          onClick={() => { setMenu((v) => !v); setEmojiOpen(false); }}
          disabled={recording}
        >
          <Icon name="plus" size={24} />
        </button>

        <div className="composer__field">
          <textarea
            ref={ta}
            rows={1}
            value={text}
            placeholder="Сообщение…"
            enterKeyHint="send"
            autoCapitalize="sentences"
            onChange={(e) => {
              setText(e.target.value);
              if (e.target.value) p.onTyping();
            }}
            onKeyDown={onKey}
          />
          {!recording && (
            <button
              type="button"
              className="composer__emoji-toggle"
              aria-label="Эмодзи"
              aria-expanded={emojiOpen}
              aria-controls={emojiOpen ? 'composer-emoji' : undefined}
              onPointerDown={() => { emojiTouchHandled.current = false; }}
              onPointerUp={(event) => {
                if (event.pointerType !== 'touch' || !event.isPrimary) return;
                const bounds = event.currentTarget.getBoundingClientRect();
                if (event.clientX < bounds.left || event.clientX > bounds.right ||
                  event.clientY < bounds.top || event.clientY > bounds.bottom) return;
                emojiTouchHandled.current = true;
                toggleEmoji();
              }}
              onClick={(event) => {
                if (!emojiTouchHandled.current || event.detail === 0) toggleEmoji();
              }}
            >
              <Icon name="smile" size={21} />
            </button>
          )}
          {rec && (
            <div className={rec.cancelling ? 'recbar cancelling' : 'recbar'}>
              {rec.phase === 'locked' && (
                <button className="recbar__trash" onClick={() => void stopAndSend(false)} aria-label="Удалить запись">
                  <Icon name="trash" size={20} />
                </button>
              )}
              <span className="recbar__time"><i />{fmtDur(rec.ms / 1000)}</span>
              {rec.type === 'voice' ? (
                <span className="recbar__wave" aria-hidden="true">
                  {Array.from({ length: 28 }, (_, i) => {
                    const v = levels[levels.length - 28 + i] ?? 0;
                    return <i key={i} style={{ height: 14 + v * 86 + '%' }} />;
                  })}
                </span>
              ) : (
                <span className="recbar__txt">Видеосообщение</span>
              )}
              {rec.phase === 'holding' && (
                <span className="recbar__hint" style={{ transform: `translateX(${rec.dx}px)` }}>
                  {rec.cancelling ? 'Отпустите: отмена' : '← отмена'}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="composer__act">
          <button
            className={can ? 'composer__send in' : 'composer__send'}
            aria-label={p.editing ? 'Сохранить' : 'Отправить'}
            tabIndex={can ? 0 : -1}
            onPointerDown={(e) => {
              e.preventDefault();
              if (p.editing) return;
              sendHold.current.long = false;
              window.clearTimeout(sendHold.current.timer);
              sendHold.current.timer = window.setTimeout(() => {
                sendHold.current.long = true;
                setEffMenu(true);
                haptic(12);
              }, 450);
            }}
            onPointerUp={() => window.clearTimeout(sendHold.current.timer)}
            onPointerLeave={() => window.clearTimeout(sendHold.current.timer)}
            onContextMenu={(e) => e.preventDefault()}
            onClick={() => {
              if (sendHold.current.long) {
                sendHold.current.long = false;
                return;
              }
              submit();
            }}
          >
            <Icon name={p.editing ? 'check' : 'send'} size={22} />
          </button>

          <button
            className={`composer__mic${can ? ' hide' : ''}${recording ? ' rec' : ''}${rec?.phase === 'locked' ? ' locked' : ''}`}
            aria-label={mode === 'voice' ? 'Голосовое сообщение: зажмите' : 'Видеосообщение: зажмите'}
            onPointerDown={onMicDown}
            onPointerMove={onMicMove}
            onPointerUp={onMicUp}
            onPointerCancel={() => {
              g.current.held = false;
              window.clearTimeout(g.current.timer);
              void stopAndSend(false);
            }}
            onContextMenu={(e) => e.preventDefault()}
            style={rec?.phase === 'holding' ? { transform: `scale(1.35) translateY(${-rec.lock * 36}px)` } : undefined}
          >
            {rec?.phase === 'locked' ? <Icon name="send" size={22} /> : <Icon name={mode === 'voice' ? 'mic' : 'video'} size={22} />}
            {rec?.phase === 'holding' && (
              <span className="lockhint" style={{ opacity: 0.4 + rec.lock * 0.6 }}><Icon name="lock" size={16} /></span>
            )}
          </button>
        </div>
      </div>

      <input ref={inputs.gallery} type="file" accept="image/*" multiple hidden onChange={(e) => void handleFiles(e.target.files, 'image')} />
      <input ref={inputs.shot} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void handleFiles(e.target.files, 'image')} />
      <input ref={inputs.video} type="file" accept="video/*" hidden onChange={(e) => void handleFiles(e.target.files, 'video')} />
      <input ref={inputs.file} type="file" multiple hidden onChange={(e) => void handleFiles(e.target.files, 'file')} />
    </div>
  );
}
