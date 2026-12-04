import type { World } from './roomLayout';
import { gridDepth, gridHeight, gridWidth, tools, topOfColumn } from './roomLayout';

export type Item = { id: string; name: string; note: string; photo?: string; sample?: boolean; updatedAt?: number };
export type Drawer = { id: string; items: Item[] };
export type Finish = 'honey' | 'sage' | 'cherry';
export type Cabinet = { id: string; name: string; width: number; turn: number; finish: Finish; drawers: Drawer[] };
export type Room = { id: string; name: string; cabinet: Cabinet; world: World };
export type Home = { version: 1; revision: number; rooms: Room[] };
export type Position = { roomId: string; drawerId: string };
export const homeName = '我的家';

export function initialHome(): Home {
  const samples = [
    [['passport', '护照', '出国旅行时随身携带'], ['folder', '证件袋', '透明拉链袋，用来装证件']],
    [['key', '备用钥匙', '蓝色挂绳，打开车库侧门'], ['card', '门禁卡', '小区北门的白色卡片']],
    [['charger', '相机充电器', '黑色双槽电池座']],
  ];
  return { version: 1, revision: 0, rooms: [{
    id: 'study', name: '书房', world: { blocks: [], chest: [7, 2], chestY: 0 },
    cabinet: { id: 'window-cabinet', name: '窗边矮柜', width: 245, turn: 0, finish: 'sage',
      drawers: samples.map((group, index) => ({ id: 'drawer-' + (index + 1),
        items: group.map(([id, name, note]) => ({ id, name, note, sample: true })) })) },
  }] };
}

export function drawerName(count: number, index: number) {
  return count === 3 ? ['上层抽屉', '中层抽屉', '下层抽屉'][index] : '第 ' + (index + 1) + ' 层抽屉';
}
export function drawerPath(room: Room, index: number) {
  return [homeName, room.name, room.cabinet.name, drawerName(room.cabinet.drawers.length, index)].join(' › ');
}
export function allDrawers(home: Home) {
  return home.rooms.flatMap(room => room.cabinet.drawers.map((drawer, index) => ({
    roomId: room.id, drawerId: drawer.id, name: drawerName(room.cabinet.drawers.length, index),
    path: drawerPath(room, index), items: drawer.items,
  })));
}
export function searchDrawers(home: Home, query: string) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return allDrawers(home).map(drawer => ({ ...drawer, items: drawer.items.filter(item => {
    const text = [item.name, item.note, drawer.path].join(' ').toLocaleLowerCase();
    return terms.every(term => text.includes(term));
  }) })).filter(drawer => !terms.length || drawer.items.length);
}
export function roomById(home: Home, id: string) {
  const room = home.rooms.find(room => room.id === id);
  if (!room) throw new Error('房间记录已更新，请重新打开。');
  return room;
}
export function drawerAt(home: Home, position: Position) {
  const drawer = roomById(home, position.roomId).cabinet.drawers.find(d => d.id === position.drawerId);
  if (!drawer) throw new Error('抽屉已调整，请重新选择存放位置。');
  return drawer;
}
export function resizeDrawers(cabinet: Cabinet, count: number) {
  const retained = cabinet.drawers.slice(0, count);
  for (const removed of cabinet.drawers.slice(count)) retained[count - 1].items.push(...removed.items);
  while (retained.length < count) retained.push({ id: crypto.randomUUID(), items: [] });
  cabinet.drawers = retained;
}

function inRange(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < max;
}
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function badRecord(): never { throw new Error('无法识别这份记录，请选择从独立版导出的 JSON 文件。'); }

export async function readLegacyRoom(file: File): Promise<Room> {
  const input = await file.text();
  let data: unknown;
  try { data = JSON.parse(input); } catch { return badRecord(); }
  if (!object(data)) return badRecord();
  const wrapped = data.format === 'mylife-legacy-room';
  const sourceId = wrapped && typeof data.sourceId === 'string' ? data.sourceId : undefined;
  const record = wrapped ? data.record : data;
  if (!object(record) || typeof record.room !== 'string' || !record.room.trim() || !object(record.cab)) return badRecord();
  const cab = record.cab;
  if (typeof cab.name !== 'string' || !cab.name.trim() || !inRange(cab.bays, 7) || cab.bays < 1 ||
      !inRange(cab.turn, 4) || typeof cab.width !== 'number' || !Number.isFinite(cab.width) ||
      typeof cab.x !== 'number' || !Number.isFinite(cab.x) || typeof cab.y !== 'number' || !Number.isFinite(cab.y) ||
      !Array.isArray(record.items)) return badRecord();
  const drawers: Drawer[] = Array.from({ length: cab.bays }, (_, i) => ({ id: 'drawer-' + (i + 1), items: [] }));
  const ids = new Set<string>();
  for (const item of record.items) {
    if (!object(item) || typeof item.id !== 'string' || ids.has(item.id) || typeof item.name !== 'string' ||
        !inRange(item.bay, drawers.length) || (item.note != null && typeof item.note !== 'string') ||
        (item.photo && (typeof item.photo !== 'string' || !/^data:image\/(jpeg|png|webp|gif);base64,/i.test(item.photo)))) return badRecord();
    ids.add(item.id);
    drawers[item.bay].items.push({ id: item.id, name: item.name, note: typeof item.note === 'string' ? item.note : '',
      ...(typeof item.photo === 'string' && item.photo ? { photo: item.photo } : {}), ...(item.sample ? { sample: true } : {}) });
  }
  const world: World = { blocks: [], chest: [Math.max(2, Math.min(10, Math.round(cab.x * 2))), Math.max(2, Math.min(8, Math.round(cab.y * 2) + 1))], chestY: 0 };
  if (record.world !== undefined) {
    const w = record.world;
    if (!object(w) || !Array.isArray(w.chest) || !Array.isArray(w.blocks) ||
        !inRange(w.chest[0], gridWidth) || !inRange(w.chest[1], gridDepth)) return badRecord();
    world.chest = [w.chest[0], w.chest[1]];
    for (const cell of w.blocks) {
      if (!Array.isArray(cell) || !inRange(cell[0], gridWidth) || !inRange(cell[1], gridHeight) ||
          !inRange(cell[2], gridDepth) || !tools.slice(0, 6).some(([id]) => id === cell[3])) return badRecord();
      world.blocks.push([cell[0], cell[1], cell[2], cell[3]]);
    }
    const height = w.chestY === undefined ? topOfColumn(world) : w.chestY;
    if (!inRange(height, gridHeight)) return badRecord();
    world.chestY = height;
  }
  const fingerprint = sourceId || Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(record)))),
    byte => byte.toString(16).padStart(2, '0')).join('');
  return { id: 'import-' + fingerprint, name: record.room.trim(), world,
    cabinet: { id: 'window-cabinet', name: cab.name.trim(), width: cab.width, turn: cab.turn,
      finish: cab.finish === 'sage' || cab.finish === 'cherry' ? cab.finish : 'honey', drawers } };
}
