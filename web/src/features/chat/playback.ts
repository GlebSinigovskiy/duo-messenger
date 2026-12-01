// Одновременно играет только одно голосовое или видео
let current: HTMLMediaElement | null = null;
let resetCurrent: (() => void) | undefined;

export function claimPlayback(el: HTMLMediaElement, reset?: () => void) {
  if (current && current !== el) {
    if (resetCurrent) resetCurrent();
    else current.pause();
  }
  current = el;
  resetCurrent = reset;
}

export function releasePlayback(el: HTMLMediaElement) {
  if (current !== el) return;
  current = null;
  resetCurrent = undefined;
}
