import * as THREE from 'three';
import { STAR8 } from './innprops';
import { FireField } from './fire';
import { ARENA_OBSTACLES, ARENA_RADIUS } from '@game/shared';
import { G, part, toon } from './toon';
import { ashlarTex, boardTex, clothTex, cobbleTex, plasterTex, repeated, rockTex, sandTex, stoneTex, woodTex } from './textures';
import { bakeStaticSteps } from './bake';
import { finishStage, makeSun, skyTexture, type Stage } from './env';
import { arcWallGeo, archRing, halfDisc, shadeHex, wbox } from './architecture';
import { blade, lathe, plate } from './forge';
import { DETAIL } from './detail';
import { fine } from './details';
import { crowdMesh, type CrowdMood, type Fan } from './crowd';
import { folkHead } from './folk';
import { sculpt, sculptAhead } from './sculpt';
import { pacedInto } from './pace';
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

/** Правитель в ложе: пурпурная мантия с золотой каймой, горностаевый ворот, седая борода, корона. Сиденье — y = 0. */
function rulerFigure(): THREE.Group {
  const g = new THREE.Group();
  const GOLD = new THREE.Color(0xd8a838);
  g.add(part(sculpt('arenaRuler', [
    { a: [0, 0.1, 0], s: [0.24, 0.14, 0.2] },
    { a: [0, 0.1, -0.02], b: [0, 0.5, -0.05], r: 0.21, r2: 0.16, k: 0.08 },
    { a: [0.03, 0.55, -0.05], b: [0.19, 0.53, -0.04], r: 0.105, r2: 0.09, k: 0.07 },
    { a: [0.1, 0.09, 0], b: [0.14, 0.1, 0.36], r: 0.12, r2: 0.1, k: 0.06 },
    { a: [0.14, 0.08, 0.37], b: [0.15, -0.3, 0.42], r: 0.095, r2: 0.12, k: 0.05 },
    { a: [0, -0.12, 0.36], s: [0.17, 0.25, 0.08], k: 0.08 },
    { a: [0.23, 0.52, -0.04], b: [0.36, 0.33, 0.02], r: 0.085, r2: 0.075, k: 0.05 },
    { a: [0.36, 0.33, 0.02], b: [0.39, 0.32, 0.27], r: 0.07, r2: 0.1, k: 0.04 },
    { a: [0.395, 0.325, 0.37], s: [0.042, 0.034, 0.066], k: 0.02, col: 0xdfb090 },
    { a: [0.01, 0.6, -0.04], b: [0.13, 0.57, -0.02], r: 0.075, k: 0.03, col: 0xf0e8d8 },
    { a: [0.02, 0.56, 0.09], b: [0.03, 0.3, 0.17], r: 0.035, r2: 0.03, k: 0.02, col: 0xf0e8d8 },
    { a: [0.11, -0.39, 0.5], s: [0.055, 0.05, 0.11], k: 0.02, col: 0x5a2a20 },
  ], {
    cell: 0.026, col: 0x5c3488, mirror: true, uv: 3, ao: 0.5, reach: 0.06,
    bump: (x, y, z) => (y < 0.05 && z > 0.1 ? Math.sin(x * 42) * 0.008 : Math.sin(y * 30 + x * 12) * 0.003),
    paint: (c, x, y, z) => {
      const hem = z > 0.2 && y < -0.3 && y > -0.38, cuff = Math.abs(x) > 0.3 && z > 0.25 && z < 0.31;
      if (hem || cuff) c.copy(GOLD);
      // Горностай: чёрные хвостики на белом
      else if (c.r > 0.7 && c.g > 0.7 && Math.sin(x * 48) * Math.sin(y * 40 + z * 30) > 0.72) c.setRGB(0.05, 0.04, 0.04);
    },
  }), 0xffffff, { rough: 0.75, map: clothTex(), outline: false }));
  const head = folkHead({ v: 0.5 / 113, skin: 0xe8b894, hair: 0xd8d4cc, beard: 2 });
  head.scale.setScalar(0.52);
  head.position.set(0, 0.88, -0.02);
  g.add(head);
  // Корона с зубцами и камнями
  const crown = new THREE.Group();
  crown.add(part(lathe('rulerCrown', [[0.182, 0], [0.19, 0], [0.194, 0.02], [0.186, 0.03], [0.2, 0.085], [0.192, 0.085], [0.178, 0.03]], 24), 0xffd060, { metal: 0.9, rough: 0.25, outline: false }));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 2;
    crown.add(part(plate('crownTooth', [[-0.05, 0], [0.05, 0], [0, 0.1]], 0.014, 0.003), 0xffd060, { pos: [Math.cos(a) * 0.194, 0.07, Math.sin(a) * 0.194], rot: [0, Math.PI / 2 - a, 0], metal: 0.9, rough: 0.25, outline: false }));
    crown.add(part(G.sphere(0.018, 8, 6), i % 2 ? 0x3a7ac8 : 0xc82a3a, { pos: [Math.cos(a) * 0.198, 0.045, Math.sin(a) * 0.198], rough: 0.2, outline: false }));
  }
  crown.position.set(0, 0.985, -0.03);
  crown.rotation.x = -0.12;
  g.add(crown);
  return g;
}

