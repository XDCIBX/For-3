import * as THREE from 'three';
import { HUNT_COAT, WolfBody } from './canine';
import { DETAIL } from './detail';
import { fine } from './details';
import { draft } from './pace';
import { SHAPE, flow, releaseFlow } from './flow';
import { trailGeo, texMat } from './fxkit';
import { featherGeo } from './garments';
import { both, noise3, sculpt, sculptAhead, sketching, type Clay, type V3 } from './sculpt';
import { trailTex } from './textures';
import { toon } from './toon';

/**
 * Звери из света и огня: волки призрачной охоты и феникс мага. Это снаряды — живут секунды и летят стаей, поэтому без костей и
 * склейки: у волка заранее сняты кадры галопа (общие на всех), у птицы несколько цельных кусков с цветом в вершинах.
 */

const ss = THREE.MathUtils.smoothstep;
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _c = new THREE.Color();

/** Сколько кадров в одном скачке: 16 — около 33 в секунду. */
const FRAMES = 16;
const reels = new Map<number, THREE.BufferGeometry[]>();

function gallopReel(): THREE.BufferGeometry[] {
  const job = shootGallop();
  let r = job.next();
  while (!r.done) r = job.next();
  return r.value;
}
/** Снять галоп: ставим лепного волка в каждую позу и переносим вершины на процессоре. Цвета и порядок вершин общие. */
function* shootGallop(): Generator<void, THREE.BufferGeometry[]> {
  const key = DETAIL.level;
  const had = reels.get(key);
  if (had) return had;
  const wolf = new WolfBody(HUNT_COAT);
  wolf.group.updateMatrixWorld(true);
  const meshes: { m: THREE.Mesh; rest: THREE.Matrix4[] | null; bones: THREE.Object3D[] }[] = [];
  wolf.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.name === 'outline') return;
    const bones = (m.userData.bones as THREE.Object3D[] | undefined) ?? [];
    const skinned = bones.length > 0 && !!m.geometry.attributes.skinIndex;
    // Обратная привязка сразу с местом самой детали: вершины лежат в её осях
    meshes.push({ m, bones, rest: skinned ? bones.map((b) => b.matrixWorld.clone().invert().multiply(m.matrixWorld)) : null });
  });
  let total = 0;
  const idx: number[] = [], col: number[] = [];
  for (const { m } of meshes) {
    const g = m.geometry, n = g.attributes.position.count, cl = g.attributes.color;
    const base = (m.material as THREE.MeshStandardMaterial).color;
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(total + g.index.getX(i));
    else for (let i = 0; i < n; i++) idx.push(total + i);
    for (let i = 0; i < n; i++) {
      if (cl && g.userData.tinted) col.push(cl.getX(i), cl.getY(i), cl.getZ(i));
      else col.push(base.r, base.g, base.b);
    }
    total += n;
  }
  const color = new THREE.Float32BufferAttribute(col, 3);
  const index = new THREE.BufferAttribute(total > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1);
  const out: THREE.BufferGeometry[] = [];
  const M = new THREE.Matrix4(), S = new THREE.Matrix4();
  for (let f = 0; f < FRAMES; f++) {
    if (f % 3 === 2) yield;
    wolf.gallop((f / FRAMES) * Math.PI * 2);
    wolf.group.updateMatrixWorld(true);
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
    let q = 0;
    for (const { m, rest, bones } of meshes) {
      const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, I = g.attributes.skinIndex, W = g.attributes.skinWeight;
      const pose = rest?.map((r, i) => new THREE.Matrix4().multiplyMatrices(bones[i].matrixWorld, r));
      for (let i = 0; i < P.count; i++, q += 3) {
        let X = m.matrixWorld;
        if (pose) {
          const e = M.elements.fill(0);
          for (let k = 0; k < 4; k++) {
            const w = W.getComponent(i, k);
            if (w <= 0) continue;
            const b = S.copy(pose[I.getComponent(i, k)]).elements;
            for (let j = 0; j < 16; j++) e[j] += b[j] * w;
          }
          X = M;
        }
        _v.fromBufferAttribute(P, i).applyMatrix4(X).toArray(pos, q);
        _n.fromBufferAttribute(N, i).transformDirection(X).toArray(nor, q);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', color);
    g.setIndex(index);
    out.push(g);
  }
  reels.set(key, out);
  return out;
}

/** Один кадр галопа — для духа за спиной вожака (pathLook.ts). */
export function wolfFrame(k: number): THREE.BufferGeometry {
  if (!reels.has(DETAIL.level) && sketching()) {
    // Примерка перед лепкой: волк записывается в план, а вместо кадра — заглушка
    new WolfBody(HUNT_COAT);
    draft();
    return STUB;
  }
  return gallopReel()[k % FRAMES];
}
const STUB = new THREE.BoxGeometry(0.1, 0.1, 0.1);
STUB.setAttribute('color', new THREE.BufferAttribute(new Float32Array(24 * 3).fill(1), 3));

/** Подготовить зверя заранее, порциями между кадрами. */
export function* spectralAhead(kind: 'hunt' | 'phoenix'): Generator<void> {
  if (kind === 'phoenix') {
    yield* sculptAhead(() => releaseFlow(buildPhoenix().root));
    return;
  }
  if (reels.has(DETAIL.level)) return;
  yield* sculptAhead(() => new WolfBody(HUNT_COAT));
  yield* shootGallop();
}

/** Волк призрачной охоты: лепное тело из света, несётся галопом, за ним стелется сияние. small — маленький спутник вожака духов. */
export class GhostWolf {
  readonly g = new THREE.Group();
  private reel = gallopReel();
  private body: THREE.Mesh;
  constructor(small = false) {
    this.body = new THREE.Mesh(this.reel[0], toon(0xffffff, { vertexColors: true, emissive: 0x17a89c, emissiveIntensity: 0.55, rough: 0.5 }));
    this.g.add(this.body);
    if (small) {
      const t = new THREE.Mesh(trailGeo, texMat(trailTex(), 0x2ac8b8, 0.5, false));
      t.scale.set(0.8, 1, 2);
      t.position.set(0, 0.7, -0.3);
      this.g.add(t);
      return;
    }
    // Сияние стелется за бегущим: широкое по земле и узкое по хребту
    for (const [w, len, y, roll, op] of [[1.5, 3.6, 0.42, 0, 0.5], [1.1, 3.2, 0.75, Math.PI / 2, 0.6]]) {
      const f = flow(trailGeo, { shape: SHAPE.trail, pal: 'spirit', rep: [0.45, 0.5], flow: [0.03, -1.8], chan: [0.4, 0.25, 0, 0.35], turn: true, soft: 0.3, add: 0.5, a: 0.8, heat: 0.7, erode: 0.3, op });
      f.scale.set(w, 1, len);
      f.position.set(0, y, -0.35);
      f.rotation.z = roll;
      this.g.add(f);
    }
  }
  run(t: number) {
    this.body.geometry = this.reel[Math.floor((((t * 2.05) % 1) + 1) * FRAMES) % FRAMES];
  }
}

// ------------------------------------------------------------------ феникс

const FIRE = { white: new THREE.Color(0xfff2b0), gold: new THREE.Color(0xffc23c), amber: new THREE.Color(0xff8a1e), red: new THREE.Color(0xe83a0c), deep: new THREE.Color(0x9a1406) };
/** Цвет пламени: 0 — раскалённое, 1 — тёмно-красный кончик. */
function fire(c: THREE.Color, k: number): THREE.Color {
  const s = [FIRE.white, FIRE.gold, FIRE.amber, FIRE.red, FIRE.deep], x = Math.max(0, Math.min(3.999, k * 4)), i = Math.floor(x);
  return c.copy(s[i]).lerp(s[i + 1], x - i);
}

/** Собирает перья в одну форму с цветом в вершинах. */
class Plumage {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  /** side −1 — левое крыло: зеркальная форма, а не отрицательный масштаб. */
  constructor(private side = 1) {}
  /** at — корень, a — куда смотрит перо (0 — назад, + — наружу), pitch — кончик вверх, tone — от какого до какого цвета. */
  quill(at: V3, a: number, pitch: number, len: number, w: number, curl: number, tone: [number, number], roll = 0) {
    const src = featherGeo(len, w, curl, 5);
    const P = src.attributes.position, N = src.attributes.normal;
    const m = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(Math.cos(a), 0, Math.sin(a)),
      new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)),
      new THREE.Vector3(0, -1, 0),
    );
    // Опахало прогнуто кончиком вниз по −z — разворачиваем так, чтобы загибалось вверх
    m.multiply(new THREE.Matrix4().makeRotationX(-pitch)).multiply(new THREE.Matrix4().makeRotationY(roll));
    m.setPosition(at[0], at[1], at[2]);
    const jit = noise3(at[0] * 9 + a * 5, len * 7, at[2] * 9) * 0.12;
    const s = this.side;
    for (let i = 0; i < P.count; i += 3)
      for (const j of s > 0 ? [0, 1, 2] : [0, 2, 1]) {
        _v.fromBufferAttribute(P, i + j);
        const t = _v.y / len, rib = Math.max(0, 1 - Math.abs(_v.x) / (w * 0.22));
        fire(_c, tone[0] + (tone[1] - tone[0]) * Math.pow(Math.max(0, t), 0.8) + jit + Math.abs(_v.x / w) * 0.14 - rib * 0.14);
        _v.applyMatrix4(m);
        _n.fromBufferAttribute(N, i + j).transformDirection(m);
        this.pos.push(_v.x * s, _v.y, _v.z);
        this.nor.push(_n.x * s, _n.y, _n.z);
        this.col.push(_c.r, _c.g, _c.b);
      }
  }
  /** Готовая форма (кость крыла, туловище) со своим цветом. */
  geo(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}
