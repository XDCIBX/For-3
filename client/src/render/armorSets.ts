import * as THREE from 'three';
import type { HeroClass, Rarity } from '@game/shared';
import { G, RARITY_HEX, part, toon } from './toon';
import { clothTex, furTex, leatherTex, metalTex } from './textures';
import { lathe, plate, tube, wrap } from './forge';
import { DETAIL } from './detail';
import { fine } from './details';
import { furRing } from './garments';
import { FACE } from './face';
import { add, band, gem, LEATHER, RANK, shell, type ArmorLook, type Built, type Rig } from './equipment';
import { emblem, pauldron, skirt, STYLE } from './classArmor';

/**
 * Три доспеха со своим кроем: чешуя (ряды настоящих пластин), камзол (фрак с лацканами, жабо и фалдами) и
 * упряжь (голый торс, ремни, шкура на плече). Детали ложатся по настоящей поверхности торса героя — он у всех разный.
 */

type V3 = [number, number, number];
const cache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, f: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const k = `${DETAIL.level}|${key}`;
  let g = cache.get(k);
  if (!g) {
    g = f();
    g.userData.shared = true;
    cache.set(k, g);
  }
  return g;
}

// ------------------------------------------------------------ Поверхность торса: радиус по углу и высоте

const NA = 32;
const NY = 18;
const Y0 = 0.02;
const Y1 = 0.78;
type Surf = (a: number, y: number) => number;

function torsoSurf(geo: THREE.BufferGeometry): Surf {
  let t = geo.userData.surf as Float32Array | undefined;
  if (!t) {
    t = new Float32Array(NA * (NY + 1));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const rc = new THREE.Raycaster();
    const o = new THREE.Vector3();
    const d = new THREE.Vector3();
    for (let j = 0; j <= NY; j++)
      for (let i = 0; i < NA; i++) {
        const a = (i / NA) * Math.PI * 2;
        d.set(Math.sin(a), 0, Math.cos(a));
        // Луч снаружи внутрь: первая встреча — поверхность
        o.set(d.x * 2, Y0 + ((Y1 - Y0) * j) / NY, d.z * 2);
        rc.set(o, d.clone().negate());
        const h = rc.intersectObject(mesh, false)[0];
        t[j * NA + i] = h ? 2 - h.distance : j ? t[(j - 1) * NA + i] : 0.28;
      }
    (mesh.material as THREE.Material).dispose();
    geo.userData.surf = t;
  }
  const T = t;
  return (a, y) => {
    const u = ((((a / (Math.PI * 2)) % 1) + 1) % 1) * NA;
    const v = Math.min(NY, Math.max(0, ((y - Y0) / (Y1 - Y0)) * NY));
    const i = Math.floor(u) % NA;
    const j = Math.min(NY - 1, Math.floor(v));
    const fu = u - Math.floor(u);
    const fv = v - j;
    const i2 = (i + 1) % NA;
    const r = (T[j * NA + i] * (1 - fu) + T[j * NA + i2] * fu) * (1 - fv) + (T[(j + 1) * NA + i] * (1 - fu) + T[(j + 1) * NA + i2] * fu) * fv;
    // Ниже пояса ткань и чешуя расходятся колоколом
    return y < Y0 ? r * (1 + (Y0 - y) * 0.75) : r;
  };
}

