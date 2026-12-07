import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { furnitureEntryCount, furnitureOf } from './inventory';
import type { FurnitureKind, Room } from './inventory';
import { makeStudioScene } from './studioScene';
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
  onFloorClick(x: number, z: number): void;
};

export function RoomView(props: Props) {
  const { scene, room, selectedId, activeLayerIndex, inspecting, arranging, placingKind, reducedMotion } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const pinEls = useRef(new Map<string, HTMLButtonElement>());
  const latest = useRef(props);
  const [error, setError] = useState(false);
  const [sceneVersion, setSceneVersion] = useState(0);
  const list = furnitureOf(room);

  useLayoutEffect(() => { latest.current = props; });

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        scene.current = makeStudioScene(canvas.current!, {
          onSelectFurniture: (id, layerIndex) => latest.current.onSelectFurniture(id, layerIndex),
          onFloorClick: (x, z) => latest.current.onFloorClick(x, z),
          onProject: (anchors: AnchorProjection[]) => {
            for (const a of anchors) {
              const el = pinEls.current.get(a.id);
              if (!el) continue;
              el.hidden = !a.visible;
              if (a.visible) {
                el.style.transform = `translate3d(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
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
      cancelAnimationFrame(frame);
      scene.current?.dispose();
      scene.current = null;
    };
  }, [scene]);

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
  }, [scene, sceneVersion, inspecting, selectedId, room.id]);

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
          aria-pressed={active}
          onClick={() => props.onSelectFurniture(f.id)}
        >
          <span className="storage-hotspot-orb" aria-hidden="true" />
          <span className="storage-hotspot-pill">
            <b>{f.name}</b>
            <small>{count} 件</small>
          </span>
        </button>;
      })}
    </div>
    {error && <p className="storage-graphics-note" role="status">3D 空间暂时无法渲染。你可以切换到右上角「家具画廊」继续优雅管理所有物品。</p>}
  </div>;
}
