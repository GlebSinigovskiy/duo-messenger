// Встроенные фоны чата. Цвета с var(--accent) подстраиваются под выбранный основной цвет.
export const DEFAULT_WALL =
  'radial-gradient(70% 38% at 100% 0%, color-mix(in srgb, var(--accent) 20%, transparent), transparent 72%),' +
  'radial-gradient(60% 40% at 0% 100%, color-mix(in srgb, var(--accent-2) 16%, transparent), transparent 72%),' +
  'var(--c-bg)';

export const WALLPAPERS: { id: string; label: string; css: string }[] = [
  {
    id: 'aurora',
    label: 'Аврора',
    css:
      'radial-gradient(80% 55% at 0% 0%, color-mix(in srgb, var(--accent) 70%, transparent), transparent 70%),' +
      'radial-gradient(70% 50% at 100% 35%, color-mix(in srgb, var(--accent-2) 55%, transparent), transparent 70%),' +
      'radial-gradient(60% 45% at 30% 100%, #a84dff66, transparent 70%), var(--c-bg)'
  },
  { id: 'sunset', label: 'Закат', css: 'linear-gradient(175deg, #ff9a8b 0%, #ff2998 52%, #a84dff 100%)' },
  { id: 'ocean', label: 'Океан', css: 'linear-gradient(165deg, #0f2b5b 0%, #397bea 58%, #7bd6ff 100%)' },
  {
    id: 'night',
    label: 'Ночь',
    css:
      'radial-gradient(60% 40% at 80% 10%, #a84dff55, transparent 70%),' +
      'radial-gradient(60% 40% at 10% 90%, #ff299844, transparent 70%), #0d0d16'
  },
  { id: 'peach', label: 'Персик', css: 'linear-gradient(170deg, #ffd32a 0%, #ff7a59 55%, #ff2998 100%)' },
  { id: 'ink', label: 'Графит', css: 'linear-gradient(165deg, #171717 0%, #2d2d36 100%)' }
];

export function wallCss(id: string): string {
  return WALLPAPERS.find((w) => w.id === id)?.css ?? DEFAULT_WALL;
}
