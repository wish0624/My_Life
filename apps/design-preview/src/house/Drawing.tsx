import { useMemo, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { Icon } from '../components';
import { area, distance, next } from './floorPlan';
import type { FloorPlan, XY } from './floorPlan';
import { boxOf, labelPlace, shiftWall, winding } from './architecture';
import { edgeFeatures, measuredEdge, sameEdge, wallLayout } from './walls';

export type Tool = 'edit' | 'scale' | 'draw' | 'rect' | 'resize' | 'wall';
type Review = {
  original: boolean;
  excluded: Set<string>;
  pins?: Map<string, number>;
  focused: string;
  select: (id: string) => void;
};
type Props = {
  plan: FloorPlan;
  active: string;
  tool?: Tool;
  marks?: XY[];
  edge?: number;
  staged?: boolean;
  review?: Review;
  choose: (id: string) => void;
  mark?: (p: XY, close: boolean) => void;
  move?: (i: number, point: XY) => void;
  shift?: (edge: number, pos: number) => void;
  inspect?: (edge: number) => void;
};
type Gesture = {
  x: number;
  y: number;
  corner?: number;
  wall?: number;
  room?: string;
  pin?: string;
  pan: XY;
  drag: boolean;
};
const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n));
const mid = (a: XY, b: XY): XY => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const translate = ([x, y]: XY) => 'translate(' + x + ',' + y + ')';
const angle = (a: XY, b: XY) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;

