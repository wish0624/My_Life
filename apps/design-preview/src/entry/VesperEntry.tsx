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

/** 方案 A · 纳米光弧环（Mark 85 极简光学）VESPER 核心：三层精密断续光弧 + 等离子透镜，无外围柱体。 */
export function ArcReactor({ label = 'VESPER' }: { label?: string }) {
  const id = useId().replace(/:/g, '');
  return <svg className="arc-reactor" viewBox="0 0 400 400" aria-hidden="true">
    <defs>
      <radialGradient id={`${id}g`}>
        <stop offset="0" stopColor="#051822" />
        <stop offset=".58" stopColor="#082a38" />
        <stop offset=".84" stopColor="#58e1f5" stopOpacity=".85" />
        <stop offset=".96" stopColor="#e3feff" />
        <stop offset="1" stopColor="#7be8f0" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${id}h`}>
        <stop offset=".45" stopColor="#7be8f0" stopOpacity="0" />
        <stop offset=".72" stopColor="#7be8f0" stopOpacity=".36" />
        <stop offset="1" stopColor="#7be8f0" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset=".5" stopColor="#7be8f0" />
        <stop offset="1" stopColor="#ffffff" stopOpacity=".4" />
      </linearGradient>
    </defs>
    <circle className="ar-halo" cx="200" cy="200" r="184" fill={`url(#${id}h)`} />
    <g className="ar-arc-outer" fill="none" strokeLinecap="round">
      <circle cx="200" cy="200" r="154" stroke={`url(#${id}a)`} strokeWidth="5" strokeDasharray="180 142" strokeOpacity=".88" />
      <circle cx="200" cy="200" r="142" stroke="#7be8f0" strokeWidth="1.5" strokeDasharray="85 60 22 60" strokeOpacity=".55" />
    </g>
    <g className="ar-arc-mid" fill="none" strokeLinecap="round">
      <circle cx="200" cy="200" r="126" stroke="#c8fbff" strokeWidth="3" strokeDasharray="90 108" strokeOpacity=".75" />
      <circle cx="200" cy="200" r="118" stroke="#7be8f0" strokeWidth="1" strokeDasharray="3 9" strokeOpacity=".55" />
    </g>
    <circle className="ar-lens" cx="200" cy="200" r="102" fill={`url(#${id}g)`} />
    <circle className="ar-inner" cx="200" cy="200" r="96" fill="none" stroke="#ebffff" strokeWidth="1.6" strokeOpacity=".95" />
    <circle className="ar-scan" cx="200" cy="200" r="82" fill="none" stroke="#7be8f0" strokeWidth=".9" strokeDasharray="28 18" strokeOpacity=".48" />
    <text className="ar-label" x="200" y="200" textAnchor="middle" dominantBaseline="central">{label}</text>
  </svg>;
}

/**
 * 入口：1:1 对齐 World Labs Atlas 两段式沉浸体验——
 * 第一段：居中 224×224 双轨圆形入口包裹纳米光弧环 VESPER 核心；
 * 第二段：核心淡出，WebGL 3D 深度与 6 万高斯粒子流转世界 MP4 显现，居中 430px 无模糊高光半透明卡片精确还原 Atlas 比例与留白。
 * 当前为本机档案，不做身份验证（不是安全措施）。
 */
export function VesperEntry({ reduced, onEnter, onWarp }: { reduced: boolean; onEnter: () => void; onWarp: (on: boolean) => void }) {
  const [profile, setProfile] = useState(readProfile);
  const [stage, setStage] = useState<'gate' | 'card' | 'warp'>('gate');
  const [name, setName] = useState('');
  const core = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const tilt = useRef<HTMLSpanElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (reduced) { el.pause(); return; }
    void el.play().catch(() => undefined);
  }, [reduced, stage]);

  useEffect(() => {
    if (stage !== 'card') return;
    const t = window.setTimeout(() => (profile ? submit.current : field.current)?.focus({ preventScroll: true }), reduced ? 0 : 420);
    return () => window.clearTimeout(t);
  }, [stage, profile, reduced]);
  useEffect(() => {
    if (stage !== 'warp') return;
    onWarp(true);
    const t = window.setTimeout(onEnter, reduced ? 0 : 950);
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
  function quickGuestEnter() {
    const p = { name: 'Vesper', createdAt: Date.now() };
    saveProfile(p); setProfile(p);
    setStage('warp');
  }
  function backToGate() {
    setStage('gate');
    requestAnimationFrame(() => core.current?.focus());
  }
  function lean(e: PointerEvent<HTMLButtonElement>) {
    if (reduced || stage !== 'gate' || e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    if (tilt.current) tilt.current.style.transform = `perspective(900px) rotateX(${-y * 10}deg) rotateY(${x * 12}deg)`;
  }
  const settle = () => tilt.current?.style.removeProperty('transform');

  return <section className="entry" data-stage={stage} aria-labelledby="entry-title"
    onKeyDown={e => { if (e.key === 'Escape' && stage === 'card') backToGate(); }}>
    <div className="entry-media" aria-hidden="true">
      <video ref={video} className="entry-video" autoPlay={!reduced} loop muted playsInline preload="metadata"
        poster="/assets/vesper-worlds-poster.jpg" src={reduced ? undefined : '/assets/vesper-worlds.mp4'} />
      <div className="entry-scrim" />
    </div>

    <h1 id="entry-title" className="hud-sr">MyLife 入口</h1>

    <div className="entry-gate">
      <button ref={core} type="button" className="entry-core" aria-label="唤醒 VESPER 能源核心" aria-expanded={stage !== 'gate'} disabled={stage === 'warp'}
        onClick={() => setStage(s => s === 'gate' ? 'card' : s)} onPointerMove={lean} onPointerLeave={settle}>
        <span className="entry-orbit" aria-hidden="true" />
        <span ref={tilt} className="entry-tilt"><ArcReactor /></span>
        <span className="entry-shimmer" aria-hidden="true" />
      </button>
      <p className="entry-hint" aria-hidden={stage !== 'gate'}>轻触核心 · 唤醒 VESPER</p>
    </div>

    <form className="entry-card" onSubmit={enter} aria-hidden={stage === 'gate'} inert={stage === 'gate' ? true : undefined}>
      <h2>{profile ? `欢迎回来，${profile.name}` : '登录 MyLife'}</h2>
      {profile ? <>
        <div className="entry-profile">
          <span className="entry-avatar" aria-hidden="true">{profile.name.slice(0, 1)}</span>
          <div><b>{profile.name}</b><small>本机档案</small></div>
          <button type="button" className="entry-switch" onClick={() => { saveProfile(null); setProfile(null); setName(''); requestAnimationFrame(() => field.current?.focus()); }}>切换</button>
        </div>
        <button ref={submit} type="submit" className="entry-submit">进入 <span aria-hidden="true">▸</span></button>
      </> : <>
        <button type="button" className="entry-quick" onClick={quickGuestEnter}>
          <span className="entry-quick-mark" aria-hidden="true">V</span>
          <span>使用本机默认档案继续</span>
        </button>
        <div className="entry-divider" aria-hidden="true"><span>或</span></div>
        <label className="entry-field">怎么称呼你
          <input ref={field} value={name} onChange={e => setName(e.target.value)} maxLength={20} placeholder="你的名字" autoComplete="nickname" aria-label="你的名字" />
        </label>
        <button ref={submit} type="submit" className="entry-submit">进入 <span aria-hidden="true">▸</span></button>
      </>}
      <p className="entry-note">资料只保存在这台设备上 · 暂未启用账户验证</p>
    </form>
  </section>;
}
