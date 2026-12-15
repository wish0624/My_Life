// Coordinates are CSS pixels measured from the viewport centre. The underlying
// observations always stay in normalized, uncropped image coordinates.
export type Point = { x: number; y: number };
export type View = Point & { zoom: number };
export type Area = { width: number; height: number };
export const fit: View = { x: 0, y: 0, zoom: 1 };
export const maxZoom = 6;

export function contain(image: Area, viewport: Area) {
  const scale = Math.min(viewport.width / image.width, viewport.height / image.height);
  return { width: image.width * scale, height: image.height * scale };
}

export function gesture(points: Map<number, Point>) {
  const [a, b] = points.values();
  return b
    ? {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      }
    : { ...a, span: 1 };
}

export function reposition(
  viewport: Area,
  image: Area,
  view: View,
  factor: number,
  from: Point = fit,
  to: Point = from,
): View {
  const zoom = Math.max(1, Math.min(maxZoom, factor * view.zoom));
  if (zoom === 1) return fit;
  const { width, height } = contain(image, viewport);
  const limit = (offset: number, size: number, available: number) => {
    const range = Math.max(0, (size * zoom - available) / 2);
    return Math.max(-range, Math.min(range, offset));
  };
  const scale = zoom / view.zoom;
  return {
    zoom,
    x: limit(to.x + (view.x - from.x) * scale, width, viewport.width),
    y: limit(to.y + (view.y - from.y) * scale, height, viewport.height),
  };
}
