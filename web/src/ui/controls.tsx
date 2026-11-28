import type { ReactNode } from 'react';
import Icon from './Icon';
import type { IconName } from './Icon';

export function Segmented<T extends string>({
  value,
  options,
  onChange
}: {
  value: T;
  options: { value: T; label: string; icon?: IconName }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="seg" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'seg__item on' : 'seg__item'}
          onClick={() => onChange(o.value)}
        >
          {o.icon && <Icon name={o.icon} size={18} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Swatches<T extends string>({
  value,
  options,
  onChange
}: {
  value: T;
  options: { value: T; color: string; label: string; ring?: boolean }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="swatches" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={o.value === value}
          aria-label={o.label}
          title={o.label}
          className={o.value === value ? 'swatch on' : 'swatch'}
          onClick={() => onChange(o.value)}
        >
          <i style={{ background: o.color }} className={o.ring ? 'swatch__fill ring' : 'swatch__fill'} />
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={checked} aria-label={label} className={checked ? 'switch on' : 'switch'} onClick={() => onChange(!checked)}>
      <i />
    </button>
  );
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="card">
      {title && <h3 className="card__title">{title}</h3>}
      {children}
    </section>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="row">
      <span className="row__label">{label}</span>
      <div className="row__ctl">{children}</div>
    </div>
  );
}
