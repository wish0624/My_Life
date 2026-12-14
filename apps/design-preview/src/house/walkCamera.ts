import { PerspectiveCamera, Vector3 } from 'three';
import type { FloorPlan, XY } from './floorPlan';
import type { Wall } from './walls';
import { eyeHeight, walkingArea } from './walkPlan';

export type WalkCamera = NonNullable<ReturnType<typeof startWalk>>;
type WalkOptions = {
  el: HTMLCanvasElement;
  plan: FloorPlan;
  walls: Wall[];
  centre: Vector3;
  room: string;
  draw: () => void;
  choose: (room: string) => void;
  marker: () => SVGGElement | null;
};

export function startWalk({ el, plan, walls, centre, room, draw, choose, marker }: WalkOptions) {
  const navigation = walkingArea(plan, walls);
  const spot = navigation.spawn(room);
  if (!spot) return;
  let { point, yaw, roomId } = spot;
  let pitch = -0.09;
  const camera = new PerspectiveCamera(68, 1, 0.025, 750);
  const pressed = new Set<string>();
  let stick: XY = [0, 0],
    frame = 0,
    last = 0;
  let touch: { id: number; x: number; y: number } | undefined;
  const look = new Vector3();
  function update() {
    const [x, z] = point;
    camera.position.set(x, eyeHeight, z).sub(centre);
    camera.lookAt(look.set(Math.cos(yaw), Math.tan(pitch), Math.sin(yaw)).add(camera.position));
    marker()?.setAttribute('transform', 'translate(' + x + ' ' + z + ') rotate(' + (yaw * 180) / Math.PI + ')');
    const at = navigation.roomAt(point);
    if (at && at !== roomId) {
      roomId = at;
      choose(at);
    }
  }
  function enter(id: string) {
    const next = navigation.spawn(id);
    if (!next) return false;
    point = next.point;
    yaw = next.yaw;
    pitch = -0.09;
    update();
    draw();
    return true;
  }
  function resize(w: number, h: number) {
    camera.aspect = w / h;
    // Preserve a useful horizontal field on phones without stretching the room.
    camera.fov = Math.min(88, Math.max(56, 72 / Math.sqrt(camera.aspect)));
    camera.updateProjectionMatrix();
    update();
  }
  const key = (key: string) => (pressed.has(key) ? 1 : 0);
  const moving = () => !!(pressed.size || stick[0] || stick[1]);
  function tick(now: number) {
    frame = 0;
    const delta = Math.min(0.1, Math.max(0.001, (now - last) * 0.001));
    last = now;
    yaw += (key('arrowright') - key('arrowleft')) * 1.65 * delta;
    const dx = stick[0] + key('d') - key('a');
    const dz = stick[1] + Math.max(key('w'), key('arrowup')) - Math.max(key('s'), key('arrowdown'));
    const step = (delta * 1.55) / Math.max(1, Math.hypot(dx, dz));
    const cos = Math.cos(yaw),
      sin = Math.sin(yaw);
    point = navigation.advance(point, [step * (dz * cos - dx * sin), step * (dz * sin + dx * cos)]);
    update();
    draw();
    if (moving()) frame = requestAnimationFrame(tick);
  }
  const begin = () => {
    if (!frame && moving()) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };
  function stop() {
    pressed.clear();
    stick = [0, 0];
    touch = undefined;
    cancelAnimationFrame(frame);
    frame = 0;
  }
  const down = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (
      e.metaKey ||
      e.altKey ||
      e.ctrlKey ||
      e.target instanceof HTMLSelectElement ||
      !['w', 's', 'a', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)
    )
      return;
    e.preventDefault();
    pressed.add(k);
    begin();
  };
  const up = (e: KeyboardEvent) => {
    pressed.delete(e.key.toLowerCase());
  };
  function start(e: PointerEvent) {
    if (touch || e.button !== 0) return;
    el.focus({ preventScroll: true });
    el.setPointerCapture(e.pointerId);
    touch = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }
  function drag(e: PointerEvent) {
    if (!touch || touch.id !== e.pointerId) return;
    const rate = Math.min(0.008, 3 / Math.max(1, el.clientHeight));
    yaw += (e.clientX - touch.x) * rate;
    pitch = Math.max(-1.26, Math.min(1.26, pitch - (e.clientY - touch.y) * rate));
    touch.x = e.clientX;
    touch.y = e.clientY;
    update();
    draw();
  }
  function end(e: PointerEvent) {
    if (e.pointerId === touch?.id) touch = undefined;
  }
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  window.addEventListener('keydown', down, options);
  window.addEventListener('keyup', up, options);
  window.addEventListener('blur', stop, options);
  document.addEventListener('visibilitychange', stop, options);
  el.addEventListener('pointerdown', start, options);
  el.addEventListener('pointermove', drag, options);
  el.addEventListener('lostpointercapture', end, options);
  el.addEventListener('pointerup', end, options);
  el.addEventListener('pointercancel', end, options);
  update();
  return {
    camera,
    enter,
    resize,
    steer(x: number, y: number) {
      stick = [x, y];
      begin();
    },
    dispose() {
      stop();
      listeners.abort();
    },
  };
}