const plumes = new Map<string, THREE.BufferGeometry>();
function plumage(key: string, side: number, make: (p: Plumage) => void): THREE.BufferGeometry {
  const k = `${key}|${side}|${DETAIL.level}`;
  let g = plumes.get(k);
  if (!g) {
    const p = new Plumage(side);
    make(p);
    plumes.set(k, (g = p.geo()));
  }
  return g;
}

/** Крыло у плеча: второстепенные перья и два ряда кроющих. */
const innerWing = (p: Plumage) => {
  const n = fine() ? 7 : 5;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    p.quill([0.04 + t * 0.66, -0.03 - i * 0.003, 0.02 + t * 0.08], 0.02 + t * 0.14, 0.02, 0.82 + t * 0.16, 0.1, 0.1, [0.42, 1]);
  }
  const m = fine() ? 8 : 5;
  for (let i = 0; i < m; i++) {
    const t = i / (m - 1);
    p.quill([0.02 + t * 0.7, 0.015 + (i % 2) * 0.004, 0.05 + t * 0.08], t * 0.12, 0.05, 0.5, 0.082, 0.06, [0.24, 0.72]);
  }
  if (fine()) for (let i = 0; i < 9; i++) p.quill([i * 0.09, 0.05 + (i % 2) * 0.004, 0.075 + i * 0.01], i * 0.012, 0.1, 0.27, 0.064, 0.04, [0.02, 0.42]);
};
/** Кисть крыла: маховые веером, крайние — вбок. */
const outerWing = (p: Plumage) => {
  const n = fine() ? 10 : 7;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    p.quill([0.02 + t * 0.62, -0.03 - i * 0.003, -0.02 * t], 0.18 + t * 1.12, 0.02 + t * 0.03, 1.02 + Math.sin(0.4 + t * 2.1) * 0.42, 0.098, 0.14, [0.4, 1.02]);
  }
  const m = fine() ? 9 : 6;
  for (let i = 0; i < m; i++) {
    const t = i / (m - 1);
    p.quill([0.01 + t * 0.6, 0.015 + (i % 2) * 0.004, 0.03 - t * 0.02], 0.14 + t * 1.0, 0.05, 0.56 + Math.sin(t * 2.4) * 0.12, 0.076, 0.08, [0.2, 0.7]);
  }
  if (fine()) for (let i = 0; i < 8; i++) p.quill([i * 0.083, 0.048 + (i % 2) * 0.004, 0.05 - i * 0.006], 0.1 + i * 0.1, 0.1, 0.28, 0.058, 0.05, [0.0, 0.4]);
};
/** Хвост: длинные перья веером, над ними короткие. */
const tailFan = (p: Plumage) => {
  for (let i = -3; i <= 3; i++) p.quill([i * 0.035, -Math.abs(i) * 0.012, -0.55], i * 0.13, 0.04, 2.1 - Math.abs(i) * 0.24, 0.1, 0.12, [0.3, 1]);
  for (let i = -2; i <= 2; i++) p.quill([i * 0.04, 0.035 - Math.abs(i) * 0.008, -0.45], i * 0.17, 0.08, 0.85 - Math.abs(i) * 0.08, 0.085, 0.1, [0.12, 0.66]);
};
/** Хохолок и огненный воротник на шее. */
const crest = (p: Plumage) => {
  for (let i = -2; i <= 2; i++) p.quill([i * 0.022, 0.53 - Math.abs(i) * 0.012, 0.88], i * 0.2, 0.62 - Math.abs(i) * 0.12, 0.44 - Math.abs(i) * 0.06, 0.036, 0.3, [0.1, 0.95]);
  if (!fine()) return;
  for (let i = 0; i < 7; i++) {
    const a = (i / 6 - 0.5) * 2.6;
    p.quill([Math.sin(a) * 0.11, 0.22 + Math.cos(a) * 0.11, 0.56], a * 0.28, 0.2 + Math.cos(a) * 0.25, 0.36, 0.05, 0.2, [0.12, 0.8], a * 0.5);
  }
};

