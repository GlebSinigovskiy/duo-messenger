import { cleanBlob } from './media';

const AUDIO_TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
const VIDEO_TYPES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm'
];

function pickType(list: string[]): string {
  if (!window.MediaRecorder) return '';
  return list.find((t) => MediaRecorder.isTypeSupported(t)) || '';
}

export type RecResult = { blob: Blob; duration: number; wave: number[]; mime: string };
export type Rec = { stop: () => Promise<RecResult>; cancel: () => void };

function downsample(levels: number[], n: number): number[] {
  if (!levels.length) return Array(n).fill(4);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const s = Math.floor((i * levels.length) / n);
    const e = Math.max(s + 1, Math.floor(((i + 1) * levels.length) / n));
    let m = 0;
    for (let j = s; j < e; j++) m = Math.max(m, levels[j]);
    out.push(Math.round(Math.max(0.08, m) * 31));
  }
  return out;
}

export function mediaErrorText(err: unknown): string {
  const name = (err as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Нет доступа к микрофону или камере. Разрешите его в настройках браузера';
  if (name === 'NotFoundError') return 'Микрофон или камера не найдены';
  if (name === 'NotReadableError') return 'Микрофон или камера заняты другим приложением';
  return 'Не удалось начать запись';
}

// ---------- Голосовое ----------
export async function startVoice(
  onTick: (ms: number) => void,
  onLevel: (v: number) => void,
  maxMs = 300000
): Promise<Rec> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const mime = pickType(AUDIO_TYPES);
  let rec: MediaRecorder;
  try {
    rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 48000 });
  } catch (e) {
    stream.getTracks().forEach((t) => t.stop());
    throw e;
  }
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data && e.data.size) chunks.push(e.data);
  };

  let ctx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    const src = ctx.createMediaStreamSource(stream);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
  } catch {
    ctx = null;
    analyser = null;
  }
  const buf = new Uint8Array(analyser ? analyser.fftSize : 0);
  const levels: number[] = [];
  const t0 = Date.now();

  const iv = window.setInterval(() => {
    const ms = Date.now() - t0;
    onTick(ms);
    if (analyser) {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const d = (buf[i] - 128) / 128;
        sum += d * d;
      }
      const lvl = Math.min(1, Math.sqrt(sum / buf.length) * 3.2);
      levels.push(lvl);
      onLevel(lvl);
    }
    if (ms >= maxMs && rec.state !== 'inactive') rec.stop();
  }, 100);

  const done = new Promise<RecResult>((resolve) => {
    rec.onstop = () => {
      window.clearInterval(iv);
      stream.getTracks().forEach((t) => t.stop());
      void ctx?.close().catch(() => undefined);
      const type = rec.mimeType || mime || 'audio/mp4';
      resolve({
        blob: cleanBlob(new Blob(chunks, { type })),
        duration: (Date.now() - t0) / 1000,
        wave: downsample(levels, 40),
        mime: type
      });
    };
  });
  rec.start();
  return {
    stop: () => {
      if (rec.state !== 'inactive') rec.stop();
      return done;
    },
    cancel: () => {
      if (rec.state !== 'inactive') rec.stop();
    }
  };
}

// ---------- Видеокружок ----------
export type Camera = {
  stream: MediaStream;
  facing: 'user' | 'environment';
  record: (onTick: (ms: number) => void, maxMs?: number) => Rec;
  close: () => void;
};

export async function openCamera(facing: 'user' | 'environment'): Promise<Camera> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
    video: { facingMode: { ideal: facing }, width: { ideal: 720 }, height: { ideal: 720 } }
  });
  const mime = pickType(VIDEO_TYPES);
  const close = () => stream.getTracks().forEach((t) => t.stop());

  const record = (onTick: (ms: number) => void, maxMs = 60000): Rec => {
    const rec = new MediaRecorder(stream, {
      ...(mime ? { mimeType: mime } : {}),
      videoBitsPerSecond: 900000,
      audioBitsPerSecond: 64000
    });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size) chunks.push(e.data);
    };
    const t0 = Date.now();
    const iv = window.setInterval(() => {
      const ms = Date.now() - t0;
      onTick(ms);
      if (ms >= maxMs && rec.state !== 'inactive') rec.stop();
    }, 100);
    const done = new Promise<RecResult>((resolve) => {
      rec.onstop = () => {
        window.clearInterval(iv);
        const type = rec.mimeType || mime || 'video/mp4';
        resolve({ blob: cleanBlob(new Blob(chunks, { type })), duration: (Date.now() - t0) / 1000, wave: [], mime: type });
      };
    });
    rec.start();
    return {
      stop: () => {
        if (rec.state !== 'inactive') rec.stop();
        return done;
      },
      cancel: () => {
        if (rec.state !== 'inactive') rec.stop();
      }
    };
  };

  return { stream, facing, record, close };
}
