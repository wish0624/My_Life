import * as THREE from 'three';
import type { Finish, Furniture, FurnitureKind } from './inventory';

export const STUDIO_W = 9.2;
export const STUDIO_D = 7.4;
const WALL_H = 3.55;
const HOME_TARGET = new THREE.Vector3(STUDIO_W * 0.5, 1.32, STUDIO_D * 0.5);
const HOME_YAW = 0.68;
const HOME_PITCH = 0.54;

export type AnchorProjection = { id: string; x: number; y: number; visible: boolean };

export type StudioSceneState = {
  furniture: Furniture[];
  selectedId: string | null;
  activeLayerIndex: number;
  inspecting: boolean;
  arranging: boolean;
  placingKind: FurnitureKind | null;
  reducedMotion: boolean;
};

export type StudioSceneHandlers = {
  onSelectFurniture(id: string, layerIndex?: number): void;
  onFloorClick(x: number, z: number): void;
  onProject(anchors: AnchorProjection[]): void;
  onError(): void;
};

export type StudioScene = {
  sync(state: StudioSceneState): void;
  focusFurniture(id: string): void;
  unfocus(): void;
  zoomBy(delta: number): void;
  reset(): void;
  dispose(): void;
};

const FINISH_PALETTE: Record<Finish, { base: string; grain: string; edge: string; rough: number }> = {
  oak: { base: '#d9bc94', grain: '#c49f71', edge: '#b89265', rough: 0.68 },
  walnut: { base: '#8b6345', grain: '#6d4a31', edge: '#5b3c26', rough: 0.62 },
  linen: { base: '#e5ddd0', grain: '#d4c9b8', edge: '#c6b8a4', rough: 0.86 },
  sage: { base: '#93a99c', grain: '#7e9487', edge: '#6f8578', rough: 0.72 },
  honey: { base: '#d9bc94', grain: '#c49f71', edge: '#b89265', rough: 0.68 },
  cherry: { base: '#8b6345', grain: '#6d4a31', edge: '#5b3c26', rough: 0.62 },
};

function makeWoodTexture(base: string, grain: string, planks = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);

  if (planks) {
    const rows = 8;
    const h = 256 / rows;
    for (let r = 0; r < rows; r++) {
      const shade = (r % 3 - 1) * 5;
      g.fillStyle = shade >= 0 ? `rgba(255,248,236,${shade * 0.015})` : `rgba(85,55,30,${-shade * 0.014})`;
      g.fillRect(0, r * h, 256, h);
      g.strokeStyle = 'rgba(110, 82, 52, 0.16)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, r * h + 0.5);
      g.lineTo(256, r * h + 0.5);
      g.stroke();
      const joint = ((r * 83 + 41) % 210) + 22;
      g.beginPath();
      g.moveTo(joint, r * h);
      g.lineTo(joint, (r + 1) * h);
      g.stroke();
    }
  }

  g.strokeStyle = grain;
  g.globalAlpha = 0.22;
  for (let i = 0; i < 42; i++) {
    const y = (i / 42) * 256;
    g.lineWidth = 0.8 + (i % 3) * 0.5;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(85, y + Math.sin(i * 1.4) * 3, 170, y - Math.cos(i * 1.1) * 3, 256, y);
    g.stroke();
  }
  g.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (planks) tex.repeat.set(3.2, 2.6);
  return tex;
}

