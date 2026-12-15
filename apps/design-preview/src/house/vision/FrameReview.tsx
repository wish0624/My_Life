import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../components';
import { hasVisibleText } from '../../names';
import type { FloorPlan } from '../floorPlan';
import type { Rect } from './detect';
import { timestamp } from './frames';
import { maxFrames, type Frame, type Session } from './media';
import Overlay from './Overlay';
import Magnifier from './Magnifier';
import { amend, groups, link, matches, newMark, observations, suggestions, type Mark } from './review';

type Props = {
  plan: FloorPlan;
  session: Session;
  heading: ReactNode;
  dirty: (value: boolean) => void;
  reset: () => void;
  close: () => void;
};

export default function FrameReview({ plan, session, heading, dirty, reset, close }: Props) {
  const [frames, setFrames] = useState(session.frames);
  const [frame, setFrame] = useState(frames[0]);
  const [items, setItems] = useState(() => frames.flatMap(suggestions));
  const [history, setHistory] = useState<{ items: Mark[]; frame: Frame; id: string }[]>([]);
  const [id, select] = useState('');
  const [tool, setTool] = useState<'boxes' | 'original' | 'add'>('boxes');
  const [summary, setSummary] = useState(false);
  const [seeking, seek] = useState(false);
  const [expanded, expand] = useState(false);
  const magnify = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);
  const [clock, setClock] = useState(0);
  const [busy, lock] = useState(false);
  const [issue, report] = useState('');
  const [exported, setExported] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  const panel = useRef<HTMLElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const video = !!session.videoUrl;
  const current = items.filter((m) => m.time === frame.time);
  const active = current.find((m) => m.id === id) ?? current[0];
  const confirmed = groups(items);
  const valid = confirmed.length > 0 && confirmed.every((group) => hasVisibleText(group[0].name));
  const similar = video && active && !active.group ? matches(confirmed, active) : [];
  const peers = active?.group ? confirmed.find((group) => group[0].group === active.group)! : [];
  const labels = (m: Mark) => plan.rooms.find((r) => r.id === m.room)?.name ?? '未指定房间';
  const hint =
    tool === 'original'
      ? '原始画面'
      : tool === 'add'
        ? '拖出物品的范围，或轻点放置标记'
        : active
          ? '选编号核对物品，拖动选框或四角调整范围'
          : '可用「补框」手动标出物品';

  function change(next: Mark[]) {
    setHistory([...history.slice(-29), { items, frame, id: active?.id ?? '' }]);
    setItems(next);
    dirty(true);
    setExported(false);
  }
  function undo() {
    const previous = history.at(-1);
    if (!previous || busy) return;
    setHistory(history.slice(0, -1));
    setItems(previous.items);
    jump(previous.frame, previous.id);
    dirty(true);
    setExported(false);
  }
  function jump(next: Frame, selected = '') {
    setFrame(next);
    select(selected);
    setSummary(false);
    setTool('boxes');
    seek(false);
    report('');
    panel.current?.scrollTo(0, 0);
  }
  function locate(m: Mark, fromList = false) {
    jump(frames.find((f) => f.time === m.time)!, m.id);
    if (!fromList && panel.current && panel.current.clientHeight > 600)
      requestAnimationFrame(() =>
        panel.current?.querySelector('[data-selected="true"]')?.scrollIntoView({ block: 'nearest' }),
      );
  }
  function add(box: Rect) {
    const item = newMark(frame.time, box);
    change([item, ...items]);
    locate(item, true);
    if (!expanded) requestAnimationFrame(() => field.current?.focus({ preventScroll: true }));
  }
  const overlay = {
    frame,
    active,
    items: current,
    choose: locate,
    add,
    move: (m: Mark, box: Rect) => change(amend(items, m, { box })),
  };
  function finishDetail() {
    expand(false);
    requestAnimationFrame(() => {
      const target = active && !hasVisibleText(active.name) ? field : magnify;
      target.current?.focus({ preventScroll: true });
    });
  }
  function toggle(item: Mark) {
    if (!hasVisibleText(item.name) && !item.group) return;
    change(amend(items, item, { group: item.group ? undefined : crypto.randomUUID() }));
  }
  function download() {
    if (!valid) return;
    const content = observations(items, plan, video, session.example);
    const a = document.createElement('a');
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }),
    );
    a.href = url;
    a.download = 'MyLife-实景清单.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    dirty(false);
    setExported(true);
  }
  function stepTime(by: number) {
    const v = player.current;
    if (!v || busy || !Number.isFinite(v.duration)) return;
    v.pause();
    v.currentTime = Math.max(0, Math.min(v.duration - 0.02, v.currentTime + by));
  }
  async function take() {
    const element = player.current;
    if (!element || busy || element.seeking || element.readyState < 2) return;
    element.pause();
    const time = Math.min(element.currentTime, Math.max(0, element.duration - 0.02));
    const seen = frames.find((f) => Math.abs(f.time - time) < 0.025);
    if (seen) {
      jump(seen);
      return;
    }
    lock(true);
    report('');
    try {
      const added = await session.take(time);
      setFrames([...frames, added].sort((a, b) => a.time - b.time));
      setItems([...items, ...suggestions(added)]);
      setHistory([]);
      jump(added);
    } catch {
      report('无法读取这一帧，请换个时间点。');
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    strip.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [frame, seeking]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (expanded || e.isComposing || e.defaultPrevented) return;
      const text = e.target instanceof Element && e.target.closest('input,select,textarea,video');
      if (e.key === 'Escape') {
        e.preventDefault();
        if (text && e.target instanceof HTMLElement) e.target.blur();
        else if (seeking && !busy) seek(false);
        else if (tool !== 'boxes') setTool('boxes');
        else if (summary) setSummary(false);
        else close();
      }
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === 's') {
          e.preventDefault();
          download();
        }
        if (!text && !seeking && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          undo();
        }
      }
    }
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  });
  return (
    <>
      <header>
        {heading}
        <button disabled={busy} onClick={reset}>
          更换
        </button>
        <button disabled={!history.length || seeking} aria-label="撤销核对修改" title="撤销" onClick={undo}>
          <Icon name="undo" size={17} />
        </button>
        <button className="fp-primary" disabled={!valid || busy} onClick={download}>
          导出清单{confirmed.length ? ' · ' + confirmed.length : ''}
        </button>
      </header>
      <section className="vision-main" data-film={video}>
        {seeking ? (
          <>
            <div className="vision-tools">
              <button
                disabled={busy}
                onClick={() => {
                  seek(false);
                  report('');
                }}
              >
                返回
              </button>
              <button className="fp-primary" disabled={busy || !ready} onClick={take}>
                {busy ? '分析中…' : '分析当前帧'}
              </button>
            </div>
            <video
              ref={player}
              controls
              playsInline
              muted
              preload="auto"
              src={session.videoUrl}
              aria-label="选择视频画面"
              inert={busy}
              onLoadedMetadata={(e) => {
                if (frame.time > 0) e.currentTarget.currentTime = frame.time;
              }}
              onError={() => report('视频无法播放，请返回已选画面。')}
              onLoadedData={() => setReady(true)}
              onSeeking={() => setReady(false)}
              onSeeked={() => setReady(true)}
              onTimeUpdate={(e) => setClock(e.currentTarget.currentTime)}
            />
            {issue ? (
              <p role="alert">{issue}</p>
            ) : (
              <div className="vision-step">
                <button onClick={() => stepTime(-0.1)} disabled={!ready || busy} aria-label="后退 0.1 秒">
                  − 0.1 秒
                </button>
                <output>{timestamp(clock)}</output>
                <button onClick={() => stepTime(0.1)} disabled={!ready || busy} aria-label="前进 0.1 秒">
                  + 0.1 秒
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="vision-tools">
              <div className="fp-switch">
                <button aria-pressed={tool === 'original'} onClick={() => setTool('original')}>
                  原图
                </button>
                <button aria-pressed={tool === 'boxes'} onClick={() => setTool('boxes')}>
                  识别框
                </button>
              </div>
              <button aria-pressed={tool === 'add'} onClick={() => setTool(tool === 'add' ? 'boxes' : 'add')}>
                <Icon name={tool === 'add' ? 'close' : 'plus'} size={15} />
                {tool === 'add' ? '取消' : '补框'}
              </button>
              {video && (
                <button
                  className="vision-seek"
                  onClick={() => {
                    setReady(false);
                    setClock(frame.time);
                    seek(true);
                  }}
                  disabled={frames.length >= maxFrames}
                  title={'最多可保留 ' + maxFrames + ' 个画面'}
                >
                  <Icon name="focus" size={16} />
                  选帧
                </button>
              )}
              <button
                className="vision-expand"
                aria-label="放大核对"
                title="放大核对"
                aria-haspopup="dialog"
                ref={magnify}
                onClick={() => {
                  setSummary(false);
                  setTool('boxes');
                  expand(true);
                }}
              >
                <Icon name="search" size={16} />
                <span>放大</span>
              </button>
            </div>
            <div className="vision-image">
              {expanded ? (
                <Magnifier
                  {...overlay}
                  time={video ? timestamp(frame.time) : undefined}
                  undo={history.at(-1)?.frame === frame ? undo : undefined}
                  done={finishDetail}
                />
              ) : (
                <Overlay key={frame.time + '-' + tool} {...overlay} tool={tool} />
              )}
            </div>
            <p role="status">
              {hint}
              {tool === 'add' && (
                <button className="vision-center" onClick={() => add({ x: 0.35, y: 0.35, w: 0.3, h: 0.3 })}>
                  居中添加
                </button>
              )}
            </p>
            {video && (
              <div className="vision-strip" ref={strip} aria-label="视频画面">
                {frames.map((f) => (
                  <button
                    key={f.time}
                    aria-pressed={f === frame}
                    aria-label={'画面 ' + timestamp(f.time)}
                    onClick={() => jump(f)}
                  >
                    <img src={f.thumb} alt="" />
                    <span>{timestamp(f.time)}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </section>
      <aside ref={panel} aria-label="实景识别结果" inert={seeking}>
        <div className="vision-tabs">
          <button onClick={() => setSummary(false)} aria-pressed={!summary}>
            当前画面 · {current.length}
          </button>
          <button onClick={() => setSummary(true)} aria-pressed={summary}>
            已核对 · {confirmed.length}
          </button>
        </div>
        {exported && <p role="status">已生成 JSON 清单，不含原图或视频。</p>}
        {summary ? (
          <>
            {!confirmed.length && <p>核对名称和房间后，点「加入清单」。只导出已核对的物品。</p>}
            {confirmed.map((group) => {
              const first = group[0];
              return (
                <div className="vision-record" key={first.group}>
                  <button onClick={() => locate(first, true)}>
                    <b>{first.name || '请补全名称'}</b>
                    <small>{labels(first)}</small>
                    <Icon name="chevron" size={15} />
                  </button>
                  {video && (
                    <div>
                      {group.map((m) => (
                        <button key={m.id} onClick={() => locate(m, true)}>
                          {timestamp(m.time)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {!!confirmed.length && (
              <p>
                点击物品回看标记。导出内容包含名称、房间、标记范围和视频时间点，不含素材，也不会写入收纳记录。
              </p>
            )}
          </>
        ) : (
          <>
            {frame.manualOnly && (
              <p role="alert">
                本机模型未能运行。仍可手动补框，请检查浏览器的 WebAssembly 支持和资源加载情况。
              </p>
            )}
            {!active ? (
              <p>{frame.manualOnly ? '' : '当前画面没有可用的候选。'}点「补框」，在画面上标出物品。</p>
            ) : (
              <>
                <div className="vision-fields">
                  <label>
                    <span aria-hidden="true">{current.indexOf(active) + 1} · </span>物品名称
                    <input
                      ref={field}
                      maxLength={36}
                      value={active.name}
                      placeholder="输入名称"
                      onChange={(e) => change(amend(items, active, { name: e.currentTarget.value }))}
                    />
                  </label>
                  <label>
                    所属房间
                    <select
                      value={active.room}
                      onChange={(e) => change(amend(items, active, { room: e.currentTarget.value }))}
                    >
                      <option value="">未指定</option>
                      {plan.rooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {!hasVisibleText(active.name) && <p role="alert">请填写物品名称。</p>}
                {!!similar.length && (
                  <div className="vision-matches">
                    <span>其他画面有相似物品，是同一件吗？</span>
                    {similar.map(([m]) => (
                      <button key={m.id} onClick={() => change(link(items, active, m))}>
                        <b>
                          {m.name || '未命名'} · {timestamp(m.time)}
                        </b>
                        合为一件
                      </button>
                    ))}
                  </div>
                )}
                {peers.length > 1 && <p>已关联 {peers.length} 个画面。名称和房间会一起更新。</p>}
                <div className="vision-act">
                  <button
                    className={active.group ? '' : 'fp-primary'}
                    onClick={() => toggle(active)}
                    disabled={!active.group && !hasVisibleText(active.name)}
                  >
                    <Icon name={active.group ? 'minus' : 'check'} size={16} />
                    {active.group
                      ? peers.length > 1
                        ? '取消关联'
                        : '移出清单'
                      : similar.length
                        ? '作为另一件加入'
                        : '加入清单'}
                  </button>
                  <button
                    onClick={() => {
                      change(items.filter((item) => item !== active));
                      select('');
                    }}
                  >
                    忽略
                  </button>
                </div>
                <div className="vision-items">
                  {current.map((m, i) => (
                    <button
                      key={m.id}
                      data-selected={m === active}
                      aria-pressed={m === active}
                      onClick={() => locate(m, true)}
                    >
                      <span>{i + 1}</span>
                      <b>{m.name || '未命名'}</b>
                      <small>
                        {!m.initial
                          ? '手动'
                          : m.name !== m.initial.name
                            ? '已改名'
                            : Math.round(m.initial.score * 100) + '%'}
                      </small>
                      {m.group && <Icon name="check" size={15} />}
                    </button>
                  ))}
                </div>
              </>
            )}
            <p>
              {video
                ? '选出 ' + frames.length + ' 个画面。不同角度可能拍到同一件物品，请核对后合并。'
                : '百分比为模型分数，可能误判或漏检。'}
              只导出已加入清单的物品，不上传素材。
            </p>
          </>
        )}
      </aside>
    </>
  );
}
