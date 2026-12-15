import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { visionRuntime, workerOptions } from './scripts/vision-runtime.mjs';
// three.js 单独成块：只随「我的家」按需下载，且版本不变时可长期缓存。
export default defineConfig({
  plugins: [react(), visionRuntime()],
  worker: workerOptions,
  // Avoid a dev-server dependency reload on the first preview or model download.
  optimizeDeps: {include:['onnxruntime-web/wasm','three/examples/jsm/controls/OrbitControls.js','three/examples/jsm/exporters/GLTFExporter.js']},
  server: { port: 4173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/examples/jsm/exporters/')) return 'gltf-export';
          if (id.includes('/node_modules/three/examples/')) return 'gltf';
          if (id.includes('/node_modules/three/build/three.core')) return 'three-core';
          if (id.includes('/node_modules/three/')) return 'three';
        },
      },
    },
  },
});
