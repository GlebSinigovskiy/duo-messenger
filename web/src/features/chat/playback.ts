// Одновременно играет только одно голосовое или видео
let current: HTMLMediaElement | null = null;

export function claimPlayback(el: HTMLMediaElement) {
  if (current && current !== el) current.pause();
  current = el;
}