/** Страж ложи: шлем с гребнем, кираса, плащ, копьё и круглый щит. sd — на какой стороне копьё. */
function guardFigure(sd: number): THREE.Group {
  const g = new THREE.Group();
  g.add(part(sculpt('arenaGuard', [
    { a: [0.1, 0.05, 0.06], s: [0.062, 0.05, 0.12], col: 0x4a3020 },
    { a: [0.1, 0.05, 0.01], b: [0.1, 0.27, 0], r: 0.066, r2: 0.078, k: 0.04, col: 0x4a3020 },
    { a: [0.1, 0.26, 0], b: [0.085, 0.5, 0], r: 0.07, r2: 0.1, k: 0.02, col: 0xb09878 },
    { a: [0, 0.5, 0], s: [0.24, 0.16, 0.19], k: 0.03 },
    { a: [0, 0.58, 0], b: [0, 0.9, 0], r: 0.17, r2: 0.165, k: 0.06 },
    { a: [0.02, 0.95, 0], b: [0.17, 0.93, 0], r: 0.095, r2: 0.088, k: 0.05 },
    { a: [0.2, 0.92, 0], b: [0.3, 0.7, 0.02], r: 0.078, r2: 0.066, k: 0.04 },
    { a: [0.3, 0.7, 0.02], b: [0.31, 0.76, 0.22], r: 0.056, r2: 0.046, k: 0.03, col: 0xc89470 },
    { a: [0.31, 0.77, 0.27], r: 0.055, k: 0.02, col: 0xc89470 },
  ], {
    cell: 0.026, col: 0x9a2c26, mirror: true, uv: 3, ao: 0.5, reach: 0.06,
    bump: (x, y, z) => (y > 0.33 && y < 0.6 ? Math.sin(Math.atan2(x, z) * 11) * 0.009 : 0),
  }), 0xffffff, { rough: 0.8, map: clothTex(), outline: false }));
  const steel = { metal: 0.85, rough: 0.32, outline: false } as const;
  // Кираса с воротом, пояс с бляхами
  g.add(part(lathe('guardPlate', [[0.198, 0.6], [0.212, 0.66], [0.222, 0.78], [0.212, 0.9], [0.17, 0.985], [0.12, 1.01]], 20), 0xc0a058, { scale: [1, 1, 0.9], ...steel }));
  g.add(part(lathe('guardBelt', [[0.2, 0.57], [0.215, 0.575], [0.215, 0.625], [0.2, 0.63]], 20), 0x5a3420, { scale: [1, 1, 0.92], rough: 0.7, outline: false }));
  g.add(part(plate('guardBuckle', STAR8(0.055, 0.03), 0.02, 0.004), 0xffd060, { pos: [0, 0.6, 0.205], ...steel }));
  // Плащ за спиной
  g.add(part(G.box(0.4, 0.84, 0.035), 0x7a2030, { pos: [0, 0.56, -0.23], rot: [0.09, 0, 0], map: clothTex(), outline: false }));
  const head = folkHead({ v: (sd > 0 ? 1.5 : 2.5) / 113, skin: 0xc89470, hair: 0x2a1a10, covered: true });
  head.scale.setScalar(0.44);
  head.position.set(0, 1.24, 0);
  g.add(head);
  // Шлем с полями и щёчками, гребень щёткой
  g.add(part(lathe('guardHelm', [[0.158, -0.02], [0.2, -0.045], [0.166, 0.005], [0.172, 0.06], [0.155, 0.13], [0.1, 0.185], [0, 0.205]], 22), 0xc0a058, { pos: [0, 1.335, -0.005], ...steel }));
  for (const s of [-1, 1]) g.add(part(plate('guardCheek', [[-0.05, 0.02], [0.05, 0.02], [0.045, -0.1], [0.01, -0.15], [-0.035, -0.09]], 0.018, 0.004), 0xc0a058, { pos: [s * 0.158, 1.315, 0.03], rot: [0, s * Math.PI * 0.42, 0], ...steel }));
  const arc: [number, number][] = [];
  for (let i = 0; i <= 12; i++) { const a = Math.PI * (0.08 + (i / 12) * 0.98); arc.push([Math.cos(a) * 0.29, Math.sin(a) * 0.29]); }
  for (let i = 12; i >= 0; i--) { const a = Math.PI * (0.08 + (i / 12) * 0.98); arc.push([Math.cos(a) * 0.17, Math.sin(a) * 0.17]); }
  g.add(part(plate('guardCrest', arc, 0.05, 0.01), 0xb0302a, { pos: [0, 1.345, 0], rot: [0, -Math.PI / 2, 0], map: clothTex(), outline: false }));
  // Копьё с втулкой и гранёным остриём
  g.add(part(G.cyl(0.02, 0.023, 2.2, 8), 0x6a4a2a, { pos: [sd * 0.31, 1.1, 0.27], map: woodTex(), outline: false }));
  g.add(part(G.cyl(0.026, 0.032, 0.14, 8), IRON, { pos: [sd * 0.31, 2.2, 0.27], ...steel }));
  g.add(part(plate('guardSpear', [[0, 0], [0.055, 0.09], [0, 0.32], [-0.055, 0.09]], 0.03, 0.012), 0xd0d8e0, { pos: [sd * 0.31, 2.24, 0.27], ...steel }));
  // Круглый щит: доски, обод, умбон, звезда
  const sh = new THREE.Group();
  sh.add(part(G.cyl(0.3, 0.3, 0.04, 28), 0x8a2a26, { rot: [Math.PI / 2, 0, 0], map: boardTex(), outline: false }));
  sh.add(part(G.torus(0.3, 0.024, Math.PI * 2, 6, 28), 0xc0a058, { pos: [0, 0, 0.01], ...steel }));
  sh.add(part(plate('guardShStar', STAR8(0.2, 0.09), 0.02, 0.005), 0xe0c060, { pos: [0, 0, 0.03], ...steel }));
  sh.add(part(G.sphere(0.06, 14, 10), 0xc0a058, { pos: [0, 0, 0.04], ...steel }));
  sh.position.set(-sd * 0.3, 0.74, 0.34);
  sh.rotation.y = -sd * 0.15;
  g.add(sh);
  return g;
}

