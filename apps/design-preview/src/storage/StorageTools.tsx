import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components';
import { allDrawers, finishOptions, furnitureKinds, kindMeta, roomEntryCount, searchDrawers } from './inventory';
import type { Finish, Furniture, FurnitureKind, Home, Position, Room } from './inventory';
import { dateKey, notice } from './operations';
import { STUDIO_RENDER } from './FurnitureGallery';

type ToolbarProps = {
  home: Home; room: Room; gallery: boolean; arranging: boolean;
  selectRoom(id: string): void; createRoom(): void; settings(): void; locate(at: Position, id?: string): void;
  view(gallery: boolean): void; arrange(): void; overview(dueOnly?: boolean): void;
};

export function StorageTools({ home, room, gallery, arranging, selectRoom, createRoom, settings, locate, view, arrange, overview }: ToolbarProps) {
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const search = useRef<HTMLDivElement>(null);
  const results = showSearch && query.trim() ? searchDrawers(home, query).flatMap(d => d.items.map(item => ({ d, item }))) : [];
  const today = dateKey(), soon = dateKey(7);
  const due = useMemo(() => allDrawers(home).reduce((n, row) =>
    n + row.items.filter(item => !!notice(item, today, soon)).length, 0), [home, today, soon]);
  const type = room.kind === 'photo' ? '实景空间' : '3D 空间';
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.target as HTMLElement)?.closest('dialog, input, textarea, select, [contenteditable]')) return;
      if (e.key === '/' || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault(); search.current?.querySelector('input')?.focus();
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  function open(index: number) {
    const row = results[index];
    if (!row) return;
    locate(row.d, row.item.id);
    setShowSearch(false); setQuery('');
  }

  return <div className="storage-topbar">
    <div className="storage-room-pill hud-glass">
      <span className="storage-room-dot" aria-hidden="true"><Icon name={room.kind === 'photo' ? 'camera' : 'home'} size={16} /></span>
      <div className="storage-room-picker">
        <select className="storage-room-select" aria-label="当前房间" value={room.id} onChange={e => selectRoom(e.target.value)}>
          {home.rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <small>{room.furniture.length} 件家具 · {roomEntryCount(room)} 项</small>
      </div>
      <button type="button" className="hud-btn hud-btn--ghost hud-btn--icon" aria-label="新建房间" title="新建房间" onClick={createRoom}><Icon name="plus" size={17} /></button>
      <button type="button" className="hud-btn hud-btn--ghost hud-btn--icon" aria-label="房间设置" title="房间、回收站与备份" onClick={settings}><Icon name="more" size={17} /></button>
    </div>
    <div className="storage-topbar-right">
      <div className="storage-search hud-glass" ref={search}
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setShowSearch(false); }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          const input = search.current?.querySelector('input');
          if (e.key === 'Escape') {
            e.preventDefault(); e.stopPropagation(); input?.focus(); setShowSearch(false); setQuery('');
          }
          if (e.key === 'Enter' && e.target === input) { e.preventDefault(); open(0); }
          if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
            e.preventDefault();
            const buttons = [...e.currentTarget.querySelectorAll('button')];
            const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
            const next = i + (e.key === 'ArrowDown' ? 1 : -1);
            (buttons[next] ?? input)?.focus();
          }
        }}>
        <Icon name="search" size={16} />
        <input type="search" aria-label="全屋搜索" aria-keyshortcuts="/ Control+K Meta+K" placeholder="全屋搜索" value={query}
          onChange={e => { setQuery(e.target.value); setShowSearch(true); }} onFocus={() => setShowSearch(true)} />
        {showSearch && query.trim() && <div className="storage-results hud-glass hud-results" role="region" aria-label="全屋搜索结果">
          {results.slice(0, 60).map(({ d, item }, i) =>
            <button type="button" className="hud-row" key={item.id} onClick={() => open(i)}>
              <b>{item.name}{(item.quantity ?? 1) > 1 ? ' ×' + item.quantity : ''}</b>
              {item.note && <small>{item.note}</small>}
              <small className="storage-result-path">{d.path}</small>
            </button>)}
          {!results.length && <p className="storage-empty">没有找到匹配的物品</p>}
          {results.length > 60 && <p className="storage-empty">还有 {results.length - 60} 项，可再加一个关键词。</p>}
        </div>}
      </div>
      <div className="storage-view-seg hud-glass" role="group" aria-label="视图切换">
        <button type="button" aria-label={type} title={type} className={!gallery ? 'is-active' : undefined} aria-pressed={!gallery} onClick={() => view(false)}>
          <Icon name={room.kind === 'photo' ? 'camera' : 'cube'} size={16} /><span>{type}</span>
        </button>
        <button type="button" aria-label="家具画廊" title="家具画廊" className={gallery ? 'is-active' : undefined} aria-pressed={gallery} onClick={() => view(true)}>
          <Icon name="gallery" size={16} /><span>家具画廊</span>
        </button>
      </div>
      <button type="button" className={'storage-pill-btn hud-glass' + (arranging ? ' is-active' : '')}
        aria-label={arranging ? '完成布置' : '布置'} title={arranging ? '完成布置' : '布置'} aria-pressed={arranging} onClick={arrange}>
        <Icon name={arranging ? 'check' : 'sliders'} size={16} /><span>{arranging ? '完成布置' : '布置'}</span>
      </button>
      <button type="button" className="storage-pill-btn hud-glass storage-overview-button" aria-label="清单" title="清单" onClick={() => overview()}>
        <Icon name="grid" size={16} /><span>清单</span>
      </button>
    </div>
    {!!due && <button type="button" className="storage-due" onClick={() => overview(true)}>{due} 项需留意</button>}
  </div>;
}

