import { allDrawers, drawerAt, flattenSlots, homeName, locateSlot, maxBoxDepth, roomById, slotPath } from './inventory';
import { nextPin, positionFurniture, positionPin } from './layout';
import type { Drawer, Furniture, Home, Item, Position, SubBox, TrashEntry, TrashValue } from './inventory';

export function dateKey(offset = 0, now = new Date()) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function notice(item: Item, today = dateKey(), soon = dateKey(7)) {
  if (item.expiresOn && item.expiresOn < today) return '已过期';
  if (item.expiresOn === today) return '今天到期';
  if (item.remindOn && item.remindOn <= today) return '待提醒';
  if (item.expiresOn && item.expiresOn <= soon) return '即将到期';
  return '';
}

export function parseTags(text: string) {
  const tags = [...new Set(text.trim().split(/[,，、\s#]+/).filter(Boolean))];
  if (tags.length > 20 || tags.some(tag => tag.length > 24)) throw new Error('最多填写 20 个标签，每个不超过 24 个字。');
  return tags;
}

export function unchanged(previous: unknown, current: unknown) {
  if (JSON.stringify(previous) !== JSON.stringify(current)) {
    throw new Error('这条记录已在其他位置修改，草稿已保留。请核对最新内容后重新编辑。');
  }
}

export function findFurniture(home: Home, roomId: string, id: string) {
  const f = roomById(home, roomId).furniture.find(f => f.id === id);
  if (!f) throw new Error('家具已移动或删除，请重新选择。');
  return f;
}

export function replaceLayers(f: Furniture, layers: Pick<Drawer, 'id' | 'name'>[]) {
  if (!layers.length || layers.length > 6) throw new Error('请保留 1 至 6 层。');
  const retained = layers.map(({ id, name }) => {
    if (!name?.trim()) throw new Error('请填写每一层的名称。');
    const existing = f.drawers.find(d => d.id === id);
    return { id, name: name.trim(), items: existing?.items ?? [], boxes: existing?.boxes ?? [] };
  });
  for (const old of f.drawers) {
    if (retained.some(d => d.id === old.id)) continue;
    const last = retained[retained.length - 1];
    last.items.push(...old.items);
    last.boxes.push(...(old.boxes ?? []));
  }
  f.drawers = retained;
}

export function boxHeight(box: SubBox): number {
  return 1 + Math.max(0, ...(box.boxes ?? []).map(boxHeight));
}

function placeBox(home: Home, box: SubBox, to: Position, index?: number) {
  const target = locateSlot(home, to);
  if (!target) throw new Error('目标位置已不存在，请重新选择。');
  if (flattenSlots(box).some(child => child.id === to.drawerId)) throw new Error('不能把收纳盒放入自身或自己的子盒。');
  if (target.boxes.length + boxHeight(box) > maxBoxDepth) throw new Error('子盒最多嵌套 ' + maxBoxDepth + ' 层。');
  const boxes = (target.box ?? target.layer).boxes ??= [];
  if (boxes.some(b => b.name === box.name)) throw new Error('这里已经有同名收纳盒。');
  boxes.splice(index ?? boxes.length, 0, box);
}

export function saveBox(home: Home, target: Position, name: string, origin?: Position, previous?: SubBox) {
  const box: SubBox = { id: crypto.randomUUID(), name: name.trim(), items: [], boxes: [] };
  if (!box.name) throw new Error('请填写收纳盒名称。');
  if (origin) {
    const from = locateSlot(home, origin);
    if (!from?.box) throw new Error('原来的收纳盒已移动或删除。');
    unchanged(previous, from.box);
    const sameParent = from.parent.id === target.drawerId;
    if (flattenSlots(from.box).some(d => d.id === target.drawerId)) throw new Error('不能放入自身或自己的子盒。');
    const index = from.parent.boxes!.indexOf(from.box);
    from.parent.boxes!.splice(index, 1);
    placeBox(home, { ...from.box, name: box.name }, target, sameParent ? index : undefined);
    return from.box.id;
  }
  placeBox(home, box, target);
  return box.id;
}

export function saveItem(home: Home, target: Position, data: Item, origin: Position, previous?: Item) {
  const destination = drawerAt(home, target);
  let index = destination.items.length;
  if (previous) {
    const source = drawerAt(home, origin);
    const old = source.items.findIndex(i => i.id === previous.id);
    unchanged(previous, source.items[old]);
    source.items.splice(old, 1);
    if (source.id === destination.id) index = old;
  }
  destination.items.splice(index, 0, { ...data, updatedAt: Date.now() });
}

export function recycle(home: Home, entry: TrashValue, index: number, path: string) {
  const id = crypto.randomUUID();
  home.trash.unshift({ ...entry, path, index, deletedAt: Date.now(), id });
  return id;
}

export function removeRoom(home: Home, roomId: string) {
  if (home.rooms.length === 1) throw new Error('请至少保留一个房间。');
  const room = roomById(home, roomId);
  const index = home.rooms.indexOf(room);
  home.rooms.splice(index, 1);
  return recycle(home, { kind: 'room', value: room }, index, homeName);
}

export function removeFurniture(home: Home, roomId: string, id: string) {
  const room = roomById(home, roomId);
  const f = findFurniture(home, roomId, id);
  const index = room.furniture.indexOf(f);
  room.furniture.splice(index, 1);
  return recycle(home, { kind: 'furniture', value: f, roomId }, index, room.name);
}

export function removeBox(home: Home, origin: Position) {
  const from = locateSlot(home, origin);
  if (!from?.box) throw new Error('原来的收纳盒已不存在。');
  const index = from.parent.boxes!.indexOf(from.box);
  from.parent.boxes!.splice(index, 1);
  return recycle(home, { kind: 'box', value: from.box, roomId: origin.roomId, drawerId: from.parent.id },
    index, slotPath(from.room, from.furniture, from.layerIndex, from.boxes.slice(0, -1)));
}

export type BulkAction = { kind: 'delete' } | { kind: 'move'; target: Position } | { kind: 'tag'; tags: string[] } | { kind: 'dismiss' };
export type Selection = { item: Item; drawerId: string };

export function organize(home: Home, selected: Selection[], action: BulkAction) {
  const ids = new Map(selected.map(row => [row.item.id, row]));
  const trashIds: string[] = [];
  const destination = action.kind === 'move' ? drawerAt(home, action.target) : null;
  const moved: Item[] = [];
  for (const slot of allDrawers(home)) {
    for (let index = slot.items.length - 1; index >= 0; index--) {
      const item = slot.items[index];
      const match = ids.get(item.id);
      if (!match) continue;
      unchanged(match, { item, drawerId: slot.drawerId });
      ids.delete(item.id);
      if (action.kind === 'delete') {
        slot.items.splice(index, 1);
        trashIds.unshift(recycle(home, { kind: 'item', value: item, roomId: slot.roomId, drawerId: slot.drawerId }, index, slot.path));
      } else {
        if (action.kind === 'move') {
          if (slot.drawerId === destination!.id) continue;
          slot.items.splice(index, 1);
          moved.unshift(item);
        } else if (action.kind === 'tag') {
          item.tags = parseTags([...(item.tags ?? []), ...action.tags].join(' '));
        } else delete item.remindOn;
        item.updatedAt = Date.now();
      }
    }
  }
  if (ids.size) throw new Error('部分物品已移走，未改动任何记录。请重新选择。');
  destination?.items.push(...moved);
  return trashIds;
}

export function restore(home: Home, id: string, fallback?: Position) {
  const index = home.trash.findIndex(t => t.id === id);
  if (index < 0) throw new Error('记录已恢复或清除。');
  const entry = home.trash[index];
  if (entry.kind === 'room') {
    const original = entry.value.name;
    for (let n = 2; home.rooms.some(r => r.name === entry.value.name); n++) {
      entry.value.name = original.slice(0, 32) + ' ' + n;
    }
    home.rooms.splice(entry.index, 0, entry.value);
  } else if (entry.kind === 'furniture') {
    const room = roomById(home, fallback?.roomId ?? entry.roomId);
    const value = entry.value;
    if (room.kind === 'photo') {
      try { positionPin(value, room.furniture, value.hx ?? 50, value.hy ?? 55); }
      catch { Object.assign(value, nextPin(room.furniture)); }
    } else positionFurniture(value, room.furniture, true);
    room.furniture.splice(entry.index, 0, value);
  } else {
    // Follow the original parent even after an entire box has moved to a different room.
    const parent = fallback ?? allDrawers(home).find(d => d.drawerId === entry.drawerId);
    if (!parent) throw new Error('原位置已移除，请先恢复上级或选择其他位置。');
    if (entry.kind === 'box') placeBox(home, entry.value, parent, entry.index);
    else drawerAt(home, parent).items.splice(entry.index, 0, entry.value);
  }
  home.trash.splice(index, 1);
}

export function trashLabel(entry: TrashEntry) {
  return { item: '物品', box: '收纳盒', room: '房间', furniture: '家具' }[entry.kind];
}
