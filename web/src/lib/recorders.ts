import { cleanBlob } from './media';

const AUDIO_TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
const VIDEO_TYPES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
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
  preview: HTMLVideoElement;
  facing: 'user' | 'environment';
  record: (onTick: (ms: number) => void, maxMs?: number) => Promise<Rec & { finished: Promise<RecResult> }>;
  close: () => void;
};

function waitForCamera(video: HTMLVideoElement, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(signal.reason);
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      window.clearTimeout(timeout);
      video.removeEventListener('loadeddata', ready);
      video.removeEventListener('error', fail);
      signal.removeEventListener('abort', fail);
    };
    const ready = () => { cleanup(); resolve(); };
    const fail = () => { cleanup(); reject(signal.reason ?? new Error('Камера не дала кадр')); };
    const timeout = window.setTimeout(fail, 5000);
    video.addEventListener('loadeddata', ready);
    video.addEventListener('error', fail);
    signal.addEventListener('abort', fail);
  });
}

export async function openCamera(facing: 'user' | 'environment'): Promise<Camera> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
    video: { facingMode: { ideal: facing }, width: { ideal: 640 }, height: { ideal: 640 }, frameRate: { ideal: 30, max: 30 } }
  });
  const preview = document.createElement('video');
  preview.muted = true;
  preview.playsInline = true;
  preview.autoplay = true;
  preview.srcObject = stream;
  const closed = new AbortController();
  const close = () => {
    closed.abort();
    stream.getTracks().forEach((track) => track.stop());
    preview.srcObject = null;
  };

  const record: Camera['record'] = async (onTick, maxMs = 60000) => {
    await waitForCamera(preview, closed.signal);
    if (closed.signal.aborted) throw closed.signal.reason;

    // Кодируем кадры из видимого предпросмотра в квадрат, чтобы поворот дорожки
    // камеры и ориентация экрана не передавались в готовый файл.
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 480;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx || !canvas.captureStream) throw new Error('Запись с камеры недоступна');
    const captured = canvas.captureStream(30);
    const videoTrack = captured.getVideoTracks()[0];
    if (!videoTrack) throw new Error('Запись с камеры недоступна');
    const input = new MediaStream([videoTrack, ...stream.getAudioTracks()]);
    const mime = pickType(VIDEO_TYPES);
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(input, {
        ...(mime ? { mimeType: mime } : {}),
        videoBitsPerSecond: 900000,
        audioBitsPerSecond: 64000
      });
    } catch (error) {
      videoTrack.stop();
      throw error;
    }
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };

    const hasFrameCallback = typeof preview.requestVideoFrameCallback === 'function';
    let frame = 0;
    let lastFrame = performance.now();
    let lastMediaTime = -1;
    let startedAt = lastFrame;
    let stoppedAt: number | null = null;
    let failure: Error | null = null;
    let clock = 0;
    let limit = 0;
    const stop = () => {
      if (rec.state === 'inactive') return;
      stoppedAt = performance.now();
      rec.stop();
    };
    const interrupted = () => {
      if (stoppedAt !== null) return;
      failure = new Error('Камера прервала запись');
      stop();
    };
    const draw = () => {
      const size = Math.min(preview.videoWidth, preview.videoHeight);
      if (!size || preview.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      ctx.drawImage(preview, (preview.videoWidth - size) / 2, (preview.videoHeight - size) / 2, size, size, 0, 0, canvas.width, canvas.height);
      lastFrame = performance.now();
    };
    const scheduleFrame = () => {
      if (hasFrameCallback) {
        frame = preview.requestVideoFrameCallback(() => { draw(); scheduleFrame(); });
      } else {
        frame = requestAnimationFrame(() => {
          if (preview.currentTime !== lastMediaTime) {
            lastMediaTime = preview.currentTime;
            draw();
          }
          scheduleFrame();
        });
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') interrupted();
    };
    const tracks = stream.getTracks();
    const cleanup = () => {
      window.clearInterval(clock);
      window.clearTimeout(limit);
      if (hasFrameCallback) preview.cancelVideoFrameCallback(frame);
      else cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', onVisibility);
      tracks.forEach((track) => track.removeEventListener('ended', interrupted));
      tracks.forEach((track) => track.stop());
      videoTrack.stop();
    };
    const finished = new Promise<RecResult>((resolve, reject) => {
      rec.onerror = interrupted;
      rec.onstop = () => {
        cleanup();
        if (failure || !chunks.length) {
          reject(failure ?? new Error('В записи нет данных'));
          return;
        }
        const type = chunks[0].type || rec.mimeType || mime || 'video/mp4';
        const duration = Math.min(maxMs, (stoppedAt ?? performance.now()) - startedAt);
        onTick(duration);
        const blob = cleanBlob(new Blob(chunks, { type }));
        const result = { blob, duration: duration / 1000, wave: [], mime: type };
        if (blob.type !== 'video/webm') {
          resolve(result);
          return;
        }
        // У WebM из MediaRecorder длительность может отсутствовать в заголовке.
        void import('@fix-webm-duration/fix')
          .then(({ fixWebmDuration }) => fixWebmDuration(blob, duration, { logger: false }))
          .then((fixed) => resolve({ ...result, blob: fixed }), () => resolve(result));
      };
    });
    try {
      rec.start();
      startedAt = performance.now();
      draw();
      scheduleFrame();
      clock = window.setInterval(() => {
        if (performance.now() - lastFrame > 3500) interrupted();
        else onTick(Math.min(maxMs, performance.now() - startedAt));
      }, 100);
      limit = window.setTimeout(stop, maxMs);
      document.addEventListener('visibilitychange', onVisibility);
      tracks.forEach((track) => track.addEventListener('ended', interrupted));
    } catch (error) {
      cleanup();
      throw error;
    }
    return {
      stop: () => {
        stop();
        return finished;
      },
      cancel: stop,
      finished
    };
  };

  return { preview, facing, record, close };
}