const BODY = (): Clay[] => {
  const list = both([
    { a: [0, -0.03, 0.22], s: [0.235, 0.225, 0.33] },
    { a: [0, -0.02, -0.14], s: [0.19, 0.17, 0.4], k: 0.1 },
    { a: [0, 0.01, -0.4], b: [0, 0.03, -0.74], r: 0.13, r2: 0.045, k: 0.1 },
    { a: [0.17, 0.08, 0.16], s: [0.11, 0.1, 0.2], k: 0.08 },
    // Шея лебединой дугой, голова хищная
    { a: [0, 0.06, 0.42], b: [0, 0.27, 0.63], r: 0.155, r2: 0.1, k: 0.1 },
    { a: [0, 0.27, 0.63], b: [0, 0.44, 0.84], r: 0.1, r2: 0.082, k: 0.06 },
    { a: [0, 0.465, 0.9], s: [0.082, 0.084, 0.125], k: 0.04 },
    { a: [0.028, 0.512, 1.0], b: [0.076, 0.522, 0.9], r: 0.016, r2: 0.02, k: 0.02 },
    { a: [0.07, 0.482, 0.965], r: 0.024, k: 0.01, cut: true },
    { a: [0, 0.46, 1.0], b: [0, 0.447, 1.1], r: 0.046, r2: 0.03, k: 0.02 },
    { a: [0, 0.447, 1.1], b: [0, 0.372, 1.135], r: 0.028, r2: 0.005, k: 0.014 },
    { a: [0, 0.422, 0.98], b: [0, 0.402, 1.075], r: 0.026, r2: 0.008, k: 0.01 },
    // Подобранные лапы с когтями
    { a: [0.09, -0.15, 0.0], b: [0.1, -0.2, -0.3], r: 0.075, r2: 0.032, k: 0.05 },
    { a: [0.1, -0.2, -0.3], b: [0.1, -0.19, -0.52], r: 0.024, r2: 0.02, k: 0.02 },
    ...[-1, 0, 1].map((i): Clay => ({ a: [0.1, -0.19, -0.52], b: [0.1 + i * 0.045, -0.235, -0.66 + Math.abs(i) * 0.02], r: 0.018, r2: 0.005, k: 0.01 })),
  ]);
  // Язычки перьев по груди и спине стекают назад
  if (fine())
    for (let j = 0; j < 6; j++) {
      const z = 0.42 - j * 0.13, R = 0.19 + Math.sin(0.6 + j * 0.45) * 0.035;
      for (let i = 0; i < 12; i++) {
        const a = ((i + (j % 2) * 0.5) / 12) * Math.PI * 2, dx = Math.sin(a), dy = Math.cos(a);
        list.push({ a: [dx * R, -0.03 + dy * R * 0.88, z], b: [dx * (R + 0.045), -0.03 + dy * (R * 0.88 + 0.045), z - 0.15], r: 0.034, r2: 0.006, k: 0.02 });
      }
    }
  return list;
};

