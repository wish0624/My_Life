export const gridWidth = 12, gridDepth = 10, gridHeight = 8;
export const tools = [
  ['oak', '木地板'], ['stone', '青石'], ['brick', '花墙板'], ['glass', '木格窗'],
  ['leaf', '盆栽'], ['light', '提灯'], ['chest', '斗柜'], ['erase', '拆除'],
] as const;
export type Tool = typeof tools[number][0];
export type Material = Exclude<Tool, 'chest' | 'erase'>;
export type Point = [number, number, number];
export type Block = [...Point, Material];
export type World = { blocks: Block[]; chest: [number, number]; chestY: number };

export function topOfColumn(world: World) {
  const [x, z] = world.chest;
  return world.blocks.reduce((h, cell) => cell[0] === x && cell[2] === z ? Math.max(h, cell[1] + 1) : h, 0);
}

export function placeTool(world: World, tool: Tool, [x, y, z]: Point) {
  const occupied = world.blocks.findIndex(cell => cell[0] === x && cell[1] === y && cell[2] === z);
  const atCabinet = x === world.chest[0] && z === world.chest[1];
  if (tool === 'chest') {
    if (occupied >= 0) throw new Error('柜子上方需要留出一格空间。');
    if (atCabinet && y === world.chestY) return false;
    world.chest = [x, z];
    world.chestY = y;
  } else {
    if (atCabinet && (y === world.chestY || (tool === 'erase' && y === world.chestY - 1))) {
      throw new Error('这里放着斗柜，可以先把柜子移开。');
    }
    if (tool === 'erase') {
      if (occupied < 0) return false;
      world.blocks.splice(occupied, 1);
    } else {
      if (occupied >= 0) return false;
      world.blocks.push([x, y, z, tool]);
    }
  }
  return true;
}

export function readingCorner(): Block[] {
  const blocks: Block[] = [];
  for (let x = 1; x <= 4; x++) {
    for (let z = 2; z <= 4; z++) blocks.push([x, 0, z, 'oak']);
    blocks.push([x, 1, 2, 'brick'], [x, 2, 2, x === 1 ? 'brick' : 'glass']);
  }
  blocks.push([1, 1, 3, 'brick'], [1, 1, 4, 'leaf'], [4, 1, 3, 'light'],
    [2, 0, 5, 'stone'], [3, 0, 5, 'stone'], [9, 0, 2, 'leaf']);
  return blocks;
}
