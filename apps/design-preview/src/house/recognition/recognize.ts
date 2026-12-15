import type { FloorPlan, Opening, XY } from '../floorPlan';
import { planIssue } from '../floorPlan';
import { rounded, wallLayout } from '../walls';
import { binarize, deskewAngle, rotatedSize, rotateMask, type Raster, type Sensitivity } from './raster';
import { traceLines } from './lines';
import { faces } from './rooms';

export type ScanInput = {
  image: Raster;
  source: Pick<FloorPlan, 'width' | 'height' | 'scale' | 'ceiling' | 'thickness'>;
  preset: Sensitivity;
  straighten: boolean;
};
export type Candidate = {
  plan: FloorPlan;
  rotation: number;
  uncertain: string[];
  skipped: number;
};
export function openingDefaults(kind: Opening['kind'], ceiling: number) {
  const sill = kind === 'door' ? 0 : 0.85;
  return { kind, sill, height: rounded(Math.min(ceiling - sill, kind === 'door' ? 2.1 : 1.4)) };
}

// The scanner never receives a saved plan or image URL. Return a temporary
// geometric draft with ordinary P1 fields and a separate, non-persisted report.
export function recognize({ image, source, preset, straighten }: ScanInput): Candidate {
  const { scale, ceiling } = source;
  if (!Number.isFinite(scale) || scale <= 0 || Math.max(source.width, source.height) * scale > 300)
    throw new Error('请先核对图纸比例。');
  const original = binarize(image, preset);
  const rotation = straighten ? deskewAngle(original) : 0;
  const mask = rotateMask(original, rotation);
  const { width, height } = rotatedSize(source.width, source.height, rotation);
  const sx = width / mask.width,
    sy = height / mask.height;
  const metre = 2 / ((sx + sy) * scale);
  if (metre < 8) throw new Error('每米的像素太少，请放大图纸、裁去空白或核对实测长度。');
  const { xs, ys, typical } = traceLines(mask, metre, preset);
  if (xs.length > 80 || ys.length > 80) throw new Error('墙线过于密集，请裁去标注或改用「粗墙优先」。');
  const result = faces(xs, ys, metre);
  if (result.rings.length > 64) throw new Error('候选区域过多，请裁去多余图纸或改用「粗墙优先」。');
  const estimate = typical / metre;
  const plan: FloorPlan = {
    width,
    height,
    scale,
    ceiling,
    rooms: [],
    openings: [],
    thickness: source.thickness ?? (estimate >= 0.06 && estimate <= 0.38 ? +estimate.toFixed(3) : 0.12),
  };
  let skipped = result.skipped;
  for (const ring of result.rings) {
    const points = ring.points.map(([x, y]): XY => [rounded(x * sx), rounded(y * sy)]);
    const id = crypto.randomUUID();
    const room = { id, name: '房间 ' + (plan.rooms.length + 1), points };
    // Keep larger outlines when independent nested loops (e.g. a dining table)
    // describe an overlapping region. No invalid draft can reach the editor.
    if (plan.rooms.length >= 32 || planIssue({ ...plan, rooms: [...plan.rooms, room] })) skipped++;
    else plan.rooms.push(room);
  }
  if (!plan.rooms.length)
    throw new Error('没有找到闭合房间。请核对标尺，换用清晰的正视图，或沿墙线手工描绘。');
  const uncertain: string[] = [];
  for (const wall of wallLayout(plan).walls) {
    const vertical = wall.a[0] === wall.b[0];
    const axis = vertical ? 1 : 0;
    const fixed = vertical ? 0 : 1;
    const line = (vertical ? xs : ys).find(
      (l) => Math.abs(l.at * (vertical ? sx : sy) * scale - wall.a[fixed]) < 0.00001,
    );
    if (!line) continue;
    const side = wall.sides[0];
    const direction = Math.sign(wall.b[axis] - wall.a[axis]);
    for (const gap of line.gaps) {
      const a = gap.start * (vertical ? sy : sx) * scale;
      const b = gap.end * (vertical ? sy : sx) * scale;
      const mid = ((a + b) * 0.5 - wall.a[axis]) * direction;
      if (mid < 0 || mid >= wall.length) continue;
      // Do not place openings across wall junctions or through a corner.
      const from = mid - (b - a) / 2;
      const span = rounded(b - a);
      if (from < 0.05 - 1e-6 || from + span > wall.length - 0.05 + 1e-6 || plan.openings!.length >= 128) {
        skipped++;
        continue;
      }
      const exterior = wall.sides.length === 1;
      const windowLines = gap.rails >= (exterior ? 1 : 2);
      const kind = !gap.swing && (windowLines || (span > 1.45 && exterior)) ? 'window' : 'door';
      const feature: Opening = {
        ...openingDefaults(kind, ceiling),
        id: crypto.randomUUID(),
        roomId: side.roomId,
        edge: side.edge,
        offset: rounded(side.start + from),
        width: span,
      };
      plan.openings!.push(feature);
      if (!gap.swing && (gap.rails === 1 || (!windowLines && (exterior || span < 0.62 || span > 1.4))))
        uncertain.push(feature.id);
    }
  }
  if (planIssue(plan)) throw new Error('部分墙线或洞口有冲突，请调整识别方式或手工描墙。');
  return { plan, rotation, uncertain, skipped };
}
