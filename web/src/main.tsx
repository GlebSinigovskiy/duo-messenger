import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import '@fontsource-variable/unbounded';
import '@sableclient/twemoji-font';
import './styles/tokens.css';
import './styles/base.css';
import './styles/ui.css';
import { initPrefs } from './lib/prefs';
import App from './App';

initPrefs();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Service worker показывает системные push-уведомления.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => { /* не критично для запуска */ });
  });
}
