import { useEffect, useRef } from 'react';

export type World = 'deep-space' | 'cozy';
/** live：全帧率（入口）；calm：约 20fps 的缓慢漂移（总览）；still：只画一帧（模块工作区，省电且不打扰）。 */
export type Activity = 'live' | 'calm' | 'still';
type Particle = { x: number; y: number; z: number; s: number; t: number };

/** 预渲染一个柔光圆点，绘制时只做 drawImage，避免每帧创建渐变。 */
function sprite(inner: string, outer: string, size = 32) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, inner); grad.addColorStop(.35, inner.replace(/[\d.]+\)$/, '.55)')); grad.addColorStop(1, outer);
  g.fillStyle = grad; g.fillRect(0, 0, size, size);
  return c;
}

/**
 * 模块世界的动态背景（单个 canvas，不阻塞交互）。
 * deep-space：带景深的星空缓慢前移，warp 时拉成光速线条；cozy：暖色光尘缓缓上浮。
 * reduced 或 still 时只绘制一帧静态画面；页面隐藏时暂停。
 */
export function WorldBackdrop({ world, warp = false, reduced = false, density = 1, activity = 'live' }:
  { world: World; warp?: boolean; reduced?: boolean; density?: number; activity?: Activity }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const warpRef = useRef(warp);
  const wake = useRef<() => void>(() => undefined);
  warpRef.current = warp;
  useEffect(() => { if (warp) wake.current(); }, [warp]);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    let w = 0, h = 0, raf = 0, speed = 0, last = 0, acc = 0;
    // 背景是柔光点，1 倍像素足够清晰，且显著减少高分屏上的填充与合成开销。
    const dpr = 1;
    const star = sprite('rgba(232,248,255,1)', 'rgba(232,248,255,0)');
    const mote = sprite('rgba(255,226,160,1)', 'rgba(255,190,110,0)');
    let parts: Particle[] = [];
    const still = reduced || activity === 'still';
    const step = activity === 'calm' ? 1 / 20 : 0;
    const rand = (a: number, b: number) => a + Math.random() * (b - a);
    function spawn(p?: Particle): Particle {
      const q = p ?? { x: 0, y: 0, z: 0, s: 0, t: 0 };
      if (world === 'deep-space') { q.x = rand(-1, 1); q.y = rand(-1, 1); q.z = p ? 1 : rand(.05, 1); q.s = rand(.4, 1.3); q.t = rand(0, Math.PI * 2); }
      else { q.x = rand(0, 1); q.y = p ? 1.05 : rand(0, 1); q.z = rand(.3, 1); q.s = rand(.6, 2.2); q.t = rand(0, Math.PI * 2); }
      return q;
    }
    function resize() {
      w = el.clientWidth; h = el.clientHeight;
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = Math.round((world === 'deep-space' ? Math.min(520, w * h / 2600) : Math.min(60, w * h / 22000)) * density);
      parts = Array.from({ length: target }, () => spawn());
    }
    function frame(dt: number) {
      ctx!.clearRect(0, 0, w, h);
      if (world === 'deep-space') {
        speed += ((warpRef.current ? 2.4 : .018) - speed) * Math.min(1, dt * (warpRef.current ? 2.2 : 3));
        const cx = w / 2, cy = h / 2, f = Math.max(w, h) * .5;
        if (speed > .2) { ctx!.lineCap = 'round'; ctx!.strokeStyle = 'rgb(214,246,255)'; }
        for (const p of parts) {
          p.z -= speed * dt * .18;
          p.t += dt * 1.6;
          if (p.z <= .02) { spawn(p); continue; }
          const sx = cx + p.x / p.z * f, sy = cy + p.y / p.z * f;
          if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) { spawn(p); continue; }
          const near = 1 - p.z;
          ctx!.globalAlpha = Math.min(1, .15 + near * .95) * (.75 + .25 * Math.sin(p.t));
          const r = p.s * (.35 + near * 1.5);
          if (speed > .2) {
            const tz = Math.min(1.2, p.z + speed * .05);
            ctx!.lineWidth = r;
            ctx!.beginPath(); ctx!.moveTo(cx + p.x / tz * f, cy + p.y / tz * f); ctx!.lineTo(sx, sy); ctx!.stroke();
          } else if (r < .9) {
            ctx!.fillStyle = '#e6f6ff'; ctx!.fillRect(sx - r, sy - r, r * 2, r * 2);
          } else {
            const d = r * 4; ctx!.drawImage(star, sx - d / 2, sy - d / 2, d, d);
          }
        }
      } else {
        for (const p of parts) {
          p.y -= dt * .012 * p.z; p.t += dt * .8;
          if (p.y < -.05) spawn(p);
          const x = (p.x + Math.sin(p.t) * .012) * w, y = p.y * h, d = p.s * 10;
          ctx!.globalAlpha = .35 + .35 * Math.sin(p.t * 1.7);
          ctx!.drawImage(mote, x - d / 2, y - d / 2, d, d);
        }
      }
      ctx!.globalAlpha = 1;
    }
    // 静止模式下也允许 warp 临时唤醒动画。
    const loop = (now: number) => {
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      acc += dt;
      if (!step || warpRef.current || acc >= step) { frame(step && !warpRef.current ? acc : dt); acc = 0; }
      if (!still || warpRef.current || speed > .03) raf = requestAnimationFrame(loop);
      else raf = 0;
    };
    const start = () => { if (raf || document.hidden) return; last = performance.now(); raf = requestAnimationFrame(loop); };
    wake.current = start;
    resize();
    if (still) frame(0); else start();
    const onResize = () => { resize(); frame(0); };
    const onVisible = () => { cancelAnimationFrame(raf); raf = 0; if (!document.hidden && !still) start(); };
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisible);
    return () => { cancelAnimationFrame(raf); wake.current = () => undefined; window.removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', onVisible); };
  }, [world, reduced, density, activity]);

  return <div className="world-backdrop" data-world={world} aria-hidden="true"><i className="world-nebula" /><canvas ref={canvas} /></div>;
}
