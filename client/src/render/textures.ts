import * as THREE from 'three';
import { Rng } from '@game/shared';
import { memo } from './pace';

/**
 * Процедурные текстуры: рисуются на canvas при запуске, без файлов.
 * Поверхностные текстуры светлые (0.7–1.0), чтобы умножаться на цвет материала
 * и добавлять детали, не меняя палитру.
 */

type Draw = (g: CanvasRenderingContext2D, s: number, r: Rng) => void;

const cache = new Map<string, THREE.Texture>();
/** Анизотропная фильтрация: чёткость земли и стен под острым углом (ультра — максимум видеокарты). */
let aniso = 4;
export function textureAnisotropy(): number {
  return aniso;
}
export function setTextureAnisotropy(n: number) {
  if (n === aniso) return;
  aniso = n;
  for (const t of cache.values()) {
    t.anisotropy = n;
    t.needsUpdate = true;
  }
  for (const t of repCache.values()) {
    t.anisotropy = n;
    t.needsUpdate = true;
  }
  for (const t of normalCache.values()) {
    t.anisotropy = n;
    t.needsUpdate = true;
  }
}

/**
 * Листва с прозрачным краем: у прозрачных точек холста цвета нет (чёрный), и при уменьшении он просачивается тёмной
 * каймой. Поэтому рисунок переносится в обычные данные, а под прозрачное кладётся средний тон листа.
 */
function solidEdges(c: HTMLCanvasElement): THREE.DataTexture {
  const { width: w, height: h } = c;
  const src = c.getContext('2d')!.getImageData(0, 0, w, h).data;
  let sum = 0, n = 0;
  for (let i = 0; i < src.length; i += 4) if (src[i + 3] > 200) (sum += src[i]), n++;
  const mean = n ? sum / n : 128;
  const out = new Uint8Array(src.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, o = ((h - 1 - y) * w + x) * 4, a = src[i + 3];
      for (let k = 0; k < 3; k++) out[o + k] = a > 24 ? src[i + k] : mean;
      out[o + 3] = a;
    }
  const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

function make(key: string, size: number, draw: Draw, repeat = true, leafy = false): THREE.Texture {
  return memo(cache, key, () => paint(key, size, draw, repeat, leafy));
}

function paint(key: string, size: number, draw: Draw, repeat: boolean, leafy: boolean): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  // Холст потом читается для карты нормалей — подсказываем браузеру держать его в памяти
  const g = c.getContext('2d', { willReadFrequently: true })!;
  draw(g, size, new Rng(key.length * 7919 + size));
  // Браузер копит команды и рисует при первом чтении: пусть это случится здесь, отдельно от счёта рельефа
  g.getImageData(0, 0, 1, 1);
  const t = leafy ? solidEdges(c) : new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.name = key;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const normalCache = new Map<string, THREE.Texture>();
/**
 * Карта нормалей из яркости текстуры (тёмное — углубления): ткань, кора, камень
 * получают объём от освещения. Считается один раз на текстуру.
 */
export function normalFor(tex: THREE.Texture, strength = 2.2): THREE.Texture | null {
  const img = tex.image as HTMLCanvasElement | undefined;
  if (!img || !(img instanceof HTMLCanvasElement)) return null;
  return memo(normalCache, `${tex.uuid}|${strength}`, () => bumps(tex, img, strength));
}

function bumps(tex: THREE.Texture, img: HTMLCanvasElement, strength: number): THREE.Texture {
  // Та же картинка с другим повтором (мостовая, доски) — тот же рельеф: и считается, и лежит в видеопамяти один раз
  const src = memo(bumpSources, `${tex.source.uuid}|${strength}`, () => new THREE.CanvasTexture(paintBumps(img, strength)).source);
  const n = new THREE.CanvasTexture(src.data as HTMLCanvasElement);
  n.source = src;
  n.wrapS = tex.wrapS;
  n.wrapT = tex.wrapT;
  n.repeat.copy(tex.repeat);
  n.anisotropy = aniso;
  return n;
}

const bumpSources = new Map<string, THREE.Source>();
function paintBumps(img: HTMLCanvasElement, strength: number): HTMLCanvasElement {
  const w = img.width;
  const h = img.height;
  const src = img.getContext('2d')!.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = (src[i * 4] * 0.3 + src[i * 4 + 1] * 0.59 + src[i * 4 + 2] * 0.11) / 255;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  // Холст ещё прочтут для общего массива фактур (charAtlas) — держим его в памяти
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const out = g.createImageData(w, h);
  const D = out.data;
  for (let y = 0; y < h; y++) {
    const row = y * w, down = ((y + 1) % h) * w, up = ((y + h - 1) % h) * w;
    for (let x = 0; x < w; x++) {
      const dx = (lum[row + (x + 1 < w ? x + 1 : 0)] - lum[row + (x ? x - 1 : w - 1)]) * strength;
      const dy = (lum[down + x] - lum[up + x]) * strength;
      const l = Math.sqrt(dx * dx + dy * dy + 1);
      const o = (row + x) * 4;
      D[o] = ((-dx / l) * 0.5 + 0.5) * 255;
      D[o + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      D[o + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      D[o + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
  return c;
}

const grey = (v: number, a = 1) => {
  const c = Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `rgba(${c},${c},${c},${a})`;
};

/** Мягкие пятна — основа для «живой» поверхности. */
function blotches(g: CanvasRenderingContext2D, s: number, r: Rng, n: number, lo: number, hi: number, rad: [number, number]) {
  for (let i = 0; i < n; i++) {
    const x = r.range(0, s);
    const y = r.range(0, s);
    const rr = r.range(rad[0], rad[1]) * s;
    const v = r.range(lo, hi);
    // рисуем с переносом по краям, чтобы текстура тайлилась бесшовно
    for (const dx of [-s, 0, s])
      for (const dy of [-s, 0, s]) {
        if (x + dx + rr <= 0 || x + dx - rr >= s || y + dy + rr <= 0 || y + dy - rr >= s) continue;
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rr);
        gr.addColorStop(0, grey(v, 0.35));
        gr.addColorStop(1, grey(v, 0));
        g.fillStyle = gr;
        g.fillRect(x + dx - rr, y + dy - rr, rr * 2, rr * 2);
      }
  }
}

// ------------------------------------------------------------------ поверхности

export function grassTex() {
  // Мягкая трава: травинки читаются по светлым кончикам, просветы между ними лишь чуть темнее. Тёмные крапинки на чётком экране телефона — зерно
  return make('grass', 512, (g, s, r) => {
    g.fillStyle = grey(0.8);
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 46, 0.6, 1.0, [0.04, 0.16]);
    // просветы земли
    for (let i = 0; i < 900; i++) {
      g.fillStyle = grey(r.range(0.56, 0.68), r.range(0.3, 0.5));
      g.beginPath();
      g.arc(r.range(0, s), r.range(0, s), r.range(1.2, 2.8), 0, Math.PI * 2);
      g.fill();
    }
    // травинки (с переносом через край — текстура бесшовна)
    g.lineCap = 'round';
    for (let i = 0; i < 3400; i++) {
      const x = r.range(0, s);
      const y = r.range(0, s);
      const len = r.range(5, 15);
      const a = -Math.PI / 2 + r.range(-0.55, 0.55);
      const bend = r.range(-2.5, 2.5);
      const v = r.range(0.66, 0.98);
      g.lineWidth = r.range(1.3, 2.8);
      for (const dx of x < 16 ? [0, s] : x > s - 16 ? [0, -s] : [0])
        for (const dy of y < 16 ? [0, s] : y > s - 16 ? [0, -s] : [0]) {
          const x0 = x + dx;
          const y0 = y + dy;
          const grd = g.createLinearGradient(x0, y0, x0 + Math.cos(a) * len, y0 + Math.sin(a) * len);
          grd.addColorStop(0, grey(v * 0.84, 0.8));
          grd.addColorStop(1, grey(Math.min(1, v + 0.1), 0.9));
          g.strokeStyle = grd;
          g.beginPath();
          g.moveTo(x0, y0);
          g.quadraticCurveTo(x0 + Math.cos(a) * len * 0.5 + bend, y0 + Math.sin(a) * len * 0.5, x0 + Math.cos(a) * len, y0 + Math.sin(a) * len);
          g.stroke();
        }
    }
    // клеверок
    for (let i = 0; i < 46; i++) {
      const x = r.range(8, s - 8);
      const y = r.range(8, s - 8);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        g.fillStyle = grey(0.55, 0.5);
        g.beginPath();
        g.arc(x + Math.cos(a) * 3, y + Math.sin(a) * 3 + 0.8, 2.7, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = grey(1, 0.6);
        g.beginPath();
        g.arc(x + Math.cos(a) * 3, y + Math.sin(a) * 3, 2.5, 0, Math.PI * 2);
        g.fill();
      }
    }
  });
}

/**
 * Земляная дорога и тропа — цветная текстура ленты: u — поперёк (0…1), v — вдоль (бесшовно).
 * road — тракт с двумя колеями от телег и травой посередине; trail — тропинка: светлая утоптанная середина;
 * plain — просто утоптанная земля (поляна у костра), без краёв. По краям ленты — травинки, наползающие на землю.
 */
export function trackTex(kind: 'road' | 'trail' | 'plain') {
  return make(`track-${kind}`, 256, (g, s, r) => {
    const W = s;
    const H = s;
    const col = (rr: number, gg: number, bb: number, a = 1) => `rgba(${Math.round(rr)},${Math.round(gg)},${Math.round(bb)},${a})`;
    // Основа: утоптанная земля с пятнами
    g.fillStyle = col(168, 136, 96);
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 60; i++) {
      const x = r.range(0, W);
      const y = r.range(0, H);
      const rad = r.range(10, 40);
      const k = r.range(0.82, 1.12);
      for (const dy of [-H, 0, H]) {
        const gr = g.createRadialGradient(x, y + dy, 0, x, y + dy, rad);
        gr.addColorStop(0, col(168 * k, 136 * k, 96 * k, 0.45));
        gr.addColorStop(1, col(168 * k, 136 * k, 96 * k, 0));
        g.fillStyle = gr;
        g.fillRect(x - rad, y + dy - rad, rad * 2, rad * 2);
      }
    }
    const band = (u: number, w: number, c: string) => {
      const gr = g.createLinearGradient((u - w) * W, 0, (u + w) * W, 0);
      gr.addColorStop(0, c.replace(/[\d.]+\)$/, '0)'));
      gr.addColorStop(0.5, c);
      gr.addColorStop(1, c.replace(/[\d.]+\)$/, '0)'));
      g.fillStyle = gr;
      g.fillRect((u - w) * W, 0, w * 2 * W, H);
    };
    if (kind === 'road') {
      // Две колеи: мягкие тёмные ложбины, слегка виляют (период — высота текстуры, шва нет), с короткими бороздами
      for (const [u, ph] of [[0.31, 0], [0.69, 2.1]] as const) {
        const cx = (y: number) => (u + 0.018 * Math.sin((y / H) * Math.PI * 2 * 2 + ph) + 0.008 * Math.sin((y / H) * Math.PI * 2 * 5 + ph)) * W;
        for (let y = 0; y < H; y += 2) {
          const gr = g.createRadialGradient(cx(y), y, 0, cx(y), y, 0.085 * W);
          gr.addColorStop(0, col(110, 84, 56, 0.09));
          gr.addColorStop(1, col(110, 84, 56, 0));
          g.fillStyle = gr;
          g.fillRect(cx(y) - 0.09 * W, y - 0.09 * W, 0.18 * W, 0.18 * W);
        }
        for (let i = 0; i < 40; i++) {
          const y0 = r.range(0, H);
          const len = r.range(8, 34);
          const off = r.range(-0.04, 0.04) * W;
          g.strokeStyle = r.chance(0.6) ? col(96, 72, 48, 0.35) : col(196, 170, 130, 0.3);
          g.lineWidth = r.range(0.7, 1.4);
          for (const dy of [-H, 0, H]) {
            g.beginPath();
            g.moveTo(cx(y0) + off, y0 + dy);
            g.lineTo(cx(y0 + len) + off, y0 + len + dy);
            g.stroke();
          }
        }
      }
      // Горб посередине светлее, по нему — редкая трава
      band(0.5, 0.1, col(186, 158, 116, 0.5));
    } else if (kind === 'trail') band(0.5, 0.22, col(190, 162, 120, 0.55));
    // Камешки с тенью снизу
    for (let i = 0; i < (kind === 'road' ? 150 : 110); i++) {
      const x = r.range(0.1, 0.9) * W;
      const y = r.range(0, H);
      const rad = r.range(1.2, 3.4);
      const v = r.range(150, 205);
      for (const dy of [-H, 0, H]) {
        g.fillStyle = col(70, 56, 40, 0.5);
        g.beginPath();
        g.ellipse(x + 0.6, y + dy + 1.1, rad, rad * 0.75, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = col(v, v * 0.96, v * 0.9);
        g.beginPath();
        g.ellipse(x, y + dy, rad, rad * 0.75, r.range(0, 3), 0, Math.PI * 2);
        g.fill();
      }
    }
    // Мелкая крошка и трещинки
    for (let i = 0; i < 900; i++) {
      const v = r.range(0, 1) < 0.5 ? r.range(95, 125) : r.range(190, 220);
      g.fillStyle = col(v, v * 0.84, v * 0.62, r.range(0.25, 0.6));
      g.fillRect(r.range(0, W), r.range(0, H), r.range(0.8, 1.8), r.range(0.8, 1.8));
    }
    const blades = (u0: number, u1: number, n: number, inward: number) => {
      g.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const x = r.range(u0, u1) * W;
        const y = r.range(0, H);
        const len = r.range(5, 13);
        const a = -Math.PI / 2 + r.range(-0.6, 0.6) + inward * 0.5;
        const gg = r.range(110, 160);
        g.strokeStyle = col(gg * 0.55, gg, gg * 0.38, 0.9);
        g.lineWidth = r.range(1, 2.2);
        for (const dy of [-H, 0, H]) {
          g.beginPath();
          g.moveTo(x, y + dy);
          g.quadraticCurveTo(x + Math.cos(a) * len * 0.5, y + dy + Math.sin(a) * len * 0.5, x + Math.cos(a) * len, y + dy + Math.sin(a) * len);
          g.stroke();
        }
      }
    };
    if (kind !== 'plain') {
      // Трава по краям ленты (наползает на землю) и пучки посередине тракта
      blades(0, 0.17, 420, 1);
      blades(0.83, 1, 420, -1);
      if (kind === 'road') blades(0.47, 0.53, 40, 0);
    }
  });
}

/**
 * Листва крон и кустов: тёмная глубина и три слоя острых листьев, каждый светлее предыдущего, у каждого листа
 * освещённый верхний край и жилка — крона читается листьями, а не размытым пятном.
 */
export function foliageTex() {
  return make('foliage', 512, (g, s, r) => {
    g.fillStyle = grey(0.52);
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 18, 0.4, 0.66, [0.05, 0.14]);
    const leaf = (x: number, y: number, a: number, l: number, v: number) => {
      const w = l * r.range(0.36, 0.5);
      for (const dx of x < l ? [0, s] : x > s - l ? [0, -s] : [0])
        for (const dy of y < l ? [0, s] : y > s - l ? [0, -s] : [0]) {
          g.save();
          g.translate(x + dx, y + dy);
          g.rotate(a);
          const grd = g.createLinearGradient(0, -w, 0, w);
          grd.addColorStop(0, grey(Math.min(1, v + 0.16)));
          grd.addColorStop(0.55, grey(v));
          grd.addColorStop(1, grey(v * 0.8));
          g.fillStyle = grd;
          g.beginPath();
          g.moveTo(-l, 0);
          g.quadraticCurveTo(-l * 0.1, -w * 1.9, l, 0);
          g.quadraticCurveTo(-l * 0.1, w * 1.9, -l, 0);
          g.fill();
          g.strokeStyle = grey(v * 0.7, 0.6);
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(-l * 0.85, 0);
          g.lineTo(l * 0.8, 0);
          g.stroke();
          g.restore();
        }
    };
    const layers: [number, number, number][] = [
      [650, 0.66, 0.8],
      [560, 0.78, 0.92],
      [420, 0.88, 1.0],
    ];
    for (const [n, lo, hi] of layers)
      for (let i = 0; i < n; i++) {
        // листья слегка свисают — чаще смотрят вниз-вбок
        const a = Math.PI / 2 + r.range(-1.3, 1.3) + (r.chance(0.5) ? Math.PI : 0) * 0.4;
        leaf(r.range(0, s), r.range(0, s), a, r.range(8, 15), r.range(lo, hi));
      }
  });
}

