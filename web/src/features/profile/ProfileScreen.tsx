import type { Profile } from '../chat/types';
import Avatar from '../../ui/Avatar';
import Icon from '../../ui/Icon';
import './profile.css';

type Props = {
  shown: boolean;
  partner: Profile | null;
  online: boolean;
  onBack: () => void;
  onOpenSettings: () => void;
};

export default function ProfileScreen({ shown, partner, online, onBack, onOpenSettings }: Props) {
  const name = partner?.display_name || 'Собеседник';
  const status = partner?.status?.trim();

  return (
    <div className={shown ? 'profile in' : 'profile'}>
      <svg className="profile__deco" viewBox="0 0 400 560" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
        <path className="p-ink" d="M400 190c-70-8-120 42-110 112s60 100 110 92z" />
        <path className="p-soft" d="M-30 330c70-60 160-40 170 40s-60 140-150 110z" />
        <path className="p-line" d="M60 60c80-40 170-20 200 40" />
        <circle className="p-dot" cx="340" cy="90" r="9" />
      </svg>

      <div className="profile__mini" aria-hidden="true">
        <Avatar profile={partner} size={46} online={online} />
        <span>
          <b>{name}</b>
          <small>{online ? 'в сети' : 'не в сети'}</small>
        </span>
      </div>

      <div className="profile__bar">
        <button className="roundbtn" onClick={onBack} aria-label="Назад к чату">
          <Icon name="back" />
        </button>
        <button className="roundbtn" onClick={onOpenSettings} aria-label="Настройки">
          <Icon name="gear" />
        </button>
      </div>

      <div className="profile__hero">
        <div className="profile__avatar">
          <Avatar profile={partner} size={168} />
        </div>
        <h2 className="profile__name">{name}</h2>
        <p className="profile__online">
          <i className={online ? 'dot on' : 'dot'} />
          {online ? 'в сети' : 'не в сети'}
        </p>
        {status && <p className="profile__status">{status}</p>}
      </div>

      <div className="profile__sheet">
        <h3>Общие медиа</h3>
        <p className="profile__empty">Фото, видео, файлы и голосовые, которыми вы обменяетесь, появятся здесь.</p>
      </div>
    </div>
  );
}
