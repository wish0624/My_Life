import { useMemo, useState } from 'react';
import { Icon } from '../components';
import type { FloorPlan, Opening, Outline, XY } from './floorPlan';
import { removeCorner, replaceOutline, shiftWall, splitWall } from './architecture';
import { edgeFeatures, measuredEdge, rounded, wallLayout } from './walls';

type Props = {
  plan: FloorPlan;
  room: Outline;
  edge: number;
  chooseEdge: (index: number) => void;
  change: (plan: FloorPlan) => boolean;
  stage: (plan?: FloorPlan) => void;
  close: () => void;
  report: (text: string) => void;
};
export function wallName(room: Outline, i: number, scale: number) {
  const { a, b, length } = measuredEdge(room, i, scale);
  const direction =
    a[0] === b[0] ? (a[1] < b[1] ? '向下' : '向上') : a[1] === b[1] ? (a[0] < b[0] ? '向右' : '向左') : '斜向';
  return i + 1 + ' 号墙 · ' + direction + ' · ' + length.toFixed(2) + ' m';
}
const title = (o: Opening) => (o.kind === 'door' ? '门洞' : '窗洞');
export default function WallInspector({ plan, room, edge, chooseEdge, change, stage, close, report }: Props) {
  const [draft, setDraft] = useState<Opening>();
  function withOpening(value: Opening) {
    const remaining = (plan.openings ?? []).filter((o) => o.id !== value.id);
    return { ...plan, openings: [...remaining, value] };
  }
  function edit(o?: Opening) {
    setDraft(o);
    stage(o ? withOpening(o) : undefined);
  }
  const { a, b, axis, length } = measuredEdge(room, edge, plan.scale);
  const { openings, gap, shared } = useMemo(
    () => edgeFeatures(wallLayout(plan).walls, { roomId: room.id, edge }),
    [plan, room, edge],
  );
  const previous = () => chooseEdge((edge + room.points.length - 1) % room.points.length);
  const following = () => chooseEdge((edge + 1) % room.points.length);
  function begin(kind: Opening['kind']) {
    const available = gap?.to - gap?.from - 0.1;
    if (!(available >= 0.2)) {
      report('这段墙没有足够余量，请换一段更长的墙。');
      return;
    }
    const door = kind === 'door',
      width = rounded(Math.min(door ? 0.9 : 1.5, available)),
      sill = door ? 0 : 0.85;
    edit({
      id: crypto.randomUUID(),
      roomId: room.id,
      edge,
      kind,
      width,
      sill,
      offset: rounded((gap.from + gap.to - width) / 2),
      height: Math.min(plan.ceiling - sill, door ? 2.1 : 1.4),
    });
  }
  function remove(o: Opening) {
    change({ ...plan, openings: plan.openings?.filter((h) => h.id !== o.id) });
  }
  if (draft) {
    const existing = openings.some((o) => o.id === draft.id);
    const read = (el: HTMLFormElement) => {
      const form = new FormData(el);
      return withOpening({
        ...draft,
        width: Number(form.get('width')),
        height: Number(form.get('height')),
        sill: Number(form.get('sill')),
        offset: Number(form.get('offset')),
      });
    };
    return (
      <form
        className="fp-hole"
        key={draft.id}
        onChange={(e) => stage(read(e.currentTarget))}
        onSubmit={(e) => {
          e.preventDefault();
          if (change(read(e.currentTarget))) edit(undefined);
        }}
      >
        <div className="fp-panel-title">
          <b>
            {existing ? '编辑' : '添加'}
            {title(draft)}
          </b>
          <span>
            {edge + 1} 号墙 · {length.toFixed(2)} m
          </span>
        </div>
        <p>从图中 A 点沿墙量至洞口近边。转角和相邻洞口之间至少留 5 厘米。</p>
        <div className="fp-fields">
          <label>
            距起点（米）
            <input
              name="offset"
              min=".05"
              max={length}
              defaultValue={draft.offset}
              type="number"
              required
              step="any"
            />
          </label>
          <label>
            洞口宽（米）
            <input
              name="width"
              min=".2"
              max={length}
              defaultValue={draft.width}
              type="number"
              required
              step="any"
            />
          </label>
          <label>
            洞口高（米）
            <input
              name="height"
              min=".2"
              max={plan.ceiling}
              defaultValue={draft.height}
              type="number"
              required
              step="any"
            />
          </label>
          {draft.kind === 'window' && (
            <label>
              窗台高（米）
              <input
                name="sill"
                min="0"
                max={plan.ceiling}
                defaultValue={draft.sill}
                type="number"
                required
                step="any"
              />
            </label>
          )}
        </div>
        <div className="fp-row">
          <button
            type="button"
            onClick={() => {
              report('');
              edit(undefined);
            }}
          >
            取消
          </button>
          <button className="fp-primary">应用洞口</button>
        </div>
      </form>
    );
  }
  return (
    <>
      <div className="fp-panel-title">
        <b>{room.name} · 墙体与洞口</b>
        <button onClick={close}>完成</button>
      </div>
      <div className="fp-edge-pick">
        <button aria-label="上一面墙" onClick={previous}>
          <Icon name="chevron" size={16} />
        </button>
        <select aria-label="选择墙体" value={edge} onChange={(e) => chooseEdge(Number(e.target.value))}>
          {room.points.map((_, i) => (
            <option key={i} value={i}>
              {wallName(room, i, plan.scale)}
            </option>
          ))}
        </select>
        <button aria-label="下一面墙" onClick={following}>
          <Icon name="chevron" size={16} />
        </button>
      </div>
      {shared.size > 0 && (
        <p className="fp-share">
          与
          {plan.rooms
            .filter((r) => shared.has(r.id))
            .map((r) => '「' + r.name + '」')
            .join('、')}
          共墙，移动墙体或开洞时两侧一起更新。
        </p>
      )}
      <div className="fp-row">
        <button onClick={() => begin('door')}>
          <Icon name="plus" size={16} />
          门洞
        </button>
        <button onClick={() => begin('window')}>
          <Icon name="plus" size={16} />
          窗洞
        </button>
      </div>
      {openings.map((o, i) => (
        <div key={o.id} className="fp-opening">
          <button
            onClick={() => {
              edit(o);
              report('');
            }}
            aria-label={'编辑' + title(o) + (i + 1)}
          >
            <b>{title(o)}</b>
            <span>
              {o.width.toFixed(2)} × {o.height.toFixed(2)} m
            </span>
            <Icon name="edit" size={15} />
          </button>
          <button onClick={() => remove(o)} aria-label={'删除' + title(o) + (i + 1)}>
            <Icon name="trash" size={15} />
          </button>
        </div>
      ))}
      {axis !== null && (
        <form
          key={a[axis]}
          className="fp-row"
          onSubmit={(e) => {
            e.preventDefault();
            const pos = Number(new FormData(e.currentTarget).get('pos'));
            if (Math.abs(pos - a[axis]) > 0.000001) change(shiftWall(plan, room, edge, pos));
          }}
        >
          <label>
            {axis === 0 ? '距图纸左边（米）' : '距图纸上边（米）'}
            <input name="pos" required type="number" step="any" min="0" max="300" defaultValue={a[axis]} />
          </label>
          <button className="fp-primary">移动墙体</button>
        </form>
      )}
      <details className="fp-point-options">
        <summary>墙角坐标与增删</summary>
        <form
          key={String(a)}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const p: XY = [Number(data.get('x')) / plan.scale, Number(data.get('y')) / plan.scale];
            change(
              replaceOutline(
                plan,
                room,
                room.points.map((v, i) => (i === edge ? p : v)),
              ),
            );
          }}
        >
          <div className="fp-fields">
            <label>
              A 点距左（米）
              <input name="x" type="number" step="any" min="0" max="300" defaultValue={a[0]} required />
            </label>
            <label>
              A 点距上（米）
              <input name="y" type="number" step="any" min="0" max="300" defaultValue={a[1]} required />
            </label>
          </div>
          <p>
            B 点距左 {b[0].toFixed(2)} m，距上 {b[1].toFixed(2)} m。编辑角点只影响当前房间。
          </p>
          <button className="fp-primary">应用坐标</button>
        </form>
        <div className="fp-row">
          <button
            disabled={room.points.length >= 64}
            onClick={() => {
              if (change(splitWall(plan, room, edge))) chooseEdge(edge + 1);
            }}
          >
            插入中点
          </button>
          <button
            disabled={room.points.length <= 3}
            onClick={() => {
              const value = removeCorner(plan, room, edge);
              if (!value) {
                report('请先移除该角点两侧的门窗洞口。');
                return;
              }
              if (change(value)) chooseEdge(Math.max(0, edge - 1));
            }}
          >
            删除 A 点
          </button>
        </div>
      </details>
    </>
  );
}
