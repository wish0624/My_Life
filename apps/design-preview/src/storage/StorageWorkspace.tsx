import { useEffect, useRef, useState } from 'react';
import { Icon, Modal } from '../components';
import type { IconName } from '../components';
import { drawerAt, drawerName, drawerPath, homeName, initialHome, resizeDrawers, roomById, searchDrawers } from './inventory';
import type { Home, Item, Position, Room } from './inventory';
import { ItemEditor, Overview, Settings, messageOf } from './InventoryDialogs';
import { placeTool, readingCorner, tools, topOfColumn } from './roomLayout';
import type { Tool, World } from './roomLayout';
import { RoomView } from './RoomView';
import type { RoomScene } from './roomScene.js';
import { accessHome } from './storageDatabase';
import './storage.css';

type Dialog = { type: 'settings' | 'overview' | 'clear' } | { type: 'item'; origin: Position; item?: Item };
type Layout = { world: World; turn: number };
type Undo = { roomId: string; before: Layout; after: string };
// 工具栏使用 HUD 视觉系统的线性图标；像素贴图只保留在 3D 房间内容中。
const toolIcon: Record<Tool, IconName> = { oak: 'floor', stone: 'stone', brick: 'wall', glass: 'window', leaf: 'plant', light: 'lantern', chest: 'cabinet', erase: 'erase' };
const layoutOf = (room: Room): Layout => ({ world: room.world, turn: room.cabinet.turn });