export interface Phoenix {
  root: THREE.Group;
  wings: { a: THREE.Group; b: THREE.Group; s: number }[];
  tails: THREE.Mesh[];
}

/** Феникс: лепное тело, крылья из двух рядов перьев, длинный хвост; с кончиков срывается пламя. */
export function buildPhoenix(): Phoenix {
  const root = new THREE.Group();
  const M = toon(0xffffff, { vertexColors: true, emissive: 0xff4a08, emissiveIntensity: 0.42, rough: 0.55 });
  const put = (p: THREE.Object3D, g: THREE.BufferGeometry) => p.add(new THREE.Mesh(g, M));
  put(root, sculpt('phoenix', BODY, {
    cell: 0.02, col: 0xffffff, ao: 0.6, reach: 0.05,
    paint: (c, x, y, z, n, open) => {
      const beak = ss(z, 1.015, 1.035), feet = ss(-z, 0.3, 0.36) * ss(-y, 0.12, 0.15);
      fire(c, 0.3 + y * 0.5 - z * 0.22 + n.y * 0.14 + noise3(x * 14, y * 14, z * 6) * 0.1 - Math.max(0, open - 0.7) * 0.6);
      c.lerp(FIRE.white, ss(z, 0.86, 0.96) * 0.35);
      c.lerp(_c.set(0x5a2008), Math.max(beak, feet) * 0.8);
      if (Math.hypot(Math.abs(x) - 0.066, y - 0.482, z - 0.965) < 0.034) c.set(0x4a0a02);
    },
  }));
  put(root, plumage('phxTail', 1, tailFan));
  put(root, plumage('phxCrest', 1, crest));
  const eye = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(EYE, eye);
    e.position.set(0.064 * s, 0.482, 0.965);
    root.add(e);
  }
  const wings: Phoenix['wings'] = [];
  for (const s of [-1, 1]) {
    const a = new THREE.Group();
    a.position.set(0.2 * s, 0.1, 0.2);
    root.add(a);
    const b = new THREE.Group();
    b.position.set(0.72 * s, 0, 0.1);
    a.add(b);
    put(a, plumage('phxIn', s, innerWing));
    put(b, plumage('phxOut', s, outerWing));
    put(a, armGeo(s, false));
    put(b, armGeo(s, true));
    // С маховых перьев срывается пламя
    for (let i = 0; i < 5; i++) {
      const f = flow(trailGeo, { shape: SHAPE.trail, pal: 'fire', rep: [0.5, 0.45], flow: [0.03, -1.6], chan: [0.55, 0.45, 0, 0], soft: 0.22, add: 0.65, a: 0.8, heat: 0.62, erode: 0.38, op: 0.75 });
      f.scale.set(0.5, 1, 1.9);
      const an = i < 1 ? 0.1 : 0.3 + (i - 1) * 0.31;
      f.position.set((i < 1 ? 0.4 : 0.12 + (i - 1) * 0.18) * s + Math.sin(an) * 0.35 * s, -0.09, -Math.cos(an) * 0.35);
      f.rotation.y = -s * an;
      (i < 1 ? a : b).add(f);
    }
    wings.push({ a, b, s });
  }
  // Ленты огня вдоль хвоста
  const tails: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const m = flow(trailGeo, { shape: SHAPE.trail, pal: i % 2 ? 'amber' : 'fire', rep: [0.4, 0.5], flow: [0.03, -1.7], chan: [0.5, 0.4, 0, 0.2], turn: true, soft: 0.22, add: 0.7, a: 0.9, heat: 0.7, erode: 0.18, op: 0.9 });
    m.scale.set(0.75, 1, 3.4 - Math.abs(i - 1) * 0.5);
    m.position.set((i - 1) * 0.16, -0.02, -1.3);
    m.rotation.y = -(i - 1) * 0.16;
    root.add(m);
    tails.push(m);
  }
  return { root, wings, tails };
}

