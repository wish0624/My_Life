import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, extname } from 'node:path';
import { runtimeBytes, runtimePath, workerOptions } from './vision-runtime.mjs';

const read = path => readFileSync(path, 'utf8');
const types = { '.gz': 'application/gzip', '.onnx': 'application/octet-stream', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
function embed(path) {
  const type = types[extname(path)];
  if (!type) throw new Error('Unsupported file in offline bundle: ' + path);
  return 'data:' + type + ';base64,' + readFileSync('public' + path).toString('base64');
}

// Resolve the media at display time. A preview and a deployed account can exchange the same backup.
const names = [
  'portrait.webp', 'wardrobe.webp', 'jacket.webp', 'vesper-worlds-poster.jpg', 'vesper-worlds.mp4',
  'vesper-portrait-poster.jpg', 'vesper-portrait.mp4',
  ...readdirSync('public/assets/house').map(file => 'house/' + file),
  ...readdirSync('public/assets/vision').map(file => 'vision/' + file),
  ...readdirSync('public/assets/storage-studio').filter(file => file.endsWith('.webp')).map(file => 'storage-studio/' + file),
];
const assets = Object.fromEntries(names.map(file => ['/assets/' + file, embed('/assets/' + file)]));
assets[runtimePath] = 'data:application/gzip;base64,' + runtimeBytes().toString('base64');
const result = await build({
  configFile: false, mode: 'standalone', plugins: [react()], logLevel: 'error',
  worker: workerOptions,
  build: {
    write: false, modulePreload: false, target: 'es2022', assetsInlineLimit: 1_000_000, cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
const chunks = result.output.filter(part => part.type === 'chunk');
const styles = result.output.filter(part => part.fileName.endsWith('.css'));
if (chunks.length !== 1 || styles.length !== 1) throw new Error('Expected one JavaScript and one style bundle.');
const js = chunks[0].code.replace(/<\/script/gi, '<\\/script');
const css = styles[0].source.replace(/\/assets\/[\w./-]+\.webp/g, path => embed(path));
if (/url\(\s*['"]?(?!data:|#|['"])/i.test(css)) throw new Error('External stylesheet resource.');
for (const [, path] of js.matchAll(/["'](\/assets\/[\w./-]+\.(?:jpg|mp4|webp))["']/g)) {
  if (!Object.hasOwn(assets, path)) throw new Error('Unresolved media: ' + path);
}

const packages = ['react', 'react-dom', 'scheduler', 'three', 'motion', 'zod', 'motion-dom', 'motion-utils', 'framer-motion', 'tslib'];
const licenses = [
  ...readdirSync('public/licenses').filter(file => file.endsWith('.txt')).map(file => 'public/licenses/' + file),
  ...packages.flatMap(name => ['LICENSE', 'LICENSE.md', 'LICENSE.txt'].map(file => 'node_modules/' + name + '/' + file).filter(existsSync)),
];
const notices = licenses.map(path => path + '\n' + read(path)).join('\n\n').replace(/<\/script/gi, '<\\/script');
const output = [
  '<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8">',
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'wasm-unsafe-eval\'; worker-src blob:; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src data: blob:; base-uri \'none\'; form-action \'none\'">',
  '<meta name="theme-color" content="#171A20">',
  '<meta name="description" content="MyLife · 本机交互预览，记录单独保存在浏览器中。">',
  '<link rel="icon" href="' + embed('/favicon.svg') + '"><title>MyLife · VESPER</title>',
  '<style>' + css + '</style></head><body><div id="root"></div>',
  '<script id="licenses" type="text/plain">' + notices + '</script>',
  '<script>window.__mylifeAssets=' + JSON.stringify(assets) + ';</script>',
  process.argv.includes('--home') ? '<script>if (!location.hash) location.hash="home";</script>' : '',
  process.argv.includes('--plan') ? '<script>if (!location.hash) location.hash="storage/plan";</script>' : '',
  '<script type="module">' + js + '</script></body></html>',
].join('\n');
const out = process.argv[2] || '.qa/MyLife.html';
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, output);
console.log(out, (Buffer.byteLength(output) / 1024 / 1024).toFixed(2), 'MiB,', Object.keys(assets).length, 'media files and', licenses.length, 'licenses');
