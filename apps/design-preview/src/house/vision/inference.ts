import { mediaUrl } from '../../runtime';
import { detailRegions, letterbox, refine, side, type Detection, type Rect } from './detect';
import Detector from './detector.worker?worker&inline';

export type Task =
  | { kind: 'load'; wasm: ArrayBuffer; model: ArrayBuffer }
  | { kind: 'frame'; pixels: Uint8ClampedArray; frame: Rect };
export type Reply = { kind: 'ready' } | { kind: 'error' } | { kind: 'result'; items: Detection[] };

async function asset(name: string, signal: AbortSignal) {
  const res = await fetch(mediaUrl('/assets/vision/' + name), { signal, redirect: 'error' });
  if (!res.ok) throw new Error('读取识别资源失败。');
  const bytes = await res.arrayBuffer();
  if (name.endsWith('.gz') && new Uint8Array(bytes)[0] === 0x1f) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer();
  }
  return bytes;
}

// One inference at a time. Disposing the worker also releases the WASM heap.
// Only model bytes and downsampled, letterboxed pixels cross this boundary.
export async function openDetector(signal: AbortSignal) {
  signal.throwIfAborted();
  if (!window.Worker || !window.WebAssembly) throw new Error('当前设备缺少本机识别支持。');
  const [wasm, model] = await Promise.all([
    asset('ort-1.31.1.wasm.gz', signal),
    asset('nanodet-2022nov.onnx', signal),
  ]);
  signal.throwIfAborted();
  const worker = new Detector();
  const stop = () => worker.terminate();
  signal.addEventListener('abort', stop, { once: true });
  function send(message: Task, transfer: Transferable[]) {
    return new Promise<Reply>((resolve, reject) => {
      signal.throwIfAborted();
      const cancel = () => fail();
      const timer = setTimeout(cancel, 45000);
      function finish() {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        worker.onmessage = worker.onmessageerror = worker.onerror = null;
      }
      function fail() {
        finish();
        stop();
        reject(new Error('当前浏览器无法完成本机识别。'));
      }
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (data.kind === 'error') return fail();
        finish();
        resolve(data);
      };
      worker.onerror = (e) => {
        e.preventDefault();
        fail();
      };
      worker.onmessageerror = fail;
      signal.addEventListener('abort', cancel, { once: true });
      try {
        worker.postMessage(message, transfer);
      } catch {
        fail();
      }
    });
  }
  try {
    await send({ kind: 'load', wasm, model }, [wasm, model]);
  } catch (e) {
    stop();
    throw e;
  }
  const input = document.createElement('canvas');
  input.width = input.height = side;
  const ctx = input.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  async function run(image: HTMLCanvasElement, crop: Rect) {
    const frame = letterbox(crop.w, crop.h);
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, side, side);
    ctx.drawImage(image, crop.x, crop.y, crop.w, crop.h, frame.x, frame.y, frame.w, frame.h);
    const pixels = ctx.getImageData(0, 0, side, side).data;
    const out = await send({ kind: 'frame', pixels, frame }, [pixels.buffer]);
    if (out.kind !== 'result') throw new Error('未收到识别结果。');
    return out.items.map(({ box, ...item }) => ({
      ...item,
      box: {
        x: (crop.x + box.x * crop.w) / image.width,
        y: (crop.y + box.y * crop.h) / image.height,
        w: (box.w * crop.w) / image.width,
        h: (box.h * crop.h) / image.height,
      },
    }));
  }
  return async (image: HTMLCanvasElement, crop: Rect) => {
    const items = await run(image, crop);
    const { width, height } = image;
    const regions = detailRegions(items, crop, width, height);
    const details = [];
    for (const region of regions) {
      const { x, y, w, h } = region;
      details.push({
        region,
        items: await run(image, { x: x * width, y: y * height, w: w * width, h: h * height }),
      });
    }
    return refine(items, details);
  };
}
