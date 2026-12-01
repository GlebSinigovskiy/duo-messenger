import { getPrefs } from './prefs';

// Небольшие звуки интерфейса. Они синтезируются на лету, файлы не нужны.
let ctx: AudioContext | null = null;

function ac(): AudioContext | null {
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function blip(freqs: number[], dur: number, vol: number) {
  if (!getPrefs().sounds) return;
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime;
  freqs.forEach((f, i) => {
    const t = t0 + i * dur * 0.8;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.03);
  });
}

export const sfx = {
  send: () => blip([660, 880], 0.08, 0.05),
  receive: () => blip([880, 660], 0.1, 0.06),
  love: () => blip([523, 659, 784], 0.1, 0.05)
};
