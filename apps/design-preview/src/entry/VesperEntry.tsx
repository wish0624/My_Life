import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, PointerEvent } from 'react';

export type Profile = { name: string; createdAt: number };
const KEY = 'mylife.profile';
export function readProfile(): Profile | null {
  try { const p = JSON.parse(localStorage.getItem(KEY) || 'null'); return p && typeof p.name === 'string' ? p : null; } catch { return null; }
}
function saveProfile(p: Profile | null) {
  try { if (p) localStorage.setItem(KEY, JSON.stringify(p)); else localStorage.removeItem(KEY); } catch { /* 隐私模式下无法保存，仅本次有效 */ }
}

/** 钢铁侠式方舟反应堆。纯 SVG，充能强度由 CSS 变量 --charge 驱动。 */
export function ArcReactor({ label = 'VESPER' }: { label?: string }) {
  const id = useId().replace(/:/g, '');
  const coils = Array.from({ length: 10 }, (_, i) => i * 36);
  const ticks = Array.from({ length: 60 }, (_, i) => i * 6);
  return <svg className="arc-reactor" viewBox="0 0 400 400" aria-hidden="true">
    <defs>
      <linearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#d7e3e8" /><stop offset=".35" stopColor="#5d6e77" /><stop offset=".6" stopColor="#2a353b" /><stop offset="1" stopColor="#aebcc3" /></linearGradient>
      <linearGradient id={`${id}c`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#7a4a22" /><stop offset=".45" stopColor="#e6a866" /><stop offset=".6" stopColor="#c47c3e" /><stop offset="1" stopColor="#6b3d1a" /></linearGradient>
      <radialGradient id={`${id}g`}><stop offset=".55" stopColor="#7be8f0" stopOpacity="0" /><stop offset=".78" stopColor="#7be8f0" stopOpacity=".85" /><stop offset="1" stopColor="#7be8f0" stopOpacity="0" /></radialGradient>
      <radialGradient id={`${id}l`}><stop offset="0" stopColor="#04121a" /><stop offset=".7" stopColor="#082430" /><stop offset=".9" stopColor="#3fd6e8" stopOpacity=".9" /><stop offset="1" stopColor="#c8fbff" /></radialGradient>
      <filter id={`${id}b`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" /></filter>
    </defs>
    <circle className="ar-halo" cx="200" cy="200" r="182" fill={`url(#${id}g)`} filter={`url(#${id}b)`} />
    <circle cx="200" cy="200" r="172" fill="#081218" stroke={`url(#${id}m)`} strokeWidth="12" />
    <circle cx="200" cy="200" r="163" fill="none" stroke="#9fd8e2" strokeOpacity=".25" strokeWidth="1" />
    <g className="ar-glow-ring"><circle cx="200" cy="200" r="139" fill="none" stroke="#7be8f0" strokeWidth="34" filter={`url(#${id}b)`} /></g>
    <g className="ar-coils">{coils.map(a => <g key={a} transform={`rotate(${a} 200 200)`}>
      <path d="M183 43 h34 l-5 40 h-24 Z" fill={`url(#${id}c)`} stroke="#3a210d" strokeWidth="1.2" />
      {[50, 57, 64, 71, 78].map(y => <line key={y} x1={183 + (y - 43) * .125} x2={217 - (y - 43) * .125} y1={y} y2={y} stroke="#4a2a10" strokeWidth="1.4" strokeOpacity=".75" />)}
      <rect x="196" y="36" width="8" height="8" fill="#b9c7cd" />
    </g>)}</g>
    <g className="ar-ticks">{ticks.map(a => <line key={a} x1="200" y1="90" x2="200" y2={a % 30 ? 95 : 100} transform={`rotate(${a} 200 200)`} stroke="#9fe8f2" strokeOpacity=".6" strokeWidth="1" />)}</g>
    <circle cx="200" cy="200" r="114" fill="none" stroke={`url(#${id}m)`} strokeWidth="7" />
    <circle className="ar-lens" cx="200" cy="200" r="98" fill={`url(#${id}l)`} />
    <circle className="ar-inner" cx="200" cy="200" r="92" fill="none" stroke="#d6fdff" strokeWidth="1.6" />
    <circle className="ar-scan" cx="200" cy="200" r="78" fill="none" stroke="#7be8f0" strokeOpacity=".5" strokeWidth="1" strokeDasharray="2 10" />
    <text className="ar-label" x="200" y="200" textAnchor="middle" dominantBaseline="central">{label}</text>
  </svg>;
}

/**
 * 入口：参考 World Labs Atlas 的两段式登录——先是全屏深空里的 VESPER 能源核心，
 * 唤醒后出现极简登录卡。当前为本机档案，不做身份验证（不是安全措施）。
 */
export function VesperEntry({ reduced, onEnter, onWarp }: { reduced: boolean; onEnter: () => void; onWarp: (on: boolean) => void }) {
  const [profile, setProfile] = useState(readProfile);
  const [stage, setStage] = useState<'gate' | 'card' | 'warp'>('gate');
  const [name, setName] = useState('');
  const core = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const tilt = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (stage !== 'card') return;
    const t = window.setTimeout(() => (profile ? submit.current : field.current)?.focus({ preventScroll: true }), reduced ? 0 : 420);
    return () => window.clearTimeout(t);
  }, [stage, profile, reduced]);
  useEffect(() => {
    if (stage !== 'warp') return;
    onWarp(true);
    const t = window.setTimeout(onEnter, reduced ? 0 : 1100);
    return () => { window.clearTimeout(t); onWarp(false); };
  }, [stage, reduced, onEnter, onWarp]);

  function enter(e: FormEvent) {
    e.preventDefault();
    if (!profile) {
      const p = { name: name.trim() || '我', createdAt: Date.now() };
      saveProfile(p); setProfile(p);
    }
    setStage('warp');
  }
  function lean(e: PointerEvent<HTMLButtonElement>) {
    if (reduced || stage !== 'gate' || e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    if (tilt.current) tilt.current.style.transform = `perspective(900px) rotateX(${-y * 10}deg) rotateY(${x * 12}deg)`;
  }
  const settle = () => tilt.current?.style.removeProperty('transform');

  return <section className="entry" data-stage={stage} aria-labelledby="entry-title"
    onKeyDown={e => { if (e.key === 'Escape' && stage === 'card') { setStage('gate'); requestAnimationFrame(() => core.current?.focus()); } }}>
    <h1 id="entry-title" className="hud-sr">MyLife 入口</h1>
    <button ref={core} type="button" className="entry-core" aria-label="唤醒 VESPER 能源核心" aria-expanded={stage !== 'gate'} disabled={stage === 'warp'}
      onClick={() => setStage(s => s === 'gate' ? 'card' : s)} onPointerMove={lean} onPointerLeave={settle}>
      <span className="entry-orbit" aria-hidden="true" />
      <span ref={tilt} className="entry-tilt"><ArcReactor /></span>
      <span className="entry-shimmer" aria-hidden="true" />
    </button>
    <p className="entry-hint" aria-hidden={stage !== 'gate'}>轻触核心 · 唤醒 VESPER</p>

    <form className="entry-card" onSubmit={enter} aria-hidden={stage === 'gate'} inert={stage === 'gate' ? true : undefined}>
      <h2>{profile ? `欢迎回来，${profile.name}` : '登录 MyLife'}</h2>
      {profile ? <div className="entry-profile"><span className="entry-avatar" aria-hidden="true">{profile.name.slice(0, 1)}</span>
        <div><b>{profile.name}</b><small>本机档案</small></div>
        <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => { saveProfile(null); setProfile(null); setName(''); requestAnimationFrame(() => field.current?.focus()); }}>切换</button></div>
        : <label className="entry-field">怎么称呼你<input ref={field} value={name} onChange={e => setName(e.target.value)} maxLength={20} placeholder="你的名字" autoComplete="nickname" aria-label="你的名字" /></label>}
      <button ref={submit} type="submit" className="entry-submit">进入 <span aria-hidden="true">▸</span></button>
      <p className="entry-note">资料只保存在这台设备上 · 暂未启用账户验证</p>
    </form>
  </section>;
}
