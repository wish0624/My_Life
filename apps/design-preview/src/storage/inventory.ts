import type { World } from './roomLayout';
import { gridDepth, gridHeight, gridWidth, tools, topOfColumn } from './roomLayout';

export type FurnitureKind = 'bookcase' | 'sideboard' | 'pegboard' | 'cart' | 'trunk';
export type Finish = 'oak' | 'walnut' | 'linen' | 'sage' | 'honey' | 'cherry';

export type Item = {
  id: string;
  name: string;
  note: string;
  quantity?: number;
  tags?: string[];
  expiresOn?: string;
  remindOn?: string;
  photo?: string;
  sample?: boolean;
  updatedAt?: number;
};

/** 盒中套盒：抽屉/隔层内部的独立子收纳盒 */
export type SubBox = {
  id: string;
  name: string;
  items: Item[];
  boxes?: SubBox[];
};

/** 家具的一层（抽屉 / 隔板 / 挂钩区 / 托盘），同时支持直放物品与嵌套子收纳盒 */
export type Drawer = {
  id: string;
  name?: string;
  items: Item[];
  boxes?: SubBox[];
};

/** 单件收纳家具 */
export type Furniture = {
  id: string;
  name: string;
  kind: FurnitureKind;
  finish: Finish;
  /** 3D 房间平面网格坐标 (1..9, 1..7) */
  x: number;
  z: number;
  /** 朝向：0=朝前(+Z)，1=朝右(+X)，2=朝后(-Z)，3=朝左(-X) */
  turn: number;
  /** 实景照片模式下的热点锚点百分比 (0..100) */
  hx?: number;
  hy?: number;
  drawers: Drawer[];
};

/** 兼容旧版单柜字段 */
export type Cabinet = { id: string; name: string; width: number; turn: number; finish: Finish; drawers: Drawer[] };

export type Room = {
  id: string;
  name: string;
  kind?: '3d' | 'photo';
  photo?: string;
  furniture: Furniture[];
  world: World;
};

export type TrashValue =
  | { kind: 'room'; value: Room }
  | { kind: 'furniture'; roomId: string; value: Furniture }
  | { kind: 'box'; roomId: string; drawerId: string; value: SubBox }
  | { kind: 'item'; roomId: string; drawerId: string; value: Item };
export type TrashEntry = TrashValue & { id: string; deletedAt: number; path: string; index: number };
export type Home = { floorPlan?: import('../house/floorPlan').FloorPlan; version: 2; revision: number; rooms: Room[]; trash: TrashEntry[] };
export const maxBoxDepth = 12;
export const maxQuantity = 99999;
export type Position = { roomId: string; drawerId: string };
export const homeName = '我的家';

export const furnitureKinds: { kind: FurnitureKind; label: string; short: string; defaultLayers: string[]; defaultFinish: Finish }[] = [
  { kind: 'bookcase', label: '橡木书柜', short: '书柜', defaultLayers: ['顶层陈列', '中层收纳', '底层书架'], defaultFinish: 'oak' },
  { kind: 'sideboard', label: '五斗柜', short: '五斗柜', defaultLayers: ['上层抽屉', '中层抽屉', '下层抽屉'], defaultFinish: 'walnut' },
  { kind: 'pegboard', label: '木质洞洞板', short: '洞洞板', defaultLayers: ['挂钩区', '隔板托架'], defaultFinish: 'oak' },
  { kind: 'cart', label: '滚轮小推车', short: '小推车', defaultLayers: ['上层托盘', '下层篮筐'], defaultFinish: 'linen' },
  { kind: 'trunk', label: '储物箱', short: '储物箱', defaultLayers: ['主箱体'], defaultFinish: 'linen' },
];

export const finishOptions: { id: Finish; label: string; swatch: string }[] = [
  { id: 'oak', label: '天然浅橡木', swatch: '#d8ba92' },
  { id: 'walnut', label: '暖胡桃木', swatch: '#8a6244' },
  { id: 'linen', label: '燕麦亚麻', swatch: '#dfd5c5' },
  { id: 'sage', label: '雾松灰绿', swatch: '#8ba295' },
];

export function kindMeta(kind: FurnitureKind) {
  return furnitureKinds.find(k => k.kind === kind) ?? furnitureKinds[1];
}

export function drawerName(count: number, index: number, custom?: string) {
  if (custom?.trim()) return custom.trim();
  return count === 3 ? ['上层抽屉', '中层抽屉', '下层抽屉'][index] : '第 ' + (index + 1) + ' 层';
}

