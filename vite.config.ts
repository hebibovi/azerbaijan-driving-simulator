import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({
  base: './',
  plugins: [react()],
  worker: { format: 'es' },
  build: { target: 'es2022', assetsInlineLimit: 0, modulePreload: { polyfill: false },
    rollupOptions: { output: { manualChunks: { three: ['three'], react: ['react', 'react-dom', 'zustand'] } } } },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
} as any);