export type StorageTarget = { roomId: string; drawerId: string; itemId?: string };
export default function StorageWorkspace({ target, create, nonce }: { target?: StorageTarget; create?: boolean; nonce?: number }) {
  const [home, setHome] = useState<Home | null>(null);
  const [roomId, setRoomId] = useState('study');
  const [activeDrawer, setActiveDrawer] = useState<string | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [hit, setHit] = useState('');
  const [tool, setTool] = useState<Tool>('oak');
  const [buildMode, setBuildMode] = useState(true);
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [status, setStatus] = useState('');
  const [undo, setUndo] = useState<Undo[]>([]);
  const channel = useRef<BroadcastChannel | null>(null);
  const scene = useRef<RoomScene | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const searchBox = useRef<HTMLDivElement>(null);
  const closeDrawer = useRef<HTMLButtonElement>(null);
  const room = home?.rooms.find(room => room.id === roomId) ?? home?.rooms[0];
  const cabinet = room?.cabinet;
  const drawers = cabinet?.drawers ?? [];
  const matched = drawers.findIndex(drawer => drawer.id === activeDrawer);
  const index = matched >= 0 ? matched : Math.min(1, drawers.length - 1);
  const drawer = drawers[index];
  const building = buildMode && !inspecting;

  useEffect(() => {
    let mounted = true;
    const sync = async (external: boolean) => {
      try {
        const latest = await accessHome();
        if (!mounted) return;
        setHome(previous => previous && previous.revision > latest.revision ? previous : latest);
        if (external) { setUndo([]); setDialog(null); setStatus('已同步本机最新记录'); }
      } catch (error) {
        if (mounted) { setHome(previous => previous ?? initialHome()); setStatus(messageOf(error)); }
      }
    };
    void sync(false);
    const updates = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('mylife-home-storage') : null;
    channel.current = updates;
    if (updates) updates.onmessage = () => void sync(true);
    return () => { mounted = false; channel.current = null; updates?.close(); };
  }, []);

  async function commit(edit: (current: Home) => boolean | void) {
    let changed = false;
    const next = await accessHome(current => {
      const outcome = edit(current);
      changed = outcome !== false;
      return outcome;
    });
    setHome(current => current && current.revision > next.revision ? current : next);
    if (changed) channel.current?.postMessage(next.revision);
  }
  function selectRoom(id: string) {
    setRoomId(id); setActiveDrawer(null); setInspecting(false); setUndo([]); setHit(''); setStatus('');
    scene.current?.back(); scene.current?.reset();
  }
  function locate(at: Position, id = '') {
    if (room?.id !== at.roomId) selectRoom(at.roomId);
    setDialog(null); setRoomId(at.roomId); setActiveDrawer(at.drawerId); setInspecting(true);
    setHit(id); setQuery(''); setShowSearch(false); setStatus('');
    const from = document.activeElement;
    requestAnimationFrame(() => {
      // Don't steal focus if the user has already started typing elsewhere (e.g. a new search).
      const now = document.activeElement;
      if (now !== from && now?.matches('input, textarea, select')) return;
      closeDrawer.current?.focus({ preventScroll: true });
    });
  }
  function leaveDrawer() {
    setInspecting(false); setHit(''); setStatus('');
    root.current?.querySelector('canvas')?.focus({ preventScroll: true });
  }
  function changeMode(build: boolean) {
    setBuildMode(build); setInspecting(false); setHit(''); setStatus(''); setShowSearch(false);
  }
  async function changeLayout(edit: (r: Room) => boolean | void, message: string) {
    if (!room) return;
    const entry: Undo[] = [];
    try {
      await commit(current => {
        const target = roomById(current, room.id);
        const before = structuredClone(layoutOf(target));
        if (edit(target) === false) return false;
        entry.push({ roomId: target.id, before, after: JSON.stringify(layoutOf(target)) });
      });
      if (entry.length) { setUndo(history => [...history.slice(-39), ...entry]); setStatus(message + ' · 已存本机'); }
    } catch (error) { setStatus(messageOf(error)); }
  }
  async function stepBack() {
    const last = undo.at(-1);
    if (!last || last.roomId !== room?.id) return;
    try {
      await commit(current => {
        const target = roomById(current, last.roomId);
        if (JSON.stringify(layoutOf(target)) !== last.after) throw new Error('布置已更新，无法撤回这一步。');
        target.world = last.before.world; target.cabinet.turn = last.before.turn;
      });
      setUndo(history => history.filter(entry => entry !== last)); setStatus('已撤回上一步布置 · 已存本机');
    } catch (error) { setStatus(messageOf(error)); }
  }

  // 从模块总览进入时的一次性意图：全局搜索定位到目标抽屉和物品，或直接「记一件」。
  const handled = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!home || !room || !drawer || !nonce || handled.current === nonce) return;
    handled.current = nonce;
    if (target) {
      const goal = home.rooms.find(r => r.id === target.roomId);
      if (goal?.cabinet.drawers.some(d => d.id === target.drawerId)) {
        setBuildMode(false); locate({ roomId: target.roomId, drawerId: target.drawerId }, target.itemId ?? '');
      } else setStatus('没有找到这件物品的位置，可能已被移动或删除。');
    } else if (create) {
      setBuildMode(false); setDialog({ type: 'item', origin: { roomId: room.id, drawerId: drawer.id } });
    }
  }, [home, nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (inspecting && hit) root.current?.querySelector('.storage-item.is-hit')?.scrollIntoView({ block: 'nearest' });
  }, [inspecting, hit, activeDrawer]);

  if (!home || !room || !cabinet) return <p className="storage-loading" role="status">正在打开我的收纳箱…</p>;
  const results = showSearch && query.trim() ? searchDrawers(home, query) : [];
  const targetHere = { roomId: room.id, drawerId: drawer.id };
  const toolName = tools.find(([id]) => id === tool)![1];
  const hint = building ? tool === 'chest' ? '点地面搬动斗柜' : tool === 'erase' ? '点已摆放的物件收起' : '点场景摆放' + toolName : '点柜子打开抽屉';
  const close = () => setDialog(null);
  return <div ref={root} className={'home-storage' + (inspecting ? ' is-inspecting' : '')}
    onKeyDown={e => {
      if (dialog || (e.target as HTMLElement).closest('input, textarea, select, dialog') || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 'Escape' && inspecting) { leaveDrawer(); return; }
      if (!building) return;
      const selected = tools[Number(e.key) - 1];
      if (selected) setTool(selected[0]);
      if (e.key.toLowerCase() === 'z' && !e.repeat) void stepBack();
    }}>
    <RoomView room={room} scene={scene} index={index} inspecting={inspecting} building={building} tool={tool}
      openDrawer={i => locate({ roomId: room.id, drawerId: drawers[i].id })}
      place={(t, cell) => void changeLayout(r => placeTool(r.world, t, cell), t === 'chest' ? '柜子已搬到这里' : t === 'erase' ? '物件已收起' : '已放置' + tools.find(([id]) => id === t)![1])} />
    <div className="storage-toolbar">
      <div className="storage-identity hud-glass"><span className="storage-identity-icon" aria-hidden="true"><Icon name="home" size={18} /></span><div><small>{homeName}</small>
        {home.rooms.length === 1 ? <h2>{room.name}</h2> : <select className="storage-room-select" aria-label="当前房间" value={room.id} onChange={e => selectRoom(e.target.value)}>
          {home.rooms.map(r => <option value={r.id} key={r.id}>{r.name}</option>)}</select>}</div>
        <button className="hud-btn hud-btn--ghost hud-btn--sm hud-btn--icon" aria-label="房间设置" title="房间设置" onClick={() => setDialog({ type: 'settings' })}><Icon name="more" size={18} /></button>
      </div>
      <div className="storage-mode hud-seg hud-glass" role="group" aria-label="场景模式">
        <button aria-pressed={building} onClick={() => changeMode(true)}><Icon name="wall" size={16} />建造</button>
        <button aria-pressed={!building} onClick={() => changeMode(false)}><Icon name="search" size={16} />找物</button>
      </div>
      <div className="storage-search hud-glass" ref={searchBox} onBlur={e => {
        if (!e.currentTarget.contains(e.relatedTarget)) setShowSearch(false);
      }}>
        <Icon name="search" size={17} /><input type="search" aria-label="全屋搜索" placeholder="搜全屋物品、说明或位置" value={query}
          onChange={e => { setQuery(e.target.value); setShowSearch(true); }} onFocus={() => setShowSearch(true)}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape') { setShowSearch(false); e.stopPropagation(); }
            if (showSearch && e.key === 'Enter' && results[0]?.items[0]) { e.preventDefault(); locate(results[0], results[0].items[0].id); }
            if (e.key === 'ArrowDown') { e.preventDefault(); searchBox.current?.querySelector('button')?.focus(); }
          }} />
        {showSearch && query.trim() && <div className="storage-results hud-glass hud-results">
          {results.flatMap(d => d.items.map(item => <button className="hud-row" key={d.roomId + '/' + d.drawerId + '/' + item.id} onClick={() => locate(d, item.id)}>
            <b>{item.name}</b>{item.note && <small>{item.note}</small>}<small>{d.path}</small></button>))}
          {!results.length && <p className="storage-empty">没有找到匹配的物品</p>}
        </div>}
      </div>
      <button className="hud-btn hud-btn--secondary storage-overview-button" onClick={() => setDialog({ type: 'overview' })}><Icon name="grid" size={16} />全屋总览</button>
    </div>
    {inspecting && <aside className="storage-inspector hud-glass" aria-label="抽屉物品">
      <div className="storage-inspector-head"><div><small className="hud-eyebrow">{homeName} › {room.name}</small><h3>{cabinet.name}</h3></div>
        <button ref={closeDrawer} className="hud-btn hud-btn--ghost hud-btn--icon" aria-label="收起抽屉" onClick={leaveDrawer}><Icon name="close" /></button></div>
      <div className="storage-bays" role="group" aria-label="抽屉选择">{drawers.map((d, i) =>
        <button key={d.id} aria-pressed={d.id === drawer.id} onClick={() => { setActiveDrawer(d.id); setHit(''); }}>
          {drawerName(drawers.length, i)}</button>)}</div>
      <div className="storage-list-head"><div><small className="hud-eyebrow">{drawerName(drawers.length, index)}</small><h3>收纳物品 <small>{drawer.items.length} 件</small></h3></div>
        <button className="hud-btn hud-btn--primary hud-btn--sm storage-primary" onClick={() => setDialog({ type: 'item', origin: targetHere })}><Icon name="plus" size={16} />记一件</button></div>
      <div className="storage-items">{drawer.items.map(item => <button key={item.id} className={'storage-item hud-row' + (item.id === hit ? ' is-hit' : '')}
        onClick={() => setDialog({ type: 'item', origin: targetHere, item })}>
        {item.photo ? <img src={item.photo} alt="" className="storage-thumb" /> : <span className="storage-thumb" aria-hidden="true">{item.name.slice(0, 1)}</span>}
        <span><b>{item.name}</b>{item.note && <small>{item.note}</small>}</span>{item.sample && <span className="hud-chip">示例</span>}
      </button>)}{!drawer.items.length && <p className="storage-empty">抽屉是空的，点「记一件」放入物品。</p>}</div>
    </aside>}
    <div className="storage-dock">
      <div className="storage-hint hud-glass">{inspecting ? drawerPath(room, index) : hint + ' · 拖动转视角'}</div>
      <div className="storage-utils">
        {building && <div className="hud-glass"><button className="hud-btn hud-btn--ghost hud-btn--sm" disabled={!undo.length} onClick={() => void stepBack()}><Icon name="undo" size={16} />撤回</button>
          {room.world.blocks.length ? <button className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => setDialog({ type: 'clear' })}>收起布置</button> :
            <button className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => void changeLayout(r => {
              if (r.world.blocks.length) return false;
              r.world.blocks = readingCorner(); r.world.chestY = topOfColumn(r.world);
            }, '已摆好阅读角')}>试摆阅读角</button>}
          {tool === 'chest' && <button className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => void changeLayout(r => { r.cabinet.turn = (r.cabinet.turn + 1) % 4; }, '柜子已转向')}><Icon name="refresh" size={16} />转柜子</button>}
        </div>}
        <div className="hud-glass"><button className="hud-btn hud-btn--ghost hud-btn--sm hud-btn--icon" aria-label="缩小场景" title="缩小场景" onClick={() => scene.current?.zoomBy(-1)}><Icon name="minus" size={16} /></button><button className="hud-btn hud-btn--ghost hud-btn--sm hud-btn--icon" aria-label="放大场景" title="放大场景" onClick={() => scene.current?.zoomBy(1)}><Icon name="plus" size={16} /></button>
          <button className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => { if (inspecting) leaveDrawer(); scene.current?.reset(); }}><Icon name="focus" size={16} />全景</button></div>
      </div>
      {building && <div className="storage-palette hud-glass" role="group" aria-label="建造工具栏">{tools.map(([id, name], i) =>
        <button key={id} data-tool={id} aria-pressed={tool === id} title={name + '（' + (i + 1) + '）'} onClick={() => { setTool(id); setStatus(''); }}>
          <kbd className="hud-kbd" aria-hidden="true">{i + 1}</kbd><Icon name={toolIcon[id]} size={22} /><span>{name}</span></button>)}</div>}
    </div>
    <div className="storage-status" role="status">{status}</div>
    {dialog?.type === 'overview' && <Overview home={home} close={close} locate={locate} />}
    {dialog?.type === 'settings' && <Settings room={room} close={close} save={async settings => {
      await commit(current => {
        const r = roomById(current, room.id);
        r.name = settings.roomName; r.cabinet.name = settings.cabinetName; r.cabinet.finish = settings.finish;
        resizeDrawers(r.cabinet, settings.count);
      });
      close(); setStatus('房间设置已存本机');
    }} importRoom={async incoming => {
      await commit(current => {
        if (current.rooms.some(r => r.id === incoming.id)) throw new Error('这份独立版记录已经导入过了。');
        if (current.revision === 0) current.rooms = [incoming];
        else current.rooms.push(incoming);
      });
      selectRoom(incoming.id); close(); setStatus('已导入房间、布置和物品');
    }} />}
    {dialog?.type === 'item' && <ItemEditor home={home} origin={dialog.origin} item={dialog.item} close={close}
      save={async (position, item) => {
        await commit(current => {
          const destination = drawerAt(current, position);
          const old = drawerAt(current, dialog.origin);
          const slot = old.items.findIndex(entry => entry.id === dialog.item?.id);
          if (dialog.item && (slot < 0 || JSON.stringify(old.items[slot]) !== JSON.stringify(dialog.item))) throw new Error('这件物品已更改，请重新打开。');
          if (destination.items.some(existing => existing.id === item.id) && !(destination === old && slot >= 0)) {
            item = { ...item, id: crypto.randomUUID() };
          }
          if (old === destination && slot >= 0) old.items[slot] = item;
          else { if (slot >= 0) old.items.splice(slot, 1); destination.items.push(item); }
        });
        locate(position, item.id); setStatus(item.name + '已存入抽屉');
      }} remove={async () => {
        await commit(current => {
          const from = drawerAt(current, dialog.origin);
          const slot = from.items.findIndex(item => item.id === dialog.item?.id);
          if (slot < 0 || JSON.stringify(from.items[slot]) !== JSON.stringify(dialog.item)) throw new Error('这件物品已更改，请重新打开。');
          from.items.splice(slot, 1);
        });
        close(); setHit(''); setStatus('物品已移出清单');
      }} />}
    {dialog?.type === 'clear' && <Modal title="收起房间布置？" theme="dark" onClose={close}>
      <p>收起地面、隔断和摆件，保留柜子和物品记录。可以撤回这次操作。</p>
      <div className="hud-actions"><button className="hud-btn hud-btn--ghost" onClick={close}>取消</button><button className="hud-btn hud-btn--primary" onClick={() => {
        close(); void changeLayout(r => { r.world.blocks = []; r.world.chestY = 0; }, '已收起布置');
      }}>收起布置</button></div>
    </Modal>}
  </div>;
}
