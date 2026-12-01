import { getPrefs } from './prefs';

// Короткая вибрация (если не выключена в настройках)
export function haptic(pattern: number | number[]): void {
  if (!getPrefs().haptics) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* не поддерживается */
  }
}
