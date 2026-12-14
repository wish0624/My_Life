import { GateLight } from './GateLight';
import { mediaUrl } from '../runtime';
import { useEffect, useId, useRef, useState } from 'react';
import type { PointerEvent } from 'react';

import { hosted } from '../cloud';
import { signInPath, signOutPath } from './account';
import type { Account } from './account';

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

export function VesperEntry({ reduced, account, onEnter, onWarp }: {
  reduced: boolean; account: Account; onEnter: () => void; onWarp: (on: boolean) => void;
}) {
  const { profile, remote, signedOut, error: connectionError } = account;
  const [stage, setStage] = useState<'gate' | 'card' | 'warp'>('gate');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const core = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const tilt = useRef<HTMLSpanElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [portrait, setPortrait] = useState(() => matchMedia('(max-aspect-ratio: 1/1)').matches);
  const film = portrait ? 'vesper-portrait' : 'vesper-worlds';
  const poster = mediaUrl('/assets/' + film + '-poster.jpg');
  const [playing, setPlaying] = useState('');
  const card = useRef<HTMLFormElement>(null);
  const waiting = hosted && !remote;
  const play = !reduced && stage !== 'gate';

  useEffect(() => {
    const query = matchMedia('(max-aspect-ratio: 1/1)');
    const update = () => setPortrait(query.matches);
    query.addEventListener('change', update);
    update();
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (!play) setPlaying('');
    const sync = () => {
      if (!play || document.hidden) el.pause();
      else void el.play().catch(() => { /* Keep the poster if playback is unavailable. */ });
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [play, film]);

  useEffect(() => {
    if (stage !== 'card') return;
    const t = window.setTimeout(() => {
      if (card.current?.contains(document.activeElement)) return;
      const target = field.current ?? submit.current ?? card.current?.querySelector('a');
      target?.focus({ preventScroll: true });
    }, reduced ? 0 : 250);
    return () => window.clearTimeout(t);
  }, [stage, !!profile, reduced, waiting, signedOut, !!connectionError]);
  useEffect(() => {
    if (stage !== 'warp') return;
    onWarp(true);
    const t = window.setTimeout(onEnter, reduced ? 0 : 740);
    return () => { window.clearTimeout(t); onWarp(false); };
  }, [stage, reduced, onEnter, onWarp]);

  async function enter(quick: boolean) {
    if (busy || stage !== 'card' || waiting) return;
    setError(''); setBusy(true);
    try {
      if (!profile) await account.save(quick ? 'Vesper' : name);
      setStage('warp');
    } catch (e) {
      setError(e instanceof Error ? e.message : '暂时无法进入，请稍后重试。');
      requestAnimationFrame(() => field.current?.focus());
    } finally { setBusy(false); }
  }

  function backToGate() {
    if (busy) return;
    setStage('gate'); setError('');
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
      <div className="entry-lens">
        <img className="entry-still" src={poster} alt="" fetchPriority="high" />
        <video ref={video} key={film} className="entry-video" autoPlay={play} loop muted playsInline
          data-playing={play && playing === film} onPlaying={() => setPlaying(film)} onError={() => setPlaying('')}
          preload={play ? 'auto' : 'none'} poster={poster} src={play ? mediaUrl('/assets/' + film + '.mp4') : undefined} />
      </div>
      <div className="entry-scrim" />
      {!reduced && <GateLight phase={stage} />}
    </div>
    <h1 id="entry-title" className="hud-sr">MyLife 入口</h1>
    <div className="entry-gate" inert={stage !== 'gate'}>
      <button ref={core} type="button" className="entry-core" aria-label="唤醒 VESPER 能源核心" aria-expanded={stage !== 'gate'}
        onClick={() => { settle(); setStage('card'); }} onPointerMove={lean} onPointerLeave={settle}>
        <span className="entry-orbit" aria-hidden="true" />
        <span ref={tilt} className="entry-tilt"><ArcReactor /></span>
        <span className="entry-shimmer" aria-hidden="true" />
      </button>
      <p className="entry-hint">轻触核心 · 唤醒 VESPER</p>
    </div>

    <form className="entry-card" ref={card} onSubmit={e => { e.preventDefault(); void enter(false); }}
      aria-hidden={stage !== 'card'} inert={stage !== 'card'} aria-busy={busy} noValidate>
      <h2>{profile ? '欢迎回来，' + profile.name : hosted ? '登录 MyLife' : '进入 MyLife'}</h2>
      {waiting ? <>
        <div role="status" className="entry-note">{connectionError || '正在确认登录状态…'}</div>
        {signedOut ? <a href={signInPath} target="_top" className="entry-submit">使用 ChatGPT 登录</a> :
          connectionError && <button type="button" ref={submit} className="entry-submit" onClick={() => void account.refresh()}>重新连接</button>}
      </> : profile ? <>
        <div className="entry-profile">
          <span className="entry-avatar" aria-hidden="true">{Array.from(profile.name)[0]}</span>
          <div><b>{profile.name}</b><small>{remote?.email ?? '本机称呼'}</small></div>
          {hosted ? <a className="entry-switch" href={signOutPath} target="_top">切换账号</a> :
            <button type="button" className="entry-switch" onClick={() => { account.clearLocal(); setName(''); }}>切换称呼</button>}
        </div>
        <button ref={submit} type="submit" disabled={busy} className="entry-submit">进入</button>
      </> : <>
        <button type="button" className="entry-quick" disabled={busy} onClick={() => void enter(true)}>
          <span className="entry-quick-mark" aria-hidden="true">V</span>
          <span>{hosted ? '使用当前账号继续' : '使用本机默认档案继续'}</span>
        </button>
        <div className="entry-divider" aria-hidden="true"><span>或</span></div>
        <label className="entry-field">怎么称呼你
          <input ref={field} value={name} onChange={e => { setName(e.target.value); setError(''); }} maxLength={20}
            placeholder="你的名字" autoComplete="nickname" aria-label="你的名字" aria-invalid={!!error} aria-describedby={error ? 'entry-error' : undefined} />
        </label>
        {error && <p id="entry-error" className="entry-error" role="alert">{error}</p>}
        <button ref={submit} type="submit" disabled={busy} className="entry-submit">{busy ? '正在保存…' : '进入'}</button>
      </>}
      {!waiting && <p className="entry-note">{hosted
        ? connectionError || (profile ? '按账号独立保存 · 多设备同步' : <>
          已登录 {remote?.email} · <a target="_top" href={signOutPath}>切换账号</a><br />资料按账号分开保存
        </>)
        : connectionError || '仅保存在此浏览器 · 更换称呼共用本机资料'}</p>}
    </form>
    {stage === 'warp' && <span className="hud-sr" role="status">正在进入总览</span>}
  </section>;
}
