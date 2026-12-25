import * as THREE from 'three';
import type { HeroClass } from '@game/shared';
import { FACE, faceUV, lipLine } from './face';
import { textureAnisotropy } from './textures';

/**
 * Рисунок кожи лица: губы с линией рта, складка века, тень ресниц, поры, щетина, веснушки, морщины, шрамы и
 * ритуальная краска. Рисуется по координатам лица (`faceUV`) в развёртке головы и умножается на цвет вершин,
 * поэтому всё лежит в самой коже, а не наклеено сверху; из яркости рисунка берётся и рельеф.
 */
const S = 256;
const cache = new Map<string, THREE.Texture>();
type Cls = Exclude<HeroClass, 'werewolf'>;
type Pt = [number, number];

export function skinTex(cls: Cls): THREE.Texture {
  const old = cache.get(cls);
  if (old) return old;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  const f = FACE[cls];
  const uv = faceUV(cls);
  const at = (x: number, y: number): Pt => {
    const [u, v] = uv(x, y);
    return [u * S, (1 - v) * S];
  };
  let r0 = 7 + cls.length * 131 + cls.charCodeAt(0);
  const rnd = () => ((r0 = (r0 * 16807) % 2147483647) / 2147483647);
  const rr = (a: number, b: number) => a + (b - a) * rnd();
  g.fillStyle = '#fff';
  g.fillRect(0, 0, S, S);
  // Поры и неровный тон
  for (let i = 0; i < 1700; i++) {
    g.fillStyle = `rgba(${150 + rnd() * 40},${90 + rnd() * 30},${70 + rnd() * 30},${rr(0.03, 0.1)})`;
    const q = rr(0.5, 1.3);
    g.fillRect(rnd() * S, rnd() * S, q, q);
  }
  for (let i = 0; i < 26; i++) {
    const [x, y, q] = [rnd() * S, rnd() * S, rr(12, 34)];
    const gr = g.createRadialGradient(x, y, 0, x, y, q);
    gr.addColorStop(0, `rgba(205,130,105,${rr(0.03, 0.1)})`);
    gr.addColorStop(1, 'rgba(205,130,105,0)');
    g.fillStyle = gr;
    g.fillRect(x - q, y - q, q * 2, q * 2);
  }
  g.lineCap = 'round';
  g.lineJoin = 'round';
  /** Мягкий край — несколько слоёв разной ширины: фильтр blur у холста работает не во всех браузерах. */
  const soft = (w: number, blur: number, paint: (width: number, alpha: number) => void) => {
    if (!blur) return paint(w, 1);
    for (const [d, a] of [[2.4, 0.16], [1.5, 0.24], [0.7, 0.36], [0, 0.5]] as const) paint(w * (d ? 1 : 0.8) + d * blur, a);
  };
  /** Линия по точкам лица: мягкая (blur) или чёткая. */
  const line = (pts: Pt[], w: number, col: string, blur = 0, taper = true) => {
    const n = 14;
    const cv3 = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)));
    const ps = Array.from({ length: n + 1 }, (_, i) => {
      const p = cv3.getPoint(i / n);
      return at(p.x, p.y);
    });
    g.strokeStyle = col;
    soft(w, blur, (width, alpha) => {
      g.globalAlpha = alpha;
      if (!taper) {
        g.lineWidth = width;
        g.beginPath();
        ps.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
        g.stroke();
        return;
      }
      for (let i = 1; i <= n; i++) {
        g.lineWidth = Math.max(0.4, width * (0.35 + 0.65 * Math.sin(((i - 0.5) / n) * Math.PI)));
        g.lineCap = i === 1 || i === n ? 'round' : 'butt';
        g.beginPath();
        g.moveTo(...ps[i - 1]);
        g.lineTo(...ps[i]);
        g.stroke();
      }
      g.lineCap = 'round';
    });
    g.globalAlpha = 1;
  };
  const shape = (pts: Pt[], col: string, blur = 0) => {
    const ps = pts.map(([x, y]) => at(x, y));
    g.fillStyle = g.strokeStyle = col;
    soft(0, blur, (width, alpha) => {
      g.globalAlpha = alpha;
      g.beginPath();
      ps.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
      g.closePath();
      g.fill();
      if (width) {
        g.lineWidth = width;
        g.stroke();
      }
    });
    g.globalAlpha = 1;
  };
  // Губы: доля цвета губ от цвета кожи — рисунок умножается на неё
  const m = f.mouth;
  const sk = new THREE.Color(f.skin);
  const lp = new THREE.Color(m.col);
  const ratio = (k: number) => {
    const q = (a: number, b: number) => Math.round(Math.min(1, (a / b) * k) * 255);
    const a = lp.clone().convertLinearToSRGB();
    const b = sk.clone().convertLinearToSRGB();
    return `rgb(${q(a.r, b.r)},${q(a.g, b.g)},${q(a.b, b.b)})`;
  };
  const us = Array.from({ length: 25 }, (_, i) => i / 12 - 1);
  const L = us.map((u) => ({ x: u * m.w, l: lipLine(f, u) }));
  const upper: Pt[] = [...L.map(({ x, l }) => [x, l[0] + l[1]] as Pt), ...L.map(({ x, l }) => [x, l[0] - 0.001] as Pt).reverse()];
  const lower: Pt[] = [...L.map(({ x, l }) => [x, l[0] + 0.001] as Pt), ...L.map(({ x, l }) => [x, l[0] - l[2]] as Pt).reverse()];
  shape(upper, ratio(0.94), 0.9);
  shape(lower, ratio(1.04), 1.0);
  shape(upper, ratio(0.9), 0.3);
  // Вертикальные чёрточки губ
  for (let i = 0; i < 26; i++) {
    const u = rr(-0.8, 0.8);
    const [mid, up, lo] = lipLine(f, u);
    const low = i % 3 > 0;
    line(low ? [[u * m.w, mid - lo * 0.2], [u * m.w * 1.03, mid - lo * 0.85]] : [[u * m.w, mid + up * 0.2], [u * m.w * 1.02, mid + up * 0.8]], 0.7, 'rgba(120,50,45,0.22)');
  }
  // Линия рта: тонкая, к уголкам чуть гуще
  line(L.filter((_, i) => i > 0 && i < 24).map(({ x, l }) => [x, l[0]] as Pt), 2.0, 'rgba(105,42,36,0.55)', 0.7, false);
  line(L.filter((_, i) => i > 0 && i < 24).map(({ x, l }) => [x, l[0]] as Pt), 1.1, 'rgba(52,16,14,0.9)', 0, false);
  for (const s of [-1, 1]) {
    // Уголки рта
    line([[s * m.w * 0.94, m.y + m.smile], [s * m.w * 1.05, m.y + m.smile * 1.4]], 2.2, 'rgba(110,55,42,0.55)', 0.8);
    // Ноздри
    const tip = E(f);
    const nx = f.nose.w * 0.72;
    line([[s * (nx - 0.008), tip - 0.033], [s * (nx + 0.012), tip - 0.029]], 3.4, 'rgba(60,22,16,0.92)', 0.7);
    // Крыло носа — складка
    const xa = f.nose.w * 0.9 + f.nose.ala * 1.5;
    line([[s * xa * 0.92, tip + 0.012], [s * xa, tip - 0.008], [s * xa * 0.88, tip - 0.026]], 1.5, 'rgba(140,72,52,0.6)', 0.6);
    // Складка верхнего века и тень под нижним
    const e = f.eye;
    line([[s * (e.x - 0.062), e.y + 0.03], [s * e.x, e.y + 0.056], [s * (e.x + 0.07), e.y + 0.034]], 2.0, 'rgba(120,68,54,0.5)', 0.8);
    line([[s * (e.x - 0.055), e.y - 0.045], [s * e.x, e.y - 0.062], [s * (e.x + 0.06), e.y - 0.045]], 2.2, 'rgba(176,108,88,0.2)', 1.6);
  }
  // Возраст: морщины лба, «лучики» у глаз, складка между бровями
  if (f.age > 0.05) {
    const a = Math.min(1, f.age * 1.25);
    const W = (k: number) => `rgba(120,66,50,${(k * a).toFixed(2)})`;
    if (f.age > 0.3)
      for (const [i, y] of [0.17, 0.205, 0.24].entries())
        line([[-0.13 + i * 0.015, y - 0.006 + rr(-0.003, 0.003)], [-0.05, y + 0.005], [0.01, y - 0.002], [0.07, y + 0.005], [0.135 - i * 0.015, y - 0.006]], 1.3, W(0.42), 0.5);
    for (const s of [-1, 1]) {
      const e = f.eye;
      for (let i = 0; i < 3; i++) line([[s * (e.x + 0.082), e.y + 0.004 - i * 0.012], [s * (e.x + 0.125), e.y + 0.02 - i * 0.026]], 1.1, W(0.5), 0.4);
      line([[s * 0.018, e.y + 0.07], [s * 0.022, e.y + 0.105]], 1.3, W(0.45), 0.5);
      const tip = E(f);
      const nx = f.nose.w + f.nose.ala + 0.02;
      line([[s * nx, tip + 0.006], [s * (nx + 0.026), tip - 0.05], [s * (nx + 0.05), m.y + 0.012]], 1.9, W(0.5), 0.9);
    }
  }
  // Щетина: короткие волоски по челюсти, подбородку и над губой
  if (f.stubble) {
    const c = new THREE.Color(f.brows.col).convertLinearToSRGB();
    const inkA = (a: number) => `rgba(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0},${a})`;
    for (let i = 0; i < 1500; i++) {
      const x = rr(-0.32, 0.32);
      const y = rr(-0.43, -0.12);
      const ax = Math.abs(x);
      const cheek = y < -0.17 - 0.1 * (1 - Math.min(1, ax / 0.28));
      const lipz = ax < m.w * 1.05 && y > m.y - 0.045 && y < m.y + 0.03;
      const must = ax < 0.085 && y > m.y + 0.026 && y < E(f) - 0.045;
      if ((!cheek && !must) || (lipz && !must)) continue;
      const [px, py] = at(x, y);
      g.strokeStyle = inkA(rr(0.25, 0.6));
      g.lineWidth = rr(0.4, 0.75);
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px + rr(-0.6, 0.6), py + rr(0.7, 1.6));
      g.stroke();
    }
  }
  if (cls === 'warrior') {
    // Старый тонкий шрам через бровь и скулу
    line([[0.172, 0.175], [0.192, 0.105]], 2.2, 'rgba(214,150,130,0.6)', 0.5);
    line([[0.212, -0.062], [0.224, -0.115], [0.214, -0.165]], 2.2, 'rgba(176,96,80,0.7)', 0.6);
  }
  if (cls === 'archer') {
    // Веснушки: гуще на переносице и щеках
    for (let i = 0; i < 90; i++) {
      const s = i % 2 ? 1 : -1;
      const x = s * rr(0.012, 0.235);
      const y = -0.055 - rr(-0.045, 0.045) - Math.abs(x) * 0.12;
      const [px, py] = at(x, y);
      g.fillStyle = `rgba(172,98,62,${rr(0.2, 0.62)})`;
      g.beginPath();
      g.ellipse(px, py, rr(0.5, 1.15), rr(0.5, 1.05), 0, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 2; i++) line([[-0.168 - i * 0.01, -0.1 - i * 0.036], [-0.265, -0.128 - i * 0.034]], 4.6, 'rgba(54,116,48,0.85)', 0.5);
  }
  if (cls === 'hunter') line([[-0.172, -0.045], [-0.19, -0.1], [-0.182, -0.165]], 2.0, 'rgba(196,132,122,0.7)', 0.5);
  if (cls === 'dwarf') line([[-0.205, -0.055], [-0.262, -0.128]], 2.6, 'rgba(178,88,66,0.75)', 0.6);
  if (cls === 'summoner') {
    // Ритуальные знаки: краска вытерта, край неровный
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) line([[s * (0.125 + i * 0.036), -0.085 - i * 0.004], [s * (0.13 + i * 0.04), -0.155 + i * 0.014]], 3.4, 'rgba(120,62,205,0.88)', 0.5);
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = textureAnisotropy();
  cache.set(cls, t);
  return t;
}
const E = (f: (typeof FACE)[Cls]) => f.eye.y + 0.045 - f.nose.len + f.nose.up;
