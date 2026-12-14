import { mediaUrl } from '../runtime';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Icon } from '../components';
import type { IconName } from '../components';
import { allDrawers, homeName, searchDrawers } from '../storage/inventory';
import type { Home } from '../storage/inventory';
import { accessHome, onHomeChange } from '../storage/storageDatabase';
import { blobUrl, useWardrobe } from '../wardrobe/useWardrobe';
import { categoryName, searchGarments } from '../wardrobe/wardrobeDb';
import './overview.css';

export type ModuleId = 'wardrobe' | 'storage';
export const modules: { id: ModuleId; name: string; areas: string; icon: IconName }[] = [
  { id: 'wardrobe', name: '我的衣橱', areas: '衣物 · 形象 · 穿搭', icon: 'hanger' },
  { id: 'storage', name: '我的收纳箱', areas: '3D 空间 · 画廊 · 盒中套盒', icon: 'box' },
];
const locateHash = (roomId: string, drawerId: string, itemId: string) => `#storage/locate/${roomId}/${drawerId}/${itemId}`;

function useHome() {
  const [home, setHome] = useState<Home | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () => accessHome().then(h => {
      if (live) { setHome(prev => prev && prev.revision > h.revision ? prev : h); setFailed(false); }
    }).catch(() => { if (live) setFailed(true); });
    void load();
    const off = onHomeChange(() => void load());
    return () => { live = false; off(); };
  }, []);
  return { home, failed };
}
function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return '刚刚';
  if (s < 3600) return Math.floor(s / 60) + ' 分钟前';
  if (s < 86400) return Math.floor(s / 3600) + ' 小时前';
  if (s < 86400 * 7) return Math.floor(s / 86400) + ' 天前';
  return new Date(t).toLocaleDateString('zh-CN');
}
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好';
}

