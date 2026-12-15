import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components';
import type { FloorPlan } from '../floorPlan';
import { accepted, analyze, samplePhoto, type Progress, type Session, type Source } from './media';
import FrameReview from './FrameReview';
import './vision.css';

type Props = { plan: FloorPlan; onClose: () => void; onDirty: (value: boolean) => void };
export default function Vision({ plan, onClose, onDirty }: Props) {
  const [session, setSession] = useState<Session>();
  const [progress, show] = useState<Progress>();
  const [error, report] = useState('');
  const [dragging, drag] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const back = useRef<HTMLButtonElement>(null);
  const changed = useRef(false);
  const dirty = (value: boolean) => {
    changed.current = value;
    onDirty(value);
  };
  const discard = () =>
    !changed.current || window.confirm('本次核对尚未导出，离开后将清除画面和修改。确认继续？');
  function clear() {
    controller.current?.abort();
    controller.current = null;
    setSession(undefined);
    dirty(false);
    show(undefined);
    report('');
    back.current?.focus({ preventScroll: true });
  }
  function close() {
    if (discard()) onClose();
  }
  useEffect(() => {
    back.current?.focus({ preventScroll: true });
    return () => controller.current?.abort();
  }, []);
  useEffect(() => {
    if (session) return;
    function keys(e: KeyboardEvent) {
      if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented) {
        e.preventDefault();
        if (progress) clear();
        else close();
      }
    }
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  });
  async function start(source: Source) {
    if (progress || session) return;
    clear();
    const request = (controller.current = new AbortController());
    show({ message: '正在读取画面', fraction: 0.01 });
    try {
      const result = await analyze(source, request.signal, (p) => {
        if (!request.signal.aborted) show(p);
      });
      if (!request.signal.aborted) {
        setSession(result);
        show(undefined);
      }
    } catch (e) {
      if (request.signal.aborted) return;
      clear();
      report(e instanceof Error ? e.message : '未能读取画面，请更换文件。');
    }
  }
  const heading = (
    <>
      <button ref={back} className="vision-back" aria-label="返回户型设计" onClick={close}>
        <Icon name="chevron" />
      </button>
      <h1 id="home-title">实景分析</h1>
      <span>{session?.example ? '湖畔居 · 示例' : '仅在本机处理'}</span>
    </>
  );
  return (
    <div
      className="fp vision"
      data-drag={dragging}
      onDragOver={(e) => {
        e.preventDefault();
        if (!session && !progress && e.dataTransfer.types.includes('Files')) drag(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) drag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        drag(false);
        const file = e.dataTransfer.files[0];
        if (!session && !progress && file) void start(file);
      }}
    >
      {session ? (
        <FrameReview
          session={session}
          plan={plan}
          heading={heading}
          close={close}
          dirty={dirty}
          reset={() => {
            if (discard()) clear();
          }}
        />
      ) : (
        <>
          <header>{heading}</header>
          <section className="vision-start">
            {progress ? (
              <div className="vision-progress" role="status">
                {progress.preview && <img src={progress.preview} alt="" />}
                <b>{progress.message}</b>
                <progress value={progress.fraction} max={1} />
                <button onClick={clear}>取消分析</button>
              </div>
            ) : (
              <figure>
                <img src={samplePhoto} alt="湖畔居书房，窗边的书桌、座椅和书架" />
                <figcaption>湖畔居 · 书房</figcaption>
              </figure>
            )}
          </section>
          <aside aria-label="选择实景素材">
            <h2>识别家具和物品</h2>
            <p>选一张照片，或拍一段房间视频。逐个核对画面中的物品，再导出清单。</p>
            <input
              hidden
              ref={picker}
              type="file"
              accept={accepted}
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = '';
                if (file) void start(file);
              }}
            />
            <button
              disabled={!!progress}
              className="fp-primary vision-import"
              onClick={() => picker.current?.click()}
            >
              <Icon name="gallery" size={18} />
              选择照片或视频
            </button>
            {error && <p role="alert">{error}</p>}
            <p className="vision-formats">
              JPG、PNG、WebP、AVIF 或浏览器可播放的 MP4、MOV、WebM，视频最长 15 分钟。
            </p>
            <div className="vision-divider">试用湖畔居</div>
            <div className="vision-examples">
              <button disabled={!!progress} onClick={() => start('photo')}>
                <Icon name="camera" size={17} />
                示例照片
              </button>
              <button disabled={!!progress} onClick={() => start('video')}>
                <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
                  <path
                    d="M6 4 20 12 6 20Z"
                    stroke="currentColor"
                    strokeLinejoin="round"
                    strokeWidth="1.75"
                    fill="none"
                  />
                </svg>
                短片 · 6 秒
              </button>
            </div>
            <p className="vision-privacy">
              首次识别会加载约 7.6 MB
              模型和运行库。素材不上传，退出时清除画面。识别范围限于部分常见物品，无法据此测量房间或复原家具尺寸。
            </p>
          </aside>
          {dragging && <div className="vision-drop">松开以在本机分析</div>}
        </>
      )}
    </div>
  );
}
