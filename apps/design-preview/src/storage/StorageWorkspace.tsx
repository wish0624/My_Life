import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components';
import {
  createFurniture,
  drawerAt,
  drawerName,
  finishOptions,
  furnitureEntryCount,
  furnitureKinds,
  furnitureOf,
  initialHome,
  kindMeta,
  locateSlot,
  resizeDrawers,
  roomById,
  roomEntryCount,
  searchDrawers,
  slotPath,
  syncPrimaryCabinet,
} from './inventory';
import type { Furniture, FurnitureKind, Home, Item, Position, Room } from './inventory';
import { FurnitureGallery } from './FurnitureGallery';
import { FurnitureEditor, ItemEditor, NewRoomDialog, Overview, Settings, SubBoxDialog, messageOf } from './InventoryDialogs';
import { PhotoRoomView } from './PhotoRoomView';
import { RoomView } from './RoomView';
import { accessHome } from './storageDatabase';
import type { StudioScene } from './studioScene';
import './storage.css';

type ViewMode = 'spatial' | 'gallery';
type Dialog =
  | { type: 'settings' | 'overview' | 'new-room' }
  | { type: 'furniture'; furnitureId: string }
  | { type: 'sub-box'; furnitureId: string; layerId: string; layerLabel: string }
  | { type: 'item'; origin: Position; item?: Item };

type UndoEntry = { roomId: string; before: Furniture[]; after: string };

export type StorageTarget = { roomId: string; drawerId: string; itemId?: string };

