import * as THREE from 'three';
import type { Finish, Furniture, FurnitureKind } from './inventory';

import { STUDIO_W, STUDIO_D, furnitureFootprint, collision, constrain } from './layout';
const WALL_H = 3.85;
const HOME_TARGET = new THREE.Vector3(STUDIO_W * 0.48, 1.38, STUDIO_D * 0.48);
const HOME_YAW = 0.72;
const HOME_PITCH = 0.56;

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
  onFloorClick(x: number, z: number, id?: string): void;
  onProject(anchors: AnchorProjection[]): void;
  onError(): void;
};

export type StudioScene = {
  sync(state: StudioSceneState): void;
  focusFurniture(id: string): void;
  grab(id: string, event: PointerEvent): void;
  unfocus(): void;
  zoomBy(delta: number): void;
  reset(): void;
  dispose(): void;
};

const FINISH_PALETTE: Record<Finish, { base: string; grain: string; edge: string; rough: number }> = {
  oak: { base: '#be915e', grain: '#966638', edge: '#885b30', rough: 0.52 },
  walnut: { base: '#694228', grain: '#482b17', edge: '#3d2312', rough: 0.42 },
  linen: { base: '#e2d9cb', grain: '#cbbda8', edge: '#b6a58e', rough: 0.84 },
  sage: { base: '#879d8f', grain: '#6e8677', edge: '#5c7365', rough: 0.64 },
  honey: { base: '#be915e', grain: '#966638', edge: '#885b30', rough: 0.52 },
  cherry: { base: '#694228', grain: '#482b17', edge: '#3d2312', rough: 0.42 },
};

function makeWoodTexture(base: string, grain: string, planks = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 512);

  if (planks) {
    const rows = 10;
    const h = 512 / rows;
    for (let r = 0; r < rows; r++) {
      const tone = ((r * 37) % 5) - 2;
      g.fillStyle = tone >= 0 ? `rgba(255,244,224,${tone * 0.03})` : `rgba(74,44,18,${-tone * 0.032})`;
      g.fillRect(0, r * h, 512, h);
      g.strokeStyle = 'rgba(72, 44, 20, 0.28)';
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(0, r * h + 0.5);
      g.lineTo(512, r * h + 0.5);
      g.stroke();
      const j1 = ((r * 167 + 90) % 410) + 45;
      g.beginPath(); g.moveTo(j1, r * h); g.lineTo(j1, (r + 1) * h); g.stroke();
    }
  }

  g.strokeStyle = grain;
  g.globalAlpha = 0.26;
  for (let i = 0; i < 64; i++) {
    const y = (i / 64) * 512;
    g.lineWidth = 1.0 + (i % 3) * 0.7;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(170, y + Math.sin(i * 1.3) * 5, 340, y - Math.cos(i * 1.1) * 5, 512, y);
    g.stroke();
  }
  g.globalAlpha = 1;

  if (planks) {
    // Baked soft warm corner ambient occlusion along back (top) and left edges
    const aoLeft = g.createLinearGradient(0, 0, 110, 0);
    aoLeft.addColorStop(0, 'rgba(66, 40, 18, 0.24)');
    aoLeft.addColorStop(1, 'rgba(66, 40, 18, 0)');
    g.fillStyle = aoLeft;
    g.fillRect(0, 0, 512, 512);
    const aoTop = g.createLinearGradient(0, 0, 0, 110);
    aoTop.addColorStop(0, 'rgba(66, 40, 18, 0.22)');
    aoTop.addColorStop(1, 'rgba(66, 40, 18, 0)');
    g.fillStyle = aoTop;
    g.fillRect(0, 0, 512, 512);
    // Warm sunlight glow pool falling from left window
    const sunPool = g.createRadialGradient(170, 210, 18, 220, 250, 220);
    sunPool.addColorStop(0, 'rgba(255, 246, 220, 0.34)');
    sunPool.addColorStop(0.55, 'rgba(255, 232, 188, 0.14)');
    sunPool.addColorStop(1, 'rgba(255, 232, 188, 0)');
    g.fillStyle = sunPool;
    g.fillRect(0, 0, 512, 512);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (!planks) tex.repeat.set(1.2, 1.2);
  return tex;
}

function makeWallTexture(cornerOnLeft: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, '#f4ebdc');
  bg.addColorStop(0.7, '#ebd9c1');
  bg.addColorStop(1, '#dec6a8');
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 256);
  // Subtle warm corner AO gradient where the two walls meet
  const corner = cornerOnLeft
    ? g.createLinearGradient(0, 0, 100, 0)
    : g.createLinearGradient(256, 0, 156, 0);
  corner.addColorStop(0, 'rgba(92, 62, 34, 0.24)');
  corner.addColorStop(1, 'rgba(92, 62, 34, 0)');
  g.fillStyle = corner;
  g.fillRect(0, 0, 256, 256);
  // Subtle floor baseboard AO
  const bot = g.createLinearGradient(0, 256, 0, 210);
  bot.addColorStop(0, 'rgba(84, 54, 28, 0.20)');
  bot.addColorStop(1, 'rgba(84, 54, 28, 0)');
  g.fillStyle = bot;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePegboardTexture(base: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(66, 42, 22, 0.52)';
  for (let y = 16; y < 246; y += 18) {
    for (let x = 16; x < 246; x += 18) {
      g.beginPath();
      g.arc(x, y, 2.7, 0, Math.PI * 2);
      g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStudioEnv(renderer: THREE.WebGLRenderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#eadcc8');
  const warmTop = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ color: '#fff8ec', side: THREE.DoubleSide }));
  warmTop.position.set(0, 6, 0); warmTop.rotation.x = Math.PI / 2;
  const sunBox = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshBasicMaterial({ color: '#fff1d2', side: THREE.DoubleSide }));
  sunBox.position.set(-6, 3, 2); sunBox.lookAt(0, 1, 0);
  const fillBox = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshBasicMaterial({ color: '#e4d6c4', side: THREE.DoubleSide }));
  fillBox.position.set(6, 2, -4); fillBox.lookAt(0, 1, 0);
  envScene.add(warmTop, sunBox, fillBox);
  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  warmTop.geometry.dispose(); (warmTop.material as THREE.Material).dispose();
  sunBox.geometry.dispose(); (sunBox.material as THREE.Material).dispose();
  fillBox.geometry.dispose(); (fillBox.material as THREE.Material).dispose();
  return rt;
}

