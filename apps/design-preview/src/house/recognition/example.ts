import type { FloorPlan } from '../floorPlan';

// An original dimensioned raster example with furnishings, labels, door swings,
// window rails and an L-shaped living area. The only supplied measurement is
// 10.40 m over 1040 px. No outlines or opening coordinates reach the scanner.
export function exampleDrawing(): FloorPlan {
  const canvas = document.createElement('canvas');
  const width = (canvas.width = 1260),
    height = (canvas.height = 950);
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fffef9';
  g.fillRect(0, 0, width, height);
  const line = (x: number, y: number, u: number, v: number) => {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(u, v);
    g.stroke();
  };
  const box = (x: number, y: number, w: number, h: number, r = 4) => {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
    g.stroke();
  };
  const text = (s: string, x: number, y: number, size = 22) => {
    g.font = '500 ' + size + 'px system-ui,sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#515d61';
    g.fillText(s, x, y);
  };
  function dimension(x: number, y: number, len: number, description: string, rotate = false) {
    g.save();
    g.translate(x, y);
    if (rotate) g.rotate(-Math.PI / 2);
    g.lineWidth = 1.4;
    g.strokeStyle = '#56646b';
    line(0, 0, len, 0);
    for (const t of [0, len]) {
      line(t, -10, t, 36);
      line(t - 7, 7, t + 7, -7);
    }
    text(description, len / 2, -21, 21);
    g.restore();
  }
  dimension(110, 54, 600, '6 000');
  dimension(710, 54, 440, '4 400');
  dimension(52, 842, 730, '7 300', true);
  dimension(1206, 842, 362, '3 620', true);
  dimension(1206, 480, 368, '3 680', true);
  g.lineWidth = 2;
  g.strokeStyle = '#a6aaa4';
  g.fillStyle = '#f8f7f1';
  box(149, 216, 268, 187, 1);
  box(152, 218, 260, 180, 1);
  box(129, 192, 88, 244, 12);
  for (let j = 0; j < 3; j++) box(145, 210 + j * 70, 71, 69, 7);
  box(251, 275, 86, 73, 35);
  box(502, 169, 129, 77, 35);
  for (const x of [520, 570]) for (const y of [132, 249]) box(x, y, 42, 33, 13);
  box(284, 130, 112, 29);
  box(133, 660, 43, 150);
  box(913, 190, 214, 185, 2);
  box(919, 195, 192, 175, 8);
  for (const y of [201, 286]) box(1066, y, 36, 75, 8);
  line(1049, 195, 1049, 370);
  box(739, 124, 120, 45, 0);
  box(757, 779, 329, 48, 0);
  box(881, 496, 186, 68, 3);
  box(960, 515, 64, 28, 6);
  box(934, 570, 64, 44, 14);
  box(778, 520, 48, 142, 2);
  box(457, 774, 235, 55);
  box(643, 595, 49, 174);
  box(470, 786, 67, 32, 7);
  for (const y of [644, 688]) box(651, y, 31, 31, 15);
  text('客餐厅', 403, 465, 26);
  text('主卧', 872, 416, 25);
  text('书房', 940, 706, 25);
  text('厨房', 544, 715, 25);
  g.strokeStyle = '#283137';
  g.lineWidth = 17;
  g.strokeRect(110, 112, 1040, 730);
  line(710, 112, 710, 842);
  line(710, 480, 1150, 480);
  line(440, 575, 440, 842);
  line(440, 575, 710, 575);
  function opening(x: number, y: number, length: number, vertical = false, door = false, flip = false) {
    g.save();
    g.translate(x, y);
    if (vertical) g.rotate(Math.PI / 2);
    if (flip) g.scale(1, -1);
    g.fillStyle = '#fffef9';
    g.fillRect(0, -10, length, 20);
    g.strokeStyle = '#415157';
    g.lineWidth = 2;
    if (door) {
      line(1, 0, 1, length);
      g.beginPath();
      g.arc(0, 0, length, 0, Math.PI / 2);
      g.stroke();
    } else {
      for (const d of [-6, 0, 6]) line(0, d, length, d);
      line(length / 2, -6, length / 2, 6);
    }
    g.restore();
  }
  opening(238, 112, 293);
  opening(812, 112, 223);
  opening(110, 488, 135, true);
  opening(1150, 562, 177, true);
  opening(501, 842, 136);
  opening(710, 258, 92, true, true, true);
  opening(710, 607, 91, true, true, true);
  opening(513, 575, 90, false, true);
  opening(216, 842, 100, false, true, true);
  g.save();
  g.translate(110, 900);
  g.scale(1, -1);
  g.lineWidth = 1.4;
  g.strokeStyle = '#56646b';
  line(0, 0, 1040, 0);
  for (const x of [0, 1040]) {
    line(x, -9, x, 35);
    line(x - 7, 7, x + 7, -7);
  }
  g.restore();
  text('10 400', 630, 921, 21);
  return { width, height, scale: 0.01, ceiling: 2.8, rooms: [], photo: canvas.toDataURL('image/png') };
}
