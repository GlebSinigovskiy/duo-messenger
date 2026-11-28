import { useEffect, useState } from 'react';

// Помогает плавно показывать и скрывать экраны:
// mounted - экран есть в DOM, shown - включена анимация «открыто».
export function usePresence(visible: boolean, ms = 340) {
  const [mounted, setMounted] = useState(visible);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      let r2 = 0;
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(r1);
        cancelAnimationFrame(r2);
      };
    }
    setShown(false);
    const t = window.setTimeout(() => setMounted(false), ms);
    return () => window.clearTimeout(t);
  }, [visible, ms]);

  return { mounted, shown };
}
