import { useEffect, useState } from 'react';
import type { Profile } from '../chat/types';
import { PALETTES, PALETTE_IDS, setPrefs, usePrefs } from '../../lib/prefs';
import type { PaletteId, ThemePref } from '../../lib/prefs';
import { Card, Row, Segmented, Swatches, Switch } from '../../ui/controls';
import Icon from '../../ui/Icon';
import './settings.css';

type Props = {
  shown: boolean;
  mine: Profile | null;
  email: string;
  onBack: () => void;
  onSaveProfile: (patch: { display_name?: string; status?: string }) => Promise<boolean>;
  onSignOut: () => void;
};

export default function SettingsScreen({ shown, mine, email, onBack, onSaveProfile, onSignOut }: Props) {
  const prefs = usePrefs();
  const [name, setName] = useState(mine?.display_name ?? '');
  const [status, setStatus] = useState(mine?.status ?? '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setName(mine?.display_name ?? '');
    setStatus(mine?.status ?? '');
  }, [mine?.display_name, mine?.status]);

  const dirty = name.trim() !== (mine?.display_name ?? '') || status.trim() !== (mine?.status ?? '');

  const save = async () => {
    if (!name.trim()) return;
    setSaving(true);
    const ok = await onSaveProfile({ display_name: name.trim(), status: status.trim() });
    setSaving(false);
    setSaved(ok);
    if (ok) window.setTimeout(() => setSaved(false), 1800);
  };

  const myColors = [
    { value: 'accent' as const, color: 'var(--accent)', label: 'Как основной цвет', ring: true },
    ...PALETTE_IDS.map((id) => ({ value: id as PaletteId | 'accent', color: PALETTES[id].light, label: PALETTES[id].label }))
  ];
  const themColors = [
    { value: 'neutral' as const, color: 'var(--c-incoming)', label: 'Нейтральный', ring: true },
    ...PALETTE_IDS.map((id) => ({ value: id as PaletteId | 'neutral', color: PALETTES[id].light, label: PALETTES[id].label }))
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
              { value: 'system', label: 'Как в системе', icon: 'system' }
            ]}
          />
          <Row label="Меньше анимации">
            <Switch
              label="Меньше анимации"
              checked={prefs.motion === 'reduced'}
              onChange={(v) => setPrefs({ motion: v ? 'reduced' : 'full' })}
            />
          </Row>
        </Card>

        <Card title="Цвета чата">
          <div className="preview">
            <div className="msg msg--them msg--single">
              <div className="bub"><p className="bub__text">Ты уже дома?<span className="bub__meta"><time>21:14</time></span></p></div>
            </div>
            <div className="msg msg--me msg--single">
              <div className="bub"><p className="bub__text">Да!<span className="bub__meta"><time>21:15</time></span></p></div>
            </div>
          </div>
          <div className="group">
            <span className="group__label">Основной цвет</span>
            <Swatches<PaletteId>
              value={prefs.palette}
              onChange={(palette) => setPrefs({ palette })}
              options={PALETTE_IDS.map((id) => ({ value: id, color: PALETTES[id].light, label: PALETTES[id].label }))}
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

        <button className="btn quiet" onClick={onSignOut}>
          <Icon name="logout" size={18} />
          Выйти из аккаунта
        </button>
        <p className="settings__ver">Duo 0.2</p>
      </div>
    </div>
  );
}
