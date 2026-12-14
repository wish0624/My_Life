import * as T from 'three';
import type { Home } from '../storage/inventory';
import type { Point } from './plan';

type Mesh = T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
type Frame = { centre: Point; yaw: number };
type Rack = Frame & { key: string; layer: number; size: Point; boxId?: string };
type ObjectModel = { mesh: Mesh; extents: T.Vector3; centre: T.Vector3 };

// The .glb supplies geometry and the usable bounds of a few real surfaces.
// Inventory is authoritative. A deleted object, or one put inside a nested box,
// must not still be shown loose in its former drawer.
export function bindBelongings(parts: Mesh[]) {
  const props = new Map<string, ObjectModel>();
  const racks: { host: Mesh; rack: Rack }[] = [];
  for (const mesh of parts) {
    const { prop, racks: surfaces } = mesh.userData as { prop?: Frame & { id: string }; racks?: Rack[] };
    if (surfaces) for (const rack of surfaces) racks.push({ host: mesh, rack });
    if (!prop) continue;
    mesh.geometry.translate(-prop.centre[0], -prop.centre[1], -prop.centre[2]);
    mesh.geometry.rotateY(-prop.yaw);
    mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox!;
    props.set(prop.id, {
      mesh,
      extents: bounds.getSize(new T.Vector3()),
      centre: bounds.getCenter(new T.Vector3()),
    });
    mesh.visible = false;
  }
  let previous: Home | undefined;
  const placed: { host: Mesh; item: ObjectModel; origin: T.Vector3 }[] = [];
  function update(home: Home) {
    if (previous === home) return;
    previous = home;
    const storage = new Map(home.rooms.flatMap((room) => room.furniture.map((f) => [f.id, f] as const)));
    placed.length = 0;
    for (const { mesh } of props.values()) mesh.visible = false;
    for (const { host, rack } of racks) {
      const layer = storage.get(rack.key)?.drawers[rack.layer];
      const slot = rack.boxId ? layer?.boxes?.find((box) => box.id === rack.boxId) : layer;
      if (host.name === 'TechBox') host.visible = !!slot;
      if (!slot) continue;
      const objects = slot.items.flatMap(({ id }) => {
        const model = props.get(id);
        return model ? [{ id, model }] : [];
      });
      let [width, depth, height] = rack.size;
      // The care kit and any loose items in that drawer share one row.
      const share =
        rack.key === 'living-sideboard' &&
        rack.layer === 1 &&
        layer?.items.length &&
        layer.boxes?.some((b) => b.id === 'box-med' && b.items.length);
      if (share) width = 0.173;
      const space = width / Math.max(objects.length, 1);
      objects.forEach(({ id, model }, i) => {
        const { mesh, extents, centre } = model;
        const factor = Math.min(1, (0.97 * space) / extents.x, depth / extents.z, height / extents.y);
        const offset = new T.Vector3(
          space * (i + 0.5) - width * 0.5 - centre.x * factor,
          (extents.y * 0.5 - centre.y) * factor,
          -centre.z * factor,
        );
        if (share) offset.x += rack.boxId ? 0.098 : -0.098;
        mesh.rotation.y = rack.yaw;
        mesh.scale.setScalar(factor);
        mesh.visible = true;
        Object.assign(mesh.userData, { key: rack.key, layer: rack.layer, itemId: id, boxId: rack.boxId });
        const origin = offset.applyEuler(mesh.rotation).add(new T.Vector3(...rack.centre));
        placed.push({ host, item: model, origin });
      });
    }
  }
  function follow(active: string, layer: number, hit: string) {
    let marker: T.Vector3 | undefined;
    for (const {
      host,
      item: { mesh, centre, extents },
      origin,
    } of placed) {
      mesh.visible = host.visible;
      mesh.position.copy(origin).add(host.position);
      const here = active === mesh.userData.key && layer === mesh.userData.layer;
      const found = here && mesh.visible && mesh.userData.itemId === hit;
      mesh.material.uniforms.opened.value = here ? (found ? 1.4 : 0.62) : 0;
      if (found) {
        marker = centre.clone();
        marker.y += extents.y * 0.5 + 0.003;
        marker.multiply(mesh.scale).applyEuler(mesh.rotation).add(mesh.position);
      }
    }
    return marker;
  }
  function pick(camera: T.Camera, x: number, y: number, w: number, h: number, key: string, layer: number) {
    let candidate: Mesh | undefined,
      best = 23;
    for (const {
      item: { mesh, centre },
    } of placed) {
      if (!mesh.visible || mesh.userData.key !== key || mesh.userData.layer !== layer) continue;
      const p = centre.clone().applyMatrix4(mesh.matrixWorld).project(camera);
      if (p.z < -1 || p.z > 1) continue;
      const d = Math.hypot((p.x + 1) * 0.5 * w - x, (1 - p.y) * 0.5 * h - y);
      if (d < best) {
        best = d;
        candidate = mesh;
      }
    }
    return candidate;
  }
  return { update, follow, pick };
}
