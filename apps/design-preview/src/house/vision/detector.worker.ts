import * as ort from 'onnxruntime-web/wasm';
import { consensus, decode, normalize, side } from './detect';
import type { Task, Reply } from './inference';

let model: ort.InferenceSession;
const post = (reply: Reply) => self.postMessage(reply);

async function predict(pixels: Uint8ClampedArray, frame: Extract<Task, { kind: 'frame' }>['frame']) {
  const input = new ort.Tensor('float32', normalize(pixels), [1, 3, side, side]);
  const results = await model.run({ [model.inputNames[0]]: input });
  try {
    return decode(
      Object.values(results).map((t) => ({ dims: t.dims, data: t.data as Float32Array })),
      frame,
      0.225,
    );
  } finally {
    for (const t of Object.values(results)) t.dispose();
    input.dispose();
  }
}
self.onmessage = async ({ data }: MessageEvent<Task>) => {
  try {
    if (data.kind === 'load') {
      ort.env.logLevel = 'error';
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      ort.env.wasm.wasmBinary = data.wasm;
      model = await ort.InferenceSession.create(new Uint8Array(data.model), {
        executionProviders: ['wasm'],
        logSeverityLevel: 3,
      });
      post({ kind: 'ready' });
      return;
    }
    const { pixels, frame } = data;
    const items = await predict(pixels, frame);
    const words = new Uint32Array(pixels.buffer);
    for (let row = 0; row < side; row++) words.subarray(row * side, (row + 1) * side).reverse();
    const flipped = await predict(pixels, { ...frame, x: side - frame.x - frame.w });
    post({ kind: 'result', items: consensus(items, flipped) });
  } catch {
    post({ kind: 'error' });
  }
};
