import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// three.js 单独成块：只随「我的收纳箱」按需下载，且版本不变时可长期缓存。
export default defineConfig({
  plugins: [react()],
  server: { port: 4173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/examples/')) return 'gltf';
          if (id.includes('/node_modules/three/build/three.core')) return 'three-core';
          if (id.includes('/node_modules/three/')) return 'three';
        },
      },
    },
  },
});