export function ArrangeDock({ photo, selected, placing, setPlacing, rotate, recolor, edit, remove, undo, redo }: {
  photo: boolean; selected?: Furniture; placing: FurnitureKind | null; setPlacing(kind: FurnitureKind | null): void;
  rotate(): void; recolor(finish: Finish): void; edit(): void; remove(): void; undo?: () => void; redo?: () => void;
}) {
  const [ask, setAsk] = useState(false);
  useEffect(() => { setAsk(false); }, [selected?.id, placing]);
  return <div className="storage-arrange-dock">
    <div className="storage-arrange-bar hud-glass">
      <div className="storage-arrange-context">
        <span className="arrange-tip">{placing ? '点击' + (photo ? '照片' : '地面') + '放置「' + kindMeta(placing).label + '」' :
          selected ? <><b>{selected.name}</b> · 可拖动{photo ? '光点' : '家具'}</> : '选择下方家具开始布置'}</span>
        {placing && <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => setPlacing(null)}>取消放置</button>}
        {!placing && selected && (ask ? <>
          <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => setAsk(false)}>保留</button>
          <button type="button" className="hud-btn hud-btn--danger hud-btn--sm" onClick={() => { setAsk(false); remove(); }}>移到回收站</button>
        </> : <>
          {!photo && <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" onClick={rotate}>
            <Icon name="refresh" size={15} />{selected.kind === 'pegboard' ? '换墙' : '旋转'}
          </button>}
          <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => {
            const i = finishOptions.findIndex(o => o.id === selected.finish);
            recolor(finishOptions[(i + 1) % finishOptions.length].id);
          }}>换木色</button>
          <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" onClick={edit}>精确位置</button>
          <button type="button" className="hud-btn hud-btn--danger hud-btn--sm" onClick={() => setAsk(true)}>删除</button>
        </>)}
        <span className="arrange-history">
          <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" aria-label="撤回" title="撤回布置 (Ctrl / ⌘ + Z)" aria-keyshortcuts="Control+Z Meta+Z" disabled={!undo} onClick={undo}><Icon name="undo" size={15} /><span>撤回</span></button>
          <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" aria-label="重做" title="重做布置 (Ctrl / ⌘ + Shift + Z)" aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y" disabled={!redo} onClick={redo}><Icon name="undo" size={15} /><span>重做</span></button>
        </span>
      </div>
      <div className="storage-arrange-palette" role="group" aria-label="添置家具">
        {furnitureKinds.map(k => <button key={k.kind} type="button" data-kind={k.kind} aria-pressed={placing === k.kind}
          onClick={() => setPlacing(placing === k.kind ? null : k.kind)}>
          <img src={STUDIO_RENDER[k.kind]} alt="" /><span>{k.short}</span>
        </button>)}
      </div>
    </div>
  </div>;
}
