import * as THREE from 'three';
import type { HeroClass } from '@game/shared';

/** Знаки героев: печать под ногами (512²) и эмблема-призрак в воздухе (256²). Белые маски — красит материал. */

const TAU = Math.PI * 2;
const cache = new Map<string, THREE.CanvasTexture>();
type P = [number, number];

class Pen {
  constructor(readonly g: CanvasRenderingContext2D) {}
  a(v: number) {
    this.g.globalAlpha = v;
    return this;
  }
  /** Кольцо с рваной «меловой» кромкой. */
  ring(r: number, w: number, gaps = 0) {
    const g = this.g;
    g.lineWidth = w;
    if (!gaps) {
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.stroke();
    } else
      for (let i = 0; i < gaps; i++) {
        g.beginPath();
        g.arc(0, 0, r, ((i + 0.1) / gaps) * TAU, ((i + 0.9) / gaps) * TAU);
        g.stroke();
      }
  }
  line(p: P[], w: number, close = false) {
    const g = this.g;
    g.lineWidth = w;
    g.beginPath();
    p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    if (close) g.closePath();
    g.stroke();
  }
  fill(p: P[]) {
    const g = this.g;
    g.beginPath();
    p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
  }
  /** Гладкая замкнутая кривая по точкам. */
  blob(p: P[]) {
    const g = this.g;
    const n = p.length;
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = p[i % n];
      const b = p[(i + 1) % n];
      const m: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (!i) g.moveTo(m[0], m[1]);
      else g.quadraticCurveTo(a[0], a[1], m[0], m[1]);
    }
    g.fill();
  }
  cut(f: () => void) {
    this.g.globalCompositeOperation = 'destination-out';
    f();
    this.g.globalCompositeOperation = 'source-over';
  }
  mirror(f: () => void) {
    for (const s of [1, -1]) {
      this.g.save();
      this.g.scale(s, 1);
      f();
      this.g.restore();
    }
  }
  turn(n: number, f: (i: number) => void, off = 0) {
    for (let i = 0; i < n; i++) {
      this.g.save();
      this.g.rotate((i / n) * TAU + off);
      f(i);
      this.g.restore();
    }
  }
  disc(x: number, y: number, r: number) {
    this.g.beginPath();
    this.g.arc(x, y, r, 0, TAU);
    this.g.fill();
  }
}

/** Веер вороньих перьев над камнем: опахало с надрезами, стержень прорезан. k — размер. */
function quills(p: Pen, k: number) {
  const n = 7;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1) - 0.5;
    const an = t * 2.3;
    const len = (1.24 - Math.abs(t) * 0.7) * k;
    const R = (x: number, y: number): P => [x * Math.cos(an) - y * Math.sin(an), 0.42 * k + x * Math.sin(an) + y * Math.cos(an)];
    const w = 0.105 * k;
    p.a(i % 2 ? 0.7 : 0.95).fill([R(0, -0.16 * k), R(w * 0.7, -len * 0.4), R(w, -len * 0.62), R(w * 0.55, -len * 0.66), R(w * 0.85, -len * 0.8), R(0, -len), R(-w, -len * 0.76), R(-w * 0.95, -len * 0.55), R(-w * 0.5, -len * 0.52), R(-w * 0.7, -len * 0.36)]);
    p.cut(() => p.line([R(0, -len * 0.22), R(0, -len * 0.86)], 0.016 * k));
  }
  p.a(1).disc(0, 0.46 * k, 0.09 * k);
}

/** Рисунок → свечение вокруг линий → сами линии. */
function paint(key: string, size: number, halo: number, draw: (p: Pen) => void): THREE.CanvasTexture {
  let t = cache.get(key);
  if (t) return t;
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    return c;
  };
  const ink = mk();
  const g = ink.getContext('2d')!;
  g.translate(size / 2, size / 2);
  g.scale(size / 2, size / 2);
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineCap = g.lineJoin = 'round';
  draw(new Pen(g));
  const out = mk();
  const o = out.getContext('2d')!;
  // Ореол: уменьшенная копия, растянутая обратно, — мягкое размытие без фильтров (их нет в старом Safari)
  for (const [k, a] of [[8, 0.5], [16, 0.55], [32, 0.5]] as const) {
    const s = document.createElement('canvas');
    s.width = s.height = size / k;
    const q = s.getContext('2d')!;
    q.imageSmoothingQuality = 'high';
    q.drawImage(ink, 0, 0, s.width, s.height);
    o.globalAlpha = a * halo;
    o.imageSmoothingQuality = 'high';
    o.drawImage(s, 0, 0, size, size);
  }
  o.globalAlpha = 1;
  o.drawImage(ink, 0, 0);
  t = new THREE.CanvasTexture(out);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.name = key;
  cache.set(key, t);
  return t;
}

