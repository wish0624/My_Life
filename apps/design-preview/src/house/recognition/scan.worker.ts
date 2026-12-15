import { recognize, type ScanInput } from './recognize';

self.onmessage = (event: MessageEvent<ScanInput>) => {
  try {
    self.postMessage({ draft: recognize(event.data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : '未能识别图纸，请换一张再试。' });
  }
};
