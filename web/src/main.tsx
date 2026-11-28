import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import '@fontsource-variable/unbounded';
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

// Service worker нужен для push-уведомлений (подключим их на этапе 9)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* не критично для запуска */ });
  });
}
