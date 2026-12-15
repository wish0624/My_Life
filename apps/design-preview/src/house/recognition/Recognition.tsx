import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { hosted } from '../../cloud';
import { Icon } from '../../components';
import Drawing from '../Drawing';
import { area, type FloorPlan } from '../floorPlan';
import { cleanEdits, editedDraft, type Edits } from './review';
import { defaultOptions, scan, type Options } from './scan';
import type { Candidate } from './recognize';
import './recognition.css';

const Shell = lazy(() => import('../Shell'));
type Props = {
  source: FloorPlan;
  example: boolean;
  onClose: () => void;
  onAdopt: (plan: FloorPlan) => void;
};
type ScanState =
  | { status: 'scanning' }
  | { status: 'error'; reason: string }
  | { status: 'ready'; draft: Candidate };

function Settings({
  options,
  changed,
  run,
  open,
}: {
  options: Options;
  changed: boolean;
  run: (value: Options) => void;
  open: boolean;
}) {
  const [values, setValues] = useState(options);
  return (
    <details className="scan-settings" open={open}>
      <summary>
        <Icon name="sliders" size={17} />
        调整识别设置
        <Icon name="chevron" size={15} />
      </summary>
      <p>家具被圈成房间时选粗墙优先。漏掉浅色隔墙时选细线优先。</p>
      <select
        aria-label="墙线识别方式"
        value={values.preset}
        onChange={(e) => setValues({ ...values, preset: e.target.value as Options['preset'] })}
      >
        <option value="normal">自动区分墙线</option>
        <option value="thick">粗墙优先</option>
        <option value="thin">细线优先</option>
      </select>
      <label>
        <input
          type="checkbox"
          checked={values.straighten}
          onChange={(e) => setValues({ ...values, straighten: e.target.checked })}
        />
        校正轻微倾斜
      </label>
      <button
        onClick={() => {
          if (!changed || window.confirm('重新识别将清除这次核对中的修改，继续吗？')) run({ ...values });
        }}
      >
        <Icon name="refresh" size={16} />
        重新识别
      </button>
    </details>
  );
}

