import { mediaUrl } from './runtime';
import { useEffect, useId, useRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type Theme = 'light' | 'dark';
export type IconName = 'arrow' | 'chevron' | 'check' | 'close' | 'menu' | 'hanger' | 'grid' | 'sun' | 'moon' | 'spark' | 'user' | 'plus' | 'refresh' | 'layers' | 'search'
  | 'minus' | 'undo' | 'focus' | 'more' | 'home' | 'box' | 'floor' | 'stone' | 'wall' | 'window' | 'plant' | 'lantern' | 'cabinet' | 'erase'
  | 'cube' | 'gallery' | 'camera' | 'trash' | 'edit' | 'folder' | 'sliders';
const paths: Record<IconName, ReactNode> = {
  // HUD 视觉系统：统一 24px 网格、1.75 线宽、圆头线性图标。
  minus: <path d="M5 12h14" />,
  undo: <><path d="M8 6 4 10l4 4" /><path d="M4 10h10a5 5 0 0 1 0 10h-3" /></>,
  focus: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  home: <><path d="M3 11 12 4l9 7" /><path d="M5 9.5V20h14V9.5" /><path d="M10 20v-6h4v6" /></>,
  box: <><path d="M3 8 12 4l9 4-9 4-9-4Z" /><path d="M3 8v8l9 4 9-4V8M12 12v8" /></>,
  floor: <><path d="M2 18 8 6h14l-6 12Z" /><path d="M5 12h14M12.5 6l-6 12M17.5 6l-6 12" /></>,
  stone: <><rect x="3" y="12" width="8" height="7" rx="2.5" /><rect x="13" y="13" width="8" height="6" rx="2.5" /><rect x="7.5" y="4.5" width="9" height="6" rx="2.5" /></>,
  wall: <><rect x="3" y="5" width="18" height="14" rx="1" /><path d="M3 9.7h18M3 14.3h18M9 5v4.7M15 5v4.7M6 9.7v4.6M12 9.7v4.6M18 9.7v4.6M9 14.3V19M15 14.3V19" /></>,
  window: <><rect x="5" y="3" width="14" height="18" rx="1" /><path d="M12 3v18M5 12h14" /></>,
  plant: <><path d="M8 15h8l-1 6H9Z" /><path d="M12 15V9" /><path d="M12 10c0-3 2-5 5-5 0 3-2 5-5 5ZM12 12.5c0-2.5-2-4.5-5-4.5 0 2.5 2 4.5 5 4.5Z" /></>,
  lantern: <><path d="M10 3h4M12 3v3" /><path d="M8 7h8l-1 11H9Z" /><path d="M7 7h10M7 18h10M12 10.5v4" /></>,
  cabinet: <><rect x="4" y="4" width="16" height="15" rx="1" /><path d="M4 9h16M4 14h16M11 6.5h2M11 11.5h2M11 16.5h2M6.5 19v2M17.5 19v2" /></>,
  erase: <><path d="m14 3.5 6.5 6.5-3 3L11 6.5Z" /><path d="m12.5 8-8.3 8.3a1.5 1.5 0 0 0 2.1 2.1L14.6 10" /></>,
  search: <><circle cx="10" cy="10" r="6.5" /><path d="m15 15 5 5" /></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  chevron: <path d="m9 5 7 7-7 7" />,
  check: <path d="m5 12 4 4L19 6" />,
  close: <path d="m6 6 12 12M6 18 18 6" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  hanger: <><path d="M9 6a3 3 0 1 1 4 2.8L12 10v2L3 17a1.2 1.2 0 0 0 .6 2h16.8a1.2 1.2 0 0 0 .6-2l-9-5" /></>,
  grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" /></>,
  moon: <path d="M20 14a8 8 0 0 1-10-10 8 8 0 1 0 10 10Z" />,
  spark: <><path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4Z" /><path d="m20 2 .5 1.5L22 4l-1.5.5L20 6l-.5-1.5L18 4l1.5-.5Z" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  refresh: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M6 6a8 8 0 0 1 14 6M4 12a8 8 0 0 0 14 6" /></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5" /></>,
  cube: <><path d="m12 3 8.5 4.8v8.4L12 21l-8.5-4.8V7.8L12 3Z" /><path d="M12 12.2 20.5 7.8M12 12.2 3.5 7.8M12 12.2V21" /></>,
  gallery: <><rect x="3" y="4" width="8" height="7" rx="1.5" /><rect x="13" y="4" width="8" height="7" rx="1.5" /><rect x="3" y="13" width="8" height="7" rx="1.5" /><rect x="13" y="13" width="8" height="7" rx="1.5" /></>,
  camera: <><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h2l1.2-2h4.6l1.2 2h2A2.5 2.5 0 0 1 20 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-9Z" /><circle cx="12" cy="13" r="3.2" /></>,
  trash: <><path d="M4 7h16M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7M6.5 7l1 13a1.5 1.5 0 0 0 1.5 1.4h6a1.5 1.5 0 0 0 1.5-1.4l1-13" /><path d="M10 11v6M14 11v6" /></>,
  edit: <><path d="M14.5 4.5 19.5 9.5 8 21H3v-5L14.5 4.5Z" /><path d="m12 7 5 5" /></>,
  folder: <><path d="M3 7.5A2 2 0 0 1 5 5.5h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-10Z" /></>,
  sliders: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>,
};
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
export function Button({ variant = 'primary', size = 'md', loading, children, className = '', onClick, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' | 'lg'; loading?: boolean }) {
  return <button type="button" {...props} className={`button button--${variant} button--${size} ${className}`}
    aria-busy={loading || undefined} aria-disabled={loading || props.disabled || undefined}
    onClick={e => { if (!loading && !props.disabled) onClick?.(e); }}>
    {loading && <span className="spinner" aria-hidden="true" />}{children}
  </button>;
}
export function Badge({ children, kind = 'neutral' }: { children: ReactNode; kind?: 'neutral' | 'success' | 'info' | 'warning' }) {
  return <span className={`badge badge--${kind}`}>{children}</span>;
}
export function Photo({ name, alt, className = '', eager = false }: { name: 'jacket' | 'wardrobe' | 'portrait'; alt: string; className?: string; eager?: boolean }) {
  const ref = useRef<HTMLImageElement>(null);
  return <img ref={ref} className={className} src={mediaUrl('/assets/' + name + '.webp')} alt={alt}
    width={name === 'jacket' ? 800 : name === 'portrait' ? 720 : 1200}
    height={name === 'jacket' ? 1067 : name === 'portrait' ? 997 : 1500}
    loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : 'auto'} decoding="async"
    onError={() => { if (ref.current) { ref.current.style.opacity = '0'; ref.current.parentElement?.setAttribute('data-image-error', '图片暂不可用'); } }} />;
}
export function Modal({ title, theme, onClose, children, wide = false, sheet = false }:
  { title: string; theme: Theme; onClose: () => void; children: ReactNode; wide?: boolean; sheet?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    const origin = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    const target = dialog.querySelector<HTMLElement>('[data-dialog-focus]') ?? dialog.querySelector<HTMLElement>('[data-dialog-heading]');
    target?.focus();
    target?.closest('details[open]')?.scrollIntoView({ block: 'nearest' });
    return () => {
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
      if (origin?.isConnected) origin.focus();
    };
  }, []);
  return <dialog ref={ref} data-theme={theme} aria-labelledby={id}
    className={`dialog ${wide ? 'dialog--wide' : ''} ${sheet ? 'dialog--sheet' : ''}`}
    onKeyDown={e => {
      if (e.key !== 'Tab') return;
      const candidates = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], summary, input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')]
        .filter(el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');
      const stops = candidates.filter(el => {
        if (!(el instanceof HTMLInputElement) || el.type !== 'radio' || !el.name) return true;
        const group = candidates.filter(other => other instanceof HTMLInputElement && other.type === 'radio' && other.name === el.name) as HTMLInputElement[];
        return el === (group.find(radio => radio.checked) || group[0]);
      });
      if (!stops.length) { e.preventDefault(); return; }
      e.preventDefault();
      const current = stops.indexOf(document.activeElement as HTMLElement);
      const next = current < 0 ? (e.shiftKey ? stops.length - 1 : 0) : (current + (e.shiftKey ? -1 : 1) + stops.length) % stops.length;
      stops[next].focus();
    }}
    onCancel={e => { e.preventDefault(); onClose(); }}
    onClick={e => { if (e.target === e.currentTarget) {
      const box = e.currentTarget.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) onClose();
    } }}>
    <div className="dialog-head"><h2 id={id} tabIndex={-1} data-dialog-heading>{title}</h2>
      <Button variant="ghost" size="sm" className="icon-button" aria-label="关闭弹窗" onClick={onClose}><Icon name="close" /></Button>
    </div><div className="dialog-body">{children}</div>
  </dialog>;
}
