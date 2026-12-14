import { useEffect, useRef } from 'react';

type Phase = 'gate' | 'card' | 'warp';
const tau = Math.PI * 2;
const unit = (a: number) => Math.max(0, Math.min(1, a));

// The gate emits the same warm and cold light as the film. Only the first and
// last seconds are interactive. Once the card has settled the canvas goes idle.
export function GateLight({ phase }: { phase: Phase }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const g = el.getContext('2d');
    if (!g) return;
    const exit = phase === 'warp';
    const still = phase === 'gate';
    let w = 0, h = 0, id = 0, last = 0;
    let seconds = 0;
    const duration = exit ? .74 : 1.68;
    function size() {
      w = el.clientWidth; h = el.clientHeight;
      const dpr = Math.min(devicePixelRatio, 1.6, 1920 / Math.max(w, h));
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
      g!.setTransform(dpr, 0, 0, dpr, w * dpr / 2, h * dpr / 2);
      g!.globalCompositeOperation = 'lighter';
    }
    size();
    const sprites = ['126,225,255', '255,196,117', '230,253,255'].map(rgb => {
      const sprite = document.createElement('canvas');
      sprite.width = sprite.height = 48;
      const ctx = sprite.getContext('2d')!;
      const light = ctx.createRadialGradient(24, 24, 0, 24, 24, 24);
      for (const [stop, alpha] of [[0, 1], [.15, .91], [.35, .36], [.64, .065], [1, 0]]) {
        light.addColorStop(stop, 'rgba(' + rgb + ',' + alpha + ')');
      }
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, 48, 48);
      return sprite;
    });
    // Deterministic positions keep quick reopens and React remounts consistent.
    let seed = 71;
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const grains = Array.from({ length: still ? 350 : w < 600 ? 1450 : 3100 }, () => ({
      angle: rand() * tau, band: rand() - .5, z: rand(), delay: rand(), energy: rand() ** 3, color: rand(),
    }));
    function frame(now: number) {
      if (still && last && now - last < 40) {
        id = requestAnimationFrame(frame);
        return;
      }
      if (last) seconds += Math.min(.1, (now - last) / 1000);
      last = now;
      const t = seconds / duration;
      g!.clearRect(-w / 2, -h / 2, w, h);
      if (!still && t >= 1) return;
      const base = Math.min(112, Math.min(w, h) * .29);
      const far = Math.hypot(w, h) * .59;
      for (const p of grains) {
        const travel = still ? 0 : unit((t - .23 * p.delay) * 1.35);
        const flight = exit ? travel ** 2.4 : travel * travel * (3 - 2 * travel);
        const theta = p.angle + (still ? seconds * .08 : travel * (.24 + p.z * .8));
        const wave = Math.sin(3 * theta + 4 * p.band + seconds * .98);
        const r = still ? base + 22 + wave * 12 + 110 * p.band ** 3 + 60 * p.z ** 5
          : base * (.91 + p.band * .32 + .19 * wave) + far * flight * (.46 + p.z * 1.2);
        const z = 1.12 - .28 * p.z - .26 * flight * Math.sin(2 * theta + p.band);
        const x = Math.cos(theta) * r / z;
        const y = Math.sin(theta) * r / z * (1 - .22 * flight) + flight * w * .07 * wave;
        const alpha = still ? .14 + .13 * Math.sin(seconds * 1.7 + p.delay * tau)
          : Math.sin(Math.PI * travel) ** 1.6 * unit((1 - t) * 5);
        const radius = (1.1 + p.energy * 2.1 + (p.z ** 10) * (still ? 2 : 10)) / z;
        g!.globalAlpha = unit(alpha * (.19 + .83 * p.energy));
        const source = sprites[p.color < .12 ? 2 : p.band + .3 * wave > .2 ? 1 : 0];
        g!.drawImage(source, x - radius, y - radius, 2 * radius, 2 * radius);
      }
      id = requestAnimationFrame(frame);
    }
    function sync() {
      cancelAnimationFrame(id);
      last = 0;
      if (!document.hidden && (still || seconds < duration)) id = requestAnimationFrame(frame);
    }
    sync();
    window.addEventListener('resize', size);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.removeEventListener('resize', size);
      document.removeEventListener('visibilitychange', sync);
      cancelAnimationFrame(id);
    };
  }, [phase]);
  return <canvas className="entry-light" ref={ref} />;
}
