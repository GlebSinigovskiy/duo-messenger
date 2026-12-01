import { useEffect, useState } from 'react';
import { supabase } from './supabase';

export const MAX_UPLOAD = 50 * 1024 * 1024; // лимит бесплатного тарифа Supabase

export function baseMime(type: string): string {
  return (type.split(';')[0] || '').trim() || 'application/octet-stream';
}

// Убираем «;codecs=...» из типа файла: так хранилище принимает его без вопросов
export function cleanBlob(b: Blob): Blob {
  const t = baseMime(b.type);
  return t === b.type ? b : new Blob([b], { type: t });
}

export function extFor(mime: string, name = ''): string {
  const map: Record<string, string> = {
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
    'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm',
    'audio/mp4': 'm4a', 'audio/webm': 'webm', 'audio/mpeg': 'mp3', 'application/pdf': 'pdf'
  };
  const m = baseMime(mime);
  if (map[m]) return map[m];
  const dot = name.lastIndexOf('.');
  if (dot > 0 && name.length - dot <= 6) return name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  return 'bin';
}

export function fmtSize(n: number): string {
  if (n < 1024) return n + ' Б';
  if (n < 1048576) return Math.round(n / 1024) + ' КБ';
  return (n / 1048576).toFixed(1).replace('.', ',') + ' МБ';
}

export function fmtDur(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

// ---------- Обработка изображений ----------
type Decoded = { src: CanvasImageSource; w: number; h: number; close: () => void };

async function decode(file: Blob): Promise<Decoded> {
  if ('createImageBitmap' in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
      return { src: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
    } catch {
      /* пробуем через <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { src: img, w: img.naturalWidth, h: img.naturalHeight, close: () => undefined };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasFrom(d: { src: CanvasImageSource; w: number; h: number }, maxSide: number, square = false): HTMLCanvasElement {
  let sw = d.w, sh = d.h, sx = 0, sy = 0;
  if (square) {
    const s = Math.min(d.w, d.h);
    sx = (d.w - s) / 2;
    sy = (d.h - s) / 2;
    sw = sh = s;
  }
  const k = Math.min(1, maxSide / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * k));
  const h = Math.max(1, Math.round(sh * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(d.src, sx, sy, sw, sh, 0, 0, w, h);
  return c;
}

function toBlob(c: HTMLCanvasElement, q: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Не удалось обработать изображение'))), 'image/jpeg', q);
  });
}

export async function processImage(file: Blob) {
  const d = await decode(file);
  try {
    const big = canvasFrom(d, 1600);
    const small = canvasFrom(d, 720);
    return { blob: await toBlob(big, 0.82), thumb: await toBlob(small, 0.76), width: big.width, height: big.height };
  } finally {
    d.close();
  }
}

export async function processSquare(file: Blob, side: number, q = 0.85): Promise<Blob> {
  const d = await decode(file);
  try {
    return await toBlob(canvasFrom(d, side, true), q);
  } finally {
    d.close();
  }
}

// Стикер: до 512 px, с прозрачностью (WebP, а если браузер не умеет, то PNG)
export async function processSticker(file: Blob): Promise<{ blob: Blob; ext: string }> {
  const d = await decode(file);
  try {
    const c = canvasFrom(d, 512);
    const webp = await new Promise<Blob | null>((resolve) => c.toBlob((b) => resolve(b), 'image/webp', 0.92));
    if (webp && webp.type === 'image/webp') return { blob: webp, ext: 'webp' };
    const png = await new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('png'))), 'image/png'));
    return { blob: png, ext: 'png' };
  } finally {
    d.close();
  }
}

export async function processWallpaper(file: Blob): Promise<Blob> {
  const d = await decode(file);
  try {
    return await toBlob(canvasFrom(d, 1800), 0.8);
  } finally {
    d.close();
  }
}

// ---------- Видео: размеры, длительность, кадр-превью ----------
export async function videoInfo(file: Blob, square = false) {
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      v.onloadeddata = () => resolve();
      v.onerror = () => reject(new Error('video'));
      window.setTimeout(() => reject(new Error('timeout')), 6000);
    });
    const duration = isFinite(v.duration) ? v.duration : 0;
    if (duration > 0.3) {
      v.currentTime = Math.min(0.2, duration / 3);
      await new Promise<void>((resolve) => {
        v.onseeked = () => resolve();
        window.setTimeout(resolve, 1200);
      });
    }
    const w = v.videoWidth;
    const h = v.videoHeight;
    let poster: Blob | null = null;
    if (w && h) poster = await toBlob(canvasFrom({ src: v, w, h }, square ? 320 : 480, square), 0.7);
    return { width: w, height: h, duration, poster };
  } catch {
    return { width: 0, height: 0, duration: 0, poster: null as Blob | null };
  } finally {
    URL.revokeObjectURL(url);
    v.removeAttribute('src');
    v.load();
  }
}

// ---------- Загрузка и ссылки ----------
export async function uploadBlob(bucket: string, path: string, blob: Blob): Promise<void> {
  const { error } = await supabase.storage.from(bucket).upload(path, blob, {
    contentType: baseMime(blob.type),
    cacheControl: '31536000',
    upsert: false
  });
  if (error) throw error;
}

const cache = new Map<string, { url: string; exp: number }>();
const inflight = new Map<string, Promise<string>>();

// Временная подписанная ссылка на приватный файл (кешируется на время сессии)
export function signedUrl(bucket: string, path: string, ttl = 3600): Promise<string> {
  const key = bucket + '/' + path;
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now() + 60000) return Promise.resolve(hit.url);
  const pending = inflight.get(key);
  if (pending) return pending;
  const p = (async () => {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, ttl);
    if (error || !data) throw error ?? new Error('Нет ссылки на файл');
    cache.set(key, { url: data.signedUrl, exp: Date.now() + ttl * 1000 });
    return data.signedUrl;
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export function clearSignedUrls(): void {
  cache.clear();
}

export function useSignedUrl(bucket: string, path: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (!path) {
      setUrl(null);
      return;
    }
    signedUrl(bucket, path)
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setUrl(null));
    return () => {
      alive = false;
    };
  }, [bucket, path]);
  return url;
}

export async function downloadFile(bucket: string, path: string, name: string): Promise<void> {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 300, { download: name });
  if (error || !data) throw error ?? new Error('Нет ссылки на файл');
  const a = document.createElement('a');
  a.href = data.signedUrl;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function removeFiles(bucket: string, paths: string[]): void {
  if (paths.length) void supabase.storage.from(bucket).remove(paths);
}