export function normalizeFinish(finish?: string): Finish {
  if (finish === 'oak' || finish === 'walnut' || finish === 'linen' || finish === 'sage') return finish;
  if (finish === 'cherry') return 'walnut';
  if (finish === 'honey') return 'oak';
  return 'oak';
}

type LegacyRoom = Omit<Room, 'furniture'> & { furniture?: Furniture[]; cabinet?: Cabinet };

/** 仅在 v1 导入边界读取旧版单柜。新格式允许真的空房间，抽屉只有一份。 */
function upgradeRoom(input: LegacyRoom): Room {
  const { cabinet, ...room } = input;
  let furniture = input.furniture;
  if (!furniture && cabinet) {
    furniture = [{
      id: cabinet.id, name: cabinet.name, kind: 'sideboard', finish: normalizeFinish(cabinet.finish),
      x: Math.max(1, Math.min(8, room.world.chest[0])), z: Math.max(1, Math.min(6, room.world.chest[1])),
      turn: cabinet.turn, hx: 52, hy: 56, drawers: cabinet.drawers,
    }];
  }
  if (!Array.isArray(furniture)) return badRecord();
  for (const f of furniture) f.finish = normalizeFinish(f.finish);
  return { ...room, kind: room.kind ?? '3d', furniture };
}

export function upgradeHome(input: unknown): Home {
  if (!object(input) || !Array.isArray(input.rooms) || !input.rooms.length) return badRecord();
  if (input.version === 2) return input as Home;
  if (input.version !== 1) throw new Error('此收纳记录需要其他版本的 MyLife，原记录已保留。');
  const rooms = input.rooms.map(upgradeRoom);
  // 旧独立版的柜子、抽屉与物品编号只在单间内唯一。重复时确定性地重编，避免两次读取产生不同定位。
  const used = new Set<string>(rooms.map(r => r.id));
  function register(object: { id: string }) {
    let serial = 1;
    const original = object.id;
    while (used.has(object.id)) object.id = original + '-' + ++serial;
    used.add(object.id);
  }
  for (const room of rooms) {
    for (const f of room.furniture) {
      register(f);
      for (const slot of f.drawers.flatMap(flattenSlots)) {
        register(slot);
        slot.items.forEach(register);
      }
    }
  }
  return { version: 2, revision: input.revision as number, rooms, trash: [] };
}

export const furnitureOf = (room: Room) => room.furniture;

export function flattenSlots(layer: Drawer): Drawer[] {
  return [layer, ...(layer.boxes ?? []).flatMap(flattenSlots)];
}

export function contentCount(layer: Drawer) {
  return flattenSlots(layer).reduce((n, slot) => n + slot.items.length, 0);
}

export function furnitureItemCount(f: Furniture): number {
  return f.drawers.flatMap(flattenSlots).reduce((n, slot) =>
    n + slot.items.reduce((sum, item) => sum + (item.quantity ?? 1), 0), 0);
}

export function furnitureEntryCount(f: Furniture): number {
  return f.drawers.reduce((n, layer) => n + contentCount(layer), 0);
}

export function furnitureBoxCount(f: Furniture): number {
  return f.drawers.flatMap(flattenSlots).length - f.drawers.length;
}

export function roomEntryCount(room: Room): number {
  return furnitureOf(room).reduce((sum, f) => sum + furnitureEntryCount(f), 0);
}

