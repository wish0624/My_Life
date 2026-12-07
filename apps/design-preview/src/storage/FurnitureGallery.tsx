import { Icon } from '../components';
import { furnitureBoxCount, furnitureEntryCount, furnitureOf, kindMeta } from './inventory';
import type { Finish, Furniture, FurnitureKind, Room } from './inventory';

const SWATCH: Record<Finish, { top: string; front: string; side: string; accent: string }> = {
  oak: { top: '#e4caa5', front: '#d2b285', side: '#bc9869', accent: '#9e7a4e' },
  walnut: { top: '#9c7353', front: '#825b3e', side: '#66452d', accent: '#c9a66b' },
  linen: { top: '#efe8dd', front: '#e2d8c9', side: '#cfc2af', accent: '#a8967c' },
  sage: { top: '#a7bcb0', front: '#8ea597', side: '#758d7f', accent: '#5c7366' },
  honey: { top: '#e4caa5', front: '#d2b285', side: '#bc9869', accent: '#9e7a4e' },
  cherry: { top: '#9c7353', front: '#825b3e', side: '#66452d', accent: '#c9a66b' },
};

/** 精致画廊级 3D 等轴测家具插图（随家具类型与实木材质动态着装） */
export function FurnitureStudioArt({ kind, finish }: { kind: FurnitureKind; finish: Finish }) {
  const c = SWATCH[finish] ?? SWATCH.oak;
  if (kind === 'bookcase') {
    return <svg viewBox="0 0 220 180" className="gallery-art" aria-hidden="true">
      <ellipse cx="110" cy="154" rx="58" ry="12" fill="rgba(50,38,24,.10)" />
      {/* 立体书柜外框 */}
      <polygon points="56,30 132,16 164,28 164,142 88,156 56,144" fill={c.side} />
      <polygon points="56,30 132,16 164,28 88,42" fill={c.top} />
      <polygon points="88,42 164,28 164,142 88,156" fill={c.front} />
      {/* 内部三层暖影 */}
      {[46, 82, 118].map((y, i) => <g key={y}>
        <polygon points={`94,${y} 158,${y - 12} 158,${y + 20} 94,${y + 32}`} fill="rgba(42,28,16,.14)" />
        <polygon points={`94,${y + 27} 158,${y + 15} 158,${y + 21} 94,${y + 33}`} fill={c.top} />
        {i === 0 && <>
          <rect x="102" y="52" width="8" height="22" rx="1.5" fill="#496e68" />
          <rect x="112" y="48" width="9" height="25" rx="1.5" fill="#8c5b43" />
          <rect x="123" y="51" width="7" height="21" rx="1.5" fill="#c69a68" />
        </>}
        {i === 1 && <polygon points="122,94 150,89 150,105 122,110" fill="rgba(255,255,255,.78)" stroke="rgba(24,98,87,.35)" strokeWidth="1" />}
        {i === 2 && <>
          <rect x="101" y="124" width="11" height="21" rx="1.5" fill="#566475" />
          <rect x="114" y="128" width="18" height="15" rx="2" fill="#e7dccb" />
        </>}
      </g>)}
    </svg>;
  }
  if (kind === 'sideboard') {
    return <svg viewBox="0 0 220 180" className="gallery-art" aria-hidden="true">
      <ellipse cx="110" cy="152" rx="70" ry="13" fill="rgba(50,38,24,.10)" />
      {/* 细长斜腿 */}
      <line x1="60" y1="130" x2="55" y2="148" stroke={c.side} strokeWidth="5" strokeLinecap="round" />
      <line x1="94" y1="142" x2="90" y2="156" stroke={c.side} strokeWidth="5" strokeLinecap="round" />
      <line x1="166" y1="128" x2="170" y2="144" stroke={c.side} strokeWidth="5" strokeLinecap="round" />
      {/* 柜体 */}
      <polygon points="44,64 128,44 178,62 94,82" fill={c.top} />
      <polygon points="44,64 94,82 94,144 44,126" fill={c.side} />
      <polygon points="94,82 178,62 178,124 94,144" fill={c.front} />
      {/* 三层抽屉线 + 细黄铜拉手 */}
      {[102, 123].map(y => <line key={y} x1="96" y1={y} x2="176" y2={y - 19} stroke="rgba(40,26,14,.22)" strokeWidth="1.5" />)}
      {[85, 106, 127].map(y => <line key={y} x1="128" y1={y} x2="146" y2={y - 4.5} stroke={c.accent} strokeWidth="3" strokeLinecap="round" />)}
      {/* 桌面小陶瓶 */}
      <ellipse cx="144" cy="54" rx="7" ry="12" fill="#f7f3eb" stroke="rgba(60,48,34,.14)" />
    </svg>;
  }
  if (kind === 'pegboard') {
    return <svg viewBox="0 0 220 180" className="gallery-art" aria-hidden="true">
      <ellipse cx="110" cy="152" rx="54" ry="11" fill="rgba(50,38,24,.09)" />
      {/* 洞洞板立体板面 */}
      <rect x="52" y="28" width="116" height="104" rx="10" fill={c.front} stroke={c.side} strokeWidth="3.5" />
      <line x1="66" y1="132" x2="62" y2="152" stroke={c.side} strokeWidth="5" strokeLinecap="round" />
      <line x1="154" y1="132" x2="158" y2="152" stroke={c.side} strokeWidth="5" strokeLinecap="round" />
      {/* 精致圆孔点阵 */}
      {[46, 66, 86, 106].map(y => [70, 90, 110, 130, 150].map(x => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="2.3" fill="rgba(66,46,28,.34)" />
      )))}
      {/* 木隔板与小耳机挂件 */}
      <rect x="64" y="72" width="46" height="7" rx="2.5" fill={c.top} stroke={c.side} strokeWidth="1" />
      <rect x="70" y="58" width="14" height="14" rx="3" fill="#f7f3eb" />
      <path d="M126 68 a13 13 0 0 1 26 0" fill="none" stroke="#3a3530" strokeWidth="3.5" strokeLinecap="round" />
      <rect x="122" y="67" width="8" height="14" rx="4" fill="#3a3530" />
      <rect x="148" y="67" width="8" height="14" rx="4" fill="#3a3530" />
    </svg>;
  }
  if (kind === 'cart') {
    return <svg viewBox="0 0 220 180" className="gallery-art" aria-hidden="true">
      <ellipse cx="110" cy="154" rx="48" ry="10" fill="rgba(50,38,24,.10)" />
      {/* 支架与万向轮 */}
      <path d="M74 44 L74 142 M146 44 L146 142" stroke={c.side} strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="74" cy="147" r="6" fill="#3d3833" />
      <circle cx="146" cy="147" r="6" fill="#3d3833" />
      {/* 双层托盘 */}
      <rect x="64" y="62" width="92" height="22" rx="6" fill={c.front} stroke={c.side} strokeWidth="2" />
      <rect x="64" y="108" width="92" height="24" rx="6" fill={c.front} stroke={c.side} strokeWidth="2" />
      {/* 托盘物件 */}
      <rect x="76" y="45" width="14" height="19" rx="4" fill="#f7f3eb" stroke="rgba(60,48,34,.18)" />
      <rect x="104" y="49" width="34" height="15" rx="3" fill="rgba(255,255,255,.8)" stroke="rgba(24,98,87,.35)" />
    </svg>;
  }
  return <svg viewBox="0 0 220 180" className="gallery-art" aria-hidden="true">
    <ellipse cx="110" cy="150" rx="64" ry="12" fill="rgba(50,38,24,.10)" />
    <polygon points="48,78 118,58 172,76 102,96" fill={c.top} />
    <polygon points="48,78 102,96 102,142 48,124" fill={c.side} />
    <polygon points="102,96 172,76 172,122 102,142" fill={c.front} />
    <line x1="102" y1="106" x2="172" y2="86" stroke="rgba(40,26,14,.22)" strokeWidth="2" />
    <rect x="118" y="96" width="6" height="14" rx="2" fill="#7c563a" />
    <rect x="150" y="87" width="6" height="14" rx="2" fill="#7c563a" />
  </svg>;
}

