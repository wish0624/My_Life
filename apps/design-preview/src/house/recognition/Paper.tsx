import { useEffect, useRef, useState, type PointerEvent as Pointer } from 'react';
import { Icon } from '../../components';
import type { XY } from '../floorPlan';
import {
  findPage,
  fullPage,
  paperSize,
  projection,
  project,
  quadIssue,
  rectify,
  type Quad,
} from './perspective';
import './paper.css';

type Page = { photo: string; width: number; height: number };
type Props = { source: string; onClose: () => void; onApply: (value: Page) => void };
const corners = ['左上', '右上', '右下', '左下'];
const clamp = (n: number) => Math.max(0, Math.min(1, n));
function raster(image: HTMLImageElement, limit: number) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight));
  const width = (canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)));
  const height = (canvas.height = Math.max(1, Math.round(image.naturalHeight * scale)));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('当前浏览器无法处理图片。');
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);
  return { width, height, pixels: ctx.getImageData(0, 0, width, height).data };
}
export default function Paper({ source, onClose, onApply }: Props) {
  const [image, setImage] = useState<HTMLImageElement>();
  const [quad, setQuad] = useState(fullPage);
  const [automatic, setAutomatic] = useState<Quad | null>(null);
  const [active, focus] = useState(0);
  const [dragging, drag] = useState<number>();
  const [ratio, setRatio] = useState('estimate');
  const [wide, setWide] = useState(''),
    [high, setHigh] = useState('');
  const [busy, lock] = useState(false);
  const [preview, show] = useState<Page>();
  const [error, report] = useState('');
  const back = useRef<HTMLButtonElement>(null);
  const job = useRef<AbortController | null>(null);
  useEffect(() => {
    back.current?.focus({ preventScroll: true });
    let live = true;
    const img = new Image();
    img.src = source;
    void img
      .decode()
      .then(() => {
        if (!live) return;
        setImage(img);
        const page = findPage(raster(img, 480));
        setAutomatic(page);
        setQuad(page ?? fullPage);
      })
      .catch(() => {
        if (live) report('无法读取底图，请重新导入。');
      });
    return () => {
      live = false;
      job.current?.abort();
    };
  }, [source]);
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (e.isComposing || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (preview) show(undefined);
        else onClose();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') e.preventDefault();
    }
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  });
  const size = paperSize(quad, image?.naturalWidth ?? 1, image?.naturalHeight ?? 1);
  const aspect =
    ratio === 'estimate'
      ? size.w / size.h
      : ratio === 'custom'
        ? Number(wide) / Number(high)
        : ratio === 'wide'
          ? Math.SQRT2
          : 1 / Math.SQRT2;
  const issue =
    quadIssue(quad) ||
    (ratio === 'custom' && !(Number(wide) > 0 && Number(high) > 0) ? '请填写纸张的宽和高。' : '') ||
    (!(aspect >= 0.12 && aspect <= 8) ? '请检查纸张宽高比例。' : '');
  const matrix = !issue && projection(quad);
  function place(i: number, x: number, y: number) {
    const next: Quad = [...quad];
    next[i] = [clamp(x), clamp(y)];
    setQuad(next);
    focus(i);
    report('');
  }
  function point(e: Pointer<HTMLDivElement>, i: number) {
    const b = e.currentTarget.getBoundingClientRect();
    place(i, (e.clientX - b.x) / b.width, (e.clientY - b.y) / b.height);
  }
  async function render() {
    if (busy || !image || issue) return;
    const request = (job.current = new AbortController());
    report('');
    lock(true);
    try {
      const { pixels, width, height } = await rectify(raster(image, 2400), quad, aspect, request.signal);
      if (request.signal.aborted) return;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      const data = ctx.createImageData(width, height);
      data.data.set(pixels);
      ctx.putImageData(data, 0, 0);
      show({ photo: canvas.toDataURL('image/webp', 0.95), width, height });
    } catch (e) {
      if (!request.signal.aborted) report(e instanceof Error ? e.message : '校正失败，请调整四角。');
    } finally {
      if (!request.signal.aborted) lock(false);
    }
  }
  const draw = (p: XY) => p[0] * 1000 + ',' + p[1] * 1000;
  const viewRatio = preview
    ? preview.width / preview.height
    : image
      ? image.naturalWidth / image.naturalHeight
      : 1;
  return (
    <div className="fp paper">
      <header>
        <button ref={back} className="paper-back" aria-label="取消校正" onClick={onClose}>
          <Icon name="chevron" />
        </button>
        <h1 id="home-title">裁切与拉正</h1>
        <span>本机处理</span>
        {preview ? (
          <>
            <button onClick={() => show(undefined)}>调整</button>
            <button className="fp-primary" onClick={() => onApply(preview)}>
              使用校正图
            </button>
          </>
        ) : (
          <button className="fp-primary" onClick={render} disabled={busy || !!issue || !image}>
            {busy ? '校正中…' : '预览校正'}
          </button>
        )}
      </header>
      <section className="fp-work">
        <div className="paper-surface">
          {image && (
            <div
              className="paper-img"
              data-preview={!!preview}
              style={{ aspectRatio: viewRatio, width: 'min(100cqw, ' + viewRatio * 100 + 'cqh)' }}
              onPointerDown={(e) => {
                if (preview || busy || !e.isPrimary || e.button !== 0) return;
                const index = (e.target as HTMLElement).closest('button')?.dataset.index;
                const i = index === undefined ? active : Number(index);
                drag(i);
                focus(i);
                e.currentTarget.setPointerCapture(e.pointerId);
                if (index === undefined) point(e, i);
              }}
              onPointerMove={(e) => {
                if (e.isPrimary && dragging !== undefined) point(e, dragging);
              }}
              onPointerUp={(e) => {
                if (e.isPrimary && dragging !== undefined) {
                  drag(undefined);
                  focus((dragging + 1) % 4);
                }
              }}
              onLostPointerCapture={() => drag(undefined)}
            >
              <img
                src={preview?.photo ?? source}
                draggable={false}
                alt={preview ? '拉正后的图纸' : '待校正的底图'}
              />
              {!preview && (
                <>
                  <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
                    <path
                      d={'M0 0 H1000 V1000 H0Z M' + quad.map(draw).join(' L') + 'Z'}
                      fill="#0e251ea6"
                      fillRule="evenodd"
                    />
                    <polygon
                      points={quad.map(draw).join(' ')}
                      stroke={issue ? '#aa4924' : '#1c7857'}
                      fill="none"
                      strokeWidth={2.5}
                      vectorEffect="non-scaling-stroke"
                    />
                    {matrix &&
                      [1 / 3, 2 / 3].map((t) => (
                        <path
                          key={t}
                          d={
                            'M' +
                            draw(project(matrix, t, 0)) +
                            ' L' +
                            draw(project(matrix, t, 1)) +
                            ' M' +
                            draw(project(matrix, 0, t)) +
                            ' L' +
                            draw(project(matrix, 1, t))
                          }
                          vectorEffect="non-scaling-stroke"
                          stroke="#1c785766"
                          fill="none"
                          strokeDasharray="5 5"
                        />
                      ))}
                  </svg>
                  {quad.map(([x, y], i) => (
                    <button
                      key={i}
                      data-index={i}
                      style={{ left: x * 100 + '%', top: y * 100 + '%' }}
                      aria-pressed={active === i}
                      aria-label={'移动' + corners[i] + '角'}
                      onFocus={() => focus(i)}
                      onKeyDown={(e) => {
                        const by = e.shiftKey ? 0.01 : 0.001;
                        const offset: Record<string, XY> = {
                          ArrowUp: [0, -by],
                          ArrowDown: [0, by],
                          ArrowLeft: [-by, 0],
                          ArrowRight: [by, 0],
                        };
                        const d = offset[e.key];
                        if (d) {
                          e.preventDefault();
                          place(i, x + d[0], y + d[1]);
                        }
                      }}
                    >
                      {i + 1}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
        <div className="fp-foot">
          {error || issue ? (
            <span role="alert">{error || issue}</span>
          ) : (
            <span>{preview ? '请核对横竖墙线和纸张比例' : '将四个编号对准图纸的四角'}</span>
          )}
        </div>
      </section>
      <aside aria-label="校正设置" inert={busy}>
        {preview ? (
          <>
            <h2>校正预览</h2>
            <p>使用后只替换当前草稿的底图，可撤销。请在新图上重新选择两点，输入实测长度。</p>
            <p>如果房间有拉伸，请返回调整纸张宽高比。</p>
          </>
        ) : (
          <>
            <h2>{automatic ? '核对纸张边缘' : '选取纸张四角'}</h2>
            <p>拖动编号，或选中角点后点图定位。键盘方向键可微调。</p>
            <div className="paper-order">
              {corners.map((name, i) => (
                <button key={name} aria-pressed={active === i} onClick={() => focus(i)}>
                  {i + 1} {name}
                </button>
              ))}
            </div>
            <div className="paper-reset">
              {automatic && <button onClick={() => setQuad(automatic)}>自动找边</button>}
              <button onClick={() => setQuad(fullPage)}>整张图片</button>
            </div>
            <label>
              纸张宽高比
              <select value={ratio} onChange={(e) => setRatio(e.currentTarget.value)}>
                <option value="estimate">按边长估算</option>
                <option value="wide">A 系列横向（如 A4）</option>
                <option value="tall">A 系列纵向（如 A4）</option>
                <option value="custom">自定义宽高</option>
              </select>
            </label>
            {ratio === 'custom' && (
              <div className="fp-row">
                <label>
                  纸张宽
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    placeholder="如 30"
                    value={wide}
                    onChange={(e) => setWide(e.currentTarget.value)}
                  />
                </label>
                <label>
                  纸张高
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    placeholder="如 20"
                    value={high}
                    onChange={(e) => setHigh(e.currentTarget.value)}
                  />
                </label>
              </div>
            )}
            <p>斜拍时估算的比例可能失真。尽量选择实际纸张比例，或用相同单位输入所选长方形的宽和高。</p>
          </>
        )}
      </aside>
    </div>
  );
}