export function initialHome(): Home {
  const studySideboard: Furniture = {
    id: 'window-cabinet',
    name: '窗边胡桃木五斗柜',
    kind: 'sideboard',
    finish: 'walnut',
    x: 4.9,
    z: 1.05,
    turn: 0,
    hx: 64,
    hy: 58,
    drawers: [
      {
        id: 'drawer-1',
        name: '上层抽屉',
        items: [
          { id: 'key', name: '备用钥匙', note: '蓝色挂绳，打开车库侧门', quantity: 1, photo: '/assets/storage-studio/item-keys.webp', sample: true },
          { id: 'passport', name: '护照', note: '出国旅行时随身携带', quantity: 1, photo: '/assets/storage-studio/item-passport.webp', sample: true },
          { id: 'charger', name: '相机充电器', note: '黑色双槽电池座', quantity: 1, photo: '/assets/storage-studio/item-charger.webp', sample: true },
        ],
        boxes: [{
          id: 'box-docs',
          name: '证件拉链袋',
          items: [{ id: 'folder', name: '便携硬盘与证件备份', note: '透明拉链袋，收纳证件复印件与存储盘', quantity: 1, photo: '/assets/storage-studio/item-ssd.webp', sample: true }],
        }],
      },
      {
        id: 'drawer-2',
        name: '中层抽屉',
        items: [
          { id: 'card', name: '门禁卡与快充线', note: '小区北门白色卡片与备用线', quantity: 2, photo: '/assets/storage-studio/item-cable.webp', sample: true },
        ],
        boxes: [],
      },
      {
        id: 'drawer-3',
        name: '下层抽屉',
        items: [{ id: 'balm-backup', name: '旅行护手霜', note: '备用装，出差随手取用', quantity: 1, photo: '/assets/storage-studio/item-cream.webp', sample: true }],
        boxes: [],
      },
    ],
  };

  const studyBookcase: Furniture = {
    id: 'oak-bookcase',
    name: '靠墙橡木书柜',
    kind: 'bookcase',
    finish: 'oak',
    x: 0.82,
    z: 4.55,
    turn: 3,
    hx: 24,
    hy: 46,
    drawers: [
      {
        id: 'bc-1',
        name: '顶层陈列',
        items: [
          { id: 'camera', name: '胶片相机', note: '银色机身，已装 400 度胶卷', quantity: 1, photo: '/assets/storage-studio/item-camera.webp', sample: true },
          { id: 'book', name: '北欧木作画册', note: '精装硬壳建筑灵感集', quantity: 1, sample: true },
        ],
        boxes: [],
      },
      {
        id: 'bc-2',
        name: '中层收纳',
        items: [],
        boxes: [{
          id: 'box-tech',
          name: '透明数码整理盒',
          items: [
            { id: 'cable', name: 'Type-C 编织快充线', note: '2 米灰色编织线', quantity: 3, photo: '/assets/storage-studio/item-cable.webp', sample: true },
            { id: 'ssd', name: '便携固态硬盘', note: '1TB 银色金属外壳，备份照片', quantity: 1, photo: '/assets/storage-studio/item-ssd.webp', sample: true },
          ],
        }],
      },
      {
        id: 'bc-3',
        name: '底层书架',
        items: [{ id: 'journal', name: '亚麻手账与钢笔盒', note: '燕麦色封面，含墨囊', quantity: 1, sample: true }],
        boxes: [],
      },
    ],
  };

  const studyPegboard: Furniture = {
    id: 'wall-pegboard',
    name: '木质洞洞板',
    kind: 'pegboard',
    finish: 'oak',
    x: 4.9,
    z: 0.28,
    turn: 0,
    hx: 42,
    hy: 32,
    drawers: [
      {
        id: 'peg-1',
        name: '挂钩区',
        items: [
          { id: 'headphone', name: '头戴式降噪耳机', note: '暖灰色耳罩，配收纳袋', quantity: 1, photo: '/assets/storage-studio/item-headphones.webp', sample: true },
          { id: 'scissors', name: '黄铜剪刀与软尺', note: '日常手工与拆快递', quantity: 1, sample: true },
        ],
        boxes: [],
      },
    ],
  };

  const studyCart: Furniture = {
    id: 'rolling-cart',
    name: '滚轮小推车',
    kind: 'cart',
    finish: 'oak',
    x: 7.35,
    z: 1.55,
    turn: 0,
    hx: 78,
    hy: 70,
    drawers: [
      {
        id: 'cart-1',
        name: '上层托盘',
        items: [{ id: 'balm', name: '雪松护手霜', note: '金属软管，桌面随手用', quantity: 1, photo: '/assets/storage-studio/item-cream.webp', sample: true }],
        boxes: [],
      },
      {
        id: 'cart-2',
        name: '下层篮筐',
        items: [{ id: 'cloth', name: '微纤维镜头布', note: '独立封装，擦眼镜与屏幕', quantity: 4, sample: true }],
        boxes: [],
      },
    ],
  };

  const livingSideboard: Furniture = {
    id: 'living-sideboard',
    name: '低矮胡桃木边柜',
    kind: 'sideboard',
    finish: 'walnut',
    x: 5.2,
    z: 1.25,
    turn: 0,
    hx: 52,
    hy: 52,
    drawers: [
      {
        id: 'liv-1',
        name: '左抽屉',
        items: [
          { id: 'remote', name: '空调与投影遥控器', note: '附 7 号备用电池', quantity: 2, sample: true },
          { id: 'candle', name: '无花果香薰蜡烛', note: '琥珀玻璃罐装', quantity: 1, sample: true },
        ],
        boxes: [],
      },
      {
        id: 'liv-2',
        name: '右抽屉',
        items: [],
        boxes: [{
          id: 'box-med',
          name: '常备护理盒',
          items: [{ id: 'bandaid', name: '防水创可贴', note: '家庭常备轻柔透气款', quantity: 20, sample: true }],
        }],
      },
    ],
  };

  const livingTrunk: Furniture = {
    id: 'living-trunk',
    name: '燕麦棉麻储物箱',
    kind: 'trunk',
    finish: 'linen',
    x: 1.4,
    z: 4.5,
    turn: 3,
    hx: 28,
    hy: 72,
    drawers: [
      {
        id: 'trunk-1',
        name: '主箱体',
        items: [
          { id: 'blanket', name: '羊绒披肩毯', note: '燕麦色，秋冬沙发午睡用', quantity: 1, sample: true },
          { id: 'gamepad', name: '无线游戏手柄', note: '双人联机备用', quantity: 2, sample: true },
        ],
        boxes: [],
      },
    ],
  };

  const study: Room = {
    id: 'study',
    name: '书房',
    kind: '3d',
    furniture: [studySideboard, studyBookcase, studyPegboard, studyCart],
    world: { blocks: [], chest: [6, 2], chestY: 0 },
  };
  const living: Room = {
    id: 'living',
    name: '客厅',
    kind: '3d',
    furniture: [livingSideboard, livingTrunk],
    world: { blocks: [], chest: [5, 2], chestY: 0 },
  };

  return { version: 2, revision: 0, rooms: [study, living], trash: [] };
}

