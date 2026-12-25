/**
 * Походный шатёр у костра: стены из полотна со складками, шатровая крыша, провисшая между растяжками, фестоны по карнизу, вход с
 * подвязанными пологами, внутри — лежанка. Всё — сетки по одной форме в плане (квадрат со скруглёнными углами), вход смотрит в +z.
 */
import * as THREE from 'three';
import { DETAIL } from './detail';
import { fine } from './details';
import { tube } from './forge';
import { clothTex, hideTex, woodTex } from './textures';
import { G, natural, part } from './toon';

type P3 = [number, number, number];

/** План: полуширина 1 по граням, углы скруглены. th = 0 — середина входа. */
const plan = (th: number): number => {
  const c = Math.abs(Math.cos(th)), s = Math.abs(Math.sin(th));
  return 1 / Math.pow(Math.pow(c, 7) + Math.pow(s, 7), 1 / 7);
};
const EAVE = 1.06, TOP = 2.3, HALF = 1.0, OVER = 1.14, DOOR = 0.4;

/** Сетка n × m по точкам f(u, v) → [x, y, z, тон]; развёртка — в мировых единицах, лицо — наружу. */
function cloth(key: string, n: number, m: number, f: (u: number, v: number) => [...P3, number], flip = false): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  let len = 0;
  for (let i = 0; i <= n; i++) {
    if (i) {
      const a = f((i - 1) / n, 0), b = f(i / n, 0);
      len += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    }
    let h = 0;
    for (let j = 0; j <= m; j++) {
      const p = f(i / n, j / m);
      if (j) h += Math.hypot(p[0] - pos[pos.length - 3], p[1] - pos[pos.length - 2], p[2] - pos[pos.length - 1]);
      pos.push(p[0], p[1], p[2]);
      uv.push(len * 1.1, h * 1.1);
      col.push(p[3], p[3], p[3]);
      if (i < n && j < m) {
        const q = i * (m + 1) + j;
        if (flip) idx.push(q, q + 1, q + m + 1, q + 1, q + m + 2, q + m + 1);
        else idx.push(q, q + m + 1, q + 1, q + 1, q + m + 1, q + m + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.userData.tinted = true;
  g.name = key;
  return g;
}

/** Точка карниза и ската: v = 0 — край крыши, 1 — макушка. Между углами полотно провисает, у растяжек натянуто. */
function roofAt(th: number, v: number): P3 {
  const face = Math.cos(2 * th) ** 2;
  const sag = Math.sin(Math.PI * Math.min(1, v * 1.05));
  const r = OVER * plan(th) * (Math.pow(1 - v, 1.18) * (1 - 0.1 * sag * face) + 0.035 * v);
  return [Math.sin(th) * r, EAVE + (TOP - EAVE) * v - 0.05 * sag * face + 0.05 * (1 - face) * (1 - v), Math.cos(th) * r];
}

export function buildTent(color: number, variant: number): THREE.Group {
  const g = new THREE.Group();
  const lv = DETAIL.level;
  const N = [0, 28, 72, 104][lv];
  const map = clothTex();
  const cream = 0xeaddbf;
  const dark = natural(new THREE.Color(color)).multiplyScalar(0.72).getHex();
  // Стены: складки глубже к земле, у карниза собраны
  const wall = cloth('wall', N, lv > 1 ? 6 : 3, (u, v) => {
    const th = DOOR + u * (Math.PI * 2 - DOOR * 2);
    const fold = lv > 1 ? Math.sin(th * 23 + Math.sin(th * 5) * 1.4) : 0;
    const r = HALF * plan(th) * (1.05 - 0.07 * v) + fold * (0.026 - 0.016 * v);
    return [Math.sin(th) * r, v * (EAVE + 0.02), Math.cos(th) * r, (0.82 + 0.1 * fold) * (1 - 0.3 * Math.pow(1 - v, 5)) * (1 - 0.25 * Math.pow(v, 6))];
  });
  const wm = part(wall, color, { map, side: THREE.DoubleSide, outline: false });
  wm.castShadow = true;
  g.add(wm);
  // Полумрак внутри: та же стена, чуть меньше и темнее, и войлок на полу
  g.add(part(cloth('in', lv > 1 ? 24 : 12, 1, (u, v) => {
    const th = u * Math.PI * 2, r = HALF * plan(th) * 0.95;
    return [Math.sin(th) * r, 0.01 + v * EAVE, Math.cos(th) * r, 1 - v * 0.55];
  }, true), 0x2e2018, { outline: false }));
  g.add(part(new THREE.CircleGeometry(1.08, 4, Math.PI / 4).rotateX(-Math.PI / 2), 0x4a3524, { pos: [0, 0.07, 0], map: hideTex(), outline: false }));
  // Крыша
  const roof = cloth('roof', N, lv > 1 ? 12 : 5, (u, v) => {
    const th = u * Math.PI * 2;
    const p = roofAt(th, v);
    const seam = Math.abs(Math.sin(th * 4)) < 0.035 * (1 + v) ? 0.8 : 1;
    return [...p, seam * (0.86 + 0.14 * v) * (1 - 0.1 * Math.sin(Math.PI * v) * Math.cos(2 * th) ** 2)];
  });
  const rm = part(roof, color, { map, side: THREE.DoubleSide, outline: false });
  rm.castShadow = true;
  g.add(rm);
  // Фестоны по краю крыши
  const lobes = 28;
  g.add(part(cloth('val', lv > 1 ? lobes * (lv + 2) : lobes * 2, lv > 1 ? 3 : 1, (u, v) => {
    const th = u * Math.PI * 2;
    const [x, y, z] = roofAt(th, 0);
    const lobe = Math.abs(Math.sin(u * lobes * Math.PI));
    const drop = (0.13 + 0.1 * Math.sqrt(lobe)) * v;
    const k = 1.006 + 0.012 * v * Math.sin(u * lobes * Math.PI * 2);
    return [x * k, y + 0.01 - drop, z * k, 0.92 - 0.3 * (1 - lobe) * v];
  }, true), cream, { map, side: THREE.DoubleSide, outline: false }));
  // Кант по карнизу и нашитые ленты по рёбрам
  const ring: P3[] = [];
  for (let i = 0; i <= 48; i++) {
    const [x, y, z] = roofAt((i / 48) * Math.PI * 2, 0);
    ring.push([x * 1.006, y + 0.012, z * 1.006]);
  }
  g.add(part(tube(`tentRim${lv}`, ring, 0.022, 0.022, lv > 1 ? 6 : 4, lv > 1 ? 72 : 32), 0xb88a3a, { outline: false }));
  for (let k = 0; k < 4; k++) {
    const th = Math.PI / 4 + (k * Math.PI) / 2;
    g.add(part(cloth('rib', 2, lv > 1 ? 12 : 5, (u, v) => {
      const [x, y, z] = roofAt(th + (u - 0.5) * 0.1 * (1 + v * 2.2), v * 0.97);
      return [x * 1.012, y + 0.008, z * 1.012, 0.95];
    }), cream, { map, outline: false }));
    // Растяжка к колышку
    const [ex, ey, ez] = roofAt(th, 0);
    const px = Math.sin(th) * 2.0, pz = Math.cos(th) * 2.0;
    const rope: P3[] = [0, 0.25, 0.5, 0.75, 1].map((t) => [ex + (px - ex) * t, ey + (0.1 - ey) * t - 0.05 * Math.sin(Math.PI * t), ez + (pz - ez) * t]);
    g.add(part(tube(`tentRope${k}`, rope, 0.013, 0.013, 4, 8), 0xcbb588, { outline: false }));
    g.add(part(G.cyl(0.03, 0.018, 0.24, 6), 0x6a4628, { pos: [px, 0.08, pz], rot: [Math.cos(th) * 0.35, 0, -Math.sin(th) * 0.35], map: woodTex(), outline: false }));
  }
  // Полог входа: раздвинут, у пояса перехвачен верёвкой
  for (const s of [-1, 1]) {
    const w = (v: number) => 0.09 + 0.2 * Math.pow(Math.abs(v - 0.45) / 0.55, 1.3);
    g.add(part(cloth('flap', lv > 1 ? 14 : 5, lv > 1 ? 10 : 5, (u, v) => {
      const e = Math.sin(DOOR) * HALF * plan(DOOR);
      const fold = Math.sin(u * Math.PI * 5);
      return [s * (e + 0.05 - u * w(v)), v * EAVE, HALF * plan(DOOR) * Math.cos(DOOR) * (1.075 - 0.07 * v) + 0.02 + 0.035 * fold * (0.4 + w(v) * 2), 0.8 + 0.18 * fold];
    }, s < 0), dark, { map, side: THREE.DoubleSide, outline: false }));
    g.add(part(G.torus(0.062, 0.016, Math.PI * 2, 5, 12), 0xb88a3a, { pos: [s * (Math.sin(DOOR) * HALF * plan(DOOR) + 0.01), 0.48, 1.06], rot: [Math.PI / 2, 0, 0], outline: false }));
  }
  // Лежанка: шкура и валик
  g.add(part(G.box(0.62, 0.1, 1.2), 0x7a6248, { pos: [0.3, 0.12, 0.2], map: hideTex(), outline: false }));
  g.add(part(G.capsule(0.09, 0.4), variant ? 0x8a3a2e : 0x3a5a8a, { pos: [0.3, 0.24, -0.32], rot: [0, 0, Math.PI / 2], map, outline: false }));
  // Шест, навершие и вымпел с раздвоенным хвостом
  g.add(part(G.cyl(0.032, 0.038, 0.75, 7), 0x6a4628, { pos: [0, TOP + 0.24, 0], map: woodTex(), outline: false }));
  g.add(part(G.sphere(0.06, 10, 8), 0xd8a83c, { pos: [0, TOP + 0.64, 0], metal: 0.8, rough: 0.35, outline: false }));
  const flag = cloth('flag', fine() ? 12 : 4, 2, (u, v) => {
    const tail = Math.abs(v - 0.5) * 0.24 * u;
    return [0.03 + u * (0.5 + tail), TOP + 0.55 - 0.05 * u - (v * 0.27 + 0.045 * u * (1 - 2 * v)), 0.06 * Math.sin(u * 5.2) * u, 0.86 + 0.14 * Math.sin(u * 5.2 + 1)];
  });
  g.add(part(flag, 0xe8b83a, { map, side: THREE.DoubleSide, outline: false }));
  return g;
}