export class ArenaStage implements Stage {
  readonly name = 'arena';
  readonly scene = new THREE.Scene();
  sun!: THREE.DirectionalLight;
  shadowsDirty = true;
  private fire!: FireField;
  private t = 0;
  private emitT = 0;
  /** Время и восторг толпы — для шейдера. */
  private crowd: CrowdMood = { t: { value: 0 }, ex: { value: 0 } };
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

    yield* pacedInto(s, () => this.buildFloor(s));
    yield;
    const put = function* (f: () => void) {
      yield* pacedInto(st, f, fires);
      yield;
    };
    yield* put(() => this.buildCenter(st));
    yield* put(() => this.buildColumns(st, fires));
    yield* put(() => this.buildPodium(st, fires, ash));
    for (const a of GATES) yield* put(() => this.buildGate(st, a, fires, ash));
    yield* put(() => this.buildStands(st, ash));
    yield* sculptAhead(() => this.buildLoggia(new THREE.Group(), ash));
    yield* put(() => this.buildLoggia(st, ash));
    yield* put(() => this.buildScatter(st));

    yield* bakeStaticSteps(st, 9, true);
    this.fire = new FireField(fires);
    s.add(this.fire.mesh);

    s.add(this.buildCrowd());
  }

  // ------------------------------------------------------------------ пол

  /** Песок одной сеткой: светлый разровненный центр, утоптанные края и дорожки, тёмные пятна. */
  private buildFloor(s: THREE.Scene) {
    const rings = DETAIL.level >= 2 ? 36 : 21;
    const segs = DETAIL.level >= 2 ? 120 : 72;
    // С запасом за стену: песок заходит и под арки ворот
    const rad = R + 3.6;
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
    const outer = new THREE.Mesh(new THREE.RingGeometry(rad - 0.1, OUT + 8, 48).rotateX(-Math.PI / 2), toon(0xa08664, { map: repeated(sandTex(), 9, 9) }));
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
        bn.add(part(plate('bannerEm', STAR8(0.17, 0.078), 0.02, 0.004), 0xffd060, { pos: [0, -0.5, 0.02], metal: 0.6, outline: false }));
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
          const tip: [number, number, number] = [-Math.sin(sd * 0.7) * 0.93, Math.cos(sd * 0.7) * 0.93, 0];
          sh.add(part(plate('guardSpear', [[0, 0], [0.055, 0.09], [0, 0.32], [-0.055, 0.09]], 0.03, 0.012), 0xc8d0d8, { pos: tip, rot: [0, 0, sd * 0.7], metal: 0.85, rough: 0.3, outline: false }));
          sh.add(part(G.cyl(0.034, 0.03, 0.12, 8), IRON, { pos: tip, rot: [0, 0, sd * 0.7], metal: 0.8, outline: false }));
        }
        // Щит: доски, окованный край, четыре клина к умбону и заклёпки
        sh.add(part(G.cyl(0.42, 0.42, 0.06, 32), shieldCols[(i >> 1) % 4], { pos: [0, 0, 0.05], rot: [Math.PI / 2, 0, 0], map: boardTex(), outline: false }));
        sh.add(part(G.torus(0.42, 0.035, Math.PI * 2, 6, 32), BRONZE, { pos: [0, 0, 0.08], metal: 0.85, rough: 0.35, outline: false }));
        sh.add(part(lathe('wallBoss', [[0.17, 0], [0.165, 0.02], [0.125, 0.03], [0.11, 0.08], [0.06, 0.125], [0, 0.135]], 24), BRONZE, { pos: [0, 0, 0.075], rot: [Math.PI / 2, 0, 0], metal: 0.9, rough: 0.28, outline: false }));
        for (let j = 0; j < 4; j++) {
          const a = j * 1.571 + 0.785;
          sh.add(part(plate('wallWedge', [[-0.055, 0.13], [0.055, 0.13], [0.022, 0.4], [-0.022, 0.4]], 0.02, 0.005), BRONZE, { pos: [0, 0, 0.09], rot: [0, 0, a], metal: 0.85, rough: 0.35, outline: false }));
        }
        if (fine()) for (let j = 0; j < 12; j++) sh.add(part(G.sphere(0.016, 6, 4), 0xe8c878, { pos: [Math.cos(j * 0.5236) * 0.42, Math.sin(j * 0.5236) * 0.42, 0.115], metal: 0.9, outline: false }));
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
        bn.add(part(plate('wallBannerEm', STAR8(0.21, 0.097), 0.02, 0.004), 0xffd060, { pos: [0, -0.7, 0.06], metal: 0.6, outline: false }));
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
    const vn = 11;
    for (let i = 0; i < vn; i++) {
      const a0 = (i / vn) * Math.PI + 0.01, a1 = ((i + 1) / vn) * Math.PI - 0.01;
      const key = i === vn >> 1, r0 = AR - 0.04, r1 = AR + (key ? 0.72 : i % 2 ? 0.5 : 0.44);
      const at = (r: number, q: number): [number, number] => [Math.cos(q) * r, Math.sin(q) * r];
      gt.add(part(plate(`gateArch${i}`, [at(r0, a0), at(r1, a0), at(r1, (a0 + a1) / 2), at(r1, a1), at(r0, a1), at(r0, (a0 + a1) / 2)], key ? 0.42 : 0.3, 0.025), key ? MARBLE : i % 2 ? shadeHex(STONE, 1.12) : shadeHex(STONE, 0.98), { pos: [0, OH, key ? 0.62 : 0.6], map: rockTex(), outline: false }));
    }
    // Пяты арки: импосты на пилонах
    for (const sd of [-1, 1]) gt.add(part(wbox(0.62, 0.17, 0.42, 1), MARBLE, { pos: [sd * (AR + 0.2), OH - 0.08, 0.62], map: stone, outline: false }));
    gt.add(part(plate('gateKey', STAR8(0.21, 0.1), 0.05, 0.012), BRONZE, { pos: [0, OH + AR + 0.36, 0.86], metal: 0.85, rough: 0.35, outline: false }));
    // Тело над аркой, аттик с карнизом и надписью-плитой
    const top = OH + AR + 0.45;
    gt.add(part(wbox(OW + 0.2, 0.9, 1.8, 3.2), STONE, { pos: [0, top - 0.1, -0.35], map: ash }));
    for (const sd of [-1, 1]) gt.add(part(wbox(0.9, 1.0, 0.8, 3.2), STONE, { pos: [sd * (OW / 2 - 0.05), OH + AR - 0.4, 0.15], map: ash, outline: false }));
    gt.add(part(wbox(OW + 3.3, 0.22, 2.1, 1.6), MARBLE, { pos: [0, top + 0.45, -0.3], map: stone }));
    gt.add(part(wbox(OW + 2.9, 1.0, 1.8, 3.2), shadeHex(STONE, 0.95), { pos: [0, top + 1.06, -0.35], map: ash }));
    gt.add(part(wbox(2.6, 0.56, 0.06, 1), 0x7a3a2a, { pos: [0, top + 1.06, 0.58], map: stone, outline: false }));
    for (let i = 0; i < 5; i++) gt.add(part(G.box(0.22, 0.06, 0.02), 0xe0c060, { pos: [-0.9 + i * 0.45, top + 1.06, 0.62], metal: 0.7, outline: false }));
    gt.add(part(wbox(OW + 3.3, 0.18, 2.1, 1.6), MARBLE, { pos: [0, top + 1.64, -0.3], map: stone }));
    // Звезда на щите посреди аттика
    gt.add(part(G.cyl(0.5, 0.5, 0.08, 24), 0x8a2a22, { pos: [0, top + 2.24, -0.2], rot: [Math.PI / 2, 0, 0], map: boardTex(), outline: false }));
    gt.add(part(G.torus(0.5, 0.05, Math.PI * 2, 4, 24), BRONZE, { pos: [0, top + 2.24, -0.15], metal: 0.85, outline: false }));
    gt.add(part(plate('gateStar', STAR8(0.4, 0.18), 0.05, 0.01), 0xffd060, { pos: [0, top + 2.24, -0.13], metal: 0.85, rough: 0.3, outline: false }));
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
      gt.add(part(plate('gateBannerEm', STAR8(0.24, 0.11), 0.02, 0.004), 0xffd060, { pos: [bx, top - 0.1, 0.58], metal: 0.6, outline: false }));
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
    lg.add(part(plate('loggiaEm', STAR8(0.38, 0.175), 0.03, 0.006), 0xffd060, { pos: [0, y0 - 0.8, 0.46], metal: 0.8, rough: 0.3, outline: false }));
    // Колонны и балдахин
    for (const x of [-2.2, -0.75, 0.75, 2.2]) {
      lg.add(part(flutedShaft(0.13, 2.1, 8), MARBLE, { pos: [x, y0 + 1.2, 0.05], map: plasterTex() }));
      lg.add(part(wbox(0.34, 0.12, 0.34, 1), BRONZE, { pos: [x, y0 + 2.3, 0.05], metal: 0.8, outline: false }));
    }
    for (let s = 0; s < 8; s++) {
      lg.add(part(G.box(0.62, 0.05, 2.9), s % 2 ? 0xe8dcc0 : PURPLE, { pos: [-2.17 + s * 0.62, y0 + 2.55, -0.95], rot: [-0.18, 0, 0], map: clothTex(), outline: false }));
    }
    for (let s = 0; s < 10; s++) lg.add(part(plate('valance', [[-0.25, 0], [0.25, 0], [0, -0.22]], 0.02, 0.004), s % 2 ? 0xe0c060 : PURPLE, { pos: [-2.25 + s * 0.5, y0 + 2.68, 0.36], map: clothTex(), outline: false }));
    // Трон на ступени: резная спинка с аркой, подушка, подлокотники с шарами
    const gold = { metal: 0.8, rough: 0.35, outline: false } as const;
    const cloth = { map: clothTex(), outline: false } as const;
    lg.add(part(wbox(1.5, 0.12, 1.5, 1), MARBLE, { pos: [0, y0 + 0.2, -0.95], map: stone, outline: false }));
    lg.add(part(wbox(0.92, 1.0, 0.12, 1), BRONZE, { pos: [0, y0 + 1.0, -1.42], ...gold }));
    lg.add(part(halfDisc(0.46, 0.12), BRONZE, { pos: [0, y0 + 1.5, -1.42], ...gold }));
    lg.add(part(wbox(0.7, 0.8, 0.06, 1), 0x7a2030, { pos: [0, y0 + 1.08, -1.34], ...cloth }));
    lg.add(part(halfDisc(0.35, 0.06), 0x7a2030, { pos: [0, y0 + 1.48, -1.34], ...cloth }));
    lg.add(part(plate('throneStar', STAR8(0.13, 0.06), 0.03, 0.006), 0xffd060, { pos: [0, y0 + 2.02, -1.4], ...gold }));
    lg.add(part(wbox(0.92, 0.36, 0.72, 1), BRONZE, { pos: [0, y0 + 0.42, -1.05], ...gold }));
    for (const sd of [-1, 1]) {
      lg.add(part(wbox(0.12, 0.08, 0.7, 1), BRONZE, { pos: [sd * 0.42, y0 + 0.86, -1.05], ...gold }));
      lg.add(part(G.cyl(0.045, 0.05, 0.26, 8), BRONZE, { pos: [sd * 0.42, y0 + 0.7, -0.76], ...gold }));
      lg.add(part(G.sphere(0.075, 12, 8), 0xffd060, { pos: [sd * 0.42, y0 + 0.88, -0.7], ...gold }));
      lg.add(part(G.sphere(0.07, 12, 8), 0xffd060, { pos: [sd * 0.44, y0 + 1.56, -1.42], ...gold }));
    }
    const ruler = rulerFigure();
    ruler.position.set(0, y0 + 0.6, -1.08);
    lg.add(ruler);
    for (const sd of [-1, 1]) {
      const gd = guardFigure(sd);
      gd.position.set(sd * 1.5, y0 + 0.15, -0.75);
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

  private buildCrowd(): THREE.InstancedMesh {
    const want = DETAIL.level === 1 ? 420 : DETAIL.level === 2 ? 720 : 1000;
    const seats: Fan[] = [];
    const rng = mulberry(5);
    for (let t = 0; t < TIERS; t++) {
      // Сидят на каменной скамье, ноги — через край ступени
      const r = T0 + t * STEP + (t ? 0.2 : 0.3);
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
    return crowdMesh(seats.filter(() => rng() < keep), this.crowd, rng);
  }

  update(dt: number, fx: Particles) {
    this.t += dt;
    this.excitement = Math.max(0, this.excitement - dt * 0.5);
    this.crowd.t.value = this.t;
    this.crowd.ex.value = Math.min(1.5, this.excitement);
    this.fire.update();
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