/** 模块总览：两个同级模块 + 跨模块全局搜索 + 快捷入口 + 最近活动。 */
export function Overview({ name, titleRef }: { name?: string; titleRef: RefObject<HTMLHeadingElement | null> }) {
  const { data, error } = useWardrobe();
  const { home, failed } = useHome();
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest('input, textarea, select, dialog');
      if (!typing && (e.key === '/' || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)))) { e.preventDefault(); search.current?.focus(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const results = useMemo(() => {
    if (!query.trim()) return null;
    const garments = data ? searchGarments(data.garments, query).slice(0, 6).map(g => ({ key: 'g' + g.id, href: '#wardrobe/item/' + g.id, title: g.name,
      sub: categoryName(g.category) + (g.color ? ' · ' + g.color : ''), thumb: blobUrl(g.thumb) })) : [];
    const items = home ? searchDrawers(home, query).flatMap(d => d.items.map(i => ({ key: 's' + d.roomId + d.drawerId + i.id,
      href: locateHash(d.roomId, d.drawerId, i.id), title: i.name, sub: d.path, thumb: i.photo }))).slice(0, 6) : [];
    return { garments, items };
  }, [query, data, home]);

  const recent = useMemo(() => {
    const rows: { key: string; at: number; href: string; icon: IconName; title: string; sub: string }[] = [];
    data?.garments.forEach(g => rows.push({ key: 'g' + g.id, at: g.updatedAt, href: '#wardrobe/item/' + g.id, icon: 'hanger', title: g.name, sub: '衣物 · ' + categoryName(g.category) }));
    data?.outfits.forEach(o => rows.push({ key: 'o' + o.id, at: o.updatedAt, href: '#wardrobe/outfit', icon: 'layers', title: o.name, sub: `搭配 · ${o.garmentIds.length} 件` }));
    if (home) allDrawers(home).forEach(d => d.items.forEach(i => { if (i.updatedAt) rows.push({ key: 's' + i.id, at: i.updatedAt, href: locateHash(d.roomId, d.drawerId, i.id), icon: 'box', title: i.name, sub: d.path.replace(homeName + ' › ', '') }); }));
    return rows.sort((a, b) => b.at - a.at).slice(0, 6);
  }, [data, home]);

  const counts: Record<ModuleId, string> = {
    wardrobe: error ? '读取失败，打开后重试' : data ? `${data.garments.length} 件衣物 · ${data.outfits.length} 套搭配` : '读取中…',
    storage: failed ? '读取失败，打开后重试' : home ? `${home.rooms.length} 个房间 · ${allDrawers(home).reduce((n, d) => n + d.items.length, 0)} 件物品` : '读取中…',
  };
  const total = results ? results.garments.length + results.items.length : 0;

  return <section className="hud-page overview-page" aria-labelledby="space-title">
    <div className="ov-head">
      <div><span className="hud-eyebrow ov-greet">{greeting()}{name ? '，' + name : ''} · VESPER 在线</span>
        <h1 ref={titleRef} id="space-title" tabIndex={-1}>模块总览</h1></div>
      <div className="ov-search" onKeyDown={e => {
        if (e.key === 'Escape') { setQuery(''); search.current?.focus(); }
        if (e.key === 'ArrowDown') { e.preventDefault(); const links = [...(list.current?.querySelectorAll('a') ?? [])]; const i = links.indexOf(document.activeElement as HTMLAnchorElement); links[Math.min(links.length - 1, i + 1)]?.focus(); }
        if (e.key === 'ArrowUp') { e.preventDefault(); const links = [...(list.current?.querySelectorAll('a') ?? [])]; const i = links.indexOf(document.activeElement as HTMLAnchorElement); (i <= 0 ? search.current : links[i - 1])?.focus(); }
      }}>
        <label className="ov-search-box hud-glass"><Icon name="search" size={18} />
          <input ref={search} type="search" aria-label="全局搜索" placeholder="搜索衣物和收纳物品" value={query} onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { const first = list.current?.querySelector('a'); if (first) { e.preventDefault(); first.click(); } } }} />
          <kbd className="hud-kbd">/</kbd></label>
        {results && <div ref={list} className="ov-results hud-glass" role="region" aria-label="搜索结果">
          {!total && <p className="ov-empty">没有找到「{query.trim()}」</p>}
          {([['我的衣橱', results.garments, 'hanger'], ['我的收纳箱', results.items, 'box']] as const).map(([label, rows, icon]) => !!rows.length && <div key={label} className="ov-group">
            <h2 className="hud-eyebrow">{label}</h2>
            {rows.map(r => <a key={r.key} href={r.href} className="hud-row">
              {r.thumb ? <img src={mediaUrl(r.thumb)} alt="" /> : <span className="ov-icon"><Icon name={icon} size={16} /></span>}
              <span><b>{r.title}</b><small>{r.sub}</small></span></a>)}
          </div>)}
        </div>}
      </div>
    </div>

    <div className="ov-body">
      <div className="module-deck">{modules.map(item => <a href={'#' + item.id} key={item.id} className={'module-card hud-panel card-' + item.id}>
        <div className="module-window" aria-hidden="true" data-world={item.id === 'wardrobe' ? 'deep-space' : 'cozy'}>
          {item.id === 'wardrobe' ? ['avatar', 'closet', 'outfit'].map(v => <span key={v} className={'module-hologram holo-' + v} />) : <span className="module-hologram holo-room" />}
        </div>
        <div className="module-caption">
          <div><h2>{item.name}</h2><span className="hud-eyebrow">{item.areas}</span><small className="module-count">{counts[item.id]}</small></div>
          <span className="module-arrow"><Icon name="arrow" size={20} /></span>
        </div>
      </a>)}</div>

      <aside className="ov-side" aria-label="快捷入口与最近活动">
        <section className="ov-quick hud-panel">
          <h2 className="hud-eyebrow">快捷入口</h2>
          <div className="ov-quick-grid">
            <a className="hud-btn hud-btn--secondary" href="#wardrobe/new"><Icon name="plus" size={16} />加衣物</a>
            <a className="hud-btn hud-btn--secondary" href="#storage/new"><Icon name="plus" size={16} />记一件</a>
            <a className="hud-btn hud-btn--ghost" href="#wardrobe/outfit"><Icon name="layers" size={16} />去搭配</a>
            <a className="hud-btn hud-btn--ghost" href="#storage"><Icon name="search" size={16} />找东西</a>
          </div>
        </section>
        <section className="ov-recent hud-panel">
          <h2 className="hud-eyebrow">最近活动</h2>
          {recent.length ? <ul>{recent.map(r => <li key={r.key}><a href={r.href} className="hud-row">
            <span className="ov-icon"><Icon name={r.icon} size={16} /></span><span><b>{r.title}</b><small>{r.sub}</small></span><time dateTime={new Date(r.at).toISOString()}>{ago(r.at)}</time></a></li>)}</ul>
            : <p className="ov-empty">还没有记录。从「加衣物」或「记一件」开始吧。</p>}
        </section>
      </aside>
    </div>
  </section>;
}
