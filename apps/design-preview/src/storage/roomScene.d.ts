import type { Cabinet, Room } from './inventory';
import type { Point, Tool } from './roomLayout';

export type SceneModel = {
  cab: Pick<Cabinet, 'width' | 'turn' | 'finish'> & { bays: number };
  world: Room['world'];
  items: { bay: number }[];
};
export type RoomScene = {
  show(model: SceneModel, index: number, building: boolean, inspecting: boolean): void;
  tool(tool: Tool): void;
  zoomBy(direction: number): void;
  reset(): void;
  face(): void;
  back(): void;
  dispose(): void;
};
export function makeRoomScene(canvas: HTMLCanvasElement, pin: HTMLButtonElement, callbacks: {
  select(index: number): void; edit(tool: Tool, cell: Point): void; error(): void;
}): RoomScene;