export default function Drawing({
  plan,
  active,
  tool,
  marks = [],
  review,
  edge,
  staged,
  choose,
  mark,
  move,
  shift,
  inspect,
}: Props) {
  const { width: w, height: h, rooms, scale, photo } = plan;
  const [zoom, setZoom] = useState(1),
    [pan, setPan] = useState<XY>([0, 0]);
  const [ghost, setGhost] = useState<FloorPlan>();
  const [cursor, hover] = useState<XY>();
  const gesture = useRef<Gesture | null>(null);
  const editing = tool === 'edit' || tool === 'wall';
  const sizing = tool === 'rect' || tool === 'resize';
  const current = rooms.find((r) => r.id === active);
  const draft = ghost ?? plan;
  const picked = draft.rooms.find((r) => r.id === active);
  const { walls } = useMemo(() => wallLayout(draft), [draft]);
  const u = Math.max(w, h) / 860 / zoom,
    margin = u * 86;
  const vb = [
    w / 2 - w / 2 / zoom - margin + pan[0],
    h / 2 - h / 2 / zoom - margin + pan[1],
    w / zoom + 2 * margin,
    h / zoom + 2 * margin,
  ];
  const lineWidth = Math.min(25 * u, Math.max(5 * u, (plan.thickness ?? 0.12) / scale));
  const step = scale ? 1 / scale : 0;
  const last = marks.at(-1);
  // Show the footprint between wall centre lines. Empty paper size is only
  // meaningful until the first outline has been drawn.
  const span = draft.rooms.length ? boxOf(draft.rooms.flatMap((r) => r.points)) : { x: 0, y: 0, w, h };

  function point(e: PointerEvent<SVGSVGElement>): XY {
    const m = e.currentTarget.getScreenCTM()!;
    const loc = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const nearby = rooms.flatMap((r) => r.points).concat(marks);
    const snap = (x: number, axis: number) => {
      if (tool !== 'scale' && !e.altKey) {
        const v = nearby
          .map((p) => p[axis])
          .reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a), Infinity);
        if (Math.abs(x - v) < 7 / m.a) return v;
        if (!photo && scale) return Math.round(x * scale * 20) / 20 / scale;
      }
      return +x.toFixed(4);
    };
    return [clamp(snap(loc.x, 0), w), clamp(snap(loc.y, 1), h)];
  }
  function down(e: PointerEvent<SVGSVGElement>) {
    if (!e.isPrimary || e.button !== 0) return;
    const { corner, room, wall, pin } = staged ? {} : (e.target as SVGElement).dataset;
    gesture.current = {
      x: e.clientX,
      y: e.clientY,
      pan,
      corner: corner === undefined ? undefined : Number(corner),
      wall: wall === undefined ? undefined : Number(wall),
      room,
      pin,
      drag: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function wallPos(e: PointerEvent<SVGSVGElement>, g: Gesture) {
    const { axis, a } = measuredEdge(current!, g.wall!, scale);
    if (axis === null) return null;
    const d = ((axis === 0 ? e.clientX - g.x : e.clientY - g.y) * scale) / e.currentTarget.getScreenCTM()!.a;
    const target = a[axis] + d;
    return Math.max(0, e.altKey ? target : Math.round(target * 100) / 100);
  }
  function drag(e: PointerEvent<SVGSVGElement>) {
    const g = gesture.current;
    if (!e.isPrimary) return;
    if (!g) {
      if (last && tool === 'draw' && e.pointerType === 'mouse') hover(point(e));
      return;
    }
    const dx = e.clientX - g.x,
      dy = e.clientY - g.y;
    if (!g.drag && Math.hypot(dx, dy) < 4) return;
    g.drag = true;
    if (current && g.corner !== undefined) {
      const p = point(e);
      setGhost({
        ...plan,
        rooms: rooms.map((r) =>
          r === current ? { ...r, points: r.points.map((old, i) => (i === g.corner ? p : old)) } : r,
        ),
      });
    } else if (current && g.wall !== undefined) {
      const target = wallPos(e, g);
      if (target !== null) setGhost(shiftWall(plan, current, g.wall, target));
    } else if (zoom > 1) {
      const s = e.currentTarget.getScreenCTM()!.a;
      setPan([clamp(g.pan[0] - dx / s + w / 2, w) - w / 2, clamp(g.pan[1] - dy / s + h / 2, h) - h / 2]);
    }
  }
  function clear() {
    gesture.current = null;
    setGhost(undefined);
    hover(undefined);
  }
  function up(e: PointerEvent<SVGSVGElement>) {
    const g = gesture.current;
    if (!e.isPrimary || !g) return;
    clear();
    if (g.drag) {
      if (g.corner !== undefined) move?.(g.corner, point(e));
      if (current && g.wall !== undefined) {
        const pos = wallPos(e, g);
        if (pos !== null) shift?.(g.wall, pos);
      }
      return;
    }
    if (review) {
      if (g.pin) review.select(g.pin);
      else if (g.room) choose(g.room);
      return;
    }
    if (editing) {
      if (g.wall !== undefined) inspect?.(g.wall);
      else if (g.room && g.room !== active) choose(g.room);
      return;
    }
    if (tool !== 'draw' && tool !== 'scale') return;
    const p = point(e);
    mark?.(
      p,
      tool === 'draw' && marks.length > 2 && distance(p, marks[0]) * e.currentTarget.getScreenCTM()!.a < 14,
    );
  }
  return (
    <>
      <svg
        className="fp-board"
        data-tool={review ? 'review' : tool}
        aria-label="户型绘图区"
        viewBox={vb.join(' ')}
        onPointerDown={down}
        onPointerMove={drag}
        onPointerUp={up}
        onPointerCancel={clear}
        onPointerLeave={() => hover(undefined)}
      >
        <defs>
          {step > 0 && (
            <pattern id="fp-meter" width={step} height={step} patternUnits="userSpaceOnUse">
              <path
                d={'M0 ' + step + ' V0 H' + step}
                fill="none"
                stroke="#66877d"
                strokeWidth={1.5 * u}
                opacity=".32"
              />
            </pattern>
          )}
        </defs>
        <rect width={w} height={h} fill="#fffefa" stroke="#c6c9bf" strokeWidth={2 * u} />
        {photo ? (
          <image
            href={photo}
            width={w}
            height={h}
            opacity={tool === 'scale' || review?.original ? 1 : review ? 0.44 : 0.72}
          />
        ) : (
          !!step && <rect width={w} height={h} fill="url(#fp-meter)" />
        )}
        {!!scale && !review?.original && (
          <g className="fp-ruler" fontSize={28 * u} textAnchor="middle" fill="#606e68" pointerEvents="none">
            <path
              d={`M${span.x} ${-32 * u} h${span.w}
                M${span.x} ${-44 * u} v${24 * u}
                M${span.x + span.w} ${-44 * u} v${24 * u}
                M${-32 * u} ${span.y} v${span.h}
                M${-44 * u} ${span.y} h${24 * u}
                M${-44 * u} ${span.y + span.h} h${24 * u}`}
              fill="none"
              stroke="#89968e"
              strokeWidth={2 * u}
            />
            <text x={span.x + span.w / 2} y={-52 * u}>
              {(span.w * scale).toFixed(2)} m
            </text>
            <text transform={'translate(' + -52 * u + ',' + (span.y + span.h / 2) + ') rotate(-90)'}>
              {(span.h * scale).toFixed(2)} m
            </text>
          </g>
        )}
        {!review?.original &&
          draft.rooms.map((r, i) => {
            const { x, y, space } = labelPlace(r.points);
            const unit = Math.min(u * 1.03, space / 125);
            const limit = Math.max(2, Math.min(9, Math.floor(space / 20 / unit)));
            const omitted = review?.excluded.has(r.id);
            return (
              <g key={r.id} opacity={omitted ? 0.32 : 1}>
                <polygon
                  data-room={r.id}
                  points={r.points.join(' ')}
                  stroke={review ? '#166753' : '#35473f'}
                  strokeLinejoin="round"
                  strokeWidth={review ? 6 * u : lineWidth}
                  strokeDasharray={omitted ? 14 * u : undefined}
                  fill={
                    r === picked && (editing || sizing || review) ? '#acdacc' : i % 2 ? '#e6dac2' : '#f0e7d5'
                  }
                  fillOpacity={review ? (r === picked ? 0.63 : 0.25) : photo ? 0.26 : 0.72}
                />
                {unit > 0.54 * u && (
                  <g
                    pointerEvents="none"
                    textAnchor="middle"
                    fill="#293d36"
                    className={review ? 'scan-label' : undefined}
                    strokeWidth={6 * unit}
                  >
                    <text x={x} y={y - 5 * unit} fontSize={34 * unit} fontWeight="600">
                      {r.name.length > limit ? r.name.slice(0, limit - 1) + '…' : r.name}
                    </text>
                    <text x={x} y={y + 36 * unit} fontSize={27 * unit}>
                      {area(r.points, scale).toFixed(2)} m²
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        {!review?.original && (
          <g pointerEvents="none">
            {walls.map((wall, index) => {
              const chosen =
                edge !== undefined && wall.sides.some((s) => sameEdge(s, { roomId: active, edge }));
              if (!chosen && !wall.holes.length) return null;
              const color = chosen ? '#b65c28' : review ? '#14634e' : '#35473f';
              const start: XY = [wall.a[0] / scale, wall.a[1] / scale];
              return (
                <g key={index} transform={translate(start) + ' rotate(' + angle(wall.a, wall.b) + ')'}>
                  {chosen && (
                    <path d={'M0 0 H' + wall.length / scale} stroke={color} strokeWidth={lineWidth + 2 * u} />
                  )}
                  {wall.holes.map(({ opening: o, from }) => {
                    const width = o.width / scale;
                    const side = wall.sides.find((s) => sameEdge(s, o))!;
                    const owner = draft.rooms.find((r) => r.id === o.roomId)!;
                    const sign = (side.end > side.start ? 1 : -1) * winding(owner.points);
                    return (
                      <g
                        key={o.id}
                        transform={'translate(' + from / scale + ',0) scale(1,' + sign + ')'}
                        data-opening={o.id}
                      >
                        <rect
                          y={-lineWidth / 2 - 1.5 * u}
                          width={width}
                          height={lineWidth + 3 * u}
                          fill="#fffefa"
                        />
                        {o.kind === 'window' ? (
                          <>
                            <rect
                              width={width}
                              y={-lineWidth * 0.43}
                              height={lineWidth * 0.86}
                              fill="#d4ebed"
                              stroke={color}
                              strokeWidth={2 * u}
                            />
                            <path d={'M0 0 H' + width} stroke={color} strokeWidth={1.7 * u} />
                          </>
                        ) : photo ? (
                          <path
                            d={
                              'M0 ' +
                              -lineWidth / 2 +
                              ' v' +
                              lineWidth +
                              ' M' +
                              width +
                              ' ' +
                              -lineWidth / 2 +
                              ' v' +
                              lineWidth +
                              ' M0 0 H' +
                              width
                            }
                            stroke={color}
                            strokeWidth={2.5 * u}
                            strokeDasharray={5 * u + ' ' + 4 * u}
                            fill="none"
                          />
                        ) : (
                          <>
                            <path d={'M0 0 V' + width} stroke={color} strokeWidth={3.5 * u} />
                            <path
                              d={'M0 ' + width + ' A' + width + ' ' + width + ' 0 0 0 ' + width + ' 0'}
                              fill="none"
                              stroke={color}
                              strokeOpacity=".65"
                              strokeWidth={2 * u}
                            />
                          </>
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </g>
        )}
        {review?.pins &&
          !review.original &&
          walls.map((wall) =>
            wall.holes.map(({ opening: o, from }) => {
              const t = (from + o.width / 2) / wall.length;
              const p = wall.a.map((a, j) => (a + t * (wall.b[j] - a)) / scale) as XY;
              const on = review.focused === o.id;
              return (
                <g key={o.id} transform={translate(p)} cursor="pointer">
                  <circle
                    data-pin={o.id}
                    r={u * (on ? 29 : 24)}
                    fill={on ? '#a14f24' : '#194a3c'}
                    stroke="white"
                    strokeWidth={u * 3}
                  />
                  <text
                    y={8 * u}
                    textAnchor="middle"
                    pointerEvents="none"
                    fontSize={24 * u}
                    fontWeight="600"
                    fill="white"
                  >
                    {review.pins?.get(o.id)}
                  </text>
                </g>
              );
            }),
          )}
        {(editing || sizing) &&
          picked &&
          picked.points.map((a, j, pts) => {
            const b = next(pts, j),
              len = distance(a, b),
              degrees = angle(a, b);
            const marked = edge === j || (edge !== undefined && (edge + 1) % pts.length === j);
            const dir = winding(pts);
            let anchor = mid(a, b);
            const { openings } = edgeFeatures(walls, { roomId: active, edge: j });
            const doors = openings.filter((o) => o.kind === 'door');
            if (
              !photo &&
              doors.some(
                (o) => Math.abs((o.offset + o.width / 2) / scale - len / 2) < o.width / scale / 2 + 66 * u,
              )
            ) {
              const free = doors.map((o, i) => [
                i ? (doors[i - 1].offset + doors[i - 1].width) / scale : 0,
                o.offset / scale,
              ]);
              const last = doors.at(-1)!;
              free.push([(last.offset + last.width) / scale, len]);
              const [lo, hi] = free.sort(([l, h], [s, e]) => e - s - (h - l))[0];
              if (hi - lo > 145 * u) {
                const t = (lo + hi) / (2 * len);
                anchor = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
              }
            }
            const flip = Math.abs(degrees) > 90;
            return (
              <g key={j}>
                {len > 165 * u && (
                  <g
                    transform={
                      translate(anchor) +
                      ' rotate(' +
                      degrees +
                      ') translate(0,' +
                      dir * (34 * u + lineWidth / 2) +
                      ')' +
                      (flip ? ' rotate(180)' : '')
                    }
                  >
                    <rect
                      x={(photo ? -51 : -58) * u}
                      y={-21 * u}
                      width={(photo ? 102 : 116) * u}
                      height={42 * u}
                      rx={10 * u}
                      fill={edge === j ? '#b65c28' : '#35473f'}
                    />
                    <text textAnchor="middle" fill="white" y={9 * u} fontSize={25 * u} pointerEvents="none">
                      {(len * scale).toFixed(2)}
                    </text>
                    <rect
                      data-wall={editing && !staged ? j : undefined}
                      x={-64 * u}
                      y={-27 * u}
                      width={128 * u}
                      height={54 * u}
                      fill="transparent"
                      cursor={
                        !editing || staged
                          ? 'default'
                          : a[0] === b[0]
                            ? 'ew-resize'
                            : a[1] === b[1]
                              ? 'ns-resize'
                              : 'pointer'
                      }
                    />
                  </g>
                )}
                <circle
                  cx={a[0]}
                  cy={a[1]}
                  r={(marked ? 21 : 11) * u}
                  stroke={marked ? '#b65c28' : '#246953'}
                  strokeWidth={5 * u}
                  fill="white"
                />
                {marked && (
                  <text
                    x={a[0]}
                    y={a[1] + 9 * u}
                    fill="#8b411b"
                    fontWeight="600"
                    textAnchor="middle"
                    fontSize={26 * u}
                  >
                    {j === edge ? 'A' : 'B'}
                  </text>
                )}
                <circle
                  data-corner={editing && !staged ? j : undefined}
                  cx={a[0]}
                  cy={a[1]}
                  r={27 * u}
                  fill="transparent"
                  cursor={editing && !staged ? 'move' : 'default'}
                />
              </g>
            );
          })}
        {marks.length > 0 && (
          <g stroke="#b85c28" strokeWidth={5 * u} fill="#fff" pointerEvents="none">
            <polyline points={marks.join(' ')} fill="none" />
            {last && cursor && tool === 'draw' && (
              <>
                <line x1={last[0]} x2={cursor[0]} y1={last[1]} y2={cursor[1]} strokeDasharray={10 * u} />
                <g transform={translate(mid(last, cursor))} stroke="none">
                  <rect x={-65 * u} y={-52 * u} width={130 * u} height={42 * u} rx={12 * u} fill="#934a23" />
                  <text textAnchor="middle" y={-22 * u} fontSize={25 * u}>
                    {(distance(last, cursor) * scale).toFixed(2)} m
                  </text>
                </g>
              </>
            )}
            {marks.map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r={(i ? 9 : 14) * u} />
            ))}
          </g>
        )}
      </svg>
      <div className="fp-zoom">
        <button
          aria-label="缩小图纸"
          disabled={zoom <= 1}
          onClick={() => {
            setZoom(zoom / 2);
            setPan([0, 0]);
          }}
        >
          <Icon name="minus" size={16} />
        </button>
        <button
          aria-label="重置图纸"
          onClick={() => {
            setZoom(1);
            setPan([0, 0]);
          }}
        >
          {zoom * 100}%
        </button>
        <button aria-label="放大图纸" disabled={zoom >= 8} onClick={() => setZoom(zoom * 2)}>
          <Icon name="plus" size={16} />
        </button>
      </div>
    </>
  );
}