export function sandTex() {
  return make('sand', 256, (g, s, r) => {
    g.fillStyle = grey(0.93);
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 20, 0.8, 1, [0.08, 0.25]);
    for (let i = 0; i < 2200; i++) {
      g.fillStyle = grey(r.range(0.65, 1), r.range(0.3, 0.8));
      g.fillRect(r.range(0, s), r.range(0, s), r.range(1, 2.2), r.range(1, 2.2));
    }
    // волнистые следы ветра
    g.strokeStyle = grey(0.78, 0.35);
    g.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      const y0 = r.range(0, s);
      g.beginPath();
      for (let x = -10; x <= s + 10; x += 8) g.lineTo(x, y0 + Math.sin(x * 0.05 + i) * 5);
      g.stroke();
    }
  });
}

export function stoneTex() {
  return make('stone', 512, (g, s, r) => {
    g.fillStyle = grey(0.62);
    g.fillRect(0, 0, s, s);
    const rows = 6;
    const h = s / rows;
    for (let row = 0; row < rows; row++) {
      course(s, r, h * 1.1, h * 1.9, row % 2 ? h * 0.7 : 0, (x, w) => {
        const v = r.range(0.82, 1.0);
        const cut = r.chance(0.35) ? [r.range(0, 1), ...Array.from({ length: 4 }, () => r.range(-8, 8))] : null;
        wrapped(g, s, x, w, () => {
        const x0 = x + 3;
        const y0 = row * h + 3;
        const ww = w - 6;
        g.fillStyle = grey(v);
        g.beginPath();
        g.roundRect(x0, y0, Math.max(4, ww), h - 6, 8);
        g.fill();
        // светлая фаска сверху и тень снизу
        g.fillStyle = grey(1, 0.35);
        g.fillRect(x0 + 4, y0 + 2, Math.max(0, ww - 8), 4);
        g.fillStyle = grey(0.55, 0.35);
        g.fillRect(x0 + 4, y0 + h - 12, Math.max(0, ww - 8), 4);
        // трещинка
        if (cut) {
          g.strokeStyle = grey(0.55, 0.7);
          g.lineWidth = 1.5;
          g.beginPath();
          let cx = x0 + 10 + cut[0] * Math.max(2, ww - 20);
          let cy = y0 + 6;
          g.moveTo(cx, cy);
          for (let k = 0; k < 4; k++) {
            cx += cut[k + 1];
            cy += (h - 12) / 4;
            g.lineTo(cx, cy);
          }
          g.stroke();
        }
        });
      });
    }
    blotches(g, s, r, 25, 0.7, 1, [0.05, 0.15]);
  });
}

export function rockTex() {
  return make('rock', 256, (g, s, r) => {
    g.fillStyle = grey(0.9);
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 40, 0.65, 1, [0.06, 0.2]);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = grey(r.range(0.6, 1), 0.5);
      g.fillRect(r.range(0, s), r.range(0, s), 2, 2);
    }
    // Трещины: идут в одну сторону, сужаются и ветвятся; снизу — светлый скол. Беспорядочные ломаные читались бы как значки
    const crack = (x: number, y: number, a: number, n: number, w: number) => {
      for (let k = 0; k < n; k++) {
        const len = r.range(5, 10);
        const x1 = x + Math.cos(a) * len;
        const y1 = y + Math.sin(a) * len;
        const lw = w * (1 - (k / n) * 0.8);
        for (const [dx, dy] of [[0, 0], [s, 0], [-s, 0], [0, s], [0, -s]]) for (const [o, tone, al] of [[lw * 0.8, 1, 0.3], [0, 0.55, 0.42]]) {
          g.strokeStyle = grey(tone, al);
          g.lineWidth = lw;
          g.beginPath();
          g.moveTo(x + dx, y + dy + o);
          g.lineTo(x1 + dx, y1 + dy + o);
          g.stroke();
        }
        if (w > 1 && k > 2 && r.chance(0.16)) crack(x1, y1, a + (r.chance(0.5) ? 1 : -1) * r.range(0.5, 0.9), 5, lw * 0.6);
        x = x1;
        y = y1;
        a += r.range(-0.42, 0.42);
      }
    };
    for (let i = 0; i < 4; i++) crack(r.range(0, s), r.range(0, s), r.range(0, 6.28), 12, 1.5);
  });
}

export function woodTex() {
  return make('wood', 512, (g, s, r) => {
    const planks = 4;
    const w = s / planks;
    for (let p = 0; p < planks; p++) {
      const v = r.range(0.84, 1);
      g.fillStyle = grey(v);
      g.fillRect(p * w, 0, w, s);
      // волокна
      for (let k = 0; k < 18; k++) {
        const x0 = p * w + r.range(4, w - 4);
        g.strokeStyle = grey(v - r.range(0.08, 0.2), 0.6);
        g.lineWidth = r.range(1, 2.5);
        g.beginPath();
        for (let y = 0; y <= s; y += 16) g.lineTo(x0 + Math.sin(y * 0.02 + k) * 3, y);
        g.stroke();
      }
      // сучок
      if (r.chance(0.7)) {
        const kx = p * w + r.range(15, w - 15);
        const ky = r.range(20, s - 20);
        for (let ring = 3; ring >= 1; ring--) {
          g.strokeStyle = grey(0.6 + ring * 0.08, 0.8);
          g.lineWidth = 2;
          g.beginPath();
          g.ellipse(kx, ky, ring * 4, ring * 7, 0, 0, Math.PI * 2);
          g.stroke();
        }
      }
      // стык досок и гвозди
      g.fillStyle = grey(0.45);
      g.fillRect(p * w, 0, 3, s);
      g.fillStyle = grey(0.5);
      for (const y of [s * 0.1, s * 0.6]) {
        g.beginPath();
        g.arc(p * w + w / 2, y, 3, 0, Math.PI * 2);
        g.fill();
      }
    }
  });
}

export function barkTex() {
  return make('bark', 256, (g, s, r) => {
    g.fillStyle = grey(0.88);
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 70; i++) {
      const x = r.range(0, s);
      g.strokeStyle = grey(r.range(0.55, 0.8), 0.8);
      g.lineWidth = r.range(2, 5);
      g.beginPath();
      let y = r.range(-40, s);
      let cx = x;
      g.moveTo(cx, y);
      const len = r.range(40, 140);
      for (let k = 0; k < len; k += 10) {
        cx += r.range(-2, 2);
        y += 10;
        g.lineTo(cx, y);
      }
      g.stroke();
    }
    blotches(g, s, r, 12, 0.75, 1, [0.1, 0.2]);
  });
}

/** Спил бревна: годовые кольца, трещины от сердцевины, тёмная заболонь у края. Рисунок по всему кругу. */
export function endGrainTex() {
  return make('endGrain', 256, (g, s, r) => {
    const m = s / 2;
    g.fillStyle = grey(0.55);
    g.fillRect(0, 0, s, s);
    const wob = Array.from({ length: 5 }, () => [r.range(0.004, 0.014), r.range(0, 6.28)]);
    const ring = (rad: number) => {
      g.beginPath();
      for (let a = 0; a <= 64; a++) {
        const t = (a / 64) * Math.PI * 2;
        let k = rad;
        wob.forEach(([am, ph], j) => (k += am * s * Math.sin(t * (j + 2) + ph) * (rad / m)));
        const x = m + s * 0.02 + Math.cos(t) * k, y = m - s * 0.015 + Math.sin(t) * k;
        if (a) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.closePath();
    };
    ring(m * 0.99);
    g.fillStyle = grey(0.9);
    g.fill();
    for (let rad = m * 0.95; rad > 3; rad -= r.range(4.5, 8.5)) {
      ring(rad);
      g.strokeStyle = grey(r.range(0.6, 0.74), 0.85);
      g.lineWidth = r.range(1, 2.6);
      g.stroke();
    }
    for (let i = 0; i < 7; i++) {
      const a = r.range(0, 6.28), l = m * r.range(0.35, 0.92);
      g.strokeStyle = grey(0.4, 0.75);
      g.lineWidth = r.range(0.8, 2);
      g.beginPath();
      g.moveTo(m, m);
      g.lineTo(m + Math.cos(a + 0.06) * l * 0.5, m + Math.sin(a + 0.06) * l * 0.5);
      g.lineTo(m + Math.cos(a) * l, m + Math.sin(a) * l);
      g.stroke();
    }
    g.fillStyle = grey(0.5);
    g.beginPath();
    g.arc(m + s * 0.02, m - s * 0.015, 4, 0, Math.PI * 2);
    g.fill();
  }, false);
}

/** Клёпки бочки: вертикальные дощечки вокруг, у каждой свой тон и волокно, между ними тёмные швы. */
export function staveTex() {
  return make('stave', 256, (g, s, r) => {
    const n = 14, w = s / n;
    for (let i = 0; i < n; i++) {
      const v = r.range(0.76, 0.98);
      g.fillStyle = grey(v);
      g.fillRect(i * w, 0, w + 1, s);
      for (let k = 0; k < 7; k++) {
        const x = i * w + r.range(2, w - 2);
        g.strokeStyle = grey(v * r.range(0.72, 0.9), 0.6);
        g.lineWidth = r.range(0.6, 1.4);
        g.beginPath();
        g.moveTo(x, 0);
        g.bezierCurveTo(x + r.range(-2, 2), s * 0.33, x + r.range(-2, 2), s * 0.66, x, s);
        g.stroke();
      }
      g.fillStyle = grey(0.32, 0.9);
      g.fillRect(i * w - 0.9, 0, 1.8, s);
      g.fillStyle = grey(1, 0.35);
      g.fillRect(i * w + 1.2, 0, 1.2, s);
    }
  });
}

export function leafTex() {
  return make('leaf', 256, (g, s, r) => {
    g.fillStyle = grey(0.9);
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 260; i++) {
      const x = r.range(0, s);
      const y = r.range(0, s);
      const a = r.range(0, Math.PI * 2);
      const l = r.range(7, 13);
      g.fillStyle = grey(r.range(0.72, 1), 0.75);
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.beginPath();
      g.ellipse(0, 0, l, l * 0.45, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = grey(0.7, 0.5);
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(-l, 0);
      g.lineTo(l, 0);
      g.stroke();
      g.restore();
    }
  });
}

export function clothTex() {
  // Саржевое плетение: мелкие диагональные нити, потёртости и складки — ткань, а не вязаная сетка
  return make('cloth', 256, (g, s, r) => {
    g.fillStyle = grey(0.92);
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 22, 0.8, 1, [0.06, 0.22]);
    g.lineWidth = 1;
    for (let i = -s; i < s * 2; i += 3) {
      g.strokeStyle = grey(r.range(0.8, 0.88), 0.55);
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + s * 0.5, s);
      g.stroke();
    }
    for (let i = 0; i < s; i += 2) {
      g.fillStyle = grey(0.97, 0.18);
      g.fillRect(0, i, s, 1);
    }
    // Мягкие продольные складки
    for (let k = 0; k < 6; k++) {
      const x = r.range(0, s);
      const w = r.range(6, 16);
      const gr = g.createLinearGradient(x - w, 0, x + w, 0);
      gr.addColorStop(0, grey(0.9, 0));
      gr.addColorStop(0.5, grey(0.72, 0.35));
      gr.addColorStop(1, grey(0.9, 0));
      g.fillStyle = gr;
      g.fillRect(x - w, 0, w * 2, s);
    }
  });
}

// ------------------------------------------------------------------ эффекты (белые маски, тонируются цветом материала)

export function softTex() {
  return make(
    'soft',
    128,
    (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.25, 'rgba(255,255,255,0.75)');
      gr.addColorStop(0.6, 'rgba(255,255,255,0.18)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
    },
    false,
  );
}

