import { defineConfig } from 'vite';

export default defineConfig({
  server: { host: true, port: 5174, strictPort: true, fs: { allow: ['..'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1600 },
});