/** Весы торгового дома: k — полуразмах. */
function scales(p: Pen, k: number) {
  const q = (l: P[]): P[] => l.map(([x, y]) => [x * k, y * k]);
  p.a(1).fill(q([[-0.045, -0.72], [0.045, -0.72], [0.06, 0.74], [-0.06, 0.74]]));
  p.fill(q([[-0.34, 0.86], [-0.24, 0.72], [0.24, 0.72], [0.34, 0.86]]));
  p.disc(0, -0.82 * k, 0.1 * k);
  p.line(q([[-0.82, -0.46], [-0.4, -0.6], [0, -0.56], [0.4, -0.6], [0.82, -0.46]]), 0.075 * k);
  p.mirror(() => {
    p.a(0.85).line(q([[0.82, -0.46], [0.56, 0.2]]), 0.035 * k);
    p.line(q([[0.82, -0.46], [1.08, 0.2]]), 0.035 * k);
    p.a(1).fill(q([[0.5, 0.2], [1.14, 0.2], [1.04, 0.36], [0.92, 0.43], [0.72, 0.43], [0.6, 0.36]]));
  });
}

const SIGIL: Record<HeroClass, (p: Pen) => void> = {
  // Щит с крестом, венок и мечи по кругу
  warrior(p) {
    p.a(0.95).ring(0.93, 0.02);
    p.a(0.6).ring(0.87, 0.01);
    p.a(0.9).turn(8, () => {
      p.fill([[0, -0.85], [0.028, -0.76], [0.02, -0.56], [-0.02, -0.56], [-0.028, -0.76]]);
      p.fill([[-0.085, -0.56], [0.085, -0.56], [0.085, -0.535], [-0.085, -0.535]]);
      p.fill([[-0.014, -0.54], [0.014, -0.54], [0.014, -0.45], [-0.014, -0.45]]);
    });
    p.a(0.75).turn(8, () => p.fill([[0, -0.74], [0.035, -0.67], [0, -0.6], [-0.035, -0.67]]), TAU / 16);
    p.a(0.9).ring(0.42, 0.016);
    const sh: P[] = [[-0.25, -0.28], [0, -0.33], [0.25, -0.28], [0.25, 0.02], [0.14, 0.23], [0, 0.35], [-0.14, 0.23], [-0.25, 0.02]];
    p.line(sh, 0.026, true);
    p.fill([[-0.04, -0.27], [0.04, -0.27], [0.04, -0.08], [0.2, -0.08], [0.2, 0.0], [0.04, 0.0], [0.04, 0.27], [-0.04, 0.27], [-0.04, 0.0], [-0.2, 0.0], [-0.2, -0.08], [-0.04, -0.08]]);
  },
  // Семиконечная звезда, луны и кольцо знаков
  mage(p) {
    p.a(1).ring(0.95, 0.018);
    p.a(0.8).ring(0.8, 0.01);
    const pt = (i: number, r: number): P => [Math.cos((i / 7) * TAU - Math.PI / 2) * r, Math.sin((i / 7) * TAU - Math.PI / 2) * r];
    p.a(0.95).line(Array.from({ length: 7 }, (_, i) => pt((i * 3) % 7, 0.78)), 0.016, true);
    p.a(0.5).line(Array.from({ length: 7 }, (_, i) => pt((i * 2) % 7, 0.78)), 0.008, true);
    const gl = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚ';
    p.g.font = 'bold 0.105px serif';
    p.g.textAlign = 'center';
    p.g.textBaseline = 'middle';
    p.a(0.95);
    // Мелкий шрифт в единичном масштабе браузеры округляют — рисуем крупно и сжимаем
    p.turn(21, (i) => {
      p.g.translate(0, -0.875);
      p.g.scale(0.01, 0.01);
      p.g.font = 'bold 11px serif';
      p.g.fillText(gl[i], 0, 0);
    });
    for (let i = 0; i < 7; i++) {
      const [x, y] = pt(i, 0.78);
      p.cut(() => p.disc(x, y, 0.06));
      p.g.lineWidth = 0.014;
      p.g.beginPath();
      p.g.arc(x, y, 0.055, 0, TAU);
      p.g.stroke();
      p.disc(x, y, 0.02);
    }
    p.a(0.95).ring(0.22, 0.014);
    p.disc(0, 0, 0.15);
    p.cut(() => p.disc(0.06, -0.03, 0.125));
  },
  // Роза ветров из стрел и натянутый лук
  archer(p) {
    p.a(0.85).ring(0.93, 0.016, 8);
    p.a(0.6).ring(0.8, 0.008);
    p.turn(8, (i) => {
      const L = i % 2 ? 0.74 : 0.9;
      // Стрела: наконечник, древко, оперение
      p.a(0.95).line([[0, -0.36], [0, -L + 0.08]], i % 2 ? 0.012 : 0.018);
      p.fill([[0, -L], [0.055, -L + 0.14], [0, -L + 0.1], [-0.055, -L + 0.14]]);
      for (const s of [-1, 1]) p.a(0.8).fill([[0, -0.4], [s * 0.05, -0.36], [s * 0.05, -0.47], [0, -0.52]]);
    });
    p.a(0.75).ring(0.3, 0.012);
    p.a(0.95);
    p.g.lineWidth = 0.032;
    p.g.beginPath();
    p.g.arc(0, 0.14, 0.27, Math.PI * 1.08, Math.PI * 1.92);
    p.g.stroke();
    p.line([[-0.26, 0.06], [0, 0.18], [0.26, 0.06]], 0.01);
    p.line([[0, 0.18], [0, -0.2]], 0.018);
    p.fill([[0, -0.28], [0.045, -0.17], [-0.045, -0.17]]);
  },
  // Веер перьев в круге из перьев
  hunter(p) {
    p.a(1).ring(0.86, 0.022);
    p.turn(12, (i) => p.a(0.95).fill([[-0.045, -0.86], [-0.02, i % 3 ? -0.95 : -1], [0.05, -0.9], [0.03, -0.8]]));
    p.a(0.55).ring(0.7, 0.01);
    p.turn(6, () => p.a(0.75).fill([[-0.035, -0.7], [0.0, -0.54], [0.035, -0.7]]));
    quills(p, 0.52);
  },
  // Маска предка и следы волка
  summoner(p) {
    p.a(0.9).ring(0.92, 0.02, 12);
    p.a(0.7).turn(24, (i) => p.fill([[-0.018, -0.84], [0.018, -0.84], [0.018, i % 2 ? -0.79 : -0.73], [-0.018, i % 2 ? -0.79 : -0.73]]));
    p.a(0.9).turn(6, () => {
      p.g.lineWidth = 0.02;
      p.g.beginPath();
      for (let k = 0; k <= 26; k++) {
        const a = k * 0.36;
        const r = 0.012 + k * 0.0042;
        const [x, y] = [Math.cos(a) * r, -0.58 + Math.sin(a) * r];
        if (k) p.g.lineTo(x, y);
        else p.g.moveTo(x, y);
      }
      p.g.stroke();
    });
    p.a(0.95).blob([[0, -0.4], [0.24, -0.34], [0.28, -0.05], [0.18, 0.22], [0, 0.4], [-0.18, 0.22], [-0.28, -0.05], [-0.24, -0.34]]);
    p.cut(() => {
      p.mirror(() => p.fill([[0.05, -0.1], [0.2, -0.18], [0.18, -0.07], [0.07, -0.04]]));
      p.fill([[-0.025, -0.02], [0.025, -0.02], [0.05, 0.1], [-0.05, 0.1]]);
      p.fill([[-0.1, 0.17], [0.1, 0.17], [0.06, 0.24], [-0.06, 0.24]]);
      p.mirror(() => p.line([[0.12, 0.02], [0.2, 0.0]], 0.02));
      p.line([[0, -0.34], [0, -0.2]], 0.03);
    });
  },
  // Луна, следы когтей и лапа
  werewolf(p) {
    p.a(0.85).ring(0.92, 0.016);
    p.turn(5, () => {
      for (const [x, l] of [[-0.06, 0.8], [0, 1], [0.06, 0.8]]) p.a(0.95).fill([[x - 0.004, -0.92], [x + 0.03, -0.75], [x + 0.012, -0.92 + 0.36 * l], [x - 0.018, -0.75]]);
    });
    p.a(0.9).disc(0, 0, 0.47);
    p.cut(() => p.disc(0.14, -0.1, 0.42));
    p.a(1).blob([[0.12, 0.02], [0.26, 0.07], [0.27, 0.21], [0.12, 0.2], [-0.03, 0.21], [-0.02, 0.07]]);
    for (const [x, y, r] of [[-0.05, -0.06, 0.05], [0.06, -0.13, 0.058], [0.18, -0.13, 0.058], [0.29, -0.06, 0.05]]) p.disc(x, y, r);
  },
  // Шестерня, молот и насечки рун
  dwarf(p) {
    p.a(0.95);
    p.turn(12, () => p.fill([[-0.085, -0.8], [0.085, -0.8], [0.06, -0.96], [-0.06, -0.96]]));
    p.ring(0.77, 0.055);
    p.a(0.65).ring(0.62, 0.012);
    p.a(0.8).turn(6, (i) => {
      p.line([[-0.035, -0.6], [-0.035, -0.46]], 0.016);
      p.line(i % 2 ? [[-0.035, -0.6], [0.04, -0.55], [-0.035, -0.5]] : [[-0.035, -0.59], [0.045, -0.52]], 0.016);
    });
    p.ring(0.4, 0.02);
    p.a(1).g.rotate(-0.6);
    p.fill([[-0.03, -0.1], [0.03, -0.1], [0.035, 0.34], [-0.035, 0.34]]);
    p.fill([[-0.2, -0.27], [0.15, -0.27], [0.23, -0.18], [0.15, -0.08], [-0.2, -0.08]]);
    p.cut(() => p.line([[-0.13, -0.27], [-0.13, -0.08]], 0.014));
  },
  // Весы в кольце монет
  trader(p) {
    p.a(0.95).ring(0.95, 0.018);
    p.a(0.6).ring(0.66, 0.01);
    p.turn(12, (i) => {
      p.g.lineWidth = 0.018;
      p.g.beginPath();
      p.g.arc(0, -0.805, i % 3 ? 0.085 : 0.115, 0, TAU);
      p.g.stroke();
      if (i % 3) p.a(0.9).fill([[0, -0.85], [0.032, -0.805], [0, -0.76], [-0.032, -0.805]]);
      else p.a(0.95).disc(0, -0.805, 0.07);
    });
    p.a(0.7).turn(12, () => p.fill([[-0.012, -0.66], [0.012, -0.66], [0.012, -0.6], [-0.012, -0.6]]), TAU / 24);
    scales(p, 0.5);
  },
  // Месяц в паутине нитей, по кругу — двенадцать ножей остриём наружу
  umbra(p) {
    p.a(0.9).ring(0.97, 0.014);
    p.a(0.55).ring(0.62, 0.01);
    p.a(0.95).turn(12, () => {
      p.fill([[0, -0.94], [0.026, -0.82], [0.02, -0.72], [-0.02, -0.72], [-0.026, -0.82]]);
      p.fill([[-0.05, -0.72], [0.05, -0.72], [0.05, -0.7], [-0.05, -0.7]]);
      p.fill([[-0.009, -0.7], [0.009, -0.7], [0.009, -0.65], [-0.009, -0.65]]);
    });
    // Нити: звезда через пять
    const pt = (i: number): P => [Math.sin((i / 12) * TAU) * 0.62, -Math.cos((i / 12) * TAU) * 0.62];
    p.a(0.5);
    for (let i = 0; i < 12; i++) p.line([pt(i), pt(i + 5)], 0.007);
    p.cut(() => p.a(1).disc(0, 0, 0.3));
    p.a(1);
    lune(p, 0, 0, 0.25);
  },
  // Колба в кольце из пяти сосудов, соединённых трубками; между ними — знаки стихий
  alchemist(p) {
    p.a(0.9).ring(0.96, 0.016);
    p.a(0.55).ring(0.9, 0.008);
    p.a(0.7).ring(0.56, 0.012);
    p.a(0.95).turn(5, () => {
      // Склянка горлом наружу
      p.fill([[-0.045, -0.9], [0.045, -0.9], [0.045, -0.86], [0.028, -0.86], [0.028, -0.8], [0.09, -0.7], [0.09, -0.63], [-0.09, -0.63], [-0.09, -0.7], [-0.028, -0.8], [-0.028, -0.86], [-0.045, -0.86]]);
      p.cut(() => p.a(0.8).line([[-0.05, -0.71], [0.05, -0.71]], 0.014));
      p.a(0.9).line([[0, -0.63], [0, -0.56]], 0.02);
    });
    // Стихии: треугольники вершиной вверх и вниз, с чертой и без
    p.a(0.85).turn(5, (i) => {
      const up = i % 2 ? 1 : -1;
      p.line([[-0.06, -0.73 - 0.05 * up], [0.06, -0.73 - 0.05 * up], [0, -0.73 + 0.06 * up]], 0.012, true);
      if (i > 2) p.line([[-0.045, -0.73], [0.045, -0.73]], 0.01);
    }, TAU / 10);
    retortMark(p, 0, 0.03, 0.46);
  },
};
/** Круглая колба с каплей внутри и пузырями над горлом. */
function retortMark(p: Pen, x: number, y: number, s: number) {
  const at = (q: P): P => [x + q[0] * s, y + q[1] * s];
  p.a(1).ring(0.56 * s, 0.07 * s);
  p.fill([[-0.13, -0.52], [0.13, -0.52], [0.13, -0.86], [0.22, -0.86], [0.22, -0.96], [-0.22, -0.96], [-0.22, -0.86], [-0.13, -0.86]].map((q) => at(q as P)));
  p.a(0.95).fill([[0, -0.3], [0.2, 0.04], [0.19, 0.2], [0, 0.33], [-0.19, 0.2], [-0.2, 0.04]].map((q) => at(q as P)));
}
/** Месяц рогами вправо-вверх. */
function lune(p: Pen, x: number, y: number, r: number) {
  const g = p.g;
  g.beginPath();
  g.arc(x, y, r, -0.35, -0.35 - 1.2, false);
  const [cx, cy] = [x + Math.cos(-0.95) * r * 0.5, y + Math.sin(-0.95) * r * 0.5];
  const R1 = Math.hypot(x + Math.cos(-0.35) * r - cx, y + Math.sin(-0.35) * r - cy);
  g.arc(cx, cy, R1, Math.atan2(y + Math.sin(-1.55) * r - cy, x + Math.cos(-1.55) * r - cx), Math.atan2(y + Math.sin(-0.35) * r - cy, x + Math.cos(-0.35) * r - cx), true);
  g.fill();
}

