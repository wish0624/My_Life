import * as T from 'three';
import { assemble } from './building';
import { cabinets, centres, findWalk, focusedShot, passable, roomAt, visits } from './plan';
import type { Home } from '../storage/inventory';
import type { LocationXZ, Point, Shot, View } from './plan';

type Hooks = {
  enter(view: View): void;
  select(key: string, layer: number, itemId?: string, boxId?: string): void;
  project(key: string, x: number, y: number, visible: boolean): void;
  ready(): void;
  failed(): void;
};
type TourState = {
  view: View;
  selected: string;
  layer: number;
  night: boolean;
  reduced: boolean;
  panel: boolean;
  home: Home;
  box: string;
  hit: string;
};
const clamp = T.MathUtils.clamp;
const v3 = (p: Point) => new T.Vector3(...p);
function cameraShot(shot: Shot) {
  const eye = v3(shot.from),
    d = v3(shot.to).sub(eye);
  return { eye, yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(-d.y, Math.hypot(d.x, d.z)), fov: shot.fov ?? 67 };
}
const defaultOrbit = () => ({ yaw: -0.512, pitch: 0.88, zoom: 1 });
const keys = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];

export function createTour(canvas: HTMLCanvasElement, hooks: Hooks, home: Home) {
  const abort = new AbortController();
  const signal = abort.signal;
  // Single-sample drawing during interaction. Supersample the still frame.
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const software = !!info && /swiftshader|llvmpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  let quality = software ? 0 : 2,
    slowFrames = 0,
    priorMotion = false,
    refine = 0,
    lastInput = 0;
  const touch = () => {
    lastInput = performance.now();
  };
  renderer.setClearColor(0x000000, 0);
  const camera = new T.PerspectiveCamera(25, 1, 0.036, 140);
  let model: Awaited<ReturnType<typeof assemble>> | undefined;
  let state: TourState = {
    view: 'plan',
    selected: '',
    layer: 0,
    night: false,
    reduced: false,
    panel: false,
    home,
    box: '',
    hit: '',
  };
  let orbit = defaultOrbit();
  let walk = cameraShot(visits.living);
  let detail = cameraShot(visits.study);
  let heading = 0,
    tilt = 0;
  let evening = 0,
    raf = 0,
    last = 0;
  const pressed = new Set<string>();
  let stickX = 0,
    stickY = 0;
  const raycast = new T.Raycaster();
  let pointer: { id: number; x: number; y: number; startX: number; startY: number; dragged: boolean } | undefined;
  const touches = new Map<number, T.Vector2>();
  let span = 0;
  let path: LocationXZ[] = [];
  const goal = new T.Mesh(
    new T.RingGeometry(0.088, 0.106, 40),
    new T.MeshBasicMaterial({ color: 0xfff7da, transparent: true, opacity: 0.81, depthWrite: false }),
  );
  goal.rotation.x = -Math.PI * 0.5;
  goal.visible = false;
  let previousSize = '';
  let hasFrame = false;
  let failed = false;

  function fail() {
    if (signal.aborted || failed) return;
    failed = true;
    cancelAnimationFrame(raf);
    hooks.failed();
  }
  renderer.debug.onShaderError = (_gl, _prog, vs, fs) => {
    console.error('Lakehouse shader', _gl.getShaderInfoLog(vs), _gl.getShaderInfoLog(fs));
    fail();
  };
  canvas.addEventListener('webglcontextlost', fail, { signal });
  void assemble(renderer, signal)
    .then((value) => {
      if (signal.aborted) {
        value.dispose();
        return;
      }
      model = value;
      model.scene.add(goal);
      schedule();
    })
    .catch((e) => {
      if (!signal.aborted) {
        console.error(e);
        fail();
      }
    });

  function schedule() {
    if (!raf && !signal.aborted && !failed && !document.hidden && model) raf = requestAnimationFrame(frame);
  }

  // A brief snapshot dissolve avoids flying through a wall on cross-room jumps.
  function bridge() {
    if (!model || !hasFrame || state.reduced || document.hidden) return;
    const cover = canvas.nextElementSibling;
    if (!(cover instanceof HTMLCanvasElement)) return;
    cover.width = canvas.width;
    cover.height = canvas.height;
    cover.getContext('2d')?.drawImage(canvas, 0, 0);
    cover.getAnimations().forEach((a) => a.cancel());
    const transition = cover.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 420,
      easing: 'cubic-bezier(.25,.7,.3,1)',
    });
    transition.onfinish = () => {
      cover.width = cover.height = 1;
    };
  }
  function resetMotion() {
    pressed.clear();
    stickX = stickY = 0;
    path = [];
    pointer = undefined;
    touches.clear();
    span = 0;
  }
  function sync(next: TourState, reset = false) {
    const roomChange = next.view !== state.view;
    const changed =
      state.selected !== next.selected ||
      state.box !== next.box ||
      (['oak-bookcase', 'rolling-cart', 'living-sideboard'].includes(next.selected) &&
        (!!state.hit !== !!next.hit || (next.hit !== '' && state.layer !== next.layer)));
    const panelChanged = state.panel !== next.panel;
    if (
      !reset &&
      !roomChange &&
      !changed &&
      !panelChanged &&
      state.home === next.home &&
      state.hit === next.hit &&
      state.layer === next.layer &&
      state.night === next.night &&
      state.reduced === next.reduced
    )
      return;
    if (panelChanged) resetMotion();
    if (roomChange || changed || reset) {
      touch();
      if (!next.reduced) bridge();
      resetMotion();
      heading = tilt = 0;
      if ((roomChange || reset) && next.view !== 'plan') walk = cameraShot(visits[next.view]);
      if (reset && next.view === 'plan') orbit = defaultOrbit();
      if (next.selected && Object.hasOwn(cabinets, next.selected)) {
        detail = cameraShot(focusedShot(next.selected, next.layer, next.box, next.hit));
      }
    }
    if (state.night !== next.night || state.layer !== next.layer) touch();
    state = next;
    schedule();
  }

  function step(dx: number, dz: number) {
    const p = walk.eye;
    const count = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.055));
    const oldX = p.x,
      oldZ = p.z;
    for (let i = 0; i < count; i++) {
      if (passable(p.x + dx / count, p.z)) p.x += dx / count;
      if (passable(p.x, p.z + dz / count)) p.z += dz / count;
    }
    const r = roomAt(p.x, p.z);
    if (r !== state.view) {
      state = { ...state, view: r };
      hooks.enter(r);
    }
    return Math.abs(p.x - oldX) + Math.abs(p.z - oldZ) > 0.0001;
  }

  function motion(dt: number) {
    if (state.view === 'plan' || state.selected || state.panel) return false;
    if (
      (pressed.size || stickX || stickY || path.length) &&
      document.querySelector('dialog[open], .lh-search.is-open, .lh-locations')
    ) {
      resetMotion();
      return false;
    }
    const down = (k: string) => Number(pressed.has(k));
    const x = stickX + down('d') - down('a');
    const forward = stickY + Math.max(down('w'), down('arrowup')) - Math.max(down('s'), down('arrowdown'));
    const turn = down('arrowleft') - down('arrowright');
    if (forward || x || turn) {
      path = [];
      walk.yaw += turn * dt * 1.62;
      const gain = (1.61 * dt) / Math.max(1, Math.hypot(x, forward));
      step(
        (x * Math.cos(walk.yaw) - forward * Math.sin(walk.yaw)) * gain,
        (-forward * Math.cos(walk.yaw) - x * Math.sin(walk.yaw)) * gain,
      );
      return true;
    }
    while (path.length) {
      const dx = path[0].x - walk.eye.x,
        dz = path[0].z - walk.eye.z;
      const distance = Math.hypot(dx, dz);
      if (distance < 0.009) {
        path.shift();
        continue;
      }
      const k = state.reduced ? 1 : Math.min(1, (1.95 * dt) / distance);
      if (!step(dx * k, dz * k)) {
        path = [];
        break;
      }
      if (k === 1) path.shift();
      if (!state.reduced) return path.length > 0;
    }
    return false;
  }
  function position(w: number, h: number, outside: boolean) {
    camera.clearViewOffset();
    camera.aspect = w / h;
    if (outside) {
      const portrait = camera.aspect < 0.78;
      const pitch = Math.min(1.56, orbit.pitch + (portrait ? 0.169 : 0)),
        yaw = orbit.yaw - (portrait ? 0.874 : 0);
      const along = 8.99 * Math.abs(Math.cos(yaw)) + 7.02 * Math.abs(Math.sin(yaw));
      const across = 8.99 * Math.abs(Math.sin(yaw)) + 7.02 * Math.abs(Math.cos(yaw));
      const scale = Math.max(
        (across * Math.sin(pitch) + 3.1 * Math.cos(pitch)) / 0.814,
        along / camera.aspect / 0.93,
      );
      const dist = 29;
      camera.fov = T.MathUtils.radToDeg(2 * Math.atan((scale * 0.5) / dist / orbit.zoom));
      const focus = new T.Vector3(4.3, 0.909, 3.3);
      camera.position.setFromSphericalCoords(dist, Math.PI / 2 - pitch, yaw).add(focus);
      camera.lookAt(focus);
    } else {
      const inspecting = !!state.selected;
      const pose = inspecting ? detail : walk;
      camera.position.copy(pose.eye);
      if (state.selected === 'window-cabinet') camera.position.y -= Math.min(state.layer, 2) * 0.195;
      camera.rotation.set(-(pose.pitch + tilt), pose.yaw + heading, 0, 'YXZ');
      camera.fov = clamp(pose.fov + (camera.aspect < 0.9 ? 12 : 0), 36, 98);
      if (inspecting) {
        // Compose for the actual drawer bounds; offset only the optical centre.
        const panel = canvas.closest('.home-storage')?.querySelector<HTMLElement>('.storage-inspector');
        if (panel) {
          const bottom = panel.offsetWidth > w * 0.75;
          const aw = bottom ? w : Math.max(1, panel.offsetLeft);
          const ah = bottom ? Math.max(1, panel.offsetTop) : h;
          const top = bottom ? 64 : 0;
          const a = aw / (ah - top);
          const vfov = Math.max(
            pose.fov,
            (2 * Math.atan((Math.tan((pose.fov * Math.PI) / 360) * 1.32) / a) * 180) / Math.PI,
          );
          const f = (Math.min(99, vfov) * Math.PI) / 360;
          camera.fov = (Math.atan((Math.tan(f) * h) / Math.max(ah - top, 1)) * 360) / Math.PI;
          camera.setViewOffset(w, h, (w - aw) * 0.5, (h - ah - top) * 0.5, w, h);
        }
      }
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  function project(w: number, h: number, outside: boolean) {
    if (!model) return;
    const v = new T.Vector3();
    const marker = (key: string, point: Point, visible: boolean) => {
      v.set(...point).project(camera);
      const x = (v.x + 1) * w * 0.5,
        y = (1 - v.y) * h * 0.5;
      hooks.project(key, x, y, visible && v.z >= -1 && v.z <= 1 && x > 19 && x < w - 19 && y > 68 && y < h - 80);
    };
    for (const [k, p] of Object.entries(centres)) marker(k, p, outside);
    for (const [k, c] of Object.entries(cabinets))
      marker(k, c.dot, !outside && !state.selected && c.room === state.view);
  }
  function frame(time: number) {
    raf = 0;
    if (!model || signal.aborted || failed || document.hidden) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const gap = time - last;
    const dt = last && priorMotion ? clamp(gap / 1000, 0.001, 0.14) : 1 / 60;
    last = time;
    if ((priorMotion || performance.now() - lastInput < 165) && gap < 330 && quality > 0) {
      slowFrames = gap > 46 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
      if (slowFrames >= 4) {
        quality--;
        slowFrames = 0;
      }
    }
    const active = motion(dt);
    const unsettled = active || performance.now() - lastInput < 165 || priorMotion;
    const fast = unsettled && quality < 2;
    const budget = fast ? (quality === 0 ? 150000 : 720000) : software ? 1520000 : 3000000;
    const dpr = Math.min(Math.max(fast ? 1 : 1.36, devicePixelRatio || 1), 2, Math.sqrt(budget / (w * h)));
    const size = w + 'x' + h + '@' + dpr;
    if (size !== previousSize) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      previousSize = size;
    }
    const outside = state.view === 'plan' && !state.selected;
    position(w, h, outside);
    const target = Number(state.night);
    const rate = state.reduced ? 1 : 1 - Math.exp(-dt * 10);
    evening = Math.abs(target - evening) < 0.002 ? target : evening + (target - evening) * rate;
    const moving = model.renderState(
      fast,
      outside,
      orbit.yaw - (w / h < 0.78 ? 0.874 : 0),
      evening,
      state.selected,
      state.layer,
      state.box,
      rate,
    );
    model.belongings.update(state.home);
    const mark = model.belongings.follow(state.selected, state.layer, state.hit);
    goal.visible = path.length > 0;
    renderer.render(model.scene, camera);
    if (mark) {
      mark.project(camera);
      const x = (mark.x + 1) * w * 0.5,
        y = (1 - mark.y) * h * 0.5;
      hooks.project('found', x, y, mark.z >= -1 && mark.z <= 1 && x > 15 && x < w - 15 && y > 65 && y < h - 15);
    } else hooks.project('found', 0, 0, false);
    project(w, h, outside);
    if (!hasFrame && !failed) {
      hasFrame = true;
      hooks.ready();
    }
    canvas.dataset.view = outside ? 'plan' : state.selected || state.view;
    priorMotion = active || moving || evening !== target;
    canvas.dataset.quality = fast ? 'motion' : 'full';
    canvas.dataset.settled = String(!fast && !priorMotion);
    canvas.dataset.slot = state.box || String(state.layer);
    if (!outside && !state.selected)
      canvas.dataset.position = [walk.eye.x, walk.eye.z].map((v) => v.toFixed(3)).join(',');
    else delete canvas.dataset.position;
    clearTimeout(refine);
    if (priorMotion) schedule();
    else if (fast) refine = window.setTimeout(schedule, 180);
  }

  function hit(x: number, y: number) {
    if (!model) return;
    const r = canvas.getBoundingClientRect();
    raycast.setFromCamera(
      new T.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2),
      camera,
    );
    const [h] = raycast.intersectObjects(
      model.house.children.filter((c) => c.visible),
      false,
    );
    if (!h) return;
    // Small and hollow objects such as a loop of cable also accept a tap
    // inside their screen-space centre, within the currently inspected layer.
    const { point } = h;
    const nearby =
      state.selected && !h.object.userData.itemId
        ? model.belongings.pick(camera, x - r.left, y - r.top, r.width, r.height, state.selected, state.layer)
        : undefined;
    const object = nearby ?? h.object;
    if (object.userData.key) {
      const key = object.userData.key;
      hooks.select(
        key,
        object.userData.layer ??
          (key === 'oak-bookcase'
            ? point.y > 1.65
              ? 0
              : point.y < 1
                ? 2
                : 1
            : key === 'rolling-cart'
              ? point.y > 0.52
                ? 0
                : 1
              : 0),
        object.userData.itemId,
        object.userData.boxId,
      );
    } else if (state.view === 'plan' && !state.selected) hooks.enter(roomAt(point.x, point.z));
    else if ((object.name === 'Floor' || point.y < 0.04) && !state.selected && !state.panel) {
      path = findWalk(walk.eye, { x: point.x, z: point.z });
      goal.position.set(point.x, 0.036, point.z);
      schedule();
    }
  }
  const zoom = (ratio: number) => {
    touch();
    if (state.view === 'plan' && !state.selected) orbit.zoom = clamp(orbit.zoom * ratio, 0.65, 2.62);
    else {
      const p = state.selected ? detail : walk;
      p.fov = clamp(p.fov / ratio, 35, 93);
    }
    schedule();
  };
  const distance = () => {
    const p = [...touches.values()];
    return p[0].distanceTo(p[1]);
  };
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0 || failed) return;
      canvas.focus({ preventScroll: true });
      path = [];
      canvas.setPointerCapture(e.pointerId);
      touches.set(e.pointerId, new T.Vector2(e.clientX, e.clientY));
      if (touches.size > 1) {
        span = distance();
        pointer = undefined;
        return;
      }
      pointer = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        dragged: false,
      };
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (!touches.has(e.pointerId)) return;
      touches.get(e.pointerId)!.set(e.clientX, e.clientY);
      if (touches.size >= 2) {
        const next = distance();
        if (span > 12 && next > 12) zoom(next / span);
        span = next;
        return;
      }
      if (pointer?.id !== e.pointerId) return;
      if (!pointer.dragged && Math.hypot(e.clientX - pointer.startX, e.clientY - pointer.startY) < 4) return;
      pointer.dragged = true;
      touch();
      const dx = e.clientX - pointer.x,
        dy = e.clientY - pointer.y;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      if (state.selected) {
        heading = clamp(heading + dx * 0.003, -0.64, 0.64);
        tilt = clamp(tilt + dy * 0.003, -0.47, 0.45);
      } else if (state.view === 'plan') {
        orbit.yaw -= dx * 0.006;
        orbit.pitch = clamp(orbit.pitch + dy * 0.005, 0.377, 1.556);
      } else {
        walk.yaw += dx * 0.0046;
        walk.pitch = clamp(walk.pitch + dy * 0.0041, -1.22, 1.25);
      }
      schedule();
    },
    { signal },
  );
  function release(e: PointerEvent) {
    touches.delete(e.pointerId);
    if (pointer?.id === e.pointerId && e.type === 'pointerup' && !pointer.dragged) hit(e.clientX, e.clientY);
    pointer = undefined;
  }
  canvas.addEventListener('pointerup', release, { signal });
  canvas.addEventListener('pointercancel', release, { signal });
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      zoom(Math.exp(-Math.sign(e.deltaY) * 0.093));
    },
    { passive: false, signal },
  );
  const isTyping = (e: KeyboardEvent) =>
    e.target instanceof Element && e.target.closest('input,textarea,select,dialog,[contenteditable]');
  window.addEventListener(
    'keydown',
    (e) => {
      const k = e.key.toLowerCase();
      if (
        state.panel ||
        e.defaultPrevented ||
        isTyping(e) ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        document.querySelector('dialog[open]')
      )
        return;
      if (state.view === 'plan' && !state.selected) {
        if (k === '+' || k === '=') zoom(1.17);
        else if (k === '-') zoom(1 / 1.17);
        else if (k === 'arrowleft' || k === 'arrowright') orbit.yaw += k === 'arrowleft' ? -0.12 : 0.12;
        else if (k === 'arrowup' || k === 'arrowdown')
          orbit.pitch = clamp(orbit.pitch + (k === 'arrowup' ? 0.09 : -0.09), 0.377, 1.556);
        else return;
        e.preventDefault();
        touch();
        schedule();
      } else if (!state.selected && keys.includes(k)) {
        pressed.add(k);
        e.preventDefault();
        schedule();
      }
    },
    { signal },
  );
  window.addEventListener('keyup', (e) => pressed.delete(e.key.toLowerCase()), { signal });
  window.addEventListener('blur', resetMotion, { signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      resetMotion();
      last = 0;
      schedule();
    },
    { signal },
  );
  const observer = new ResizeObserver(schedule);
  observer.observe(canvas);
  return {
    sync,
    zoom,
    reset: () => sync(state, true),
    steer(x: number, y: number) {
      stickX = x;
      stickY = y;
      path = [];
      schedule();
    },
    dispose() {
      clearTimeout(refine);
      abort.abort();
      observer.disconnect();
      cancelAnimationFrame(raf);
      goal.geometry.dispose();
      goal.material.dispose();
      model?.dispose();
      renderer.dispose();
      if (!canvas.isConnected) renderer.forceContextLoss();
    },
  };
}
export type Tour = ReturnType<typeof createTour>;
