import { createFurniture, initialHome } from '../storage/inventory';
import type { Home } from '../storage/inventory';

const living = ['living-sideboard', 'living-trunk'];
// The account version starts with only a study. Viewing a sample must not
// seed real inventory, resurrect discarded furniture or repurpose a custom room.
export function canEnable(home: Home, id: string) {
  const closet = id === 'closet';
  if (!closet && !living.includes(id)) return false;
  const ids = closet ? [id] : living;
  if (home.rooms.some((r) => (!closet && r.id === 'living') || r.furniture.some((f) => ids.includes(f.id))))
    return false;
  return !home.trash.some(
    (t) =>
      (t.kind === 'furniture' && ids.includes(t.value.id)) ||
      (t.kind === 'room' &&
        ((!closet && t.value.id === 'living') || t.value.furniture.some((f) => ids.includes(f.id)))),
  );
}

export function enableSampleStorage(home: Home, id: string) {
  if (home.rooms.some((r) => r.furniture.some((f) => f.id === id))) return false;
  if (!canEnable(home, id)) throw new Error('请在房间管理中查看原家具或回收站。');
  const name = id === 'closet' ? '卧室' : '客厅';
  if (home.rooms.some((r) => r.name === name)) throw new Error('已有同名' + name + '，请在房间管理中核对名称。');
  if (name === '客厅') {
    const room = initialHome().rooms.find((r) => r.id === 'living')!;
    for (const f of room.furniture)
      for (const d of f.drawers) {
        d.id = crypto.randomUUID();
        d.items = [];
        d.boxes = [];
      }
    home.rooms.push(room);
  } else {
    const wardrobe = createFurniture('bookcase', 4.2, 0.62);
    wardrobe.id = 'closet';
    wardrobe.name = '卧室衣柜';
    wardrobe.drawers.forEach((d, i) => {
      d.name = ['顶层储物', '挂衣区', '底层收纳'][i];
    });
    home.rooms.push({
      id: crypto.randomUUID(),
      name,
      kind: '3d',
      furniture: [wardrobe],
      world: { blocks: [], chest: [4, 1], chestY: 0 },
    });
  }
}