/** Печать героя на земле. */
export const sigilOf = (cls: HeroClass) => paint(`sigil-${cls}`, 512, 0.9, SIGIL[cls]);

const EMBLEM = {
  // Сердце: сытость и второе дыхание
  heart(p: Pen) {
    const pts: P[] = Array.from({ length: 40 }, (_, i) => {
      const a = (i / 40) * TAU;
      return [0.05 * 16 * Math.sin(a) ** 3, -0.05 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) + 0.05];
    });
    p.a(0.55).fill(pts);
    p.a(1).line(pts, 0.1, true);
  },
  // Монета с весами
  coin(p: Pen) {
    p.a(0.28).disc(0, 0, 0.86);
    p.a(1).ring(0.9, 0.07);
    p.a(0.8).ring(0.74, 0.02);
    scales(p, 0.56);
  },
  shield(p: Pen) {
    const sh: P[] = [[-0.62, -0.66], [0, -0.78], [0.62, -0.66], [0.62, 0.06], [0.36, 0.52], [0, 0.82], [-0.36, 0.52], [-0.62, 0.06]];
    p.a(0.3).fill(sh);
    p.a(1).line(sh, 0.07, true);
    p.a(0.75).fill([[-0.11, -0.62], [0.11, -0.62], [0.09, -0.2], [0.46, -0.24], [0.46, 0.02], [0.09, -0.02], [0.11, 0.58], [0, 0.66], [-0.11, 0.58], [-0.09, -0.02], [-0.46, 0.02], [-0.46, -0.24], [-0.09, -0.2]]);
  },
  sword(p: Pen) {
    p.a(0.9).fill([[0, -0.94], [0.075, -0.8], [0.06, 0.34], [-0.06, 0.34], [-0.075, -0.8]]);
    p.cut(() => p.a(0.55).line([[0, -0.74], [0, 0.28]], 0.03));
    p.a(1).fill([[-0.3, 0.32], [0.3, 0.32], [0.34, 0.4], [0.06, 0.43], [-0.06, 0.43], [-0.34, 0.4]]);
    p.fill([[-0.04, 0.42], [0.04, 0.42], [0.04, 0.74], [-0.04, 0.74]]);
    p.disc(0, 0.8, 0.075);
  },
  // Волчья голова анфас, пасть раскрыта
  wolf(p: Pen) {
    p.a(0.88).mirror(() => p.fill([[0, -0.44], [0.17, -0.5], [0.42, -0.94], [0.52, -0.42], [0.72, -0.14], [0.54, -0.06], [0.66, 0.16], [0.44, 0.16], [0.42, 0.4], [0.27, 0.32], [0.2, 0.18], [0, 0.12]]));
    p.mirror(() => p.fill([[0.02, 0.5], [0.25, 0.4], [0.2, 0.76], [0, 0.88]]));
    p.a(1).mirror(() => {
      p.fill([[0.2, 0.18], [0.28, 0.18], [0.23, 0.42]]);
      p.fill([[0.05, 0.13], [0.11, 0.13], [0.08, 0.24]]);
      p.fill([[0.14, 0.52], [0.21, 0.5], [0.19, 0.34]]);
    });
    p.cut(() => {
      p.mirror(() => {
        p.fill([[0.11, -0.2], [0.36, -0.36], [0.31, -0.18], [0.16, -0.11]]);
        p.a(0.6).fill([[0.36, -0.52], [0.41, -0.78], [0.45, -0.48]]);
      });
      p.a(0.9).fill([[-0.09, 0.0], [0.09, 0.0], [0, 0.09]]);
    });
  },
  // Веер вороньих перьев
  demon(p: Pen) {
    quills(p, 0.95);
  },
  // Маска духа
  mask(p: Pen) {
    p.a(0.85).blob([[0, -0.66], [0.42, -0.56], [0.5, -0.1], [0.32, 0.4], [0, 0.74], [-0.32, 0.4], [-0.5, -0.1], [-0.42, -0.56]]);
    p.a(1).turn(5, (i) => i, 0);
    for (const [a, L] of [[-0.75, 0.86], [-0.38, 0.96], [0, 1], [0.38, 0.96], [0.75, 0.86]]) {
      p.g.save();
      p.g.rotate(a * 0.8);
      p.a(0.9).fill([[-0.045, -0.6], [0, -L], [0.045, -0.6]]);
      p.g.restore();
    }
    p.cut(() => {
      p.a(1).mirror(() => p.fill([[0.08, -0.16], [0.36, -0.3], [0.33, -0.1], [0.12, -0.05]]));
      p.fill([[-0.045, -0.04], [0.045, -0.04], [0.08, 0.16], [-0.08, 0.16]]);
      p.fill([[-0.17, 0.3], [0.17, 0.3], [0.1, 0.42], [-0.1, 0.42]]);
      p.line([[0, -0.56], [0, -0.3]], 0.05);
      p.mirror(() => {
        p.line([[0.2, 0.06], [0.36, 0.02]], 0.035);
        p.line([[0.2, 0.15], [0.32, 0.13]], 0.035);
      });
    });
  },
  hammer(p: Pen) {
    p.a(0.95).fill([[-0.06, -0.2], [0.06, -0.2], [0.07, 0.9], [-0.07, 0.9]]);
    p.fill([[-0.52, -0.76], [0.52, -0.76], [0.58, -0.66], [0.58, -0.28], [0.52, -0.18], [-0.52, -0.18], [-0.58, -0.28], [-0.58, -0.66]]);
    p.cut(() => {
      p.a(0.8).line([[-0.36, -0.74], [-0.36, -0.2]], 0.035);
      p.line([[0.36, -0.74], [0.36, -0.2]], 0.035);
      p.line([[-0.08, -0.32], [-0.08, -0.62], [0.1, -0.52], [-0.08, -0.43]], 0.035);
    });
  },
  // Натянутый лук со стрелой
  bow(p: Pen) {
    p.g.lineWidth = 0.1;
    p.a(1);
    p.mirror(() => {
      p.g.beginPath();
      p.g.moveTo(0, -0.36);
      p.g.bezierCurveTo(0.3, -0.42, 0.55, -0.2, 0.7, 0.2);
      p.g.quadraticCurveTo(0.76, 0.32, 0.88, 0.3);
      p.g.stroke();
      p.a(0.8).line([[0.76, 0.26], [0, 0.56]], 0.025);
      p.a(1).fill([[0, 0.5], [0.12, 0.6], [0.12, 0.84], [0, 0.72]]);
    });
    p.line([[0, 0.6], [0, -0.66]], 0.055);
    p.fill([[0, -0.97], [0.17, -0.6], [0, -0.68], [-0.17, -0.6]]);
  },
  // Луна со следами кратеров
  moon(p: Pen) {
    p.a(0.92).disc(0, 0, 0.72);
    p.cut(() => {
      p.a(0.28);
      for (const [x, y, r] of [[-0.24, -0.2, 0.17], [0.2, 0.16, 0.22], [0.26, -0.34, 0.1], [-0.3, 0.3, 0.12], [0, -0.5, 0.08], [-0.05, 0.5, 0.09]]) p.disc(x, y, r);
    });
  },
  // Круглая колба: жидкость с волной, крест лекаря, пузыри
  flask(p: Pen) {
    p.a(0.3).disc(0, 0.28, 0.58);
    p.a(1);
    p.g.save();
    p.g.translate(0, 0.28);
    p.ring(0.6, 0.085);
    p.g.restore();
    p.fill([[-0.15, -0.28], [-0.15, -0.66], [0.15, -0.66], [0.15, -0.28], [0.08, -0.25], [0.08, -0.6], [-0.08, -0.6], [-0.08, -0.25]]);
    p.fill([[-0.23, -0.78], [0.23, -0.78], [0.23, -0.66], [-0.23, -0.66]]);
    p.a(0.95).fill([[-0.1, 0.02], [0.1, 0.02], [0.1, 0.2], [0.28, 0.2], [0.28, 0.4], [0.1, 0.4], [0.1, 0.58], [-0.1, 0.58], [-0.1, 0.4], [-0.28, 0.4], [-0.28, 0.2], [-0.1, 0.2]]);
    p.a(0.8).disc(0.34, -0.5, 0.07);
    p.disc(-0.36, -0.68, 0.05);
    p.disc(0.44, -0.82, 0.045);
  },
  gear(p: Pen) {
    p.a(0.95).turn(10, () => p.fill([[-0.13, -0.6], [0.13, -0.6], [0.09, -0.88], [-0.09, -0.88]]));
    p.ring(0.53, 0.2);
    p.turn(5, () => p.fill([[-0.05, -0.14], [0.05, -0.14], [0.05, -0.46], [-0.05, -0.46]]));
    p.disc(0, 0, 0.17);
  },
  // Ночь: месяц и подвешенная к нему на нитке звезда
  night(p: Pen) {
    p.a(0.95);
    lune(p, -0.04, 0.06, 0.8);
    p.a(0.8).line([[0.3, -0.62], [0.3, -0.3]], 0.02);
    p.a(1).fill(Array.from({ length: 10 }, (_, i): P => {
      const a = (i / 10) * TAU, r = i % 2 ? 0.09 : 0.22;
      return [0.3 + Math.sin(a) * r, -0.12 - Math.cos(a) * r];
    }));
  },
  // Кошачья голова: уши, прорези глаз, усы
  cat(p: Pen) {
    p.a(0.95);
    p.blob([[-0.62, -0.1], [-0.6, -0.42], [-0.2, -0.42], [0.2, -0.42], [0.6, -0.42], [0.62, -0.1], [0.5, 0.4], [0.2, 0.66], [-0.2, 0.66], [-0.5, 0.4]]);
    p.mirror(() => p.fill([[0.16, -0.36], [0.56, -0.92], [0.62, -0.12]]));
    p.cut(() => {
      p.mirror(() => p.fill([[0.11, 0.12], [0.24, -0.06], [0.46, -0.1], [0.36, 0.12], [0.22, 0.17]]));
      p.fill([[-0.07, 0.32], [0.07, 0.32], [0, 0.41]]);
    });
    p.a(0.9).mirror(() => p.fill([[0.265, -0.07], [0.3, 0.02], [0.265, 0.13], [0.23, 0.02]]));
    p.a(0.7).mirror(() => {
      p.line([[0.4, 0.34], [0.92, 0.24]], 0.022);
      p.line([[0.4, 0.42], [0.9, 0.48]], 0.022);
    });
  },
} satisfies Record<string, (p: Pen) => void>;
export type EmblemId = keyof typeof EMBLEM;

