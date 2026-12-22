import * as THREE from 'three';
import { ARENA_OBSTACLES, ARENA_RADIUS } from '@game/shared';
import { G, part, toon } from './toon';
import { ashlarTex, boardTex, clothTex, cobbleTex, plasterTex, repeated, sandTex, stoneTex, woodTex } from './textures';
import { bakeStaticSteps } from './bake';
import { finishStage, makeSun, skyTexture, type Stage } from './env';
import { arcWallGeo, archRing, halfDisc, shadeHex, wbox } from './architecture';
import { blade, lathe, plate } from './forge';
import { DETAIL } from './detail';
import { fine } from './details';
import type { Particles } from './particles';

/**
 * Арена дуэлей — колизей: песок с утоптанными краями и следами, мощёный центр с бронзовой эмблемой и дорожки
 * к четырём каннелированным колоннам с жаровнями; подиум из тёсаного камня с пилястрами, щитами, факелами и
 * знамёнами; двое парадных ворот с решётками; ступенчатые трибуны с проходами, аркада снаружи, мачты с
 * навесами-парусами; императорская ложа; толпа, которая вскакивает и машет руками.
 * Всё статичное склеивается в несколько отрисовок (массив текстур), огонь — три инстансных меша на всю арену.
 */

const R = ARENA_RADIUS;
/** Подиум: внутренний/внешний радиус и высота. */
const W0 = R + 0.45;
const W1 = R + 1.4;
const WH = 2.6;
/** Трибуны: ряды над подиумом. */
const TIERS = 6;
const STEP = 1.1;
const RISE = 0.55;
const T0 = W1;
const TY = WH + 0.25;
const OUT = T0 + TIERS * STEP;
/** Полуширина ворот по углу (на радиусе стены) и ложи. */
const GATE_HW = 1.75;
const GATES = [0, Math.PI];
const LOGGIA = -Math.PI / 2;
const AISLES = 12;

const MARBLE = 0xe4ddd0;
const BRONZE = 0xc8a24a;
const STONE = 0xb8ab98;
const STONE_DK = 0x948876;
const IRON = 0x3a3a42;
const PURPLE = 0x5a2a6a;

const P = (a: number, r: number, y = 0): [number, number, number] => [Math.cos(a) * r, y, Math.sin(a) * r];
/** Поворот, при котором локальная +z смотрит в центр арены. */
const face = (a: number) => -a - Math.PI / 2;
const nearGate = (a: number, r: number, hw = GATE_HW) => GATES.some((g) => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) * r < hw);
const angDist = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Каннелированный ствол колонны с энтазисом (лёгкой выпуклостью посередине). */
const colCache = new Map<string, THREE.BufferGeometry>();
function flutedShaft(r: number, h: number, flutes: number): THREE.BufferGeometry {
  const key = `${DETAIL.level}|${r}|${h}|${flutes}`;
  let g = colCache.get(key);
  if (g) return g;
  const n = flutes * (DETAIL.level >= 2 ? 4 : 2);
  g = new THREE.CylinderGeometry(r, r, h, n, 6, true);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const y = p.getY(i);
    const a = Math.atan2(z, x);
    const v = (y + h / 2) / h;
    const flute = 1 - 0.07 * Math.pow(Math.max(0, Math.cos(a * flutes)), 0.6);
    const k = flute * (1 + 0.035 * Math.sin(v * Math.PI) - 0.06 * v);
    p.setXYZ(i, Math.cos(a) * r * k, y, Math.sin(a) * r * k);
  }
  g.computeVertexNormals();
  colCache.set(key, g);
  return g;
}

