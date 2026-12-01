import { useSyncExternalStore } from 'react';
import { readableOn } from './color';
import { idbSet } from './idb';

export type ThemePref = 'system' | 'light' | 'dark';
export type PaletteId = 'pink' | 'blue' | 'purple' | 'yellow' | 'black';
export type LoveKind = 'heart' | 'kiss' | 'love' | 'hug' | 'sparkle';
export type Wall = { kind: 'none' | 'preset' | 'custom'; preset: string; blur: number; dim: number; ver: number };
export type Prefs = {
  theme: ThemePref;
  palette: PaletteId;
  myBubble: PaletteId | 'accent';
  themBubble: PaletteId | 'neutral';
  motion: 'full' | 'reduced';
  loveKind: LoveKind;
  wall: Wall;
  sounds: boolean;
  haptics: boolean;
  notifSound: boolean;
  notifVibrate: boolean;
};

// Каждый цвет - пара для градиента, отдельно для светлой и тёмной темы
export const PALETTES: Record<PaletteId, { label: string; light: string; light2: string; dark: string; dark2: string }> = {
  pink: { label: 'Розовый', light: '#FF2998', light2: '#FF6A5C', dark: '#FF3AA3', dark2: '#FF7A6B' },
  blue: { label: 'Синий', light: '#397BEA', light2: '#28C3F0', dark: '#5B94F2', dark2: '#47D0F5' },
  purple: { label: 'Фиолетовый', light: '#A84DFF', light2: '#5B6CFF', dark: '#B866FF', dark2: '#7584FF' },
  yellow: { label: 'Жёлтый', light: '#FFD32A', light2: '#FF9F1C', dark: '#FFD32A', dark2: '#FF9F1C' },
  black: { label: 'Графит', light: '#171717', light2: '#3C3C44', dark: '#F5EFEB', dark2: '#CFC5BE' }
};
export const PALETTE_IDS = Object.keys(PALETTES) as PaletteId[];

export function paletteColors(id: PaletteId, theme: 'light' | 'dark'): [string, string] {
  const p = PALETTES[id];
  return theme === 'dark' ? [p.dark, p.dark2] : [p.light, p.light2];
}
export function gradientOf(id: PaletteId, theme: 'light' | 'dark'): string {
  const [a, b] = paletteColors(id, theme);
  return `linear-gradient(135deg, ${a}, ${b})`;
}

const KEY = 'duo:prefs:v1';
const DEFAULTS: Prefs = {
  theme: 'system',
  palette: 'pink',
  myBubble: 'accent',
  themBubble: 'neutral',
  motion: 'full',
  loveKind: 'heart',
  sounds: true,
  haptics: true,
  notifSound: true,
  notifVibrate: true,
  wall: { kind: 'none', preset: 'aurora', blur: 0, dim: 0, ver: 0 }
};

function load(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...DEFAULTS, ...saved, wall: { ...DEFAULTS.wall, ...(saved.wall || {}) } };
  } catch {
    return { ...DEFAULTS, wall: { ...DEFAULTS.wall } };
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

export function reducedMotion(): boolean {
  return state.motion === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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

  const [a, b] = paletteColors(state.palette, theme);
  setVar('--accent', a);
  setVar('--accent-2', b);
  setVar('--grad', `linear-gradient(135deg, ${a}, ${b})`);
  setVar('--on-accent', readableOn(a));

  const myId: PaletteId = state.myBubble === 'accent' ? state.palette : state.myBubble;
  setVar('--bubble-me', gradientOf(myId, theme));
  setVar('--on-bubble-me', readableOn(paletteColors(myId, theme)[0]));

  if (state.themBubble === 'neutral') {
    setVar('--bubble-them', 'var(--c-incoming)');
    setVar('--on-bubble-them', 'var(--c-text)');
  } else {
    setVar('--bubble-them', gradientOf(state.themBubble, theme));
    setVar('--on-bubble-them', readableOn(paletteColors(state.themBubble, theme)[0]));
  }

  const bg = getComputedStyle(root).getPropertyValue('--c-bg').trim();
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
}

// Настройки уведомлений читает service worker (он не видит localStorage), поэтому кладём их в IndexedDB
function syncNotifPrefs() {
  void idbSet('notif', { sound: state.notifSound, vibrate: state.notifVibrate }).catch(() => undefined);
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
  if (patch.notifSound !== undefined || patch.notifVibrate !== undefined) syncNotifPrefs();
  emit();
}

export function setWall(patch: Partial<Wall>) {
  setPrefs({ wall: { ...state.wall, ...patch } });
}

export function initPrefs() {
  apply(false);
  syncNotifPrefs();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (state.theme === 'system') {
      apply(true);
      emit();
    }
  });
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, getPrefs, getPrefs);
}