export const emblemTex = (id: EmblemId) => paint(`emblem-${id}`, 256, 0.8, EMBLEM[id]);

/** Римские цифры из отрезков: рисуем сами, чтобы не зависеть от шрифта. Клетка 1 × 1, основание внизу. */
const ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
function roman(p: Pen, s: string, h: number) {
  const W = { I: 0.3, V: 0.72, X: 0.72 } as Record<string, number>;
  let x = -[...s].reduce((a, c) => a + W[c] * h, 0) / 2;
  for (const c of s) {
    const w = W[c] * h, [l, r] = [x + w * 0.08, x + w * 0.92], m = x + w / 2;
    if (c === 'I') p.line([[m, -h / 2], [m, h / 2]], h * 0.13);
    else if (c === 'V') {
      p.line([[l, -h / 2], [m, h / 2]], h * 0.13);
      p.line([[m, h / 2], [r, -h / 2]], h * 0.06);
    } else {
      p.line([[l, -h / 2], [r, h / 2]], h * 0.13);
      p.line([[r, -h / 2], [l, h / 2]], h * 0.06);
    }
    // Засечки
    for (const y of c === 'V' ? [-h / 2] : [-h / 2, h / 2]) for (const q of c === 'I' ? [m] : [l, r]) p.line([[q - h * 0.11, y], [q + h * 0.11, y]], h * 0.055);
    x += w;
  }
}
/** Часы полуночи: цифры, минутные риски, прорези стрелок, месяц у центра. */
export const clockTex = () =>
  paint('clock', 1024, 0.9, (p) => {
    p.a(0.9).ring(0.975, 0.012);
    p.a(0.7).ring(0.93, 0.006);
    p.a(0.75).ring(0.66, 0.007);
    p.turn(60, (i) => (i % 5 ? p.a(0.6).fill([[-0.003, -0.965], [0.003, -0.965], [0.003, -0.935], [-0.003, -0.935]]) : p.a(1).fill([[0, -0.99], [0.014, -0.952], [0, -0.915], [-0.014, -0.952]])));
    p.turn(12, (i) => {
      p.g.translate(0, -0.795);
      roman(p.a(1), ROMAN[i], 0.15);
    });
    p.a(0.6).turn(12, () => p.line([[0, -0.645], [0.055, -0.56], [0, -0.475], [-0.055, -0.56]], 0.007, true), TAU / 24);
    p.a(0.45).ring(0.46, 0.005);
    p.a(0.4).turn(24, (i) => p.line([[0, -0.46], [0, i % 2 ? -0.42 : -0.34]], 0.005));
    p.a(0.85);
    lune(p, 0, 0, 0.2);
  });