export default function StorageWorkspace({ target, create, nonce }: { target?: StorageTarget; create?: boolean; nonce?: number }) {
  const [home, setHome] = useState<Home | null>(null);
  const [roomId, setRoomId] = useState('study');
  const [viewMode, setViewMode] = useState<ViewMode>('spatial');
  const [selectedFurnitureId, setSelectedFurnitureId] = useState<string | null>(null);
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);
  const [activeBoxId, setActiveBoxId] = useState<string | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [arranging, setArranging] = useState(false);
  const [placingKind, setPlacingKind] = useState<FurnitureKind | null>(null);
  const [hit, setHit] = useState('');
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [status, setStatus] = useState('');
  const [undo, setUndo] = useState<UndoEntry[]>([]);
  const [reducedMotion, setReducedMotion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);

  const channel = useRef<BroadcastChannel | null>(null);
  const scene = useRef<StudioScene | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const searchBox = useRef<HTMLDivElement>(null);
  const closeInspectorBtn = useRef<HTMLButtonElement>(null);

  const room = home?.rooms.find(r => r.id === roomId) ?? home?.rooms[0];
  const furnitureList = room ? furnitureOf(room) : [];
  const selectedFurniture = furnitureList.find(f => f.id === selectedFurnitureId) ?? furnitureList[0];
  const layers = selectedFurniture?.drawers ?? [];
  const layerIndex = Math.max(0, layers.findIndex(d => d.id === activeLayerId));
  const activeLayer = layers[layerIndex] ?? layers[0];
  const subBoxes = activeLayer?.boxes ?? [];
  const focusedBox = activeBoxId ? subBoxes.find(b => b.id === activeBoxId) : undefined;

  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const syncRm = () => {
      const manual = document.querySelector('.core-preview')?.getAttribute('data-reduced-motion') === 'true';
      setReducedMotion(mq.matches || manual);
    };
    syncRm();
    mq.addEventListener('change', syncRm);
    return () => mq.removeEventListener('change', syncRm);
  }, []);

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
    return next;
  }

  function selectRoom(id: string) {
    setRoomId(id);
    setSelectedFurnitureId(null);
    setActiveLayerId(null);
    setActiveBoxId(null);
    setInspecting(false);
    setPlacingKind(null);
    setUndo([]);
    setHit('');
    setStatus('');
    scene.current?.reset();
  }

  function openFurniture(f: Furniture, layerIdx?: number) {
    setSelectedFurnitureId(f.id);
    const targetLayer = f.drawers[layerIdx ?? 0] ?? f.drawers[0];
    setActiveLayerId(targetLayer?.id ?? null);
    setActiveBoxId(null);
    setHit('');
    if (arranging) {
      setPlacingKind(null);
      setInspecting(false);
      setStatus(`已选中「${f.name}」· 点地面可搬移，或下方旋转/改材质`);
      return;
    }
    setInspecting(true);
    setStatus('');
    const from = document.activeElement;
    requestAnimationFrame(() => {
      const now = document.activeElement;
      if (now !== from && now?.matches('input, textarea, select')) return;
      closeInspectorBtn.current?.focus({ preventScroll: true });
    });
  }

  function locate(at: Position, id = '', targetHome?: Home) {
    const source = targetHome ?? home;
    if (!source) return;
    const resolved = locateSlot(source, at);
    if (!resolved) {
      setStatus('没有找到这件物品的位置，可能已被移动或删除。');
      return;
    }
    setDialog(null);
    setArranging(false);
    setPlacingKind(null);
    setRoomId(resolved.room.id);
    setSelectedFurnitureId(resolved.furniture.id);
    setActiveLayerId(resolved.layer.id);
    setActiveBoxId(resolved.box?.id ?? null);
    setInspecting(true);
    setHit(id);
    setQuery('');
    setShowSearch(false);
    setStatus('');
    const from = document.activeElement;
    requestAnimationFrame(() => {
      const now = document.activeElement;
      if (now !== from && now?.matches('input, textarea, select')) return;
      closeInspectorBtn.current?.focus({ preventScroll: true });
    });
  }

  function closeInspector() {
    setInspecting(false);
    setHit('');
    setActiveBoxId(null);
    scene.current?.unfocus();
  }

  function toggleArrange() {
    setArranging(prev => {
      const next = !prev;
      setPlacingKind(null);
      setHit('');
      if (next) {
        setInspecting(false);
        setViewMode('spatial');
        setStatus('已进入布置模式 · 点选家具搬移/旋转，或下方添置新家具');
      } else {
        setStatus('');
      }
      return next;
    });
  }

  async function changeFurnitureLayout(edit: (r: Room) => boolean | void, message: string) {
    if (!room) return;
    const entry: UndoEntry[] = [];
    try {
      await commit(current => {
        const targetRoom = roomById(current, room.id);
        const before = structuredClone(furnitureOf(targetRoom));
        if (edit(targetRoom) === false) return false;
        syncPrimaryCabinet(targetRoom);
        entry.push({ roomId: targetRoom.id, before, after: JSON.stringify(furnitureOf(targetRoom)) });
      });
      if (entry.length) {
        setUndo(history => [...history.slice(-30), ...entry]);
        setStatus(message + ' · 已存本机');
      }
    } catch (error) {
      setStatus(messageOf(error));
    }
  }

  async function stepBack() {
    const last = undo.at(-1);
    if (!last || last.roomId !== room?.id) return;
    try {
      await commit(current => {
        const targetRoom = roomById(current, last.roomId);
        if (JSON.stringify(furnitureOf(targetRoom)) !== last.after) throw new Error('布置已更新，无法撤回这一步。');
        targetRoom.furniture = structuredClone(last.before);
        syncPrimaryCabinet(targetRoom);
      });
      setUndo(history => history.filter(e => e !== last));
      setStatus('已撤回上一步布置 · 已存本机');
    } catch (error) {
      setStatus(messageOf(error));
    }
  }

  async function adjustQuantity(slotId: string, itemId: string, delta: number) {
    if (!room) return;
    try {
      await commit(current => {
        const container = drawerAt(current, { roomId: room.id, drawerId: slotId });
        const item = container.items.find(i => i.id === itemId);
        if (!item) return false;
        const nextQty = Math.max(1, Math.min(999, (item.quantity ?? 1) + delta));
        if (nextQty === (item.quantity ?? 1)) return false;
        item.quantity = nextQty;
        item.updatedAt = Date.now();
      });
    } catch (error) {
      setStatus(messageOf(error));
    }
  }

  // 处理来自模块总览的一次性意图（搜索直达定位 / 快捷「记一件」）
  const handled = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!home || !room || !activeLayer || !nonce || handled.current === nonce) return;
    handled.current = nonce;
    if (target) {
      locate({ roomId: target.roomId, drawerId: target.drawerId }, target.itemId ?? '', home);
    } else if (create) {
      setArranging(false);
      setDialog({ type: 'item', origin: { roomId: room.id, drawerId: activeLayer.id } });
    }
  }, [home, nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (inspecting && hit) root.current?.querySelector('.storage-item-card.is-hit')?.scrollIntoView({ block: 'nearest' });
  }, [inspecting, hit, activeLayerId, activeBoxId]);

  if (!home || !room || !selectedFurniture || !activeLayer) {
    return <p className="storage-loading" role="status">正在打开我的收纳箱…</p>;
  }

  const results = showSearch && query.trim() ? searchDrawers(home, query) : [];
  const activeSlotId = focusedBox?.id ?? activeLayer.id;
  const activeBreadcrumb = slotPath(room, selectedFurniture, layerIndex, focusedBox);
  const close = () => setDialog(null);

  return <div
    ref={root}
    className={'home-storage' + (inspecting ? ' is-inspecting' : '') + (arranging ? ' is-arranging' : '')}
    onKeyDown={e => {
      if (dialog || (e.target as HTMLElement).closest('input, textarea, select, dialog') || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === 'Escape') {
        if (inspecting) closeInspector();
        else if (placingKind) setPlacingKind(null);
        else if (arranging) setArranging(false);
      }
      if (arranging && e.key.toLowerCase() === 'z' && !e.repeat) void stepBack();
    }}
  >
    {/* ---- 主舞台：85%+ 留白的精致 3D 暖木空间 / 实景照片空间 / Apple 极简家具画廊 ---- */}
    {viewMode === 'gallery' ? (
      <FurnitureGallery
        room={room}
        selectedId={inspecting ? selectedFurniture.id : null}
        onSelect={f => openFurniture(f)}
        onAddFurniture={() => {
          setViewMode('spatial');
          setArranging(true);
          setPlacingKind('bookcase');
          setInspecting(false);
          setStatus('请在地板上点击放置新家具，或在下方更换家具造型');
        }}
      />
    ) : room.kind === 'photo' ? (
      <PhotoRoomView
        room={room}
        selectedId={selectedFurniture.id}
        inspecting={inspecting}
        arranging={arranging}
        placingKind={placingKind}
        onSelectFurniture={id => {
          const f = furnitureList.find(item => item.id === id);
          if (f) openFurniture(f);
        }}
        onPhotoClick={(hx, hy) => {
          if (placingKind) {
            const added = createFurniture(placingKind, 4.5, 3.5, furnitureList.filter(f => f.kind === placingKind).length, hx, hy);
            void changeFurnitureLayout(r => { furnitureOf(r).push(added); }, `已标注「${added.name}」`);
            setSelectedFurnitureId(added.id);
            setPlacingKind(null);
          } else if (selectedFurniture) {
            void changeFurnitureLayout(r => {
              const targetF = furnitureOf(r).find(item => item.id === selectedFurniture.id);
              if (!targetF) return false;
              targetF.hx = hx;
              targetF.hy = hy;
            }, `已调整「${selectedFurniture.name}」光点位置`);
          }
        }}
      />
    ) : (
      <RoomView
        scene={scene}
        room={room}
        selectedId={selectedFurniture.id}
        activeLayerIndex={layerIndex}
        inspecting={inspecting}
        arranging={arranging}
        placingKind={placingKind}
        reducedMotion={reducedMotion}
        onSelectFurniture={(id, idx) => {
          const f = furnitureList.find(item => item.id === id);
          if (f) openFurniture(f, idx);
        }}
        onFloorClick={(x, z) => {
          if (!arranging) return;
          if (placingKind) {
            const added = createFurniture(placingKind, x, z, furnitureList.filter(f => f.kind === placingKind).length);
            void changeFurnitureLayout(r => { furnitureOf(r).push(added); }, `已放置「${added.name}」`);
            setSelectedFurnitureId(added.id);
            setPlacingKind(null);
          } else if (selectedFurniture) {
            void changeFurnitureLayout(r => {
              const targetF = furnitureOf(r).find(item => item.id === selectedFurniture.id);
              if (!targetF) return false;
              if (targetF.x === x && targetF.z === z) return false;
              targetF.x = x;
              targetF.z = z;
            }, `已将「${selectedFurniture.name}」搬到这里`);
          }
        }}
      />
    )}

    {/* ---- 顶部克制悬浮胶囊（渐进式呈现，绝不遮挡空间呼吸感） ---- */}
    <div className="storage-topbar">
      <div className="storage-room-pill hud-glass">
        <span className="storage-room-dot" aria-hidden="true"><Icon name={room.kind === 'photo' ? 'camera' : 'home'} size={16} /></span>
        <div className="storage-room-picker">
          <select className="storage-room-select" aria-label="当前房间" value={room.id} onChange={e => selectRoom(e.target.value)}>
            {home.rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <small>{furnitureList.length} 件家具 · {roomEntryCount(room)} 项</small>
        </div>
        <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm hud-btn--icon" aria-label="新建房间" title="新建 3D / 实景照片房间" onClick={() => setDialog({ type: 'new-room' })}>
          <Icon name="plus" size={16} />
        </button>
        <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm hud-btn--icon" aria-label="房间设置" title="房间设置与旧版导入" onClick={() => setDialog({ type: 'settings' })}>
          <Icon name="more" size={16} />
        </button>
      </div>

      <div className="storage-topbar-right">
        <div className="storage-search hud-glass" ref={searchBox} onBlur={e => {
          if (!e.currentTarget.contains(e.relatedTarget)) setShowSearch(false);
        }}>
          <Icon name="search" size={16} />
          <input
            type="search"
            aria-label="全屋搜索"
            placeholder="搜物品、备注或子盒…"
            value={query}
            onChange={e => { setQuery(e.target.value); setShowSearch(true); }}
            onFocus={() => setShowSearch(true)}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Escape') { setShowSearch(false); e.stopPropagation(); }
              if (showSearch && e.key === 'Enter' && results[0]?.items[0]) {
                e.preventDefault();
                locate({ roomId: results[0].roomId, drawerId: results[0].drawerId }, results[0].items[0].id);
              }
              if (e.key === 'ArrowDown') { e.preventDefault(); searchBox.current?.querySelector('button')?.focus(); }
            }}
          />
          {showSearch && query.trim() && <div className="storage-results hud-glass hud-results">
            {results.flatMap(d => d.items.map(item => (
              <button
                type="button"
                className="hud-row"
                key={`${d.roomId}/${d.drawerId}/${item.id}`}
                onClick={() => locate({ roomId: d.roomId, drawerId: d.drawerId }, item.id)}
              >
                <b>{item.name}{(item.quantity ?? 1) > 1 ? ` ×${item.quantity}` : ''}</b>
                {item.note && <small>{item.note}</small>}
                <small className="storage-result-path">{d.path}</small>
              </button>
            )))}
            {!results.length && <p className="storage-empty">没有找到匹配的物品</p>}
          </div>}
        </div>

        <div className="storage-view-seg hud-glass" role="group" aria-label="视图切换">
          <button type="button" className={viewMode === 'spatial' ? 'is-active' : undefined} aria-pressed={viewMode === 'spatial'} onClick={() => setViewMode('spatial')}>
            <Icon name="cube" size={15} /><span>3D 空间</span>
          </button>
          <button type="button" className={viewMode === 'gallery' ? 'is-active' : undefined} aria-pressed={viewMode === 'gallery'} onClick={() => { setViewMode('gallery'); setArranging(false); setPlacingKind(null); }}>
            <Icon name="gallery" size={15} /><span>家具画廊</span>
          </button>
        </div>

        <button
          type="button"
          className={'storage-pill-btn hud-glass' + (arranging ? ' is-active' : '')}
          aria-pressed={arranging}
          onClick={toggleArrange}
        >
          <Icon name="sliders" size={15} /><span>{arranging ? '完成布置' : '布置'}</span>
        </button>

        <button
          type="button"
          className="storage-pill-btn hud-glass storage-overview-button"
          onClick={() => setDialog({ type: 'overview' })}
        >
          <Icon name="grid" size={15} /><span>清单</span>
        </button>
      </div>
    </div>

    {/* ---- 右侧毛玻璃渐进式收纳抽屉（默认完全收起，点击家具 / 光点 / 画廊卡片才滑出） ---- */}
    {inspecting && <aside className="storage-inspector hud-glass" aria-label="家具收纳详情">
      <div className="storage-inspector-head">
        <div>
          <small className="hud-eyebrow">{room.name} · {kindMeta(selectedFurniture.kind).short} · {furnitureEntryCount(selectedFurniture)} 项</small>
          <h3>{selectedFurniture.name}</h3>
        </div>
        <div className="storage-inspector-actions">
          <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm hud-btn--icon" aria-label="编辑家具" title="编辑家具" onClick={() => setDialog({ type: 'furniture', furnitureId: selectedFurniture.id })}>
            <Icon name="edit" size={16} />
          </button>
          <button ref={closeInspectorBtn} type="button" className="hud-btn hud-btn--ghost hud-btn--sm hud-btn--icon" aria-label="收起抽屉" onClick={closeInspector}>
            <Icon name="close" size={17} />
          </button>
        </div>
      </div>

      {/* 隔层 / 抽屉切换 */}
      <div className="storage-layers" role="group" aria-label="隔层与抽屉">
        {layers.map((d, i) => {
          const count = d.items.length + (d.boxes ?? []).reduce((s, b) => s + b.items.length, 0);
          const active = d.id === activeLayer.id;
          return <button
            key={d.id}
            type="button"
            className={active ? 'is-active' : undefined}
            aria-pressed={active}
            onClick={() => { setActiveLayerId(d.id); setActiveBoxId(null); setHit(''); }}
          >
            <span>{drawerName(layers.length, i, d.name)}</span>
            <small>{count}</small>
          </button>;
        })}
      </div>

      {/* 盒中套盒（嵌套子收纳盒）条 */}
      <div className="storage-subboxes" role="group" aria-label="嵌套子收纳盒">
        <button type="button" className={'subbox-pill' + (!activeBoxId ? ' is-active' : '')} onClick={() => setActiveBoxId(null)}>
          全部本层
        </button>
        {subBoxes.map(box => (
          <button
            key={box.id}
            type="button"
            className={'subbox-pill' + (activeBoxId === box.id ? ' is-active' : '')}
            onClick={() => setActiveBoxId(prev => prev === box.id ? null : box.id)}
          >
            <Icon name="folder" size={13} />
            <span>{box.name}</span>
            <small>{box.items.length}</small>
          </button>
        ))}
        <button
          type="button"
          className="subbox-pill subbox-pill--add"
          onClick={() => setDialog({
            type: 'sub-box',
            furnitureId: selectedFurniture.id,
            layerId: activeLayer.id,
            layerLabel: `${selectedFurniture.name} › ${drawerName(layers.length, layerIndex, activeLayer.name)}`,
          })}
        >
          <Icon name="plus" size={13} />子收纳盒
        </button>
      </div>

      {/* 物品卡片列表 */}
      <div className="storage-inspector-scroll">
        {!focusedBox && (
          <div className="storage-slot-section">
            {activeLayer.items.map(item => (
              <ItemCard
                key={item.id}
                item={item}
                isHit={item.id === hit}
                onOpen={() => setDialog({ type: 'item', origin: { roomId: room.id, drawerId: activeLayer.id }, item })}
                onQty={d => void adjustQuantity(activeLayer.id, item.id, d)}
              />
            ))}
          </div>
        )}

        {(focusedBox ? [focusedBox] : subBoxes).map(box => (
          <div key={box.id} className="storage-nested-group">
            <div className="storage-nested-head">
              <span className="storage-nested-title"><Icon name="folder" size={14} /><b>{box.name}</b><small>{box.items.length} 项</small></span>
              <div className="storage-nested-btns">
                <button type="button" className="nested-mini-btn" onClick={() => setDialog({ type: 'item', origin: { roomId: room.id, drawerId: box.id } })}>
                  + 放入此盒
                </button>
                {box.items.length === 0 && (
                  <button type="button" className="nested-mini-btn is-danger" aria-label={`删除空子盒 ${box.name}`} onClick={() => {
                    void commit(current => {
                      const r = roomById(current, room.id);
                      const f = furnitureOf(r).find(x => x.id === selectedFurniture.id);
                      const l = f?.drawers.find(x => x.id === activeLayer.id);
                      if (!l?.boxes) return false;
                      l.boxes = l.boxes.filter(b => b.id !== box.id);
                    }).then(() => {
                      if (activeBoxId === box.id) setActiveBoxId(null);
                      setStatus(`已移出空子盒「${box.name}」`);
                    });
                  }}>删除</button>
                )}
              </div>
            </div>
            <div className="storage-slot-section">
              {box.items.map(item => (
                <ItemCard
                  key={item.id}
                  item={item}
                  isHit={item.id === hit}
                  onOpen={() => setDialog({ type: 'item', origin: { roomId: room.id, drawerId: box.id }, item })}
                  onQty={d => void adjustQuantity(box.id, item.id, d)}
                />
              ))}
              {!box.items.length && <p className="storage-empty">子收纳盒是空的，点右上角「+ 放入此盒」添加。</p>}
            </div>
          </div>
        ))}

        {!focusedBox && !activeLayer.items.length && !subBoxes.length && (
          <p className="storage-empty">这一层还没有存放物品，点击下方「放入物品」或新建一个「子收纳盒」。</p>
        )}
      </div>

      <div className="storage-inspector-foot">
        <span className="storage-path-caption" title={activeBreadcrumb}>{activeBreadcrumb}</span>
        <button
          type="button"
          className="hud-btn hud-btn--primary hud-btn--sm storage-primary"
          onClick={() => setDialog({ type: 'item', origin: { roomId: room.id, drawerId: activeSlotId } })}
        >
          <Icon name="plus" size={16} />放入物品
        </button>
      </div>
    </aside>}

    {/* ---- 底部克制浮岛：平时只有右下角 3D 镜头微调；进入「布置」才滑出家具布置栏 ---- */}
    {viewMode === 'spatial' && !arranging && !inspecting && room.kind !== 'photo' && (
      <div className="storage-camera-pill hud-glass" aria-label="视角控制">
        <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm hud-btn--icon" aria-label="缩小场景" title="缩小" onClick={() => scene.current?.zoomBy(-1)}><Icon name="minus" size={15} /></button>
        <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm hud-btn--icon" aria-label="放大场景" title="放大" onClick={() => scene.current?.zoomBy(1)}><Icon name="plus" size={15} /></button>
        <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => scene.current?.reset()}><Icon name="focus" size={14} /><span>全景</span></button>
      </div>
    )}

    {arranging && <div className="storage-arrange-dock">
      <div className="storage-arrange-bar hud-glass">
        <div className="storage-arrange-context">
          {placingKind ? (
            <span className="arrange-tip">点场景地板放置「{kindMeta(placingKind).label}」</span>
          ) : (
            <>
              <span className="arrange-tip">已选：<b>{selectedFurniture.name}</b> · 点地板搬移</span>
              {room.kind !== 'photo' && (
                <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => void changeFurnitureLayout(r => {
                  const targetF = furnitureOf(r).find(x => x.id === selectedFurniture.id);
                  if (!targetF) return false;
                  targetF.turn = (targetF.turn + 1) % 4;
                }, `「${selectedFurniture.name}」已旋转 90°`)}>
                  <Icon name="refresh" size={14} />旋转
                </button>
              )}
              <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => {
                const finishes = finishOptions.map(o => o.id);
                const cur = selectedFurniture.finish === 'honey' ? 'oak' : selectedFurniture.finish === 'cherry' ? 'walnut' : selectedFurniture.finish;
                const nextFinish = finishes[(finishes.indexOf(cur) + 1) % finishes.length];
                void changeFurnitureLayout(r => {
                  const targetF = furnitureOf(r).find(x => x.id === selectedFurniture.id);
                  if (!targetF) return false;
                  targetF.finish = nextFinish;
                }, `已切换为${finishOptions.find(o => o.id === nextFinish)?.label}`);
              }}>换木色</button>
              {furnitureList.length > 1 && (
                <button type="button" className="hud-btn hud-btn--danger hud-btn--sm" onClick={() => {
                  const removeId = selectedFurniture.id;
                  const removeName = selectedFurniture.name;
                  void changeFurnitureLayout(r => {
                    const list = furnitureOf(r);
                    if (list.length <= 1) return false;
                    r.furniture = list.filter(x => x.id !== removeId);
                  }, `已移除「${removeName}」`);
                  setSelectedFurnitureId(null);
                }}>
                  <Icon name="trash" size={14} />删除
                </button>
              )}
            </>
          )}
          <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" disabled={!undo.length} onClick={() => void stepBack()}>
            <Icon name="undo" size={14} />撤回
          </button>
        </div>

        <div className="storage-arrange-palette" role="group" aria-label="添置家具">
          {furnitureKinds.map(k => (
            <button
              key={k.kind}
              type="button"
              data-kind={k.kind}
              aria-pressed={placingKind === k.kind}
              onClick={() => setPlacingKind(prev => prev === k.kind ? null : k.kind)}
            >
              <Icon name="plus" size={13} />
              <span>{k.short}</span>
            </button>
          ))}
        </div>
      </div>
    </div>}

    <div className="storage-status" role="status">{status}</div>

    {/* ---- 弹窗集合 ---- */}
    {dialog?.type === 'overview' && <Overview home={home} close={close} locate={(at, id) => locate(at, id)} />}

    {dialog?.type === 'new-room' && <NewRoomDialog close={close} create={async opts => {
      const id = 'room-' + crypto.randomUUID().slice(0, 8);
      const starter = createFurniture('sideboard', 4.6, 2.2, 0, 50, 56);
      starter.name = opts.kind === 'photo' ? '收纳区域 1' : '靠墙五斗柜';
      const created: Room = {
        id,
        name: opts.name,
        kind: opts.kind,
        ...(opts.photo ? { photo: opts.photo } : {}),
        furniture: [starter],
        world: { blocks: [], chest: [5, 2], chestY: 0 },
        cabinet: { id: starter.id, name: starter.name, width: 245, turn: 0, finish: starter.finish, drawers: starter.drawers },
      };
      await commit(current => { current.rooms.push(created); });
      selectRoom(id);
      close();
      setStatus(`已新建房间「${opts.name}」`);
    }} />}

    {dialog?.type === 'furniture' && (() => {
      const targetF = furnitureList.find(f => f.id === dialog.furnitureId);
      if (!targetF) return null;
      return <FurnitureEditor
        furniture={targetF}
        canDelete={furnitureList.length > 1}
        close={close}
        save={async patch => {
          await commit(current => {
            const r = roomById(current, room.id);
            const f = furnitureOf(r).find(x => x.id === targetF.id);
            if (!f) throw new Error('家具已移除。');
            f.name = patch.name;
            f.kind = patch.kind;
            f.finish = patch.finish;
            resizeDrawers(f, patch.count);
            syncPrimaryCabinet(r);
          });
          close();
          setStatus(`已保存「${patch.name}」`);
        }}
        remove={async () => {
          await commit(current => {
            const r = roomById(current, room.id);
            const list = furnitureOf(r);
            if (list.length <= 1) throw new Error('房间至少保留一件家具。');
            r.furniture = list.filter(x => x.id !== targetF.id);
            syncPrimaryCabinet(r);
          });
          setSelectedFurnitureId(null);
          setInspecting(false);
          close();
          setStatus(`已删除「${targetF.name}」`);
        }}
      />;
    })()}

    {dialog?.type === 'sub-box' && <SubBoxDialog
      layerLabel={dialog.layerLabel}
      close={close}
      create={async boxName => {
        const boxId = 'box-' + crypto.randomUUID().slice(0, 8);
        await commit(current => {
          const r = roomById(current, room.id);
          const f = furnitureOf(r).find(x => x.id === dialog.furnitureId);
          const l = f?.drawers.find(x => x.id === dialog.layerId);
          if (!l) throw new Error('隔层不存在，请重新选择。');
          l.boxes = [...(l.boxes ?? []), { id: boxId, name: boxName, items: [] }];
        });
        setActiveBoxId(boxId);
        close();
        setStatus(`已新增子收纳盒「${boxName}」`);
      }}
    />}

    {dialog?.type === 'settings' && <Settings
      room={room}
      canDeleteRoom={home.rooms.length > 1}
      close={close}
      save={async settings => {
        await commit(current => {
          const r = roomById(current, room.id);
          r.name = settings.roomName;
          const primary = furnitureOf(r)[0];
          if (primary) {
            primary.name = settings.cabinetName;
            primary.finish = settings.finish;
            resizeDrawers(primary, settings.count);
          }
          syncPrimaryCabinet(r);
        });
        close();
        setStatus('房间设置已存本机');
      }}
      deleteRoom={async () => {
        let nextId = '';
        await commit(current => {
          if (current.rooms.length <= 1) throw new Error('至少保留一个房间。');
          current.rooms = current.rooms.filter(r => r.id !== room.id);
          nextId = current.rooms[0].id;
        });
        selectRoom(nextId);
        close();
        setStatus('房间已删除');
      }}
      importRoom={async incoming => {
        await commit(current => {
          if (current.rooms.some(r => r.id === incoming.id)) throw new Error('这份独立版记录已经导入过了。');
          current.rooms.push(incoming);
        });
        selectRoom(incoming.id);
        close();
        setStatus('已导入独立版房间与物品');
      }}
    />}

    {dialog?.type === 'item' && <ItemEditor
      home={home}
      origin={dialog.origin}
      item={dialog.item}
      close={close}
      save={async (position, item) => {
        const nextHome = await commit(current => {
          const destination = drawerAt(current, position);
          const old = drawerAt(current, dialog.origin);
          const slot = old.items.findIndex(entry => entry.id === dialog.item?.id);
          if (dialog.item && (slot < 0 || JSON.stringify(old.items[slot]) !== JSON.stringify(dialog.item))) {
            throw new Error('这件物品已更改，请重新打开。');
          }
          if (destination.items.some(existing => existing.id === item.id) && !(destination === old && slot >= 0)) {
            item = { ...item, id: crypto.randomUUID() };
          }
          if (old === destination && slot >= 0) old.items[slot] = item;
          else {
            if (slot >= 0) old.items.splice(slot, 1);
            destination.items.push(item);
          }
        });
        locate(position, item.id, nextHome);
        setStatus(`${item.name} 已放入收纳`);
      }}
      remove={async () => {
        await commit(current => {
          const from = drawerAt(current, dialog.origin);
          const slot = from.items.findIndex(item => item.id === dialog.item?.id);
          if (slot < 0 || JSON.stringify(from.items[slot]) !== JSON.stringify(dialog.item)) {
            throw new Error('这件物品已更改，请重新打开。');
          }
          from.items.splice(slot, 1);
        });
        close();
        setHit('');
        setStatus('物品已移出清单');
      }}
    />}
  </div>;
}

function ItemCard({ item, isHit, onOpen, onQty }: { item: Item; isHit: boolean; onOpen(): void; onQty(delta: number): void }) {
  const qty = item.quantity ?? 1;
  return <div className={'storage-item storage-item-card' + (isHit ? ' is-hit' : '')}>
    <button type="button" className="storage-item-main" onClick={onOpen}>
      <div className="storage-item-media">
        {item.photo ? (
          <img src={item.photo} alt="" className="storage-thumb" decoding="sync" />
        ) : (
          <span className="storage-thumb storage-thumb--letter" aria-hidden="true">{item.name.slice(0, 1)}</span>
        )}
      </div>
      <span className="storage-item-text">
        <b>{item.name}</b>
        {item.note && <small>{item.note}</small>}
      </span>
    </button>
    <div className="storage-qty" aria-label={`${item.name} 数量`}>
      <button type="button" aria-label={`减少 ${item.name} 数量`} disabled={qty <= 1} onClick={() => onQty(-1)}>−</button>
      <span>{qty}</span>
      <button type="button" aria-label={`增加 ${item.name} 数量`} onClick={() => onQty(1)}>+</button>
    </div>
  </div>;
}
