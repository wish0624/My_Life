import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, Modal } from '../components';
import { CoreMark } from '../system/CoreMark';
import { ItemPhoto } from '../storage/ItemPhoto';
import { furnitureEntryCount, searchDrawers } from '../storage/inventory';
import type { Home, Position } from '../storage/inventory';
import { cabinets, centres, rooms } from './plan';
import type { View } from './plan';
import type { Tour } from './tour';
import './house.css';

type Props = {
  home: Home;
  current?: string;
  hit: string;
  box: string;
  layer: number;
  reduced: boolean;
  locate(at: Position, id?: string): void;
  close(): void;
  list(): void;
  enableCloset(): Promise<void>;
};

const views = Object.keys(rooms) as View[];
function Search({ home, select, locate }: Pick<Props, 'home' | 'locate'> & { select(id: string): void }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const query = text.trim();
  const results =
    open && query ? searchDrawers(home, query).flatMap((at) => at.items.map((item) => ({ at, item }))) : [];
  const available = home.rooms.flatMap((r) => r.furniture).filter((f) => Object.hasOwn(cabinets, f.id));
  const dismiss = () => {
    setOpen(false);
    setText('');
    ref.current?.blur();
  };
  useEffect(() => {
    function focus(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || document.querySelector('dialog[open]')) return;
      if ((e.target as Element)?.closest('input,textarea,select,[contenteditable]')) return;
      if (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        ref.current?.focus();
      }
    }
    window.addEventListener('keydown', focus);
    return () => window.removeEventListener('keydown', focus);
  }, []);
  return (
    <div
      className={'lh-search lh-glass' + (open ? ' is-open' : '')}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        const keys = Array.from(e.currentTarget.querySelectorAll('button'));
        const i = keys.indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          dismiss();
        }
        if (e.key === 'Enter' && e.target === ref.current && query) {
          e.preventDefault();
          keys[0]?.click();
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          (keys[i + (e.key === 'ArrowDown' ? 1 : -1)] ?? ref.current)?.focus();
        }
      }}
    >
      <Icon name="search" size={17} />
      <input
        type="search"
        ref={ref}
        autoComplete="off"
        aria-label="全屋搜索"
        aria-keyshortcuts="/ Control+K Meta+K"
        placeholder="全屋搜索"
        value={text}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
      />
      {!open && <kbd>/</kbd>}
      {open && (
        <div
          className="lh-results lh-glass"
          onMouseDown={(e) => e.preventDefault()}
          role="region"
          aria-label="全屋搜索结果"
        >
          {query ? (
            <>
              {results.slice(0, 60).map(({ at, item }) => (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => {
                    dismiss();
                    locate(at, item.id);
                  }}
                >
                  <ItemPhoto item={item} fallback={<Icon name="box" size={21} />} />
                  <span>
                    <b>{item.name}</b>
                    <small>{at.path}</small>
                  </span>
                </button>
              ))}
              {!results.length && <p>没有找到匹配的物品</p>}
              {results.length > 60 && <p>还有 {results.length - 60} 项，可以再加一个关键词</p>}
            </>
          ) : (
            <>
              <p>直接打开家具</p>
              {available.map((f) => (
                <button
                  type="button"
                  key={f.id}
                  onClick={() => {
                    dismiss();
                    select(f.id);
                  }}
                >
                  <Icon name="cabinet" size={18} />
                  <b>{f.name}</b>
                  <small>{rooms[cabinets[f.id].room]}</small>
                </button>
              ))}
              {!available.some((f) => f.id === 'closet') && (
                <button
                  type="button"
                  onClick={() => {
                    dismiss();
                    select('closet');
                  }}
                >
                  <Icon name="cabinet" size={18} />
                  <b>卧室衣柜</b>
                  <small>卧室</small>
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function RoomStorage({ home, view, select }: { home: Home; view: View; select(id: string): void }) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const furniture = home.rooms.flatMap((room) => room.furniture);
  useEffect(() => {
    if (!open) return;
    function leave(e: Event) {
      if (!container.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', leave);
    document.addEventListener('focusin', leave);
    return () => {
      document.removeEventListener('pointerdown', leave);
      document.removeEventListener('focusin', leave);
    };
  }, [open]);
  return (
    <div
      className="lh-shelves"
      ref={container}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        type="button"
        ref={trigger}
        aria-label={rooms[view] + '收纳'}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name="cabinet" size={16} />
        收纳
      </button>
      {open && (
        <div className="lh-locations lh-glass" role="group" aria-label={rooms[view] + '的家具'}>
          {Object.entries(cabinets)
            .filter(([, c]) => c.room === view)
            .map(([id, c]) => {
              const item = furniture.find((f) => f.id === id);
              return (
                <button
                  type="button"
                  key={id}
                  onClick={() => {
                    setOpen(false);
                    select(id);
                  }}
                >
                  <b>{item?.name ?? c.label}</b>
                  <small>{item ? furnitureEntryCount(item) + ' 项' : id === 'closet' ? '未启用' : '已移除'}</small>
                  <Icon name="chevron" size={15} />
                </button>
              );
            })}
        </div>
      )}
    </div>
  );
}

function Stick({ move }: { move(x: number, y: number): void }) {
  const thumb = useRef<HTMLSpanElement>(null);
  const steer = (button: HTMLButtonElement, x: number, y: number) => {
    const r = button.getBoundingClientRect(),
      dx = x - r.left - r.width * 0.5,
      dy = y - r.top - r.height * 0.5;
    const divisor = Math.max(27, Math.hypot(dx, dy));
    move(dx / divisor, -dy / divisor);
    if (thumb.current)
      thumb.current.style.transform = 'translate(' + (25 * dx) / divisor + 'px,' + (25 * dy) / divisor + 'px)';
  };
  const stop = () => {
    move(0, 0);
    if (thumb.current) thumb.current.style.transform = '';
  };
  return (
    <button
      type="button"
      className="lh-stick lh-glass"
      aria-label="拖动摇杆行走"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        steer(e.currentTarget, e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) steer(e.currentTarget, e.clientX, e.clientY);
      }}
      onLostPointerCapture={stop}
      onPointerUp={stop}
      onPointerCancel={stop}
    >
      <span ref={thumb} />
    </button>
  );
}

export default function Lakehouse(props: Props) {
  const { home, current, layer, reduced, close, list, enableCloset } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const tour = useRef<Tour | null>(null);
  const pins = useRef(new Map<string, HTMLElement>());
  const [view, setView] = useState<View>('plan');
  const [night, setNight] = useState(false);
  const [help, setHelp] = useState(false);
  const [manual, setManual] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const selected = current && Object.hasOwn(cabinets, current) ? current : manual;
  const actions = useRef({ enter, select });
  const active = { view, selected, layer, night, reduced, panel: !!current, home, box: props.box, hit: props.hit };
  const latest = useRef(active);
  const previous = useRef<string | undefined>(undefined);

  function enter(next: View) {
    if (view === next && !current && !manual) tour.current?.reset();
    close();
    setManual('');
    setError('');
    setView(next);
  }
  function select(id: string, index = 0, itemId?: string, boxId?: string) {
    setManual('');
    setError('');
    for (const room of home.rooms) {
      const f = room.furniture.find((f) => f.id === id);
      if (!f) continue;
      props.locate({ roomId: room.id, drawerId: boxId ?? (f.drawers[index] ?? f.drawers[0]).id }, itemId);
      return;
    }
    close();
    setManual(id);
  }
  useLayoutEffect(() => {
    if (current && current !== previous.current) {
      setManual('');
      setError('');
    }
    previous.current = current;
    actions.current = { enter, select };
    latest.current = active;
    tour.current?.sync(active);
  });
  useEffect(() => {
    let cancelled = false;
    const task = requestAnimationFrame(async () => {
      try {
        const { createTour } = await import('./tour');
        if (cancelled) return;
        tour.current = createTour(
          canvas.current!,
          {
            enter: (v) => actions.current.enter(v),
            select: (id, index, itemId, boxId) => actions.current.select(id, index, itemId, boxId),
            project(id, x, y, visible) {
              const el = pins.current.get(id);
              if (!el) return;
              el.hidden = !visible;
              if (visible) {
                el.style.transform =
                  'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) translate(-50%,-50%)';
                el.dataset.side = x < 105 ? 'left' : x > canvas.current!.clientWidth - 105 ? 'right' : '';
              }
            },
            ready: () => {
              if (!cancelled) setReady(true);
            },
            failed: () => {
              if (!cancelled) setFailed(true);
            },
          },
          latest.current.home,
        );
        tour.current.sync(latest.current);
      } catch (e) {
        if (!cancelled) {
          console.error(e);
          setFailed(true);
        }
      }
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(task);
      tour.current?.dispose();
      tour.current = null;
    };
  }, [attempt]);
  useEffect(() => {
    const back = (e: KeyboardEvent) => {
      if (
        e.key !== 'Escape' ||
        e.defaultPrevented ||
        e.isComposing ||
        help ||
        current ||
        document.querySelector('dialog[open]')
      )
        return;
      if (manual) setManual('');
      else if (view !== 'plan') enter('plan');
    };
    window.addEventListener('keydown', back);
    return () => window.removeEventListener('keydown', back);
  });
  const inside = !!selected || view !== 'plan';
  return (
    <div className="lakehouse" data-inside={inside} data-night={night}>
      <canvas
        className="lh-viewport"
        key={attempt}
        ref={canvas}
        tabIndex={0}
        aria-label="湖畔居三维住宅，拖动调整视角，进入房间后使用 W A S D 行走"
      />
      <canvas className="lh-dissolve" aria-hidden="true" width="1" height="1" />
      <i
        className="lh-found"
        aria-hidden="true"
        hidden
        ref={(el) => {
          if (el) pins.current.set('found', el);
          else pins.current.delete('found');
        }}
      />
      {!failed && (
        <div className="lh-points" hidden={!ready || !!current || !!manual}>
          {[...Object.keys(centres), ...Object.keys(cabinets)].map((id) => {
            const c = cabinets[id];
            const label =
              (c && home.rooms.flatMap((r) => r.furniture).find((f) => f.id === id)?.name) ??
              c?.label ??
              rooms[id as View];
            return (
              <button
                key={id}
                type="button"
                className={c ? 'lh-point lh-object' : 'lh-point lh-room'}
                hidden
                aria-label={(c ? '打开' : '进入') + label}
                ref={(el) => {
                  if (el) pins.current.set(id, el);
                  else pins.current.delete(id);
                }}
                onClick={() => (c ? select(id) : enter(id as View))}
              >
                <i />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      )}
      <header className="lh-head">
        <a href="#storage" className="lh-brand lh-glass" aria-label="返回我的收纳箱" title="返回我的收纳箱">
          <CoreMark />
          <b>MyLife</b>
          <i />
          <h1 id="home-title">湖畔居</h1>
        </a>
        <div className="lh-tools">
          <Search {...props} select={select} />
          <button type="button" className="lh-glass" aria-label="全屋清单" title="全屋清单" onClick={list}>
            <Icon name="grid" size={18} />
          </button>
          <button
            type="button"
            className="lh-glass"
            aria-label={night ? '切换至日光' : '切换至傍晚'}
            title={night ? '切换至日光' : '切换至傍晚'}
            onClick={() => setNight(!night)}
          >
            <Icon name={night ? 'moon' : 'sun'} />
          </button>
          <button
            type="button"
            className="lh-glass"
            aria-label="漫游帮助"
            title="漫游帮助"
            onClick={() => setHelp(true)}
          >
            ?
          </button>
        </div>
      </header>
      {failed
        ? !current && (
            <section className="lh-message lh-glass" role="alert">
              <b>暂时无法显示三维住宅</b>
              <p>请检查网络和浏览器的 WebGL 2 支持。清单和搜索仍可使用。</p>
              <button
                className="hud-btn hud-btn--primary"
                onClick={() => {
                  setFailed(false);
                  setReady(false);
                  setAttempt(attempt + 1);
                }}
              >
                重新加载
              </button>
              <a className="hud-btn hud-btn--ghost" href="#storage">
                打开收纳箱
              </a>
            </section>
          )
        : !ready && (
            <div role="status" className="lh-loading">
              <CoreMark />
              正在布置湖畔居…
            </div>
          )}
      {!manual && !current && ready && !failed && (
        <>
          <nav className="lh-nav lh-glass" aria-label="住宅视角">
            {views.map((v) => (
              <button key={v} type="button" aria-pressed={v === view} onClick={() => enter(v)}>
                {v === 'plan' && <Icon name="cube" size={17} />}
                {rooms[v]}
              </button>
            ))}
            {view !== 'plan' && <RoomStorage key={view} home={home} view={view} select={select} />}
          </nav>
          <div className="lh-camera lh-glass">
            <button aria-label="缩小" onClick={() => tour.current?.zoom(1 / 1.17)}>
              <Icon name="minus" size={17} />
            </button>
            <button aria-label="放大" onClick={() => tour.current?.zoom(1.17)}>
              <Icon name="plus" size={17} />
            </button>
            <button aria-label="重置视角" onClick={() => tour.current?.reset()}>
              <Icon name="focus" size={17} />
            </button>
          </div>
          {view !== 'plan' && <Stick move={(x, y) => tour.current?.steer(x, y)} />}
          <div className="lh-guide">
            <span>{view === 'plan' ? '样板住宅 · 56.8 m²' : 'W A S D 行走'}</span>
            {view === 'plan' ? '拖动旋转，点房间进入' : '拖动环顾，点家具打开'}
          </div>
        </>
      )}
      {manual && !current && (
        <div className="lh-manual lh-glass">
          <b>{cabinets[manual].label}</b>
          {manual === 'closet' ? (
            <>
              <span>启用后将在收纳箱中新建卧室和衣柜</span>
              <button
                disabled={pending}
                className="hud-btn hud-btn--primary"
                onClick={async () => {
                  setPending(true);
                  try {
                    await enableCloset();
                  } catch (e) {
                    setError(e instanceof Error ? e.message : '无法启用衣柜');
                  } finally {
                    setPending(false);
                  }
                }}
              >
                启用衣柜收纳
              </button>
            </>
          ) : (
            <span>原家具已移除，可在收纳箱中查看回收站。</span>
          )}
          <button className="hud-btn hud-btn--ghost" disabled={pending} onClick={() => setManual('')}>
            关闭
          </button>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
      {help && (
        <Modal title="湖畔居漫游" theme="light" onClose={() => setHelp(false)}>
          <div className="lh-help">
            <p>这套三房间样板住宅长 8.6 米、宽 6.6 米，层高 2.8 米。室内布局固定，和收纳箱共用本机物品记录。</p>
            <p>
              <b>全景</b>　拖动旋转，滚轮或双指缩放。点房间进入，点家具查看收纳。
            </p>
            <p>
              <b>漫游</b>　拖动画面环顾，点空地或用 W A S D、触屏摇杆行走。按 Esc 逐级返回。
            </p>
            <p>
              <b>找物</b>　点底部「收纳」查看当前房间的家具，或按 /
              搜索「护照」或「编织线」。未绑定到样板家具的物品仅显示抽屉。
            </p>
            <p>
              <b>实物</b>
              　可点开抽屉里的护照、钥匙等示例，圆环标出选中的物品。部分层位配有模型，实际数量和自建物品以清单为准。
            </p>
            <a href="#storage" className="hud-btn hud-btn--primary">
              返回我的收纳箱
            </a>
          </div>
        </Modal>
      )}
    </div>
  );
}
