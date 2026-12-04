import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '../components';
import type { IconName } from '../components';

/* 统一的状态组件：空状态、错误、骨架、轻提示。所有模块共用，样式见 hud.css「状态」一节。 */

export function EmptyState({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="hud-empty"><span className="hud-empty-icon" aria-hidden="true"><Icon name={icon} size={30} /></span>
    <h2>{title}</h2>{children && <p>{children}</p>}{action}</div>;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div className="hud-empty hud-empty--error" role="alert"><h2>出了点问题</h2><p>{message}</p>
    {onRetry && <button type="button" className="hud-btn hud-btn--secondary" onClick={onRetry}><Icon name="refresh" size={16} />重试</button>}</div>;
}

export function Skeleton({ count = 6, label = '正在读取' }: { count?: number; label?: string }) {
  return <div className="hud-skeleton" role="status" aria-busy="true"><span className="hud-sr">{label}…</span>
    {Array.from({ length: count }, (_, i) => <i key={i} />)}</div>;
}

type Toast = { id: number; text: string; action?: { label: string; run: () => void } };
/** 轻提示：一次只显示一条，带可选的撤销动作。 */
export function useToast() {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef(0);
  const show = useCallback((text: string, action?: Toast['action'], ms = 6000) => {
    window.clearTimeout(timer.current);
    setToast({ id: Date.now(), text, action });
    timer.current = window.setTimeout(() => setToast(null), ms);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const view = <div className="hud-toast-region" role="status" aria-live="polite">
    {toast && <div className="hud-toast hud-glass" key={toast.id}><span>{toast.text}</span>
      {toast.action && <button type="button" className="hud-btn hud-btn--ghost hud-btn--sm" onClick={() => { toast.action!.run(); setToast(null); }}>{toast.action.label}</button>}
    </div>}
  </div>;
  return { show, view };
}
