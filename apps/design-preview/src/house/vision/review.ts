import type { FloorPlan } from '../floorPlan';
import type { Detection, Rect } from './detect';
import type { Frame } from './media';

export type Mark = {
  id: string;
  time: number;
  box: Rect;
  name: string;
  room: string;
  // Only a human can say whether two observations show the same object.
  group?: string;
  initial?: Detection;
};
export function newMark(time: number, box: Rect, initial?: Detection): Mark {
  return { id: crypto.randomUUID(), time, box, name: initial?.name ?? '', room: '', initial };
}
export function suggestions(frame: Frame) {
  return frame.detections.map((d) => newMark(frame.time, d.box, d));
}
export function amend(
  items: Mark[],
  target: Mark,
  patch: Partial<Pick<Mark, 'name' | 'room' | 'box' | 'group'>>,
) {
  const shared = 'name' in patch || 'room' in patch;
  return items.map((m) =>
    m.id === target.id || (shared && target.group && target.group === m.group) ? { ...m, ...patch } : m,
  );
}
export function groups(items: Mark[]) {
  const byId = new Map<string, Mark[]>();
  for (const m of items) {
    if (!m.group) continue;
    if (!byId.has(m.group)) byId.set(m.group, []);
    byId.get(m.group)!.push(m);
  }
  return [...byId.values()];
}
export function matches(confirmed: Mark[][], target: Mark) {
  return confirmed.filter(
    (group) =>
      !group.some((m) => m.time === target.time) &&
      (!target.room || group[0].room === target.room) &&
      (target.name.trim() === group[0].name.trim() ||
        (target.initial && target.initial.name === group[0].initial?.name)),
  );
}
export function link(items: Mark[], target: Mark, owner: Mark) {
  return items.map((m) =>
    m.id === target.id ? { ...m, group: owner.group, name: owner.name, room: owner.room } : m,
  );
}
const round = (value: number) => Math.round(value * 100000) / 100000;
// Explicit allow-list. No source path, file name, pixels, media URLs, EXIF,
// account identifiers, floor-plan geometry or unconfirmed guesses in exports.
export function observations(items: Mark[], plan: FloorPlan, video: boolean, example: boolean) {
  return {
    format: 'mylife.observations/v1',
    media: video ? 'video' : 'photo',
    example,
    coordinates: 'normalized-top-left-xywh',
    items: groups(items).map((group) => ({
      name: group[0].name.trim(),
      room: plan.rooms.find((r) => r.id === group[0].room)?.name ?? null,
      observations: group.map(({ time, box, initial, name }) => ({
        seconds: video ? round(time) : null,
        box: [box.x, box.y, box.w, box.h].map(round),
        origin: !initial ? 'manual' : initial.name === name.trim() ? 'confirmed' : 'renamed',
      })),
    })),
  };
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
export type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se';
export function transform(box: Rect, handle: Handle, dx: number, dy: number): Rect {
  const { x, y, w, h } = box;
  if (handle === 'move') return { ...box, x: clamp(x + dx, 0, 1 - w), y: clamp(y + dy, 0, 1 - h) };
  const west = handle.endsWith('w'),
    north = handle.startsWith('n');
  const left = west ? clamp(x + dx, 0, x + w - 0.01) : x;
  const top = north ? clamp(y + dy, 0, y + h - 0.01) : y;
  const right = west ? x + w : clamp(x + w + dx, x + 0.01, 1);
  const bottom = north ? y + h : clamp(y + h + dy, y + 0.01, 1);
  return { x: left, y: top, w: right - left, h: bottom - top };
}
export function drawRect(x: number, y: number, u: number, v: number): Rect {
  const w = Math.abs(x - u),
    h = Math.abs(y - v);
  if (w < 0.015 || h < 0.015)
    return { x: clamp(x - 0.11, 0, 0.78), y: clamp(y - 0.11, 0, 0.78), w: 0.22, h: 0.22 };
  return { x: Math.min(x, u), y: Math.min(y, v), w, h };
}
