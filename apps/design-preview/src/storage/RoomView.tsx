import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { furnitureEntryCount, furnitureOf } from './inventory';
import type { FurnitureKind, Room } from './inventory';
import type { AnchorProjection, StudioScene } from './studioScene';

type Props = {
  scene: RefObject<StudioScene | null>;
  room: Room;
  selectedId: string | null;
  activeLayerIndex: number;
  inspecting: boolean;
  arranging: boolean;
  placingKind: FurnitureKind | null;
  reducedMotion: boolean;
  onSelectFurniture(id: string, layerIndex?: number): void;
  onFloorClick(x: number, z: number, id?: string): void;
  onFallback(): void;
};

export function RoomView(props: Props) {
  const { scene, room, selectedId, activeLayerIndex, inspecting, arranging, placingKind, reducedMotion } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const pinEls = useRef(new Map<string, HTMLButtonElement>());
  const latest = useRef(props);
  const [error, setError] = useState(false);
  const [sceneVersion, setSceneVersion] = useState(0);
  const list = furnitureOf(room);
  const focus = inspecting ? list.find(f => f.id === selectedId) : undefined;

  useLayoutEffect(() => { latest.current = props; });

  useEffect(() => {
    let cancelled = false;
    const element = canvas.current!;
    // A mobile browser can reclaim a WebGL context while tabs are backgrounded.
    const lost = () => { if (!cancelled) setError(true); };
    element.addEventListener('webglcontextlost', lost);
    const frame = requestAnimationFrame(async () => {
      try {
        const { makeStudioScene } = await import('./studioScene');
        if (cancelled) return;
        scene.current = makeStudioScene(canvas.current!, {
          onSelectFurniture: (id, layerIndex) => latest.current.onSelectFurniture(id, layerIndex),
          onFloorClick: (x, z, id) => latest.current.onFloorClick(x, z, id),
          onProject: (anchors: AnchorProjection[]) => {
            const width = canvas.current!.clientWidth;
            const narrow = width <= 540;
            for (const a of anchors) {
              const el = pinEls.current.get(a.id);
              if (!el) continue;
              el.hidden = !a.visible;
              if (a.visible) {
                const dropLabel = narrow && anchors.some(p => p.visible && p.id !== a.id &&
                  p.y < a.y && a.y - p.y < 52 && Math.abs(p.x - a.x) < 98);
                el.dataset.low = String(a.y < (narrow ? 146 : 98) || (dropLabel && latest.current.arranging));
                el.dataset.side = a.x < 78 ? 'left' : a.x > width - 78 ? 'right' : '';
                el.style.transform = `translate3d(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
              }
            }
          },
          onError: () => setError(true),
        });
        setSceneVersion(v => v + 1);
      } catch {
        setError(true);
      }
    });
    return () => {
      cancelled = true;
      element.removeEventListener('webglcontextlost', lost);
      cancelAnimationFrame(frame);
      scene.current?.dispose();
      scene.current = null;
    };
  }, [scene]);

  useEffect(() => {
    if (error) latest.current.onFallback();
  }, [error]);
  useLayoutEffect(() => {
    scene.current?.sync({
      furniture: list,
      selectedId,
      activeLayerIndex,
      inspecting,
      arranging,
      placingKind,
      reducedMotion,
    });
  }, [scene, sceneVersion, list, selectedId, activeLayerIndex, inspecting, arranging, placingKind, reducedMotion]);

  useLayoutEffect(() => {
    if (inspecting && selectedId) scene.current?.focusFurniture(selectedId);
    else scene.current?.unfocus();
  }, [scene, sceneVersion, inspecting, selectedId, room.id, focus?.x, focus?.z, focus?.turn, focus?.kind]);

  return <div className="storage-stage hud-stage">
    <canvas ref={canvas} tabIndex={0} aria-label={`${room.name}立体空间，点击家具或光点查看收纳，拖动旋转视角`} />
    <div className="storage-hotspots" aria-label="空间家具热点">
      {list.map(f => {
        const count = furnitureEntryCount(f);
        const active = selectedId === f.id && (inspecting || arranging);
        return <button
          key={f.id}
          type="button"
          hidden
          ref={el => { if (el) pinEls.current.set(f.id, el); else pinEls.current.delete(f.id); }}
          className={'storage-hotspot' + (active ? ' is-active' : '')}
          aria-label={f.name + ' · ' + count + ' 项'}
          aria-pressed={active}
          onPointerDown={e => { if (arranging && !placingKind) scene.current?.grab(f.id, e.nativeEvent); }}
          onClick={() => props.onSelectFurniture(f.id)}
        >
          <span className="storage-hotspot-orb" aria-hidden="true" />
          <span className="storage-hotspot-pill">
            <b>{f.name}</b>
            <small>{count} 项</small>
          </span>
        </button>;
      })}
    </div>
    {error && <p className="storage-graphics-note" role="status">正在切换到家具画廊…</p>}
  </div>;
}
