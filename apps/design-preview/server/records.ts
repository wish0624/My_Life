import { hasVisibleText, readableName } from '../src/names';
import { z } from 'zod';
import { id, parseHome, photoFields, privateImage } from '../src/storage/validation';

const name = z.string().trim().min(1).max(100).refine(hasVisibleText);
const timestamp = z.number().int().min(0).max(8640000000000000);
const image = z.string().regex(privateImage);
const picture = { id, name, image, thumb: image, createdAt: timestamp, sample: z.boolean().optional() };
const garment = z.object({
  ...picture, updatedAt: timestamp, favorite: z.boolean(),
  category: z.enum(['top', 'bottom', 'dress', 'outer', 'shoes', 'accessory']),
  seasons: z.array(z.enum(['春', '夏', '秋', '冬'])).max(4), tags: z.array(name).max(100),
  note: z.string().max(4000), color: z.string().max(100),
}).strict();
const outfit = z.object({
  id, name, garmentIds: z.array(id).max(250), avatarId: id.optional(), createdAt: timestamp, updatedAt: timestamp,
}).strict();
const wardrobe = z.object({
  garments: z.array(garment).max(5000), avatars: z.array(z.object(picture).strict()).max(1000), outfits: z.array(outfit).max(5000),
  meta: z.object({ currentAvatar: id.optional(), draft: z.array(id).max(250).optional(), seeded: z.boolean().optional() }).strict(),
}).strict();
const profile = z.object({ name: z.string().transform(readableName) }).strict();

export const write = z.object({
  revision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1), data: z.unknown(), snapshot: z.boolean().optional(),
}).strict();

export function validate(kind: string, value: unknown, revision: number) {
  if (kind === 'profile') return { data: profile.parse(value), photos: [] };
  if (kind === 'home') {
    const data = parseHome(value, 'server');
    data.revision = revision + 1;
    return { data, photos: photoFields(data).map(p => p.photo!).filter(photo => privateImage.test(photo)) };
  }
  if (kind !== 'wardrobe') throw new Error('未知的数据类型。');
  const data = wardrobe.parse(value);
  const ids = [...data.avatars, ...data.garments, ...data.outfits].map(item => item.id);
  if (new Set(ids).size !== ids.length) throw new Error('重复的衣橱记录。');
  return { data, photos: [...data.garments, ...data.avatars].flatMap(item => [item.image, item.thumb]) };
}