const EYE = new THREE.SphereGeometry(0.02, 10, 8);
/** Кость крыла в пуху: сужается к концу, сверху светлее. */
function armGeo(s: number, outer: boolean): THREE.BufferGeometry {
  const L = outer ? 0.66 : 0.76;
  return sculpt(`phxArm|${s}|${outer ? 1 : 0}`, [
    { a: [0, 0.02, outer ? 0.02 : 0], b: [L * s, 0.02, outer ? -0.02 : 0.1], r: outer ? 0.062 : 0.085, r2: outer ? 0.022 : 0.062 },
    { a: [L * 0.3 * s, 0.02, 0.0], s: [L * 0.3, 0.05, 0.075], k: 0.05 },
  ], { cell: 0.022, col: 0xffffff, ao: 0.3, paint: (c, x, _y, z, n) => { fire(c, 0.24 + n.y * -0.12 + noise3(x * 20, 0, z * 20) * 0.12); } });
}

// ------------------------------------------------------------------ тень вороньего клинка

/** Двойник из тени, застывший в рывке: выпад, клинки вперёд, волосы и перья за спиной сносит ветром. Одна форма на всех. */
export const shadeGeo = (): THREE.BufferGeometry =>
  sculpt('ravenShade', () => {
    const list: Clay[] = both([
      { a: [0, 0.96, -0.02], b: [0, 1.32, 0.14], r: 0.155, r2: 0.2 },
      { a: [0, 1.36, 0.14], b: [0, 1.52, 0.22], r: 0.1, r2: 0.08, k: 0.05 },
      { a: [0, 1.68, 0.26], s: [0.19, 0.225, 0.21], k: 0.03 },
      { a: [0.27, 1.38, 0.13], s: [0.13, 0.09, 0.14], rot: [0, 0, -0.35], k: 0.05 },
      { a: [0.28, 1.34, 0.12], b: [0.43, 1.12, 0.02], r: 0.085, r2: 0.066, k: 0.04 },
      { a: [0.43, 1.12, 0.02], b: [0.47, 1.02, 0.3], r: 0.064, r2: 0.052, k: 0.03 },
      { a: [0.47, 1.02, 0.32], r: 0.066, k: 0.02 },
      // Изогнутые клинки
      { a: [0.47, 0.98, 0.2], b: [0.5, 1.08, 0.62], r: 0.024, r2: 0.034, k: 0.01 },
      { a: [0.5, 1.08, 0.62], b: [0.5, 1.26, 0.88], r: 0.034, r2: 0.026, k: 0.02 },
      { a: [0.5, 1.26, 0.88], b: [0.47, 1.5, 1.0], r: 0.026, r2: 0.004, k: 0.02 },
      { a: [0, 0.93, 0], s: [0.17, 0.11, 0.13], k: 0.05 },
    ]);
    // Выпад: правая нога впереди, левая толкается
    list.push(
      { a: [0.09, 0.9, 0.02], b: [0.13, 0.6, 0.34], r: 0.115, r2: 0.08, k: 0.05 },
      { a: [0.13, 0.6, 0.34], b: [0.13, 0.12, 0.3], r: 0.078, r2: 0.052, k: 0.03 },
      { a: [0.13, 0.07, 0.28], b: [0.13, 0.05, 0.47], r: 0.062, r2: 0.042, k: 0.03 },
      { a: [-0.09, 0.9, -0.02], b: [-0.13, 0.54, -0.24], r: 0.115, r2: 0.078, k: 0.05 },
      { a: [-0.13, 0.54, -0.24], b: [-0.13, 0.17, -0.62], r: 0.074, r2: 0.05, k: 0.03 },
      { a: [-0.13, 0.17, -0.65], b: [-0.13, 0.05, -0.52], r: 0.052, r2: 0.045, k: 0.03 },
    );
    // Волосы, полы и перья — языки, что относит назад
    for (let i = 0; i < 9; i++) {
      const u = i / 8 - 0.5;
      list.push({ a: [u * 0.3, 1.78 - Math.abs(u) * 0.35, 0.14], b: [u * 0.5, 1.6 - Math.abs(u) * 0.4 + (i % 2) * 0.08, -0.28 - (i % 3) * 0.06], r: 0.07, r2: 0.008, k: 0.03 });
    }
    for (const s of [-1, 1])
      for (let i = 0; i < 5; i++) list.push({ a: [s * 0.13, 1.36 - i * 0.05, -0.02], b: [s * (0.62 - i * 0.07), 1.44 - i * 0.2, -0.5 - i * 0.05], r: 0.05, r2: 0.008, k: 0.03 });
    for (let i = 0; i < 5; i++) list.push({ a: [(i - 2) * 0.07, 0.94, -0.08], b: [(i - 2) * 0.11, 0.5 + (i % 2) * 0.08, -0.5], r: 0.06, r2: 0.01, k: 0.03 });
    return list;
  }, {
    cell: 0.03, col: 0xffffff, ao: 0.5,
    paint: (c, x, y, z, n, open) => {
      // Темнее в середине, светлее по краям и к концам языков
      const k = Math.min(1, Math.max(0, open - 0.55) * 1.5 + Math.max(0, -z - 0.1) * 0.9 + noise3(x * 9, y * 9, z * 9) * 0.18);
      c.set(0x1c0a34).lerp(_c.set(0xb06cff), Math.max(0, k));
      if (z > 0.4 && y > 0.95) c.lerp(_c.set(0xe8d4ff), 0.7);
    },
  });
