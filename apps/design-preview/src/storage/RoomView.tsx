import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { makeRoomScene } from './roomScene.js';
import type { RoomScene } from './roomScene.js';
import type { Room } from './inventory';
import type { Point, Tool } from './roomLayout';

type Props = {
  scene: RefObject<RoomScene | null>; room: Room; index: number; inspecting: boolean; building: boolean; tool: Tool;
  openDrawer(index: number): void; place(tool: Tool, cell: Point): void;
};

export function RoomView(props: Props) {
  const { scene, room, index, building, inspecting, tool } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const pin = useRef<HTMLButtonElement>(null);
  const latest = useRef(props);
  const [error, setError] = useState(false);
  const [sceneVersion, setSceneVersion] = useState(0);
  useLayoutEffect(() => { latest.current = props; });
  useEffect(() => {
    // Starting on the next frame also avoids allocating a second context in StrictMode.
    const frame = requestAnimationFrame(() => {
      try {
        scene.current = makeRoomScene(canvas.current!, pin.current!, {
          select: i => latest.current.openDrawer(i), edit: (t, point) => latest.current.place(t, point),
          error: () => setError(true),
        });
        setSceneVersion(v => v + 1);
      } catch { setError(true); }
    });
    return () => { cancelAnimationFrame(frame); scene.current?.dispose(); scene.current = null; };
  }, [scene]);
  useLayoutEffect(() => {
    scene.current?.tool(tool);
    scene.current?.show({ cab: { ...room.cabinet, bays: room.cabinet.drawers.length }, world: room.world,
      items: room.cabinet.drawers.flatMap((drawer, bay) => drawer.items.length ? [{ bay }] : []) }, index, building, inspecting);
  }, [scene, room, sceneVersion, index, building, inspecting, tool]);
  useLayoutEffect(() => {
    if (inspecting) scene.current?.face();
    else scene.current?.back();
  }, [scene, sceneVersion, inspecting, index, room.id, room.world, room.cabinet.turn]);
  return <div className="storage-stage hud-stage">
    <canvas ref={canvas} tabIndex={0} aria-label={room.name + '建造场景，点地面摆放物件，拖动旋转视角'} />
    <button ref={pin} hidden className="storage-pin" onClick={() => props.openDrawer(index)}>{room.cabinet.name} · 打开</button>
    {error && <p className="storage-graphics-note" role="status">3D 场景暂时无法显示。可以通过「全屋总览」打开抽屉，存放或查找物品。</p>}
  </div>;
}
