import { useEffect, useRef, useState } from 'react';
import type { AnimationItem } from 'lottie-web';
import { reducedMotion, usePrefs } from '../../lib/prefs';

function Tgs({ url }: { url: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [failed, setFailed] = useState(false);
  const still = reducedMotion();

  useEffect(() => {
    const container = ref.current;
    if (!container) return;
    const abort = new AbortController();
    let animation: AnimationItem | undefined;
    setFailed(false);

    void (async () => {
      const [{ default: lottie }, response] = await Promise.all([
        import('lottie-web/build/player/lottie_light_canvas'),
        fetch(url, { signal: abort.signal }),
      ]);
      if (!response.ok || !response.body) throw new Error('Не удалось скачать стикер');
      const decoded = response.body.pipeThrough(new DecompressionStream('gzip'));
      const data = await new Response(decoded).json();
      if (!Array.isArray(data?.layers) || !Number.isInteger(data.w) || !Number.isInteger(data.h) ||
        data.w < 1 || data.h < 1 || data.w > 512 || data.h > 512 ||
        data.assets?.some((asset: { p?: string; u?: string }) => asset.p || asset.u)) {
        throw new Error('Не удалось прочитать анимацию');
      }
      if (abort.signal.aborted) return;
      animation = lottie.loadAnimation({
        container, animationData: data, renderer: 'canvas', autoplay: !still, loop: !still,
        rendererSettings: { preserveAspectRatio: 'xMidYMid meet', dpr: 1 },
      });
      animation.addEventListener('data_failed', () => setFailed(true));
      animation.addEventListener('error', () => setFailed(true));
    })().catch(() => {
      if (!abort.signal.aborted) setFailed(true);
    });

    return () => {
      abort.abort();
      animation?.destroy();
    };
  }, [url, still]);

  return <span ref={ref} className="sticker-art__canvas">
    {failed && <span role="img" aria-label="Анимация недоступна">⋯</span>}
  </span>;
}

export default function StickerArt({ url, path }: { url: string; path: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  usePrefs();
  const still = reducedMotion();
  const video = path.endsWith('.webm');
  const tgs = path.endsWith('.tgs');

  useEffect(() => {
    if (!video && !tgs) return;
    const target = ref.current;
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(target);
    return () => observer.disconnect();
  }, [video, tgs]);

  return (
    <span className="sticker-art" ref={ref}>
      {video && visible && <video src={url} muted playsInline autoPlay={!still} loop={!still} preload={still ? 'auto' : 'metadata'} />}
      {tgs && visible && <Tgs url={url} />}
      {!video && !tgs && <img src={url} alt="" draggable={false} loading="lazy" />}
    </span>
  );
}
