import * as T from 'three';
import type { Outline } from './floorPlan';
import { wallBlocks } from './walls';
import type { Wall } from './walls';

export function slabGeometry(room: Outline, scale: number) {
  const points = room.points.map(([x, y]) => new T.Vector2(x * scale, -y * scale));
  const geometry = new T.ExtrudeGeometry(new T.Shape(points), { depth: 0.16, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, -0.16, 0);
  return geometry;
}

export function wallMatrices(walls: Wall[], height: number, thickness: number) {
  const solids: T.Matrix4[] = [],
    caps: T.Matrix4[] = [];
  for (const wall of walls) {
    const dx = (wall.b[0] - wall.a[0]) / wall.length,
      dz = (wall.b[1] - wall.a[1]) / wall.length;
    const orientation = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.atan2(-dz, dx));
    for (const { x0, x1, y0, y1 } of wallBlocks(wall, height, thickness)) {
      const mid = (x0 + x1) / 2;
      const matrix = (y: number, h: number) =>
        new T.Matrix4().compose(
          new T.Vector3(wall.a[0] + mid * dx, y, wall.a[1] + mid * dz),
          orientation,
          new T.Vector3(x1 - x0, h, thickness),
        );
      solids.push(matrix((y0 + y1) / 2, y1 - y0));
      if (y1 === height) caps.push(matrix(height + 0.006, 0.012));
    }
  }
  return { solids, caps };
}
