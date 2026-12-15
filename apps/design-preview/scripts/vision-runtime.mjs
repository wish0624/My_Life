import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

// Use the very same locked runtime for dev, the two Vite builds and the
// offline file. Never let ONNX Runtime infer a CDN location.
export const runtimePath = '/assets/vision/ort-1.31.1.wasm.gz';
let bytes;
export function runtimeBytes() {
  const require = createRequire(import.meta.url);
  return (bytes ??= gzipSync(readFileSync(require.resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm')), {
    level: 9,
  }));
}
// ORT also includes a fallback URL for the (disabled) proxy worker. Tell
// Vite to leave it alone instead of emitting a second 15 MB copy of the WASM.
export const workerOptions = {
  plugins: () => [
    {
      name: 'mylife-ort-inline-binary',
      enforce: 'pre',
      transform(code, id) {
        if (!id.endsWith('/ort.wasm.bundle.min.mjs')) return;
        return code.replaceAll(
          'new URL("ort-wasm-simd-threaded.wasm"',
          'new URL(/* @vite-ignore */"ort-wasm-simd-threaded.wasm"',
        );
      },
    },
  ],
};
export function visionRuntime() {
  return {
    name: 'mylife-local-vision',
    configureServer(server) {
      server.middlewares.use(runtimePath, (_, res) => {
        res.setHeader('Content-Type', 'application/gzip');
        res.end(runtimeBytes());
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: runtimePath.slice(1), source: runtimeBytes() });
    },
  };
}
