import type { Mask, Sensitivity } from './raster';

type Run = { start: number; end: number };
type Stroke = Run & { weight: number };
export type Gap = Run & { rails: number; swing: boolean };
export type Line = { at: number; width: number; runs: Run[]; gaps: Gap[]; spans: Run[] };
type Direction = { rows: number; columns: number; step: number; stride: number };

function bands(mask: Mask, axis: Direction, metre: number): Stroke[] {
  const { rows, columns, step, stride } = axis;
  const minimum = Math.max(6, 0.51 * metre, 0.022 * columns);
  const lengths = new Uint32Array(rows);
  for (let y = 0; y < rows; y++) {
    let first = -1,
      last = -1;
    for (let x = 0; x <= columns; x++) {
      if (x < columns && mask.ink[y * stride + x * step]) {
        if (first < 0) first = x;
        last = x;
      } else if (first >= 0 && (x === columns || last < x - 1)) {
        if (last - first + 1 >= minimum) lengths[y] += last - first + 1;
        first = -1;
      }
    }
  }
  const lines: Stroke[] = [];
  for (let i = 0; i < rows; ) {
    if (lengths[i] < Math.max(minimum, metre * 0.56)) {
      i++;
      continue;
    }
    let end = i + 1,
      peak = lengths[i];
    while (end < rows && lengths[end] >= Math.max(minimum, metre * 0.56)) {
      end++;
    }
    // Suppress a one-pixel peak from a grout line that aligns with the wall.
    if (end - i >= 3) {
      peak = 0;
      for (let k = i + 1; k < end - 1; k++) {
        peak = Math.max(peak, Math.min(lengths[k], Math.max(lengths[k - 1], lengths[k + 1])));
      }
    } else if (end - i === 2) peak = Math.max(peak, lengths[end - 1]);
    // A legend, dimension tick or furniture edge can extend the band on one side.
    let lo = i,
      hi = end;
    while (lengths[lo] < peak * 0.82) lo++;
    while (lengths[hi - 1] < peak * 0.82) hi--;
    if (hi - lo <= Math.max(4, metre * 0.54)) lines.push({ start: lo, end: hi, weight: peak });
    i = end;
  }
  return lines;
}

function typicalWidth(strokes: Stroke[]) {
  const sorted = [...strokes].sort((a, b) => a.end - a.start - (b.end - b.start));
  const weight = (s: Stroke) => s.weight * Math.sqrt(s.end - s.start);
  let total = sorted.reduce((n, s) => n + weight(s), 0) * 0.66;
  for (const s of sorted) if ((total -= weight(s)) <= 0) return s.end - s.start;
  return 1;
}

function profiles(mask: Mask, axis: Direction, strokes: Stroke[], metre: number, cut: number) {
  const { columns, step, stride } = axis;
  const results: Line[] = [];
  const selected = strokes.filter((s) => s.end - s.start >= cut);
  if (selected.length > 140) throw new Error('图中细线过多，请试试「粗墙优先」，或裁去图框和图例。');
  const profile = (s: Stroke) => {
    const count = new Uint16Array(columns);
    for (let y = s.start; y < s.end; y++)
      for (let x = 0; x < columns; x++) count[x] += mask.ink[y * stride + x * step];
    return count;
  };
  for (let j = 0; j < selected.length; j++) {
    const stroke = selected[j];
    const depth = stroke.end - stroke.start;
    let width = depth;
    const count = profile(stroke);
    const other = selected[j + 1];
    let twin: Uint16Array | null = null;
    // A hollow wall has two close and parallel rails. Combine only strokes
    // sharing most of their support, never a pair of neighbouring thick walls.
    if (
      other &&
      other.end - stroke.start <= 0.31 * metre &&
      other.start - stroke.end >= Math.max(1, depth * 0.75) &&
      Math.max(depth, other.end - other.start) <= 0.075 * metre
    ) {
      const next = profile(other);
      let common = 0,
        either = 0;
      for (let i = 0; i < columns; i++) {
        if (count[i] || next[i]) either++;
        if (count[i] && next[i]) common++;
      }
      if (common >= 0.67 * either) {
        twin = next;
        width = other.end - stroke.start;
        j++;
      }
    }
    const at = stroke.start + width / 2;
    const runs: Run[] = [];
    let start = -1;
    for (let x = 0; x <= columns; x++) {
      const strong =
        x < columns && count[x] >= depth * 0.55 && (!twin || twin[x] >= (other.end - other.start) * 0.67);
      if (strong && start < 0) start = x;
      if (!strong && start >= 0) {
        const last = runs.at(-1);
        if (last && start - last.end < Math.max(2, 0.055 * metre)) last.end = x;
        else runs.push({ start, end: x });
        start = -1;
      }
    }
    const solid = runs.filter((r) => r.end - r.start >= Math.max(3, 0.085 * metre));
    if (!solid.length) continue;
    results.push({ at, width, runs: solid, gaps: [], spans: [] });
  }
  return results;
}

