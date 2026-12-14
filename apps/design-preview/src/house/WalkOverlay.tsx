import type { RefObject } from 'react';
import { Icon } from '../components';
import { boxOf } from './architecture';
import type { FloorPlan } from './floorPlan';
import { metric, wallBlocks, wallLayout } from './walls';
import { eyeHeight } from './walkPlan';
import Stick from './Stick';

type Props = {
  plan: FloorPlan;
  selected: string;
  marker: RefObject<SVGGElement | null>;
  exit: () => void;
  enter: (id: string) => void;
  steer: (x: number, y: number) => void;
};
export default function WalkOverlay({ plan, selected, marker, exit, enter, steer }: Props) {
  const floors = plan.rooms.map((r) => ({ ...r, shape: r.points.map((p) => metric(p, plan.scale)) }));
  const { x, y, w, h } = boxOf(floors.flatMap((r) => r.shape));
  const { walls } = wallLayout(plan);
  const unit = Math.max(w, h) / 100,
    margin = unit * 9;
  return (
    <>
      <div className="fp-walk-head">
        <button onClick={exit} aria-label="退出漫游">
          <Icon name="chevron" size={16} />
          退出漫游
        </button>
        <select aria-label="漫游房间" value={selected} onChange={(e) => enter(e.target.value)}>
          {floors.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </div>
      <div className="fp-map">
        <svg
          viewBox={[x - margin, y - margin, w + margin * 2, h + margin * 2].join(' ')}
          role="img"
          aria-label="当前位置与朝向"
        >
          {floors.map((r) => (
            <polygon key={r.id} points={r.shape.join(' ')} fill={r.id === selected ? '#b9ddce' : '#f1ebdd'} />
          ))}
          <g
            fill="none"
            stroke="#475b54"
            strokeWidth={Math.max(unit * 1.4, Math.min(4 * unit, plan.thickness ?? 0.12))}
          >
            {walls.map((wall, i) => {
              const [ax, ay] = wall.a;
              const angle = (Math.atan2(wall.b[1] - ay, wall.b[0] - ax) * 180) / Math.PI;
              return (
                <g key={i} transform={'translate(' + ax + ' ' + ay + ') rotate(' + angle + ')'}>
                  {wallBlocks(wall, plan.ceiling, plan.thickness ?? 0.12)
                    .filter((b) => b.y0 === 0)
                    .map((b, j) => (
                      <line key={j} x1={b.x0} x2={b.x1} />
                    ))}
                </g>
              );
            })}
          </g>
          <g ref={marker}>
            <path
              transform={'scale(' + unit + ')'}
              d="M9 0L-5 -5L-3 0L-5 5Z"
              fill="#af4b22"
              stroke="white"
              strokeWidth="1.25"
              strokeLinejoin="round"
            />
          </g>
        </svg>
        <span>视高 {eyeHeight.toFixed(2)} m</span>
      </div>
      <Stick className="fp-stick" move={steer} />
      <div className="fp-walk-help">
        <span>W A S D 或</span>摇杆行走 · 拖动环顾
      </div>
    </>
  );
}
