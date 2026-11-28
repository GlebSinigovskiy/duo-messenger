import { useSyncExternalStore } from 'react';
import { readableOn } from './color';

export type ThemePref = 'system' | 'light' | 'dark';
export type PaletteId = 'pink' | 'blue' | 'purple' | 'yellow' | 'black';
export type Prefs = {
  theme: ThemePref;
  palette: PaletteId;
  myBubble: PaletteId | 'accent';
  themBubble: PaletteId | 'neutral';
  motion: 'full' | 'reduced';
};

// Палитра: отдельные оттенки для светлой и тёмной темы
export const PALETTES: Record<PaletteId, { label: string; light: string; dark: string }> = {
  pink: { label: 'Розовый', light: '#FF2998', dark: '#FF3AA3' },
  blue: { label: 'Синий', light: '#397BEA', dark: '#5B94F2' },
  purple: { label: 'Фиолетовый', light: '#A84DFF', dark: '#B866FF' },
  yellow: { label: 'Жёлтый', light: '#FFD32A', dark: '#FFD32A' },
  black: { label: 'Графит', light: '#171717', dark: '#F5EFEB' }
};
export const PALETTE_IDS = Object.keys(PALETTES) as PaletteId[];

const KEY = 'duo:prefs:v1';
const DEFAULTS: Prefs = {
  theme: 'system',
  palette: 'pink',
  myBubble: 'accent',
  themBubble: 'neutral',
  motion: 'full'
};

function load(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

let state: Prefs = load();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function getPrefs(): Prefs {
  return state;
}

export function resolvedTheme(): 'light' | 'dark' {
  if (state.theme === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return state.theme;
}

function setVar(name: string, value: string) {
  document.documentElement.style.setProperty(name, value);
}

function apply(animate: boolean) {
  const root = document.documentElement;
  const theme = resolvedTheme();
  if (animate) {
    root.setAttribute('data-theme-anim', '');
    window.setTimeout(() => root.removeAttribute('data-theme-anim'), 450);
  }
  root.dataset.theme = theme;
  root.dataset.motion = state.motion;

  const accent = PALETTES[state.palette][theme];
  setVar('--accent', accent);
  setVar('--on-accent', readableOn(accent));

  const me = state.myBubble === 'accent' ? accent : PALETTES[state.myBubble][theme];
  setVar('--bubble-me', me);
  setVar('--on-bubble-me', readableOn(me));

  if (state.themBubble === 'neutral') {
    setVar('--bubble-them', 'var(--c-incoming)');
    setVar('--on-bubble-them', 'var(--c-text)');
  } else {
    const them = PALETTES[state.themBubble][theme];
    setVar('--bubble-them', them);
    setVar('--on-bubble-them', readableOn(them));
  }

  const bg = getComputedStyle(root).getPropertyValue('--c-bg').trim();
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
}

export function setPrefs(patch: Partial<Prefs>) {
  const animate =
    (patch.theme !== undefined && patch.theme !== state.theme) ||
    (patch.palette !== undefined && patch.palette !== state.palette);
  state = { ...state, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* память переполнена: настройки действуют до перезапуска */
  }
  apply(animate);
  emit();
}

export function initPrefs() {
  apply(false);
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener('change', () => {
    if (state.theme === 'system') {
      apply(true);
      emit();
    }
  });
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, getPrefs, getPrefs);
}
