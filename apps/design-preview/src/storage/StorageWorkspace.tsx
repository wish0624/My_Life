import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components';
import { hosted } from '../cloud';
import { allDrawers, createFurniture, drawerAt, locateSlot, maxQuantity, resizeDrawers, roomById } from './inventory';
import type { Furniture, FurnitureKind, Item, Position, Room, SubBox } from './inventory';
import {
  dateKey, findFurniture, organize, removeBox, removeFurniture, removeRoom, restore, saveBox, saveItem, unchanged,
} from './operations';
import { nextPin, positionFurniture, positionPin } from './layout';
import { useHome } from './useHome';
import { FurnitureGallery } from './FurnitureGallery';
import { BoxEditor, ItemEditor, messageOf } from './InventoryDialogs';
import { FurnitureEditor, RoomEditor } from './SetupDialogs';
import type { RoomSettings } from './SetupDialogs';
import { BackupDialog, RecycleDialog } from './ArchiveDialogs';
import { CollectionDialog } from './CollectionDialog';
import { Inspector } from './Inspector';
import { ArrangeDock, StorageTools } from './StorageTools';
import { PhotoRoomView } from './PhotoRoomView';
import { RoomView } from './RoomView';
import type { StudioScene } from './studioScene';
import './storage.css';

const Lakehouse = lazy(() => import('../house/Lakehouse'));

type Dialog =
  | { type: 'room'; original?: Room }
  | { type: 'collection'; dueOnly?: boolean }
  | { type: 'backup' | 'recycle' }
  | { type: 'furniture'; original?: Furniture; room: Room }
  | { type: 'box'; parent: Position; original?: SubBox }
  | { type: 'item'; origin: Position; original?: Item };

export type StorageTarget = Position & { itemId?: string };
type Props = { tour?: boolean; target?: StorageTarget; create?: boolean; nonce?: number; reducedMotion: boolean };

