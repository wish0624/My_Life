import { planIssue } from '../house/floorPlan';
import { hasVisibleText } from '../names';
import { z } from 'zod';
import { maxBoxDepth, maxQuantity, upgradeHome } from './inventory';
import type { Home, SubBox } from './inventory';

export const id = z.string().regex(/^[A-Za-z0-9_-]{1,180}$/);
const time = z.number().int().min(0).max(8640000000000000);
const label = z.string().min(1).max(120).refine(hasVisibleText);
const day = z.string().date();
const asset = /^\/assets\/storage-studio\/item-(?:keys|passport|charger|ssd|cable|cream|camera|headphones)\.webp$/;
export const privateImage = /^\/api\/images\/[a-f0-9]{64}$/;
export const inlineImage = /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+=*$/;
const photo = z.string().max(6 * 1024 * 1024).refine(p => asset.test(p) || inlineImage.test(p) || privateImage.test(p));
const item = z.object({
  id, name: label, note: z.string().max(4000), quantity: z.number().int().min(1).max(maxQuantity).optional(),
  photo: photo.optional(), updatedAt: time.optional(), sample: z.boolean().optional(),
  tags: z.array(z.string().trim().min(1).max(24)).max(20).optional(), expiresOn: day.optional(), remindOn: day.optional(),
}).strict().refine(i => !i.expiresOn || !i.remindOn || i.remindOn <= i.expiresOn);
const contents = { id, name: label, items: z.array(item).max(10000) };
// Bound recursion in the parser itself, before visiting a potentially untrusted subtree.
function boxSchema(depth: number): z.ZodType<SubBox> {
  return z.object({ ...contents, boxes: z.array(depth < maxBoxDepth ? boxSchema(depth + 1) : z.never()).max(1000).optional() }).strict();
}
const box = boxSchema(1);
const drawer = z.object({ ...contents, name: label.optional(), boxes: z.array(box).max(1000).optional() }).strict();
const percent = z.number().min(0).max(100).optional();
const furniture = z.object({
  id, name: label, drawers: z.array(drawer).min(1).max(6),
  kind: z.enum(['bookcase', 'sideboard', 'pegboard', 'cart', 'trunk']),
  finish: z.enum(['oak', 'walnut', 'linen', 'sage']),
  x: z.number().min(0).max(12), z: z.number().min(0).max(10), turn: z.number().int().min(0).max(3),
  hx: percent, hy: percent,
}).strict();
const grid = (max: number) => z.number().int().min(0).lt(max);
const room = z.object({
  id, name: label, kind: z.enum(['3d', 'photo']), photo: photo.optional(), furniture: z.array(furniture).max(100),
  world: z.object({
    blocks: z.array(z.tuple([grid(12), grid(8), grid(10), z.enum(['oak', 'stone', 'brick', 'glass', 'leaf', 'light'])])).max(960),
    chest: z.tuple([grid(12), grid(10)]), chestY: grid(8),
  }).strict(),
}).strict().refine(r => r.kind !== 'photo' || !!r.photo);
const trashInfo = { id, path: z.string().max(2400), deletedAt: time, index: z.number().int().nonnegative() };
const trash = z.discriminatedUnion('kind', [
  z.object({ ...trashInfo, kind: z.literal('room'), value: room }).strict(),
  z.object({ ...trashInfo, kind: z.literal('furniture'), roomId: id, value: furniture }).strict(),
  z.object({ ...trashInfo, kind: z.literal('box'), roomId: id, drawerId: id, value: box }).strict(),
  z.object({ ...trashInfo, kind: z.literal('item'), roomId: id, drawerId: id, value: item }).strict(),
]);
const unit = z.number().min(0).max(10000);
const opening = z.object({
  id, roomId:id, edge:z.number().int().min(0).max(63), kind:z.enum(['door','window']),
  offset:unit, width:unit.min(.2), height:unit.min(.2), sill:unit,
}).strict();
const floorPlan = z.object({
  width: unit.min(1), height: unit.min(1), photo: photo.optional(),
  scale: z.number().min(0).max(300), ceiling: z.number().min(2).max(6),
  openings:z.array(opening).max(128).optional(), thickness:z.number().min(.06).max(.5).optional(),
  rooms: z.array(z.object({ id, name: label, points: z.array(z.tuple([unit, unit])).min(3).max(64) }).strict()).max(32),
}).strict().refine(plan => (plan.openings?.length ?? 0) <= 128 && plan.rooms.length <= 32 && plan.rooms.every(r => r.points.length <= 64) && !planIssue(plan));
const schema = z.object({
  floorPlan: floorPlan.optional(),
  version: z.literal(2), revision: time, rooms: z.array(room).min(1).max(100), trash: z.array(trash).max(10000),
}).strict();

// Iterate only through validated objects. A tag or a note that looks like a URL is never a file reference.
export function photoFields(home: Home) {
  const fields: { photo?: string }[] = [];
  function visit(node: unknown) {
    if (node && typeof node === 'object') {
      if ('photo' in node && typeof node.photo === 'string') fields.push(node as { photo: string });
      for (const child of Object.values(node)) visit(child);
    }
  }
  visit(home);
  return fields;
}

export function parseHome(input: unknown, mode: 'device' | 'server' | 'portable'): Home {
  const result = schema.safeParse(mode === 'server' ? input : upgradeHome(input));
  if (!result.success) throw new Error('收纳记录格式有误。请检查名称、数量、日期、照片与层级。');
  const home: Home = result.data;
  const seen = new Set<string>();
  function unique(value: unknown, scope: string) {
    if (value && typeof value === 'object') {
      if ('id' in value) {
        const key = scope + ':' + value.id;
        if (seen.has(key)) throw new Error('收纳记录中存在重复编号，已停止写入。');
        seen.add(key);
      }
      for (const [key, child] of Object.entries(value)) {
        // All movable contents share one id space, even in the recycle bin.
        unique(child, key === 'value' ? 'content' : scope);
      }
    }
  }
  unique(home.rooms, 'content');
  unique(home.trash, 'trash');
  for (const { photo } of photoFields(home)) {
    if (photo && !asset.test(photo) && !(mode === 'server' ? privateImage : inlineImage).test(photo)) {
      throw new Error('照片来源无效，请选择包含照片的完整备份。');
    }
  }
  return home;
}
