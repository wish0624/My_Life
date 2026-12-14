import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mediaUrl } from '../runtime';
import { bindBelongings } from './belongings';
import { finishes } from './finishes';

type Surface = T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
const asset = (name: string) => mediaUrl('/assets/house/' + name);
async function loadGeometry(signal: AbortSignal) {
  const response = await fetch(asset('home.glb.gz'), { signal });
  if (!response.ok) throw new Error('无法读取住宅模型');
  // Hosts may serve .gz with or without Content-Encoding.
  let bytes = await response.arrayBuffer();
  if (new Uint8Array(bytes)[0] === 0x1f) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = await new Response(stream).arrayBuffer();
  }
  return (await new GLTFLoader().parseAsync(bytes, '')).scene;
}

function studioShadow() {
  const shadow = new T.Mesh(
    new T.PlaneGeometry(15, 13),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
      varying vec2 vPt;
      void main(){
        vPt=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
      fragmentShader: `
      varying vec2 vPt;
      void main() {
        float d=length(max(abs(vPt)-vec2(4.35,3.35),.0));
        float e=length(max(abs(vPt-vec2(.32,-.32))-vec2(4.15,3.15),.0));
        float alpha=.31*exp(-d*5.3)+.18*exp(-e*1.66);
        gl_FragColor=vec4(.22,.14,.081,alpha);
      }`,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(4.3, -0.289, 3.3);
  shadow.raycast = () => {};
  return shadow;
}

export async function assemble(renderer: T.WebGLRenderer, signal: AbortSignal) {
  const loader = new T.TextureLoader();
  const [house, field, grain, view] = await Promise.all([
    loadGeometry(signal),
    ...(['light.webp', 'detail.webp', 'view.webp'] as const).map((file) => loader.loadAsync(asset(file))),
  ] as const);
  field.flipY = view.flipY = false;
  grain.wrapS = grain.wrapT = T.RepeatWrapping;
  grain.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  // No mip bleeding between adjacent light charts.
  field.generateMipmaps = false;
  field.minFilter = T.LinearFilter;
  const lighting = finishes(field, grain, view);
  const scene = new T.Scene();
  const shadow = studioShadow();
  scene.add(house, shadow);
  const parts: Record<string, Surface> = {};
  const base = lighting.make(),
    glass = lighting.make(true);
  const controllers: Array<{
    part: Surface;
    key: string;
    index: number;
    angle?: number;
    slide?: T.Vector3;
    pivot?: T.Vector3;
    axis?: 'x' | 'y';
  }> = [];
  house.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    node.material.dispose();
    const name = node.name;
    node.material = name.startsWith('Glass') ? glass : node.userData.prop ? lighting.make() : base;
    parts[name] = node as Surface;
  });
  function joint(
    name: string,
    key: string,
    index: number,
    slide?: T.Vector3,
    pivot?: T.Vector3,
    angle?: number,
    axis?: 'x' | 'y',
  ) {
    const part = parts[name];
    part.material = lighting.make();
    if (pivot) {
      part.geometry.translate(-pivot.x, -pivot.y, -pivot.z);
      part.position.copy(pivot);
    }
    controllers.push({ part, key, index, slide, pivot, angle, axis });
  }
  for (let i = 0; i < 3; i++) joint('Drawer' + i, 'window-cabinet', i, new T.Vector3(0, 0, -0.361));
  for (let i = 0; i < 2; i++) joint('Media' + i, 'living-sideboard', i, new T.Vector3(-0.318, 0, 0));
  joint('TechBox', 'oak-bookcase', 1, new T.Vector3(-0.254, 0, 0));
  parts.TechBox.userData.boxId = 'box-tech';
  joint('Lid', 'living-trunk', -1, undefined, new T.Vector3(2.66, 0.44, 6.35), 1.12, 'x');
  for (let i = 0; i < 4; i++) {
    const edge = i % 2 ? -1 : 1;
    const hinge = 5.49 - ((i - 1.5) * 0.48 - edge * 0.235);
    joint('Wardrobe' + i, 'closet', -1, undefined, new T.Vector3(5.554, 0, hinge), -edge * 1.29, 'y');
  }
  for (const name of ['Chest', 'Closet', 'Console', 'Shelves', 'Trunk', 'Cart', 'Board'])
    parts[name].material = lighting.make();
  const access: Record<string, string> = {
    Chest: 'window-cabinet',
    Console: 'living-sideboard',
    Closet: 'closet',
    Shelves: 'oak-bookcase',
    Trunk: 'living-trunk',
    Board: 'wall-pegboard',
    Cart: 'rolling-cart',
  };
  for (const { part, key, index } of controllers) {
    part.userData.key = key;
    part.userData.layer = Math.max(0, index);
  }
  for (const [name, key] of Object.entries(access)) parts[name].userData.key = key;

  const belongings = bindBelongings(Object.values(parts));
  const fastLayer = lighting.make(false, true),
    fastPane = lighting.make(true, true);
  const originals = Object.values(parts).map((part) => {
    const source = part.material;
    const motion = source === glass ? fastPane : source === base ? fastLayer : lighting.make(false, true);
    motion.uniforms = source.uniforms;
    return { part, source, motion };
  });
  function renderState(
    fast: boolean,
    outside: boolean,
    azimuth: number,
    evening: number,
    active: string,
    layer: number,
    box: string,
    rate: number,
  ) {
    for (const { part, source, motion } of originals) part.material = fast ? motion : source;
    lighting.dusk.value = evening;
    lighting.overview.value = outside ? 1 : 0;
    shadow.visible = outside;
    parts.Ceiling.visible = !outside;
    const x = Math.sin(azimuth),
      z = Math.cos(azimuth);
    parts.North.visible = parts.GlassNorth.visible = !outside || z > -0.04;
    parts.South.visible = parts.GlassSouth.visible = !outside || z < -0.04;
    parts.East.visible = parts.GlassEast.visible = !outside || x < 0.04;
    parts.West.visible = parts.GlassWest.visible = !outside || x > 0.04;
    parts.Partition.visible = !outside;
    parts.Divider.visible = parts.Board.visible = !outside;
    let moving = false;
    for (const { part, key, index, angle, slide, axis } of controllers) {
      const goal =
        key === active &&
        (index === -1 || index === layer) &&
        (!part.userData.boxId || part.userData.boxId === box)
          ? 1
          : 0;
      const opened = part.material.uniforms.opened;
      const delta = goal - opened.value;
      if (Math.abs(delta) < 0.002 || rate === 1) opened.value = goal;
      else {
        opened.value += delta * rate;
        moving = true;
      }
      if (slide) part.position.copy(slide).multiplyScalar(opened.value);
      if (axis && angle) part.rotation[axis] = angle * opened.value;
    }
    for (const [name, key] of Object.entries(access))
      parts[name].material.uniforms.opened.value = active === key ? (name === 'Closet' ? 0.84 : 0.22) : 0;
    return moving;
  }
  function dispose() {
    house.traverse((node) => {
      if (node instanceof T.Mesh) {
        node.geometry.dispose();
        node.material.dispose();
      }
    });
    for (const { source, motion } of originals) {
      source.dispose();
      motion.dispose();
    }
    field.dispose();
    grain.dispose();
    view.dispose();
    shadow.material.dispose();
    shadow.geometry.dispose();
  }
  return { scene, house, belongings, renderState, dispose };
}
