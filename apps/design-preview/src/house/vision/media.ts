import { mediaUrl } from '../../runtime';
import { contentRect, distinctFrames, probe, sampleTimes } from './frames';
import { openDetector } from './inference';
import type { Detection } from './detect';

export const samplePhoto = mediaUrl('/assets/vision/lakehouse.webp');
export type Source = File | 'photo' | 'video';
export type Frame = {
  time: number;
  width: number;
  height: number;
  image: string;
  thumb: string;
  detections: Detection[];
  manualOnly: boolean;
};
export type Progress = { message: string; preview?: string; fraction: number };
type Update = (progress: Progress) => void;
const imageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/avif'];
const videoTypes = ['video/mp4', 'video/webm', 'video/quicktime'];
export const accepted = [...imageTypes, ...videoTypes].join(',');
export const maxFrames = 16;

function dimensions(width: number, height: number, limit: number) {
  if (!width || !height || width * height > 64_000_000)
    throw new Error('画面太大或尺寸无效，请缩小图片或视频后重试。');
  const ratio = Math.min(1, limit / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
}
function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('无法读取画面，请关闭其他标签页后重试。');
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  return ctx;
}
function capture(source: HTMLImageElement | HTMLVideoElement) {
  const { width, height } =
    source instanceof HTMLVideoElement
      ? dimensions(source.videoWidth, source.videoHeight, 1440)
      : dimensions(source.naturalWidth, source.naturalHeight, 1440);
  const ctx = surface(width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return ctx.canvas;
}
function thumbnail(source: HTMLCanvasElement) {
  const { width, height } = dimensions(source.width, source.height, 220);
  const small = surface(width, height);
  small.drawImage(source, 0, 0, width, height);
  return small.canvas.toDataURL('image/jpeg', 0.8);
}
function waitFor(
  target: HTMLVideoElement | HTMLImageElement,
  event: string,
  start: () => void,
  signal: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const timeout = setTimeout(fail, 18000);
    const listeners = new AbortController();
    function finish() {
      clearTimeout(timeout);
      listeners.abort();
      signal.removeEventListener('abort', fail);
    }
    function fail() {
      finish();
      reject(
        new Error(
          target instanceof HTMLVideoElement
            ? '无法解码视频。请改用 H.264 编码的 MP4 或 WebM。'
            : '无法解码照片。请重新导出为 JPG、PNG 或 WebP。',
        ),
      );
    }
    target.addEventListener(
      event,
      () => {
        finish();
        resolve();
      },
      { signal: listeners.signal },
    );
    target.addEventListener('error', fail, { signal: listeners.signal });
    signal.addEventListener('abort', fail, { once: true });
    try {
      start();
    } catch {
      fail();
    }
  });
}

// The file is only ever assigned to a private blob URL. Metadata, the raw
// media and decoded thumbnails have the lifetime of the analysis view.
export async function analyze(source: Source, signal: AbortSignal, update: Update) {
  signal.throwIfAborted();
  const file = source instanceof File ? source : null;
  const video = file ? videoTypes.includes(file.type) : source === 'video';
  if (file && !video && !imageTypes.includes(file.type))
    throw new Error('请选择 JPG、PNG、WebP、AVIF 照片或 MP4、WebM、MOV 视频。');
  if (file && (!file.size || file.size > (video ? 1024 : 45) * 1024 * 1024))
    throw new Error('文件为空或过大。请选择 45 MB 以内的照片或 1 GB 以内的视频。');
  const url = file
    ? URL.createObjectURL(file)
    : video
      ? mediaUrl('/assets/vision/lakehouse.mp4')
      : samplePhoto;
  const player = video ? document.createElement('video') : null;
  const image = player ? null : new Image();
  signal.addEventListener(
    'abort',
    () => {
      if (player) {
        player.pause();
        player.removeAttribute('src');
        player.load();
      }
      image?.removeAttribute('src');
      if (file) URL.revokeObjectURL(url);
    },
    { once: true },
  );
  async function seek(time: number) {
    signal.throwIfAborted();
    if (player && (player.seeking || Math.abs(time - player.currentTime) > 0.0001))
      await waitFor(
        player,
        'seeked',
        () => {
          player.currentTime = time;
        },
        signal,
      );
  }
  let times = [0];
  if (player) {
    player.muted = true;
    player.playsInline = true;
    player.preload = 'auto';
    await waitFor(
      player,
      'loadeddata',
      () => {
        player.src = url;
      },
      signal,
    );
    dimensions(player.videoWidth, player.videoHeight, 1440);
    if (player.duration > 15 * 60) throw new Error('视频超过 15 分钟，请截取一段房间画面再试。');
    const schedule = sampleTimes(player.duration);
    const tiny = surface(36, 24);
    const probes = [];
    const preview = thumbnail(capture(player));
    for (const time of schedule) {
      await seek(time);
      probes.push(probe(player, tiny, time));
      update({ message: '正在挑选不同画面', preview, fraction: (probes.length / schedule.length) * 0.2 });
    }
    times = distinctFrames(probes);
    await seek(times[0]);
  } else if (image) {
    await waitFor(
      image,
      'load',
      () => {
        image.src = url;
      },
      signal,
    );
  }
  const first = capture((player ?? image)!);
  update({ message: '正在加载本机模型', preview: thumbnail(first), fraction: 0.24 });
  let predict = await openDetector(signal).catch(() => null);
  async function take(time: number, initial?: HTMLCanvasElement): Promise<Frame> {
    await seek(time);
    const canvas = initial ?? capture((player ?? image)!);
    let detections: Detection[] = [];
    if (predict) {
      try {
        detections = await predict(canvas, contentRect(canvas));
      } catch {
        predict = null;
      }
    }
    signal.throwIfAborted();
    return {
      time,
      width: canvas.width,
      height: canvas.height,
      image: canvas.toDataURL('image/jpeg', 0.91),
      thumb: thumbnail(canvas),
      detections,
      manualOnly: !predict,
    };
  }
  const frames: Frame[] = [];
  for (const time of times) {
    const n = frames.length;
    update({
      message: player ? '正在分析画面 ' + (n + 1) + ' / ' + times.length : '正在识别照片',
      preview: frames.at(-1)?.thumb ?? thumbnail(first),
      fraction: 0.34 + (0.65 * n) / times.length,
    });
    frames.push(await take(time, n === 0 ? first : undefined));
  }
  return { frames, take, videoUrl: player ? url : undefined, example: !file };
}
export type Session = Awaited<ReturnType<typeof analyze>>;