/** 新账号不写入演示物品。为首个房间保留四件可自行布置的空家具。 */
export function emptyHome(): Home {
  const home = initialHome();
  home.rooms = home.rooms.slice(0, 1);
  for (const f of home.rooms[0].furniture) for (const d of f.drawers) {
    d.items = [];
    d.boxes = [];
  }
  return home;
}

export type SlotEntry = Position & {
  roomName: string;
  furnitureId: string;
  furnitureName: string;
  layerId: string;
  boxId?: string;
  name: string;
  path: string;
  items: Item[];
  ancestors: string[];
};

export function slotPath(room: Room, furniture: Furniture, layerIndex: number, boxes: SubBox[] = []) {
  const layer = furniture.drawers[layerIndex];
  return [homeName, room.name, furniture.name, drawerName(furniture.drawers.length, layerIndex, layer.name),
    ...boxes.map(box => box.name)].join(' › ');
}

export function allDrawers(home: Home): SlotEntry[] {
  const list: SlotEntry[] = [];
  for (const room of home.rooms) {
    for (const f of room.furniture) {
      f.drawers.forEach((layer, i) => {
        const label = drawerName(f.drawers.length, i, layer.name);
        function visit(slot: Drawer, boxes: SubBox[]) {
          list.push({
            roomId: room.id, roomName: room.name, furnitureId: f.id, furnitureName: f.name,
            drawerId: slot.id, layerId: layer.id, boxId: boxes.at(-1)?.id,
            name: [label, ...boxes.map(box => box.name)].join(' › '), path: slotPath(room, f, i, boxes),
            items: slot.items, ancestors: boxes.map(box => box.id),
          });
          for (const box of slot.boxes ?? []) visit(box, [...boxes, box]);
        }
        visit(layer, []);
      });
    }
  }
  return list;
}

export function searchDrawers(home: Home, query: string) {
  const terms = query.normalize('NFKC').trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return allDrawers(home).map(slot => ({
    ...slot,
    items: slot.items.filter(item => {
      const text = [item.name, item.note, ...(item.tags ?? []), item.remindOn, item.expiresOn, slot.path]
        .join(' ').normalize('NFKC').toLocaleLowerCase();
      return terms.every(term => text.includes(term));
    }),
  })).filter(slot => !terms.length || slot.items.length);
}

export function roomById(home: Home, id: string) {
  const room = home.rooms.find(r => r.id === id);
  if (!room) throw new Error('房间记录已更新，请重新打开。');
  return room;
}