function makePegboardTexture(base: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(72, 50, 32, 0.42)';
  for (let y = 18; y < 244; y += 22) {
    for (let x = 18; x < 244; x += 22) {
      g.beginPath();
      g.arc(x, y, 3.2, 0, Math.PI * 2);
      g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRugTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ece3d5';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(155, 138, 114, 0.16)';
  g.lineWidth = 1;
  for (let i = 0; i < 256; i += 4) {
    g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
  }
  g.strokeStyle = 'rgba(164, 146, 122, 0.35)';
  g.lineWidth = 6;
  g.strokeRect(10, 10, 236, 236);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function furnitureFootprint(kind: FurnitureKind): [number, number, number] {
  switch (kind) {
    case 'bookcase': return [1.72, 2.28, 0.56];
    case 'sideboard': return [1.86, 1.12, 0.68];
    case 'pegboard': return [1.46, 1.72, 0.28];
    case 'cart': return [0.96, 0.94, 0.62];
    case 'trunk': return [1.38, 0.64, 0.72];
  }
}

export function makeStudioScene(canvas: HTMLCanvasElement, handlers: StudioSceneHandlers): StudioScene {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    handlers.onError();
    return { sync() {}, focusFurniture() {}, unfocus() {}, zoomBy() {}, reset() {}, dispose() {} };
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-6, 6, 4.5, -4.5, 0.1, 120);
  const raycaster = new THREE.Raycaster();

  // ---- Warm Architectural Lighting ----
  const hemi = new THREE.HemisphereLight(0xfffaf2, 0xcab89e, 1.12);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff1dc, 1.38);
  sun.position.set(11, 16, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 36;
  sun.shadow.camera.left = -8.5;
  sun.shadow.camera.right = 8.5;
  sun.shadow.camera.top = 8.5;
  sun.shadow.camera.bottom = -8.5;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0xdbe8ef, 0.34);
  fill.position.set(-8, 6, -6);
  scene.add(fill);

  // ---- Shared Cached Textures & Materials ----
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const trackMat = <T extends THREE.Material>(m: T) => { materials.push(m); return m; };
  const trackGeo = <T extends THREE.BufferGeometry>(g: T) => { geometries.push(g); return g; };

  const floorTex = makeWoodTexture('#dfcaa9', '#b8966b', true);
  textures.push(floorTex);
  const rugTex = makeRugTexture();
  textures.push(rugTex);

  const finishMats = new Map<Finish, THREE.MeshStandardMaterial>();
  const finishEdgeMats = new Map<Finish, THREE.MeshStandardMaterial>();
  const pegMats = new Map<Finish, THREE.MeshStandardMaterial>();
  for (const key of ['oak', 'walnut', 'linen', 'sage'] as Finish[]) {
    const p = FINISH_PALETTE[key];
    const tex = makeWoodTexture(p.base, p.grain, false);
    textures.push(tex);
    finishMats.set(key, trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: p.rough, metalness: 0.03 })));
    finishEdgeMats.set(key, trackMat(new THREE.MeshStandardMaterial({ color: p.edge, roughness: p.rough + 0.05, metalness: 0.02 })));
    const ptex = makePegboardTexture(p.base);
    textures.push(ptex);
    pegMats.set(key, trackMat(new THREE.MeshStandardMaterial({ map: ptex, roughness: 0.72, metalness: 0.02 })));
  }

  const brassMat = trackMat(new THREE.MeshStandardMaterial({ color: '#c8a567', roughness: 0.32, metalness: 0.72 }));
  const darkMetalMat = trackMat(new THREE.MeshStandardMaterial({ color: '#3b3733', roughness: 0.45, metalness: 0.45 }));
  const frostedBoxMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f3f7f6', roughness: 0.25, metalness: 0.05, transparent: true, opacity: 0.72 }));
  const warmGlowMat = trackMat(new THREE.MeshStandardMaterial({ color: '#fff3da', emissive: '#ffcf82', emissiveIntensity: 0.42, roughness: 0.5 }));
  const ceramicMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.45, metalness: 0.04 }));
  const bookColors = ['#8c5b43', '#496e68', '#c69a68', '#566475', '#d7cab6'].map(c =>
    trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.76 }))
  );

  // ---- Architectural Miniature Room Diorama Shell ----
  const roomGroup = new THREE.Group();
  scene.add(roomGroup);

  // Thick warm plinth slab
  const plinthMat = trackMat(new THREE.MeshStandardMaterial({ color: '#cbb79c', roughness: 0.72 }));
  const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(STUDIO_W + 0.44, 0.34, STUDIO_D + 0.44)), plinthMat);
  plinth.position.set(STUDIO_W * 0.5, -0.17, STUDIO_D * 0.5);
  plinth.receiveShadow = true;
  roomGroup.add(plinth);

  // Oak plank floor (clickable raycast floor plane)
  const floorMat = trackMat(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.72, metalness: 0.02 }));
  const floor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(STUDIO_W, STUDIO_D)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(STUDIO_W * 0.5, 0.004, STUDIO_D * 0.5);
  floor.receiveShadow = true;
  roomGroup.add(floor);

  // Soft woven oat-linen area rug
  const rugMat = trackMat(new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.94 }));
  const rug = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 0.024, 3.1)), rugMat);
  rug.position.set(STUDIO_W * 0.52, 0.014, STUDIO_D * 0.60);
  rug.receiveShadow = true;
  roomGroup.add(rug);

  // Cutaway matte plaster walls (back & left)
  const wallMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f6f0e6', roughness: 0.88 }));
  const wallSideMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e6dccb', roughness: 0.84 }));
  const trimMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e3d6c2', roughness: 0.76 }));

  const backWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(STUDIO_W + 0.44, WALL_H, 0.22)), [wallSideMat, wallSideMat, wallSideMat, wallSideMat, wallMat, wallSideMat]);
  backWall.position.set(STUDIO_W * 0.5, WALL_H * 0.5, -0.11);
  backWall.receiveShadow = true;
  backWall.castShadow = true;
  roomGroup.add(backWall);

  const leftWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, WALL_H, STUDIO_D + 0.22)), [wallMat, wallSideMat, wallSideMat, wallSideMat, wallSideMat, wallSideMat]);
  leftWall.position.set(-0.11, WALL_H * 0.5, STUDIO_D * 0.5 + 0.11);
  leftWall.receiveShadow = true;
  leftWall.castShadow = true;
  roomGroup.add(leftWall);

  // Clean oak baseboard molding
  const baseBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(STUDIO_W, 0.16, 0.04)), trimMat);
  baseBack.position.set(STUDIO_W * 0.5, 0.08, 0.02);
  roomGroup.add(baseBack);
  const baseLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.16, STUDIO_D)), trimMat);
  baseLeft.position.set(0.02, 0.08, STUDIO_D * 0.5);
  roomGroup.add(baseLeft);

  // Architectural recessed sunlit window on back wall
  const winGroup = new THREE.Group();
  winGroup.position.set(6.45, 2.15, 0.02);
  const winFrameMat = finishMats.get('oak')!;
  const winGlassMat = trackMat(new THREE.MeshBasicMaterial({ color: '#fdfaf2' }));
  const winSkyMat = trackMat(new THREE.MeshBasicMaterial({ color: '#f4ecdc' }));
  const pane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.2, 1.72)), winGlassMat);
  pane.position.z = 0.015;
  winGroup.add(pane);
  const skyBand = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.2, 0.72)), winSkyMat);
  skyBand.position.set(0, -0.5, 0.018);
  winGroup.add(skyBand);
  // Frame bars
  const hBarGeo = trackGeo(new THREE.BoxGeometry(2.36, 0.08, 0.07));
  const vBarGeo = trackGeo(new THREE.BoxGeometry(0.08, 1.84, 0.07));
  for (const y of [-0.88, 0.88]) {
    const b = new THREE.Mesh(hBarGeo, winFrameMat); b.position.set(0, y, 0.03); winGroup.add(b);
  }
  for (const x of [-1.14, 0, 1.14]) {
    const b = new THREE.Mesh(vBarGeo, winFrameMat); b.position.set(x, 0, 0.03); winGroup.add(b);
  }
  roomGroup.add(winGroup);

  // Warm sunbeam floor patch beneath window
  const sunPatchMat = trackMat(new THREE.MeshBasicMaterial({ color: '#fff4da', transparent: true, opacity: 0.22, depthWrite: false }));
  const sunPatch = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.5, 2.2)), sunPatchMat);
  sunPatch.rotation.x = -Math.PI / 2;
  sunPatch.position.set(6.2, 0.018, 2.35);
  roomGroup.add(sunPatch);

  // Minimalist corner potted olive/ficus tree (front-left corner)
  const plantGroup = new THREE.Group();
  plantGroup.position.set(0.95, 0, STUDIO_D - 0.95);
  const potMat = trackMat(new THREE.MeshStandardMaterial({ color: '#c48f6e', roughness: 0.82 }));
  const soilMat = trackMat(new THREE.MeshStandardMaterial({ color: '#4d3a2c', roughness: 0.95 }));
  const leafMat = trackMat(new THREE.MeshStandardMaterial({ color: '#6b846d', roughness: 0.75 }));
  const leafLightMat = trackMat(new THREE.MeshStandardMaterial({ color: '#849f83', roughness: 0.72 }));
  const pot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.21, 0.44, 16)), potMat);
  pot.position.y = 0.22; pot.castShadow = true; pot.receiveShadow = true;
  plantGroup.add(pot);
  const soil = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.25, 0.25, 0.04, 14)), soilMat);
  soil.position.y = 0.42; plantGroup.add(soil);
  const stem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.038, 0.92, 8)), finishEdgeMats.get('walnut')!);
  stem.position.y = 0.85; stem.castShadow = true; plantGroup.add(stem);
  const foliageCoords: [number, number, number, number, boolean][] = [
    [0, 1.38, 0, 0.30, false], [-0.20, 1.18, 0.12, 0.22, true], [0.22, 1.24, -0.10, 0.24, false],
    [0.08, 1.56, 0.14, 0.19, true], [-0.14, 1.44, -0.16, 0.21, false],
  ];
  for (const [lx, ly, lz, lr, light] of foliageCoords) {
    const lf = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(lr, 1)), light ? leafLightMat : leafMat);
    lf.position.set(lx, ly, lz); lf.castShadow = true; plantGroup.add(lf);
  }
  roomGroup.add(plantGroup);

  // Subtle arrange-mode architectural grid (hidden by default!)
  const gridGroup = new THREE.Group();
  const gridMat = trackMat(new THREE.LineBasicMaterial({ color: '#9c8c76', transparent: true, opacity: 0.34 }));
  const gridPts: number[] = [];
  for (let x = 0.6; x <= STUDIO_W - 0.4; x += 0.8) gridPts.push(x, 0.025, 0.4, x, 0.025, STUDIO_D - 0.4);
  for (let z = 0.4; z <= STUDIO_D - 0.4; z += 0.8) gridPts.push(0.6, 0.025, z, STUDIO_W - 0.4, 0.025, z);
  const gridGeo = trackGeo(new THREE.BufferGeometry());
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridPts, 3));
  gridGroup.add(new THREE.LineSegments(gridGeo, gridMat));
  gridGroup.visible = false;
  scene.add(gridGroup);

  // Placement ghost for Arrange mode
  const ghostMat = trackMat(new THREE.MeshBasicMaterial({ color: '#186257', transparent: true, opacity: 0.18, depthWrite: false }));
  const ghostEdgeMat = trackMat(new THREE.LineBasicMaterial({ color: '#186257', transparent: true, opacity: 0.72 }));
  const ghostGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const ghostMesh = new THREE.Mesh(ghostGeo, ghostMat);
  const ghostLines = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(ghostGeo)), ghostEdgeMat);
  ghostMesh.add(ghostLines);
  ghostMesh.visible = false;
  scene.add(ghostMesh);

  // Ground selection halo under active furniture
  const haloMat = trackMat(new THREE.MeshBasicMaterial({ color: '#186257', transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false }));
  const haloRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.92, 1.06, 40)), haloMat);
  haloRing.rotation.x = -Math.PI / 2;
  haloRing.position.y = 0.028;
  haloRing.visible = false;
  scene.add(haloRing);

  // ---- Dynamic Furniture Container ----
  const furnitureLayer = new THREE.Group();
  scene.add(furnitureLayer);

  type BuiltPiece = {
    id: string;
    group: THREE.Group;
    topY: number;
    drawers: { group: THREE.Group; baseZ: number; glow?: THREE.Mesh }[];
    lid?: THREE.Group;
    disposables: THREE.BufferGeometry[];
  };
  const pieces = new Map<string, BuiltPiece>();

  function clearPieces() {
    for (const p of pieces.values()) {
      furnitureLayer.remove(p.group);
      for (const g of p.disposables) g.dispose();
    }
    pieces.clear();
  }

  function buildFurniturePiece(f: Furniture): BuiltPiece {
    const group = new THREE.Group();
    group.userData.furnitureId = f.id;
    const disposables: THREE.BufferGeometry[] = [];
    const geo = <T extends THREE.BufferGeometry>(g: T) => { disposables.push(g); return g; };
    const finish = FINISH_PALETTE[f.finish] ? f.finish : 'oak';
    const mat = finishMats.get(finish === 'honey' ? 'oak' : finish === 'cherry' ? 'walnut' : finish) ?? finishMats.get('oak')!;
    const edgeMat = finishEdgeMats.get(finish === 'honey' ? 'oak' : finish === 'cherry' ? 'walnut' : finish) ?? finishEdgeMats.get('oak')!;
    const pegMat = pegMats.get(finish === 'honey' ? 'oak' : finish === 'cherry' ? 'walnut' : finish) ?? pegMats.get('oak')!;
    const drawerEntries: BuiltPiece['drawers'] = [];
    let lid: THREE.Group | undefined;
    const [w, h, d] = furnitureFootprint(f.kind);

    const addBox = (parent: THREE.Object3D, bw: number, bh: number, bd: number, x: number, y: number, z: number, m: THREE.Material, layerIdx?: number) => {
      const mesh = new THREE.Mesh(geo(new THREE.BoxGeometry(bw, bh, bd)), m);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.furnitureId = f.id;
      if (layerIdx !== undefined) mesh.userData.layerIndex = layerIdx;
      parent.add(mesh);
      return mesh;
    };

    if (f.kind === 'sideboard') {
      // Tapered architectural legs
      const legH = 0.24;
      for (const lx of [-w * 0.42, w * 0.42]) {
        for (const lz of [-d * 0.36, d * 0.36]) {
          const leg = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.032, 0.02, legH, 10)), edgeMat);
          leg.position.set(lx, legH * 0.5, lz);
          leg.castShadow = true;
          leg.userData.furnitureId = f.id;
          group.add(leg);
        }
      }
      const bodyH = h - legH;
      const bodyY = legH + bodyH * 0.5;
      // Carcass back, sides, top, bottom
      addBox(group, w, 0.055, d + 0.03, 0, h - 0.027, 0, mat);
      addBox(group, w - 0.04, 0.045, d, 0, legH + 0.022, 0, edgeMat);
      addBox(group, 0.055, bodyH, d, -w * 0.5 + 0.028, bodyY, 0, mat);
      addBox(group, 0.055, bodyH, d, w * 0.5 - 0.028, bodyY, 0, mat);
      addBox(group, w - 0.08, bodyH, 0.04, 0, bodyY, -d * 0.5 + 0.02, edgeMat);

      const n = Math.max(1, Math.min(6, f.drawers.length));
      const innerH = bodyH - 0.11;
      const step = innerH / n;
      for (let i = 0; i < n; i++) {
        const dg = new THREE.Group();
        const cy = h - 0.065 - step * (i + 0.5);
        const faceH = Math.max(0.11, step - 0.035);
        // Drawer front + inner tray
        addBox(dg, w - 0.14, faceH, 0.045, 0, cy, d * 0.5 - 0.015, mat, i);
        addBox(dg, w - 0.22, faceH * 0.72, d - 0.14, 0, cy - faceH * 0.08, -0.02, edgeMat, i);
        const glow = addBox(dg, w - 0.28, 0.022, d - 0.20, 0, cy - faceH * 0.34, -0.02, warmGlowMat, i);
        glow.visible = false;
        // Brushed brass bar pull
        addBox(dg, Math.min(0.38, w * 0.22), 0.024, 0.032, 0, cy, d * 0.5 + 0.02, brassMat, i);
        // Miniature frosted organizer tray inside if layer has nested boxes or items
        if (f.drawers[i]?.boxes?.length) {
          addBox(dg, (w - 0.34) * 0.45, faceH * 0.5, d * 0.56, -w * 0.16, cy - faceH * 0.06, -0.02, frostedBoxMat, i);
        }
        group.add(dg);
        drawerEntries.push({ group: dg, baseZ: 0, glow });
      }
      // Decorative tabletop ceramic vase & book on top
      const vase = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.065, 0.085, 0.24, 14)), ceramicMat);
      vase.position.set(w * 0.32, h + 0.12, -0.08); vase.castShadow = true; vase.userData.furnitureId = f.id;
      group.add(vase);
      addBox(group, 0.34, 0.055, 0.24, -w * 0.26, h + 0.028, 0.02, bookColors[0]);
    } else if (f.kind === 'bookcase') {
      // Tall refined open-shelf bookcase
      addBox(group, 0.06, h, d, -w * 0.5 + 0.03, h * 0.5, 0, mat);
      addBox(group, 0.06, h, d, w * 0.5 - 0.03, h * 0.5, 0, mat);
      addBox(group, w, 0.06, d + 0.02, 0, h - 0.03, 0, mat);
      addBox(group, w, 0.12, d, 0, 0.06, 0, edgeMat);
      addBox(group, w - 0.08, h - 0.12, 0.035, 0, h * 0.5, -d * 0.5 + 0.02, edgeMat);

      const n = Math.max(1, Math.min(6, f.drawers.length));
      const usableH = h - 0.20;
      const step = usableH / n;
      for (let i = 0; i < n; i++) {
        const shelfY = h - 0.08 - step * (i + 1);
        addBox(group, w - 0.10, 0.045, d - 0.04, 0, shelfY, 0, mat, i);
        const dg = new THREE.Group();
        const glow = addBox(dg, w - 0.16, 0.018, d - 0.10, 0, shelfY + 0.03, 0.02, warmGlowMat, i);
        glow.visible = false;
        // Curated books on left + translucent storage boxes on right
        const layer = f.drawers[i];
        const hasBoxes = (layer?.boxes?.length ?? 0) > 0;
        const hasItems = (layer?.items.length ?? 0) > 0 || hasBoxes;
        if (hasItems) {
          for (let b = 0; b < 3; b++) {
            const bh = Math.min(step * 0.62, 0.26 + ((i + b) % 3) * 0.06);
            addBox(dg, 0.07, bh, d * 0.58, -w * 0.34 + b * 0.085, shelfY + 0.025 + bh * 0.5, 0.02, bookColors[(i + b) % bookColors.length], i);
          }
        }
        if (hasBoxes) {
          const boxH = Math.min(step * 0.52, 0.26);
          addBox(dg, 0.44, boxH, d * 0.66, w * 0.16, shelfY + 0.025 + boxH * 0.5, 0.04, frostedBoxMat, i);
          addBox(dg, 0.14, 0.022, 0.02, w * 0.16, shelfY + 0.025 + boxH * 0.68, d * 0.37, brassMat, i);
        } else if (i === 0) {
          // Miniature camera silhouette on top shelf
          addBox(dg, 0.22, 0.14, 0.12, w * 0.18, shelfY + 0.095, 0.02, darkMetalMat, i);
        }
        group.add(dg);
        drawerEntries.push({ group: dg, baseZ: 0, glow });
      }
    } else if (f.kind === 'pegboard') {
      // Architectural framed natural pegboard with peg shelves
      const panelY = 1.02;
      addBox(group, w, 1.38, 0.055, 0, panelY, 0, pegMat, 0);
      // Slim surrounding wood rails
      addBox(group, w + 0.06, 0.05, 0.08, 0, panelY + 0.70, 0, edgeMat);
      addBox(group, w + 0.06, 0.05, 0.08, 0, panelY - 0.70, 0, edgeMat);
      addBox(group, 0.05, 1.44, 0.08, -w * 0.5 - 0.02, panelY, 0, edgeMat);
      addBox(group, 0.05, 1.44, 0.08, w * 0.5 + 0.02, panelY, 0, edgeMat);
      // Two slim floor-resting A-frame uprights so it feels grounded in 3D space
      for (const sx of [-w * 0.44, w * 0.44]) {
        addBox(group, 0.045, 0.34, 0.22, sx, 0.17, 0.02, edgeMat);
      }
      // Peg shelves + hanging accessories
      const shelf1 = new THREE.Group();
      addBox(shelf1, 0.52, 0.035, 0.18, -0.34, panelY + 0.20, 0.11, mat, 0);
      const cup = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.055, 0.048, 0.12, 12)), ceramicMat);
      cup.position.set(-0.44, panelY + 0.28, 0.11); cup.userData.furnitureId = f.id; cup.userData.layerIndex = 0;
      shelf1.add(cup);
      // Miniature hanging headphones
      const band = new THREE.Mesh(geo(new THREE.TorusGeometry(0.11, 0.018, 8, 16, Math.PI)), darkMetalMat);
      band.position.set(0.32, panelY + 0.24, 0.08); band.userData.furnitureId = f.id; band.userData.layerIndex = 0;
      shelf1.add(band);
      addBox(shelf1, 0.07, 0.12, 0.07, 0.21, panelY + 0.18, 0.08, darkMetalMat, 0);
      addBox(shelf1, 0.07, 0.12, 0.07, 0.43, panelY + 0.18, 0.08, darkMetalMat, 0);
      const glow = addBox(shelf1, 0.56, 0.014, 0.16, -0.34, panelY + 0.225, 0.11, warmGlowMat, 0);
      glow.visible = false;
      group.add(shelf1);
      drawerEntries.push({ group: shelf1, baseZ: 0, glow });

      if (f.drawers.length > 1) {
        const shelf2 = new THREE.Group();
        addBox(shelf2, 0.68, 0.035, 0.20, 0.16, panelY - 0.24, 0.12, mat, 1);
        addBox(shelf2, 0.26, 0.16, 0.15, 0.20, panelY - 0.14, 0.12, frostedBoxMat, 1);
        const g2 = addBox(shelf2, 0.64, 0.014, 0.18, 0.16, panelY - 0.215, 0.12, warmGlowMat, 1);
        g2.visible = false;
        group.add(shelf2);
        drawerEntries.push({ group: shelf2, baseZ: 0, glow: g2 });
      }
    } else if (f.kind === 'cart') {
      // Sleek 2-tier rolling utility cart
      const wheelR = 0.055;
      for (const wx of [-w * 0.42, w * 0.42]) {
        for (const wz of [-d * 0.40, d * 0.40]) {
          const wh = new THREE.Mesh(geo(new THREE.CylinderGeometry(wheelR, wheelR, 0.03, 12)), darkMetalMat);
          wh.rotation.z = Math.PI / 2;
          wh.position.set(wx, wheelR, wz);
          wh.userData.furnitureId = f.id;
          group.add(wh);
          addBox(group, 0.032, h - 0.08, 0.032, wx, h * 0.5, wz, edgeMat);
        }
      }
      // Top push handle rails
      addBox(group, 0.032, 0.032, d * 0.84, -w * 0.42, h - 0.02, 0, brassMat);
      addBox(group, 0.032, 0.032, d * 0.84, w * 0.42, h - 0.02, 0, brassMat);

      const trays = Math.max(1, Math.min(3, f.drawers.length));
      for (let i = 0; i < trays; i++) {
        const ty = h - 0.20 - i * ((h - 0.38) / Math.max(1, trays - 1 || 1));
        const tg = new THREE.Group();
        // Rimmed tray
        addBox(tg, w - 0.06, 0.04, d - 0.06, 0, ty, 0, mat, i);
        addBox(tg, w - 0.04, 0.11, 0.03, 0, ty + 0.055, d * 0.5 - 0.045, edgeMat, i);
        addBox(tg, w - 0.04, 0.11, 0.03, 0, ty + 0.055, -d * 0.5 + 0.045, edgeMat, i);
        addBox(tg, 0.03, 0.11, d - 0.06, -w * 0.5 + 0.045, ty + 0.055, 0, edgeMat, i);
        addBox(tg, 0.03, 0.11, d - 0.06, w * 0.5 - 0.045, ty + 0.055, 0, edgeMat, i);
        const glow = addBox(tg, w - 0.14, 0.016, d - 0.14, 0, ty + 0.03, 0, warmGlowMat, i);
        glow.visible = false;
        if (i === 0) {
          const bottle = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.042, 0.042, 0.16, 12)), ceramicMat);
          bottle.position.set(-0.20, ty + 0.10, 0.04); bottle.userData.furnitureId = f.id; bottle.userData.layerIndex = i;
          tg.add(bottle);
          addBox(tg, 0.26, 0.08, 0.22, 0.16, ty + 0.06, -0.02, frostedBoxMat, i);
        }
        group.add(tg);
        drawerEntries.push({ group: tg, baseZ: 0, glow });
      }
    } else {
      // Woven linen & oak lidded storage trunk
      addBox(group, w, h - 0.12, d, 0, (h - 0.12) * 0.5 + 0.04, 0, mat, 0);
      // Corner oak trims
      for (const sx of [-w * 0.5, w * 0.5]) {
        for (const sz of [-d * 0.5, d * 0.5]) {
          addBox(group, 0.05, h - 0.08, 0.05, sx * 0.98, h * 0.48, sz * 0.98, edgeMat, 0);
        }
      }
      // Subtle leather strap latches
      addBox(group, 0.06, 0.14, 0.025, -w * 0.24, h - 0.14, d * 0.5 + 0.012, finishEdgeMats.get('walnut')!, 0);
      addBox(group, 0.06, 0.14, 0.025, w * 0.24, h - 0.14, d * 0.5 + 0.012, finishEdgeMats.get('walnut')!, 0);
      // Hinged lid group anchored at rear top edge
      const lg = new THREE.Group();
      lg.position.set(0, h - 0.08, -d * 0.5);
      addBox(lg, w + 0.04, 0.09, d + 0.04, 0, 0.045, d * 0.5, edgeMat, 0);
      group.add(lg);
      lid = lg;
      const glow = addBox(group, w - 0.14, 0.02, d - 0.14, 0, h - 0.09, 0, warmGlowMat, 0);
      glow.visible = false;
      drawerEntries.push({ group: new THREE.Group(), baseZ: 0, glow });
    }

    group.position.set(f.x, 0, f.z);
    group.rotation.y = -f.turn * (Math.PI / 2);
    furnitureLayer.add(group);
    return { id: f.id, group, topY: h, drawers: drawerEntries, lid, disposables };
  }

  // ---- Camera & Animation State ----
  let state: StudioSceneState | null = null;
  let lastStructureKey = '';
  let yaw = HOME_YAW, targetYaw = HOME_YAW;
  let pitch = HOME_PITCH, targetPitch = HOME_PITCH;
  let zoom = 1.0, targetZoom = 1.0;
  const camTarget = HOME_TARGET.clone();
  const goalTarget = HOME_TARGET.clone();
  let beforeFocus: { target: THREE.Vector3; yaw: number; pitch: number; zoom: number } | null = null;
  let pointer: { x: number; y: number } | null = null;
  let drag: { id: number; x: number; y: number; yaw: number; pitch: number; moved: boolean } | null = null;
  const contacts = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; zoom: number } | null = null;
  let raf = 0;
  let disposed = false;

  const structureKeyOf = (list: Furniture[]) =>
    list.map(f => `${f.id}:${f.kind}:${f.finish}:${f.drawers.length}:${f.drawers.map(d => d.boxes?.length ?? 0).join(',')}`).join('|');

  function schedule() {
    if (!disposed && !raf) raf = requestAnimationFrame(tick);
  }

  function worldPointFromScreen(clientX: number, clientY: number): THREE.Vector3 | null {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    raycaster.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), camera);
    const hits = raycaster.intersectObject(floor, false);
    if (!hits.length) return null;
    const p = hits[0].point;
    const snap = (v: number) => Math.round(v * 2) / 2;
    return new THREE.Vector3(
      Math.max(1.0, Math.min(STUDIO_W - 1.0, snap(p.x))),
      0,
      Math.max(0.9, Math.min(STUDIO_D - 1.0, snap(p.z)))
    );
  }

  function pickFurniture(clientX: number, clientY: number): { id: string; layerIndex?: number } | null {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    raycaster.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), camera);
    const hits = raycaster.intersectObjects(furnitureLayer.children, true);
    if (!hits.length) return null;
    let obj: THREE.Object3D | null = hits[0].object;
    let layerIndex: number | undefined;
    while (obj) {
      if (layerIndex === undefined && typeof obj.userData.layerIndex === 'number') layerIndex = obj.userData.layerIndex;
      if (typeof obj.userData.furnitureId === 'string') return { id: obj.userData.furnitureId, layerIndex };
      obj = obj.parent;
    }
    return null;
  }

  function tick() {
    raf = 0;
    if (disposed || !state) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;

    const dpr = renderer.getPixelRatio();
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      renderer.setSize(w, h, false);
    }

    const instant = state.reducedMotion;
    const k = instant ? 1 : 0.14;
    let moving = false;

    const stepScalar = (cur: number, dst: number) => {
      const diff = dst - cur;
      if (Math.abs(diff) < 0.001) return dst;
      moving = true;
      return cur + diff * k;
    };
    yaw = stepScalar(yaw, targetYaw);
    pitch = stepScalar(pitch, targetPitch);
    zoom = stepScalar(zoom, targetZoom);
    if (camTarget.distanceTo(goalTarget) > 0.004) {
      camTarget.lerp(goalTarget, k);
      moving = true;
    } else {
      camTarget.copy(goalTarget);
    }

    // Animate drawers / trunk lid & update furniture positions smoothly
    for (const f of state.furniture) {
      const p = pieces.get(f.id);
      if (!p) continue;
      p.group.position.x = stepScalar(p.group.position.x, f.x);
      p.group.position.z = stepScalar(p.group.position.z, f.z);
      const wantRot = -f.turn * (Math.PI / 2);
      p.group.rotation.y = stepScalar(p.group.rotation.y, wantRot);

      const isSelected = state.selectedId === f.id;
      p.drawers.forEach((entry, idx) => {
        const open = isSelected && state!.inspecting && idx === state!.activeLayerIndex;
        const targetZ = f.kind === 'sideboard' && open ? 0.34 : 0;
        entry.group.position.z = stepScalar(entry.group.position.z, targetZ);
        if (entry.glow) entry.glow.visible = open;
      });
      if (p.lid) {
        const wantAngle = isSelected && state.inspecting ? -0.45 : 0;
        p.lid.rotation.x = stepScalar(p.lid.rotation.x, wantAngle);
      }
    }

    // Selection ground halo
    const activePiece = state.selectedId ? pieces.get(state.selectedId) : null;
    if (activePiece && (state.inspecting || state.arranging)) {
      haloRing.visible = true;
      haloRing.position.x = activePiece.group.position.x;
      haloRing.position.z = activePiece.group.position.z;
    } else {
      haloRing.visible = false;
    }

    // Arrange mode ghost preview
    if (state.arranging && pointer && (state.placingKind || state.selectedId)) {
      const pt = worldPointFromScreen(pointer.x, pointer.y);
      if (pt) {
        const refKind = state.placingKind ?? state.furniture.find(f => f.id === state!.selectedId)?.kind ?? 'sideboard';
        const [gw, gh, gd] = furnitureFootprint(refKind);
        ghostMesh.scale.set(gw, gh, gd);
        ghostMesh.position.set(pt.x, gh * 0.5, pt.z);
        ghostMesh.visible = true;
      } else {
        ghostMesh.visible = false;
      }
    } else {
      ghostMesh.visible = false;
    }

    // Camera framing
    const aspect = w / h;
    const baseHalf = Math.max(5.22, 6.20 / aspect);
    const half = baseHalf / zoom;
    camera.left = -half * aspect;
    camera.right = half * aspect;
    camera.top = half;
    camera.bottom = -half;
    camera.updateProjectionMatrix();

    const dist = 24;
    camera.position.set(
      camTarget.x + dist * Math.sin(yaw) * Math.cos(pitch),
      camTarget.y + dist * Math.sin(pitch),
      camTarget.z + dist * Math.cos(yaw) * Math.cos(pitch)
    );
    camera.lookAt(camTarget);
    camera.updateMatrixWorld();

    renderer.render(scene, camera);
    canvas.dataset.rendered = 'studio-3d';

    // Project 3D anchors for Style 2 glowing spatial hotspots
    const anchors: AnchorProjection[] = [];
    for (const f of state.furniture) {
      const p = pieces.get(f.id);
      if (!p) continue;
      const v = new THREE.Vector3(p.group.position.x, p.topY + 0.14, p.group.position.z).project(camera);
      anchors.push({
        id: f.id,
        x: (v.x * 0.5 + 0.5) * w,
        y: (0.5 - v.y * 0.5) * h,
        visible: v.z < 1 && Math.abs(v.x) < 0.94 && Math.abs(v.y) < 0.92,
      });
    }
    handlers.onProject(anchors);

    if (moving) schedule();
  }

  // ---- Pointer & Wheel Controls ----
  canvas.oncontextmenu = e => e.preventDefault();
  canvas.onpointerdown = e => {
    contacts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events may skip capture */ }
    if (contacts.size === 2) {
      const [a, b] = [...contacts.values()];
      pinch = { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), zoom: targetZoom };
      drag = null;
      return;
    }
    if (contacts.size > 2 || pinch) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: targetYaw, pitch: targetPitch, moved: false };
  };

  canvas.onpointermove = e => {
    if (contacts.has(e.pointerId)) contacts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && contacts.size >= 2) {
      const [a, b] = [...contacts.values()];
      const d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      targetZoom = Math.max(0.72, Math.min(2.35, pinch.zoom * (d / pinch.d)));
      schedule();
      return;
    }
    pointer = { x: e.clientX, y: e.clientY };
    if (drag && drag.id === e.pointerId) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 5) drag.moved = true;
      if (drag.moved) {
        targetYaw = Math.max(-0.08, Math.min(1.62, drag.yaw - dx * 0.008));
        targetPitch = Math.max(0.24, Math.min(1.14, drag.pitch + dy * 0.006));
        schedule();
        return;
      }
    }
    if (state?.arranging) {
      schedule();
    } else if (e.pointerType === 'mouse') {
      const over = pickFurniture(e.clientX, e.clientY);
      canvas.style.cursor = over ? 'pointer' : 'grab';
    }
  };

  canvas.onpointerup = e => {
    contacts.delete(e.pointerId);
    if (pinch) { if (!contacts.size) pinch = null; return; }
    if (!drag || drag.id !== e.pointerId) return;
    const isClick = !drag.moved;
    drag = null;
    if (e.pointerType !== 'mouse') { pointer = null; schedule(); }
    if (!isClick || !state) return;

    // In arrange mode with a placingKind active, clicking floor places new piece directly
    if (state.arranging && state.placingKind) {
      const pt = worldPointFromScreen(e.clientX, e.clientY);
      if (pt) handlers.onFloorClick(pt.x, pt.z);
      return;
    }
    const picked = pickFurniture(e.clientX, e.clientY);
    if (picked) {
      handlers.onSelectFurniture(picked.id, picked.layerIndex);
      return;
    }
    if (state.arranging && state.selectedId) {
      const pt = worldPointFromScreen(e.clientX, e.clientY);
      if (pt) handlers.onFloorClick(pt.x, pt.z);
    }
  };

  canvas.onpointercancel = e => { contacts.delete(e.pointerId); drag = null; if (!contacts.size) pinch = null; pointer = null; schedule(); };
  canvas.onpointerleave = () => { pointer = null; canvas.style.cursor = 'grab'; schedule(); };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    targetZoom = Math.max(0.72, Math.min(2.35, targetZoom * Math.exp(-Math.sign(e.deltaY) * 0.09)));
    schedule();
  };
  canvas.addEventListener('wheel', onWheel, { passive: false });
  const observer = new ResizeObserver(() => schedule());
  observer.observe(canvas);

  return {
    sync(next) {
      state = next;
      const key = structureKeyOf(next.furniture);
      if (key !== lastStructureKey) {
        clearPieces();
        for (const f of next.furniture) pieces.set(f.id, buildFurniturePiece(f));
        lastStructureKey = key;
      }
      gridGroup.visible = next.arranging;
      schedule();
    },
    focusFurniture(id) {
      const f = state?.furniture.find(item => item.id === id);
      if (!f) return;
      if (!beforeFocus) beforeFocus = { target: goalTarget.clone(), yaw: targetYaw, pitch: targetPitch, zoom: targetZoom };
      const [, h] = furnitureFootprint(f.kind);
      goalTarget.set(f.x, Math.min(1.18, h * 0.54), f.z);
      targetYaw = f.turn === 3 ? 1.12 : f.turn === 1 ? 0.34 : 0.44;
      targetPitch = 0.42;
      targetZoom = 1.58;
      schedule();
    },
    unfocus() {
      if (beforeFocus) {
        goalTarget.copy(beforeFocus.target);
        targetYaw = beforeFocus.yaw;
        targetPitch = beforeFocus.pitch;
        targetZoom = beforeFocus.zoom;
        beforeFocus = null;
        schedule();
      }
    },
    zoomBy(delta) {
      targetZoom = Math.max(0.72, Math.min(2.35, targetZoom + delta * 0.22));
      schedule();
    },
    reset() {
      beforeFocus = null;
      goalTarget.copy(HOME_TARGET);
      targetYaw = HOME_YAW;
      targetPitch = HOME_PITCH;
      targetZoom = 1.0;
      schedule();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      canvas.removeEventListener('wheel', onWheel);
      canvas.oncontextmenu = canvas.onpointerdown = canvas.onpointermove = canvas.onpointerup = canvas.onpointercancel = canvas.onpointerleave = null;
      clearPieces();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
      scene.clear();
      renderer.dispose();
      queueMicrotask(() => { if (!canvas.isConnected) renderer.forceContextLoss(); });
    },
  };
}
