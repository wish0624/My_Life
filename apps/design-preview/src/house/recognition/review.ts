import { hasVisibleText } from '../../names';
import { planIssue, type FloorPlan, type Opening } from '../floorPlan';
import { withoutRoom } from '../walls';
import { openingDefaults } from './recognize';

export type Edits = {
  names: Record<string, string>;
  excluded: Set<string>;
  openings: Record<string, Opening['kind'] | 'skip'>;
};
export function cleanEdits(): Edits {
  return { names: {}, excluded: new Set(), openings: {} };
}

// Keep the recognition immutable. Removing an owner can reassign a shared
// doorway to its neighbour, even with the opposite edge direction.
export function editedDraft(original: FloorPlan, edits: Edits) {
  const overlay = {
    ...original,
    rooms: original.rooms.map((r) => ({ ...r, name: (edits.names[r.id] ?? r.name).trim() })),
    openings: (original.openings ?? []).flatMap((o) => {
      const kind = edits.openings[o.id];
      if (kind === 'skip') return [];
      return kind ? [{ ...o, ...openingDefaults(kind, original.ceiling) }] : [o];
    }),
  };
  let plan: FloorPlan = overlay;
  for (const room of overlay.rooms) if (edits.excluded.has(room.id)) plan = withoutRoom(plan, room);
  const issue = !plan.rooms.length
    ? '请至少保留一个房间。'
    : plan.rooms.some((r) => !hasVisibleText(r.name))
      ? '请填写已选房间的名称。'
      : planIssue(plan);
  return { overlay, plan, issue };
}