export function FurnitureGallery({
  room,
  selectedId,
  onSelect,
  onAddFurniture,
}: {
  room: Room;
  selectedId: string | null;
  onSelect(f: Furniture): void;
  onAddFurniture(): void;
}) {
  const list = furnitureOf(room);
  return <div className="storage-gallery" role="region" aria-label={`${room.name}家具画廊`}>
    <div className="storage-gallery-inner">
      <div className="storage-gallery-head">
        <div>
          <span className="hud-eyebrow">家具画廊 · {room.name}</span>
          <h2>房间里的 {list.length} 件收纳家具</h2>
        </div>
        <p className="storage-gallery-sub">点击任意家具，拉开隔层与嵌套子收纳盒</p>
      </div>
      <div className="storage-gallery-grid">
        {list.map(f => {
          const items = furnitureEntryCount(f);
          const boxes = furnitureBoxCount(f);
          const active = selectedId === f.id;
          return <button
            key={f.id}
            type="button"
            className={'gallery-card' + (active ? ' is-active' : '')}
            aria-pressed={active}
            onClick={() => onSelect(f)}
          >
            <div className="gallery-card-stage">
              <FurnitureStudioArt kind={f.kind} finish={f.finish} />
            </div>
            <div className="gallery-card-meta">
              <div>
                <h3>{f.name}</h3>
                <small>{kindMeta(f.kind).short} · {f.drawers.length} 层{boxes > 0 ? ` · ${boxes} 个子盒` : ''}</small>
              </div>
              <span className="gallery-count">{items} 件</span>
            </div>
          </button>;
        })}
        <button type="button" className="gallery-card gallery-card--add" onClick={onAddFurniture}>
          <span className="gallery-add-icon" aria-hidden="true"><Icon name="plus" size={24} /></span>
          <b>添置新家具</b>
          <small>书柜 · 五斗柜 · 洞洞板 · 小推车 · 储物箱</small>
        </button>
      </div>
    </div>
  </div>;
}