export function ringTex() {
  return make(
    'ring',
    256,
    (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(0.62, 'rgba(255,255,255,0.05)');
      gr.addColorStop(0.86, 'rgba(255,255,255,0.95)');
      gr.addColorStop(0.92, 'rgba(255,255,255,1)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
    },
    false,
  );
}

/** Ряд камней без шва: ширины подогнаны так, чтобы ряд укладывался в плитку целиком; камень у края рисуется дважды. */
function course(s: number, r: Rng, w0: number, w1: number, shift: number, draw: (x: number, w: number) => void) {
  const ws: number[] = [];
  let sum = 0;
  while (sum < s - w0 * 0.5) {
    ws.push(r.range(w0, w1));
    sum += ws[ws.length - 1];
  }
  let x = -shift;
  for (const w of ws) {
    const q = (w / sum) * s;
    draw(x, q);
    x += q;
  }
}
/** Нарисовать и копию за краем плитки — чтобы камень на стыке не обрывался. */
function wrapped(g: CanvasRenderingContext2D, s: number, x: number, w: number, draw: () => void) {
  draw();
  const dx = x < 0 ? s : x + w > s ? -s : 0;
  if (!dx) return;
  g.save();
  g.translate(dx, 0);
  draw();
  g.restore();
}

/** Серп удара: яркий передний край, мягкий хвост. */
export function slashTex() {
  return make(
    'slash',
    256,
    (g, s) => {
      const cx = s / 2;
      const cy = s / 2;
      for (let i = 0; i < 60; i++) {
        const k = i / 60;
        const a0 = -Math.PI * 0.45 + k * Math.PI * 0.9;
        g.strokeStyle = `rgba(255,255,255,${Math.pow(k, 1.6) * 0.95})`;
        g.lineWidth = 4 + k * 38;
        g.beginPath();
        g.arc(cx, cy, s * 0.36, a0, a0 + Math.PI * 0.03);
        g.stroke();
      }
      // тонкая яркая кромка
      g.strokeStyle = 'rgba(255,255,255,1)';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(cx, cy, s * 0.44, -Math.PI * 0.05, Math.PI * 0.45);
      g.stroke();
    },
    false,
  );
}

/** Магический круг с рунами. */
export function runeTex() {
  return make(
    'rune',
    512,
    (g, s, r) => {
      const c = s / 2;
      g.strokeStyle = 'white';
      g.fillStyle = 'white';
      g.lineWidth = 6;
      g.beginPath();
      g.arc(c, c, s * 0.47, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 3;
      g.beginPath();
      g.arc(c, c, s * 0.4, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.arc(c, c, s * 0.2, 0, Math.PI * 2);
      g.stroke();
      // гексаграмма
      g.lineWidth = 3;
      for (const off of [0, Math.PI / 3]) {
        g.beginPath();
        for (let i = 0; i <= 3; i++) {
          const a = off + (i / 3) * Math.PI * 2 - Math.PI / 2;
          g.lineTo(c + Math.cos(a) * s * 0.4, c + Math.sin(a) * s * 0.4);
        }
        g.stroke();
      }
      // руны по кругу
      const glyphs = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ';
      g.font = `bold ${Math.round(s * 0.05)}px serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        g.save();
        g.translate(c + Math.cos(a) * s * 0.435, c + Math.sin(a) * s * 0.435);
        g.rotate(a + Math.PI / 2);
        g.fillText(glyphs[(i + r.int(0, 5)) % glyphs.length], 0, 0);
        g.restore();
      }
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        g.beginPath();
        g.arc(c + Math.cos(a) * s * 0.4, c + Math.sin(a) * s * 0.4, s * 0.025, 0, Math.PI * 2);
        g.fill();
      }
    },
    false,
  );
}

/** Иней: кристаллы-снежинки. */
export function frostTex() {
  return make(
    'frost',
    512,
    (g, s, r) => {
      const c = s / 2;
      const gr = g.createRadialGradient(c, c, 0, c, c, c);
      gr.addColorStop(0, 'rgba(255,255,255,0.22)');
      gr.addColorStop(0.7, 'rgba(255,255,255,0.12)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
      g.strokeStyle = 'white';
      g.lineCap = 'round';
      for (let i = 0; i < 40; i++) {
        const a = r.range(0, Math.PI * 2);
        const d = r.range(0.05, 0.9) * c;
        const x = c + Math.cos(a) * d;
        const y = c + Math.sin(a) * d;
        const len = r.range(10, 34);
        g.lineWidth = r.range(1.5, 3.5);
        g.globalAlpha = r.range(0.5, 1);
        for (let k = 0; k < 6; k++) {
          const b = (k / 6) * Math.PI * 2;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + Math.cos(b) * len, y + Math.sin(b) * len);
          g.stroke();
          g.beginPath();
          g.moveTo(x + Math.cos(b) * len * 0.55, y + Math.sin(b) * len * 0.55);
          g.lineTo(x + Math.cos(b + 0.5) * len * 0.8, y + Math.sin(b + 0.5) * len * 0.8);
          g.stroke();
        }
      }
      g.globalAlpha = 1;
    },
    false,
  );
}

/** Выжженная земля с трещинами (обычное смешивание, тёмная). */
export function scorchTex() {
  return make(
    'scorch',
    256,
    (g, s, r) => {
      const c = s / 2;
      const gr = g.createRadialGradient(c, c, 0, c, c, c);
      gr.addColorStop(0, 'rgba(45,24,12,0.75)');
      gr.addColorStop(0.45, 'rgba(60,34,18,0.45)');
      gr.addColorStop(0.8, 'rgba(60,34,18,0.12)');
      gr.addColorStop(1, 'rgba(60,34,18,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
      g.lineCap = 'round';
      for (let i = 0; i < 7; i++) {
        let a = (i / 7) * Math.PI * 2 + r.range(-0.3, 0.3);
        let x = c + Math.cos(a) * s * 0.05;
        let y = c + Math.sin(a) * s * 0.05;
        for (let k = 0; k < 4; k++) {
          // трещины тоньше и бледнее к краю
          g.strokeStyle = `rgba(25,10,5,${0.7 - k * 0.15})`;
          g.lineWidth = 3 - k * 0.6;
          g.beginPath();
          g.moveTo(x, y);
          a += r.range(-0.45, 0.45);
          x += Math.cos(a) * s * 0.06;
          y += Math.sin(a) * s * 0.06;
          g.lineTo(x, y);
          g.stroke();
        }
      }
      // тлеющие угольки
      for (let i = 0; i < 25; i++) {
        g.fillStyle = `rgba(255,${r.int(90, 160)},40,${r.range(0.4, 0.9)})`;
        const a = r.range(0, Math.PI * 2);
        const d = r.range(0, 0.4) * s;
        g.beginPath();
        g.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, r.range(1.5, 3.5), 0, Math.PI * 2);
        g.fill();
      }
    },
    false,
  );
}

/** Предупреждение об ударе: штриховка по кругу. */
export function dangerTex() {
  return make(
    'danger',
    256,
    (g, s) => {
      const c = s / 2;
      g.save();
      g.beginPath();
      g.arc(c, c, c - 2, 0, Math.PI * 2);
      g.clip();
      g.fillStyle = 'rgba(255,255,255,0.25)';
      g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.lineWidth = 10;
      for (let i = -s; i < s * 2; i += 28) {
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i - s, s);
        g.stroke();
      }
      g.restore();
      g.strokeStyle = 'white';
      g.lineWidth = 8;
      g.beginPath();
      g.arc(c, c, c - 6, 0, Math.PI * 2);
      g.stroke();
    },
    false,
  );
}

/** Вытянутый след (шлейф) для стрел и рывков: прозрачный хвост → яркий нос. */
export function trailTex() {
  return make(
    'trail',
    128,
    (g, s) => {
      const gr = g.createLinearGradient(0, 0, 0, s);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(1, 'rgba(255,255,255,1)');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(s / 2, 0);
      g.lineTo(s * 0.85, s * 0.9);
      g.quadraticCurveTo(s / 2, s * 1.05, s * 0.15, s * 0.9);
      g.closePath();
      g.fill();
    },
    false,
  );
}

/**
 * Серп взмаха (лента-дуга): u — от хвоста (0) к голове (1), v — от внутреннего края (0)
 * к внешнему (1). Яркая кромка снаружи, тающий хвост, тонкие «скоростные» штрихи.
 */
export function arcTex() {
  return make(
    'arcfx',
    256,
    (g, s, r) => {
      const img = g.createImageData(s, s);
      const lines: [number, number, number][] = [];
      for (let i = 0; i < 14; i++) lines.push([r.range(0.1, 0.8), r.range(0.006, 0.02), r.range(0.25, 0.7)]);
      for (let y = 0; y < s; y++) {
        // canvas сверху вниз, UV снизу вверх: v = 1 - y/s
        const v = 1 - y / (s - 1);
        // Всё, что зависит только от строки, — один раз: рисунок делается во время игры и не должен стоить кадра
        const base = 0.18 + 0.82 * Math.pow(v, 2.2) + Math.exp(-Math.pow((v - 0.9) / 0.05, 2)) * 0.9; // свечение и кромка
        const near = lines.map(([lv, w, la]) => [lv * 30, la * 0.5 * Math.exp(-Math.pow((v - lv) / w, 2))]).filter((l) => l[1] > 0.0005);
        for (let x = 0; x < s; x++) {
          const u = x / (s - 1);
          let a = base;
          for (const [ph, k] of near) a += k * (0.6 + 0.4 * Math.sin(u * 9 + ph));
          a *= Math.pow(u, 1.4) * Math.min(1, (1 - u) * 14);
          const i = (y * s + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
          img.data[i + 3] = Math.min(255, a * 255);
        }
      }
      g.putImageData(img, 0, 0);
    },
    false,
  );
}

/** Стенка ударной волны и луч: ярко у земли (v = 0), тает вверх, с вертикальными прожилками. */
export function wallTex() {
  return make(
    'wallfx',
    128,
    (g, s, r) => {
      const img = g.createImageData(s, s);
      const streak = new Float32Array(s);
      for (let k = 0; k < 18; k++) {
        const c = r.range(0, s);
        const w = r.range(1.5, 5);
        const a = r.range(0.3, 1);
        for (let x = 0; x < s; x++) {
          // по кругу (u зациклен)
          const d = Math.min(Math.abs(x - c), s - Math.abs(x - c));
          streak[x] += a * Math.exp(-(d * d) / (w * w));
        }
      }
      for (let y = 0; y < s; y++) {
        const v = 1 - y / (s - 1);
        const base = Math.pow(1 - v, 1.6) * Math.min(1, v * 25 + 0.35);
        for (let x = 0; x < s; x++) {
          const a = base * (0.55 + 0.45 * Math.min(1, streak[x])) + Math.exp(-Math.pow(v / 0.06, 2)) * 0.5;
          const i = (y * s + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
          img.data[i + 3] = Math.min(255, a * 255);
        }
      }
      g.putImageData(img, 0, 0);
    },
    true,
  );
}

/** Светящиеся трещины по кругу (для аддитивного наложения: лава, сила земли). */
export function crackTex() {
  return make(
    'crackfx',
    512,
    (g, s, r) => {
      const c = s / 2;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      const paths: [number, number][][] = [];
      const branch = (x: number, y: number, a: number, len: number, depth: number) => {
        const pts: [number, number][] = [[x, y]];
        for (let k = 0; k < 6; k++) {
          a += r.range(-0.5, 0.5);
          x += Math.cos(a) * len;
          y += Math.sin(a) * len;
          pts.push([x, y]);
          if (depth < 2 && r.next() < 0.28) branch(x, y, a + r.range(-1, 1), len * 0.7, depth + 1);
          if (Math.hypot(x - c, y - c) > c * 0.92) break;
        }
        paths.push(pts);
      };
      for (let i = 0; i < 9; i++) branch(c + r.range(-8, 8), c + r.range(-8, 8), (i / 9) * Math.PI * 2 + r.range(-0.2, 0.2), s * 0.07, 0);
      // Сначала мягкое свечение, затем яркая сердцевина
      for (const [w, a] of [
        [14, 0.12],
        [7, 0.3],
        [2.5, 1],
      ] as const) {
        g.strokeStyle = `rgba(255,255,255,${a})`;
        g.lineWidth = w;
        for (const p of paths) {
          g.beginPath();
          g.moveTo(p[0][0], p[0][1]);
          for (const q of p) g.lineTo(q[0], q[1]);
          g.stroke();
        }
      }
      const gr = g.createRadialGradient(c, c, 0, c, c, s * 0.18);
      gr.addColorStop(0, 'rgba(255,255,255,0.7)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
      // гасим к краю
      g.globalCompositeOperation = 'destination-in';
      const fade = g.createRadialGradient(c, c, s * 0.3, c, c, c);
      fade.addColorStop(0, 'rgba(0,0,0,1)');
      fade.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = fade;
      g.fillRect(0, 0, s, s);
      g.globalCompositeOperation = 'source-over';
    },
    false,
  );
}

/** Росчерк лезвия: веретено, чуть изогнутое, с резкой нижней кромкой. */
export function cutTex() {
  return make(
    'cutfx',
    128,
    (g, s) => {
      const c = s / 2;
      for (const [w, a] of [[0.46, 0.25], [0.3, 0.45], [0.14, 1]] as const) {
        g.fillStyle = `rgba(255,255,255,${a})`;
        g.beginPath();
        g.moveTo(0, c + s * 0.12);
        g.quadraticCurveTo(c, c - s * w, s, c + s * 0.12);
        g.quadraticCurveTo(c, c + s * w * 0.35, 0, c + s * 0.12);
        g.fill();
      }
    },
    false,
  );
}

/** Звезда-блик: четыре луча и мягкий ореол (вспышки попаданий и выстрелов). */
export function starTex() {
  return make(
    'starfx',
    128,
    (g, s) => {
      const c = s / 2;
      const gr = g.createRadialGradient(c, c, 0, c, c, c);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.15, 'rgba(255,255,255,0.6)');
      gr.addColorStop(0.45, 'rgba(255,255,255,0.08)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
      for (const [a, len, w] of [
        [0, 0.5, 0.05],
        [Math.PI / 2, 0.5, 0.05],
        [Math.PI / 4, 0.3, 0.03],
        [-Math.PI / 4, 0.3, 0.03],
      ] as const) {
        g.save();
        g.translate(c, c);
        g.rotate(a);
        const lg = g.createLinearGradient(-s * len, 0, s * len, 0);
        lg.addColorStop(0, 'rgba(255,255,255,0)');
        lg.addColorStop(0.5, 'rgba(255,255,255,0.95)');
        lg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = lg;
        g.beginPath();
        g.moveTo(-s * len, 0);
        g.lineTo(0, -s * w);
        g.lineTo(s * len, 0);
        g.lineTo(0, s * w);
        g.closePath();
        g.fill();
        g.restore();
      }
    },
    false,
  );
}

/** Копия текстуры с повтором (для больших поверхностей). */
const repCache = new Map<string, THREE.Texture>();
export function repeated(tex: THREE.Texture, rx: number, ry: number): THREE.Texture {
  const key = `${tex.uuid}|${rx}|${ry}`;
  let t = repCache.get(key);
  if (!t) {
    t = tex.clone();
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    repCache.set(key, t);
  }
  return t;
}

/**
 * Назначает текстуры деталям сцены по их цвету (дерево, камень…),
 * не трогая прозрачные, светящиеся и уже текстурированные материалы.
 */
export function texturize(root: THREE.Object3D, table: Record<number, THREE.Texture>, make: (hex: number, map: THREE.Texture) => THREE.Material) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    const mat = m.material as THREE.MeshStandardMaterial | undefined;
    if (!m.isMesh || !mat || !(mat as THREE.Material & { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial) return;
    if (mat.map || mat.transparent || mat.vertexColors || mat.emissive.getHex() !== 0) return;
    const hex = (mat.userData.hex as number | undefined) ?? mat.color.getHex();
    const tex = table[hex];
    if (tex) m.material = make(hex, tex);
  });
}

/** Чешуя: ряды перекрывающихся полукруглых пластин с тёмными краями. */
export function scaleTex() {
  return make('scales', 256, (g, s, r) => {
    g.fillStyle = grey(0.86);
    g.fillRect(0, 0, s, s);
    const step = s / 12;
    // 16 рядов через s/16 — рисунок заполняет плитку целиком и сходится на краях (яркость у краёв общая)
    const tone = Array.from({ length: 16 * 12 }, () => r.range(0.85, 1));
    for (let row = -1; row < 17; row++) {
      for (let col = -1; col < 13; col++) {
        const x = col * step + (row & 1 ? step / 2 : 0);
        const y = row * step * 0.75;
        const gr = g.createRadialGradient(x, y + step * 0.1, step * 0.05, x, y, step * 0.62);
        const v = tone[((row + 16) % 16) * 12 + ((col + 12) % 12)];
        gr.addColorStop(0, grey(v));
        gr.addColorStop(0.75, grey(v * 0.82));
        gr.addColorStop(1, grey(0.5));
        g.fillStyle = gr;
        g.beginPath();
        g.arc(x, y, step * 0.6, 0, Math.PI);
        g.fill();
      }
    }
  });
}

/**
 * Веточка с листьями на прозрачном фоне — «листовые карточки» крон (альфа-тест). Серым: цвет даёт экземпляр.
 */
export function leafCardTex() {
  return make(
    'leafCard',
    256,
    (g, s, r) => {
      g.clearRect(0, 0, s, s);
      const leaf = (x: number, y: number, a: number, l: number, v: number) => {
        const w = l * r.range(0.34, 0.46);
        g.save();
        g.translate(x, y);
        g.rotate(a);
        const grd = g.createLinearGradient(0, -w, 0, w);
        grd.addColorStop(0, grey(Math.min(1, v + 0.18)));
        grd.addColorStop(0.5, grey(v));
        grd.addColorStop(1, grey(v * 0.72));
        g.fillStyle = grd;
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(l * 0.45, -w * 1.5, l, 0);
        g.quadraticCurveTo(l * 0.45, w * 1.5, 0, 0);
        g.fill();
        g.strokeStyle = grey(v * 0.62, 0.7);
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(l * 0.9, 0);
        g.stroke();
        g.restore();
      };
      // Несколько веточек от центра к краям: листья вдоль каждой, к концу мельче
      const twigs = 7;
      for (let t = 0; t < twigs; t++) {
        const a0 = (t / twigs) * Math.PI * 2 + r.range(-0.3, 0.3);
        const len = s * r.range(0.32, 0.46);
        g.strokeStyle = grey(0.3);
        g.lineWidth = 2.2;
        g.beginPath();
        g.moveTo(s / 2, s / 2);
        const ex = s / 2 + Math.cos(a0) * len, ey = s / 2 + Math.sin(a0) * len;
        g.lineTo(ex, ey);
        g.stroke();
        const n = 6;
        for (let k = 1; k <= n; k++) {
          const f = k / n;
          const x = s / 2 + Math.cos(a0) * len * f, y = s / 2 + Math.sin(a0) * len * f;
          const l = s * (0.13 - f * 0.05) * r.range(0.85, 1.15);
          for (const sd of [-1, 1]) leaf(x, y, a0 + sd * r.range(0.5, 0.95), l, r.range(0.5, 0.86));
        }
        leaf(ex, ey, a0 + r.range(-0.2, 0.2), s * 0.08, r.range(0.6, 0.86));
      }
      // Плотная середина
      for (let k = 0; k < 14; k++) leaf(s / 2 + r.range(-s * 0.12, s * 0.12), s / 2 + r.range(-s * 0.12, s * 0.12), r.range(0, Math.PI * 2), s * r.range(0.09, 0.14), r.range(0.42, 0.7));
    },
    false,
    true,
  );
}

/** Лапа ели: веточки «ёлочкой» от стебля, вдоль каждой — хвоинки; к концу (вправо) сужается, кончики светлые. */
export function firBoughTex() {
  return make(
    'firBough',
    256,
    (g, s, r) => {
      g.clearRect(0, 0, s, s);
      g.lineCap = 'round';
      const mid = s / 2;
      const needles = (x0: number, y0: number, a: number, len: number, size: number, lo: number, hi: number) => {
        g.strokeStyle = grey(0.34);
        g.lineWidth = 2.4;
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x0 + Math.cos(a) * len, y0 + Math.sin(a) * len);
        g.stroke();
        for (let d = 0; d < len; d += 3.1) {
          const f = d / len;
          const x = x0 + Math.cos(a) * d, y = y0 + Math.sin(a) * d;
          for (const sd of [-1, 1]) {
            const b = a + sd * r.range(0.5, 0.85) * (1 - f * 0.35), l = size * r.range(0.8, 1.15) * (1 - f * 0.4);
            g.strokeStyle = grey(lo + (hi - lo) * (0.25 + 0.75 * f) + r.range(-0.08, 0.08));
            g.lineWidth = r.range(1.8, 2.7);
            g.beginPath();
            g.moveTo(x, y);
            g.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l);
            g.stroke();
          }
        }
        // Пучок на конце
        for (let k = -2; k <= 2; k++) {
          g.strokeStyle = grey(hi + r.range(-0.05, 0.05));
          g.lineWidth = 2.2;
          g.beginPath();
          const ex = x0 + Math.cos(a) * len, ey = y0 + Math.sin(a) * len;
          g.moveTo(ex, ey);
          g.lineTo(ex + Math.cos(a + k * 0.28) * size * 0.62, ey + Math.sin(a + k * 0.28) * size * 0.62);
          g.stroke();
        }
      };
      // Два слоя веточек: нижний тёмный заполняет просветы, верхний — светлее
      for (const [lo, hi, n, k] of [[0.3, 0.52, 13, 1], [0.42, 0.9, 11, 0.92]])
        for (let i = 0; i < n; i++) {
          const f = i / n;
          const x = s * (0.015 + 0.86 * f);
          const L = s * 0.5 * k * Math.pow(1 - f, 0.72) * Math.min(1, 0.72 + f * 1.8) * r.range(0.86, 1.02);
          for (const sd of [-1, 1]) {
            const a = sd * (1.02 - f * 0.28 + r.range(-0.06, 0.06));
            needles(x + r.range(-3, 3), mid, a, Math.max(6, L / Math.max(0.6, Math.sin(Math.abs(a))) - 13), 15, lo, hi);
          }
        }
      needles(s * 0.01, mid, 0, s * 0.9, 15, 0.46, 0.94);
      g.strokeStyle = grey(0.36);
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(0, mid);
      g.lineTo(s * 0.6, mid);
      g.stroke();
    },
    false,
    true,
  );
}

/** Береста: светлая, с тёмными чёрточками-чечевичками поперёк ствола и потемневшими «глазками» сучьев. */
export function birchTex() {
  return make('birch', 256, (g, s, r) => {
    g.fillStyle = grey(0.95);
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 16, 0.78, 1, [0.08, 0.2]);
    for (let i = 0; i < 90; i++) {
      const y = r.range(0, s), x = r.range(0, s), l = r.range(6, 34), big = r.chance(0.2);
      for (const dx of [0, -s]) {
        g.fillStyle = grey(big ? r.range(0.1, 0.22) : r.range(0.3, 0.6), big ? 0.95 : 0.7);
        g.beginPath();
        g.ellipse(x + dx, y, l * (big ? 1.1 : 0.7), big ? r.range(2.5, 5) : r.range(0.8, 1.8), r.range(-0.06, 0.06), 0, Math.PI * 2);
        g.fill();
      }
    }
    for (let i = 0; i < 5; i++) {
      const x = r.range(30, s - 30), y = r.range(20, s - 20);
      g.fillStyle = grey(0.12, 0.95);
      g.beginPath();
      g.moveTo(x - 20, y + 8);
      g.quadraticCurveTo(x, y - 20, x + 20, y + 8);
      g.quadraticCurveTo(x, y - 2, x - 20, y + 8);
      g.fill();
    }
  });
}

/**
 * Восточный ковёр (цветной): красное поле, кайма из нескольких полос с узором, медальон в центре, мелкие
 * мотивы по полю и шерстяная «ворсинка». Рисуется в круге — под овальный ковёр таверны.
 */
export function rugTex() {
  return make(
    'rug',
    1024,
    (g, s, r) => {
      const c = s / 2, RED = '#8e1e26', NAVY = '#1c2848', GOLD = '#d0a044', CREAM = '#ead6a4';
      const ring = (r0: number, col: string) => {
        g.fillStyle = col;
        g.beginPath();
        g.arc(c, c, c * r0, 0, Math.PI * 2);
        g.fill();
      };
      /** n одинаковых мотивов по кругу радиуса d; рисуются «от центра вверх». */
      const wheel = (n: number, d: number, shift: number, draw: (i: number) => void) => {
        for (let i = 0; i < n; i++) {
          g.save();
          g.translate(c, c);
          g.rotate(((i + shift) / n) * Math.PI * 2);
          g.translate(0, -c * d);
          draw(i);
          g.restore();
        }
      };
      const poly = (col: string, pts: number[][]) => {
        g.fillStyle = col;
        g.beginPath();
        pts.forEach(([x, y], i) => (i ? g.lineTo(x * c, y * c) : g.moveTo(x * c, y * c)));
        g.closePath();
        g.fill();
      };
      const petal = (col: string, x: number, y: number, w: number, h: number, a = 0) => {
        g.fillStyle = col;
        g.beginPath();
        g.ellipse(x * c, y * c, w * c, h * c, a, 0, Math.PI * 2);
        g.fill();
      };
      ring(1, '#2a1a3a');
      ring(0.985, GOLD);
      ring(0.955, NAVY);
      // Кайма: ромбы с сердцевиной, между ними — листики
      wheel(40, 0.865, 0, (i) => {
        poly(i % 2 ? GOLD : RED, [[0, -0.062], [0.036, 0], [0, 0.062], [-0.036, 0]]);
        poly(i % 2 ? NAVY : GOLD, [[0, -0.032], [0.018, 0], [0, 0.032], [-0.018, 0]]);
      });
      wheel(40, 0.865, 0.5, () => {
        petal(CREAM, 0, -0.042, 0.009, 0.02);
        petal(CREAM, 0, 0.042, 0.009, 0.02);
      });
      ring(0.785, GOLD);
      ring(0.768, CREAM);
      ring(0.755, NAVY);
      ring(0.735, RED);
      // Зубчики внутрь поля
      wheel(56, 0.728, 0, () => poly(GOLD, [[-0.026, -0.006], [0.026, -0.006], [0, 0.036]]));
      // Поле: восемь больших пальметт и бутоны между ними, лоза дугами
      g.strokeStyle = GOLD;
      g.lineWidth = c * 0.011;
      wheel(8, 0, 0.5, () => {
        g.beginPath();
        g.arc(0, -c * 0.62, c * 0.18, Math.PI * 0.16, Math.PI * 0.84);
        g.stroke();
      });
      wheel(8, 0.55, 0, () => {
        petal(NAVY, 0, 0, 0.075, 0.095);
        for (let k = -2; k <= 2; k++) petal(k % 2 ? GOLD : CREAM, k * 0.03, -0.035 - (2 - Math.abs(k)) * 0.012, 0.017, 0.05, k * 0.42);
        petal(RED, 0, 0.032, 0.022, 0.026);
        petal(GOLD, 0, 0.032, 0.011, 0.013);
        petal(GOLD, -0.062, 0.082, 0.014, 0.036, 0.9);
        petal(GOLD, 0.062, 0.082, 0.014, 0.036, -0.9);
      });
      wheel(8, 0.6, 0.5, () => {
        petal(NAVY, 0, 0, 0.03, 0.05);
        petal(CREAM, 0, -0.012, 0.012, 0.026);
        petal(GOLD, -0.034, 0.028, 0.01, 0.026, 0.7);
        petal(GOLD, 0.034, 0.028, 0.01, 0.026, -0.7);
      });
      wheel(16, 0.43, 0.5, () => petal(GOLD, 0, 0, 0.011, 0.017));
      // Медальон: кольца, лучи-лепестки и звезда
      ring(0.375, GOLD);
      ring(0.358, CREAM);
      ring(0.345, NAVY);
      wheel(16, 0.265, 0, (i) => petal(i % 2 ? '#b8343a' : GOLD, 0, 0, 0.034, 0.072));
      wheel(16, 0.265, 0, (i) => petal(i % 2 ? '#e0686a' : CREAM, 0, 0.004, 0.013, 0.045));
      ring(0.185, GOLD);
      ring(0.17, RED);
      wheel(8, 0.0, 0, (i) => poly(i % 2 ? GOLD : CREAM, [[-0.034, 0], [0, i % 2 ? -0.105 : -0.155], [0.034, 0]]));
      ring(0.04, NAVY);
      ring(0.022, GOLD);
      // Ворс: мелкие ряды узелков, потёртости
      for (let y = 0; y < s; y += 3) {
        g.fillStyle = `rgba(0,0,0,${0.05 + 0.05 * r.next()})`;
        g.fillRect(0, y, s, 1);
      }
      for (let i = 0; i < 9000; i++) {
        g.fillStyle = r.next() < 0.5 ? 'rgba(255,240,210,.07)' : 'rgba(0,0,0,.09)';
        g.fillRect(r.next() * s, r.next() * s, 2, 3);
      }
    },
    false,
  );
}

/** Шлифованный металл: продольные риски и лёгкие пятна — клинки и латы оживают на свету. */
/** Россыпь золотых монет (вал и гора магната, нутро сундука): монеты внахлёст, у каждой гурт, блик и знак. */
export function coinsTex() {
  return make('coins', 256, (g, s, r) => {
    g.fillStyle = '#6a3a06';
    g.fillRect(0, 0, s, s);
    const one = (x: number, y: number, q: number, k: number, a: number) => {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.scale(1, k);
      g.fillStyle = 'rgba(50,22,0,.55)';
      g.beginPath();
      g.arc(1.5, 3.5, q * 1.06, 0, Math.PI * 2);
      g.fill();
      const l = r.range(0.84, 1);
      const c = (x0: number, y0: number, z0: number) => `rgb(${(x0 * l) | 0},${(y0 * l) | 0},${(z0 * l) | 0})`;
      const gr = g.createLinearGradient(-q, -q, q, q);
      gr.addColorStop(0, c(255, 240, 160));
      gr.addColorStop(0.45, c(255, 200, 56));
      gr.addColorStop(1, c(206, 126, 16));
      g.fillStyle = gr;
      g.beginPath();
      g.arc(0, 0, q, 0, Math.PI * 2);
      g.fill();
      g.lineWidth = q * 0.1;
      g.strokeStyle = c(168, 96, 10);
      g.beginPath();
      g.arc(0, 0, q * 0.74, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = c(255, 246, 190);
      g.beginPath();
      g.arc(0, 0, q * 0.92, Math.PI * 0.9, Math.PI * 1.7);
      g.stroke();
      g.strokeStyle = c(168, 96, 10);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(0, -q * 0.42);
      g.lineTo(0, q * 0.42);
      g.moveTo(-q * 0.42, -q * 0.24);
      g.lineTo(q * 0.42, -q * 0.24);
      g.stroke();
      g.restore();
    };
    for (let i = 0; i < 210; i++) {
      const [x, y, q, k, a] = [r.range(0, s), r.range(0, s), r.range(13, 18), r.range(0.72, 1), r.range(0, 6.28)];
      // Рисунок повторяется без шва
      for (const ox of [-s, 0, s]) for (const oy of [-s, 0, s]) if (x + ox > -24 && x + ox < s + 24 && y + oy > -24 && y + oy < s + 24) one(x + ox, y + oy, q, k, a);
    }
  });
}
export function metalTex() {
  // Кованая полировка: мягкие пятна, частые короткие штрихи во все стороны, редкие длинные царапины
  return make('metal', 256, (g, s, r) => {
    g.fillStyle = grey(0.92);
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 18, 0.82, 1, [0.1, 0.3]);
    g.lineCap = 'round';
    for (let i = 0; i < 900; i++) {
      const x = r.range(0, s);
      const y = r.range(0, s);
      const a = Math.PI / 2 + r.range(-0.5, 0.5);
      const l = r.range(3, 14);
      g.strokeStyle = grey(r.range(0.78, 1), r.range(0.1, 0.3));
      g.lineWidth = r.range(0.5, 1);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
    for (let i = 0; i < 26; i++) {
      const x = r.range(0, s);
      const y = r.range(0, s);
      const a = r.range(0, Math.PI * 2);
      const l = r.range(12, 34);
      g.strokeStyle = grey(0.66, 0.3);
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
  });
}

/** Чеканка: вмятины от молотка — железо простых доспехов и сталь гнома. */
export function hammerTex() {
  return make('metalhammer', 256, (g, s, r) => {
    g.fillStyle = grey(0.9);
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 230; i++) {
      const x = r.range(0, s);
      const y = r.range(0, s);
      const rr = r.range(8, 15);
      for (const dx of [-s, 0, s]) for (const dy of [-s, 0, s]) {
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rr);
        gr.addColorStop(0, grey(0.8, 0.55));
        gr.addColorStop(0.7, grey(0.9, 0.35));
        gr.addColorStop(0.9, grey(1, 0.5));
        gr.addColorStop(1, grey(1, 0));
        g.fillStyle = gr;
        g.fillRect(x + dx - rr, y + dy - rr, rr * 2, rr * 2);
      }
    }
  });
}

/** Пальметта: веер лепестков на ножке с двумя волютами. fill — вышивка, иначе только контур (гравировка). */
function palmette(g: CanvasRenderingContext2D, s: number, cx: number, cy: number, k: number, fill: boolean) {
  const u = s * k;
  const petal = (a: number, l: number, w: number) => {
    const at = (x: number, y: number): [number, number] => [cx + (x * Math.cos(a) + y * Math.sin(a)) * u, cy + (0.045 + x * Math.sin(a) - y * Math.cos(a)) * u];
    g.beginPath();
    g.moveTo(...at(0, 0.02));
    g.bezierCurveTo(...at(-w * 0.5, l * 0.35), ...at(-w * 1.3, l * 0.72), ...at(0, l));
    g.bezierCurveTo(...at(w * 1.3, l * 0.72), ...at(w * 0.5, l * 0.35), ...at(0, 0.02));
    if (fill) g.fill();
    else g.stroke();
  };
  for (let i = -3; i <= 3; i++) petal(i * 0.46, 0.2 - Math.abs(i) * 0.02, 0.034 - Math.abs(i) * 0.002);
  // Волюты: спираль от ножки в сторону и вверх
  const w = g.lineWidth;
  for (const d of [-1, 1]) {
    g.beginPath();
    for (let i = 0; i <= 26; i++) {
      const t = i / 26;
      const a = Math.PI * (1 - 2.5 * t);
      const r = 0.058 * (1 - t * 0.8);
      const x = cx + d * (0.078 + Math.cos(a) * r) * u;
      const y = cy + (0.115 + Math.sin(a) * r * 0.9) * u;
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.lineWidth = fill ? w * 1.5 : w;
    g.stroke();
    g.lineWidth = w;
    g.beginPath();
    g.arc(cx + d * 0.078 * u, cy + 0.113 * u, 0.014 * u, 0, 7);
    g.fill();
  }
  g.beginPath();
  g.ellipse(cx, cy + 0.075 * u, 0.017 * u, 0.026 * u, 0, 0, 7);
  g.fill();
  g.beginPath();
  g.moveTo(cx, cy + 0.12 * u);
  g.lineTo(cx + 0.016 * u, cy + 0.15 * u);
  g.lineTo(cx, cy + 0.2 * u);
  g.lineTo(cx - 0.016 * u, cy + 0.15 * u);
  g.fill();
}

/** Узор тканых шелков и травлёной стали: стрельчатая сетка из двойных лоз, в каждой клетке — пальметта. Бесшовный. */
function ogee(g: CanvasRenderingContext2D, s: number, w: number, fill: boolean) {
  g.lineCap = g.lineJoin = 'round';
  const vine = (y: number) => s * (0.25 + 0.175 * Math.cos((y / s) * Math.PI * 2));
  for (const d of [-1, 1])
    for (const o of [-1, 1]) {
      g.lineWidth = w * (o > 0 ? 1.3 : 0.7);
      g.beginPath();
      for (let i = -2; i <= 66; i++) {
        const y = (i / 64) * s;
        const x = s / 2 + d * (s / 2 - vine(y)) + o * s * 0.014;
        if (i > -2) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.stroke();
    }
  // Листки по лозе, попарно
  for (const d of [-1, 1])
    for (let i = 0; i < 8; i++) {
      const y = ((i + 0.5) / 8) * s;
      const x = s / 2 + d * (s / 2 - vine(y));
      const t = Math.atan2(s / 8, d * -(vine(y + s / 16) - vine(y - s / 16)));
      for (const o of [-1, 1]) {
        g.beginPath();
        g.ellipse(x + o * s * 0.032, y, s * 0.021, s * 0.009, t + o * 0.75, 0, 7);
        if (fill) g.fill();
        else g.stroke();
      }
    }
  g.lineWidth = w;
  palmette(g, s, s / 2, s / 2, 1, fill);
  for (const x of [0, s]) for (const y of [0, s]) palmette(g, s, x, y, 1, fill);
}

/** Дамасская сталь: волнистые слои, будто годовые кольца, — травлёный узор на полированном полотне. */
export function damaskTex() {
  return make('metaldamask', 256, (g, s, r) => {
    g.fillStyle = grey(0.93);
    g.fillRect(0, 0, s, s);
    const f = Array.from({ length: 5 }, () => [1 + Math.floor(r.range(0, 3)), 1 + Math.floor(r.range(0, 3)), r.range(0, 6.28), r.range(0.4, 1)]);
    const img = g.getImageData(0, 0, s, s);
    for (let y = 0; y < s; y++) {
      const row = f.map(([, b, ph]) => Math.sin(((y * b) / s) * Math.PI * 2 + ph * 2) * 1.6);
      for (let x = 0; x < s; x++) {
        let h = 0;
        for (let q = 0; q < f.length; q++) h += Math.sin(((x * f[q][0]) / s) * Math.PI * 2 + f[q][2] + row[q]) * f[q][3];
        const l = Math.abs(((h * 1.15) % 1 + 1) % 1 - 0.5) * 2;
        // Переход мягкий, контраст слабый: издали узор сливается в ровный блеск, а не рябит
        const v = 0.9 + 0.1 * THREE.MathUtils.smoothstep(l, 0.05, 0.75);
        const i = (y * s + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(v * 245);
      }
    }
    g.putImageData(img, 0, 0);
  });
}

/** Гравированная сталь: растительный узор врезан в полированную поверхность. */
export function engraveTex() {
  return make('metalengrave', 256, (g, s, r) => {
    g.fillStyle = grey(0.93);
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 12, 0.88, 0.98, [0.1, 0.3]);
    // Чеканенный фон: мелкие точки между завитками
    for (let i = 0; i < 1500; i++) {
      g.fillStyle = grey(i & 1 ? 0.7 : 1, 0.3);
      g.beginPath();
      g.arc(r.range(0, s), r.range(0, s), 1.1, 0, 7);
      g.fill();
    }
    // Блик по нижнему краю резца, поверх — сама борозда
    g.save();
    g.translate(0.9, 1.1);
    g.strokeStyle = g.fillStyle = grey(1, 0.8);
    ogee(g, s, 2.2, false);
    g.restore();
    g.strokeStyle = g.fillStyle = grey(0.5, 0.95);
    ogee(g, s, 2, false);
  });
}

/** Парча: тон в тон, медальоны и завитки чуть светлее поля, поверх — нить. */
export function brocadeTex() {
  return make('clothbrocade', 256, (g, s, r) => {
    g.fillStyle = grey(0.77);
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 14, 0.73, 0.83, [0.08, 0.24]);
    g.strokeStyle = g.fillStyle = grey(0.62, 0.7);
    g.save();
    g.translate(1.2, 1.6);
    ogee(g, s, 3.2, true);
    g.restore();
    g.strokeStyle = g.fillStyle = grey(1, 0.95);
    ogee(g, s, 3.2, true);
    // Уток: мелкая саржа поверх рисунка
    for (let i = 0; i < s; i += 2) {
      g.fillStyle = grey(i % 4 ? 0.6 : 0.98, 0.12);
      g.fillRect(0, i, s, 1);
      g.fillRect(i, 0, 1, s);
    }
  });
}

/** Тесьма: кайма во всю высоту плитки — плетёнка из двух жгутов между двумя строчками. */
export function braidTex() {
  return make('clothbraid', 256, (g, s) => {
    g.fillStyle = grey(0.5);
    g.fillRect(0, 0, s, s);
    g.lineCap = 'butt';
    const wave = (ph: number, from: number, to: number) => {
      g.beginPath();
      for (let i = 0; i <= 96; i++) {
        const t = from + ((to - from) * i) / 96;
        const x = t * s;
        const y = s / 2 + Math.sin(t * Math.PI * 4 + ph) * s * 0.22;
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.stroke();
    };
    const strand = (ph: number, from: number, to: number) => {
      g.strokeStyle = grey(0.3);
      g.lineWidth = s * 0.17;
      wave(ph, from, to);
      g.strokeStyle = grey(0.98);
      g.lineWidth = s * 0.115;
      wave(ph, from, to);
      g.strokeStyle = grey(0.76);
      g.lineWidth = s * 0.018;
      wave(ph, from, to);
    };
    // Жгуты поочерёдно проходят сверху и снизу
    strand(0, -0.02, 1.02);
    strand(Math.PI, -0.02, 1.02);
    for (const c of [0.25, 0.75]) strand(0, c - 0.125, c + 0.125);
    // Бусины в глазках плетёнки
    for (const c of [0.125, 0.375, 0.625, 0.875]) {
      g.fillStyle = grey(0.3);
      g.beginPath();
      g.arc(c * s, s / 2, s * 0.052, 0, 7);
      g.fill();
      g.fillStyle = grey(0.95);
      g.beginPath();
      g.arc(c * s, s / 2, s * 0.036, 0, 7);
      g.fill();
    }
    for (const y of [0.06, 0.94]) {
      g.fillStyle = grey(0.98);
      g.fillRect(0, y * s - s * 0.035, s, s * 0.07);
      g.fillStyle = grey(0.45);
      for (let i = 0; i < 32; i++) g.fillRect((i / 32) * s, y * s - s * 0.035, 1.6, s * 0.07);
    }
  });
}

/** Выделанная кожа без строчки: поры, заломы, потёртости — на куртки и панели. */
export function grainTex() {
  return make('leathergrain', 256, (g, s, r) => {
    g.fillStyle = grey(0.86);
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 34, 0.7, 1, [0.05, 0.2]);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = grey(r.range(0.58, 0.8), 0.4);
      g.fillRect(r.range(0, s), r.range(0, s), r.range(0.8, 1.6), r.range(0.8, 1.6));
    }
    g.lineCap = 'round';
    for (let i = 0; i < 60; i++) {
      const x = r.range(0, s);
      const y = r.range(0, s);
      const a = r.range(-0.6, 0.6);
      const l = r.range(8, 26);
      g.strokeStyle = grey(r.range(0.55, 0.7), 0.35);
      g.lineWidth = r.range(0.7, 1.3);
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + l * 0.5, y + r.range(-4, 4), x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
  });
}

/** Стёганка: ромбы простёжки с утопленными швами. */
export function quiltTex() {
  return make('quilt', 256, (g, s, r) => {
    g.fillStyle = grey(0.9);
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 1500; i++) {
      g.fillStyle = grey(r.range(0.78, 1), 0.35);
      g.fillRect(r.range(0, s), r.range(0, s), 1.5, 1.5);
    }
    const step = s / 6;
    g.strokeStyle = grey(0.5, 0.9);
    g.lineWidth = 3;
    for (let k = -6; k <= 12; k++) {
      g.beginPath();
      g.moveTo(k * step, 0);
      g.lineTo(k * step + s, s);
      g.stroke();
      g.beginPath();
      g.moveTo(k * step, s);
      g.lineTo(k * step + s, 0);
      g.stroke();
    }
  });
}

/** Кольчуга: ряды сцепленных колец. */
export function chainTex() {
  return make('chain', 256, (g, s) => {
    g.fillStyle = grey(0.35);
    g.fillRect(0, 0, s, s);
    // 24 кольца в ряд, 30 рядов: узор плитки без шва и мельче прежнего
    const step = s / 24;
    g.lineWidth = 1.6;
    for (let row = -1; row <= 31; row++) {
      for (let col = -1; col <= 25; col++) {
        const x = col * step + (row % 2 ? step / 2 : 0);
        const y = row * step * 0.8;
        g.strokeStyle = grey(0.95);
        g.beginPath();
        g.ellipse(x, y, step * 0.42, step * 0.34, 0, 0, Math.PI * 2);
        g.stroke();
        g.strokeStyle = grey(0.6, 0.7);
        g.beginPath();
        g.ellipse(x, y + 1, step * 0.42, step * 0.34, 0, 0.2, Math.PI - 0.2);
        g.stroke();
      }
    }
  });
}

/** Выделанная кожа: зерно, потёртости и строчка по краю панелей. */
export function leatherTex() {
  return make('leather', 256, (g, s, r) => {
    g.fillStyle = grey(0.86);
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 30, 0.7, 1, [0.04, 0.16]);
    for (let i = 0; i < 2200; i++) {
      g.fillStyle = grey(r.range(0.65, 0.95), 0.35);
      g.fillRect(r.range(0, s), r.range(0, s), 1, 1);
    }
    // Строчка
    g.strokeStyle = grey(0.55, 0.9);
    g.lineWidth = 1.6;
    g.setLineDash([5, 4]);
    for (const y of [s * 0.12, s * 0.62]) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(s, y);
      g.stroke();
    }
    g.setLineDash([]);
  });
}

/** Шкура существ: пятна пигмента, поры и мелкие складки — гоблины, орки и тролли не выглядят пластиком. */
export function hideTex() {
  return make('hide', 256, (g, s, r) => {
    g.fillStyle = grey(0.88);
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 40, 0.68, 1, [0.05, 0.2]);
    // Складки — короткие изогнутые тёмные штрихи
    g.lineCap = 'round';
    for (let i = 0; i < 90; i++) {
      const x = r.range(0, s);
      const y = r.range(0, s);
      const len = r.range(6, 18);
      const a = r.range(-0.5, 0.5);
      g.strokeStyle = grey(r.range(0.5, 0.65), 0.45);
      g.lineWidth = r.range(0.8, 1.6);
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + len * 0.5, y + r.range(-4, 4), x + Math.cos(a) * len, y + Math.sin(a) * len);
      g.stroke();
    }
    // Поры и бородавки
    for (let i = 0; i < 1600; i++) {
      g.fillStyle = grey(r.range(0.55, 0.8), 0.5);
      g.fillRect(r.range(0, s), r.range(0, s), 1.4, 1.4);
    }
    for (let i = 0; i < 40; i++) {
      const x = r.range(0, s);
      const y = r.range(0, s);
      const gr = g.createRadialGradient(x - 1, y - 1, 0, x, y, 3.5);
      gr.addColorStop(0, grey(1, 0.8));
      gr.addColorStop(1, grey(0.6, 0));
      g.fillStyle = gr;
      g.fillRect(x - 4, y - 4, 8, 8);
    }
  });
}

/** Рисунок по точкам: f(u, v) → яркость, u и v — в долях текстуры. */
function pixels(g: CanvasRenderingContext2D, s: number, f: (u: number, v: number) => number) {
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++)
    for (let x = 0; x < s; x++) {
      const v = Math.round(Math.max(0, Math.min(1, f(x / s, y / s))) * 255);
      const o = (y * s + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = v;
      img.data[o + 3] = 255;
    }
  g.putImageData(img, 0, 0);
}
/** Ячейки Вороного n×m на плитке: расстояние до ближайшей границы (F2 − F1), центр (F1) и номер ячейки. */
function cells(r: Rng, n: number, m = n, jitter = 0.8) {
  const P = Array.from({ length: n * m }, () => [0.5 + (r.next() - 0.5) * jitter, 0.5 + (r.next() - 0.5) * jitter, r.next()]);
  const o = { edge: 0, f1: 0, id: 0 };
  return (u: number, v: number) => {
    const x = u * n, y = v * m, xi = Math.floor(x), yi = Math.floor(y);
    let a = 81, b = 81, id = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const p = P[(((yi + j) % m) + m) % m * n + (((xi + i) % n) + n) % n];
        const ex = xi + i + p[0] - x, ey = yi + j + p[1] - y;
        const d = ex * ex + ey * ey;
        if (d < a) {
          b = a;
          a = d;
          id = p[2];
        } else if (d < b) b = d;
      }
    a = Math.sqrt(a);
    o.edge = Math.sqrt(b) - a;
    o.f1 = a;
    o.id = id;
    return o;
  };
}

/** Толстая морщинистая кожа великанов: сетка складок, как у слона, мелкие поры, пятна пигмента. */
export function thickHideTex() {
  return make('thickhide', 256, (g, s, r) => {
    const big = cells(r, 11, 15), mid = cells(r, 25, 32), small = cells(r, 54, 60), spot = cells(r, 6), where = cells(r, 4);
    const w = Array.from({ length: 6 }, () => r.range(0, 6.28));
    pixels(g, s, (u, v) => {
      const T = Math.PI * 2;
      const wx = 0.014 * Math.sin(T * 3 * v + w[0]) + 0.007 * Math.sin(T * 7 * v + w[1]), wy = 0.014 * Math.sin(T * 2 * u + w[2]) + 0.007 * Math.sin(T * 9 * u + w[3]);
      const a = big(u + wx, v + wy).edge;
      const m = mid(u + wx * 0.7, v + wy * 0.7);
      const b = m.edge, tone = m.id;
      const c = small(u, v).edge;
      const sp = spot(u + wx * 3, v + wy * 3).f1;
      // Складки глубже местами, а не ровной сеткой
      const k = 0.35 + 0.65 * Math.min(1, where(u + wx * 4, v + wy * 4).f1 * 1.3);
      return 0.97 - 0.17 * k * Math.exp(-a * 9) - 0.13 * k * Math.exp(-b * 6) - 0.09 * Math.exp(-c * 4) + (tone - 0.5) * 0.07 - 0.2 * Math.max(0, 0.42 - sp);
    });
  });
}

/**
 * Чешуя ящера: щитки разного размера вперемешку (взвешенные ячейки Вороного), крупные выпуклые с килем и кольцами роста, между ними
 * мелкие; бороздки мягкие, тон щитков чуть гуляет.
 */
export function dragonHideTex() {
  return make('dragonhide', 256, (g, s, r) => {
    const n = 15, m = 17;
    // У каждого щитка: место, вес (крупный или мелкий), тон, направление киля
    const P = Array.from({ length: n * m }, () => {
      const k = r.next();
      return [0.5 + (r.next() - 0.5) * 0.8, 0.5 + (r.next() - 0.5) * 0.8, k * k * 0.55, r.next(), r.range(0, Math.PI)];
    });
    const pore = cells(r, 46, 50), zone = cells(r, 3);
    pixels(g, s, (u, v) => {
      const x = u * n, y = v * m, xi = Math.floor(x), yi = Math.floor(y);
      let a = 9, b = 9, dx = 0, dy = 0, q = P[0];
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          const p = P[(((yi + j) % m) + m) % m * n + (((xi + i) % n) + n) % n];
          const ex = xi + i + p[0] - x, ey = yi + j + p[1] - y;
          const d = Math.sqrt(ex * ex + ey * ey) - p[2];
          if (d < a) {
            b = a;
            a = d;
            q = p;
            dx = ex;
            dy = ey;
          } else if (d < b) b = d;
        }
      const edge = b - a;
      const lift = Math.min(1, edge * 2.6);
      const round = lift * lift * (3 - 2 * lift);
      const across = Math.abs(dx * Math.sin(q[4]) - dy * Math.cos(q[4]));
      const keel = Math.max(0, 1 - across * 7) * 0.09 * lift;
      const f = pore(u, v);
      const grain = Math.min(1, f.edge * 3) * 0.05 + (f.id - 0.5) * 0.04;
      return 0.5 + 0.3 * round + keel + (q[3] - 0.5) * 0.16 * lift + 0.018 * Math.sin(edge * 42) * lift + grain - 0.07 * zone(u, v).f1;
    });
  });
}

/** Пряди волос и шерсти: длинные вертикальные нити с бликами и тёмными промежутками. */
export function hairTex() {
  return make('hair', 256, (g, s, r) => {
    g.fillStyle = grey(0.82);
    g.fillRect(0, 0, s, s);
    g.lineCap = 'round';
    for (let i = 0; i < 520; i++) {
      const x = r.range(0, s);
      const y = r.range(-s * 0.3, s);
      const len = r.range(s * 0.25, s * 0.7);
      const bend = r.range(-6, 6);
      g.strokeStyle = grey(r.range(0.55, 1), r.range(0.35, 0.8));
      g.lineWidth = r.range(0.7, 2.2);
      for (const dx of [-s, 0, s])
        for (const dy of [-s, 0, s]) {
          g.beginPath();
          g.moveTo(x + dx, y + dy);
          g.quadraticCurveTo(x + dx + bend, y + dy + len * 0.5, x + dx + bend * 0.4, y + dy + len);
          g.stroke();
        }
    }
  });
}

/** Опахало пера: светлый стержень посередине, от него к краям и вверх — бородки, местами слипшиеся, с просветами. */
export function plumeTex() {
  return make('plume', 256, (g, s, r) => {
    g.fillStyle = grey(0.7);
    g.fillRect(0, 0, s, s);
    g.lineCap = 'round';
    for (const d of [-1, 1])
      for (let i = 0; i < 190; i++) {
        const y = (i / 170) * s + r.range(-1, 1);
        const rise = s * (0.17 + 0.05 * Math.sin(i * 0.21 + d));
        g.strokeStyle = grey(r.range(0.52, 1), r.range(0.5, 0.95));
        g.lineWidth = r.range(0.8, 2.1);
        g.beginPath();
        g.moveTo(s / 2, y);
        g.quadraticCurveTo(s / 2 + d * s * 0.25, y - rise * 0.75, s / 2 + d * s * 0.52, y - rise);
        g.stroke();
      }
    // Просветы между слипшимися бородками
    for (let i = 0; i < 26; i++) {
      const d = i % 2 ? 1 : -1;
      const y = r.range(0.1, 1.1) * s;
      const x0 = r.range(0.12, 0.3) * s;
      g.strokeStyle = grey(0.28, r.range(0.35, 0.7));
      g.lineWidth = r.range(1, 2.6);
      g.beginPath();
      g.moveTo(s / 2 + d * x0, y - s * 0.1);
      g.lineTo(s / 2 + d * s * 0.52, y - s * 0.2);
      g.stroke();
    }
    for (const [w0, w1, c] of [[13, 5, 0.38], [8, 2.4, 1]] as const) {
      g.fillStyle = grey(c);
      g.beginPath();
      g.moveTo(s / 2 - w0 / 2, s);
      g.lineTo(s / 2 - w1 / 2, 0);
      g.lineTo(s / 2 + w1 / 2, 0);
      g.lineTo(s / 2 + w0 / 2, s);
      g.fill();
    }
  });
}

/**
 * Шерсть зверя: короткие густые волоски, сбегающие вниз с лёгким разбросом, тёмный подшёрсток между ними
 * и светлые кончики — мягкий мех вместо длинных «досок» прядей.
 */
export function furTex() {
  return make('fur', 256, (g, s, r) => {
    g.fillStyle = grey(0.62);
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 24, 0.55, 0.75, [0.08, 0.22]);
    g.lineCap = 'round';
    for (let i = 0; i < 2600; i++) {
      const x = r.range(0, s);
      const y = r.range(0, s);
      const len = r.range(5, 13);
      const a = Math.PI / 2 + r.range(-0.45, 0.45);
      const v = r.range(0.6, 1);
      g.strokeStyle = grey(v, r.range(0.45, 0.9));
      g.lineWidth = r.range(0.6, 1.5);
      for (const dx of [-s, 0, s])
        for (const dy of [-s, 0, s]) {
          g.beginPath();
          g.moveTo(x + dx, y + dy);
          g.quadraticCurveTo(x + dx + Math.cos(a) * len * 0.5 + r.range(-1.5, 1.5), y + dy + Math.sin(a) * len * 0.5, x + dx + Math.cos(a) * len, y + dy + Math.sin(a) * len);
          g.stroke();
        }
    }
  });
}

/** Перепонка крыла: ветвящиеся прожилки и неровная плотность кожи (тонируется цветом материала). */
export function membraneTex() {
  return make('membrane', 256, (g, s, r) => {
    g.fillStyle = grey(0.9);
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 26, 0.72, 1, [0.05, 0.2]);
    g.lineCap = 'round';
    const vein = (x: number, y: number, a: number, w: number, depth: number) => {
      if (depth <= 0 || w < 0.4) return;
      const len = r.range(18, 40);
      const nx = x + Math.cos(a) * len;
      const ny = y + Math.sin(a) * len;
      g.strokeStyle = grey(0.45, 0.75);
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo((x + nx) / 2 + r.range(-6, 6), (y + ny) / 2 + r.range(-6, 6), nx, ny);
      g.stroke();
      vein(nx, ny, a + r.range(-0.5, 0.5), w * 0.78, depth - 1);
      if (r.next() < 0.55) vein(nx, ny, a + r.range(0.5, 1.1) * (r.next() < 0.5 ? -1 : 1), w * 0.6, depth - 2);
    };
    for (let i = 0; i < 9; i++) vein(r.range(0, s), r.range(0, s), r.range(0, Math.PI * 2), r.range(2, 3.4), 6);
  });
}

// ------------------------------------------------------------------ архитектура поселения

/**
 * Черепица (деревянная дранка или глиняная): ряды внахлёст со смещением, у каждой плитки
 * тень от верхнего ряда и скруглённый нижний край. Ряды идут по горизонтали текстуры (вдоль конька).
 */
export function shingleTex() {
  return make('shingle', 512, (g, s, r) => {
    g.fillStyle = grey(0.42);
    g.fillRect(0, 0, s, s);
    const rows = 8;
    const h = s / rows;
    for (let row = 0; row < rows; row++) {
      const cols = 8;
      const w = s / cols;
      const off = row % 2 ? w / 2 : 0;
      const jx = Array.from({ length: cols }, () => r.range(-2, 2));
      const tone = Array.from({ length: cols }, () => r.range(0.78, 1));
      for (let c = -1; c <= cols; c++) {
        // Дранка у края плитки продолжается с другой стороны: сдвиг и тон общие
        const q = (c + cols) % cols;
        const x = c * w + off + jx[q];
        const y = row * h;
        const v = tone[q];
        const gr = g.createLinearGradient(0, y, 0, y + h);
        gr.addColorStop(0, grey(v * 0.62));
        gr.addColorStop(0.25, grey(v * 0.9));
        gr.addColorStop(0.85, grey(v));
        gr.addColorStop(1, grey(v * 0.8));
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(x + 2, y);
        g.lineTo(x + w - 2, y);
        g.lineTo(x + w - 2, y + h * 0.82);
        g.quadraticCurveTo(x + w - 2, y + h - 2, x + w * 0.5, y + h - 1);
        g.quadraticCurveTo(x + 2, y + h - 2, x + 2, y + h * 0.82);
        g.closePath();
        g.fill();
        // волокна дранки
        g.strokeStyle = grey(v * 0.8, 0.4);
        g.lineWidth = 1;
        for (let k = 0; k < 3; k++) {
          const lx = x + r.range(6, w - 6);
          g.beginPath();
          g.moveTo(lx, y + 4);
          g.lineTo(lx + r.range(-2, 2), y + h - 6);
          g.stroke();
        }
      }
    }
    blotches(g, s, r, 22, 0.7, 1, [0.05, 0.16]);
  });
}

/** Плетение корзины: прутья через один, тени в просветах. */
export function basketTex() {
  return make('basket', 128, (g, s) => {
    g.fillStyle = grey(0.6);
    g.fillRect(0, 0, s, s);
    const n = 8, c = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const over = (x + y) % 2 === 0;
      const gr = over ? g.createLinearGradient(x * c, 0, (x + 1) * c, 0) : g.createLinearGradient(0, y * c, 0, (y + 1) * c);
      gr.addColorStop(0, grey(over ? 0.8 : 0.66));
      gr.addColorStop(0.5, grey(over ? 1 : 0.86));
      gr.addColorStop(1, grey(over ? 0.8 : 0.66));
      g.fillStyle = gr;
      if (over) g.fillRect(x * c - 1, y * c + 2, c + 2, c - 4);
      else g.fillRect(x * c + c * 0.32, y * c, c * 0.36, c);
    }
  });
}

/** Соломенная кровля: густые пряди сверху вниз, уложенные ярусами. */
export function thatchTex() {
  return make('thatch', 256, (g, s, r) => {
    g.fillStyle = grey(0.55);
    g.fillRect(0, 0, s, s);
    const tiers = 4;
    const th = s / tiers;
    for (let t = 0; t < tiers; t++) {
      for (let i = 0; i < 520; i++) {
        const x = r.range(-4, s + 4);
        const y0 = t * th + r.range(-6, th * 0.4);
        const len = r.range(th * 0.6, th * 1.1);
        g.strokeStyle = grey(r.range(0.7, 1.0), 0.85);
        g.lineWidth = r.range(1, 2.2);
        g.beginPath();
        g.moveTo(x, y0);
        g.lineTo(x + r.range(-3, 3), y0 + len);
        g.stroke();
      }
      // тень под ярусом
      const gr = g.createLinearGradient(0, (t + 1) * th - 8, 0, (t + 1) * th + 2);
      gr.addColorStop(0, grey(0.5, 0));
      gr.addColorStop(1, grey(0.45, 0.55));
      g.fillStyle = gr;
      g.fillRect(0, (t + 1) * th - 8, s, 10);
    }
  });
}

/** Штукатурка: светлая шероховатая поверхность, пятна сырости и редкие сколы. */
export function plasterTex() {
  return make('plaster', 256, (g, s, r) => {
    g.fillStyle = grey(0.95);
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 30, 0.82, 1, [0.06, 0.25]);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = grey(r.range(0.8, 1), 0.3);
      g.fillRect(r.range(0, s), r.range(0, s), r.range(1, 2.5), r.range(1, 2.5));
    }
    // сколы с проглядывающим камнем
    for (let i = 0; i < 3; i++) {
      const x = r.range(20, s - 40);
      const y = r.range(20, s - 30);
      g.fillStyle = grey(0.72, 0.8);
      g.beginPath();
      g.ellipse(x, y, r.range(8, 16), r.range(5, 9), r.range(0, 3), 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = grey(0.55, 0.7);
      g.lineWidth = 1;
      for (let k = 0; k < 3; k++) g.strokeRect(x - 8 + k * 6, y - 3, 5, 4);
    }
  });
}

/** Брусчатка: округлые булыжники разного размера с тёмными швами. */
export function cobbleTex() {
  return make('cobble', 512, (g, s, r) => {
    g.fillStyle = grey(0.45);
    g.fillRect(0, 0, s, s);
    const rows = 10;
    const h = s / rows;
    for (let row = 0; row < rows; row++) {
      course(s, r, h * 0.8, h * 1.3, row % 2 ? h * 0.5 : 0, (x, w) => {
        const v = r.range(0.72, 0.98);
        const gr = g.createRadialGradient(x + w * 0.45, row * h + h * 0.4, 1, x + w / 2, row * h + h / 2, w * 0.6);
        gr.addColorStop(0, grey(v + 0.05));
        gr.addColorStop(0.8, grey(v));
        gr.addColorStop(1, grey(v * 0.75));
        g.fillStyle = gr;
        wrapped(g, s, x, w, () => {
          g.beginPath();
          g.roundRect(x + 2.5, row * h + 2.5, w - 5, h - 5, h * 0.35);
          g.fill();
        });
      });
    }
    blotches(g, s, r, 20, 0.75, 1, [0.06, 0.18]);
  });
}

/** Тёсаный камень: ровные ряды прямоугольных блоков с тонкими швами (стены, башни, цоколи). */
export function ashlarTex() {
  return make('ashlar', 512, (g, s, r) => {
    g.fillStyle = grey(0.55);
    g.fillRect(0, 0, s, s);
    const rows = 8;
    const h = s / rows;
    for (let row = 0; row < rows; row++) {
      course(s, r, h * 1.4, h * 2.4, row % 2 ? h : 0, (x, w) => {
        const v = r.range(0.8, 1.0);
        const chips = Array.from({ length: 30 }, () => [r.range(0, 1), r.range(0, 1), r.range(0.05, 0.15)]);
        const cut = r.chance(0.2) ? [r.range(0, 1), r.range(0, 1)] : null;
        wrapped(g, s, x, w, () => {
        const x0 = x + 2;
        const y0 = row * h + 2;
        const ww = w - 4;
        g.fillStyle = grey(v);
        g.fillRect(x0, y0, ww, h - 4);
        // фаска: свет сверху и слева, тень снизу
        g.fillStyle = grey(1, 0.3);
        g.fillRect(x0, y0, ww, 3);
        g.fillStyle = grey(0.5, 0.3);
        g.fillRect(x0, y0 + h - 8, ww, 3);
        // фактура скалывания
        for (const [cx, cy, dk] of chips) {
          g.fillStyle = grey(v - dk, 0.35);
          g.fillRect(x0 + cx * (ww - 2), y0 + cy * (h - 6), 2, 2);
        }
        if (cut) {
          g.strokeStyle = grey(0.5, 0.6);
          g.lineWidth = 1.2;
          g.beginPath();
          g.moveTo(x0 + 5 + cut[0] * (ww - 10), y0 + 3);
          g.lineTo(x0 + 5 + cut[1] * (ww - 10), y0 + h - 8);
          g.stroke();
        }
        });
      });
    }
    blotches(g, s, r, 26, 0.72, 1, [0.05, 0.2]);
    // мох и потёки снизу
    for (let i = 0; i < 10; i++) {
      const x = r.range(0, s);
      const gr = g.createLinearGradient(0, s * 0.7, 0, s);
      gr.addColorStop(0, grey(0.8, 0));
      gr.addColorStop(1, grey(0.65, 0.4));
      g.fillStyle = gr;
      g.fillRect(x, s * 0.7, r.range(10, 40), s * 0.3);
    }
  });
}

/** Доски обшивки: горизонтальные ряды с тенью нахлёста и гвоздями. */
export function boardTex() {
  return make('board', 256, (g, s, r) => {
    const rows = 6;
    const h = s / rows;
    for (let i = 0; i < rows; i++) {
      const v = r.range(0.8, 1);
      g.fillStyle = grey(v);
      g.fillRect(0, i * h, s, h);
      for (let k = 0; k < 8; k++) {
        const y0 = i * h + r.range(3, h - 3);
        g.strokeStyle = grey(v - r.range(0.08, 0.18), 0.5);
        g.lineWidth = 1;
        g.beginPath();
        for (let x = 0; x <= s; x += 16) g.lineTo(x, y0 + Math.sin(x * 0.03 + k) * 1.5);
        g.stroke();
      }
      g.fillStyle = grey(0.45, 0.8);
      g.fillRect(0, i * h + h - 4, s, 4);
      g.fillStyle = grey(0.4);
      for (const x of [s * 0.25, s * 0.75]) g.fillRect(x, i * h + h * 0.4, 2.5, 2.5);
    }
  });
}

// ------------------------------------------------------------------ спутники героев

/** Знак рунного письма: ломаные штрихи (kind — какой из шести). */
function glyph(g: CanvasRenderingContext2D, x: number, y: number, r: number, kind: number) {
  const L: number[][][] = [
    [[0, -1, 0, 1], [0, -0.7, 0.65, -0.15], [0.65, -0.15, 0, 0.35]],
    [[-0.5, -1, -0.5, 1], [-0.5, 0, 0.5, -1], [-0.5, 0, 0.5, 1]],
    [[0, -1, 0, 1], [0, -1, 0.6, -0.4], [0, -1, -0.6, -0.4]],
    [[-0.55, 1, 0, -1], [0, -1, 0.55, 1], [-0.3, 0.2, 0.3, 0.2]],
    [[0, -1, 0.6, 0], [0.6, 0, 0, 1], [0, 1, -0.6, 0], [-0.6, 0, 0, -1]],
    [[-0.5, -1, -0.5, 1], [-0.5, -1, 0.5, 1], [0.5, 1, 0.5, -1]],
  ];
  g.beginPath();
  for (const [a, b, c, d] of L[kind % 6]) {
    g.moveTo(x + a * r, y + b * r);
    g.lineTo(x + c * r, y + d * r);
  }
  g.stroke();
}

/** Светящийся знак для спрайта: яркий штрих в мягком ореоле. */
export function glyphTex(kind: number) {
  return make(
    `glyph${kind}`,
    64,
    (g, s) => {
      g.lineCap = g.lineJoin = 'round';
      g.shadowColor = 'white';
      g.shadowBlur = 9;
      g.strokeStyle = 'rgba(255,255,255,0.95)';
      g.lineWidth = 4.5;
      for (let i = 0; i < 2; i++) glyph(g, s / 2, s / 2, s * 0.27, kind);
    },
    false,
  );
}

/** Страница волшебной книги: буквица, строки, круг с печатью, золотая рамка на желтоватом пергаменте. */
export function spellPageTex() {
  return make('spellpage', 256, (g, s, r) => {
    g.fillStyle = '#fbf3df';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(150,110,60,${r.range(0.02, 0.07)})`;
      g.beginPath();
      g.arc(r.range(0, s), r.range(0, s), r.range(4, 26), 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = '#b8862c';
    g.lineWidth = 5;
    g.strokeRect(17, 15, s - 34, s - 30);
    g.lineWidth = 1.6;
    g.strokeRect(25, 23, s - 50, s - 46);
    // Магический круг
    g.strokeStyle = '#6a2ec0';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(s / 2, 88, 46, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 3.4;
    for (const o of [0, Math.PI / 3]) {
      g.beginPath();
      for (let i = 0; i < 4; i++) g.lineTo(s / 2 + Math.cos(o + (i / 3) * Math.PI * 2 - Math.PI / 2) * 41, 88 + Math.sin(o + (i / 3) * Math.PI * 2 - Math.PI / 2) * 41);
      g.stroke();
    }
    g.fillStyle = '#c02a3a';
    g.beginPath();
    g.arc(s / 2, 88, 9, 0, Math.PI * 2);
    g.fill();
    // Строки рун и буквица
    g.fillStyle = '#c02a3a';
    g.fillRect(38, 150, 24, 24);
    g.strokeStyle = '#fbe6a0';
    g.lineWidth = 3;
    glyph(g, 50, 162, 9, 1);
    g.strokeStyle = '#3a2820';
    g.lineWidth = 2.6;
    for (let y = 0; y < 4; y++) for (let x = y < 2 ? 2 : 0; x < 10; x++) if (y < 3 || x < 6) glyph(g, 45 + x * 18.5, 157 + y * 20, 6, Math.floor(r.range(0, 6)));
  });
}

/** Рунный круг Бездны: 0 — внешний (руны, зубцы, насечка), 1 — внутренний (семиконечная звезда с оком). */
export function abyssTex(kind: number) {
  return make(
    `abyss${kind}`,
    512,
    (g, s) => {
      const c = s / 2;
      g.strokeStyle = g.fillStyle = 'white';
      g.lineCap = g.lineJoin = 'round';
      g.shadowColor = 'white';
      g.shadowBlur = 14;
      const ring = (r: number, w: number) => {
        g.lineWidth = w;
        g.beginPath();
        g.arc(c, c, r * s, 0, Math.PI * 2);
        g.stroke();
      };
      if (kind === 0) {
        ring(0.455, 7);
        ring(0.355, 4);
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * Math.PI * 2;
          g.save();
          g.translate(c + Math.cos(a) * s * 0.405, c + Math.sin(a) * s * 0.405);
          g.rotate(a + Math.PI / 2);
          g.lineWidth = 4.5;
          glyph(g, 0, 0, s * 0.026, (i * 5) % 6);
          g.restore();
        }
        // Зубцы наружу и внутрь
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const p = (r: number, d: number) => [c + Math.cos(a + d) * r * s, c + Math.sin(a + d) * r * s] as const;
          g.beginPath();
          g.moveTo(...p(0.352, -0.1));
          g.lineTo(...p(0.27, 0));
          g.lineTo(...p(0.352, 0.1));
          g.fill();
        }
      } else {
        ring(0.45, 9);
        g.lineWidth = 6;
        g.beginPath();
        for (let i = 0; i <= 7; i++) {
          const a = ((i * 3) / 7) * Math.PI * 2 - Math.PI / 2;
          g.lineTo(c + Math.cos(a) * s * 0.44, c + Math.sin(a) * s * 0.44);
        }
        g.stroke();
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(c - s * 0.14, c);
        g.quadraticCurveTo(c, c - s * 0.13, c + s * 0.14, c);
        g.quadraticCurveTo(c, c + s * 0.13, c - s * 0.14, c);
        g.stroke();
        g.beginPath();
        g.ellipse(c, c, s * 0.018, s * 0.055, 0, 0, Math.PI * 2);
        g.fill();
      }
    },
    false,
  );
}

/** Поверхность кровавой луны: тёмные моря, кратеры с валами и лучами выбросов (развёртка шара, шов закрыт). */
export function moonTex() {
  return make('moon', 512, (g, s, r) => {
    g.fillStyle = '#c8503e';
    g.fillRect(0, 0, s, s);
    const at = (x: number, y: number, draw: (x: number, y: number) => void) => {
      for (const dx of [-s, 0, s]) draw(x + dx, y);
    };
    for (let i = 0; i < 26; i++) {
      const rr = r.range(28, 90);
      const dark = i < 15;
      const a = dark ? r.range(0.3, 0.55) : r.range(0.12, 0.3);
      at(r.range(0, s), r.range(s * 0.12, s * 0.88), (x, y) => {
        const gr = g.createRadialGradient(x, y, 0, x, y, rr);
        const col = dark ? '92,20,24' : '255,150,110';
        gr.addColorStop(0, `rgba(${col},${a + 0.15})`);
        gr.addColorStop(0.65, `rgba(${col},${a})`);
        gr.addColorStop(1, `rgba(${col},0)`);
        g.fillStyle = gr;
        g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
      });
    }
    for (let i = 0; i < 120; i++) {
      const y = r.range(s * 0.08, s * 0.92);
      const rr = i < 7 ? r.range(22, 36) : i < 46 ? r.range(10, 19) : r.range(3, 8);
      // У полюсов развёртка растянута по горизонтали
      const sx = Math.min(3, 1 / Math.max(0.2, Math.sin((y / s) * Math.PI))) * 0.5;
      const rays = i < 3 ? Array.from({ length: 13 }, () => [r.range(0, 6.28), r.range(1.8, 4.2)]) : [];
      at(r.range(0, s), y, (x, yy) => {
        g.save();
        g.translate(x, yy);
        g.scale(sx, 1);
        g.strokeStyle = 'rgba(255,190,160,0.28)';
        g.lineWidth = 3;
        for (const [a, l] of rays) {
          g.beginPath();
          g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          g.lineTo(Math.cos(a) * rr * l, Math.sin(a) * rr * l);
          g.stroke();
        }
        g.fillStyle = 'rgba(96,18,24,0.62)';
        g.beginPath();
        g.arc(0, 0, rr, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(178,62,50,0.55)';
        g.beginPath();
        g.arc(rr * 0.16, rr * 0.2, rr * 0.74, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = 'rgba(255,196,164,0.75)';
        g.lineWidth = Math.max(1.4, rr * 0.16);
        g.beginPath();
        g.arc(0, 0, rr, 0.3, Math.PI * 0.95);
        g.stroke();
        g.strokeStyle = 'rgba(60,8,14,0.6)';
        g.beginPath();
        g.arc(0, 0, rr, Math.PI * 1.15, Math.PI * 1.9);
        g.stroke();
        if (rr > 18) {
          g.fillStyle = 'rgba(255,180,150,0.6)';
          g.beginPath();
          g.arc(0, 0, rr * 0.14, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      });
    }
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = r.range(0, 1) < 0.5 ? `rgba(70,10,16,${r.range(0.05, 0.2)})` : `rgba(255,200,170,${r.range(0.04, 0.16)})`;
      g.fillRect(r.range(0, s), r.range(0, s), r.range(1, 3), r.range(1, 3));
    }
  });
}

/** Паутина: спицы и провисающие нити, края рваные. Белая маска. */
export function webTex() {
  return make('web', 512, (g, s, r) => {
    const c = s / 2;
    g.lineCap = 'round';
    const n = 15;
    const an = Array.from({ length: n }, (_, i) => ((i + r.range(-0.22, 0.22)) / n) * Math.PI * 2);
    const len = an.map(() => c * r.range(0.8, 0.98));
    // Мягкая пелена
    const gr = g.createRadialGradient(c, c, 0, c, c, c);
    gr.addColorStop(0, 'rgba(255,255,255,0.5)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.2)');
    gr.addColorStop(0.95, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
    an.forEach((a, i) => {
      g.strokeStyle = 'rgba(255,255,255,0.95)';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(c, c);
      g.lineTo(c + Math.cos(a) * len[i], c + Math.sin(a) * len[i]);
      g.stroke();
    });
    for (let k = 1; k <= 11; k++) {
      g.lineWidth = 2.6;
      g.strokeStyle = `rgba(255,255,255,${0.9 - k * 0.03})`;
      for (let i = 0; i < n; i++) {
        if (k > 8 && r.next() < 0.3) continue;
        const j = (i + 1) % n;
        const q = k / 12 + r.range(-0.012, 0.012);
        const [ra, rb] = [len[i] * q, len[j] * q];
        const am = an[i] + (((an[j] - an[i] + Math.PI * 4) % (Math.PI * 2)) / 2);
        const rm = ((ra + rb) / 2) * 0.86;
        g.beginPath();
        g.moveTo(c + Math.cos(an[i]) * ra, c + Math.sin(an[i]) * ra);
        g.quadraticCurveTo(c + Math.cos(am) * rm, c + Math.sin(am) * rm, c + Math.cos(an[j]) * rb, c + Math.sin(an[j]) * rb);
        g.stroke();
      }
    }
    // Комки в узлах
    g.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 26; i++) {
      const a = an[(r.next() * n) | 0];
      const q = r.range(0.1, 0.85) * c;
      g.beginPath();
      g.arc(c + Math.cos(a) * q, c + Math.sin(a) * q, r.range(2, 6), 0, 7);
      g.fill();
    }
  }, false);
}

/** Водоворот: рукава спирали, к краю тают. Белая маска. */
export function swirlTex() {
  return make('swirl', 256, (g, s) => {
    const im = g.createImageData(s, s);
    for (let y = 0; y < s; y++)
      for (let x = 0; x < s; x++) {
        const [u, v] = [(x + 0.5) / s * 2 - 1, (y + 0.5) / s * 2 - 1];
        const d = Math.hypot(u, v);
        const a = Math.atan2(v, u);
        const w = 0.5 + 0.5 * Math.sin(a * 4 + Math.log(d + 0.03) * 7);
        const w2 = 0.5 + 0.5 * Math.sin(a * 9 + Math.log(d + 0.03) * 13 + 1);
        const f = Math.pow(w, 2.2) * 0.8 + Math.pow(w2, 5) * 0.45;
        const e = Math.max(0, 1 - Math.pow(d, 3)) * Math.min(1, d * 3.2);
        const i = (y * s + x) * 4;
        im.data[i] = im.data[i + 1] = im.data[i + 2] = 255;
        im.data[i + 3] = 255 * Math.min(1, f * e);
      }
    g.putImageData(im, 0, 0);
  }, false);
}

/** Солнечная печать: лучи, кольца и крест — освящённая земля паладина. Белая маска. */
export function sigilTex() {
  return make('sigil', 512, (g, s) => {
    const c = s / 2;
    g.translate(c, c);
    g.strokeStyle = g.fillStyle = '#fff';
    const ring = (r: number, w: number, a = 1) => {
      g.globalAlpha = a;
      g.lineWidth = w;
      g.beginPath();
      g.arc(0, 0, r, 0, 7);
      g.stroke();
    };
    ring(c * 0.95, 7);
    ring(c * 0.88, 2.5, 0.8);
    ring(c * 0.62, 4);
    ring(c * 0.3, 5);
    for (let i = 0; i < 24; i++) {
      g.save();
      g.rotate((i / 24) * Math.PI * 2);
      g.globalAlpha = i % 2 ? 0.6 : 0.95;
      g.beginPath();
      g.moveTo(-(i % 2 ? 5 : 10), -c * 0.64);
      g.lineTo(0, -c * (i % 2 ? 0.76 : 0.87));
      g.lineTo(i % 2 ? 5 : 10, -c * 0.64);
      g.fill();
      g.restore();
    }
    for (let i = 0; i < 4; i++) {
      g.save();
      g.rotate((i / 4) * Math.PI * 2);
      g.globalAlpha = 0.95;
      g.beginPath();
      g.moveTo(-6, -c * 0.05);
      g.lineTo(-20, -c * 0.56);
      g.lineTo(0, -c * 0.6);
      g.lineTo(20, -c * 0.56);
      g.lineTo(6, -c * 0.05);
      g.fill();
      g.rotate(Math.PI / 4);
      g.globalAlpha = 0.7;
      g.beginPath();
      g.moveTo(-4, -c * 0.32);
      g.lineTo(0, -c * 0.58);
      g.lineTo(4, -c * 0.32);
      g.fill();
      g.restore();
    }
  }, false);
}

/** Поверхность светлой луны (развёртка шара). */
export function paleMoonTex() {
  return make('paleMoon', 256, (g, s, r) => {
    g.fillStyle = '#e8f0ff';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 70; i++) {
      const y = r.range(s * 0.12, s * 0.88);
      const x = r.range(0, s);
      const rr = i < 14 ? r.range(16, 40) : r.range(2, 9);
      for (const dx of [-s, 0, s]) {
        const gr = g.createRadialGradient(x + dx, y, 0, x + dx, y, rr);
        gr.addColorStop(0, `rgba(120,146,200,${i < 14 ? 0.5 : 0.65})`);
        gr.addColorStop(0.75, `rgba(130,155,205,${i < 14 ? 0.32 : 0.5})`);
        gr.addColorStop(1, 'rgba(140,165,210,0)');
        g.fillStyle = gr;
        g.fillRect(x + dx - rr, y - rr, rr * 2, rr * 2);
      }
    }
  });
}

/** Ветер: горизонтальные рваные струи (замкнуты по кругу), сверху и снизу тают. Белая маска для стенок бурана. */
export function windTex() {
  return make('wind', 256, (g, s, r) => {
    for (let i = 0; i < 130; i++) {
      const y = s * (0.04 + 0.92 * r.next());
      const k = Math.sin((y / s) * Math.PI);
      const L = r.range(s * 0.12, s * 0.6);
      const x = r.range(0, s);
      const h = r.range(2, i % 5 ? 7 : 22);
      const a = r.range(0.25, i % 5 ? 0.9 : 0.35) * Math.pow(k, 0.7);
      for (const dx of [-s, 0, s]) {
        const gr = g.createLinearGradient(x + dx, 0, x + dx + L, 0);
        gr.addColorStop(0, 'rgba(255,255,255,0)');
        gr.addColorStop(0.75, `rgba(255,255,255,${a})`);
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.fillRect(x + dx, y, L, h);
      }
    }
  });
}

/** Граница большой зоны: тонкая яркая кромка, мягкий отсвет внутрь и риски по кругу. Белая маска. */
export function rimTex() {
  return make('rim', 512, (g, s) => {
    const c = s / 2;
    const gr = g.createRadialGradient(c, c, 0, c, c, c);
    gr.addColorStop(0, 'rgba(255,255,255,0.05)');
    gr.addColorStop(0.7, 'rgba(255,255,255,0.1)');
    gr.addColorStop(0.92, 'rgba(255,255,255,0.38)');
    gr.addColorStop(0.935, 'rgba(255,255,255,1)');
    gr.addColorStop(0.96, 'rgba(255,255,255,1)');
    gr.addColorStop(0.975, 'rgba(255,255,255,0.2)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
    g.translate(c, c);
    g.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 48; i++) {
      g.save();
      g.rotate((i / 48) * Math.PI * 2);
      const L = i % 4 ? 0.025 : 0.065;
      g.fillRect(-1.5, -c * 0.915, 3, c * L);
      g.restore();
    }
  }, false);
}

/** Клуб тучи: кучевые завитки с рваным краем. Белая маска, низ темнее. */
export function cloudTex() {
  return make('cloud', 256, (g, s, r) => {
    const c = s / 2;
    for (let i = 0; i < 70; i++) {
      const a = r.range(0, 6.28);
      const d = Math.sqrt(r.next()) * s * 0.27;
      const rr = s * r.range(0.07, 0.2);
      const x = c + Math.cos(a) * d * 1.15;
      const y = c + Math.sin(a) * d * 0.85;
      const v = Math.round(150 + 105 * Math.max(0, Math.min(1, 0.75 - (y - c) / (s * 0.5))));
      const gr = g.createRadialGradient(x - rr * 0.2, y - rr * 0.3, 0, x, y, rr);
      gr.addColorStop(0, `rgba(${v},${v},${v},0.55)`);
      gr.addColorStop(0.6, `rgba(${v},${v},${v},0.3)`);
      gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = gr;
      g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
  }, false);
}

/** Поток энергии: поперёк — мягкий жгут, вдоль — бегущие струи (повторяется по v). Белая маска. */
export function streamTex() {
  return make('stream', 256, (g, s, r) => {
    const im = g.createImageData(s, s);
    const ph = Array.from({ length: 5 }, () => r.range(0, 6.28));
    for (let y = 0; y < s; y++)
      for (let x = 0; x < s; x++) {
        const u = ((x + 0.5) / s) * 2 - 1;
        const v = (y / s) * Math.PI * 2;
        const w = 0.13 * Math.sin(v * 2 + ph[0]) + 0.08 * Math.sin(v * 5 + ph[1]);
        const core = Math.exp(-(((u - w * 0.5) / 0.3) ** 2));
        const wis = Math.exp(-(((u - 0.4 * Math.sin(v * 3 + ph[2])) / 0.09) ** 2)) * 0.6 + Math.exp(-(((u - 0.55 * Math.sin(v * 2 + ph[3])) / 0.07) ** 2)) * 0.5;
        const e = Math.max(0, 1 - Math.abs(u) ** 3);
        const n = 0.8 + 0.2 * Math.sin(v * 7 + u * 5 + ph[4]);
        const i = (y * s + x) * 4;
        im.data[i] = im.data[i + 1] = im.data[i + 2] = 255;
        im.data[i + 3] = 255 * Math.min(1, (core * n + wis) * e);
      }
    g.putImageData(im, 0, 0);
  });
}

/** Ночь за окном таверны: луна в дымке, звёзды, холмы с ёлками и огонёк далёкого дома. */
export function nightTex() {
  return make('night', 256, (g, s, r) => {
    const sky = g.createLinearGradient(0, 0, 0, s);
    sky.addColorStop(0, '#101c44');
    sky.addColorStop(0.55, '#2a4a86');
    sky.addColorStop(1, '#5a7eb0');
    g.fillStyle = sky;
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = `rgba(255,250,230,${r.range(0.25, 1)})`;
      g.beginPath();
      g.arc(r.next() * s, r.next() * s * 0.66, r.range(0.4, 1.4), 0, Math.PI * 2);
      g.fill();
    }
    const mx = s * 0.74, my = s * 0.26;
    const halo = g.createRadialGradient(mx, my, 6, mx, my, 74);
    halo.addColorStop(0, 'rgba(255,244,200,.75)');
    halo.addColorStop(0.35, 'rgba(200,220,255,.28)');
    halo.addColorStop(1, 'rgba(160,190,255,0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, s, s);
    g.fillStyle = '#fff6d8';
    g.beginPath();
    g.arc(mx, my, 21, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(216,200,160,.55)';
    for (const [x, y, q] of [[-7, -5, 5], [6, 4, 4], [-2, 9, 3], [9, -8, 2.5]]) {
      g.beginPath();
      g.arc(mx + x, my + y, q, 0, Math.PI * 2);
      g.fill();
    }
    // Облака полосами
    for (let i = 0; i < 7; i++) {
      g.fillStyle = `rgba(190,210,240,${r.range(0.07, 0.16)})`;
      g.beginPath();
      g.ellipse(r.next() * s, r.range(0.2, 0.6) * s, r.range(30, 70), r.range(3, 8), 0, 0, Math.PI * 2);
      g.fill();
    }
    for (const [base, amp, col] of [[0.74, 0.05, '#22406a'], [0.83, 0.045, '#172c4c']] as const) {
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, s);
      for (let x = 0; x <= s; x += 4) g.lineTo(x, s * (base + amp * Math.sin((x / s) * 6.283 + base * 40) + amp * 0.4 * Math.sin((x / s) * 18.85)));
      g.lineTo(s, s);
      g.fill();
    }
    g.fillStyle = '#0e1c32';
    for (let i = 0; i < 15; i++) {
      const x = ((i + r.next() * 0.8) / 15) * s, h = r.range(24, 52), y = s * 0.96;
      for (let k = 0; k < 4; k++) {
        const w = (1 - k * 0.2) * h * 0.24, yy = y - k * h * 0.22;
        g.beginPath();
        g.moveTo(x - w, yy);
        g.lineTo(x, yy - h * 0.38);
        g.lineTo(x + w, yy);
        g.fill();
      }
    }
    g.fillRect(0, s * 0.95, s, s);
    g.fillStyle = '#ffc860';
    g.fillRect(s * 0.31, s * 0.845, 4, 5);
    g.fillRect(s * 0.34, s * 0.85, 3, 4);
  }, false);
}