export default function Recognition({ source, example, onClose, onAdopt }: Props) {
  const [options, setOptions] = useState(defaultOptions);
  const [state, setState] = useState<ScanState>({ status: 'scanning' });
  const [edits, setEdits] = useState(cleanEdits);
  const [keep, setKeep] = useState(!hosted || !!source.photo?.startsWith('/api/'));
  const [view, setView] = useState<'scan' | 'original' | '3d'>('scan');
  const [tab, setTab] = useState<'rooms' | 'openings'>('rooms');
  const [active, select] = useState('');
  const [focused, focus] = useState('');
  const [walking, setWalking] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const result = state.status === 'ready' ? state.draft : null;
  const data = useMemo(() => result && editedDraft(result.plan, edits), [edits, result]);
  const chosen = data?.plan.rooms.find((r) => r.id === active)?.id ?? data?.plan.rooms[0]?.id ?? '';
  const touched = !!(
    Object.keys(edits.names).length ||
    Object.keys(edits.openings).length ||
    edits.excluded.size
  );
  function discard() {
    if (!touched || window.confirm('放弃本次识别中的修改，返回原图纸？')) onClose();
  }
  useEffect(() => {
    const controller = new AbortController();
    back.current?.focus({ preventScroll: true });
    void scan(source, options, controller.signal)
      .then((draft) => {
        if (controller.signal.aborted) return;
        select(draft.plan.rooms[0].id);
        focus(draft.plan.openings?.[0]?.id ?? '');
        setState({ status: 'ready', draft });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setState({
            status: 'error',
            reason: error instanceof Error ? error.message : '图纸读取失败，请更换图片。',
          });
      });
    return () => controller.abort();
  }, [options, source]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (walking) setWalking(false);
        else if (e.target instanceof HTMLInputElement) e.target.blur();
        else discard();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') e.preventDefault();
    }
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  });
  function run(value: Options) {
    setState({ status: 'scanning' });
    setOptions(value);
    setEdits(cleanEdits());
    setTab('rooms');
    setView('scan');
    panel.current?.scrollTo(0, 0);
  }
  function target(id: string, section: typeof tab) {
    setTab(section);
    if (section === 'rooms') select(id);
    else focus(id);
    requestAnimationFrame(() =>
      panel.current?.querySelector('[data-target="' + id + '"]')?.scrollIntoView({ block: 'nearest' }),
    );
  }
  function apply() {
    if (!data || data.issue) return;
    const plan = { ...data.plan };
    if (!keep) delete plan.photo;
    onAdopt(plan);
  }
  const locations = result?.plan.openings ?? [];
  const pins = tab === 'openings' ? new Map(locations.map((o, i) => [o.id, i + 1])) : undefined;
  const featureCount = data?.plan.openings?.length ?? 0;
  const needsCheck = result?.uncertain.some(
    (id) => !edits.openings[id] && data?.plan.openings?.some((o) => o.id === id),
  );
  const doors = data?.plan.openings?.filter((o) => o.kind === 'door').length ?? 0;
  const total = data?.plan.rooms.reduce((n, r) => n + area(r.points, data.plan.scale), 0) ?? 0;
  const title = result ? '核对户型' : '识别户型';
  const hint =
    view === 'original'
      ? '对照底图，切回识别图核对轮廓'
      : view === '3d'
        ? '拖动旋转，滚轮或双指缩放'
        : tab === 'rooms'
          ? '点选房间，核对名称与范围'
          : '点图上编号，核对门窗类型';
  return (
    <div className="fp scan" data-walking={walking}>
      <header>
        <button ref={back} className="scan-back" aria-label="退出识别" title="退出识别" onClick={discard}>
          <Icon name="chevron" />
        </button>
        <h1 id="home-title">{title}</h1>
        <span>{example ? '示例图 · 已定标' : '本机处理'}</span>
        <button onClick={discard}>取消</button>
        <button className="fp-primary" disabled={!data || !!data.issue} onClick={apply}>
          采用草图
        </button>
      </header>
      <section className="fp-work">
        <div className="fp-switch">
          <button aria-pressed={view === 'original'} disabled={!data} onClick={() => setView('original')}>
            底图
          </button>
          <button aria-pressed={view === 'scan'} disabled={!data} onClick={() => setView('scan')}>
            识别图
          </button>
          <button aria-pressed={view === '3d'} disabled={!data || !!data.issue} onClick={() => setView('3d')}>
            <Icon name="cube" size={17} />
            三维
          </button>
        </div>
        <div className="fp-paper">
          {view === '3d' && data && !data.issue ? (
            <Suspense fallback={<p>正在生成模型…</p>}>
              <Shell
                plan={data.plan}
                selected={chosen}
                choose={select}
                walking={walking}
                setWalking={setWalking}
              />
            </Suspense>
          ) : (
            <Drawing
              plan={data?.overlay ?? source}
              active={active}
              review={{
                original: !data || view === 'original',
                excluded: edits.excluded,
                pins,
                focused,
                select: (id) => target(id, 'openings'),
              }}
              choose={(id) => target(id, 'rooms')}
            />
          )}
          {state.status === 'scanning' && (
            <div role="status" className="scan-loading">
              <Icon name="focus" />
              正在分析墙线与洞口…
            </div>
          )}
        </div>
        <div className="fp-foot">
          {data?.issue ? (
            <span role="alert">{data.issue}</span>
          ) : (
            <span>{result ? hint : '识别在当前设备完成'}</span>
          )}
        </div>
      </section>
      <aside ref={panel} aria-label="识别结果">
        {state.status === 'error' && (
          <div className="scan-error">
            <h2>未生成草图</h2>
            <p role="alert">{state.reason}</p>
            <button className="fp-primary" onClick={onClose}>
              返回图纸
            </button>
          </div>
        )}
        {result && data && (
          <>
            <div role="status" className="scan-summary">
              <div>
                <strong>{total.toFixed(2)}</strong> ㎡
              </div>
              <span>
                {data.plan.rooms.length} 个房间 · {doors} 扇门 · {featureCount - doors} 扇窗
              </span>
            </div>
            {!!result.rotation && (
              <p>
                已校正倾斜 {Math.abs((result.rotation * 180) / Math.PI).toFixed(1)}°，可在识别设置中关闭。
              </p>
            )}
            {result.skipped > 0 && (
              <p className="scan-warn">
                已略过 {result.skipped} 处重叠或不完整的轮廓与洞口，请对照底图补画。
              </p>
            )}
            <div className="scan-tabs">
              <button aria-pressed={tab === 'rooms'} onClick={() => setTab('rooms')}>
                房间
              </button>
              <button aria-pressed={tab === 'openings'} onClick={() => setTab('openings')}>
                门窗{needsCheck && <i aria-hidden="true" />}
              </button>
            </div>
            {tab === 'rooms' ? (
              <div className="scan-items" aria-label="候选房间">
                {data.overlay.rooms.map((r, i) => {
                  const included = !edits.excluded.has(r.id);
                  return (
                    <div
                      className="scan-item"
                      key={r.id}
                      data-target={r.id}
                      data-active={r.id === active}
                      data-skipped={!included}
                    >
                      <input
                        type="checkbox"
                        aria-label={'保留房间 ' + (i + 1)}
                        checked={included}
                        onChange={() => {
                          const excluded = new Set(edits.excluded);
                          if (included) excluded.add(r.id);
                          else excluded.delete(r.id);
                          setEdits({ ...edits, excluded });
                          select(r.id);
                          if (included && data.plan.rooms.length === 1) setView('scan');
                        }}
                      />
                      <input
                        aria-label={'候选房间 ' + (i + 1) + ' 名称'}
                        maxLength={24}
                        value={edits.names[r.id] ?? r.name}
                        onFocus={() => {
                          select(r.id);
                          if (view !== 'scan') setView('scan');
                        }}
                        onChange={(e) =>
                          setEdits({ ...edits, names: { ...edits.names, [r.id]: e.target.value } })
                        }
                        disabled={!included}
                      />
                      <button
                        aria-label={'定位房间 ' + (i + 1)}
                        onClick={() => {
                          select(r.id);
                          setView('scan');
                        }}
                      >
                        {area(r.points, data.plan.scale).toFixed(2)} ㎡
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="scan-items" aria-label="候选门窗">
                {!locations.length && <p>未找到明显的墙线缺口。采用后可在「墙体与洞口」中添加门窗。</p>}
                {locations.map((o, i) => {
                  const kind = edits.openings[o.id] ?? o.kind;
                  const missing = kind !== 'skip' && !data.plan.openings?.some((other) => other.id === o.id);
                  const uncertain = result.uncertain.includes(o.id) && !edits.openings[o.id] && !missing;
                  return (
                    <div
                      className="scan-item scan-opening"
                      key={o.id}
                      data-target={o.id}
                      data-active={focused === o.id}
                      data-skipped={kind === 'skip' || missing}
                    >
                      <button
                        aria-label={'定位洞口 ' + (i + 1)}
                        onClick={() => {
                          focus(o.id);
                          setView('scan');
                        }}
                      >
                        <b>{i + 1}</b>
                        {o.width.toFixed(2)} m{missing && <small>未保留</small>}
                      </button>
                      {uncertain && (
                        <button
                          className="scan-verify"
                          aria-label={'确认洞口 ' + (i + 1) + ' 的类型'}
                          onClick={() => {
                            focus(o.id);
                            setEdits({ ...edits, openings: { ...edits.openings, [o.id]: o.kind } });
                          }}
                        >
                          确认{kind === 'door' ? '门' : '窗'}
                        </button>
                      )}
                      <select
                        aria-label={'洞口 ' + (i + 1) + ' 类型'}
                        value={kind}
                        onFocus={() => {
                          focus(o.id);
                          if (view === 'original') setView('scan');
                        }}
                        onChange={(e) =>
                          setEdits({
                            ...edits,
                            openings: {
                              ...edits.openings,
                              [o.id]: e.target.value as Edits['openings'][string],
                            },
                          })
                        }
                      >
                        <option value="door">门</option>
                        <option value="window">窗</option>
                        <option value="skip">忽略</option>
                      </select>
                    </div>
                  );
                })}
              </div>
            )}
            <p>
              {tab === 'rooms'
                ? '可改名或取消勾选。采用后可移动墙线、补画房间，保存前仍可撤销。'
                : '类型由线条和缺口宽度推测。洞口高度为预设值，采用后可调整。'}
            </p>
            <label className="scan-keep">
              <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
              {hosted ? '保存户型时同步底图到账号' : '随户型保留底图'}
            </label>
          </>
        )}
        {state.status !== 'scanning' && (
          <Settings options={options} changed={touched} run={run} open={!result} />
        )}
      </aside>
    </div>
  );
}