/** Огонь всей арены: три инстансных меша (внешний, средний, ядро) — 3 отрисовки на все жаровни и факелы. */
class FireField {
  readonly meshes: THREE.InstancedMesh[] = [];
  private spots: { x: number; y: number; z: number; s: number; ph: number }[] = [];
  private t = 0;
  constructor(spots: { x: number; y: number; z: number; s: number }[]) {
    this.spots = spots.map((s) => ({ ...s, ph: Math.random() * 10 }));
    const layers: [number, number, number, number][] = [
      [0xff4a10, 0.3, 0.95, 0.75],
      [0xff9a1a, 0.21, 0.7, 0.85],
      [0xffe680, 0.12, 0.42, 0.95],
    ];
    for (const [c, r, h, op] of layers) {
      const geo = new THREE.ConeGeometry(r, h, 7).translate(0, h / 2, 0);
      const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending }), this.spots.length * 2);
      m.frustumCulled = false;
      this.meshes.push(m);
    }
    this.update(0);
  }
  update(dt: number) {
    this.t += dt;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    this.meshes.forEach((mesh, li) => {
      this.spots.forEach((s, i) => {
        // Два языка пламени на огонь: основной и боковой, каждый со своим мерцанием
        for (let j = 0; j < 2; j++) {
          const tt = this.t * (8 + li * 2.3 + j * 1.7) + s.ph + j * 2.1;
          const f = 1 + Math.sin(tt) * 0.16 + Math.sin(tt * 2.7 + 1) * 0.08;
          const k = s.s * (j ? 0.7 : 1) * (1 - li * 0.05);
          const off = j ? 0.09 * s.s : 0;
          v.set(s.x + Math.cos(tt * 0.3 + i) * off, s.y, s.z + Math.sin(tt * 0.3 + i) * off);
          e.set(Math.sin(tt * 0.7) * 0.12, tt * 0.2, Math.cos(tt * 0.6) * 0.12);
          q.setFromEuler(e);
          sc.set(k * (1.05 - (f - 1) * 0.5), k * f, k * (1.05 - (f - 1) * 0.5));
          m.compose(v, q, sc);
          mesh.setMatrixAt(i * 2 + j, m);
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
  pick(): { x: number; y: number; z: number; s: number } | undefined {
    return this.spots[(Math.random() * this.spots.length) | 0];
  }
}

/** Толпа: туловище, голова, волосы или шапка, руки — четыре инстансных меша. */
interface Fan {
  x: number;
  y: number;
  z: number;
  rot: number;
  ph: number;
  /** Темперамент: как охотно вскакивает и машет. */
  zeal: number;
  scale: number;
}

export class ArenaStage implements Stage {
  readonly name = 'arena';
  readonly scene = new THREE.Scene();
  sun!: THREE.DirectionalLight;
  shadowsDirty = true;
  private body!: THREE.InstancedMesh;
  private heads!: THREE.InstancedMesh;
  private hair!: THREE.InstancedMesh;
  private arms!: THREE.InstancedMesh;
  private fans: Fan[] = [];
  private fire!: FireField;
  private t = 0;
  private emitT = 0;
  private crowdT = 0;
  excitement = 0;

  /** Стройка по частям (см. Stage.building). */
  building: Generator<void> | null;

  constructor(lazy = false) {
    this.building = this.build();
    if (!lazy) finishStage(this);
  }

  private *build(): Generator<void> {
    const s = this.scene;
    s.background = skyTexture('#9a6a58', '#d8a888', '#f0dcc4');
    s.add(new THREE.HemisphereLight(0xffe6c8, 0x7a5a3a, 0.4));
    this.sun = makeSun(2.4, 0xffd4a8, [-20, 34, 14], 30, 2048);
    s.add(this.sun, this.sun.target);

    const st = new THREE.Group();
    s.add(st);
    const fires: { x: number; y: number; z: number; s: number }[] = [];
    const ash = ashlarTex();

    this.buildFloor(s);
    yield;
    this.buildCenter(st);
    this.buildColumns(st, fires);
    yield;
    this.buildPodium(st, fires, ash);
    yield;
    for (const a of GATES) this.buildGate(st, a, fires, ash);
    yield;
    this.buildStands(st, ash);
    yield;
    this.buildLoggia(st, ash);
    this.buildScatter(st);
    yield;

    yield* bakeStaticSteps(st, 9, true);
    this.fire = new FireField(fires);
    for (const m of this.fire.meshes) s.add(m);

    const crowd = this.buildCrowd();
    this.body = crowd.body;
    this.heads = crowd.heads;
    this.hair = crowd.hair;
    this.arms = crowd.arms;
    s.add(this.body, this.heads, this.hair, this.arms);
    this.updateCrowd();
  }

  // ------------------------------------------------------------------ пол

  /** Песок одной сеткой: светлый разровненный центр, утоптанные края и дорожки, тёмные пятна. */
  private buildFloor(s: THREE.Scene) {
    const rings = DETAIL.level >= 2 ? 30 : 18;
    const segs = DETAIL.level >= 2 ? 120 : 72;
    const rad = R + 0.5;
    const pos: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const stains = [[-3.8, 4.2, 1.3], [5.2, -2.6, 1.0], [-7.5, -3.4, 1.6], [2.4, 7.6, 1.1], [8.6, 4.1, 0.9], [-2.0, -8.4, 1.2]];
    const shade = (x: number, z: number) => {
      const r = Math.hypot(x, z);
      let f = 0.95 + 0.05 * Math.sin(x * 0.7 + Math.sin(z * 0.5) * 2) * Math.cos(z * 0.8 - x * 0.2) + 0.03 * Math.sin(x * 2.3 + z * 1.9);
      // Разровненные граблями дуги
      f += 0.025 * Math.sin(r * 3.2) * (r > 3 && r < R - 2 ? 1 : 0);
      // Утоптанный край у стены и тень подиума
      if (r > R - 2.2) f *= 1 - 0.24 * Math.min(1, (r - (R - 2.2)) / 2.4);
      // Тропы бойцов от ворот к центру
      const lane = Math.max(0, 1 - Math.abs(z) / 1.6) * Math.min(1, Math.abs(x) / 3);
      f *= 1 - 0.07 * lane;
      let red = 1;
      for (const [sx, sz, sr] of stains) {
        const d = Math.hypot(x - sx, z - sz) / sr;
        if (d < 1) {
          const k = (1 - d * d) * 0.12;
          f *= 1 - k;
          red += k * 0.4;
        }
      }
      return [f * red * 1.0, f, f * (1 - (red - 1) * 0.6)];
    };
    pos.push(0, 0, 0);
    col.push(...shade(0, 0));
    uv.push(0, 0);
    for (let i = 1; i <= rings; i++) {
      const r = (rad * i) / rings;
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        pos.push(x, 0, z);
        col.push(...shade(x, z));
        uv.push(x / 4.2, z / 4.2);
      }
    }
    for (let j = 0; j < segs; j++) idx.push(0, 1 + ((j + 1) % segs), 1 + j);
    for (let i = 1; i < rings; i++) {
      const b0 = 1 + (i - 1) * segs;
      const b1 = 1 + i * segs;
      for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs;
        idx.push(b0 + j, b0 + j1, b1 + j, b0 + j1, b1 + j1, b1 + j);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const tex = repeated(sandTex(), 1, 1);
    const floorMat = toon(0xd2b086, { map: tex, vertexColors: true }).clone();
    if (fine()) {
      // Песок вблизи: дуги от граблей, мелкая рябь, пятна влажного и сухого песка
      floorMat.onBeforeCompile = (sh) => {
        sh.vertexShader = 'varying vec2 vSXZ;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSXZ = position.xz;');
        sh.fragmentShader =
          `varying vec2 vSXZ;
          float sHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float sNoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(mix(sHash(i), sHash(i + vec2(1, 0)), u.x), mix(sHash(i + vec2(0, 1)), sHash(i + vec2(1, 1)), u.x), u.y); }
          ` +
          sh.fragmentShader.replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            {
              float rr = length(vSXZ);
              float macro = sNoise(vSXZ * 0.18) * 0.6 + sNoise(vSXZ * 0.53 + 3.1) * 0.4;
              diffuseColor.rgb *= 0.9 + 0.18 * macro;
              // Дуги граблей по кругу, рваные шумом; местами затоптаны
              float rake = sin(rr * 11.0 + sNoise(vSXZ * 0.7) * 2.5) * 0.5 + 0.5;
              float keep = smoothstep(0.45, 0.75, sNoise(vSXZ * 0.12 + 7.0));
              diffuseColor.rgb *= 1.0 - rake * 0.06 * keep;
              // Мелкая рябь
              diffuseColor.rgb *= 0.97 + 0.03 * sin(vSXZ.x * 7.0 + sNoise(vSXZ * 2.0) * 4.0);
            }`,
          );
      };
      floorMat.customProgramCacheKey = () => 'arena-sand';
    }
    const floor = new THREE.Mesh(g, floorMat);
    floor.receiveShadow = true;
    floor.userData.dynamic = true;
    s.add(floor);
    // Земля за стенами (видна в щели ворот)
    const outer = new THREE.Mesh(new THREE.RingGeometry(rad - 0.1, OUT + 8, 48).rotateX(-Math.PI / 2), toon(0x8a7458));
    outer.position.y = -0.02;
    outer.userData.dynamic = true;
    s.add(outer);
  }

  /** Мощёный круг с мозаикой, бронзовая эмблема со скрещёнными мечами и венком, дорожки к колоннам. */
  private buildCenter(g: THREE.Group) {
    const cob = cobbleTex();
    const stone = stoneTex();
    const DR = 2.5;
    // Ступень-диск и бордюр
    g.add(part(lathe('arenaDais', [[0, 0.07], [DR - 0.12, 0.07], [DR, 0.03], [DR + 0.06, 0]], 48), 0xcfc4b2, { map: stone, outline: false }));
    g.add(part(G.torus(DR - 0.05, 0.05, Math.PI * 2, 5, 64), 0xa8987e, { pos: [0, 0.06, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
    // Мозаичное кольцо: чередующиеся плитки охры, терракоты и тёмного камня
    const tiles = DETAIL.level >= 2 ? 36 : 24;
    const tcols = [0xb4583a, 0xd8b070, 0x5a4a44];
    for (let ring = 0; ring < 2; ring++) {
      const rr = 1.95 - ring * 0.32;
      const n = tiles - ring * 8;
      for (let i = 0; i < n; i++) {
        const a = ((i + ring * 0.5) / n) * Math.PI * 2;
        const w = ((Math.PI * 2 * rr) / n) * 0.86;
        g.add(part(G.box(w, 0.03, 0.26), tcols[(i + ring) % 3], { pos: P(a, rr, 0.08), rot: [0, -a + Math.PI / 2, 0], outline: false }));
      }
    }
    // Бронзовые кольца
    for (const [rr, t] of [[2.22, 0.035], [1.42, 0.03], [1.12, 0.025]] as const) {
      g.add(part(G.torus(rr, t, Math.PI * 2, 4, 64), BRONZE, { pos: [0, 0.08, 0], rot: [Math.PI / 2, 0, 0], metal: 0.85, rough: 0.35, outline: false }));
    }
    // Тёмный круг под эмблемой
    g.add(part(G.cyl(1.1, 1.1, 0.02, 48), 0x3a302c, { pos: [0, 0.075, 0], map: stone, outline: false }));
    // Скрещённые мечи
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      const sw = new THREE.Group();
      sw.add(part(blade(1.3, 0.2, 0.03, { taper: 0.6 }), 0xd8c070, { pos: [0, -0.35, 0], metal: 0.9, rough: 0.3, outline: false }));
      sw.add(part(G.box(0.5, 0.06, 0.05), BRONZE, { pos: [0, -0.38, 0], metal: 0.85, outline: false }));
      sw.add(part(G.cyl(0.035, 0.035, 0.32, 6), 0x6a4024, { pos: [0, -0.58, 0], outline: false }));
      sw.add(part(G.sphere(0.06, 8, 6), BRONZE, { pos: [0, -0.77, 0], metal: 0.85, outline: false }));
      sw.rotation.set(-Math.PI / 2, 0, a);
      sw.position.y = 0.1;
      g.add(sw);
    }
    // Круглый щит в перекрестье
    g.add(part(G.cyl(0.32, 0.34, 0.06, 24), 0x8a2a22, { pos: [0, 0.11, 0], outline: false }));
    g.add(part(G.torus(0.33, 0.03, Math.PI * 2, 4, 24), BRONZE, { pos: [0, 0.14, 0], rot: [Math.PI / 2, 0, 0], metal: 0.85, outline: false }));
    g.add(part(G.halfSphere(0.1), BRONZE, { pos: [0, 0.13, 0], scale: [1, 0.5, 1], metal: 0.9, outline: false }));
    // Лавровый венок
    if (fine()) {
      const lv = 30;
      for (let i = 0; i < lv; i++) {
        const a = (i / lv) * Math.PI * 2;
        if (Math.abs(Math.sin(a)) > 0.97) continue;
        for (const sd of [-1, 1]) {
          g.add(part(G.sphere(0.07, 6, 4), 0x8a8a3a, { pos: P(a, 1.27 + sd * 0.06, 0.085), rot: [0, -a + sd * 0.6, 0], scale: [0.45, 0.25, 1.1], metal: 0.5, outline: false }));
        }
      }
    }
    // Мощёные дорожки к колоннам и плиты под ними
    for (const o of ARENA_OBSTACLES) {
      const a = Math.atan2(o.z, o.x);
      const d = Math.hypot(o.x, o.z);
      const len = d - DR - 1.2;
      const mid = DR + len / 2;
      g.add(part(wbox(1.0, 0.04, len, 1.6), 0xb8ad9c, { pos: P(a, mid, 0.02), rot: [0, -a + Math.PI / 2, 0], map: cob, outline: false }));
      for (const sd of [-1, 1]) {
        const off = [Math.cos(a + Math.PI / 2) * 0.55 * sd, Math.sin(a + Math.PI / 2) * 0.55 * sd];
        g.add(part(wbox(0.1, 0.06, len, 1), 0x8a7e6c, { pos: [Math.cos(a) * mid + off[0], 0.03, Math.sin(a) * mid + off[1]], rot: [0, -a + Math.PI / 2, 0], map: stone, outline: false }));
      }
      g.add(part(lathe('colPad', [[0, 0.05], [1.45, 0.05], [1.55, 0]], 32), 0xb8ad9c, { pos: [o.x, 0, o.z], map: cob, outline: false }));
    }
  }

  // ------------------------------------------------------------------ колонны

  private buildColumns(g: THREE.Group, fires: { x: number; y: number; z: number; s: number }[]) {
    const stone = stoneTex();
    for (const o of ARENA_OBSTACLES) {
      const c = new THREE.Group();
      // Двухступенчатый цоколь, база с валиками, каннелированный ствол, капитель, абака
      c.add(part(wbox(1.75, 0.28, 1.75, 1.2), STONE_DK, { pos: [0, 0.14, 0], map: stone }));
      c.add(part(wbox(1.5, 0.24, 1.5, 1.2), STONE, { pos: [0, 0.4, 0], map: stone }));
      c.add(part(lathe('colBase', [[0, 0.52], [0.78, 0.52], [0.8, 0.6], [0.74, 0.66], [0.66, 0.7], [0.7, 0.76], [0.64, 0.82], [0, 0.82]], 24), MARBLE, { map: stone, outline: false }));
      const sh = part(flutedShaft(0.6, 2.1, 16), MARBLE, { pos: [0, 0.82 + 1.05, 0], map: plasterTex() });
      c.add(sh);
      // Бронзовый пояс и цепь-гирлянда
      c.add(part(G.torus(0.6, 0.04, Math.PI * 2, 5, 24), BRONZE, { pos: [0, 1.5, 0], rot: [Math.PI / 2, 0, 0], metal: 0.85, rough: 0.35, outline: false }));
      c.add(part(lathe('colCap', [[0, 2.9], [0.55, 2.9], [0.62, 2.96], [0.74, 3.06], [0.8, 3.12], [0, 3.12]], 24), MARBLE, { map: stone, outline: false }));
      c.add(part(wbox(1.7, 0.2, 1.7, 1.2), STONE, { pos: [0, 3.22, 0], map: stone }));
      // Жаровня: бронзовая чаша на ножках с углями
      c.add(part(G.cyl(0.22, 0.32, 0.18, 12), IRON, { pos: [0, 3.41, 0], metal: 0.6, outline: false }));
      c.add(part(lathe('brazier', [[0.12, 0], [0.5, 0.12], [0.66, 0.34], [0.7, 0.4], [0.62, 0.4], [0.48, 0.2], [0.12, 0.1]], 20), BRONZE, { pos: [0, 3.5, 0], metal: 0.85, rough: 0.4, outline: false }));
      for (let i = 0; i < 8; i++) c.add(part(G.cone(0.05, 0.14, 5), BRONZE, { pos: [Math.cos(i * 0.785) * 0.69, 3.95, Math.sin(i * 0.785) * 0.69], metal: 0.85, outline: false }));
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4;
        const r = (i % 3) * 0.14;
        c.add(part(G.dodeca(0.12), i % 2 ? 0x2a1a14 : 0x7a2a10, { pos: [Math.cos(a) * r, 3.78, Math.sin(a) * r], rot: [a, a * 0.7, 0], emissive: i % 2 ? 0 : 0xff5a10, emissiveIntensity: i % 2 ? 0 : 0.9, outline: false }));
      }
      // Свисающие с абаки знамёна на кольцах (с двух сторон, к центру и от него)
      const a0 = Math.atan2(o.z, o.x);
      const cols = [0x8a2a22, 0x2a4a7a];
      for (const sd of [0, 1]) {
        const fa = sd ? 0 : Math.PI;
        const bn = new THREE.Group();
        bn.add(part(G.box(0.62, 1.1, 0.03), cols[sd], { pos: [0, -0.55, 0], map: clothTex(), outline: false }));
        bn.add(part(plate('bannerTail', [[-0.31, 0], [0.31, 0], [0.31, -0.18], [0, -0.05], [-0.31, -0.18]], 0.03, 0.005), cols[sd], { pos: [0, -1.1, -0.015], map: clothTex(), outline: false }));
        bn.add(part(G.cyl(0.025, 0.025, 0.74, 6), BRONZE, { pos: [0, 0, 0], rot: [0, 0, Math.PI / 2], metal: 0.85, outline: false }));
        bn.add(part(plate('bannerEm', [[0, 0.16], [0.13, 0.04], [0.1, -0.14], [-0.1, -0.14], [-0.13, 0.04]], 0.02, 0.004), 0xffd060, { pos: [0, -0.5, 0.02], metal: 0.6, outline: false }));
        bn.position.set(0, 3.1, 0.86);
        const holder = new THREE.Group();
        holder.add(bn);
        holder.rotation.y = fa;
        c.add(holder);
      }
      c.rotation.y = face(a0);
      c.position.set(o.x, 0, o.z);
      for (const m of c.children) m.castShadow = true;
      g.add(c);
      fires.push({ x: o.x, y: 3.72, z: o.z, s: 1.05 });
    }
  }

  // ------------------------------------------------------------------ подиум

  private buildPodium(g: THREE.Group, fires: { x: number; y: number; z: number; s: number }[], ash: THREE.Texture) {
    const stone = stoneTex();
    const gw = GATE_HW / W0 + 0.02;
    const arcs: [number, number][] = [[gw, Math.PI - gw], [Math.PI + gw, Math.PI * 2 - gw]];
    for (const [a0, a1] of arcs) {
      // Бордюр у песка, цоколь, кладка, мраморный карниз, парапет
      g.add(part(arcWallGeo(R + 0.05, W0, 0.16, a0, a1, 1.2), STONE_DK, { map: stone, outline: false }));
      g.add(part(arcWallGeo(W0 - 0.12, W1, 0.5, a0, a1, 3.2), shadeHex(STONE, 0.82), { map: ash, outline: false }));
      const wall = part(arcWallGeo(W0, W1, WH, a0, a1, 3.2), STONE, { map: ash, outline: false });
      wall.castShadow = wall.receiveShadow = true;
      g.add(wall);
      g.add(part(arcWallGeo(W0 - 0.18, W1 + 0.05, 0.18, a0, a1, 1.6, WH), MARBLE, { map: stone, outline: false }));
      g.add(part(arcWallGeo(W0 - 0.08, W0 + 0.2, 0.55, a0, a1, 1.6, WH + 0.18), shadeHex(MARBLE, 0.92), { map: stone, outline: false }));
      g.add(part(arcWallGeo(W0 - 0.12, W0 + 0.24, 0.08, a0, a1, 1.6, WH + 0.73), MARBLE, { map: stone, outline: false }));
      // Пояс-фриз из тёмного камня
      g.add(part(arcWallGeo(W0 - 0.04, W0, 0.22, a0, a1, 1.6, WH - 0.55), 0x8a5a44, { map: stone, outline: false }));
    }
    // Пилястры и между ними — ниши, щиты, факелы, знамёна
    const n = 32;
    const step = (Math.PI * 2) / n;
    const shieldCols = [0x8a2a22, 0x2a4a7a, 0x2a6a3a, 0x9a7a2a];
    let k = 0;
    for (let i = 0; i < n; i++) {
      const a = i * step + step / 2;
      if (nearGate(a, W0, GATE_HW + 0.5)) continue;
      // Пилястра
      g.add(part(wbox(0.42, WH - 0.5, 0.16, 1.6), shadeHex(STONE, 1.06), { pos: P(a, W0 - 0.07, 0.5 + (WH - 0.5) / 2), rot: [0, face(a), 0], map: ash, outline: false }));
      g.add(part(wbox(0.54, 0.14, 0.24, 1), MARBLE, { pos: P(a, W0 - 0.1, WH - 0.1), rot: [0, face(a), 0], map: stone, outline: false }));
      // Середина пролёта
      const m = a + step / 2;
      if (nearGate(m, W0, GATE_HW + 0.8) || angDist(m, LOGGIA) * W0 < 2.4) continue;
      const kind = k++ % 4;
      const rot: [number, number, number] = [0, face(m), 0];
      if (kind === 0 || kind === 2) {
        // Ниша-арка с тёмной глубиной
        g.add(part(wbox(0.9, 1.1, 0.05), 0x2a221e, { pos: P(m, W0 - 0.005, 0.75 + 0.55), rot, outline: false }));
        const arch = new THREE.Group();
        arch.add(part(halfDisc(0.45, 0.05), 0x2a221e, { pos: [0, 1.85, 0], outline: false }));
        arch.add(part(archRing(0.5, 0.07), MARBLE, { pos: [0, 1.85, 0.03], map: stone, outline: false }));
        for (const sd of [-1, 1]) arch.add(part(wbox(0.12, 1.1, 0.1, 1), MARBLE, { pos: [sd * 0.5, 1.3, 0.03], map: stone, outline: false }));
        arch.add(part(wbox(1.1, 0.1, 0.16, 1), MARBLE, { pos: [0, 0.72, 0.05], map: stone, outline: false }));
        arch.position.set(...P(m, W0 - 0.01));
        arch.rotation.y = face(m);
        g.add(arch);
        if (kind === 0) {
          // Каменная ваза в нише
          g.add(part(lathe('urn', [[0, 0], [0.14, 0], [0.1, 0.06], [0.2, 0.22], [0.18, 0.38], [0.12, 0.46], [0.16, 0.5], [0, 0.5]], 12), 0x9a6a48, { pos: P(m, W0 - 0.2, 0.78), outline: false }));
        } else {
          // Факел в кольце
          g.add(part(G.cyl(0.05, 0.035, 0.5, 6), 0x5a3a22, { pos: P(m, W0 - 0.28, 1.55), rot: [0, face(m), 0], map: woodTex(), outline: false }));
          g.add(part(G.torus(0.07, 0.015, Math.PI * 2, 4, 10), IRON, { pos: P(m, W0 - 0.18, 1.5), rot: [Math.PI / 2, 0, 0], metal: 0.7, outline: false }));
          g.add(part(G.cyl(0.08, 0.05, 0.12, 8), IRON, { pos: P(m, W0 - 0.28, 1.84), metal: 0.7, outline: false }));
          const fp = P(m, W0 - 0.28, 1.88);
          fires.push({ x: fp[0], y: fp[1], z: fp[2], s: 0.5 });
        }
      } else if (kind === 1) {
        // Круглый щит со скрещёнными копьями
        const sh = new THREE.Group();
        for (const sd of [-1, 1]) {
          sh.add(part(G.cyl(0.025, 0.025, 1.9, 6), 0x6a4a2a, { rot: [0, 0, sd * 0.7], map: woodTex(), outline: false }));
          sh.add(part(G.cone(0.06, 0.22, 6), 0xb8c2cc, { pos: [-Math.sin(sd * 0.7) * 0.95, Math.cos(sd * 0.7) * 0.95, 0], rot: [0, 0, sd * 0.7], metal: 0.85, outline: false }));
        }
        sh.add(part(G.cyl(0.42, 0.42, 0.06, 24), shieldCols[(i >> 1) % 4], { pos: [0, 0, 0.05], rot: [Math.PI / 2, 0, 0], map: boardTex(), outline: false }));
        sh.add(part(G.torus(0.42, 0.035, Math.PI * 2, 4, 24), BRONZE, { pos: [0, 0, 0.08], metal: 0.85, outline: false }));
        sh.add(part(G.halfSphere(0.12), BRONZE, { pos: [0, 0, 0.08], rot: [Math.PI / 2, 0, 0], metal: 0.9, outline: false }));
        for (let j = 0; j < 4; j++) sh.add(part(G.box(0.05, 0.34, 0.02), BRONZE, { pos: [Math.cos(j * 1.571) * 0.25, Math.sin(j * 1.571) * 0.25, 0.09], rot: [0, 0, j * 1.571], metal: 0.85, outline: false }));
        sh.position.set(...P(m, W0 - 0.05, 1.45));
        sh.rotation.y = face(m);
        g.add(sh);
      } else {
        // Знамя с бахромой с карниза
        const col = shieldCols[(i >> 2) % 4];
        const bn = new THREE.Group();
        bn.add(part(G.cyl(0.03, 0.03, 1.0, 6), BRONZE, { pos: [0, 0, 0.06], rot: [0, 0, Math.PI / 2], metal: 0.85, outline: false }));
        for (const sd of [-1, 1]) bn.add(part(G.sphere(0.05, 8, 6), BRONZE, { pos: [sd * 0.52, 0, 0.06], metal: 0.85, outline: false }));
        bn.add(part(G.box(0.84, 1.5, 0.025), col, { pos: [0, -0.78, 0.04], map: clothTex(), outline: false }));
        bn.add(part(plate('wallBannerTail', [[-0.42, 0], [0.42, 0], [0, -0.3]], 0.025, 0.004), col, { pos: [0, -1.53, 0.03], map: clothTex(), outline: false }));
        bn.add(part(G.box(0.84, 0.06, 0.03), 0xe0c060, { pos: [0, -0.08, 0.06], outline: false }));
        bn.add(part(plate('wallBannerEm', [[0, 0.2], [0.17, 0.03], [0.12, -0.18], [-0.12, -0.18], [-0.17, 0.03]], 0.02, 0.004), 0xffd060, { pos: [0, -0.7, 0.06], metal: 0.6, outline: false }));
        bn.position.set(...P(m, W0 - 0.02, WH - 0.05));
        bn.rotation.y = face(m);
        g.add(bn);
      }
    }
  }

  // ------------------------------------------------------------------ ворота

  private buildGate(g: THREE.Group, a: number, fires: { x: number; y: number; z: number; s: number }[], ash: THREE.Texture) {
    const stone = stoneTex();
    const gt = new THREE.Group();
    const OW = 3.2;
    const OH = 2.5;
    const AR = OW / 2;
    // Глубокий тёмный проход
    gt.add(part(G.box(OW + 0.1, OH + AR + 0.1, 0.1), 0x15110e, { pos: [0, (OH + AR) / 2, -2.2], outline: false }));
    for (const sd of [-1, 1]) gt.add(part(wbox(0.12, OH + AR, 2.6, 3.2), shadeHex(STONE, 0.55), { pos: [sd * (OW / 2 + 0.06), (OH + AR) / 2, -0.9], map: ash, outline: false }));
    gt.add(part(G.box(OW + 0.3, 0.12, 2.6), 0x2a221e, { pos: [0, OH + AR, -0.9], outline: false }));
    // Пилоны
    for (const sd of [-1, 1]) {
      const px = sd * (OW / 2 + 0.75);
      gt.add(part(wbox(1.5, 0.5, 1.9, 3.2), shadeHex(STONE, 0.82), { pos: [px, 0.25, -0.35], map: ash }));
      gt.add(part(wbox(1.4, OH + AR + 1.3, 1.8, 3.2), STONE, { pos: [px, (OH + AR + 1.3) / 2, -0.35], map: ash }));
      // Полуколонна на пилоне
      gt.add(part(flutedShaft(0.24, OH + 0.5, 10), MARBLE, { pos: [px, 0.5 + (OH + 0.5) / 2, 0.6], map: plasterTex() }));
      gt.add(part(wbox(0.62, 0.16, 0.5, 1), MARBLE, { pos: [px, OH + 1.08, 0.58], map: stone }));
      gt.add(part(wbox(0.62, 0.16, 0.5, 1), MARBLE, { pos: [px, 0.58, 0.58], map: stone }));
    }
    // Арка: клинчатые камни и замковый камень с эмблемой
    const vn = 9;
    for (let i = 0; i < vn; i++) {
      const t = ((i + 0.5) / vn) * Math.PI;
      gt.add(part(wbox(0.34, 0.5, 0.9, 1), i === (vn >> 1) ? MARBLE : shadeHex(STONE, 1.08), { pos: [Math.cos(t) * (AR + 0.22), OH + Math.sin(t) * (AR + 0.22), 0.35], rot: [0, 0, t - Math.PI / 2], map: stone, outline: false }));
    }
    gt.add(part(plate('gateKey', [[0, 0.3], [0.24, 0.12], [0.2, -0.24], [-0.2, -0.24], [-0.24, 0.12]], 0.06, 0.01), BRONZE, { pos: [0, OH + AR + 0.25, 0.82], metal: 0.85, rough: 0.35, outline: false }));
    // Тело над аркой, аттик с карнизом и надписью-плитой
    const top = OH + AR + 0.45;
    gt.add(part(wbox(OW + 0.2, 0.9, 1.8, 3.2), STONE, { pos: [0, top - 0.1, -0.35], map: ash }));
    for (const sd of [-1, 1]) gt.add(part(wbox(0.9, 1.0, 0.8, 3.2), STONE, { pos: [sd * (OW / 2 - 0.05), OH + AR - 0.4, 0.15], map: ash, outline: false }));
    gt.add(part(wbox(OW + 3.3, 0.22, 2.1, 1.6), MARBLE, { pos: [0, top + 0.45, -0.3], map: stone }));
    gt.add(part(wbox(OW + 2.9, 1.0, 1.8, 3.2), shadeHex(STONE, 0.95), { pos: [0, top + 1.06, -0.35], map: ash }));
    gt.add(part(wbox(2.6, 0.56, 0.06, 1), 0x7a3a2a, { pos: [0, top + 1.06, 0.58], map: stone, outline: false }));
    for (let i = 0; i < 5; i++) gt.add(part(G.box(0.22, 0.06, 0.02), 0xe0c060, { pos: [-0.9 + i * 0.45, top + 1.06, 0.62], metal: 0.7, outline: false }));
    gt.add(part(wbox(OW + 3.3, 0.18, 2.1, 1.6), MARBLE, { pos: [0, top + 1.64, -0.3], map: stone }));
    // Бронзовая квадрига-заменитель: орёл-эмблема на щите и два щита с копьями
    gt.add(part(G.cyl(0.5, 0.5, 0.08, 24), 0x8a2a22, { pos: [0, top + 2.24, -0.2], rot: [Math.PI / 2, 0, 0], map: boardTex(), outline: false }));
    gt.add(part(G.torus(0.5, 0.05, Math.PI * 2, 4, 24), BRONZE, { pos: [0, top + 2.24, -0.15], metal: 0.85, outline: false }));
    gt.add(part(plate('eagle', [[0, 0.32], [0.08, 0.12], [0.42, 0.22], [0.3, 0.02], [0.12, -0.04], [0.1, -0.3], [-0.1, -0.3], [-0.12, -0.04], [-0.3, 0.02], [-0.42, 0.22], [-0.08, 0.12]], 0.05, 0.01), 0xffd060, { pos: [0, top + 2.24, -0.13], metal: 0.85, rough: 0.3, outline: false }));
    // На аттике — постаменты с бронзовыми крылатыми статуями и флагштоки
    for (const sd of [-1, 1]) {
      const sx = sd * (OW / 2 + 0.75);
      gt.add(part(wbox(0.8, 0.5, 0.8, 1), MARBLE, { pos: [sx, top + 1.98, -0.3], map: stone }));
      const fig = new THREE.Group();
      fig.add(part(lathe('victoryBody', [[0, 0], [0.26, 0], [0.2, 0.3], [0.16, 0.7], [0.2, 0.95], [0.12, 1.05], [0, 1.08]], 12), 0xb08a3a, { metal: 0.85, rough: 0.35, outline: false }));
      fig.add(part(G.sphere(0.12, 10, 8), 0xb08a3a, { pos: [0, 1.2, 0], metal: 0.85, rough: 0.35, outline: false }));
      for (const w of [-1, 1]) fig.add(part(plate('victoryWing', [[0, 0], [0.5, 0.35], [0.62, 0.0], [0.45, -0.25], [0.15, -0.35]], 0.03, 0.006), 0xb08a3a, { pos: [w * 0.1, 0.85, -0.12], rot: [0, w > 0 ? -0.5 : Math.PI + 0.5, 0], metal: 0.85, rough: 0.35, outline: false }));
      // Поднятый лавровый венок в руке
      fig.add(part(G.cyl(0.035, 0.035, 0.6, 6), 0xb08a3a, { pos: [sd * -0.18, 1.2, 0.05], rot: [0, 0, sd * 0.3], metal: 0.85, outline: false }));
      fig.add(part(G.torus(0.1, 0.025, Math.PI * 2, 4, 12), 0xb08a3a, { pos: [sd * -0.28, 1.55, 0.05], metal: 0.85, outline: false }));
      fig.position.set(sx, top + 2.23, -0.3);
      gt.add(fig);
      gt.add(part(G.cyl(0.04, 0.05, 2.6, 6), 0x6a4a2a, { pos: [sd * (OW / 2 + 1.55), top + 3.0, -0.9], map: woodTex(), outline: false }));
      const fl = part(plate('gateFlag', [[0, 0], [1.1, -0.12], [1.0, -0.4], [1.1, -0.68], [0, -0.7]], 0.02, 0.003), 0x8a2a22, { pos: [sd * (OW / 2 + 1.55), top + 4.25, -0.9], rot: [0, sd > 0 ? 0 : Math.PI, 0], map: clothTex(), outline: false });
      gt.add(fl);
    }
    // Решётка, поднятая на две трети
    const bars = 7;
    const py = OH * 0.62;
    for (let i = 0; i < bars; i++) {
      const x = -OW / 2 + 0.25 + (i * (OW - 0.5)) / (bars - 1);
      gt.add(part(G.box(0.07, OH + AR - py, 0.07), IRON, { pos: [x, py + (OH + AR - py) / 2, 0.05], metal: 0.7, outline: false }));
      gt.add(part(G.cone(0.06, 0.18, 4), IRON, { pos: [x, py - 0.09, 0.05], rot: [Math.PI, 0, 0], metal: 0.7, outline: false }));
    }
    for (let j = 0; j < 4; j++) gt.add(part(G.box(OW - 0.2, 0.07, 0.08), IRON, { pos: [0, py + 0.2 + j * 0.62, 0.05], metal: 0.7, outline: false }));
    // Знамёна с аттика и две треноги-жаровни перед воротами
    for (const sd of [-1, 1]) {
      const bx = sd * (OW / 2 + 0.75);
      gt.add(part(G.box(0.9, 2.2, 0.03), 0x8a2a22, { pos: [bx, top - 0.3, 0.56], map: clothTex(), outline: false }));
      gt.add(part(plate('gateBannerTail', [[-0.45, 0], [0.45, 0], [0.45, -0.25], [0, -0.1], [-0.45, -0.25]], 0.03, 0.004), 0x8a2a22, { pos: [bx, top - 1.4, 0.545], map: clothTex(), outline: false }));
      gt.add(part(G.box(0.9, 0.08, 0.04), 0xe0c060, { pos: [bx, top + 0.76, 0.56], outline: false }));
      gt.add(part(plate('gateBannerEm', [[0, 0.22], [0.18, 0.03], [0.13, -0.2], [-0.13, -0.2], [-0.18, 0.03]], 0.02, 0.004), 0xffd060, { pos: [bx, top - 0.1, 0.58], metal: 0.6, outline: false }));
      const tx = sd * (OW / 2 + 0.2);
      const tz = 1.15;
      for (let l = 0; l < 3; l++) {
        const la = (l / 3) * Math.PI * 2;
        gt.add(part(G.cyl(0.025, 0.03, 1.2, 5), IRON, { pos: [tx + Math.cos(la) * 0.16, 0.55, tz + Math.sin(la) * 0.16], rot: [Math.sin(la) * 0.25, 0, -Math.cos(la) * 0.25], metal: 0.7, outline: false }));
      }
      gt.add(part(lathe('tripodBowl', [[0.05, 0], [0.3, 0.08], [0.38, 0.22], [0.32, 0.22], [0.25, 0.12], [0.05, 0.06]], 14), BRONZE, { pos: [tx, 1.12, tz], metal: 0.85, outline: false }));
      gt.add(part(G.dodeca(0.12), 0x7a2a10, { pos: [tx, 1.26, tz], emissive: 0xff5a10, emissiveIntensity: 0.9, outline: false }));
      // мировые координаты огня считаем после установки группы
      gt.userData[`fire${sd}`] = new THREE.Vector3(tx, 1.3, tz);
    }
    gt.position.set(...P(a, W0 + 0.35));
    gt.rotation.y = face(a);
    gt.updateMatrixWorld(true);
    for (const sd of [-1, 1]) {
      const v = (gt.userData[`fire${sd}`] as THREE.Vector3).clone().applyMatrix4(gt.matrixWorld);
      fires.push({ x: v.x, y: v.y, z: v.z, s: 0.62 });
    }
    for (const m of gt.children) m.castShadow = true;
    g.add(gt);
  }

  // ------------------------------------------------------------------ трибуны

  private buildStands(g: THREE.Group, ash: THREE.Texture) {
    const stone = stoneTex();
    const gw = (r: number) => 3.0 / r;
    for (let t = 0; t < TIERS; t++) {
      const r0 = T0 + t * STEP;
      const y = TY + t * RISE;
      const h = y - WH + 0.6;
      const d = gw(r0);
      for (const [a0, a1] of [[d, Math.PI - d], [Math.PI + d, Math.PI * 2 - d]] as [number, number][]) {
        g.add(part(arcWallGeo(r0, r0 + STEP, h, a0, a1, 3.2, WH - 0.6), t % 2 ? STONE : shadeHex(STONE, 0.94), { map: ash, outline: false }));
        // Каменная скамья: светлая плита с выступом
        g.add(part(arcWallGeo(r0 - 0.06, r0 + 0.5, 0.12, a0, a1, 1.6, y), MARBLE, { map: stone, outline: false }));
      }
    }
    // Проходы-лестницы
    for (let i = 0; i < AISLES; i++) {
      const a = (i / AISLES) * Math.PI * 2 + Math.PI / AISLES;
      if (nearGate(a, T0, 3.5) || angDist(a, LOGGIA) * T0 < 3.5) continue;
      for (let t = 0; t < TIERS * 2; t++) {
        const r = T0 + (t + 0.5) * (STEP / 2);
        const y = TY + (t * RISE) / 2 - RISE / 2 + 0.06;
        g.add(part(wbox(0.9, 0.1, STEP / 2 + 0.02, 1), 0x9a8e7c, { pos: P(a, r, y), rot: [0, -a + Math.PI / 2, 0], map: stone, outline: false }));
      }
    }
    // Наружная аркада и верхний ярус
    const topY = TY + TIERS * RISE;
    const n = 40;
    for (const [a0, a1] of [[0.25, Math.PI - 0.25], [Math.PI + 0.25, Math.PI * 2 - 0.25]] as [number, number][]) {
      g.add(part(arcWallGeo(OUT, OUT + 0.8, topY + 2.2 - (WH - 0.6), a0, a1, 3.2, WH - 0.6), shadeHex(STONE, 0.9), { map: ash, outline: false }));
      g.add(part(arcWallGeo(OUT - 0.1, OUT + 0.9, 0.2, a0, a1, 1.6, topY + 2.2), MARBLE, { map: stone, outline: false }));
    }
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      if (nearGate(a, OUT, 4.6)) continue;
      // Арки верхней галереи (видны изнутри поверх трибун)
      const arch = new THREE.Group();
      arch.add(part(wbox(1.1, 1.3, 0.05), 0x2a221e, { pos: [0, topY + 0.85, 0], outline: false }));
      arch.add(part(halfDisc(0.55, 0.05), 0x2a221e, { pos: [0, topY + 1.5, 0], outline: false }));
      arch.add(part(archRing(0.6, 0.08), MARBLE, { pos: [0, topY + 1.5, 0.04], map: stone, outline: false }));
      arch.position.set(...P(a, OUT - 0.01));
      arch.rotation.y = face(a);
      g.add(arch);
      // Мачты навеса с вымпелами и парусами через одну
      if (i % 4 === 0) {
        const my = topY + 2.3;
        g.add(part(G.cyl(0.08, 0.11, 4.2, 8), 0x6a4a2a, { pos: P(a, OUT + 0.4, my + 2.1), map: woodTex(), outline: false }));
        g.add(part(G.sphere(0.13, 8, 6), BRONZE, { pos: P(a, OUT + 0.4, my + 4.25), metal: 0.85, outline: false }));
        const pen = new THREE.Group();
        pen.add(part(plate('pennant', [[0, 0], [1.4, -0.18], [0, -0.4]], 0.02, 0.003), [0x8a2a22, 0xe0c060, 0x2a4a7a][(i >> 2) % 3], { map: clothTex(), outline: false }));
        pen.position.set(...P(a, OUT + 0.4, my + 4.1));
        pen.rotation.y = -a + Math.PI / 2 + 0.6;
        g.add(pen);
        // Парус-навес: полосатое полотнище от мачты внутрь над верхними рядами
        if (fine()) {
          const sail = new THREE.Group();
          for (let s = 0; s < 4; s++) {
            sail.add(part(G.box(0.62, 0.03, 3.4), s % 2 ? 0xe8dcc0 : 0xb4483a, { pos: [-0.93 + s * 0.62, 0, 1.7], map: clothTex(), outline: false }));
          }
          sail.position.set(...P(a, OUT + 0.3, my + 3.4));
          sail.rotation.y = face(a);
          sail.rotateX(0.42);
          g.add(sail);
        }
      }
    }
  }

  /** Императорская ложа над подиумом: помост, колонны, полосатый балдахин, драпировки, трон, стража. */
  private buildLoggia(g: THREE.Group, ash: THREE.Texture) {
    const stone = stoneTex();
    const lg = new THREE.Group();
    const y0 = TY + RISE;
    // Выступ-балкон над стеной
    lg.add(part(wbox(5.0, 0.3, 2.6, 1.6), MARBLE, { pos: [0, y0, -0.9], map: stone }));
    lg.add(part(wbox(5.2, y0 - WH, 2.8, 3.2), STONE, { pos: [0, WH + (y0 - WH) / 2 - 0.15, -1.0], map: ash, outline: false }));
    // Балюстрада
    for (let i = 0; i < 13; i++) lg.add(part(lathe('baluster', [[0, 0], [0.07, 0], [0.05, 0.08], [0.08, 0.22], [0.04, 0.36], [0.07, 0.42], [0, 0.42]], 8), MARBLE, { pos: [-2.3 + i * 0.383, y0 + 0.15, 0.25], map: stone, outline: false }));
    lg.add(part(wbox(4.9, 0.1, 0.24, 1), MARBLE, { pos: [0, y0 + 0.62, 0.25], map: stone }));
    // Пурпурная драпировка с золотой каймой по стене под ложей
    lg.add(part(G.box(4.6, 1.5, 0.04), PURPLE, { pos: [0, y0 - 0.85, 0.42], map: clothTex(), outline: false }));
    for (let i = 0; i < 6; i++) lg.add(part(plate('drapeTail', [[-0.38, 0], [0.38, 0], [0, -0.32]], 0.04, 0.005), PURPLE, { pos: [-1.92 + i * 0.77, y0 - 1.6, 0.42], map: clothTex(), outline: false }));
    lg.add(part(G.box(4.6, 0.1, 0.05), 0xe0c060, { pos: [0, y0 - 0.15, 0.45], metal: 0.6, outline: false }));
    lg.add(part(plate('loggiaEm', [[0, 0.36], [0.3, 0.06], [0.22, -0.32], [-0.22, -0.32], [-0.3, 0.06]], 0.03, 0.006), 0xffd060, { pos: [0, y0 - 0.8, 0.46], metal: 0.8, rough: 0.3, outline: false }));
    // Колонны и балдахин
    for (const x of [-2.2, -0.75, 0.75, 2.2]) {
      lg.add(part(flutedShaft(0.13, 2.1, 8), MARBLE, { pos: [x, y0 + 1.2, 0.05], map: plasterTex() }));
      lg.add(part(wbox(0.34, 0.12, 0.34, 1), BRONZE, { pos: [x, y0 + 2.3, 0.05], metal: 0.8, outline: false }));
    }
    for (let s = 0; s < 8; s++) {
      lg.add(part(G.box(0.62, 0.05, 2.9), s % 2 ? 0xe8dcc0 : PURPLE, { pos: [-2.17 + s * 0.62, y0 + 2.55, -0.95], rot: [-0.18, 0, 0], map: clothTex(), outline: false }));
    }
    for (let s = 0; s < 10; s++) lg.add(part(plate('valance', [[-0.25, 0], [0.25, 0], [0, -0.22]], 0.02, 0.004), s % 2 ? 0xe0c060 : PURPLE, { pos: [-2.25 + s * 0.5, y0 + 2.68, 0.36], map: clothTex(), outline: false }));
    // Трон и правитель в пурпуре с короной, двое стражей с копьями
    lg.add(part(wbox(0.9, 1.4, 0.2, 1), BRONZE, { pos: [0, y0 + 0.85, -1.4], metal: 0.8, rough: 0.35, outline: false }));
    lg.add(part(wbox(1.0, 0.45, 0.8, 1), PURPLE, { pos: [0, y0 + 0.37, -1.1], map: clothTex(), outline: false }));
    const ruler = new THREE.Group();
    ruler.add(part(lathe('rulerBody', [[0, 0], [0.32, 0], [0.34, 0.3], [0.28, 0.6], [0.2, 0.72], [0, 0.76]], 12), PURPLE, { map: clothTex(), outline: false }));
    ruler.add(part(G.sphere(0.17, 12, 8), 0xdfa983, { pos: [0, 0.92, 0], outline: false }));
    ruler.add(part(lathe('crownL', [[0.15, 0], [0.17, 0.08], [0.15, 0.08], [0.13, 0.02]], 12), 0xffd060, { pos: [0, 1.03, 0], metal: 0.9, outline: false }));
    for (let i = 0; i < 6; i++) ruler.add(part(G.cone(0.03, 0.1, 4), 0xffd060, { pos: [Math.cos(i * 1.05) * 0.15, 1.15, Math.sin(i * 1.05) * 0.15], metal: 0.9, outline: false }));
    ruler.add(part(G.box(0.7, 0.08, 0.05), 0xe8dcc0, { pos: [0, 0.6, 0.18], rot: [0, 0, 0.4], map: clothTex(), outline: false }));
    ruler.position.set(0, y0 + 0.6, -1.05);
    lg.add(ruler);
    for (const sd of [-1, 1]) {
      const gd = new THREE.Group();
      gd.add(part(lathe('guardBody', [[0, 0], [0.22, 0], [0.24, 0.5], [0.22, 0.9], [0.16, 1.0], [0, 1.04]], 10), 0x8a2a22, { map: clothTex(), outline: false }));
      gd.add(part(lathe('guardMail', [[0.23, 0.55], [0.25, 0.75], [0.21, 0.98], [0, 1.02]], 10), 0xa9b4bf, { metal: 0.85, rough: 0.35, outline: false }));
      gd.add(part(G.sphere(0.14, 10, 8), 0xc89470, { pos: [0, 1.18, 0], outline: false }));
      gd.add(part(G.halfSphere(0.16), BRONZE, { pos: [0, 1.22, 0], metal: 0.85, outline: false }));
      gd.add(part(G.box(0.04, 0.2, 0.3), 0x8a2a22, { pos: [0, 1.42, 0], outline: false }));
      gd.add(part(G.cyl(0.025, 0.025, 2.2, 6), 0x6a4a2a, { pos: [sd * 0.3, 1.0, 0.1], map: woodTex(), outline: false }));
      gd.add(part(G.cone(0.06, 0.25, 5), 0xb8c2cc, { pos: [sd * 0.3, 2.2, 0.1], metal: 0.85, outline: false }));
      gd.add(part(G.cyl(0.32, 0.32, 0.05, 16), 0x8a2a22, { pos: [-sd * 0.25, 0.75, 0.15], rot: [Math.PI / 2, 0, sd * 0.3], map: boardTex(), outline: false }));
      gd.position.set(sd * 1.6, y0 + 0.15, -0.9);
      lg.add(gd);
    }
    lg.position.set(...P(LOGGIA, W0 - 0.05));
    lg.rotation.y = face(LOGGIA);
    g.add(lg);
  }

  // ------------------------------------------------------------------ мелочи на песке

  private buildScatter(g: THREE.Group) {
    const rng = mulberry(77);
    const items = DETAIL.level >= 2 ? 22 : 12;
    for (let i = 0; i < items; i++) {
      let a = rng() * Math.PI * 2;
      const r = 10.2 + rng() * 1.9;
      if (nearGate(a, r, 2.6)) a += 0.5;
      const [x, , z] = P(a, r);
      const kind = i % 6;
      const it = new THREE.Group();
      if (kind === 0 || kind === 3) {
        // Камешки
        for (let k = 0; k < 3; k++) it.add(part(G.dodeca(0.07 + rng() * 0.08), 0x8a8070, { pos: [rng() * 0.5 - 0.25, 0.03, rng() * 0.5 - 0.25], rot: [rng() * 3, rng() * 3, 0], map: stoneTex(), outline: false }));
      } else if (kind === 1) {
        // Обломок копья
        it.add(part(G.cyl(0.03, 0.03, 1.3, 6), 0x6a4a2a, { pos: [0, 0.04, 0], rot: [Math.PI / 2, 0, 0.05], map: woodTex(), outline: false }));
        it.add(part(G.cone(0.06, 0.24, 5), 0xa8b0b8, { pos: [0, 0.05, 0.75], rot: [Math.PI / 2, 0, 0], metal: 0.8, outline: false }));
      } else if (kind === 2) {
        // Брошенный щит, наполовину в песке
        it.add(part(G.cyl(0.38, 0.38, 0.05, 20), [0x8a2a22, 0x2a4a7a, 0x5a4a2a][i % 3], { pos: [0, 0.06, 0], rot: [0.25, 0, 0.1], map: boardTex(), outline: false }));
        it.add(part(G.torus(0.38, 0.03, Math.PI * 2, 4, 20), 0x8a7a5a, { pos: [0, 0.09, 0], rot: [Math.PI / 2 + 0.25, 0, 0.1], metal: 0.7, outline: false }));
      } else if (kind === 4) {
        // Шлем
        it.add(part(G.halfSphere(0.16), 0x9aa4ac, { pos: [0, 0.02, 0], rot: [0.6, 0, 0.4], metal: 0.8, rough: 0.4, outline: false }));
        it.add(part(G.box(0.04, 0.12, 0.2), 0x8a2a22, { pos: [0, 0.16, -0.05], rot: [0.6, 0, 0.4], outline: false }));
      } else {
        // Следы граблей: короткие борозды
        for (let k = 0; k < 4; k++) it.add(part(G.box(0.03, 0.015, 1.2), 0xa8875c, { pos: [k * 0.12, 0.005, 0], outline: false }));
      }
      it.position.set(x, 0, z);
      it.rotation.y = rng() * Math.PI * 2;
      g.add(it);
    }
    // Венки и цветы, брошенные к колоннам
    if (fine()) for (const o of ARENA_OBSTACLES) {
      for (let k = 0; k < 5; k++) {
        const a = rng() * Math.PI * 2;
        g.add(part(G.sphere(0.06, 6, 4), [0xd84a4a, 0xf0e0a0, 0xe080a0][k % 3], { pos: [o.x + Math.cos(a) * 1.15, 0.08, o.z + Math.sin(a) * 1.15], outline: false }));
      }
    }
  }

  // ------------------------------------------------------------------ толпа

  private buildCrowd() {
    const want = DETAIL.level === 1 ? 420 : DETAIL.level === 2 ? 720 : 1000;
    const seats: Fan[] = [];
    const rng = mulberry(5);
    for (let t = 0; t < TIERS; t++) {
      const r = T0 + t * STEP + 0.55;
      const y = TY + t * RISE + 0.12;
      const n = Math.floor((Math.PI * 2 * r) / 0.56);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + (t % 2) * 0.02;
        if (nearGate(a, r, 3.1)) continue;
        if (angDist(a, LOGGIA) * r < 2.9) continue;
        let aisle = false;
        for (let k = 0; k < AISLES; k++) {
          const aa = (k / AISLES) * Math.PI * 2 + Math.PI / AISLES;
          if (nearGate(aa, T0, 3.5) || angDist(aa, LOGGIA) * T0 < 3.5) continue;
          if (angDist(a, aa) * r < 0.7) aisle = true;
        }
        if (aisle) continue;
        seats.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r, rot: face(a) + (rng() - 0.5) * 0.4, ph: rng() * 10, zeal: rng(), scale: 0.88 + rng() * 0.22 });
      }
    }
    // Свободные места: не все пришли
    const keep = Math.min(1, want / seats.length);
    this.fans = seats.filter(() => rng() < keep);
    const n = this.fans.length;
    const bodyGeo = new THREE.LatheGeometry([[0, 0], [0.22, 0], [0.24, 0.18], [0.25, 0.38], [0.23, 0.5], [0.17, 0.58], [0.07, 0.63], [0, 0.64]].map(([x, y]) => new THREE.Vector2(x, y)), 7);
    bodyGeo.scale(1, 1, 0.75);
    const headGeo = new THREE.SphereGeometry(0.13, 7, 5).translate(0, 0.77, 0);
    const hairGeo = new THREE.SphereGeometry(0.145, 7, 3, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(0, 0.79, -0.01);
    // Обе руки одной геометрией; плечо в начале координат — руки поднимаются поворотом вокруг x
    const arm = (sd: number) => new THREE.CapsuleGeometry(0.06, 0.34, 2, 4).translate(sd * 0.25, -0.2, 0);
    const armsGeo = mergeTwo(arm(-1), arm(1));
    const mat = (rough: number) => toon(0xffffff, { rough });
    const body = new THREE.InstancedMesh(bodyGeo, mat(0.9), n);
    const heads = new THREE.InstancedMesh(headGeo, mat(0.6), n);
    const hair = new THREE.InstancedMesh(hairGeo, mat(0.85), n);
    const arms = new THREE.InstancedMesh(armsGeo, mat(0.9), n);
    const shirts = [0x8a3a30, 0x3a5070, 0x4a6a3a, 0xa08a4a, 0x5a4a6a, 0x9a6a3a, 0xc8c0b0, 0x5a3a22, 0xb4583a, 0x2a6a6a, 0x7a2a4a, 0xd8c8a0];
    const skins = [0xf0c8a0, 0xdfa983, 0xc89470, 0x9a6a48, 0x6a4830];
    const hairs = [0x2a1a10, 0x4a2a18, 0x8a5a2a, 0xd8b060, 0x1a1414, 0xa8a8a8, 0x8a2a22, 0xe8dcc0, 0x3a5070];
    const c = new THREE.Color();
    this.fans.forEach((_, i) => {
      const sh = shirts[(rng() * shirts.length) | 0];
      body.setColorAt(i, c.set(sh));
      arms.setColorAt(i, c.set(sh).multiplyScalar(0.92));
      heads.setColorAt(i, c.set(skins[(rng() * skins.length) | 0]));
      hair.setColorAt(i, c.set(hairs[(rng() * hairs.length) | 0]));
    });
    for (const m of [body, heads, hair, arms]) {
      m.frustumCulled = false;
      m.castShadow = false;
      m.receiveShadow = true;
    }
    return { body, heads, hair, arms };
  }

  private updateCrowd() {
    const t = this.t;
    const ex = Math.min(1.5, this.excitement);
    const m = new THREE.Matrix4();
    const ma = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const qa = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const xAxis = new THREE.Vector3(1, 0, 0);
    const shoulder = new THREE.Vector3();
    this.fans.forEach((f, i) => {
      // Восторг: вскакивают (сильнее — самые горячие), машут руками; в покое покачиваются и изредка машут
      const hot = Math.min(1, ex * (0.5 + f.zeal));
      const beat = Math.sin(t * (5.5 + f.zeal * 3) + f.ph);
      const jump = Math.max(0, beat) * (0.04 + hot * 0.32);
      const sway = Math.sin(t * 1.3 + f.ph) * 0.05;
      v.set(f.x, f.y + jump, f.z);
      q.setFromAxisAngle(up, f.rot + sway);
      sc.setScalar(f.scale);
      m.compose(v, q, sc);
      this.body.setMatrixAt(i, m);
      this.heads.setMatrixAt(i, m);
      this.hair.setMatrixAt(i, m);
      // Руки: вниз → вперёд-вверх при восторге; в покое каждый ~4-й изредка машет
      const idleWave = f.zeal > 0.75 ? Math.max(0, Math.sin(t * 0.7 + f.ph * 3)) : 0;
      const lift = Math.max(hot, idleWave * 0.8);
      const ang = -lift * (2.2 + Math.sin(t * 9 + f.ph) * 0.35);
      shoulder.set(0, 0.55, 0).multiplyScalar(f.scale).applyQuaternion(q).add(v);
      qa.setFromAxisAngle(xAxis, ang);
      ma.compose(shoulder, q.clone().multiply(qa), sc);
      this.arms.setMatrixAt(i, ma);
    });
    for (const mesh of [this.body, this.heads, this.hair, this.arms]) mesh.instanceMatrix.needsUpdate = true;
  }

  update(dt: number, fx: Particles) {
    this.t += dt;
    this.excitement = Math.max(0, this.excitement - dt * 0.5);
    // Толпа — 30 раз в секунду хватает (тысяча зрителей), огонь — каждый кадр
    this.crowdT += dt;
    if (this.crowdT >= 1 / 30) {
      this.crowdT = 0;
      this.updateCrowd();
    }
    this.fire.update(dt);
    this.emitT -= dt;
    if (this.emitT <= 0) {
      this.emitT = 0.06;
      // Искры от жаровен и факелов
      const f = this.fire.pick();
      if (f) fx.glow({ x: f.x + (Math.random() - 0.5) * 0.3 * f.s, y: f.y + 0.5 * f.s, z: f.z + (Math.random() - 0.5) * 0.3 * f.s, vx: (Math.random() - 0.5) * 0.5, vy: 1.2 + Math.random() * 0.8, vz: (Math.random() - 0.5) * 0.5, life: 0.9, size: 0.1 * (0.6 + f.s * 0.5), color: Math.random() < 0.5 ? 0xffa040 : 0xffd070 });
      if (Math.random() < 0.15) {
        // Дым над жаровнями
        const g = this.fire.pick();
        if (g && g.s > 0.9) fx.puff({ x: g.x, y: g.y + 1.1, z: g.z, vx: 0.2, vy: 0.8, vz: 0.1, life: 1.8, size: 0.32, color: 0xa89c90, drag: 0.6 });
      }
      if (this.excitement > 0.3 && Math.random() < 0.7) {
        // Конфетти и лепестки с трибун
        const a = Math.random() * Math.PI * 2;
        const r = T0 + Math.random() * 3;
        fx.puff({ x: Math.cos(a) * r, y: TY + 2.5, z: Math.sin(a) * r, vx: -Math.cos(a) * 3, vy: 2.5, vz: -Math.sin(a) * 3, life: 2.6, size: 0.16, color: [0xff5a5a, 0xffe14a, 0x5ab0ff, 0x7aff7a, 0xff9ad0][(Math.random() * 5) | 0], gravity: 3, drag: 0.8 });
      }
    }
  }
}

function mergeTwo(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv'] as const) {
    const A = a.attributes[name].array as Float32Array;
    const B = b.attributes[name].array as Float32Array;
    const arr = new Float32Array(A.length + B.length);
    arr.set(A);
    arr.set(B, A.length);
    g.setAttribute(name, new THREE.BufferAttribute(arr, a.attributes[name].itemSize));
  }
  const ia = a.index!.array;
  const ib = b.index!.array;
  const off = a.attributes.position.count;
  const idx = new Uint32Array(ia.length + ib.length);
  idx.set(ia);
  for (let i = 0; i < ib.length; i++) idx[ia.length + i] = ib[i] + off;
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

function mulberry(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
