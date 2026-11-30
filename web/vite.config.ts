import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';

// Публичный ключ push берём из тестовой страницы (docs/test/config.js), чтобы не вставлять его второй раз.
function readVapidKey(): string {
  try {
    const text = fs.readFileSync(new URL('../docs/test/config.js', import.meta.url), 'utf8');
    return /VAPID_PUBLIC_KEY\s*=\s*["']([^"']+)["']/.exec(text)?.[1] ?? '';
  } catch {
    return '';
  }
}

// Готовое приложение собирается прямо в папку docs/app репозитория,
// откуда его раздаёт GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [react()],
  define: { __VAPID_PUBLIC_KEY__: JSON.stringify(readVapidKey()) },
  build: {
    outDir: '../docs/app',
    emptyOutDir: true,
    target: 'es2020'
  },
  server: { host: true }
});
