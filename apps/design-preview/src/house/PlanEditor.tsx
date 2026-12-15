import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Icon } from '../components';
import { asDataUrl, hosted } from '../cloud';
import { hasVisibleText } from '../names';
import { messageOf } from '../storage/InventoryDialogs';
import { compressImage } from '../wardrobe/wardrobeDb';
import { boxOf, resizeRoom, shiftWall, winding } from './architecture';
import { withoutRoom, rounded } from './walls';
import WallInspector from './WallInspector';
import { area, blankPlan, distance, planIssue, samplePlan } from './floorPlan';
import type { FloorPlan, Outline, XY } from './floorPlan';
import Drawing from './Drawing';
import type { Tool } from './Drawing';
import { exampleDrawing } from './recognition/example';
import './editor.css';

const Shell = lazy(() => import('./Shell'));
const Recognition = lazy(() => import('./recognition/Recognition'));
const Vision = lazy(() => import('./vision/Vision'));
const Paper = lazy(() => import('./recognition/Paper'));
type Props = {
  initial?: FloorPlan;
  save: (previous: FloorPlan | undefined, draft: FloorPlan) => Promise<FloorPlan>;
};

export default function PlanEditor({ initial, save }: Props) {
  const [base, setBase] = useState(initial);
  const [plan, setPlan] = useState(() => initial ?? samplePlan());
  const [past, setPast] = useState<FloorPlan[]>([]),
    [future, setFuture] = useState<FloorPlan[]>([]);
  const [tool, setTool] = useState<Tool>(plan.scale ? 'edit' : 'scale');
  const [marks, setMarks] = useState<XY[]>([]);
  const [undone, setUndone] = useState<XY[]>([]);
  const [edge, setEdge] = useState(0);
  const [selected, choose] = useState(plan.rooms[0]?.id ?? '');
  const [preview, show] = useState(false),
    [busy, lock] = useState(false);
  const [walking, setWalking] = useState(false);
  const [inlineEdit, setInlineEdit] = useState(false);
  const [staged, setStaged] = useState<FloorPlan>();
  const [fieldTouched, setFieldTouched] = useState(false);
  const [issue, report] = useState('');
  const [scan, setScan] = useState<{ source: FloorPlan; example: boolean }>();
  const [vision, setVision] = useState(false);
  const [paper, setPaper] = useState(false);
  const [unexported, setUnexported] = useState(false);
  const inspecting = !!scan || vision || paper;
  const trigger = useRef<HTMLElement | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLElement>(null);
  const { scale, rooms, photo } = plan;
  const current = rooms.find((r) => r.id === selected) ?? rooms[0];
  const total = rooms.reduce((v, r) => v + area(r.points, scale), 0);
  const dirty = base !== plan && (!!base || past.length > 0);
  const resizing = tool === 'resize' && !!current;
  const bounds = current && boxOf(current.points);
  const dimensions = resizing
    ? [bounds.w, bounds.h, bounds.x, bounds.y].map((v) => rounded(v * scale))
    : undefined;
  const pending = dirty || marks.length > 0 || fieldTouched || inlineEdit || !!scan || paper || unexported;
  const stale = base !== initial && JSON.stringify(base) !== JSON.stringify(initial);
  function reloadDrawing() {
    if (pending && !window.confirm('载入最新版本将放弃当前修改，确定继续？')) return;
    const latest = initial ?? samplePlan();
    setBase(initial);
    setPlan(latest);
    choose(latest.rooms[0]?.id ?? '');
    setPast([]);
    setFuture([]);
    mode(latest.scale ? 'edit' : 'scale');
  }
  const sample = !base && !dirty;
  const size = (r: Outline) => area(r.points, scale).toFixed(2) + ' m²';
  useEffect(() => {
    if (!pending && !busy) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    // Back/forward navigation stays in this document, so beforeunload alone is insufficient.
    function guard(e: Event) {
      const message = unexported
        ? '离开会丢失实景核对结果和未保存的户型修改，确认离开？'
        : '户型尚未保存，确定离开？';
      if (busy || !window.confirm(message)) {
        e.preventDefault();
      }
    }
    window.addEventListener('beforeunload', warn);
    window.addEventListener('mylife:before-route', guard);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('mylife:before-route', guard);
    };
  }, [pending, busy, unexported]);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.isComposing || e.defaultPrevented || busy || inspecting) return;
      if (walking) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setWalking(false);
        }
        return;
      }
      const text =
        e.target instanceof Element && !!e.target.closest('input,select,textarea,[contenteditable]');
      if (e.key === 'Escape' && !text) {
        mode('edit');
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 's') {
        e.preventDefault();
        if (text && e.target instanceof HTMLElement) e.target.blur();
        requestAnimationFrame(() =>
          document.querySelector<HTMLButtonElement>('.fp header .fp-primary')?.click(),
        );
      }
      if (!text && ['z', 'y'].includes(key)) {
        e.preventDefault();
        step(key === 'z' && !e.shiftKey);
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  });
  function stage(value?: FloorPlan) {
    setFieldTouched(!!value);
    const problem = value ? planIssue(value) : '';
    setStaged(problem ? undefined : value);
    report(problem);
  }
  function mode(t: Tool) {
    stage();
    setTool(t);
    setMarks([]);
    setUndone([]);
    show(false);
    panel.current?.scrollTo(0, 0);
  }
  function inspect(i: number) {
    setEdge(i);
    mode('wall');
  }
  function change(value: FloorPlan) {
    const flipped = rooms.some((r) => {
      const after = value.rooms.find((other) => other.id === r.id);
      return after && winding(r.points) * winding(after.points) < 0;
    });
    const problem = flipped ? '移动距离过大，墙体不能越过对面的墙。' : planIssue(value);
    if (problem) {
      report(problem);
      return false;
    }
    stage();
    setPast([...past.slice(-29), plan]);
    setPlan(value);
    setFuture([]);
    report('');
    return true;
  }
  function step(undo: boolean) {
    if (!undo && undone.length) {
      setMarks([...marks, undone.at(-1)!]);
      setUndone(undone.slice(0, -1));
      report('');
      return;
    }
    if (undo && marks.length) {
      setUndone([...undone, marks.at(-1)!]);
      setMarks(marks.slice(0, -1));
      report('');
      return;
    }
    const value = (undo ? past : future).at(-1);
    if (!value) return;
    setPast(undo ? past.slice(0, -1) : [...past, plan]);
    setFuture(undo ? [...future, plan] : future.slice(0, -1));
    setPlan(value);
    mode(value.scale ? 'edit' : 'scale');
  }
  function start(value: FloorPlan) {
    if (change(value)) {
      choose('');
      mode(value.scale ? 'rect' : 'scale');
    }
  }
  async function upload(file: File) {
    lock(true);
    try {
      const image = new Image();
      image.src = await asDataUrl(await compressImage(file, 2400, 0.92));
      await image.decode();
      start({
        ...blankPlan(),
        width: image.naturalWidth,
        height: image.naturalHeight,
        photo: image.src,
        scale: 0,
      });
    } catch (e) {
      report(messageOf(e));
    } finally {
      lock(false);
    }
  }
  function recognize(source: FloorPlan, example = false) {
    trigger.current = document.activeElement as HTMLElement | null;
    setScan({ source, example });
  }
  function exitScan() {
    setScan(undefined);
    setVision(false);
    setPaper(false);
    setUnexported(false);
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }
  function adopt(draft: FloorPlan) {
    if (rooms.length && !sample && !window.confirm('采用后将替换当前草稿的房间和门窗，可撤销。确认继续？'))
      return;
    if (!change(draft)) return;
    setScan(undefined);
    choose(draft.rooms[0].id);
    mode('edit');
    requestAnimationFrame(() =>
      document.querySelector<HTMLButtonElement>('.fp header .fp-primary')?.focus({ preventScroll: true }),
    );
  }
  async function download() {
    lock(true);
    report('');
    try {
      const { exportModel } = await import('./exportModel');
      await exportModel(plan);
    } catch (e) {
      report(messageOf(e));
    } finally {
      lock(false);
    }
  }
  async function persist() {
    if (!dirty && !sample && !stale) return;
    lock(true);
    report('');
    try {
      const saved = await save(base, plan);
      setBase(saved);
      setPlan(saved);
    } catch (e) {
      report(messageOf(e));
    } finally {
      lock(false);
    }
  }
  function add(points: XY[]) {
    let n = rooms.length + 1;
    while (rooms.some((r) => r.name === '房间 ' + n)) n++;
    const r = { id: crypto.randomUUID(), name: '房间 ' + n, points };
    if (change({ ...plan, rooms: [...rooms, r] })) {
      choose(r.id);
      mode('edit');
    }
  }
  function modify(values: Partial<Outline>) {
    return change({ ...plan, rooms: rooms.map((r) => (r === current ? { ...r, ...values } : r)) });
  }
  function mark(p: XY, close: boolean) {
    report('');
    setUndone([]);
    if (close) {
      add(marks);
      return;
    }
    if (tool === 'scale' && marks.length === 2) {
      setMarks([p]);
      return;
    }
    if (tool === 'scale' && marks.length && distance(p, marks[0]) < 1) {
      report('请选取两个不同的端点。');
      return;
    }
    if (marks.length >= 64) {
      report('每个房间最多 64 个墙角。');
      return;
    }
    setMarks([...marks, p]);
  }
  function rectangle(data: FormData, apply = false) {
    const [x, y, w, h] = ['x', 'y', 'w', 'h'].map((k) => Number(data.get(k)));
    const name = String(data.get('name') ?? '').trim();
    if (!resizing && apply && !hasVisibleText(name)) {
      report('请输入房间名称。');
      return;
    }
    const nextId = resizing ? current.id : apply ? crypto.randomUUID() : 'draft-room';
    const target = resizing
      ? resizeRoom(plan, current, { x, y, w, h })
      : {
          ...plan,
          width: photo ? plan.width : Math.max(plan.width, (x + w) / scale),
          height: photo ? plan.height : Math.max(plan.height, (y + h) / scale),
          rooms: [
            ...rooms,
            {
              id: nextId,
              name: name || '新房间',
              points: [
                [x / scale, y / scale],
                [(x + w) / scale, y / scale],
                [(x + w) / scale, (y + h) / scale],
                [x / scale, (y + h) / scale],
              ] as XY[],
            },
          ],
        };
    if (!apply) stage(target);
    else if (change(target)) {
      choose(nextId);
      mode('edit');
    }
  }
  const nextX = rounded(Math.max(0, ...rooms.flatMap((r) => r.points.map((p) => p[0]))) * scale);
  const locked = marks.length > 0 || fieldTouched || tool === 'rect' || tool === 'resize';
  const help = preview
    ? '点地面选择房间，拖动旋转，滚轮或双指缩放'
    : tool === 'scale'
      ? ['点选一段已知长度的起点', '再点选这段长度的终点', '输入实际长度，确认比例'][marks.length]
      : tool === 'draw'
        ? '依次点选墙角，点起点闭合房间'
        : tool === 'wall'
          ? '选择墙长标签，沿 A → B 方向定位洞口'
          : tool === 'rect' || resizing
            ? '以图纸左上角为原点，向右、向下定位'
            : rooms.length
              ? '点房间选中，拖动圆点改墙角，点墙长开门窗'
              : '新建矩形房间或沿底图描墙';
  const editor = (
    <div
      className="fp"
      hidden={inspecting}
      data-walking={walking}
      aria-busy={busy}
      inert={busy || inspecting}
    >
      <header>
        <a href="#storage" aria-label="返回住宅">
          <Icon name="chevron" />
        </a>
        <h1 id={inspecting ? undefined : 'home-title'}>户型设计</h1>
        <span>{busy ? '处理中…' : pending ? '未保存' : sample ? '湖畔居 · 示例' : '已保存'}</span>
        <button
          aria-label="撤销"
          title="撤销"
          disabled={!marks.length && !past.length}
          onClick={() => step(true)}
        >
          <Icon name="undo" />
        </button>
        <button
          aria-label="重做"
          title="重做"
          disabled={!undone.length && (locked || !future.length)}
          onClick={() => step(false)}
        >
          <Icon name="undo" />
        </button>
        <button
          className="fp-primary"
          disabled={locked || busy || (!dirty && !sample && !stale && !inlineEdit)}
          onClick={persist}
        >
          保存户型
        </button>
      </header>
      <section className="fp-work">
        <div className="fp-switch">
          <button aria-pressed={!preview} onClick={() => show(false)}>
            <Icon name="layers" size={16} />
            平面图
          </button>
          <button
            aria-pressed={preview}
            disabled={!rooms.length || locked}
            onClick={() => {
              mode('edit');
              show(true);
            }}
          >
            <Icon name="cube" size={17} />
            三维预览
          </button>
        </div>
        <div className="fp-paper">
          {preview ? (
            <Suspense fallback={<p>正在生成模型…</p>}>
              <Shell
                plan={plan}
                selected={current?.id}
                choose={choose}
                walking={walking}
                setWalking={setWalking}
              />
            </Suspense>
          ) : (
            <Drawing
              key={plan.width + '-' + plan.height}
              plan={staged ?? plan}
              active={staged && tool === 'rect' ? staged.rooms.at(-1)!.id : current?.id}
              staged={fieldTouched}
              tool={tool}
              marks={marks}
              edge={tool === 'wall' ? edge : undefined}
              inspect={inspect}
              shift={(i, pos) => change(shiftWall(plan, current, i, pos))}
              choose={(id) => {
                choose(id);
                mode('edit');
              }}
              mark={mark}
              move={(i, p) => modify({ points: current.points.map((a, j) => (j === i ? p : a)) })}
            />
          )}
        </div>
        <div className="fp-foot">
          {issue ? (
            <span role="alert">{issue}</span>
          ) : (
            <span role="status">{fieldTouched ? '预览中，应用后可保存户型' : help}</span>
          )}
        </div>
      </section>
      <aside ref={panel} aria-label="户型工具">
        {stale && !busy && (
          <div className="fp-conflict">
            <span>其他页面已保存不同版本，当前草稿仍保留。</span>
            <button onClick={reloadDrawing}>载入最新户型</button>
          </div>
        )}
        {tool === 'edit' && (
          <>
            <div className="fp-actions">
              <input
                ref={picker}
                hidden
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void upload(file);
                }}
              />
              <button className="fp-primary" disabled={locked} onClick={() => picker.current?.click()}>
                <Icon name="gallery" size={17} />
                导入底图
              </button>
              <button disabled={locked} onClick={() => start(blankPlan())}>
                <Icon name="plus" size={17} />
                空白图纸
              </button>
            </div>
            {photo && scale > 0 && (
              <div className="fp-row fp-photo">
                <span>{hosted ? '保存时底图会同步到当前账号。' : '底图随户型保存在此浏览器。'}</span>
                <button
                  title="移除底图，保留尺寸与墙体"
                  onClick={() => {
                    const next = { ...plan };
                    delete next.photo;
                    change(next);
                  }}
                >
                  移除底图
                </button>
              </div>
            )}
            <div className="fp-local-tools">
              <button
                className="fp-scan-launch"
                onClick={() => (photo ? recognize(plan) : recognize(exampleDrawing(), true))}
                disabled={locked || (!!photo && !scale)}
              >
                <Icon name="focus" size={20} />
                <span>
                  <b>识别户型</b>
                  <small>{photo ? (scale ? '提取房间门窗' : '请先校准尺寸') : '试用示例'}</small>
                </span>
              </button>
              <button
                className="fp-vision-launch"
                disabled={locked}
                onClick={(e) => {
                  trigger.current = e.currentTarget;
                  setVision(true);
                }}
              >
                <Icon name="camera" size={20} />
                <span>
                  <b>实景分析</b>
                  <small>照片与视频</small>
                </span>
              </button>
            </div>
            <div className="fp-modes">
              <button disabled={locked} onClick={() => mode('scale')}>
                校准尺寸
              </button>
              <button disabled={locked || !scale} onClick={() => mode('rect')}>
                矩形房间
              </button>
              <button disabled={locked || !scale} onClick={() => mode('draw')}>
                描墙
              </button>
            </div>
          </>
        )}
        {tool === 'wall' && current ? (
          <WallInspector
            key={current.id + '-' + edge}
            plan={plan}
            room={current}
            edge={edge}
            stage={stage}
            chooseEdge={inspect}
            change={change}
            report={report}
            close={() => mode('edit')}
          />
        ) : tool === 'scale' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (marks.length !== 2) return;
              const ratio =
                Number(new FormData(e.currentTarget).get('metres')) / distance(marks[0], marks[1]);
              const factor = scale ? ratio / scale : 1;
              const adjusted = { ...plan, scale: ratio };
              if (plan.openings)
                adjusted.openings = plan.openings.map((o) => ({
                  ...o,
                  width: rounded(o.width * factor),
                  offset: rounded(o.offset * factor),
                }));
              if (photo && (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'scan') {
                const problem = planIssue({ ...adjusted, rooms: [], openings: [] });
                if (problem) report(problem);
                else recognize(adjusted);
              } else if (change(adjusted)) mode(rooms.length ? 'edit' : 'draw');
            }}
          >
            <div className="fp-panel-title">
              <b>校准尺寸</b>
              {photo && !rooms.length && (
                <button
                  className="fp-paper-tool"
                  type="button"
                  onClick={(e) => {
                    trigger.current = e.currentTarget;
                    setPaper(true);
                  }}
                >
                  <Icon name="focus" size={16} />
                  裁切与拉正
                </button>
              )}
            </div>
            <p>
              在图上点选两个端点，输入实测长度。校准会调整整张图的比例。
              {photo && (hosted ? '保存时保留的底图会同步到账号。' : '适合墙线清晰的正视户型图。')}
            </p>
            <label>
              实际长度（米）
              <input
                type="number"
                name="metres"
                min=".05"
                max="300"
                step="any"
                placeholder="例如 4.8"
                required
              />
            </label>
            <div className={photo ? 'fp-row fp-calibrate' : 'fp-row'}>
              <button type="button" onClick={() => mode('edit')}>
                取消
              </button>
              <button className={photo ? undefined : 'fp-primary'} disabled={marks.length !== 2}>
                确认比例
              </button>
              {photo && (
                <button className="fp-primary" type="submit" value="scan" disabled={marks.length !== 2}>
                  <Icon name="focus" size={16} />
                  校准并识别
                </button>
              )}
            </div>
          </form>
        ) : tool === 'draw' ? (
          <>
            {photo && !marks.length && (
              <button className="fp-scan-again" onClick={() => recognize(plan)}>
                <Icon name="focus" size={18} />
                识别户型
              </button>
            )}
            <div className="fp-row">
              <button onClick={() => mode('edit')}>取消</button>
              <button className="fp-primary" disabled={marks.length < 3} onClick={() => add(marks)}>
                闭合房间 · {marks.length} 点
              </button>
            </div>
          </>
        ) : tool === 'rect' || resizing ? (
          <form
            onChange={(e) => rectangle(new FormData(e.currentTarget))}
            onSubmit={(e) => {
              e.preventDefault();
              rectangle(new FormData(e.currentTarget), true);
            }}
          >
            <div className="fp-panel-title">
              <b>{resizing ? current.name + ' · 编辑尺寸' : '新建矩形房间'}</b>
            </div>
            {resizing ? (
              <p>按外接矩形修改当前房间，按比例保留角点。调整相邻两间房的分界请用「墙体与洞口」。</p>
            ) : (
              <label>
                房间名称
                <input required name="name" maxLength={24} placeholder="例如 客厅" />
              </label>
            )}
            <div className="fp-fields">
              {['宽度', '进深', '距左', '距上'].map((s, i) => (
                <label key={s}>
                  {s}（米）
                  <input
                    type="number"
                    min={i < 2 ? 0.05 : 0}
                    step="any"
                    max="300"
                    required
                    name={['w', 'h', 'x', 'y'][i]}
                    defaultValue={dimensions?.[i] ?? [4, 3, nextX, 0][i]}
                  />
                </label>
              ))}
            </div>
            <div className="fp-row">
              <button type="button" onClick={() => mode('edit')}>
                取消
              </button>
              <button className="fp-primary">{resizing ? '应用尺寸' : '添加房间'}</button>
            </div>
          </form>
        ) : (
          <>
            {preview && (
              <button className="fp-export" onClick={download} title="导出米制结构和房间名称，不含底图与物品">
                <Icon name="cube" size={16} />
                导出三维模型 · GLB
              </button>
            )}
            <div className="fp-stats">
              <span>{rooms.length} 个房间 · 按墙中线计</span>
              <strong>
                {total.toFixed(2)} <small>m²</small>
              </strong>
              <div className="fp-building">
                <label>
                  层高（米）
                  <input
                    key={plan.ceiling}
                    type="number"
                    min="2"
                    max="6"
                    step="any"
                    defaultValue={plan.ceiling}
                    onChange={(e) => setInlineEdit(e.currentTarget.value !== e.currentTarget.defaultValue)}
                    onBlur={(e) => {
                      setInlineEdit(false);
                      const n = e.target.valueAsNumber;
                      if (n >= 2 && n <= 6) {
                        if (n !== plan.ceiling && !change({ ...plan, ceiling: n }))
                          e.target.value = String(plan.ceiling);
                      } else {
                        e.target.value = String(plan.ceiling);
                        report('层高须在 2 至 6 米之间。');
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                    }}
                  />
                </label>
                <label>
                  墙厚（厘米）
                  <input
                    key={String(plan.thickness) + '-wall'}
                    type="number"
                    min="6"
                    max="50"
                    step="any"
                    defaultValue={rounded((plan.thickness ?? 0.12) * 100)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                    }}
                    onChange={(e) => setInlineEdit(e.currentTarget.value !== e.currentTarget.defaultValue)}
                    onBlur={(e) => {
                      setInlineEdit(false);
                      const thickness = e.target.valueAsNumber / 100;
                      if (thickness !== (plan.thickness ?? 0.12) && !change({ ...plan, thickness }))
                        e.target.value = String(rounded((plan.thickness ?? 0.12) * 100));
                    }}
                  />
                </label>
              </div>
            </div>
            {current && (
              <div className="fp-row fp-properties">
                <button onClick={() => mode('resize')}>
                  <Icon name="focus" size={16} />
                  编辑尺寸
                </button>
                <button onClick={() => inspect(0)}>
                  <Icon name="wall" size={16} />
                  墙体与洞口
                </button>
              </div>
            )}
            <div className="fp-rooms">
              {rooms.map((r, i) => (
                <button key={r.id} aria-pressed={current === r} onClick={() => choose(r.id)}>
                  <span>{String(i + 1).padStart(2, '0')}</span>
                  <b>{r.name}</b>
                  <span>{size(r)}</span>
                </button>
              ))}
            </div>
            {current && (
              <div className="fp-row">
                <label>
                  房间名称
                  <input
                    key={current.id + current.name}
                    maxLength={24}
                    defaultValue={current.name}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                    }}
                    onChange={(e) => setInlineEdit(e.currentTarget.value !== e.currentTarget.defaultValue)}
                    onBlur={(e) => {
                      setInlineEdit(false);
                      const name = e.target.value.trim();
                      if (!hasVisibleText(name)) {
                        report('请输入房间名称。');
                        e.target.value = current.name;
                      } else if (name !== current.name && !modify({ name })) e.target.value = current.name;
                    }}
                  />
                </label>
                <button
                  aria-label="删除房间"
                  title="删除房间"
                  onClick={() => {
                    if (change(withoutRoom(plan, current))) show(false);
                  }}
                >
                  <Icon name="trash" size={17} />
                </button>
              </div>
            )}
            <p>
              {sample ? '从示例开始，或导入自己的户型图。' : '保存会更新这份户型，保留样板间和收纳记录。'}
              {!photo ? ' 图纸网格为 1 米。' : ''}
            </p>
          </>
        )}
      </aside>
    </div>
  );
  // Keep unsaved measurements, viewport and form controls mounted while
  // reviewing a suggestion. Only explicit adoption mutates the undo stack.
  return (
    <>
      {editor}
      {scan && (
        <Suspense fallback={<p className="storage-loading">正在打开识别工具…</p>}>
          <Recognition source={scan.source} example={scan.example} onClose={exitScan} onAdopt={adopt} />
        </Suspense>
      )}
      {vision && (
        <Suspense fallback={<p className="storage-loading">正在打开实景分析…</p>}>
          <Vision plan={plan} onClose={exitScan} onDirty={setUnexported} />
        </Suspense>
      )}
      {paper && photo && (
        <Suspense fallback={<p className="storage-loading">正在读取纸张…</p>}>
          <Paper
            source={photo}
            onClose={exitScan}
            onApply={(page) => {
              if (change({ ...plan, ...page, scale: 0 })) {
                mode('scale');
                setPaper(false);
                requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
              }
            }}
          />
        </Suspense>
      )}
    </>
  );
}