function boxPath(slot: Drawer, id: string): SubBox[] | null {
  if (slot.id === id) return [];
  for (const box of slot.boxes ?? []) {
    const path = boxPath(box, id);
    if (path) return [box, ...path];
  }
  return null;
}

export function locateSlot(home: Home, position: Position) {
  const room = home.rooms.find(r => r.id === position.roomId);
  if (!room) return null;
  for (const furniture of room.furniture) {
    for (const [layerIndex, layer] of furniture.drawers.entries()) {
      const boxes = boxPath(layer, position.drawerId);
      if (boxes) return { room, furniture, layer, layerIndex, boxes, box: boxes.at(-1), parent: boxes.at(-2) ?? layer };
    }
  }
  return null;
}

export function drawerAt(home: Home, position: Position): Drawer {
  const found = locateSlot(home, position);
  if (!found) throw new Error('收纳位置已调整，请重新选择存放位置。');
  return found.box ?? found.layer;
}

export function resizeDrawers(cabinet: { drawers: Drawer[] }, count: number) {
  const clamped = Math.max(1, Math.min(6, count));
  const retained = cabinet.drawers.slice(0, clamped);
  for (const removed of cabinet.drawers.slice(clamped)) {
    retained[clamped - 1].items.push(...removed.items);
    if (removed.boxes?.length) {
      retained[clamped - 1].boxes = [...(retained[clamped - 1].boxes ?? []), ...removed.boxes];
    }
  }
  while (retained.length < clamped) {
    retained.push({ id: crypto.randomUUID(), name: '第 ' + (retained.length + 1) + ' 层', items: [], boxes: [] });
  }
  cabinet.drawers = retained;
}

export function createFurniture(kind: FurnitureKind, x: number, z: number, existingCount = 0, hx = 50, hy = 55): Furniture {
  const meta = kindMeta(kind);
  return {
    id: crypto.randomUUID(),
    name: existingCount > 0 ? `${meta.label} ${existingCount + 1}` : meta.label,
    kind,
    finish: meta.defaultFinish,
    x,
    z,
    turn: 0,
    hx,
    hy,
    drawers: meta.defaultLayers.map(name => ({ id: crypto.randomUUID(), name, items: [], boxes: [] })),
  };
}

function inRange(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < max;
}
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function badRecord(): never { throw new Error('无法识别这份记录，请选择从独立版导出的 JSON 文件。'); }

export async function readLegacyRoom(file: File): Promise<Room> {
  if (file.size > 64 * 1024 * 1024) throw new Error('文件超过 64 MB。');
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
  const drawers: Drawer[] = Array.from({ length: cab.bays }, (_, i) => ({ id: 'drawer-' + (i + 1), items: [], boxes: [] }));
  const ids = new Set<string>();
  for (const item of record.items) {
    if (!object(item) || typeof item.id !== 'string' || ids.has(item.id) || typeof item.name !== 'string' ||
        !inRange(item.bay, drawers.length) || (item.note != null && typeof item.note !== 'string') ||
        (item.photo && (typeof item.photo !== 'string' || !/^data:image\/(jpeg|png|webp|gif);base64,/i.test(item.photo)))) return badRecord();
    ids.add(item.id);
    drawers[item.bay].items.push({
      id: item.id,
      name: item.name,
      note: typeof item.note === 'string' ? item.note : '',
      quantity: 1,
      ...(typeof item.photo === 'string' && item.photo ? { photo: item.photo } : {}),
      ...(item.sample ? { sample: true } : {}),
    });
  }
  const world: World = { blocks: [], chest: [Math.max(2, Math.min(8, Math.round(cab.x * 2))), Math.max(2, Math.min(6, Math.round(cab.y * 2) + 1))], chestY: 0 };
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
  const finish = normalizeFinish(typeof cab.finish === 'string' ? cab.finish : 'oak');
  const room: LegacyRoom = {
    id: 'import-' + fingerprint,
    name: record.room.trim(),
    kind: '3d',
    world,
    cabinet: { id: 'window-cabinet', name: cab.name.trim(), width: cab.width, turn: cab.turn, finish, drawers },
  };
  const upgraded = upgradeRoom(room);
  for (const furniture of upgraded.furniture) {
    furniture.id = crypto.randomUUID();
    for (const layer of furniture.drawers) {
      layer.id = crypto.randomUUID();
      for (const item of layer.items) item.id = crypto.randomUUID();
    }
  }
  return upgraded;
}
