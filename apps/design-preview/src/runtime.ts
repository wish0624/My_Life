// The standalone review runs from one file and has its own browser storage namespace.
export const standalone = import.meta.env.MODE === 'standalone';
export const archivePath = standalone ? '' : '/design-preview';
export const profileKey = standalone ? 'mylife.review.v2.profile' : 'mylife.profile';
export const motionKey = standalone ? 'mylife.review.v2.reduce' : 'mylife.reduce';
export const homeKey = standalone ? 'mylife-review-v2-home-storage' : 'mylife-home-storage';
export const wardrobeKey = standalone ? 'mylife-review-v2-wardrobe' : 'mylife-wardrobe';

declare global {
  interface Window { __mylifeAssets: Record<string, string> }
}

export function mediaUrl(path: string) {
  if (!standalone || !path.startsWith('/assets/')) return path;
  const url = window.__mylifeAssets[path];
  if (!url) throw new Error('离线预览缺少素材 ' + path);
  return url;
}
