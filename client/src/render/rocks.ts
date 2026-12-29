import * as THREE from 'three';
import { own } from './bake';
import { Rng } from '@game/shared';
import { DETAIL } from './detail';
import { fbm3, noise3 } from './sculpt';
import { memo } from './pace';

/**
 * Валун: шар с крупным шумом, стёсанный плоскостями сколов; рёбра скруглены, на гранях — слоистость, щербины
 * и трещины. В вершинах — цвет: мох на верхних гранях, лишайник пятнами, в трещинах и у земли темнее.
 * `small` — мелкие камни и осколки: та же форма из меньшего числа треугольников.
 */
const boulderCache = new Map<string, THREE.BufferGeometry>();
export function boulderGeo(seed: number, mossy: boolean, small = false): THREE.BufferGeometry {
  return memo(boulderCache, `${DETAIL.level}|${seed}|${mossy}|${small}`, () => boulder(seed, mossy, small));
}

function boulder(seed: number, mossy: boolean, small: boolean): THREE.BufferGeometry {
  const rr = new Rng(seed * 977 + 13);
  const fine = DETAIL.level >= 2;
  const g = new THREE.IcosahedronGeometry(1, fine ? (small ? 3 : DETAIL.level >= 3 ? 11 : 7) : 1);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const ph = [rr.range(0, 9), rr.range(0, 9), rr.range(0, 9)];
  const cuts: [THREE.Vector3, number][] = [];
  for (let i = 0; i < 5; i++) {
    const n = new THREE.Vector3(rr.range(-1, 1), rr.range(-0.2, 1), rr.range(-1, 1)).normalize();
    cuts.push([n, rr.range(0.6, 0.85)]);
  }
  if (fine) for (let i = 0; i < 4; i++) cuts.push([new THREE.Vector3(rr.range(-1, 1), rr.range(-0.1, 0.9), rr.range(-1, 1)).normalize(), rr.range(0.74, 0.92)]);
  // Слои породы: наклонены, как у настоящей глыбы
  const bed = new THREE.Vector3(rr.range(-0.4, 0.4), 1, rr.range(-0.4, 0.4)).normalize();
  // Одна-две трещины: плоскость, у которой камень расходится узкой щелью
  const splits = Array.from({ length: small || !fine ? 0 : rr.int(1, 2) }, () => ({ n: new THREE.Vector3(rr.range(-1, 1), rr.range(-0.3, 0.3), rr.range(-1, 1)).normalize(), d: rr.range(-0.3, 0.3), a: rr.range(0, 6.28) }));
  // Общие вершины считаем один раз: соседние треугольники не расходятся, нормали сглаживаются по ним
  const ids = new Map<string, number>();
  const link = new Int32Array(p.count);
  const uniq: THREE.Vector3[] = [], dark: number[] = [];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = `${Math.round(v.x * 5000)},${Math.round(v.y * 5000)},${Math.round(v.z * 5000)}`;
    let id = ids.get(k);
    if (id === undefined) {
      id = uniq.length;
      ids.set(k, id);
      const n = 1 + 0.13 * Math.sin(v.x * 2.3 + ph[0]) * Math.sin(v.y * 2.1 + ph[1]) + 0.08 * Math.sin(v.z * 3.7 + v.x * 1.3 + ph[2]) + 0.04 * Math.sin(v.y * 7.1 + v.z * 5.3);
      v.multiplyScalar(n);
      const dir = v.clone().normalize();
      // Сколы: всё, что за плоскостью, ложится на неё — у мелкой сетки со скруглённым ребром
      for (const [cn, d] of cuts) {
        const k2 = v.dot(cn), over = k2 - d;
        if (fine) {
          const r = 0.045;
          const cutBy = over > r ? over : over > -r ? (over + r) ** 2 / (4 * r) : 0;
          v.addScaledVector(cn, -cutBy);
        } else if (over > 0) v.addScaledVector(cn, -over);
      }
      let dk = 0;
      if (fine) {
        const q = v.dot(bed) * 7 + fbm3(v.x * 2.2 + ph[0], v.y * 2.2, v.z * 2.2) * 2.2;
        const layer = Math.abs(((q % 1) + 1) % 1 - 0.5) * 2; // 0 — шов между слоями
        const seam = Math.max(0, 1 - layer / 0.22) * Math.max(0, fbm3(v.x * 1.7, v.y * 1.7 + ph[1], v.z * 1.7) + 0.35);
        const rough = fbm3(v.x * 5 + ph[1], v.y * 5, v.z * 5 + ph[2]) * 0.03 + fbm3(v.x * 13, v.y * 13 + ph[0], v.z * 13) * 0.012;
        let gap = 0;
        for (const c of splits) {
          const off = v.dot(c.n) - c.d + 0.06 * Math.sin(v.y * 6 + c.a) + 0.05 * noise3(v.x * 6, v.y * 6, v.z * 6 + c.a);
          gap = Math.max(gap, Math.exp(-((off / 0.028) ** 2)) * Math.min(1, Math.max(0, noise3(v.x * 1.3 + c.a, v.y * 1.3, v.z * 1.3) + 0.55)));
        }
        v.addScaledVector(dir, rough - seam * 0.022 - gap * 0.06);
        dk = Math.min(1, gap * 0.9 + seam * 0.4 + Math.max(0, -rough * 9));
      }
      if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.15;
      uniq.push(v.clone());
      dark.push(dk);
    }
    link[i] = id;
    const u = uniq[id];
    p.setXYZ(i, u.x, u.y, u.z);
  }
  g.computeVertexNormals();
  const nrm = g.attributes.normal;
  const soft = uniq.map(() => new THREE.Vector3());
  for (let i = 0; i < p.count; i++) soft[link[i]].add(v.fromBufferAttribute(nrm, i));
  for (const q of soft) q.normalize();
  if (fine)
    for (let i = 0; i < p.count; i++) {
      const q = soft[link[i]];
      nrm.setXYZ(i, q.x, q.y, q.z);
    }
  // Мох ложится по широко сглаженному наклону: край мягкий и рваный
  const col = new Float32Array(p.count * 3);
  const rock = new THREE.Color(), moss = new THREE.Color().setRGB(0.42, 0.74, 0.16), moss2 = new THREE.Color().setRGB(0.72, 0.95, 0.26), mc = new THREE.Color(), lichen = new THREE.Color(0xb8b48a), c = new THREE.Color();
  // Цвет зависит только от места, поэтому считаем его по разу на точку, а не на каждый треугольник
  const done = new Int32Array(uniq.length).fill(-1);
  for (let i = 0; i < p.count; i++) {
    const id = link[i];
    if (done[id] >= 0) {
      col.copyWithin(i * 3, done[id] * 3, done[id] * 3 + 3);
      continue;
    }
    done[id] = i;
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const tone = fine ? 0.9 + 0.22 * fbm3(x * 2.6 + ph[2], y * 2.6, z * 2.6) + 0.1 * noise3(x * 15, y * 15, z * 15) : 0.86 + 0.14 * Math.sin(x * 4.1 + z * 3.3 + y * 2.7);
    rock.setRGB(tone, tone * 0.985, tone * 0.96);
    c.copy(rock).multiplyScalar(0.62 + 0.38 * THREE.MathUtils.smoothstep(y, -0.4, 0.5));
    if (fine) {
      const l = fbm3(x * 3.4 + ph[1], y * 3.4 + 4, z * 3.4);
      c.lerp(lichen, 0.5 * THREE.MathUtils.smoothstep(l + 0.25 * noise3(x * 18, y * 18, z * 18), 0.34, 0.5));
    } else {
      const l = Math.max(0, Math.sin(x * 9.1 + 1.3) * Math.sin(z * 8.3 + y * 6.1) - 0.72) * 3;
      c.lerp(lichen, Math.min(0.5, l));
    }
    if (mossy) {
      const up = soft[id].y;
      const patch = fine ? 0.5 * fbm3(x * 2.4 + ph[0], y * 2.4, z * 2.4) + 0.16 * noise3(x * 13 + 3, y * 13, z * 13) : 0.24 * Math.sin(x * 5.3 + z * 4.1 + ph[0]) + 0.17 * Math.sin(z * 9.7 - x * 7.1 + ph[1]);
      const m = THREE.MathUtils.smoothstep(up * 0.9 + Math.max(0, y) * 0.35 + patch, fine ? 0.78 : 0.55, fine ? 0.98 : 1.0);
      mc.copy(moss).lerp(moss2, fine ? 0.5 + 0.9 * noise3(x * 9, y * 9 + ph[2], z * 9) : 0.5 + 0.5 * Math.sin(x * 11.3 + z * 8.7 + ph[2]));
      c.lerp(mc, m * 0.92);
    }
    c.multiplyScalar(1 - dark[id] * 0.55);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Валун в прибое: у воды мокрый и тёмный, ниже — водоросли, над полосой прилива — светлый налёт соли. */
export function seaRockGeo(seed: number): THREE.BufferGeometry {
  return memo(boulderCache, `sea|${DETAIL.level}|${seed}`, () => seaRock(seed));
}

function seaRock(seed: number): THREE.BufferGeometry {
  const g = boulderGeo(seed, false).clone();
  const p = g.attributes.position, col = g.attributes.color as THREE.BufferAttribute;
  const c = new THREE.Color(), weed = new THREE.Color(0x3a4a24), salt = new THREE.Color(0xe6e2d2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const y = p.getY(i) + 0.05 * Math.sin(x * 6.3 + z * 4.7) + 0.03 * Math.sin(z * 11.1);
    c.fromBufferAttribute(col, i);
    c.multiplyScalar(0.42 + 0.58 * THREE.MathUtils.smoothstep(y, 0.3, 0.46));
    c.lerp(weed, 0.8 * (1 - THREE.MathUtils.smoothstep(y, 0.14, 0.3)));
    c.lerp(salt, 0.4 * Math.exp(-(((y - 0.54) / 0.07) ** 2)));
    col.setXYZ(i, c.r, c.g, c.b);
  }
  return g;
}

/**
 * Листовые карточки поверх комков кроны (high/ultra): веточки с листьями торчат из поверхности и рвут
 * силуэт — крона читается листвой, а не гладким шаром. Нормали — от центра кроны (мягкий свет облаком).
 */
export function leafCards(bl: [number, number, number, number][], n: number, size: number, seed: number): THREE.BufferGeometry {
  const rr = new Rng(seed);
  const cx = bl[0][0], cy = bl[0][1], cz = bl[0][2];
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [];
  const idx: number[] = [];
  const d = new THREE.Vector3(), nn = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const tot = bl.reduce((a, b) => a + b[3] * b[3], 0);
  let made = 0;
  for (let tries = 0; made < n && tries < n * 6; tries++) {
    let pick = rr.range(0, tot), bi = 0;
    while (bi < bl.length - 1 && pick > bl[bi][3] ** 2) {
      pick -= bl[bi][3] ** 2;
      bi++;
    }
    const [bx, by, bz, br] = bl[bi];
    d.set(rr.range(-1, 1), rr.range(-0.6, 1), rr.range(-1, 1)).normalize();
    p.set(bx, by, bz).addScaledVector(d, br * rr.range(0.85, 1.05));
    // Точка должна быть снаружи соседних комков (иначе карточка спрятана внутри)
    if (bl.some(([x, y, z, r2], j) => j !== bi && (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 < r2 * r2 * 0.8)) continue;
    made++;
    nn.set(p.x - cx, (p.y - cy) * 0.8 + 0.25, p.z - cz).normalize();
    // Плоскость карточки — между «наружу» и случайным наклоном
    const fn = d.clone().lerp(new THREE.Vector3(rr.range(-1, 1), rr.range(-1, 1), rr.range(-1, 1)), 0.45).normalize();
    t1.crossVectors(fn, Math.abs(fn.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize();
    t2.crossVectors(fn, t1).normalize();
    const a = rr.range(0, Math.PI * 2);
    const ca = Math.cos(a), sa = Math.sin(a);
    const e1 = t1.clone().multiplyScalar(ca).addScaledVector(t2, sa);
    const e2 = t1.clone().multiplyScalar(-sa).addScaledVector(t2, ca);
    const sz = size * rr.range(0.75, 1.25);
    const base = pos.length / 3;
    const shade = THREE.MathUtils.clamp(0.72 + (p.y - cy) * 0.18 + rr.range(-0.06, 0.06), 0.55, 1.15);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const q = p.clone().addScaledVector(e1, (u - 0.5) * sz).addScaledVector(e2, (v - 0.5) * sz);
      pos.push(q.x, q.y, q.z);
      nor.push(nn.x, nn.y, nn.z);
      uv.push(u, v);
      col.push(shade, shade, shade);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return own(g);
}

/** Галька и камешки у троп: приплюснутый окатыш с тоном в вершинах. */
export function pebbleGeo(seed = 1): THREE.BufferGeometry {
  const key = `peb|${DETAIL.level}|${seed}`;
  const hit = boulderCache.get(key);
  if (hit) return hit;
  const g = new THREE.IcosahedronGeometry(1, DETAIL.level - 1);
  const p = g.attributes.position, n = g.attributes.normal;
  const col = new Float32Array(p.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const k = 1 + 0.32 * noise3(v.x * 1.4 + seed * 7, v.y * 1.4, v.z * 1.4) + 0.08 * noise3(v.x * 4, v.y * 4 + seed, v.z * 4);
    const t = 0.8 + 0.2 * v.y + 0.2 * noise3(v.x * 3, v.y * 3 + 9, v.z * 3 + seed);
    col.set([t, t * 0.99, t * 0.96], i * 3);
    if (DETAIL.level >= 2) n.setXYZ(i, v.x, v.y, v.z);
    p.setXYZ(i, v.x * k, v.y * k * 0.72, v.z * k);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  boulderCache.set(key, g);
  return g;
}
