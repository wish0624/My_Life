import { useEffect, useRef, useState } from 'react';
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { slabGeometry, wallMatrices } from './geometry';
import { Icon } from '../components';
import type { FloorPlan } from './floorPlan';
import { wallBlocks, wallLayout } from './walls';
import type { Wall } from './walls';
import WalkOverlay from './WalkOverlay';
import { daylight } from './daylight';
import { startWalk, type WalkCamera } from './walkCamera';

type Props = {
  plan: FloorPlan;
  selected: string;
  choose: (id: string) => void;
  walking: boolean;
  setWalking: (yes: boolean) => void;
};
type View = {
  beginWalk: (id: string) => WalkCamera | undefined;
  endWalk: (id: string) => void;
  highlight: (id: string) => void;
  reset: () => void;
  cut: (yes: boolean) => void;
};

// A shared greyscale contact map softens the seam at the foot of the wall.
// The floors use their actual plan coordinates as UVs and clip it to their own outline.
function contactMap(plan: FloorPlan, walls: Wall[], grid = false) {
  const w = plan.width * plan.scale,
    h = plan.height * plan.scale;
  const canvas = document.createElement('canvas');
  const px = Math.min(170, 1800 / Math.max(w, h));
  canvas.width = Math.max(1, Math.round(w * px));
  canvas.height = Math.max(1, Math.round(h * px));
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.scale(px, px);
  if (grid) {
    g.lineWidth = 0.004;
    g.strokeStyle = '#dedad4';
    g.beginPath();
    for (let i = 0; i <= w; i++) {
      g.moveTo(i, 0);
      g.lineTo(i, h);
    }
    for (let j = 0; j <= h; j++) {
      g.moveTo(0, j);
      g.lineTo(w, j);
    }
    g.stroke();
  }
  const thickness = plan.thickness ?? 0.12;
  g.beginPath();
  for (const wall of walls) {
    const dx = (wall.b[0] - wall.a[0]) / wall.length,
      dy = (wall.b[1] - wall.a[1]) / wall.length;
    for (const b of wallBlocks(wall, plan.ceiling, thickness)) {
      if (b.y0 !== 0) continue;
      g.moveTo(wall.a[0] + b.x0 * dx, wall.a[1] + b.x0 * dy);
      g.lineTo(wall.a[0] + b.x1 * dx, wall.a[1] + b.x1 * dy);
    }
  }
  g.lineCap = 'butt';
  for (const [blur, opacity] of [
    [0.22, 0.27],
    [0.075, 0.39],
    [0.022, 0.46],
  ]) {
    g.shadowBlur = blur * px;
    g.lineWidth = thickness;
    g.shadowColor = 'rgba(28,20,13,' + opacity + ')';
    g.strokeStyle = '#c8c2b9';
    g.stroke();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  // ExtrudeGeometry keeps the original negative Y from the floor shape.
  map.repeat.set(1 / w, 1 / h);
  map.offset.y = 1;
  return map;
}

// Batch the solid wall pieces and cut surfaces by material, including the two
// faces of shared walls exactly once, regardless of how many rooms border them.
function structure(
  walls: Wall[],
  thickness: number,
  height: number,
  unit: T.BoxGeometry,
  plaster: T.Material,
  cap: T.Material,
) {
  const { solids, caps } = wallMatrices(walls, height, thickness);
  const layer = new T.Group();
  for (const [mat, matrices] of [
    [plaster, solids],
    [cap, caps],
  ] as const) {
    const mesh = new T.InstancedMesh(unit, mat, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = mesh.receiveShadow = true;
    layer.add(mesh);
  }
  return layer;
}

export default function Shell({ plan, selected, choose, walking, setWalking }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null),
    view = useRef<View | null>(null);
  const marker = useRef<SVGGElement>(null);
  const walker = useRef<WalkCamera | undefined>(undefined);
  const startButton = useRef<HTMLButtonElement>(null);
  const [blocked, setBlocked] = useState('');
  const [failed, setFailed] = useState(false),
    [cut, setCut] = useState(false);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let renderer: T.WebGLRenderer;
    try {
      const context = el.getContext('webgl2', { antialias: true, alpha: true });
      if (!context) throw new Error();
      // The same canvas survives a changed measurement or Strict Mode remount.
      // A previous 2D texture upload can leave invalid unpack flags for 3D texture allocation.
      context.pixelStorei(context.UNPACK_FLIP_Y_WEBGL, false);
      context.pixelStorei(context.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      renderer = new T.WebGLRenderer({ canvas: el, antialias: true, alpha: true });
    } catch {
      setFailed(true);
      return;
    }
    const scene = new T.Scene(),
      camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 2000);
    const context = renderer.getContext();
    const info = context.getExtension('WEBGL_debug_renderer_info');
    const software =
      !!info && /swiftshader|llvmpipe|software/i.test(context.getParameter(info.UNMASKED_RENDERER_WEBGL));
    let refine = 0;
    function resolution(moving: boolean) {
      const budget = moving ? (software ? 155000 : 1250000) : software ? 1550000 : 3400000;
      const ratio = Math.min(
        devicePixelRatio || 1,
        2,
        Math.sqrt(budget / Math.max(1, el!.clientWidth * el!.clientHeight)),
      );
      if (Math.abs(renderer.getPixelRatio() - ratio) > 0.01) renderer.setPixelRatio(ratio);
    }
    resolution(false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    const model = new T.Group(),
      unit = new T.BoxGeometry();
    const { walls } = wallLayout(plan);
    const map = contactMap(plan, walls);
    const paint = (color: number, map?: T.Texture) =>
      new T.MeshStandardMaterial({ color, roughness: 0.91, side: T.DoubleSide, ...(map ? { map } : {}) });
    const plaster = paint(0xfffaf1),
      oak = paint(0xe8d5b9, map),
      sage = paint(0xa4c9b8, map),
      cap = paint(0x495450);
    const ceiling = paint(0xfffdf6);
    const sky = new T.Color(0xdbe8ea);
    const roofs = new T.Group();
    let walk: WalkCamera | undefined;
    let walkMap: T.CanvasTexture | undefined;
    const floors: T.Mesh<T.ExtrudeGeometry, T.MeshStandardMaterial>[] = [];
    for (const room of plan.rooms) {
      const slab = new T.Mesh(slabGeometry(room, plan.scale), oak);
      slab.name = room.id;
      slab.receiveShadow = slab.castShadow = true;
      model.add(slab);
      floors.push(slab);
      const lid = new T.Mesh(slab.geometry, ceiling);
      lid.position.y = plan.ceiling + 0.16;
      lid.castShadow = true;
      roofs.add(lid);
    }
    const full = structure(walls, plan.thickness ?? 0.12, plan.ceiling, unit, plaster, cap);
    const section = structure(walls, plan.thickness ?? 0.12, 1.14, unit, plaster, cap);
    section.visible = false;
    model.add(full, section);
    const bounds = new T.Box3().setFromObject(model),
      size = bounds.getSize(new T.Vector3());
    const centre = bounds.getCenter(new T.Vector3());
    model.position.copy(centre).negate();
    roofs.visible = false;
    model.add(roofs);
    const span = size.length();
    const ground = new T.Mesh(
      new T.PlaneGeometry(span * 4, span * 4),
      new T.ShadowMaterial({ opacity: 0.105, color: 0x534533 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -centre.y - 0.162;
    ground.receiveShadow = true;
    scene.add(model, ground, new T.HemisphereLight(0xfffefa, 0xd5cabe, 1.63));
    const light = new T.DirectionalLight(0xfff4df, 2.52);
    light.position.set(-0.8, 1.55, 0.48).multiplyScalar(span * 2);
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    Object.assign(light.shadow.camera, {
      left: -span * 0.6,
      right: span * 0.6,
      top: span * 0.6,
      bottom: -span * 0.6,
      near: 0.1,
      far: span * 5,
    });
    light.shadow.camera.updateProjectionMatrix();
    light.shadow.normalBias = 0.012;
    light.shadow.bias = -0.00015;
    scene.add(light);
    camera.position.set(0.46, 1.4, 1).multiplyScalar(span);
    const controls = new OrbitControls(camera, el);
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minZoom = 0.45;
    controls.maxZoom = 8;
    controls.enablePan = false;
    const draw = () => {
      renderer.render(scene, walk?.camera ?? camera);
      el.dataset.rendered = 'true';
    };
    const drawMotion = () => {
      resolution(true);
      draw();
      window.clearTimeout(refine);
      refine = window.setTimeout(() => {
        resolution(false);
        draw();
      }, 220);
    };
    const natural = daylight(plan, walls, centre, draw);
    natural.apply(plaster, true);
    for (const surface of [oak, sage, ceiling]) natural.apply(surface, false);
    scene.add(natural.dome);
    function updateSun(inside: boolean) {
      natural.walk(inside);
      if (inside) light.position.set(-0.86, 0.65, 0.47);
      else light.position.set(-0.8, 1.55, 0.48);
      light.position.multiplyScalar(span * 2);
      light.intensity = inside ? 1.48 : 2.52;
      renderer.shadowMap.needsUpdate = true;
    }
    renderer.shadowMap.autoUpdate = false;
    const refresh = () => {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!w || !h) return;
      const dim = span * 0.56 * Math.max(1, h / w);
      camera.top = dim;
      camera.bottom = -dim;
      camera.right = (dim * w) / h;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
      resolution(false);
      renderer.setSize(w, h, false);
      walk?.resize(w, h);
      draw();
    };
    const resize = new ResizeObserver(refresh);
    const ray = new T.Raycaster();
    let down: XYPoint | undefined;
    type XYPoint = { x: number; y: number };
    function begin(e: PointerEvent) {
      down = !walk && e.isPrimary ? { x: e.clientX, y: e.clientY } : undefined;
    }
    function select(e: PointerEvent) {
      if (!down || Math.hypot(down.x - e.clientX, down.y - e.clientY) > 5) return;
      down = undefined;
      const r = el!.getBoundingClientRect();
      ray.setFromCamera(
        new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2),
        camera,
      );
      const hit = ray.intersectObjects([...floors, ...(full.visible ? full : section).children], false)[0];
      if (hit?.object.name) choose(hit.object.name);
    }
    function lost() {
      setWalking(false);
      setFailed(true);
    }
    el.addEventListener('pointerdown', begin);
    el.addEventListener('pointerup', select);
    el.addEventListener('webglcontextlost', lost);
    controls.addEventListener('change', drawMotion);
    resize.observe(el);
    let clipped = false;
    function highlight(id: string) {
      for (const f of floors) f.material = !walk && f.name === id ? sage : oak;
      draw();
    }
    view.current = {
      highlight,
      beginWalk: (id) => {
        walk = startWalk({
          el,
          plan,
          walls,
          centre,
          room: id,
          draw: drawMotion,
          choose,
          marker: () => marker.current,
        });
        if (!walk) return;
        controls.enabled = false;
        roofs.visible = full.visible = true;
        section.visible = ground.visible = false;
        scene.background = sky;
        updateSun(true);
        walkMap ??= contactMap(plan, walls, true);
        oak.map = walkMap;
        highlight(id);
        refresh();
        return walk;
      },
      endWalk: (id) => {
        walk?.dispose();
        window.clearTimeout(refine);
        walk = undefined;
        controls.enabled = true;
        scene.background = null;
        updateSun(false);
        full.visible = !clipped;
        section.visible = clipped;
        roofs.visible = false;
        ground.visible = true;
        oak.map = map;
        highlight(id);
        refresh();
      },
      reset: () => {
        controls.reset();
        draw();
      },
      cut: (yes) => {
        clipped = yes;
        if (walk) return;
        full.visible = !yes;
        section.visible = yes;
        renderer.shadowMap.needsUpdate = true;
        draw();
      },
    };
    refresh();
    return () => {
      window.clearTimeout(refine);
      controls.removeEventListener('change', drawMotion);
      walk?.dispose();
      natural.dispose();
      walkMap?.dispose();
      ceiling.dispose();
      view.current = null;
      resize.disconnect();
      controls.dispose();
      light.shadow.dispose();
      el.removeEventListener('pointerdown', begin);
      el.removeEventListener('pointerup', select);
      el.removeEventListener('webglcontextlost', lost);
      model.traverse((m) => {
        if (m instanceof T.InstancedMesh) m.dispose();
      });
      for (const f of floors) f.geometry.dispose();
      map.dispose();
      unit.dispose();
      ground.geometry.dispose();
      [plaster, oak, sage, cap, ground.material].forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, [plan, choose, failed, setWalking]);
  useEffect(() => view.current?.highlight(selected), [plan, selected]);
  useEffect(() => view.current?.cut(cut), [plan, cut]);
  const currentRoom = useRef(selected);
  useEffect(() => {
    currentRoom.current = selected;
    setBlocked('');
  }, [selected, plan]);
  useEffect(() => {
    if (!walking) return;
    const current = view.current;
    const active = current?.beginWalk(currentRoom.current);
    if (!active) {
      setWalking(false);
      setBlocked('房间太窄，无法站立。请换一个房间。');
      return;
    }
    walker.current = active;
    canvas.current?.focus({ preventScroll: true });
    return () => {
      if (current === view.current) current?.endWalk(currentRoom.current);
      walker.current = undefined;
      startButton.current?.focus({ preventScroll: true });
    };
  }, [walking, plan, setWalking]);
  if (failed) return <p role="alert">当前无法显示三维模型，请切回平面图继续编辑。</p>;
  return (
    <>
      <canvas
        className="fp-shell"
        tabIndex={-1}
        aria-label={walking ? '室内漫游，拖动环顾，W A S D 或方向键行走' : '户型三维白模'}
        ref={canvas}
      />
      {blocked && (
        <div className="fp-walk-issue" role="alert">
          {blocked}
        </div>
      )}
      {walking ? (
        <WalkOverlay
          plan={plan}
          selected={selected}
          marker={marker}
          exit={() => setWalking(false)}
          steer={(x, y) => walker.current?.steer(x, y)}
          enter={(id) => {
            const moved = walker.current?.enter(id);
            setBlocked(moved ? '' : '房间太窄，无法站立。请换一个房间。');
            canvas.current?.focus();
          }}
        />
      ) : (
        <div className="fp-view-tools">
          <button ref={startButton} onClick={() => setWalking(true)}>
            漫游
          </button>
          <button aria-pressed={cut} onClick={() => setCut(!cut)}>
            剖切
          </button>
          <button aria-label="复位视角" title="复位视角" onClick={() => view.current?.reset()}>
            <Icon name="focus" size={17} />
          </button>
        </div>
      )}
    </>
  );
}