export function makeStudioScene(canvas: HTMLCanvasElement, handlers: StudioSceneHandlers): StudioScene {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    handlers.onError();
    return { sync() {}, grab() {}, focusFurniture() {}, unfocus() {}, zoomBy() {}, reset() {}, dispose() {} };
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .98;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const reflection = makeStudioEnv(renderer);
  scene.environment = reflection.texture;
  scene.environmentIntensity = .72;

  const camera = new THREE.OrthographicCamera(-6, 6, 4.5, -4.5, 0.1, 120);
  const raycaster = new THREE.Raycaster();

  // ---- Rich Warm Sunlit Studio Lighting (matching storage_ref_1!) ----
  const hemi = new THREE.HemisphereLight(0xfff6e6, 0x9b7952, 0.55);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffe7c2, 2.25);
  sun.position.set(-7.5, 11.5, 6.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 32;
  sun.shadow.camera.left = -8.5;
  sun.shadow.camera.right = 8.5;
  sun.shadow.camera.top = 8.5;
  sun.shadow.camera.bottom = -8.5;
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 3;
  scene.add(sun);

  const rim = new THREE.DirectionalLight(0xfff1dc, 0.38);
  rim.position.set(10, 9, 8);
  scene.add(rim);

  // Dynamic warm interior PointLight that ignites inside an open drawer/shelf!
  const drawerLight = new THREE.PointLight(0xffc978, 0, 2.8, 1.8);
  scene.add(drawerLight);

  // ---- Shared Cached Textures & Materials ----
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const trackMat = <T extends THREE.Material>(m: T) => { materials.push(m); return m; };
  const trackGeo = <T extends THREE.BufferGeometry>(g: T) => { geometries.push(g); return g; };

  const floorTex = makeWoodTexture('#bc8d58', '#8d5d30', true);
  const backWallTex = makeWallTexture(true);
  const leftWallTex = makeWallTexture(false);
  textures.push(floorTex, backWallTex, leftWallTex);

  const finishMats = new Map<Finish, THREE.MeshStandardMaterial>();
  const finishEdgeMats = new Map<Finish, THREE.MeshStandardMaterial>();
  const pegMats = new Map<Finish, THREE.MeshStandardMaterial>();
  for (const key of ['oak', 'walnut', 'linen', 'sage'] as Finish[]) {
    const p = FINISH_PALETTE[key];
    const tex = makeWoodTexture(p.base, p.grain, false);
    textures.push(tex);
    finishMats.set(key, trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: p.rough, metalness: 0.04, envMapIntensity: 0.72 })));
    finishEdgeMats.set(key, trackMat(new THREE.MeshStandardMaterial({ color: p.edge, roughness: p.rough + 0.06, metalness: 0.03, envMapIntensity: 0.55 })));
    const ptex = makePegboardTexture(p.base);
    textures.push(ptex);
    pegMats.set(key, trackMat(new THREE.MeshStandardMaterial({ map: ptex, roughness: 0.62, metalness: 0.03, envMapIntensity: 0.5 })));
  }

  const brassMat = trackMat(new THREE.MeshStandardMaterial({ color: '#cfa866', roughness: 0.28, metalness: 0.78 }));
  const darkMetalMat = trackMat(new THREE.MeshStandardMaterial({ color: '#2b2826', roughness: 0.38, metalness: 0.55 }));
  const frostedBoxMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e9e2d7', roughness: 0.28, metalness: 0.04, transparent: true, opacity: 0.84, envMapIntensity: 0.85 }));
  const frostedLidMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f7f3eb', roughness: 0.30, metalness: 0.04, transparent: true, opacity: 0.92 }));
  const fileBoxMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ebe4d8', roughness: 0.62, metalness: 0.02 }));
  const warmGlowMat = trackMat(new THREE.MeshStandardMaterial({ color: '#fff4de', emissive: '#ffbd66', emissiveIntensity: 0.95, roughness: 0.4 }));
  const leatherMat = trackMat(new THREE.MeshStandardMaterial({ color: '#9c623a', roughness: 0.58 }));
  const ceramicMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f7f3ec', roughness: 0.35, metalness: 0.05 }));

  // ---- Architectural Miniature Room Diorama Shell (matching storage_ref_1!) ----
  const roomGroup = new THREE.Group();
  scene.add(roomGroup);

  // Soft ambient ground drop shadow beneath floating architectural slab
  const shadowCan = document.createElement('canvas');
  shadowCan.width = 256; shadowCan.height = 256;
  const sg = shadowCan.getContext('2d')!;
  const sGrad = sg.createRadialGradient(128, 128, 30, 128, 128, 126);
  sGrad.addColorStop(0, 'rgba(62, 42, 22, 0.34)');
  sGrad.addColorStop(0.62, 'rgba(62, 42, 22, 0.14)');
  sGrad.addColorStop(1, 'rgba(62, 42, 22, 0)');
  sg.fillStyle = sGrad; sg.fillRect(0, 0, 256, 256);
  const shadowTex = new THREE.CanvasTexture(shadowCan);
  textures.push(shadowTex);
  const floatShadow = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(STUDIO_W + 3.8, STUDIO_D + 3.8)), trackMat(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })));
  floatShadow.rotation.x = -Math.PI / 2;
  floatShadow.position.set(STUDIO_W * 0.5 + 0.35, -0.44, STUDIO_D * 0.5 + 0.35);
  roomGroup.add(floatShadow);

  // Thick beveled architectural plinth slab
  const plinthSideMat = trackMat(new THREE.MeshStandardMaterial({ color: '#d8c5ac', roughness: 0.64 }));
  const plinthMat = trackMat(new THREE.MeshStandardMaterial({ color: '#efe5d6', roughness: 0.68 }));
  const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(STUDIO_W + 0.42, 0.34, STUDIO_D + 0.42)), [plinthSideMat, plinthSideMat, plinthMat, plinthSideMat, plinthSideMat, plinthSideMat]);
  plinth.position.set(STUDIO_W * 0.5, -0.17, STUDIO_D * 0.5);
  plinth.receiveShadow = true;
  roomGroup.add(plinth);

  // Specular honey-oak plank floor
  const floorMat = trackMat(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.44, metalness: 0.04, envMapIntensity: 0.82 }));
  const floor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(STUDIO_W, STUDIO_D)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(STUDIO_W * 0.5, 0.004, STUDIO_D * 0.5);
  floor.receiveShadow = true;
  roomGroup.add(floor);

  // Cutaway architectural walls with baked corner ambient occlusion
  const backWallMat = trackMat(new THREE.MeshStandardMaterial({ map: backWallTex, roughness: 0.82, envMapIntensity: 0.35 }));
  const leftWallMat = trackMat(new THREE.MeshStandardMaterial({ map: leftWallTex, roughness: 0.82, envMapIntensity: 0.35 }));
  const wallCapMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f3eadb', roughness: 0.72 }));

  const backWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(STUDIO_W + 0.42, WALL_H, 0.24)), [wallCapMat, wallCapMat, wallCapMat, wallCapMat, backWallMat, wallCapMat]);
  backWall.position.set(STUDIO_W * 0.5, WALL_H * 0.5, -0.12);
  backWall.receiveShadow = true;
  backWall.castShadow = true;
  roomGroup.add(backWall);

  const leftWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, WALL_H, STUDIO_D + 0.24)), [leftWallMat, wallCapMat, wallCapMat, wallCapMat, wallCapMat, wallCapMat]);
  leftWall.position.set(-0.12, WALL_H * 0.5, STUDIO_D * 0.5 + 0.12);
  leftWall.receiveShadow = true;
  leftWall.castShadow = true;
  roomGroup.add(leftWall);

  // Recessed tall glowing window on LEFT wall (storage_ref_1 exact signature lighting!)
  const winGroup = new THREE.Group();
  winGroup.position.set(0.02, 2.25, 2.15);
  winGroup.rotation.y = Math.PI / 2;
  const winGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: '#fffdf6', toneMapped: false }));
  const pane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.05, 2.15)), winGlowMat);
  pane.position.z = 0.015;
  winGroup.add(pane);
  const winFrameMat = finishMats.get('oak')!;
  for (const y of [-1.08, 1.08]) {
    const b = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.20, 0.09, 0.12)), winFrameMat);
    b.position.set(0, y, 0.04); winGroup.add(b);
  }
  for (const x of [-1.06, 0, 1.06]) {
    const b = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.09, 2.24, 0.12)), winFrameMat);
    b.position.set(x, 0, 0.04); winGroup.add(b);
  }
  // Subtle warm window sill
  const sill = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.30, 0.06, 0.18)), winFrameMat);
  sill.position.set(0, -1.11, 0.07); sill.castShadow = true; winGroup.add(sill);
  roomGroup.add(winGroup);

  // Two diffuse pools of daylight, separated by the window mullion. Baking the soft
  // edges once avoids a postprocessing pass whenever the camera moves.
  const panes = document.createElement('canvas');
  panes.width = panes.height = 256;
  const light = panes.getContext('2d')!;
  light.filter = 'blur(5px)';
  light.fillStyle = '#fff6d8';
  light.transform(1, -.11, 0, 1, 0, 14);
  light.fillRect(18, 34, 220, 89);
  light.fillRect(18, 135, 220, 89);
  const paneTex = new THREE.CanvasTexture(panes);
  paneTex.colorSpace = THREE.SRGBColorSpace;
  textures.push(paneTex);
  const sunBeamMat = trackMat(new THREE.MeshBasicMaterial({ map: paneTex, transparent: true, opacity: .42, depthWrite: false, toneMapped: false }));
  const sunBeam = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.1, 2.9)), sunBeamMat);
  sunBeam.rotation.x = -Math.PI / 2;
  sunBeam.position.set(2.8, 0.012, 2.1);
  roomGroup.add(sunBeam);

  const shade = document.createElement('canvas');
  shade.width = shade.height = 128;
  const ink = shade.getContext('2d')!;
  ink.filter = 'blur(10px)';
  ink.fillStyle = '#321900';
  ink.fillRect(21, 23, 86, 82);
  const shadeTex = new THREE.CanvasTexture(shade);
  shadeTex.colorSpace = THREE.SRGBColorSpace;
  textures.push(shadeTex);
  const contactMat = trackMat(new THREE.MeshBasicMaterial({ map: shadeTex, transparent: true, opacity: .4, depthWrite: false }));

  // Subtle arrange-mode architectural grid (hidden by default!)
  const gridGroup = new THREE.Group();
  const gridMat = trackMat(new THREE.LineBasicMaterial({ color: '#8c7256', transparent: true, opacity: 0.34 }));
  const gridPts: number[] = [];
  for (let x = 0.6; x <= STUDIO_W - 0.4; x += 0.8) gridPts.push(x, 0.024, 0.4, x, 0.024, STUDIO_D - 0.4);
  for (let z = 0.4; z <= STUDIO_D - 0.4; z += 0.8) gridPts.push(0.6, 0.024, z, STUDIO_W - 0.4, 0.024, z);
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
  ghostMesh.add(new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(ghostGeo)), ghostEdgeMat));
  ghostMesh.visible = false;
  scene.add(ghostMesh);

  // Subtle selection ground halo
  const haloMat = trackMat(new THREE.MeshBasicMaterial({ color: '#186257', transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false }));
  const haloRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.95, 1.08, 44)), haloMat);
  haloRing.rotation.x = -Math.PI / 2;
  haloRing.position.y = 0.024;
  haloRing.visible = false;
  scene.add(haloRing);

  // ---- Dynamic Furniture Container ----
  const furnitureLayer = new THREE.Group();
  scene.add(furnitureLayer);

  type BuiltPiece = {
    id: string;
    group: THREE.Group;
    topY: number;
    drawers: { group: THREE.Group; baseZ: number; glow?: THREE.Mesh; lightPos?: THREE.Vector3 }[];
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
    const normFinish = f.finish === 'honey' ? 'oak' : f.finish === 'cherry' ? 'walnut' : (FINISH_PALETTE[f.finish] ? f.finish : 'oak');
    const mat = finishMats.get(normFinish) ?? finishMats.get('oak')!;
    const edgeMat = finishEdgeMats.get(normFinish) ?? finishEdgeMats.get('oak')!;
    const pegMat = pegMats.get(normFinish) ?? pegMats.get('oak')!;
    const drawerEntries: BuiltPiece['drawers'] = [];
    let lid: THREE.Group | undefined;
    const [w, h, d] = furnitureFootprint(f.kind);

    if (f.kind !== 'pegboard') {
      const contact = new THREE.Mesh(geo(new THREE.PlaneGeometry(w * 1.45, d * 1.88)), contactMat);
      contact.rotation.x = -Math.PI / 2;
      contact.position.set(0, .017, 0);
      contact.raycast = () => {};
      group.add(contact);
    }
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
      // Sculpted walnut 3-column architectural credenza (storage_ref_1 centerpiece!)
      const legH = 0.26;
      for (const lx of [-w * 0.44, w * 0.44]) {
        for (const lz of [-d * 0.36, d * 0.36]) {
          const leg = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.032, 0.018, legH, 12)), edgeMat);
          leg.position.set(lx, legH * 0.5, lz);
          leg.castShadow = true; leg.userData.furnitureId = f.id;
          group.add(leg);
        }
      }
      const bodyH = h - legH;
      const bodyY = legH + bodyH * 0.5;
      addBox(group, w, 0.055, d + 0.03, 0, h - 0.027, 0, mat);
      addBox(group, w - 0.04, 0.045, d, 0, legH + 0.022, 0, edgeMat);
      addBox(group, 0.055, bodyH, d, -w * 0.5 + 0.028, bodyY, 0, mat);
      addBox(group, 0.055, bodyH, d, w * 0.5 - 0.028, bodyY, 0, mat);
      addBox(group, w - 0.08, bodyH, 0.04, 0, bodyY, -d * 0.5 + 0.02, edgeMat);

      // Left & right side cabinet doors (sculptural 3-column credenza rhythm)
      const colW = (w - 0.16) / 3;
      for (const sideX of [-colW, colW]) {
        addBox(group, colW - 0.04, bodyH - 0.12, 0.04, sideX, bodyY, d * 0.5 - 0.015, mat);
        addBox(group, 0.025, 0.025, 0.03, sideX + (sideX < 0 ? colW * 0.34 : -colW * 0.34), bodyY + 0.22, d * 0.5 + 0.015, brassMat);
      }

      // Center column: dynamic stacked drawers with glowing warm open cavity!
      const n = Math.max(1, Math.min(6, f.drawers.length));
      const innerH = bodyH - 0.12;
      const step = innerH / n;
      for (let i = 0; i < n; i++) {
        const dg = new THREE.Group();
        const cy = h - 0.07 - step * (i + 0.5);
        const faceH = Math.max(0.11, step - 0.03);
        const dw = colW - 0.04;
        addBox(dg, dw, faceH, 0.04, 0, cy, d * 0.5 - 0.015, mat, i);
        // Inner wooden tray box
        addBox(dg, dw - 0.06, faceH * 0.72, d - 0.14, 0, cy - faceH * 0.08, -0.02, edgeMat, i);
        const glow = addBox(dg, dw - 0.12, 0.025, d - 0.20, 0, cy - faceH * 0.34, 0.02, warmGlowMat, i);
        glow.visible = false;
        // Miniature notebook & frosted organizer inside tray
        addBox(dg, dw * 0.38, faceH * 0.34, d * 0.36, -dw * 0.18, cy - faceH * 0.12, 0.04, fileBoxMat, i);
        addBox(dg, dw * 0.34, faceH * 0.38, d * 0.40, dw * 0.18, cy - faceH * 0.10, 0.02, frostedBoxMat, i);
        // Subtle recessed brushed brass pull
        addBox(dg, 0.24, 0.022, 0.028, 0, cy, d * 0.5 + 0.018, brassMat, i);
        group.add(dg);
        drawerEntries.push({ group: dg, baseZ: 0, glow, lightPos: new THREE.Vector3(0, cy + 0.16, d * 0.5 + 0.35) });
      }
    } else if (f.kind === 'bookcase') {
      // Natural oak bookcase stocked with frosted translucent boxes & upright white file boxes (storage_ref_1!)
      addBox(group, 0.065, h, d, -w * 0.5 + 0.032, h * 0.5, 0, mat);
      addBox(group, 0.065, h, d, w * 0.5 - 0.032, h * 0.5, 0, mat);
      addBox(group, w, 0.065, d + 0.02, 0, h - 0.032, 0, mat);
      addBox(group, w, 0.14, d, 0, 0.07, 0, mat);
      addBox(group, w - 0.08, h - 0.14, 0.035, 0, h * 0.5, -d * 0.5 + 0.02, edgeMat);

      const n = Math.max(1, Math.min(6, f.drawers.length));
      const usableH = h - 0.24;
      const step = usableH / n;
      for (let i = 0; i < n; i++) {
        const shelfY = h - 0.08 - step * (i + 1);
        addBox(group, w - 0.11, 0.045, d - 0.04, 0, shelfY, 0, mat, i);
        const dg = new THREE.Group();
        const glow = addBox(dg, w - 0.18, 0.018, d - 0.12, 0, shelfY + 0.032, 0.02, warmGlowMat, i);
        glow.visible = false;

        if (i === n - 1) {
          // Bottom shelf: neat row of upright cream architectural file organizers
          for (let k = 0; k < 5; k++) {
            const fx = -w * 0.36 + k * 0.16;
            addBox(dg, 0.12, Math.min(step * 0.72, 0.42), d * 0.74, fx, shelfY + 0.025 + Math.min(step * 0.36, 0.21), 0.02, fileBoxMat, i);
          }
          addBox(dg, 0.52, Math.min(step * 0.52, 0.32), d * 0.76, w * 0.24, shelfY + 0.025 + Math.min(step * 0.26, 0.16), 0.02, frostedBoxMat, i);
          addBox(dg, 0.54, 0.035, d * 0.78, w * 0.24, shelfY + 0.025 + Math.min(step * 0.52, 0.32), 0.02, frostedLidMat, i);
        } else {
          // Upper & middle shelves: neatly paired translucent frosted storage boxes with lid rims!
          const bh = Math.min(step * 0.54, 0.32);
          for (const bx of [-w * 0.22, w * 0.22]) {
            addBox(dg, w * 0.38, bh, d * 0.76, bx, shelfY + 0.025 + bh * 0.5, 0.03, frostedBoxMat, i);
            addBox(dg, w * 0.40, 0.035, d * 0.79, bx, shelfY + 0.025 + bh + 0.012, 0.03, frostedLidMat, i);
            // Tiny handle slot
            addBox(dg, 0.12, 0.026, 0.02, bx, shelfY + 0.025 + bh * 0.72, d * 0.41, edgeMat, i);
          }
        }
        group.add(dg);
        drawerEntries.push({ group: dg, baseZ: 0, glow, lightPos: new THREE.Vector3(0, shelfY + 0.28, 0.55) });
      }
    } else if (f.kind === 'pegboard') {
      // Clean wall-mounted floating birch pegboard (NO clunky floor legs!)
      const mountY = 2.28;
      addBox(group, w, h, 0.055, 0, mountY, 0, pegMat, 0);
      addBox(group, w + 0.05, 0.04, 0.07, 0, mountY + h * 0.5, 0, edgeMat);
      addBox(group, w + 0.05, 0.04, 0.07, 0, mountY - h * 0.5, 0, edgeMat);
      addBox(group, 0.04, h + 0.04, 0.07, -w * 0.5, mountY, 0, edgeMat);
      addBox(group, 0.04, h + 0.04, 0.07, w * 0.5, mountY, 0, edgeMat);

      const shelf = new THREE.Group();
      addBox(shelf, 0.64, 0.04, 0.22, -0.44, mountY - 0.18, 0.12, mat, 0);
      addBox(shelf, 0.56, 0.08, 0.18, 0.36, mountY - 0.26, 0.10, ceramicMat, 0);
      // Hanging minimalist headphones
      const band = new THREE.Mesh(geo(new THREE.TorusGeometry(0.11, 0.02, 8, 16, Math.PI)), ceramicMat);
      band.position.set(-0.56, mountY + 0.22, 0.08); band.userData.furnitureId = f.id; band.userData.layerIndex = 0;
      shelf.add(band);
      addBox(shelf, 0.07, 0.13, 0.07, -0.67, mountY + 0.15, 0.08, ceramicMat, 0);
      addBox(shelf, 0.07, 0.13, 0.07, -0.45, mountY + 0.15, 0.08, ceramicMat, 0);
      // Brass hanging tools
      addBox(shelf, 0.04, 0.28, 0.03, 0.22, mountY + 0.16, 0.06, brassMat, 0);
      addBox(shelf, 0.04, 0.24, 0.03, 0.38, mountY + 0.18, 0.06, darkMetalMat, 0);
      const glow = addBox(shelf, 0.60, 0.018, 0.18, -0.44, mountY - 0.15, 0.12, warmGlowMat, 0);
      glow.visible = false;
      group.add(shelf);
      drawerEntries.push({ group: shelf, baseZ: 0, glow, lightPos: new THREE.Vector3(0, mountY, 0.5) });
    } else if (f.kind === 'cart') {
      // Natural oak 2-tier wheeled architectural trolley (storage_ref_1 right side!)
      const wheelR = 0.06;
      for (const wx of [-w * 0.42, w * 0.42]) {
        for (const wz of [-d * 0.38, d * 0.38]) {
          const wh = new THREE.Mesh(geo(new THREE.CylinderGeometry(wheelR, wheelR, 0.035, 14)), darkMetalMat);
          wh.rotation.z = Math.PI / 2;
          wh.position.set(wx, wheelR, wz); wh.userData.furnitureId = f.id;
          group.add(wh);
          addBox(group, 0.045, h - 0.08, 0.045, wx, h * 0.5 + 0.02, wz, mat);
        }
      }
      // Curved-look top side push handles
      addBox(group, 0.045, 0.045, d * 0.80, -w * 0.42, h, 0, mat);
      addBox(group, 0.045, 0.045, d * 0.80, w * 0.42, h, 0, mat);

      const trays = Math.max(1, Math.min(3, f.drawers.length));
      for (let i = 0; i < trays; i++) {
        const ty = h - 0.22 - i * ((h - 0.42) / Math.max(1, trays - 1 || 1));
        const tg = new THREE.Group();
        addBox(tg, w - 0.06, 0.04, d - 0.06, 0, ty, 0, mat, i);
        addBox(tg, w - 0.04, 0.09, 0.03, 0, ty + 0.05, d * 0.5 - 0.045, mat, i);
        addBox(tg, w - 0.04, 0.09, 0.03, 0, ty + 0.05, -d * 0.5 + 0.045, mat, i);
        const glow = addBox(tg, w - 0.16, 0.016, d - 0.16, 0, ty + 0.03, 0, warmGlowMat, i);
        glow.visible = false;
        if (i === 0) {
          addBox(tg, 0.22, 0.08, 0.16, -0.14, ty + 0.06, 0.02, darkMetalMat, i);
          addBox(tg, 0.24, 0.045, 0.07, 0.16, ty + 0.045, -0.02, ceramicMat, i);
        } else {
          addBox(tg, 0.48, 0.24, 0.36, 0, ty + 0.14, 0, frostedBoxMat, i);
          addBox(tg, 0.50, 0.03, 0.38, 0, ty + 0.27, 0, frostedLidMat, i);
        }
        group.add(tg);
        drawerEntries.push({ group: tg, baseZ: 0, glow, lightPos: new THREE.Vector3(0, ty + 0.25, 0.35) });
      }
    } else {
      // Woven oat-linen & rounded oak-frame storage trunk
      addBox(group, w, h - 0.12, d, 0, (h - 0.12) * 0.5 + 0.04, 0, mat, 0);
      for (const sx of [-w * 0.5, w * 0.5]) {
        for (const sz of [-d * 0.5, d * 0.5]) {
          addBox(group, 0.06, h - 0.06, 0.06, sx * 0.97, h * 0.48, sz * 0.97, finishMats.get('oak')!, 0);
        }
      }
      addBox(group, 0.065, 0.11, 0.025, 0, h - 0.13, d * 0.5 + 0.012, leatherMat, 0);
      const lg = new THREE.Group();
      lg.position.set(0, h - 0.08, -d * 0.5);
      addBox(lg, w + 0.04, 0.09, d + 0.04, 0, 0.045, d * 0.5, finishMats.get('oak')!, 0);
      group.add(lg);
      lid = lg;
      const glow = addBox(group, w - 0.16, 0.02, d - 0.16, 0, h - 0.09, 0, warmGlowMat, 0);
      glow.visible = false;
      drawerEntries.push({ group: new THREE.Group(), baseZ: 0, glow, lightPos: new THREE.Vector3(0, h + 0.2, 0.3) });
    }

    group.position.set(f.x, 0, f.z);
    group.rotation.y = -f.turn * (Math.PI / 2);
    furnitureLayer.add(group);
    const anchorTopY = f.kind === 'pegboard' ? 2.95 : h;
    return { id: f.id, group, topY: anchorTopY, drawers: drawerEntries, lid, disposables };
  }

  // ---- Camera & Animation State ----
  let state: StudioSceneState | null = null;
  let lastStructureKey = '';
  let yaw = HOME_YAW, targetYaw = HOME_YAW;
  let focusYaw = HOME_YAW;
  const nearAngle = (angle: number, reference: number) =>
    reference + Math.atan2(Math.sin(angle - reference), Math.cos(angle - reference));
  let pitch = HOME_PITCH, targetPitch = HOME_PITCH;
  let zoom = 1.0, targetZoom = 1.0;
  const camTarget = HOME_TARGET.clone();
  const goalTarget = HOME_TARGET.clone();
  let beforeFocus: { target: THREE.Vector3; yaw: number; pitch: number; zoom: number } | null = null;
  let pointer: { x: number; y: number } | null = null;
  let drag: { id: number; x: number; y: number; yaw: number; pitch: number; moved: boolean; held?: Furniture; origin?: THREE.Vector3 } | null = null;
  const contacts = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; zoom: number } | null = null;
  let raf = 0;
  let disposed = false;

  const structureKeyOf = (list: Furniture[]) =>
    list.map(f => `${f.id}:${f.kind}:${f.finish}:${f.drawers.length}:${f.drawers.map(d => d.boxes?.length ?? 0).join(',')}`).join('|');

  function schedule() {
    if (!disposed && !raf) raf = requestAnimationFrame(tick);
  }

  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function groundAt(clientX: number, clientY: number) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    raycaster.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), camera);
    return raycaster.ray.intersectPlane(ground, new THREE.Vector3());
  }

  function worldPointFromScreen(x: number, y: number) {
    const p = groundAt(x, y);
    if (!p || !state) return null;
    const held = drag?.held;
    if (held && drag?.origin) {
      p.x += held.x - drag.origin.x;
      p.z += held.z - drag.origin.z;
    } else if (p.x < 0 || p.z < 0 || p.x > STUDIO_W || p.z > STUDIO_D) return null;
    const item = held ?? (!state.placingKind && state.furniture.find(f => f.id === state!.selectedId));
    const placement = {
      id: item ? item.id : '', kind: item ? item.kind : state.placingKind ?? 'sideboard',
      turn: item ? item.turn : 0, x: Math.round(p.x * 20) / 20, z: Math.round(p.z * 20) / 20,
    };
    return { ...placement, ...constrain(placement) };
  }

  function pickFurniture(clientX: number, clientY: number): { id: string; layerIndex?: number } | null {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    raycaster.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), camera);
    const hits = raycaster.intersectObjects(furnitureLayer.children.filter(piece => piece.visible), true);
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
    // Cut away whichever wall faces the camera, including the window and attached pegboards.
    leftWall.visible = winGroup.visible = Math.sin(yaw) >= -.001;
    backWall.visible = Math.cos(yaw) >= -.001;
    pitch = stepScalar(pitch, targetPitch);
    zoom = stepScalar(zoom, targetZoom);
    if (camTarget.distanceTo(goalTarget) > 0.004) {
      camTarget.lerp(goalTarget, k);
      moving = true;
    } else {
      camTarget.copy(goalTarget);
    }

    let litDrawer = false;
    for (const f of state.furniture) {
      const p = pieces.get(f.id);
      if (!p) continue;
      p.group.position.x = stepScalar(p.group.position.x, f.x);
      p.group.position.z = stepScalar(p.group.position.z, f.z);
      const rotation = -f.turn * (Math.PI / 2);
      const delta = Math.atan2(Math.sin(rotation - p.group.rotation.y), Math.cos(rotation - p.group.rotation.y));
      p.group.rotation.y = stepScalar(p.group.rotation.y, p.group.rotation.y + delta);

      const isSelected = state.selectedId === f.id;
      if (f.kind === 'pegboard') p.group.visible = isSelected || (f.turn === 3 ? leftWall.visible : backWall.visible);
      p.drawers.forEach((entry, idx) => {
        const open = isSelected && state!.inspecting && idx === state!.activeLayerIndex;
        const targetZ = f.kind === 'sideboard' && open ? 0.42 : 0;
        entry.group.position.z = stepScalar(entry.group.position.z, targetZ);
        if (entry.glow) entry.glow.visible = open;
        if (open && entry.lightPos) {
          const wp = entry.lightPos.clone().applyMatrix4(p.group.matrixWorld);
          drawerLight.position.copy(wp);
          drawerLight.intensity = 1.65;
          litDrawer = true;
        }
      });
      if (p.lid) {
        p.lid.rotation.x = stepScalar(p.lid.rotation.x, isSelected && state.inspecting ? -0.45 : 0);
      }
    }
    if (!litDrawer) drawerLight.intensity = 0;

    const activePiece = state.selectedId ? pieces.get(state.selectedId) : null;
    if (activePiece && (state.inspecting || state.arranging)) {
      haloRing.visible = true;
      haloRing.position.x = activePiece.group.position.x;
      haloRing.position.z = activePiece.group.position.z;
    } else {
      haloRing.visible = false;
    }

    if (state.arranging && pointer && (state.placingKind || (drag?.held && drag.moved) || (!drag && state.selectedId))) {
      const pt = worldPointFromScreen(pointer.x, pointer.y);
      if (pt) {
        const refKind = pt.kind;
        const tint = collision(pt, state.furniture) ? '#b04225' : '#186257';
        ghostMat.color.set(tint); ghostEdgeMat.color.set(tint);
        ghostMesh.rotation.y = -pt.turn * Math.PI / 2;
        const [gw, gh, gd] = furnitureFootprint(refKind);
        ghostMesh.scale.set(gw, gh, gd);
        ghostMesh.position.set(pt.x, refKind === 'pegboard' ? 2.28 : gh * 0.5, pt.z);
        ghostMesh.visible = true;
      } else {
        ghostMesh.visible = false;
      }
    } else {
      ghostMesh.visible = false;
    }

    const aspect = w / h;
    const baseHalf = Math.max(5.68, 6.35 / aspect);
    const half = baseHalf / zoom;
    // Shift the optical centre into the space left by the right inspector or mobile sheet.
    const mobile = w <= 820 && h > 420;
    const offsetX = state.inspecting && !mobile ? Math.min(396, w * .41) / w : 0;
    const offsetY = state.inspecting && mobile ? -.47 : state.arranging ? -.11 : 0;
    camera.left = (-1 + offsetX) * half * aspect;
    camera.right = (1 + offsetX) * half * aspect;
    camera.top = (1 + offsetY) * half;
    camera.bottom = (-1 + offsetY) * half;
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

    const anchors: AnchorProjection[] = [];
    for (const f of state.furniture) {
      const p = pieces.get(f.id);
      if (!p) continue;
      const v = new THREE.Vector3(p.group.position.x, p.topY + 0.14, p.group.position.z).project(camera);
      anchors.push({
        id: f.id,
        x: (v.x * 0.5 + 0.5) * w,
        y: (0.5 - v.y * 0.5) * h,
        visible: p.group.visible && v.z < 1 && Math.abs(v.x) < 0.94 && Math.abs(v.y) < 0.92,
      });
    }
    handlers.onProject(anchors);

    if (moving) schedule();
  }

  canvas.oncontextmenu = e => e.preventDefault();
  function pointerDown(e: PointerEvent, pin?: string) {
    if (e.button !== 0) return;
    contacts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events may skip capture */ }
    if (contacts.size === 2) {
      const [a, b] = [...contacts.values()];
      pinch = { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), zoom: targetZoom };
      drag = null;
      return;
    }
    if (contacts.size > 2 || pinch) return;
    const id = state?.arranging && !state.placingKind ? pin ?? pickFurniture(e.clientX, e.clientY)?.id : undefined;
    const held = id ? state?.furniture.find(f => f.id === id) : undefined;
    const origin = held ? groundAt(e.clientX, e.clientY) ?? undefined : undefined;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: targetYaw, pitch: targetPitch, moved: false, held, origin };
    if (held) { handlers.onSelectFurniture(held.id); canvas.style.cursor = 'grabbing'; }
  }
  canvas.onpointerdown = e => pointerDown(e);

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
        if (drag.held) { schedule(); return; }
        const orbit = drag.yaw - dx * 0.008;
        targetYaw = beforeFocus ? Math.max(focusYaw - .92, Math.min(focusYaw + .92, orbit)) :
          Math.max(.02, Math.min(Math.PI / 2 - .02, orbit));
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
    if (drag.held && state?.arranging) {
      const point = worldPointFromScreen(e.clientX, e.clientY);
      if (drag.moved && point) handlers.onFloorClick(point.x, point.z, drag.held.id);
      drag = null; pointer = null; canvas.style.cursor = 'grab'; schedule(); return;
    }
    drag = null;
    if (e.pointerType !== 'mouse') { pointer = null; schedule(); }
    if (!isClick || !state) return;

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
    grab(id, event) { pointerDown(event, id); },
    sync(next) {
      state = next;
      const key = structureKeyOf(next.furniture);
      if (key !== lastStructureKey) {
        clearPieces();
        for (const f of next.furniture) pieces.set(f.id, buildFurniturePiece(f));
        lastStructureKey = key;
      }
      if (!next.arranging) { pointer = null; if (drag?.held) drag = null; }
      gridGroup.visible = next.arranging;
      schedule();
    },
    focusFurniture(id) {
      const f = state?.furniture.find(item => item.id === id);
      if (!f) return;
      if (!beforeFocus) beforeFocus = { target: goalTarget.clone(), yaw: targetYaw, pitch: targetPitch, zoom: targetZoom };
      const [, h] = furnitureFootprint(f.kind);
      goalTarget.set(f.x, f.kind === 'pegboard' ? 2.1 : Math.min(1.24, h * 0.52), f.z);
      // The local front is +Z. Keep the drawer visible after any quarter-turn.
      focusYaw = nearAngle([.46, .46 - Math.PI / 2, Math.PI - .46, Math.PI / 2 - .46][f.turn], yaw);
      targetYaw = focusYaw;
      targetPitch = 0.44;
      targetZoom = canvas.clientWidth < 600 ? 2.15 : 1.62;
      schedule();
    },
    unfocus() {
      if (beforeFocus) {
        goalTarget.copy(beforeFocus.target);
        yaw = nearAngle(yaw, beforeFocus.yaw);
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
      yaw = nearAngle(yaw, HOME_YAW);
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
      reflection.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      queueMicrotask(() => { if (!canvas.isConnected) renderer.forceContextLoss(); });
    },
  };
}
