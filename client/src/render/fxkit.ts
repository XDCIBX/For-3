import * as THREE from 'three';
import { softTex } from './textures';

/** Общие заготовки эффектов: ленты, стенки, столпы, материалы с масками. Ими пользуются effects.ts и powers.ts. */

/** Плоскость на земле радиусом 1 (текстура занимает весь квадрат). */
export const flatGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
/** Шлейф: нос в начале координат, хвост тянется назад по -z. */
export const trailGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5);
/** Полоса на земле вдоль +z: середина в начале координат, ширина 2, длина 1 (`SHAPE.road`: v — вдоль полосы). */
export const roadGeo = new THREE.PlaneGeometry(2, 1).rotateX(-Math.PI / 2).scale(1, 1, -1);
/** Занавес огня над полосой: вдоль +z (0…1), высота 1, слегка извивается, к концам ниже (end — доля высоты на концах); u — вдоль, v — вверх. */
const curtain = (end: number) => {
  const g = new THREE.PlaneGeometry(1, 1, 28, 1).translate(0, 0.5, 0).rotateY(-Math.PI / 2).translate(0, 0, 0.5);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const u = p.getZ(i);
    p.setX(i, Math.sin(u * 17) * 0.55 + Math.sin(u * 41 + 1) * 0.25);
    p.setY(i, p.getY(i) * (end + (1 - end) * Math.sqrt(Math.sin(Math.PI * Math.min(1, Math.max(0, u * 0.94 + 0.03))))));
  }
  g.computeVertexNormals();
  return g;
};
export const curtainGeo = curtain(0.3);
/** Звено длинного вала: концы сходят на нет, звенья ложатся внахлёст без видимых торцов. */
export const linkGeo = curtain(-0.3);
/** Стенка ударной волны: открытый цилиндр радиусом 1 и высотой 1, основание на земле. */
export const wallGeo = new THREE.CylinderGeometry(1, 1, 1, 48, 1, true).translate(0, 0.5, 0);
/** Столп света: слегка сужается кверху. */
export const beamGeo = new THREE.CylinderGeometry(0.75, 1, 1, 24, 1, true).translate(0, 0.5, 0);

/**
 * Случайный размер — по сетке: геометрии G.* лежат в кэше по размерам, и «свой» размер у каждого осколка
 * заводил бы новую форму на каждый удар.
 */
export const grid = (v: number, step = 0.15) => Math.round(v / step) * step;

const arcCache = new Map<string, THREE.BufferGeometry>();
/**
 * Лента-серп в плоскости XZ: середина дуги смотрит вдоль +z, голова — на угле +theta/2.
 * Ширина серпа плавно сходит на нет к концам (полумесяц); u — вдоль дуги, v — поперёк.
 */
export function arcGeo(theta: number, w: number): THREE.BufferGeometry {
  const key = `${theta.toFixed(2)}|${w.toFixed(2)}`;
  let g = arcCache.get(key);
  if (g) return g;
  const n = 40;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const a = -theta / 2 + u * theta;
    const f = Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(u, 1.5) * 1.04)), 0.7);
    const r0 = 1 - w * f;
    pos.push(Math.sin(a) * r0, 0, Math.cos(a) * r0, Math.sin(a), 0, Math.cos(a));
    uv.push(u, 0, u, 1);
    if (i < n) {
      const b = i * 2;
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  arcCache.set(key, g);
  return g;
}

export function texMat(tex: THREE.Texture, color: number, opacity = 1, additive = true): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map: tex,
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
    // Иначе three рисует прозрачное двустороннее в два прохода и дважды за кадр пересобирает материал
    forceSinglePass: true,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
}

export function glowSprite(color: number, size: number, opacity = 0.8, additive = true): THREE.Sprite {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: softTex(), color, transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }),
  );
  s.scale.setScalar(size);
  // Поверх отметок на земле: те глубину не пишут и иначе закрасили бы свечение
  s.renderOrder = 4;
  return s;
}

export const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);
export const lerpA = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

let laneCanvas: THREE.CanvasTexture | null = null;
/** Полоса-подсказка: мягкие края и шевроны, указывающие направление. */
export function laneTex(): THREE.CanvasTexture {
  if (laneCanvas) return laneCanvas;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  const edge = g.createLinearGradient(0, 0, 64, 0);
  edge.addColorStop(0, 'rgba(255,255,255,1)');
  edge.addColorStop(0.12, 'rgba(255,255,255,0.55)');
  edge.addColorStop(0.88, 'rgba(255,255,255,0.55)');
  edge.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = edge;
  g.fillRect(0, 0, 64, 256);
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 6;
  for (let y = 16; y < 256; y += 48) {
    g.beginPath();
    g.moveTo(14, y + 18);
    g.lineTo(32, y);
    g.lineTo(50, y + 18);
    g.stroke();
  }
  laneCanvas = new THREE.CanvasTexture(c);
  laneCanvas.colorSpace = THREE.SRGBColorSpace;
  laneCanvas.wrapT = THREE.RepeatWrapping;
  return laneCanvas;
}

/** Гранёные формы для эффектов: заготовки высотой 1, размер — масштабом меша (своих форм на удар не заводим). */
const facets = new Map<string, THREE.BufferGeometry>();
export function facet(key: string, rows: [number, number][], n: number, jag: number, seed: number, paint: (y: number, r: number) => number): THREE.BufferGeometry {
  let g = facets.get(key);
  if (g) return g;
  let s = seed * 7919 + 13;
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const P = rows.map(([r, y], j) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 + j * 0.25;
      const q = r * (1 + (rnd() - 0.5) * jag);
      return [Math.cos(a) * q, y + (r > 0 ? (rnd() - 0.5) * jag * 0.18 : 0), Math.sin(a) * q];
    }),
  );
  const pos: number[] = [];
  const col: number[] = [];
  for (let j = 0; j < rows.length - 1; j++)
    for (let i = 0; i < n; i++) {
      const [a, b, c, d] = [P[j][i], P[j][(i + 1) % n], P[j + 1][i], P[j + 1][(i + 1) % n]];
      for (const t of [[a, c, b], [b, c, d]]) {
        const v = paint((t[0][1] + t[1][1] + t[2][1]) / 3, rnd());
        for (const p of t) {
          pos.push(p[0], p[1], p[2]);
          col.push(v, v, v);
        }
      }
    }
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  facets.set(key, g);
  return g;
}
/** Ледяной кристалл: гранёная призма со скошенной вершиной, грани разной светлоты. */
export const crystalGeo = (v = 0) => facet(`cr${v % 4}`, [[0.1, 0], [0.17, 0.22], [0.15, 0.68], [0, 1]], 6, 0.28, 3 + (v % 4), (y, r) => 0.62 + y * 0.32 + r * 0.22);
/** Каменный клык: рваная глыба, снизу темнее, на сколах светлее. */
export const fangGeo = (v = 0) => facet(`fg${v % 4}`, [[0.26, 0], [0.24, 0.25], [0.15, 0.6], [0.07, 0.86], [0, 1]], 6, 0.6, 11 + (v % 4), (y, r) => 0.5 + y * 0.35 + r * 0.32);
