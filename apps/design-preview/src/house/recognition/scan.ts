import ScanWorker from './scan.worker?worker&inline';
import type { FloorPlan } from '../floorPlan';
import { recognize, type Candidate, type ScanInput } from './recognize';
import type { Sensitivity } from './raster';

export type Options = { preset: Sensitivity; straighten: boolean };
export const defaultOptions: Options = { preset: 'normal', straighten: true };

function detect(input: ScanInput, signal: AbortSignal) {
  return new Promise<Candidate>((resolve, reject) => {
    let worker: Worker | undefined;
    function finish() {
      worker?.terminate();
      signal.removeEventListener('abort', cancel);
    }
    function cancel() {
      finish();
      reject(signal.reason);
    }
    function fallback() {
      finish();
      try {
        signal.throwIfAborted();
        resolve(recognize(input));
      } catch (error) {
        reject(error);
      }
    }
    if (!window.Worker) return void fallback();
    try {
      worker = new ScanWorker();
      signal.addEventListener('abort', cancel, { once: true });
      worker.onmessage = ({ data }: MessageEvent<{ draft: Candidate } | { error: string }>) => {
        finish();
        if ('error' in data) reject(new Error(data.error));
        else resolve(data.draft);
      };
      worker.onerror = (event) => {
        event.preventDefault();
        void fallback();
      };
      worker.onmessageerror = fallback;
      // Keep the source available for WebViews that block blob workers.
      worker.postMessage(input);
    } catch {
      void fallback();
    }
  });
}

export async function scan(source: FloorPlan, options: Options, signal: AbortSignal): Promise<Candidate> {
  if (!source.photo) throw new Error('请先导入一张平面户型图。');
  const bitmap = new Image();
  bitmap.src = source.photo;
  try {
    await bitmap.decode();
  } catch {
    throw new Error('底图读取失败，请重新导入图片。');
  }
  signal.throwIfAborted();
  const canvas = document.createElement('canvas');
  const factor = Math.min(1, 1600 / Math.max(source.width, source.height));
  const width = (canvas.width = Math.max(1, Math.round(source.width * factor)));
  const height = (canvas.height = Math.max(1, Math.round(source.height * factor)));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('无法读取图像像素。请释放内存后重试。');
  ctx.drawImage(bitmap, 0, 0, width, height);
  const draft = await detect(
    {
      image: { width, height, pixels: ctx.getImageData(0, 0, width, height).data },
      source: {
        width: source.width,
        height: source.height,
        scale: source.scale,
        ceiling: source.ceiling,
        thickness: source.thickness,
      },
      ...options,
    },
    signal,
  );
  signal.throwIfAborted();
  const { plan, rotation } = draft;
  if (rotation) {
    // Use the same centred transform as the detector. Only the adopted draft
    // gets this rectified image. Discarding it restores the exact source.
    const ratio = Math.min(1, 2600 / Math.max(plan.width, plan.height));
    canvas.width = Math.max(1, Math.round(plan.width * ratio));
    canvas.height = Math.max(1, Math.round(plan.height * ratio));
    ctx.scale(canvas.width / plan.width, canvas.height / plan.height);
    ctx.translate(plan.width / 2, plan.height / 2);
    ctx.rotate(rotation);
    ctx.drawImage(bitmap, -source.width / 2, -source.height / 2, source.width, source.height);
    plan.photo = canvas.toDataURL('image/webp', 0.92);
  } else plan.photo = source.photo;
  return draft;
}
