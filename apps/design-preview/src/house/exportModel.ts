import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { FloorPlan } from './floorPlan';
import { slabGeometry, wallMatrices } from './geometry';
import { wallLayout } from './walls';

// Construct an isolated, metric scene. It never includes source images, inventory,
// lighting helpers, section caps, camera transforms or the current selection.
export async function exportModel(plan: FloorPlan) {
  const root = new Group();
  root.name = 'MyLife';
  const floor = new MeshStandardMaterial({ color: 0xe8d5b9, roughness: 0.93 });
  const wall = new MeshStandardMaterial({ color: 0xfffaf1, roughness: 0.91 });
  const unit = new BoxGeometry();
  const slabs = plan.rooms.map((room) => {
    const slab = new Mesh(slabGeometry(room, plan.scale), floor);
    slab.name = room.name;
    root.add(slab);
    return slab;
  });
  try {
    const { walls } = wallLayout(plan);
    for (const [i, segment] of walls.entries()) {
      const { solids } = wallMatrices([segment], plan.ceiling, plan.thickness ?? 0.12);
      const group = new Group();
      group.name = 'Wall ' + (i + 1);
      for (const [j, transform] of solids.entries()) {
        const part = new Mesh(unit, wall);
        part.name = group.name + '-' + (j + 1);
        transform.decompose(part.position, part.quaternion, part.scale);
        group.add(part);
      }
      root.add(group);
    }
    const binary = await new GLTFExporter().parseAsync(root, { binary: true, trs: true });
    if (!(binary instanceof ArrayBuffer)) throw new Error('模型导出失败，请重试。');
    const url = URL.createObjectURL(new Blob([binary], { type: 'model/gltf-binary' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'MyLife-户型.glb';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  } finally {
    for (const slab of slabs) slab.geometry.dispose();
    unit.dispose();
    floor.dispose();
    wall.dispose();
  }
}