export default function StorageWorkspace({ tour, target, create, nonce, reducedMotion }: Props) {
  const { home, failure, status, setStatus, sync, commit, step, canUndo, canRedo } = useHome();
  const [roomId, setRoomId] = useState('study');
  const [gallery, setGallery] = useState(false);
  const [inspector, setInspector] = useState<StorageTarget>();
  const [activeId, setActiveId] = useState<string>();
  const [arranging, setArranging] = useState(false);
  const [placing, setPlacing] = useState<FurnitureKind | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [removed, setRemoved] = useState<string[]>([]);
  // Refresh reminders after local midnight, including when resuming a suspended tab.
  const [, setDay] = useState(() => dateKey());
  useEffect(() => {
    const updateDay = () => setDay(dateKey());
    const timer = window.setInterval(updateDay, 60000);
    document.addEventListener('visibilitychange', updateDay);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', updateDay);
    };
  }, []);
  const scene = useRef<StudioScene | null>(null);
  const handled = useRef<number | undefined>(undefined);
  const room = home?.rooms.find(r => r.id === roomId) ?? home?.rooms[0];
  const location = useMemo(() => home && inspector ? locateSlot(home, inspector) : null, [home, inspector]);
  const selected = location?.furniture ?? room?.furniture.find(f => f.id === activeId) ?? room?.furniture[0];
  const close = () => setDialog(null);

  function selectRoom(id: string) {
    setRoomId(id); setActiveId(undefined); setInspector(undefined); setPlacing(null);
    setArranging(false); setStatus(''); scene.current?.reset();
  }

  function locate(at: Position, itemId?: string, latest = home) {
    if (!latest) return;
    const resolved = locateSlot(latest, at);
    if (!resolved || (itemId && !drawerAt(latest, at).items.some(item => item.id === itemId))) {
      setStatus('记录已移动或删除，请重新搜索。');
      return;
    }
    close();
    setRoomId(at.roomId); setActiveId(resolved.furniture.id); setArranging(false); setPlacing(null);
    setInspector({ roomId: at.roomId, drawerId: at.drawerId, itemId }); setStatus('');
  }
  async function enableCloset() {
    const latest = await commit(current => {
      if (current.rooms.some(r => r.furniture.some(f => f.id === 'closet'))) return false;
      const bedroom = current.rooms.find(r => r.name === '卧室');
      if (bedroom) throw new Error('已有同名卧室。请先在收纳箱中更改房间名称。');
      if (current.trash.some(t => (t.kind === 'furniture' && t.value.id === 'closet') ||
          (t.kind === 'room' && t.value.furniture.some(f => f.id === 'closet'))))
        throw new Error('衣柜已在回收站，可在收纳箱中恢复。');
      const wardrobe = createFurniture('bookcase', 4.2, .62);
      wardrobe.id = 'closet'; wardrobe.name = '卧室衣柜';
      wardrobe.drawers.forEach((d, i) => { d.name = ['顶层储物', '挂衣区', '底层收纳'][i]; });
      current.rooms.push({ id: crypto.randomUUID(), name: '卧室', kind: '3d', furniture: [wardrobe],
        world: { blocks: [], chest: [4, 1], chestY: 0 } });
    });
    const at = allDrawers(latest).find(d => d.furnitureId === 'closet');
    if (at) locate(at, undefined, latest);
  }

  function openFurniture(id: string, index = 0) {
    if (!room) return;
    const f = room.furniture.find(f => f.id === id);
    if (!f) return;
    if (arranging) { setActiveId(id); setPlacing(null); setStatus(''); }
    else locate({ roomId: room.id, drawerId: (f.drawers[index] ?? f.drawers[0]).id });
  }
  function enterArrangement(on: boolean) {
    setArranging(on); setPlacing(null); setInspector(undefined); setGallery(false); setStatus('');
  }

  useEffect(() => {
    if (!home || !room || !nonce || handled.current === nonce) return;
    handled.current = nonce;
    if (target) locate(target, target.itemId, home);
    else if (create) {
      const slot = allDrawers(home).find(d => d.roomId === room.id) ?? allDrawers(home)[0];
      if (slot) setDialog({ type: 'item', origin: { roomId: slot.roomId, drawerId: slot.drawerId } });
      else setDialog({ type: 'furniture', room });
    }
  }, [home, nonce]); // Consume each router intent once after data loads.

  useEffect(() => {
    if (!removed.length) return;
    const timer = window.setTimeout(() => setRemoved([]), 8000);
    return () => window.clearTimeout(timer);
  }, [removed]);

  const report = (error: unknown) => setStatus(messageOf(error));
  function deleted(ids: string[]) {
    close(); setRemoved(ids); setStatus('');
  }

  async function saveRoom(settings: RoomSettings, original?: Room) {
    const { name, kind, photo, primary, starter } = settings;
    const id = original?.id ?? crypto.randomUUID();
    await commit(current => {
      if (current.rooms.some(r => r.id !== id && r.name === name)) throw new Error('已有同名房间，请换一个名称。');
      if (!original) {
        const furniture = starter ? [createFurniture(starter, 4.2, starter === 'pegboard' ? .16 : 1.3)] : [];
        current.rooms.push({ id, name, kind, photo, furniture, world: { blocks: [], chest: [4, 1], chestY: 0 } });
        return;
      }
      const next = roomById(current, id);
      unchanged(original, next);
      Object.assign(next, { name, kind, photo });
      const first = next.furniture[0];
      if (primary && first) {
        first.name = primary.name; first.finish = primary.finish;
        resizeDrawers(first, primary.count);
      }
      if (kind === 'photo' && original.kind !== kind) {
        const placed: Furniture[] = [];
        for (const f of next.furniture) {
          try { positionPin(f, placed, f.hx ?? 50, f.hy ?? 55); }
          catch { Object.assign(f, nextPin(placed)); }
          placed.push(f);
        }
      } else if (kind === '3d' && original.kind !== kind) {
        const placed: Furniture[] = [];
        for (const f of next.furniture) { positionFurniture(f, placed, true); placed.push(f); }
      }
    });
    selectRoom(id); close();
    if (!original) setGallery(false);
    setStatus(original ? '房间设置已保存' : '已创建「' + name + '」');
  }

  function editFurniture(f?: Furniture) {
    if (room) setDialog({ type: 'furniture', original: f, room });
  }

  async function updateFurniture(roomId: string, proposed: Furniture, previous?: Furniture, nearest = false) {
    const next = await commit(current => {
      const r = roomById(current, roomId);
      const list = r.furniture;
      if (previous) unchanged(previous, findFurniture(current, roomId, previous.id));
      const f = structuredClone(proposed);
      if (r.kind === 'photo') {
        positionPin(f, list, f.hx ?? 50, f.hy ?? 55);
      } else {
        positionFurniture(f, list, nearest);
      }
      if (previous) list[list.findIndex(old => old.id === previous.id)] = f;
      else list.push(f);
    }, 'layout');
    setRoomId(roomId); setActiveId(proposed.id); setPlacing(null); close();
    if (inspector && !locateSlot(next, inspector)) {
      setInspector({ roomId, drawerId: proposed.drawers[0].id });
    }
    setStatus((previous ? '布置已更新' : '已添置「' + proposed.name + '」') + (hosted ? ' · 已同步' : ''));
    return next;
  }

  async function deleteFurniture(roomId: string, f: Furniture) {
    const ids: string[] = [];
    await commit(current => {
      unchanged(f, findFurniture(current, roomId, f.id));
      ids.push(removeFurniture(current, roomId, f.id));
    }, 'layout');
    setActiveId(undefined); setInspector(undefined); deleted(ids);
  }

  function position(x: number, z: number, id?: string) {
    if (!room || !arranging) return;
    const original = id ? room.furniture.find(f => f.id === id) : placing ? undefined : selected;
    const photo = room.kind === 'photo';
    const f = original ? { ...original } : placing ?
      createFurniture(placing, 4.2, 3.5, room.furniture.filter(f => f.kind === placing).length) : undefined;
    if (!f) return;
    if (photo) { f.hx = x; f.hy = z; }
    else { f.x = x; f.z = z; }
    void updateFurniture(room.id, f, original).catch(report);
  }

  // Focus leaves a history button when it becomes disabled. Shortcuts must still work from the canvas or body.
  useEffect(() => {
    if (!arranging && !location) return;
    function keydown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.altKey || dialog || document.querySelector('dialog[open]') ||
          (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]'))) return;
      if (e.key === 'Escape') {
        if (location) setInspector(undefined);
        else if (placing) setPlacing(null);
        else if (arranging) enterArrangement(false);
      }
      if (arranging && (e.ctrlKey || e.metaKey) && !e.repeat) {
        const key = e.key.toLowerCase();
        if (key !== 'z' && key !== 'y') return;
        e.preventDefault();
        const redo = key === 'y' || e.shiftKey;
        if (redo ? canRedo : canUndo) {
          setRemoved([]); setPlacing(null);
          void step(redo ? 'redo' : 'undo');
        }
      }
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  });

  if (!home || !room) return failure ? <div role="alert" className="storage-loading"><p>{failure}</p>
    <button className="hud-btn" onClick={() => void sync()}>重新读取</button></div> :
    <p className="storage-loading" role="status">正在打开我的收纳箱…</p>;

  const selectedId = (location || arranging) && !placing ? selected?.id ?? null : null;
  const views = { room, selectedId, arranging, inspecting: !!location, placingKind: placing, onSelectFurniture: openFurniture };

  return <div className={'home-storage' + (location ? ' is-inspecting' : '') + (arranging ? ' is-arranging' : '')}>
    {tour ? <Suspense fallback={<p className="storage-loading" role="status">正在打开湖畔居…</p>}>
      <Lakehouse home={home}
        box={location?.box?.id ?? ''} hit={inspector?.itemId ?? ''} reduced={reducedMotion}
        current={location?.furniture.id} layer={location?.layerIndex ?? 0}
        locate={locate} close={() => setInspector(undefined)} list={() => setDialog({ type: 'collection' })}
        enableCloset={enableCloset} />
    </Suspense> : gallery ? <FurnitureGallery room={room} selectedId={selectedId} onSelect={f => openFurniture(f.id)} onAddFurniture={() => editFurniture()} /> :
      room.kind === 'photo' ? <PhotoRoomView {...views} onPhotoClick={position} /> :
      <RoomView {...views} scene={scene} activeLayerIndex={location?.layerIndex ?? 0} reducedMotion={reducedMotion}
        onFloorClick={position} onFallback={() => { setGallery(true); setArranging(false); setStatus('3D 暂不可用，已打开家具画廊。'); }} />}
    {!tour && <StorageTools home={home} room={room} gallery={gallery} arranging={arranging} selectRoom={selectRoom}
      settings={() => setDialog({ type: 'room', original: room })} createRoom={() => setDialog({ type: 'room' })}
      locate={locate} view={next => { setGallery(next); setArranging(false); setPlacing(null); setInspector(undefined); }}
      arrange={() => enterArrangement(!arranging)} overview={dueOnly => setDialog({ type: 'collection', dueOnly })} />}

    {location && <Inspector location={location} hit={inspector?.itemId ?? ''} go={locate} close={() => setInspector(undefined)}
      editFurniture={() => editFurniture(location.furniture)}
      editBox={(parent, original) => setDialog({ type: 'box', parent, original })}
      editItem={(origin, original) => setDialog({ type: 'item', origin, original })}
      quantity={(at, id, delta) => void commit(current => {
        const item = drawerAt(current, at).items.find(row => row.id === id);
        if (!item) throw new Error('这件物品已移动或删除。');
        const quantity = (item.quantity ?? 1) + delta;
        if (quantity < 1 || quantity > maxQuantity) return false;
        item.quantity = quantity; item.updatedAt = Date.now();
      }).catch(report)} />}

    {!tour && !room.furniture.length && !arranging && !gallery && <div className="storage-first">
      <p>房间还是空的</p><button className="hud-btn hud-btn--primary" onClick={() => editFurniture()}>添置第一件家具</button>
    </div>}
    {!tour && !gallery && !arranging && !location && room.kind !== 'photo' && <div className="storage-camera-pill hud-glass" role="group" aria-label="视角控制">
      {!hosted && <a className="hud-btn hud-btn--ghost" href="#home" aria-label="参观样板间"><Icon name="home" size={16} />样板间</a>}
      <button type="button" className="hud-btn hud-btn--ghost hud-btn--icon" aria-label="缩小场景" onClick={() => scene.current?.zoomBy(-1)}><Icon name="minus" size={16} /></button>
      <button type="button" className="hud-btn hud-btn--ghost hud-btn--icon" aria-label="放大场景" onClick={() => scene.current?.zoomBy(1)}><Icon name="plus" size={16} /></button>
      <button type="button" className="hud-btn hud-btn--ghost" onClick={() => scene.current?.reset()}><Icon name="focus" size={15} /><span>全景</span></button>
    </div>}

    {arranging && <ArrangeDock photo={room.kind === 'photo'} selected={selected} placing={placing} setPlacing={setPlacing}
      edit={() => editFurniture(selected)}
      rotate={() => {
        if (!selected) return;
        const patch = selected.kind === 'pegboard' ? { x: selected.z, z: selected.x } : { turn: (selected.turn + 1) % 4 };
        void updateFurniture(room.id, { ...selected, ...patch }, selected).catch(report);
      }}
      recolor={finish => { if (selected) void updateFurniture(room.id, { ...selected, finish }, selected).catch(report); }}
      remove={() => { if (selected) void deleteFurniture(room.id, selected).catch(report); }}
      undo={canUndo ? () => { setRemoved([]); void step('undo'); } : undefined}
      redo={canRedo ? () => { setRemoved([]); void step('redo'); } : undefined} />}
    <div className="storage-status" role="status">{failure || status}</div>
    {!!removed.length && <div className="storage-undo hud-glass" role="status">已移到回收站
      <button type="button" className="hud-btn" onClick={() => {
        void commit(current => { removed.forEach(id => restore(current, id)); }).then(() => { setRemoved([]); setStatus('已恢复'); }).catch(report);
      }}>撤销</button>
    </div>}

    {dialog?.type === 'room' && <RoomEditor room={dialog.original} canDelete={home.rooms.length > 1} close={close}
      backups={() => setDialog({ type: 'backup' })} trash={() => setDialog({ type: 'recycle' })}
      save={value => saveRoom(value, dialog.original)}
      remove={async () => {
        const ids: string[] = [];
        const latest = await commit(current => {
          const id = dialog.original!.id;
          unchanged(dialog.original, roomById(current, id));
          ids.push(removeRoom(current, id));
        });
        selectRoom(latest.rooms[0].id); deleted(ids);
      }}
      importRoom={async incoming => {
        await commit(current => {
          if (current.rooms.some(r => r.id === incoming.id) || current.trash.some(t => t.kind === 'room' && t.value.id === incoming.id)) {
            throw new Error('这间房已经导入过了，请检查房间列表和回收站。');
          }
          current.rooms.push(incoming);
        });
        selectRoom(incoming.id); close(); setStatus('旧版房间已导入');
      }} />}
    {dialog?.type === 'furniture' && <FurnitureEditor room={dialog.room} furniture={dialog.original} precise={arranging} close={close}
      save={async (value, automatic) => {
        const latest = await updateFurniture(dialog.room.id, value, dialog.original, automatic);
        if (!dialog.original && !arranging) locate({ roomId: dialog.room.id, drawerId: value.drawers[0].id }, undefined, latest);
      }}
      remove={() => deleteFurniture(dialog.room.id, dialog.original!)} />}
    {dialog?.type === 'box' && <BoxEditor home={home} parent={dialog.parent} box={dialog.original} close={close}
      save={async (at, name) => {
        let id = '';
        const latest = await commit(current => {
          id = saveBox(current, at, name, dialog.original && { roomId: dialog.parent.roomId, drawerId: dialog.original.id }, dialog.original);
        });
        locate({ roomId: at.roomId, drawerId: id }, undefined, latest);
      }}
      remove={async () => {
        const ids: string[] = [];
        const latest = await commit(current => {
          const at = { roomId: dialog.parent.roomId, drawerId: dialog.original!.id };
          unchanged(dialog.original, locateSlot(current, at)?.box);
          ids.push(removeBox(current, at));
        });
        locate(dialog.parent, undefined, latest); deleted(ids);
      }} />}
    {dialog?.type === 'item' && <ItemEditor home={home} origin={dialog.origin} item={dialog.original} close={close}
      save={async (at, value) => {
        const latest = await commit(current => saveItem(current, at, value, dialog.origin, dialog.original));
        locate(at, value.id, latest);
      }}
      remove={async () => {
        let ids: string[] = [];
        await commit(current => { ids = organize(current, [{ item: dialog.original!, drawerId: dialog.origin.drawerId }], { kind: 'delete' }); });
        deleted(ids);
      }} />}
    {dialog?.type === 'collection' && <CollectionDialog home={home} dueOnly={dialog.dueOnly} close={close} locate={locate}
      apply={async (selection, action) => {
        let ids: string[] = [];
        const latest = await commit(current => { ids = organize(current, selection, action); });
        close();
        if (action.kind === 'delete') deleted(ids);
        else {
          if (action.kind === 'move') locate(action.target, selection[0].item.id, latest);
          setStatus('已整理 ' + selection.length + ' 项物品');
        }
      }} />}
    {dialog?.type === 'backup' && <BackupDialog home={home} close={close} replace={async (data, expected) => {
      const latest = await commit(current => {
        if (current.revision !== expected) throw new Error('恢复预览后有新记录，请重新选择备份。');
        current.rooms = structuredClone(data.rooms); current.trash = structuredClone(data.trash);
      }, 'restore');
      setRemoved([]); selectRoom(latest.rooms[0].id); close(); setStatus('已恢复备份');
    }} />}
    {dialog?.type === 'recycle' && <RecycleDialog home={home} close={close}
      recover={async (entry, destination) => {
        await commit(current => restore(current, entry.id, destination));
        if (entry.kind === 'room') selectRoom(entry.value.id);
        setRemoved([]); close(); setStatus('已恢复「' + entry.value.name + '」');
      }}
      purge={async entry => {
        await commit(current => { current.trash = current.trash.filter(t => t.id !== entry.id); });
        setRemoved([]);
      }} />}
  </div>;
}
