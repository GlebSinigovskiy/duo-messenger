import { useEffect, useRef, useState } from 'react';
import type { Profile } from '../chat/types';
import { PALETTES, PALETTE_IDS, setPrefs, setWall, usePrefs } from '../../lib/prefs';
import type { PaletteId, ThemePref } from '../../lib/prefs';
import { WALLPAPERS } from '../../lib/wallpapers';
import { idbSet } from '../../lib/idb';
import { processSquare, processWallpaper } from '../../lib/media';
import { Card, Row, Segmented, Swatches, Switch } from '../../ui/controls';
import Avatar from '../../ui/Avatar';
import Wall from '../../ui/Wall';
import StorageCard from './StorageCard';
import Icon from '../../ui/Icon';
import { disablePush, enablePush, pushState } from '../../lib/push';
import type { PushState } from '../../lib/push';
import './settings.css';

type Props = {
  shown: boolean;
  mine: Profile | null;
  email: string;
  userId: string;
  notify: (t: string) => void;
  onBack: () => void;
  onSaveProfile: (patch: { display_name?: string; status?: string }) => Promise<boolean>;
  onSetAvatar: (blob: Blob) => Promise<boolean>;
  onSignOut: () => void;
};

export default function SettingsScreen({ shown, mine, email, notify, onBack, onSaveProfile, onSetAvatar, onSignOut }: Props) {
  const prefs = usePrefs();
  const [name, setName] = useState(mine?.display_name ?? '');
  const [status, setStatus] = useState(mine?.status ?? '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [localAvatar, setLocalAvatar] = useState<string | null>(null);
  const [push, setPush] = useState<PushState | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const avatarInput = useRef<HTMLInputElement>(null);
  const wallInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setName(mine?.display_name ?? '');
    setStatus(mine?.status ?? '');
  }, [mine?.display_name, mine?.status]);

  useEffect(() => () => {
    if (localAvatar) URL.revokeObjectURL(localAvatar);
  }, [localAvatar]);

  useEffect(() => {
    void pushState().then(setPush);
  }, []);

  const togglePush = async (on: boolean) => {
    setPushBusy(true);
    if (on) {
      const r = await enablePush();
      if (r === 'ok') notify('Уведомления включены');
      else if (r === 'denied') notify('Разрешите уведомления в настройках браузера или сайта');
      else notify('Не удалось включить уведомления');
    } else {
      await disablePush();
      notify('Уведомления выключены');
    }
    setPush(await pushState());
    setPushBusy(false);
  };

  const pushHint: Record<PushState, string> = {
    on: 'Сообщения и любовь придут уведомлением, даже когда приложение закрыто.',
    off: 'Включите, чтобы получать уведомления о новых сообщениях.',
    denied: 'Уведомления запрещены. Разрешите их в настройках сайта в браузере и вернитесь сюда.',
    unsupported: 'Этот браузер не поддерживает уведомления.',
    nokey: 'Не задан ключ уведомлений при сборке приложения.',
    'ios-install': 'На iPhone добавьте приложение на экран «Домой» («Поделиться» → «На экран Домой») и откройте его оттуда.'
  };

  const dirty = name.trim() !== (mine?.display_name ?? '') || status.trim() !== (mine?.status ?? '');

  const save = async () => {
    if (!name.trim()) return;
    setSaving(true);
    const ok = await onSaveProfile({ display_name: name.trim(), status: status.trim() });
    setSaving(false);
    setSaved(ok);
    if (ok) window.setTimeout(() => setSaved(false), 1800);
  };

  const pickAvatar = async (f: File | undefined) => {
    if (!f) return;
    setAvatarBusy(true);
    try {
      const blob = await processSquare(f, 512);
      setLocalAvatar(URL.createObjectURL(blob));
      await onSetAvatar(blob);
    } catch {
      /* ошибку покажет onSetAvatar или обработка изображения */
    } finally {
      setAvatarBusy(false);
      if (avatarInput.current) avatarInput.current.value = '';
    }
  };

  const pickWall = async (f: File | undefined) => {
    if (!f) return;
    try {
      const blob = await processWallpaper(f);
      await idbSet('wallpaper', blob);
      setWall({ kind: 'custom', ver: prefs.wall.ver + 1 });
    } catch {
      /* не удалось обработать фото */
    } finally {
      if (wallInput.current) wallInput.current.value = '';
    }
  };

  const myColors = [
    { value: 'accent' as const, color: 'var(--grad)', label: 'Как основной цвет', ring: true },
    ...PALETTE_IDS.map((id) => ({
      value: id as PaletteId | 'accent',
      color: `linear-gradient(135deg, ${PALETTES[id].light}, ${PALETTES[id].light2})`,
      label: PALETTES[id].label
    }))
  ];
  const themColors = [
    { value: 'neutral' as const, color: 'var(--c-incoming)', label: 'Нейтральный', ring: true },
    ...PALETTE_IDS.map((id) => ({
      value: id as PaletteId | 'neutral',
      color: `linear-gradient(135deg, ${PALETTES[id].light}, ${PALETTES[id].light2})`,
      label: PALETTES[id].label
    }))
  ];

  return (
    <div className={shown ? 'settings in' : 'settings'}>
      <header className="settings__top">
        <button className="roundbtn" onClick={onBack} aria-label="Назад">
          <Icon name="back" />
        </button>
        <h1>Настройки</h1>
      </header>

      <div className="settings__scroll">
        <Card title="Профиль">
          <div className="avatarpick">
            <button className="avatarpick__btn" onClick={() => avatarInput.current?.click()} disabled={avatarBusy} aria-label="Сменить аватар">
              <Avatar profile={mine} size={96} localUrl={localAvatar} />
              <span className="avatarpick__cam">{avatarBusy ? <span className="mspin small" /> : <Icon name="camera" size={18} />}</span>
            </button>
            <div>
              <b>Ваш аватар</b>
              <small>Нажмите, чтобы выбрать фото</small>
            </div>
            <input ref={avatarInput} type="file" accept="image/*" hidden onChange={(e) => void pickAvatar(e.target.files?.[0])} />
          </div>
          <label className="field">
            <span>Имя</span>
            <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </label>
          <label className="field">
            <span>Статус</span>
            <input
              value={status}
              maxLength={140}
              placeholder="например, хочу обниматься"
              onChange={(e) => setStatus(e.target.value)}
              autoComplete="off"
            />
          </label>
          <button className="btn" disabled={!dirty || saving || !name.trim()} onClick={save}>
            {saving ? 'Сохраняю…' : saved ? 'Сохранено' : 'Сохранить'}
          </button>
          <p className="settings__hint">Вход выполнен как {email}</p>
        </Card>

        <Card title="Оформление">
          <Segmented<ThemePref>
            value={prefs.theme}
            onChange={(theme) => setPrefs({ theme })}
            options={[
              { value: 'light', label: 'Светлая', icon: 'sun' },
              { value: 'dark', label: 'Тёмная', icon: 'moon' },
              { value: 'system', label: 'Системная', icon: 'system' }
            ]}
          />
          <Row label="Меньше анимации">
            <Switch label="Меньше анимации" checked={prefs.motion === 'reduced'} onChange={(v) => setPrefs({ motion: v ? 'reduced' : 'full' })} />
          </Row>
        </Card>

        <Card title="Уведомления">
          <Row label="Push-уведомления">
            {pushBusy ? (
              <span className="mspin small" style={{ borderColor: 'var(--c-line)', borderTopColor: 'var(--accent)' }} />
            ) : (
              <Switch
                label="Push-уведомления"
                checked={push === 'on'}
                onChange={(v) => void togglePush(v)}
              />
            )}
          </Row>
          {push && <p className="settings__hint">{pushHint[push]}</p>}
          {/Android/.test(navigator.userAgent) && push === 'on' && (
            <p className="settings__hint">
              Для браслета включите уведомления Two в Mi Fitness. Если телефон показывает их от имени Chrome, выберите Chrome.
            </p>
          )}
        </Card>

        <Card title="Звуки и вибрация">
          <Row label="Звуки в приложении">
            <Switch label="Звуки в приложении" checked={prefs.sounds} onChange={(sounds) => setPrefs({ sounds })} />
          </Row>
          <Row label="Вибрация в приложении">
            <Switch label="Вибрация в приложении" checked={prefs.haptics} onChange={(haptics) => setPrefs({ haptics })} />
          </Row>
          <Row label="Звук уведомлений">
            <Switch label="Звук уведомлений" checked={prefs.notifSound} onChange={(notifSound) => setPrefs({ notifSound })} />
          </Row>
          <Row label="Вибрация уведомлений">
            <Switch label="Вибрация уведомлений" checked={prefs.notifVibrate} onChange={(notifVibrate) => setPrefs({ notifVibrate })} />
          </Row>
          <p className="settings__hint">На iPhone звук и вибрация уведомлений задаются в настройках iOS. Здесь настройки хранятся на этом устройстве.</p>
        </Card>

        <Card title="Фон чата">
          <div className="wallprev">
            <Wall wall={prefs.wall} />
            <div className="wallprev__msgs">
              <div className="msg msg--them msg--single"><div className="bub"><p className="bub__text">Ты уже дома?<span className="bub__meta"><time>21:14</time></span></p></div></div>
              <div className="msg msg--me msg--single"><div className="bub"><p className="bub__text">Да!<span className="bub__meta"><time>21:15</time></span></p></div></div>
            </div>
          </div>
          <div className="walls">
            <button className={prefs.wall.kind === 'none' ? 'walls__item on' : 'walls__item'} onClick={() => setWall({ kind: 'none' })} aria-label="Стандартный фон">
              <span className="walls__def" />
              <small>Стандарт</small>
            </button>
            {WALLPAPERS.map((w) => (
              <button
                key={w.id}
                className={prefs.wall.kind === 'preset' && prefs.wall.preset === w.id ? 'walls__item on' : 'walls__item'}
                onClick={() => setWall({ kind: 'preset', preset: w.id })}
                aria-label={w.label}
              >
                <span style={{ background: w.css }} />
                <small>{w.label}</small>
              </button>
            ))}
            <button className={prefs.wall.kind === 'custom' ? 'walls__item on' : 'walls__item'} onClick={() => wallInput.current?.click()} aria-label="Своё фото">
              <span className="walls__add"><Icon name="image" size={22} /></span>
              <small>Своё фото</small>
            </button>
            <input ref={wallInput} type="file" accept="image/*" hidden onChange={(e) => void pickWall(e.target.files?.[0])} />
          </div>
          <label className="range">
            <span>Размытие <b>{prefs.wall.blur}</b></span>
            <input type="range" min={0} max={24} value={prefs.wall.blur} onChange={(e) => setWall({ blur: Number(e.target.value) })} />
          </label>
          <label className="range">
            <span>Затемнение <b>{prefs.wall.dim}%</b></span>
            <input type="range" min={0} max={70} value={prefs.wall.dim} onChange={(e) => setWall({ dim: Number(e.target.value) })} />
          </label>
          <p className="settings__hint">Фон виден только на этом устройстве и только в области переписки.</p>
        </Card>

        <Card title="Цвета чата">
          <div className="group">
            <span className="group__label">Основной цвет</span>
            <Swatches<PaletteId>
              value={prefs.palette}
              onChange={(palette) => setPrefs({ palette })}
              options={PALETTE_IDS.map((id) => ({
                value: id,
                color: `linear-gradient(135deg, ${PALETTES[id].light}, ${PALETTES[id].light2})`,
                label: PALETTES[id].label
              }))}
            />
          </div>
          <div className="group">
            <span className="group__label">Мои сообщения</span>
            <Swatches<PaletteId | 'accent'> value={prefs.myBubble} onChange={(myBubble) => setPrefs({ myBubble })} options={myColors} />
          </div>
          <div className="group">
            <span className="group__label">Сообщения собеседника</span>
            <Swatches<PaletteId | 'neutral'> value={prefs.themBubble} onChange={(themBubble) => setPrefs({ themBubble })} options={themColors} />
          </div>
          <p className="settings__hint">Цвета хранятся на этом устройстве.</p>
        </Card>

        <StorageCard notify={notify} />

        <button className="btn quiet" onClick={onSignOut}>
          <Icon name="logout" size={18} />
          Выйти из аккаунта
        </button>
        <p className="settings__ver">Two 0.5</p>
      </div>
    </div>
  );
}