/** Борозды четырёх когтей: слегка изогнуты, от толстого начала к острому концу, края рваные. */
export const clawTex = () =>
  paint('claw', 512, 0.5, (p) => {
    for (let i = 0; i < 4; i++) {
      const x0 = -0.5 + i * 0.33, len = [0.72, 0.9, 0.86, 0.66][i], up = [0.1, 0, 0.02, 0.14][i];
      const L: P[] = [], Rr: P[] = [];
      for (let j = 0; j <= 26; j++) {
        const u = j / 26;
        const w = 0.062 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.62)), 0.85) * (1 + 0.2 * Math.sin(j * 7.3 + i * 5));
        const x = x0 + 0.16 * Math.sin(u * 2.2 + 0.2) - 0.1 * u * u, y = -len + up + u * len * 1.9;
        L.push([x - w, y]);
        Rr.push([x + w * 0.9, y]);
      }
      p.a(1).fill([...L, ...Rr.reverse()]);
    }
  });

/** Фонарь теневого театра: пятно света, в котором плывут вырезанные из бумаги звёзды, месяцы и рыбки. */
export const lampTex = () =>
  paint('lamp', 512, 0.55, (p) => {
    const g = p.g;
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [k, a] of [[0, 0.34], [0.7, 0.26], [0.9, 0.3], [0.955, 0.42], [0.975, 0.12], [1, 0]]) gr.addColorStop(k, `rgba(255,255,255,${a})`);
    g.save();
    g.fillStyle = gr;
    p.disc(0, 0, 1);
    g.restore();
    const star = (r: number, n = 5) => p.fill(Array.from({ length: n * 2 }, (_, i): P => { const a = (i / (n * 2)) * TAU, q = i % 2 ? r * 0.42 : r; return [Math.sin(a) * q, -Math.cos(a) * q]; }));
    const fish = (k: number) => {
      p.blob([[-0.1 * k, 0], [-0.04 * k, -0.055 * k], [0.05 * k, -0.045 * k], [0.11 * k, 0], [0.05 * k, 0.045 * k], [-0.04 * k, 0.055 * k]]);
      p.fill([[0.08 * k, 0], [0.16 * k, -0.06 * k], [0.14 * k, 0], [0.16 * k, 0.06 * k]]);
      p.cut(() => p.disc(-0.055 * k, -0.012 * k, 0.012 * k));
    };
    p.a(0.95).turn(6, (i) => {
      g.translate(0, -0.72);
      g.rotate(0.4 * (i % 3) - 0.3);
      if (i % 2) lune(p, 0, 0, 0.1);
      else star(0.115);
    });
    p.a(0.9).turn(6, (i) => {
      g.translate(0, -0.47);
      g.rotate(i * 1.3);
      if (i % 2) fish(1.05);
      else star(0.07);
    }, TAU / 12);
    p.a(0.8).turn(12, (i) => { g.translate(0, i % 2 ? -0.88 : -0.6); star(i % 3 ? 0.03 : 0.042, 4); }, TAU / 24);
    p.a(0.8).turn(5, () => { g.translate(0, -0.22); star(0.045, 4); });
  });

/** Граница опасной области: тонкая черта и мягкий отсвет внутрь — без толстого обруча. */
export function edgeTex(): THREE.CanvasTexture {
  let t = cache.get('edge');
  if (t) return t;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  for (const [k, a] of [[0, 0], [0.72, 0.02], [0.93, 0.3], [0.955, 0.85], [0.975, 0.85], [1, 0]]) gr.addColorStop(k, `rgba(255,255,255,${a})`);
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.name = 'edge';
  cache.set('edge', t);
  return t;
}