// Check a doorway in wall-local coordinates. An open leaf alone can be a
// cupboard line. Require a matching quarter-circle before trusting the symbol.
function hasSwing(mask: Mask, axis: Direction, line: Line, start: number, end: number) {
  const radius = end - start;
  const hit = (x: number, y: number, dx: number, dy: number, reach: number) => {
    for (let d = -reach; d <= reach; d++) {
      const i = Math.floor(x + d * dx),
        j = Math.floor(y + d * dy);
      if (i >= 0 && i < axis.columns && j >= 0 && j < axis.rows && mask.ink[i * axis.step + j * axis.stride])
        return true;
    }
    return false;
  };
  const tolerance = Math.min(9, Math.max(2, Math.ceil(radius * 0.055)));
  for (const along of [1, -1]) {
    const hinge = along === 1 ? start : end;
    for (const side of [-1, 1]) {
      const jamb = line.at + line.width * 0.5 * side;
      let leaf = 0;
      for (let i = 2; i <= 9; i++) if (hit(hinge, jamb + (side * radius * i) / 10, 1, 0, tolerance)) leaf++;
      if (leaf < 6) continue;
      for (const base of [jamb, line.at, line.at - line.width * 0.5 * side]) {
        let arc = 0;
        for (let i = 2; i <= 13; i++) {
          const a = (i * Math.PI) / 30;
          const dx = along * Math.cos(a),
            dy = side * Math.sin(a);
          if (hit(hinge + dx * radius, base + dy * radius, dx, dy, tolerance)) arc++;
        }
        if (arc >= 8) return true;
      }
    }
  }
  return false;
}

// Bridge plausible interruptions in an otherwise supported wall. Preserve the
// interruptions separately so a shared doorway will be emitted only once.
function join(line: Line, crossing: Line[], mask: Mask, axis: Direction, metre: number) {
  const { at, width } = line;
  const { step, stride } = axis;
  // A perpendicular stroke alone does not count as a piece of this wall.
  const beams = line.runs.filter(({ start, end }) => {
    if (crossing.some((p) => start >= p.at - p.width / 2 - 1.1 && end <= p.at + p.width / 2 + 1.1))
      return false;
    if (end - start > 0.53 * metre || !crossing.some((p) => p.at >= start && p.at <= end)) return true;
    // Measure the actual thickness at this junction, not that of another
    // segment of the wall. A short return beside a door must stay connected.
    let neighbours = 0;
    const inset = Math.max(2, Math.round(0.045 * metre));
    for (const y of [at - width / 2 - inset, at + width / 2 + inset - 1]) {
      if (y < 0 || y >= axis.rows) continue;
      let matching = 0;
      for (let x = start; x < end; x++) matching += mask.ink[x * step + y * stride];
      if (matching >= 0.9 * (end - start)) neighbours++;
    }
    return neighbours < 2;
  });
  for (const { start, end } of beams) {
    const last = line.spans.at(-1);
    if (last) {
      const size = start - last.end;
      let rails = 0,
        inRail = false;
      // Count continuous strokes *along* the gap. A tiled area with many
      // transverse grid lines is not a window frame.
      for (let y = at - width / 2; y < at + width / 2; y++) {
        let filled = 0;
        for (let x = last.end; x < start; x++) filled += mask.ink[y * stride + x * step];
        if (filled >= 0.58 * size && !inRail) rails++;
        inRail = filled >= 0.58 * size;
      }
      const limit = (rails ? 4.4 : 2.65) * metre;
      if (size <= limit) {
        if (size >= Math.max(4, 0.38 * metre)) {
          const swing = size <= 1.9 * metre && hasSwing(mask, axis, line, last.end, start);
          line.gaps.push({ start: last.end, end: start, rails, swing });
        }
        last.end = end;
        continue;
      }
    }
    line.spans.push({ start, end });
  }
}

export function traceLines(mask: Mask, metre: number, preset: Sensitivity) {
  const { width: w, height: h } = mask;
  const across = { rows: h, columns: w, step: 1, stride: w };
  const down = { rows: w, columns: h, step: w, stride: 1 };
  const hs = bands(mask, across, metre),
    vs = bands(mask, down, metre);
  const typical = typicalWidth([...hs, ...vs]);
  const cut =
    preset === 'thin'
      ? 1
      : preset === 'thick'
        ? Math.max(2, 0.062 * metre, typical * 0.56)
        : Math.max(1, Math.min(typical * 0.42, 0.078 * metre));
  const xs = profiles(mask, down, vs, metre, cut);
  const ys = profiles(mask, across, hs, metre, cut);
  for (const x of xs) join(x, ys, mask, down, metre);
  for (const y of ys) join(y, xs, mask, across, metre);
  return { xs, ys, typical };
}