/** Лист: сетка nu×nv по функции точки (u, v ∈ 0…1). UV — в долях листа × rep. */
function sheet(key: string, nu: number, nv: number, f: (u: number, v: number) => V3, rep: [number, number] = [2, 2]): THREE.BufferGeometry {
  return cached(`sheet|${key}`, () => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        pos.push(...f(i / nu, j / nv));
        uv.push((i / nu) * rep[0], (j / nv) * rep[1]);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        idx.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/** Ремень по поверхности: ломаная (угол, высота), ширина w, приподнят на off; середина чуть выпуклая. */
function strap(key: string, S: Surf, pts: [number, number][], w: number, off: number, n = 18): THREE.BufferGeometry {
  const cv = new THREE.CatmullRomCurve3(pts.map(([a, y]) => new THREE.Vector3(a, y, 0)), false, 'centripetal');
  const at = (a: number, y: number, o: number): V3 => {
    const r = S(a, y) + o;
    return [Math.sin(a) * r, y, Math.cos(a) * r];
  };
  return sheet(`strap|${key}`, 4, n, (u, v) => {
    const p = cv.getPoint(v);
    const q = cv.getPoint(Math.min(1, v + 0.02));
    const q0 = cv.getPoint(Math.max(0, v - 0.02));
    // Поперёк ремня — в развёртке поверхности (угол × радиус, высота)
    const R = S(p.x, p.y);
    const dx = (q.x - q0.x) * R;
    const dy = q.y - q0.y;
    const l = Math.hypot(dx, dy) || 1;
    const k = (u - 0.5) * w;
    const edge = Math.abs(u - 0.5) * 2;
    return at(p.x + ((-dy / l) * k) / R, p.y + (dx / l) * k, off * (edge > 0.9 ? 0.15 : 1));
  }, [0.5, 4]);
}

interface Scale {
  p: V3;
  /** Наружу и вниз (вдоль чешуи). */
  n: V3;
  d: V3;
  w: number;
  h: number;
}

/** Чешуя: пластина-щиток с ребром, верх прижат, низ отстаёт и накрывает следующий ряд. */
function scales(key: string, list: () => Scale[]): THREE.BufferGeometry {
  return cached(`scales|${key}`, () => {
    const pos: number[] = [];
    const uv: number[] = [];
    const N = new THREE.Vector3();
    const D = new THREE.Vector3();
    const X = new THREE.Vector3();
    for (const s of list()) {
      N.set(...s.n).normalize();
      D.set(...s.d).normalize();
      X.crossVectors(D, N).normalize();
      const P = (x: number, y: number, o: number): V3 => [
        s.p[0] + X.x * x * s.w + D.x * y * s.h + N.x * o,
        s.p[1] + X.y * x * s.w + D.y * y * s.h + N.y * o,
        s.p[2] + X.z * x * s.w + D.z * y * s.h + N.z * o,
      ];
      const L = s.w * 0.14;
      const lift = s.h * 0.16;
      const pts: V3[] = [P(-0.5, 0, 0), P(0.5, 0, 0), P(0.52, 0.55, lift * 0.55), P(0, 1, lift), P(-0.52, 0.55, lift * 0.55), P(0, 0, L), P(0, 0.62, lift * 0.62 + L * 1.6)];
      const uvs = [[0, 0], [1, 0], [1, 0.55], [0.5, 1], [0, 0.55], [0.5, 0], [0.5, 0.6]];
      const tri = (a: number, b: number, c: number) => {
        // Порядок — лицом наружу
        const A = new THREE.Vector3(...pts[a]);
        const n = new THREE.Vector3(...pts[b]).sub(A).cross(new THREE.Vector3(...pts[c]).sub(A));
        for (const i of n.dot(N) >= 0 ? [a, b, c] : [a, c, b]) {
          pos.push(...pts[i]);
          uv.push(uvs[i][0] * 0.25, uvs[i][1] * 0.25);
        }
      };
      tri(0, 5, 6); tri(0, 6, 4); tri(5, 1, 6); tri(1, 2, 6); tri(2, 3, 6); tri(3, 4, 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  });
}

const mul = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();

/** Общие величины доспеха: цвета класса по редкости, материалы, руки. */
function ctx(rig: Rig, r: Rarity, cls: HeroClass, out: Built) {
  const rank = RANK[r];
  const S = STYLE[cls];
  return {
    rank, S, st: S.steel[r], tr: S.trim[r], cl: S.cloth[r], lc: S.leather[r],
    surf: torsoSurf(rig.torsoMesh.geometry),
    M: { metal: 0.78, rough: rank >= 3 ? 0.24 : 0.3, map: metalTex() },
    GT: { metal: 0.95, rough: 0.26 },
    A: (o: THREE.Object3D) => add(rig.torso, out, o),
    arms: [[rig.armL, rig.foreL, -1], [rig.armR, rig.foreR, 1]] as const,
    wolf: cls === 'werewolf',
  };
}

// ============================================================ Чешуя

export function buildScale(rig: Rig, r: Rarity, cls: HeroClass, out: Built, amulet: boolean): ArmorLook {
  const { rank, S, st, tr, cl, surf, GT, A, arms, wolf } = ctx(rig, r, cls, out);
  const [c1, c2, under] = [
    [0xe0d4b8, 0xb8a484, 0x5a4630],
    [st, mul(st, 0.72), 0x2e2a2c],
    [0x7a6ad0, 0x4a3c9a, 0x1e1836],
    [0xffd05a, 0xc8882a, 0x4a2a12],
    [0x4a2228, 0x2a1216, 0xff5a1e],
  ][rank];
  const SM = rank === 0 ? { rough: 0.6 } : { metal: 0.72, rough: 0.28, map: metalTex() };
  const n = fine() ? 18 : 12;
  const rows = wolf ? 5 : 9;
  const top = 0.7;
  const step = 0.088;
  if (!wolf) {
    // Подкладка: у реликвии раскалённая — светится в щелях между чешуями
    if (rank >= 4) {
      const m = new THREE.Mesh(rig.torsoMesh.geometry, toon(under, { emissive: under, emissiveIntensity: 0.9 }));
      m.scale.set(1.03, 1, 1.04);
      A(m);
    } else shell(rig, out, under, { s: [1.03, 1, 1.04], map: leatherTex(), rough: 0.9 });
  }
  const id = `${cls}|${rows}`;
  for (const odd of [0, 1])
    A(part(scales(`torso|${id}|${odd}`, () => {
      const list: Scale[] = [];
      for (let j = odd; j < rows; j += 2) {
        const y = top - j * step;
        for (let i = 0; i < n; i++) {
          const a = ((i + (j % 2) * 0.5) / n) * Math.PI * 2;
          const R = surf(a, y) * 1.03 + 0.012;
          const R2 = surf(a, y - step) * 1.03 + 0.02;
          list.push({ p: [Math.sin(a) * R, y, Math.cos(a) * R], n: [Math.sin(a), 0.1, Math.cos(a)], d: [Math.sin(a) * (R2 - R), -step, Math.cos(a) * (R2 - R)], w: ((Math.PI * 2) / n) * Math.max(R, R2) * 1.08, h: step * 1.6 });
        }
      }
      return list;
    }), odd ? c2 : c1, { outline: false, ...SM }));
  // Хребет: гребень из шипов вдоль спины у виверны и старше
  if (rank >= 2)
    for (let i = 0; i < 5; i++) {
      const y = 0.7 - i * 0.12;
      const h = 0.17 - Math.abs(i - 1) * 0.022;
      A(part(plate('scalespine', [[0, 0.06], [0.05, 0.04], [0.16, 0.075], [0.09, -0.01], [0.04, -0.05], [0, -0.06]], 0.028, 0.01), rank >= 4 ? 0xff7a3a : tr, { pos: [0, y, -surf(Math.PI, y) - 0.02], rot: [0, Math.PI / 2, 0], scale: [h / 0.15, h / 0.15, 1], outline: false, ...GT }));
    }
  // Ворот из высоких пластин, пояс с пряжкой-чешуёй, низ — ткань класса
  band(rig, out, rank === 0 ? LEATHER : tr, 0.745, 0.185, 0.165, 0.026, rank === 0 ? { map: leatherTex() } : GT);
  band(rig, out, LEATHER, 0.11, surf(Math.PI / 2, 0.11) + 0.035, surf(0, 0.11) + 0.035, 0.03, { map: leatherTex() });
  A(part(lathe('scbuckle', [[0, 0.03], [0.03, 0.026], [0.052, 0.012], [0.06, 0]], 16), tr, { pos: [0, 0.11, surf(0, 0.11) + 0.05], rot: [Math.PI / 2, 0, 0], outline: false, ...GT }));
  if (cls !== 'mage') skirt(wolf ? 'loin' : S.skirt === 'kilt' ? 'tabard' : S.skirt, rig, out, st, tr, cl, SM, GT, rank, false);
  emblem(S.emblem, rig.torso, out, amulet ? 0.3 : 0.47, amulet ? 0.7 : 0.95, tr, cl, S.glow, GT, rank, 0.065);
  // Плечи: чешуйчатый купол в три ряда, у старших — костяные рога
  for (const [arm, fore, s] of arms) {
    for (const odd of [0, 1])
      add(arm, out, part(scales(`shoulder|${s}|${odd}`, () => {
        const list: Scale[] = [];
        for (let j = odd; j < 4; j += 2) {
          const th = 0.35 + j * 0.42;
          const m = fine() ? 6 + j * 2 : 5 + j;
          for (let i = 0; i < m; i++) {
            const a = ((i + (j % 2) * 0.5) / m) * Math.PI * 2;
            const R = 0.165;
            const nn: V3 = [Math.sin(th) * Math.sin(a), Math.cos(th), Math.sin(th) * Math.cos(a)];
            list.push({ p: [s * 0.015 + nn[0] * R * 1.05, 0.0 + nn[1] * R * 0.95, nn[2] * R], n: nn, d: [Math.cos(th) * Math.sin(a), -Math.sin(th), Math.cos(th) * Math.cos(a)], w: ((Math.PI * 2) / m) * R * Math.max(0.6, Math.sin(th)) * 1.12, h: 0.115 });
          }
        }
        return list;
      }), odd ? c2 : c1, { outline: false, ...SM }));
    if (!wolf) add(arm, out, part(G.sphere(0.145, 12, 9), under, { pos: [s * 0.015, 0, 0], outline: false, rough: 0.9 }));
    if (rank >= 2) for (const z of [-0.07, 0.05]) add(arm, out, part(tube(`schorn${z > 0}`, [[0, 0, 0], [0.05, 0.08, 0], [0.07, 0.2, 0]], z > 0 ? 0.03 : 0.024, 0.004, 6, 10), rank >= 4 ? 0xff7a3a : rank === 3 ? 0xfff0d0 : 0xd8d0e8, { pos: [s * 0.08, 0.1, z], rot: [0, s > 0 ? 0 : Math.PI, 0], outline: false, rough: 0.4 }));
    // Наруч: три чешуи внахлёст и кант
    const L = rig.foreLen;
    add(fore, out, part(G.cyl(0.074, 0.062, L * 0.6, 14), rank === 0 ? LEATHER : mul(st, 0.8), { pos: [0, -L * 0.55, 0], outline: false, ...(rank === 0 ? { map: leatherTex() } : SM) }));
    add(fore, out, part(scales(`vamb|${s}`, () => Array.from({ length: 6 }, (_, i): Scale => {
      const a = (i % 2 ? 0.45 : -0.45) + (s > 0 ? 1.1 : -1.1);
      return { p: [Math.sin(a) * 0.074, -L * (0.22 + Math.floor(i / 2) * 0.19), Math.cos(a) * 0.074], n: [Math.sin(a), 0, Math.cos(a)], d: [0, -1, 0], w: 0.085, h: 0.1 };
    })), c1, { outline: false, ...SM }));
    for (const k of [0.26, 0.84]) add(fore, out, part(G.torus(k < 0.5 ? 0.077 : 0.066, 0.009, Math.PI * 2, 4, 16), tr, { pos: [0, -L * k, 0], rot: [Math.PI / 2, 0, 0], outline: false, ...GT }));
  }
  if (rank >= 3 && cls !== 'dwarf' && !wolf) {
    const m = part(lathe('platecape', [[0.25, 0.74], [0.33, 0.58], [0.4, 0.2], [0.46, -0.2], [0.5, -0.4]], 14, Math.PI - 0.72, 1.44), rank >= 4 ? 0x6a1208 : cl, { scale: [1, 1, 0.98], outline: false, map: clothTex(), rough: 0.85, side: THREE.DoubleSide });
    m.userData.cape = true;
    A(m);
  }
  return { torso: under, sleeve: cls === 'mage' ? cl : mul(under === 0xff5a1e ? 0x3a1a16 : under, 1.4), metal: false, sleeveMap: clothTex(), keep: wolf };
}

// ============================================================ Камзол

export function buildCoat(rig: Rig, r: Rarity, cls: HeroClass, out: Built, amulet: boolean): ArmorLook {
  const { rank, S, tr, surf, GT, A, arms, wolf } = ctx(rig, r, cls, out);
  const cloth = clothTex();
  // Цвет камзола — ткань класса, жилет и отвороты — свои у каждой редкости
  const col = rank === 0 ? mul(S.cloth.common, 1.0) : S.cloth[r];
  const vest = [0xb8a07a, 0xe8dcc0, 0xc8b8e8, 0xf6eede, 0x8a1420][rank];
  const facing = rank === 0 ? mul(col, 0.62) : rank === 3 ? mul(col, 1.0) === 0xf0eaf8 ? 0xb08ad0 : 0xf0e2c0 : rank === 4 ? 0xb01a24 : mul(col, 0.5);
  const TM = rank >= 1 ? GT : { rough: 0.6 };
  const trim = rank === 0 ? 0x8a6a3a : tr;
  const D = { outline: false as const, side: THREE.DoubleSide };
  const P = (a: number, y: number, o: number): V3 => {
    const R = surf(a, y) + o;
    return [Math.sin(a) * R, y, Math.cos(a) * R];
  };
  const id = cls;
  const gap = (v: number) => 0.5 - 0.36 * Math.min(1, v * 1.35);
  if (!wolf) {
    shell(rig, out, vest, { s: [1.02, 1, 1.03], map: cloth, rough: 0.8 });
    for (let i = 0; i < 5; i++) A(part(G.sphere(0.011, 6, 5), trim, { pos: P(0, 0.52 - i * 0.075, 0.022), outline: false, ...TM }));
  }
  // Полы камзола по торсу: спереди распахнут клином, к поясу сходятся
  A(part(sheet(`coatbody|${id}`, 40, 12, (u, v) => {
    const g = wolf ? 0.62 : gap(v);
    const a = g + u * (Math.PI * 2 - g * 2);
    const y = 0.735 - v * 0.66;
    return P(a, y, 0.03 + 0.006 * Math.sin(v * 3));
  }, [6, 3]), col, { ...D, map: cloth, rough: 0.8 }));
  // Лацканы с острым углом
  for (const s of [-1, 1]) {
    A(part(sheet(`lapel|${id}|${s}`, 4, 14, (u, v) => {
      const g = wolf ? 0.62 : gap(v);
      const w = 0.42 * (v < 0.28 ? 0.45 + v * 2.1 : Math.max(0, 1.04 - (v - 0.28) * 1.45));
      const a = g + u * w;
      return P(s * a, 0.735 - v * 0.6, 0.044 + 0.008 * Math.sin(u * Math.PI));
    }), facing, { ...D, map: cloth, rough: 0.55 }));
    A(part(strap(`lapeledge|${id}|${s}`, surf, Array.from({ length: 9 }, (_, i): [number, number] => { const v = i / 8; const g = wolf ? 0.62 : gap(v); return [s * (g + (v < 0.28 ? 0.45 + v * 2.1 : Math.max(0, 1.04 - (v - 0.28) * 1.45)) * 0.42), 0.735 - v * 0.6]; }), 0.012, 0.054, 24), trim, { ...D, ...TM }));
    // Два ряда пуговиц
    for (let i = 0; i < 4; i++) A(part(lathe('coatbtn', [[0, 0.012], [0.012, 0.01], [0.02, 0.003], [0.021, 0]], 10), trim, { pos: P(s * (0.62 - i * 0.05), 0.42 - i * 0.09, 0.034), rot: [Math.PI / 2, 0, -s * 0.5], outline: false, ...TM }));
  }
  // Высокий стоячий ворот с кантом
  const cg = 0.62;
  A(part(lathe('coatcollar', [[0.185, 0.71], [0.2, 0.78], [0.224, 0.84], [0.228, 0.845]], 22, cg, Math.PI * 2 - cg * 2), col, { ...D, scale: [1.08, 1, 1], map: cloth }));
  A(part(lathe('coatcollarin', [[0.182, 0.72], [0.196, 0.78], [0.218, 0.838]], 22, cg, Math.PI * 2 - cg * 2), facing, { ...D, scale: [1.08, 1, 1], map: cloth }));
  A(part(G.torus(0.227, 0.008, Math.PI * 2 - cg * 2, 5, 32), trim, { pos: [0, 0.845, 0], rot: [Math.PI / 2, 0, Math.PI / 2 + cg], scale: [1.08, 1, 1], outline: false, ...TM }));
  // Жабо: три волны кружева и булавка с камнем
  if (!wolf && cls !== 'dwarf' && cls !== 'mage') {
    for (let i = 0; i < 3; i++)
      A(part(sheet(`jabot|${id}|${i}`, 18, 3, (u, v) => {
        const w = (0.05 + i * 0.012) * (0.7 + v * 0.6);
        const y = 0.72 - i * 0.055 - v * 0.085;
        const z = surf(0, y) + 0.03 + v * 0.018 + Math.sin(u * Math.PI * 7) * 0.011 * (0.3 + v);
        return [(u - 0.5) * 2 * w, y - Math.abs(u - 0.5) * 0.02, z];
      }), 0xf4efe4, { ...D, map: cloth, rough: 0.9 }));
    if (rank >= 1 && !amulet) A(gem(RARITY_HEX[r], 0.024, [0, 0.69, surf(0, 0.69) + 0.055], out));
  }
  // Фалды: спереди короткие, сзади до колен, со шлицей и складками; кайма
  const mage = cls === 'mage';
  const y1 = (a: number) => (mage ? -0.14 : -0.16 - 0.34 * Math.pow(Math.max(0, (1 - Math.cos(a)) / 2), 1.4));
  for (const s of [-1, 1])
    for (const [nm, v0, v1, c, o] of [['', 0, 1, col, 0], ['hem', 0.93, 1, trim, 0.004], ['in', 0, 0.99, facing, -0.008]] as const)
      A(part(sheet(`tail|${id}|${s}|${nm}`, 22, nm === 'hem' ? 2 : 9, (u, v0u) => {
        const a = 0.5 + u * (Math.PI - 0.5 - 0.05);
        const v = v0 + v0u * (v1 - v0);
        const y = 0.09 + v * (y1(a) - 0.09);
        const R = surf(a, 0.09) + 0.032 + o + v * (mage ? 0.1 : 0.13) + Math.cos(a * 9) * 0.014 * v;
        return [s * Math.sin(a) * R, y, Math.cos(a) * R];
      }, [4, 2]), c, { ...D, ...(nm === 'hem' ? TM : { map: cloth, rough: 0.8 }) }));
  // Кушак и пряжка
  band(rig, out, rank >= 1 ? facing : LEATHER, 0.1, surf(Math.PI / 2, 0.1) + 0.045, surf(0, 0.1) + 0.045, 0.028, { map: rank >= 1 ? cloth : leatherTex() });
  A(part(plate('coatbuckle', [[-0.045, -0.035], [0.045, -0.035], [0.045, 0.035], [-0.045, 0.035]], 0.016, 0.005, [[[-0.024, -0.017], [0.024, -0.017], [0.024, 0.017], [-0.024, 0.017]]]), trim, { pos: [0, 0.1, surf(0, 0.1) + 0.075], outline: false, ...TM }));
  // Эполеты с бахромой, аксельбант
  for (const [arm, fore, s] of arms) {
    if (rank >= 1) {
      const e = new THREE.Group();
      e.add(part(lathe('epboard', [[0, 0.03], [0.09, 0.026], [0.125, 0.012], [0.13, 0]], 20), rank >= 4 ? 0x2a0a0e : facing, { outline: false, scale: [1.15, 1, 0.9], map: cloth }));
      e.add(part(G.torus(0.128, 0.016, Math.PI * 2, 6, 26), trim, { rot: [Math.PI / 2, 0, 0], scale: [1.15, 0.9, 1], outline: false, ...TM }));
      e.add(part(sheet(`epfringe|${fine()}`, fine() ? 72 : 24, 2, (u, v) => {
        const a = u * Math.PI * 2;
        const R = 0.13 + v * 0.012 + (fine() ? Math.cos(a * 36) * 0.006 : 0);
        return [Math.sin(a) * R * 1.15, -v * 0.085, Math.cos(a) * R * 0.9];
      }), trim, { ...D, ...TM }));
      if (rank >= 2) e.add(part(plate('epcrest', [[0, 0.045], [0.014, 0.014], [0.045, 0], [0.014, -0.014], [0, -0.045], [-0.014, -0.014], [-0.045, 0], [-0.014, 0.014]], 0.012, 0.004), trim, { pos: [0, 0.034, 0], rot: [-Math.PI / 2, 0, 0], outline: false, ...TM }));
      e.position.set(s * 0.02, 0.1, 0);
      e.rotation.z = -s * 0.22;
      add(arm, out, e);
    } else if (!wolf) {
      // Дорожный: простёганные заплаты на плечах
      add(arm, out, part(G.halfSphere(0.135), facing, { pos: [s * 0.01, 0.02, 0], scale: [1.1, 0.75, 1.05], outline: false, map: leatherTex() }));
    }
    if (wolf) continue;
    // Широкие отвороты рукавов, кружево из-под них, пуговицы
    const L = rig.foreLen;
    add(fore, out, part(lathe('coatcuff', [[0.082, -0.1], [0.104, -0.075], [0.112, 0.0], [0.104, 0.012], [0.08, 0.0]], 18), facing, { ...D, pos: [0, -L * 0.66, 0], map: cloth }));
    add(fore, out, part(G.torus(0.111, 0.007, Math.PI * 2, 4, 20), trim, { pos: [0, -L * 0.66 + 0.005, 0], rot: [Math.PI / 2, 0, 0], outline: false, ...TM }));
    add(fore, out, part(sheet('cufflace', 40, 2, (u, v) => {
      const a = u * Math.PI * 2;
      const R = 0.07 + v * 0.025 + Math.cos(a * 10) * 0.008 * v;
      return [Math.sin(a) * R, -v * 0.05, Math.cos(a) * R];
    }), 0xf4efe4, { ...D, pos: [0, -L * 0.66 - 0.085, 0], map: cloth }));
    for (let i = 0; i < 3; i++) add(fore, out, part(G.sphere(0.011, 6, 5), trim, { pos: [s * 0.104, -L * 0.66 - 0.02 - i * 0.024, 0.022], outline: false, ...TM }));
  }
  if (rank >= 2 && !wolf) {
    // Аксельбант: два витых шнура от правого плеча к лацкану
    for (const [i, dy] of [[0, 0], [1, 0.05]] as const)
      A(part(tube(`aiguill|${id}|${i}`, [P(1.0, 0.68, 0.07), P(0.95, 0.52 - dy, 0.075), P(0.62, 0.42 - dy, 0.08), P(0.4, 0.5, 0.075)], 0.009, 0.009, 5, 20), trim, { outline: false, ...TM }));
    A(part(G.cone(0.014, 0.07, 6), trim, { pos: P(0.42, 0.45, 0.085), rot: [Math.PI, 0, 0], outline: false, ...TM }));
  }
  if (rank >= 3) {
    // Вышивка завитками по полам и накидка на одно плечо
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const y = 0.0 - i * 0.075;
      const a = s * (0.95 + i * 0.12);
      const c = part(tube('coatcurl', [[0, 0, 0], [0.04, 0.03, 0], [0.06, 0, 0], [0.04, -0.02, 0], [0.028, -0.002, 0]], 0.006, 0.004, 4, 16), trim, { pos: P(a, y, 0.07 + i * 0.022), rot: [0, a, 0], scale: [s, 1, 1], outline: false, ...TM });
      if (!mage) A(c);
    }
    if (!wolf && cls !== 'dwarf') {
      const m = part(lathe('halfcape', [[0.25, 0.76], [0.36, 0.62], [0.43, 0.2], [0.48, -0.15], [0.52, -0.34]], 14, Math.PI + 0.05, 1.1), rank >= 4 ? 0x3a060c : facing, { scale: [1, 1, 0.95], outline: false, map: cloth, side: THREE.DoubleSide });
      m.userData.cape = true;
      A(m);
      A(part(tube(`hcchain|${id}`, [P(-0.95, 0.68, 0.07), P(-0.4, 0.6, 0.07), P(0.3, 0.64, 0.07), P(0.9, 0.7, 0.06)], 0.01, 0.01, 5, 24), trim, { outline: false, ...TM }));
    }
  }
  if (rank >= 4) for (const s of [-1, 1]) {
    const m = new THREE.Mesh(strap(`coatglow|${id}|${s}`, surf, [[s * 1.25, 0.66], [s * 1.2, 0.4], [s * 1.05, 0.14]], 0.014, 0.042), toon(S.glow, { emissive: 0xff3a2a, emissiveIntensity: 1.1, side: THREE.DoubleSide }));
    A(m);
  }
  return { torso: vest, sleeve: col, metal: false, sleeveMap: cloth, keep: wolf };
}

// ============================================================ Упряжь берсерка

export function buildHarness(rig: Rig, r: Rarity, cls: HeroClass, out: Built, amulet: boolean): ArmorLook {
  const { rank, S, st, tr, cl, lc, surf, M, GT, A, arms, wolf } = ctx(rig, r, cls, out);
  const lt = leatherTex();
  const D = { outline: false as const, side: THREE.DoubleSide };
  // Воин, охотник и гном — с голым торсом; маг, лучник и призыватель — в безрукавке
  const bare = cls === 'warrior' || cls === 'hunter' || cls === 'dwarf';
  const skin = cls === 'werewolf' ? 0x9a9ea2 : FACE[cls].skin;
  const shirt = mul(S.cloth[r], 0.8);
  const P = (a: number, y: number, o: number): V3 => {
    const R = surf(a, y) + o;
    return [Math.sin(a) * R, y, Math.cos(a) * R];
  };
  if (bare) {
    // Кожа — отдельной гладкой оболочкой; мышцы груди и живота, ключицы (у гнома — круглый живот с пупком)
    shell(rig, out, skin, { s: [1.012, 1, 1.02], rough: 0.62 });
    const dk = mul(skin, 0.8);
    if (cls === 'dwarf') {
      A(part(G.sphere(0.012, 8, 6), mul(skin, 0.55), { pos: P(0, 0.22, 0.004), scale: [1, 1.3, 0.5], outline: false }));
      if (fine()) A(part(furRing('dwchest', 0.02, 16, 0.12, 0.035, { arc0: 0, arcLen: Math.PI * 2, flare: 0.9 }), 0xb85e20, { pos: P(0, 0.5, 0.008), rot: [Math.PI / 2 - 0.2, 0, 0], outline: false, side: THREE.DoubleSide }));
    } else {
      for (const s of [-1, 1]) {
        A(part(G.sphere(0.1, 16, 12), skin, { pos: P(s * 0.42, 0.535, -0.066), scale: [1.15, 0.82, 0.86], outline: false, rough: 0.6 }));
        for (let i = 0; i < 3; i++) A(part(G.sphere(0.045, 10, 8), skin, { pos: P(s * 0.17, 0.4 - i * 0.082, -0.026), scale: [1.05, 0.86, 0.9], outline: false, rough: 0.6 }));
        A(part(tube(`clav|${cls}|${s}`, [P(s * 0.16, 0.67, 0.004), P(s * 0.5, 0.69, 0.006), P(s * 0.85, 0.7, 0)], 0.013, 0.007, 5, 10), skin, { outline: false }));
      }
      A(part(strap(`linea|${cls}`, surf, [[0, 0.57], [0, 0.4], [0, 0.18]], 0.007, 0.016, 10), dk, D));
    }
  }
  // Боевая раскраска: косые полосы на груди и плечах; у реликвии горит
  const paint = [0x7a2a20, 0x2a6a9a, 0x8a4ae0, 0xf4ecd8, 0xff4a1a][rank];
  const paintMat = rank >= 4 ? toon(paint, { emissive: paint, emissiveIntensity: 0.9, side: THREE.DoubleSide }) : null;
  if (!wolf)
    for (let i = 0; i < 3; i++) {
      const g = strap(`paint|${cls}|${i}`, surf, [[-0.95 + i * 0.13, 0.6 - i * 0.05], [-0.62 + i * 0.13, 0.5 - i * 0.055], [-0.34 + i * 0.1, 0.36 - i * 0.05]], 0.026, 0.034, 10);
      A(paintMat ? new THREE.Mesh(g, paintMat) : part(g, paint, { ...D, rough: 0.9 }));
    }
  // Ремни крест-накрест спереди и сзади, кант, клёпки
  const zz = amulet ? 0.34 : 0.45;
  for (const s of [-1, 1]) {
    const f: [number, number][] = [[s * 1.05, 0.72], [s * 0.55, 0.6], [0, zz], [-s * 0.6, 0.26], [-s * 1.1, 0.13]];
    const b = f.map(([a, y]) => [Math.PI - a, y] as [number, number]);
    for (const [k, pts] of [['f', f], ['b', b]] as const) {
      A(part(strap(`hstrapE|${cls}|${s}|${k}|${zz}`, surf, pts, 0.082, 0.03), rank >= 1 ? tr : mul(lc, 0.6), { ...D, ...(rank >= 1 ? GT : { map: lt }) }));
      A(part(strap(`hstrap|${cls}|${s}|${k}|${zz}`, surf, pts, 0.066, 0.038), lc, { ...D, map: lt, rough: 0.7 }));
    }
    const cv = new THREE.CatmullRomCurve3(f.map(([a, y]) => new THREE.Vector3(a, y, 0)), false, 'centripetal');
    for (const t of [0.12, 0.24, 0.36, 0.66, 0.78, 0.9]) {
      const p = cv.getPoint(t);
      A(part(rank >= 2 ? G.cone(0.016, 0.04, 6) : G.sphere(0.012, 6, 5), rank >= 1 ? tr : 0x8a8f98, { pos: P(p.x, p.y, 0.046), rot: rank >= 2 ? [Math.PI / 2, 0, -p.x] : undefined, outline: false, ...GT }));
    }
  }
  // Кольцо в центре со знаком класса
  A(part(G.torus(0.074, 0.017, Math.PI * 2, 8, 24), rank >= 1 ? st : 0x7a7e84, { pos: [0, zz, surf(0, zz) + 0.05], outline: false, ...M }));
  emblem(S.emblem, rig.torso, out, zz, 0.75, tr, cl, S.glow, GT, rank, 0.07);
  // Чемпионский пояс: широкая кожа, круглая бляха, малые бляхи по бокам, цепь
  const by = 0.09;
  A(part(sheet(`hbelt|${cls}`, 36, 4, (u, v) => {
    const a = u * Math.PI * 2;
    const y = by + 0.085 - v * 0.17;
    return P(a, y, 0.035 + 0.012 * Math.sin(v * Math.PI));
  }, [6, 1]), lc, { ...D, map: lt, rough: 0.7 }));
  for (const y of [by + 0.082, by - 0.082]) A(part(strap(`hbelte|${cls}|${y.toFixed(2)}`, surf, Array.from({ length: 13 }, (_, i): [number, number] => [(i / 12) * Math.PI * 2, y]), 0.016, 0.046, 40), rank >= 1 ? tr : mul(lc, 0.6), { ...D, ...(rank >= 1 ? GT : { map: lt }) }));
  A(part(lathe('hplate', [[0, 0.034], [0.05, 0.03], [0.062, 0.018], [0.085, 0.02], [0.1, 0.008], [0.102, 0]], 24), rank >= 1 ? tr : 0x8a8f98, { pos: [0, by, surf(0, by) + 0.05], rot: [Math.PI / 2, 0, 0], outline: false, ...GT }));
  if (rank >= 1) A(gem(RARITY_HEX[r], 0.034, [0, by, surf(0, by) + 0.09], out));
  for (const a of [-0.75, 0.75]) A(part(lathe('hplate2', [[0, 0.02], [0.03, 0.018], [0.05, 0.006], [0.052, 0]], 16), rank >= 1 ? st : 0x8a8f98, { pos: P(a, by, 0.045), rot: [Math.PI / 2, 0, -a], outline: false, ...M }));
  if (cls !== 'mage') skirt('loin', rig, out, lc, tr, rank >= 1 ? cl : mul(lc, 0.85), { map: lt }, GT, rank, false);
  // Плечи: на левом — тяжёлая бляха со шкурой, на правом — голое плечо с браслетом
  for (const [arm, fore, s] of arms) {
    if (s < 0) {
      pauldron('fur', rig, arm, s, out, rank >= 1 ? st : lc, tr, cl, rank >= 1 ? M : { map: lt }, GT, rank, S.glow);
      if (rank >= 2) for (const z of [-0.02, 0.1]) add(arm, out, part(tube('hhorn', [[0, 0, 0], [0.06, 0.07, 0], [0.08, 0.2, 0.02]], 0.034, 0.004, 7, 12), rank >= 4 ? 0xff6a2a : 0xf0e6cc, { pos: [s * 0.1, 0.12, z - 0.04], rot: [0, Math.PI, 0], outline: false, rough: 0.4 }));
    } else {
      add(arm, out, part(G.cyl(0.098, 0.094, 0.05, 16), rank >= 1 ? tr : LEATHER, { pos: [0, -0.16, 0], outline: false, ...(rank >= 1 ? GT : { map: lt }) }));
      if (rank >= 2) add(arm, out, gem(RARITY_HEX[r], 0.022, [s * 0.09, -0.16, 0.03], out));
    }
    const L = rig.foreLen;
    // Обмотка предплечья и наруч с шипами
    add(fore, out, part(G.cyl(0.069, 0.058, L * 0.72, 14), rank >= 3 ? 0xf0e6d4 : 0xc8b490, { pos: [0, -L * 0.55, 0], outline: false, map: clothTex() }));
    add(fore, out, part(wrap(0.069, -L * 0.88, -L * 0.22, 6, 0.008), mul(rank >= 3 ? 0xf0e6d4 : 0xc8b490, 0.78), { outline: false }));
    add(fore, out, part(lathe('hbracer', [[0.071, -0.09], [0.08, -0.085], [0.086, 0.06], [0.08, 0.075]], 16), lc, { ...D, pos: [0, -L * 0.42, 0], map: lt }));
    for (const y of [-0.075, 0.062]) add(fore, out, part(G.torus(0.083, 0.008, Math.PI * 2, 4, 18), rank >= 1 ? tr : 0x7a7e84, { pos: [0, -L * 0.42 + y, 0], rot: [Math.PI / 2, 0, 0], outline: false, ...GT }));
    const ns = 3 + Math.min(2, rank);
    for (let i = 0; i < ns; i++) {
      const a = s * (0.5 + (i / (ns - 1)) * 1.9);
      const m = part(G.cone(0.017, 0.05 + rank * 0.012, 6), rank >= 4 ? 0xff6a2a : rank >= 1 ? tr : 0x9aa0a8, { outline: false, ...GT });
      m.position.set(Math.sin(a) * 0.1, -L * 0.42, Math.cos(a) * 0.1);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.sin(a), 0, Math.cos(a)));
      add(fore, out, m);
    }
  }
  if (rank >= 3) {
    // Шкура на плечах, как мантия, и короткий плащ-шкура за спиной
    const fc = rank >= 4 ? 0x5a1a14 : 0xf0e4cc;
    if (!wolf) for (const [y, R, l] of [[0.74, 0.17, 0.17], [0.7, 0.24, 0.2]] as const) A(part(furRing('hmantle', R, fine() ? 26 : 14, l, 0.07, { flare: 0.7, zScale: 0.9, seed: 3 }), y > 0.72 ? mul(fc, 0.9) : fc, { pos: [0, y, 0], outline: false, side: THREE.DoubleSide }));
    if (cls !== 'dwarf') {
      // Шкура зверя: неровный низ «лапами», мех прядями по краям
      const hide = part(sheet(`hidecape|${fine()}`, 22, 14, (u, v) => {
        const k = (u - 0.5) * 2;
        const a = Math.PI + k * (0.72 - v * 0.1);
        const paws = 0.16 * Math.exp(-(((Math.abs(k) - 0.85) / 0.16) ** 2)) + 0.12 * Math.exp(-((k / 0.14) ** 2));
        const y = 0.74 - v * (0.84 + paws);
        const R = 0.25 + v * 0.23 + Math.cos(k * 9) * 0.016 * v;
        return [Math.sin(a) * R * (1.1 + v * 0.1), y, Math.cos(a) * R];
      }, [2, 2]), rank >= 4 ? 0x6a1a12 : 0xc8b490, { outline: false, map: furTex(), rough: 0.95, side: THREE.DoubleSide });
      const m = hide;
      m.userData.cape = true;
      A(m);
    }
  }
  return { torso: bare ? skin : shirt, sleeve: bare ? skin : cls === 'mage' || cls === 'summoner' ? shirt : skin, metal: false, sleeveMap: bare ? undefined : clothTex(), keep: wolf };
}
