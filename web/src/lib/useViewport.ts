import { useEffect } from 'react';

// Подгоняет высоту приложения под видимую область экрана.
// Это нужно, чтобы поле ввода не пряталось под клавиатурой на iPhone и Android.
export function useViewportFrame(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    const update = () => {
      const h = vv ? vv.height : window.innerHeight;
      const top = vv ? vv.offsetTop : 0;
      root.style.setProperty('--app-h', h + 'px');
      root.style.setProperty('--app-top', top + 'px');
    };
    update();
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
}
