import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Готовое приложение собирается прямо в папку docs/app репозитория,
// откуда его раздаёт GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: '../docs/app',
    emptyOutDir: true,
    target: 'es2020'
  },
  server: { host: true }
});
