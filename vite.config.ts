import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const apiTarget = process.env.VITE_API_TARGET || 'http://127.0.0.1:8080';
const aiTarget = process.env.VITE_AI_TARGET || 'http://127.0.0.1:8091';
const pmaTarget = process.env.VITE_PHPMYADMIN_TARGET || 'http://127.0.0.1:80';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'web'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
    proxy: {
      '/ams_api': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/api': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/ai_api': {
        target: aiTarget,
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/ai_api/, '') || '/',
      },
      '/phpmyadmin': {
        target: pmaTarget,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
  },
});
