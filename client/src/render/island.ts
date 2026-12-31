import * as THREE from 'three';
import { CITY_R, FARM_COTTAGE, FARM_R, FARM_WELL, FARM_WOOD, GATE_POS, MERCHANT, MERCHANT_NPC, Rng, cityRot, cityToWorld, type Farm, type Obstacle, type Town, type WorldData, type Vec2 } from '@game/shared';
import { CityModel } from './town';
import type { GateEvent } from './gate';
import { MerchantModel } from './soldiers';
import { forgeFolk } from './folk';
import { ChickenModel, ChimneySmoke, PeasantModel } from './farmfolk';
import { G, part, swayToon, toon, haloGlow } from './toon';
import { ashlarTex, barkTex, boardTex, clothTex, cobbleTex, trackTex, leafCardTex, leafTex, plasterTex, rockTex, sandTex, thatchTex, woodTex } from './textures';
import { flowersFrom, IRON as IRON_C, chimney, doorPart, gableGeo, gableRoof, halfTimber, wbox, wcyl, windowPart } from './architecture';
import { lathe, tube } from './forge';
import { fine } from './details';
import { bakeStatic, bakeStaticSteps, crafted, freeze, sleep } from './bake';
import { boulderGeo, leafCards, pebbleGeo, seaRockGeo } from './rocks';
import { columnGeo, drumGeo, rotundaFloorGeo, stumpColumnGeo } from './ruins';
import { boneProp, cauldron, deadTree, fallenTrunk, glowShrooms, hideTent, menhir, ribCage, skullProp, skullTotem, rackSpear, ridgeTent, rootGeo, sackProp, stake } from './camps';
import { wellRing, barrelProp, crateProp, firePit, lanternPost, logProp, signPost, stumpProp } from './props';
import { butterflyWing, cabbageGeo, fallenLeaf, farFir, mushroomGeo, pumpkinGeo, tintToon, topsGeo, wheatGeo } from './plants';
import { GRASS_COL, grassMat, grassTuft, groundMat, plantBushes, plantFlowers, plantTrees, type Sprout } from './flora';
import { splitInstanced, splitMesh } from './chunks';
import { DETAIL, count } from './detail';
import { FOCUS } from './toon';
import { dirtPatch, noise2, ribbon, trackMat } from './tracks';
import { finishStage, makeSun, motes, skyTexture, type Stage } from './env';
import { Flame } from './fire';
import { buildTent } from './tent';
import { portalGate } from './portal';
import { WATER_Y, pondGeometry, seaGeometry, shelfY, waterMaterial, type WaterRock } from './water';
import type { Particles } from './particles';
import { paced, pacedInto } from './pace';
import { sculptAhead } from './sculpt';

/** Форма береговой линии (одинаковая для земли, пены и воды). */
export function shoreRadius(a: number): number {
  return 35.4 + 0.9 * Math.sin(3 * a + 1.3) + 0.6 * Math.sin(5 * a + 0.4) + 0.35 * Math.sin(11 * a + 2);
}

/** Посадки хуторов: по нескольку форм каждого растения на все поля. */
const crops = new Map<string, THREE.BufferGeometry>();
function crop(kind: 'wheat' | 'cabbage' | 'carrot' | 'onion' | 'pumpkin', seed: number): THREE.BufferGeometry {
  const key = `${DETAIL.level}|${kind}|${seed}`;
  let g = crops.get(key);
  if (!g) crops.set(key, (g = kind === 'wheat' ? wheatGeo(seed) : kind === 'cabbage' ? cabbageGeo(seed) : kind === 'pumpkin' ? pumpkinGeo() : topsGeo(kind, seed)));
  return g;
}

function distToSeg(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x;
  const abz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.z - a.z) * abz) / (abx * abx + abz * abz || 1)));
  return Math.hypot(a.x + abx * t - p.x, a.z + abz * t - p.z);
}

/** Слегка изогнутые «пути» от лагеря к порталам. */
function pathPoints(s: Vec2): Vec2[] {
  const pts: Vec2[] = [];
  const n = 10;
  const len = Math.hypot(s.x, s.z) || 1;
  const px = -s.z / len;
  const pz = s.x / len;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const bend = Math.sin(t * Math.PI) * 2.2 * Math.sin(s.x * 0.7 + s.z);
    pts.push({ x: s.x * t + px * bend, z: s.z * t + pz * bend });
  }
  return pts;
}


/**
 * Дорога открытого мира: от перекрёстка в центре к воротам города (ворота смотрят на центр), слегка петляя —
 * в коридоре, который генератор мира держит свободным от деревьев и камней (±3,2 от прямой).
 */
export function roadPoints(c: Vec2): Vec2[] {
  const gate = cityToWorld(c, cityRot(c), GATE_POS.x, GATE_POS.z);
  const len = Math.hypot(gate.x, gate.z) || 1;
  const px = -gate.z / len;
  const pz = gate.x / len;
  const k = Math.sin(c.x * 0.7 + c.z);
  const pts: Vec2[] = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const env = Math.sin(Math.PI * t);
    // К воротам и к перекрёстку дорога подходит прямо, посередине — плавный изгиб
    const bend = env * env * 1.3 * k + Math.sin(3 * Math.PI * t) * env * 0.45;
    pts.push({ x: gate.x * t + px * bend, z: gate.z * t + pz * bend });
  }
  return pts;
}

/** Папоротник: розетка дугой изогнутых вай, перистый край — зубцами. */
function fernGeo(seed: number): THREE.BufferGeometry {
  const r = new Rng(seed);
  const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
  const N = 9, K = 9;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + r.range(-0.2, 0.2);
    const len = r.range(0.62, 0.92), up = r.range(0.42, 0.66);
    const s = Math.sin(a), c = Math.cos(a), b = pos.length / 3;
    for (let k = 0; k <= K; k++) {
      const t = k / K;
      const d = len * t, y = 0.02 + up * Math.sin(t * 2.3);
      const w = 0.17 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)) * (k % 2 ? 1 : 0.5);
      // Жилка посередине чуть ниже краёв; зубцы смотрят к концу вайи
      for (const e of [-1, 0, 1]) {
        const dd = d + (e ? w * 0.35 : 0);
        pos.push(s * dd + c * w * e, y + (e ? w * 0.22 : 0), c * dd - s * w * e);
        uv.push(0.5 + e * 0.5, t * 2);
        const g = (e ? 1 : 0.8) * (0.5 + 0.6 * t);
        col.push(g, g, g * 0.9);
      }
      if (k) for (const e of [0, 1]) {
        const p = b + (k - 1) * 3 + e;
        idx.push(p, p + 1, p + 3, p + 1, p + 4, p + 3);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** В открытом мире у города всегда есть стены (хотя бы частокол): они твёрдые, внутрь — через ворота. */
const walled = (t: Town | undefined): Town | undefined => t && { ...t, walls: Math.max(1, t.walls) };

export class IslandStage implements Stage {
  readonly name = 'island';
  readonly scene = new THREE.Scene();
  readonly sun: THREE.DirectionalLight;
  shadowsDirty = true;
  private flames: Flame[] = [];
  private fireLight = new THREE.PointLight(0xff8a3a, 6, 9, 1.6);
  private portals: { x: number; z: number; disc: THREE.Mesh }[] = [];
  /** Островки и камни в воде — вокруг них шейдер моря рисует мель и пену. */
  private seaRocks: WaterRock[] = [];
  private t = 0;
  private emitT = 0;
  private paths: Vec2[][] = [];
  readonly world: WorldData;
  private butterflies: { m: THREE.Group; cx: number; cz: number; ph: number; r: number }[] = [];
  /** Открытый мир после дракона: та же природа, но карта больше и на ней три города героев. */
  readonly open: boolean;
  /** Во сколько раз карта больше острова. */
  private k: number;
  /** Множитель числа мелочей (трава, цветы, кусты) — плотность на большой карте чуть ниже. */
  private dens: number;
  readonly cities: CityModel[] = [];
  /** Кто ходит по миру (ставит движок каждый кадр): к герою ворота городов открываются заранее, к мобу — вплотную. */
  readonly walkers: { at: THREE.Vector3; hero: boolean }[] = [];
  onGate: ((e: GateEvent, x: number, z: number, lvl: number) => void) | null = null;
  /** Торговцы за рыночной лавкой каждого города. */
  private merchants: MerchantModel[] = [];
  /** Жители хуторов (крестьяне, куры) и дым из труб. */
  private farmFolk: { m: { root: THREE.Group; update(dt: number): void }; x: number; z: number }[] = [];
  private smokeTops: THREE.Vector3[] = [];
  private smoke: ChimneySmoke | null = null;
  private cityObs: Obstacle[] = [];
  private ground!: THREE.Mesh;
  /** Полуширина дороги (тракт открытого мира шире тропинки острова). */
  private roadHalf = 1;

  /** Стройка по частям (см. Stage.building). */
  building: Generator<void> | null;

  /** lazy — строить по частям: достраивает движок между кадрами или finishStage сразу. */
  constructor(world: WorldData, lazy = false) {
    this.world = world;
    this.open = world.kind === 'open';
    this.k = this.open ? (world.radius + 2.4) / 35.4 : 1;
    this.dens = this.open ? Math.min(3, this.k * this.k * 0.55) : 1;
    this.cityObs = world.obstacles.filter((o) => o.kind === 'city');
    const scene = this.scene;
    // Воздушная перспектива: даль тонет в дымке
    scene.fog = new THREE.Fog(0xc4d4dc, 55, 170);
    scene.background = skyTexture('#4f86c0', '#a9c8de', '#dce6ea');

    scene.add(new THREE.HemisphereLight(0xd8f0ff, 0x6a7a3a, 0.35));
    this.sun = makeSun(3.0, 0xfff0d2, [-26, 48, 22], 40, 2048);
    scene.add(this.sun, this.sun.target);

    this.building = this.build();
    if (!lazy) finishStage(this);
  }

  private *build(): Generator<void> {
    const { world, scene } = this;
    this.paths = this.open ? (world.cities ?? []).map(roadPoints) : world.spawns.map(pathPoints);
    this.roadHalf = this.open ? 1.25 : 0.95;
    yield* this.buildGround();
    yield* this.buildRoads();
    yield;

    const rng = new Rng(world.seed + 77);
    for (let i = 0; i < world.obstacles.length; i++) {
      yield* pacedInto(scene, () => this.buildObstacle(world.obstacles[i], rng), rng);
      if (i % 10 === 9 || world.obstacles[i].kind === 'rock' || world.obstacles[i].kind === 'pillar') yield;
    }
    if (!this.open) {
      const floor = new THREE.Mesh(rotundaFloorGeo(world.seed % 7), toon(0xb8ae98, { map: rockTex(), vertexColors: true }));
      floor.position.set(world.ruins.x, 0, world.ruins.z);
      floor.receiveShadow = true;
      scene.add(floor);
      yield;
    }
    yield;
    yield* pacedInto(scene, () => plantTrees(scene, world.obstacles.filter((o) => o.kind === 'tree')));
    yield;
    yield* this.buildDecor(rng);
    yield;
    if (!this.open) for (const s of world.spawns) { yield* pacedInto(scene, () => this.buildPortal(s), this.portals); yield; }
    yield* pacedInto(scene, () => this.buildCamp(rng), rng, this.flames);
    yield;
    if (this.open) {
      yield* forgeFolk();
      yield* this.buildOpenCamps(rng);
    }
    yield* pacedInto(scene, () => this.buildDistant(rng), rng, this.seaRocks);
    yield;
    yield* pacedInto(scene, () => this.buildShoreRocks(), this.seaRocks);
    yield;
    this.buildWater();
    // Пыльца и пушинки в лучах солнца вокруг героя (high/ultra)
    if (DETAIL.level >= 2) {
      this.scene.add(motes({ count: DETAIL.level >= 3 ? 260 : 150, color: 0xfff2c0, color2: 0xe8ffd0, size: 0.07, area: 36, height: 5, rise: 0.06, drift: 1.2, flicker: 0.6 }));
    }
    yield;

    // Неподвижные декорации склеиваем по участкам карты
    yield* bakeStaticSteps(this.scene, 12, true);
    if (this.open) {
      // Большая карта: трава, цветы, деревья и земля — по участкам, чтобы в кадр и в тени попадало только ближнее
      for (const o of [...this.scene.children])
        if ((o as THREE.InstancedMesh).isInstancedMesh) {
          splitInstanced(o as THREE.InstancedMesh, 16);
          yield;
        }
      splitMesh(this.ground, 16);
      yield;
    }
    // Города героев — у каждого своё поселение со всеми улучшениями (дома ставит setCities)
    for (const o of this.cityObs) {
      const c = new CityModel({ structures: true, army: true, outerRoad: false }, true, true);
      yield* c.baseSteps();
      c.root.position.set(o.x, 0, o.z);
      c.root.rotation.y = o.rot;
      this.scene.add(c.root);
      freeze(c.root);
      c.root.updateMatrixWorld(true);
      this.cities.push(c);
      yield;
      // Торговец у левой лавки площади — сбоку от прилавка, не под навесом (иначе сверху его не видно), лицом к площади
      const m = yield* crafted(() => new MerchantModel());
      m.root.position.set(MERCHANT_NPC.x, 0, MERCHANT_NPC.z);
      m.root.rotation.y = MERCHANT.ry;
      c.root.add(m.root);
      this.merchants.push(m);
      yield;
    }

    this.fireLight.position.set(0, 1.2, 0);
    scene.add(this.fireLight);
  }

  /** Береговая линия (на большой карте — растянутая). */
  private shore(a: number): number {
    return shoreRadius(a) * this.k;
  }

  /** Города героев: уровни поселений и цвета хозяев (по порядку игроков). */
  setCities(list: { town: Town | undefined; color: number }[]) {
    this.cities.forEach((c, i) => {
      const it = list[i];
      if (it) c.setTown(walled(it.town), it.color);
      c.root.visible = !!it;
    });
  }

  /** То же по одному дому за шаг. */
  *citySteps(list: { town: Town | undefined; color: number }[]): Generator<void> {
    for (let i = 0; i < this.cities.length; i++) {
      const c = this.cities[i];
      const it = list[i];
      if (it) yield* c.setTownSteps(walled(it.town), it.color);
      c.root.visible = !!it;
    }
  }

  /** Занятые круги (препятствия, города, хутора) по клеткам — проверок места под траву и цветы десятки тысяч. */
  private busyGrid: Map<number, { x: number; z: number; r: number }[]> | null = null;

  /** Вытоптанная земля стоянок: трава и цветы на ней почти не растут. */
  private trodden(x: number, z: number): boolean {
    for (const c of this.world.camps ?? []) {
      const r = c.boss ? 5.3 : 2.6, dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
  }

  private isFree(x: number, z: number, pad: number, pathW = 1.6): boolean {
    const CELL = 8;
    const key = (cx: number, cz: number) => (cx + 512) * 1024 + cz + 512;
    if (!this.busyGrid) {
      this.busyGrid = new Map();
      const discs = [
        ...this.world.obstacles.map((o) => ({ x: o.x, z: o.z, r: o.kind === 'city' ? CITY_R : o.r })),
        ...(this.world.farms ?? []).map((f) => ({ x: f.x, z: f.z, r: FARM_R - 0.4 })),
      ];
      for (const o of discs) {
        const e = o.r + 1; // наибольший отступ pad
        for (let cx = Math.floor((o.x - e) / CELL); cx <= Math.floor((o.x + e) / CELL); cx++)
          for (let cz = Math.floor((o.z - e) / CELL); cz <= Math.floor((o.z + e) / CELL); cz++) {
            const l = this.busyGrid.get(key(cx, cz));
            if (l) l.push(o);
            else this.busyGrid.set(key(cx, cz), [o]);
          }
      }
    }
    const near = this.busyGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (near) for (const o of near) if (Math.hypot(o.x - x, o.z - z) < o.r + pad) return false;
    return this.pathDist(x, z) >= pathW + this.roadHalf - 0.95;
  }

  /** Расстояние до ближайшей тропы; дальше 4 м — просто «далеко» (99). */
  private pathDist(x: number, z: number): number {
    let d = 99;
    const at = { x, z };
    for (const p of this.paths)
      for (let i = 0; i < p.length - 1; i++) {
        const a = p[i];
        const b = p[i + 1];
        if (x < Math.min(a.x, b.x) - 4 || x > Math.max(a.x, b.x) + 4 || z < Math.min(a.z, b.z) - 4 || z > Math.max(a.z, b.z) + 4) continue;
        d = Math.min(d, distToSeg(at, a, b));
      }
    return d;
  }

  private *buildGround(): Generator<void> {
    // На высоких уровнях сетка гуще: края троп и пятна травы мягче
    const rings = Math.round([0, 70, 92, 120][DETAIL.level] * (this.open ? 1.6 : 1));
    const segs = Math.round([0, 160, 220, 300][DETAIL.level] * (this.open ? 1.5 : 1));
    // Контактные тени: под кронами, у камней, палаток и пней земля темнее (запечённое затенение)
    const occluders = this.world.obstacles
      .filter((o) => o.kind !== 'pond' && o.kind !== 'campfire' && o.kind !== 'city')
      .map((o) => ({ x: o.x, z: o.z, r: o.kind === 'tree' ? 1.7 * o.scale : o.r, soft: o.kind === 'tree' ? 1.6 * o.scale : 0.9, k: o.kind === 'tree' ? 0.34 : 0.42 }));
    const maxR = 40 * this.k + 2.2; // откос пляжа целиком: до полной глубины
    // Сетка тенеотбрасывателей: каждой вершине — только соседи (на большой карте их сотни)
    const CELL = 6;
    const occGrid = new Map<string, typeof occluders>();
    for (const o of occluders) {
      const ext = o.r * 0.55 + o.soft;
      for (let gx = Math.floor((o.x - ext) / CELL); gx <= Math.floor((o.x + ext) / CELL); gx++)
        for (let gz = Math.floor((o.z - ext) / CELL); gz <= Math.floor((o.z + ext) / CELL); gz++) {
          const key = `${gx},${gz}`;
          let l = occGrid.get(key);
          if (!l) occGrid.set(key, (l = []));
          l.push(o);
        }
    }
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const uvs: number[] = [];
    // 1 — трава (текстура травинок), 0 — песок/тропа/камень (текстура песка)
    const detail: number[] = [];
    const c = new THREE.Color();
    const grassA = new THREE.Color(0x6a9a48);
    const grassB = new THREE.Color(0x557f3a);
    const grassC = new THREE.Color(0x7fa456);
    const dirt = new THREE.Color(0xa0835a);
    const dirtEdge = new THREE.Color(0x86683f);
    const sand = new THREE.Color(0xd8c79a);
    const wet = new THREE.Color(0x9a8058);
    const corrupt = new THREE.Color(0x6a4f86);
    const ruinSoil = new THREE.Color(0x85795c);
    const { pond, ruins, spawns } = this.world;
    pos.push(0, 0, 0);
    col.push(dirt.r, dirt.g, dirt.b);
    uvs.push(0, 0);
    detail.push(0);
    const ring = (i: number) => {
      const rr = Math.pow(i / rings, 0.85) * maxR;
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2;
        const jitter = (Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1;
        const r = rr + (i < rings ? jitter * 0.12 : 0);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const sr = this.shore(a);
        let y = 0;
        y = shelfY(r - sr);
        y += noise2(x * 2, z * 2) * 0.05;
        // Под городами земля ровная — площадь и дорожки лежат без провалов
        for (const o of this.cityObs) {
          const dc = Math.hypot(x - o.x, z - o.z);
          if (dc < CITY_R + 2) y *= Math.max(0, (dc - CITY_R) / 2);
        }
        // Под дорогами земля ровная — лента лежит без провалов
        const pdy = this.pathDist(x, z);
        if (pdy < this.roadHalf + 1.2) y *= Math.max(0, (pdy - this.roadHalf - 0.4) / 0.8);
        pos.push(x, y, z);
        uvs.push(x / 3.2, z / 3.2);
        let grassy = 1;
        // Цвет
        const n = noise2(x, z);
        c.copy(grassA).lerp(n > 0 ? grassC : grassB, Math.abs(n) * 0.8);
        // Под дорогой — земля (её рисует лента дороги поверх), вокруг — вытоптанная трава
        const pd = pdy;
        const rh = this.roadHalf;
        if (pd < rh + 0.9) c.lerp(pd < rh ? dirt : dirtEdge, pd < rh ? 0.85 : 0.35 * (1 - (pd - rh) / 0.9));
        if (pd < rh + 0.3) grassy = Math.min(grassy, Math.max(0, (pd - rh + 0.3) / 0.6));
        const cd = Math.hypot(x, z);
        if (cd < 3.6) c.lerp(dirt, Math.min(1, (3.6 - cd) / 0.8));
        if (cd < 3.6) grassy = Math.min(grassy, Math.max(0, (cd - 2.8) / 0.8));
        if (!this.open) {
          for (const s of spawns) {
            const d = Math.hypot(x - s.x, z - s.z);
            if (d < 3.6) c.lerp(corrupt, Math.min(1, (3.6 - d) / 1.4) * 0.85);
          }
        } else {
          // Вытоптанные стоянки мобов и логова боссов
          for (const cp of this.world.camps ?? []) {
            const cr = cp.boss ? 6 : 3.2;
            const d = Math.hypot(x - cp.x, z - cp.z);
            if (d < cr) {
              c.lerp(cp.boss ? dirtEdge : dirt, Math.min(1, (cr - d) / 1.5) * (cp.boss ? 0.9 : 0.6));
              grassy = Math.min(grassy, Math.max(0, (d - cr + 1.5) / 1.5));
            }
          }
          // Луга вокруг городов светлее и ровнее
          for (const o of this.cityObs) {
            const d = Math.hypot(x - o.x, z - o.z);
            if (d < CITY_R + 1) c.lerp(grassC, 0.35);
          }
        }
        const rd = this.open ? 99 : Math.hypot(x - ruins.x, z - ruins.z);
        if (rd < 5.4) {
          // Земля под полом руин: каменная пыль, край неровный — трава подступает к плитам
          const k = THREE.MathUtils.smoothstep(4.75 - rd + noise2(x * 1.3, z * 1.3) * 0.7, 0, 0.8);
          c.lerp(ruinSoil, 0.7 * k);
          grassy = Math.min(grassy, 1 - k);
        }
        const pdd = Math.hypot(x - pond.x, z - pond.z);
        if (pdd < pond.r + 0.9) c.lerp(new THREE.Color(0x456f34), 0.5);
        if (r > sr - 2.4) c.lerp(sand, Math.min(1, (r - sr + 2.4) / 1.2));
        // Песок, до которого докатываются волны, — мокрый и тёмный, кромка неровная
        const wetD = r - sr - 0.35 + noise2(x * 3.1, z * 3.1) * 0.22;
        if (wetD > 0) c.lerp(wet, Math.min(1, wetD / 0.45));
        if (r > sr - 2.4) grassy = Math.min(grassy, Math.max(0, 1 - (r - sr + 2.4) / 1.2));
        let ao = 0;
        for (const o of occGrid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
          const dd = Math.hypot(x - o.x, z - o.z) - o.r * 0.55;
          if (dd < o.soft) ao = Math.max(ao, o.k * (1 - Math.max(0, dd) / o.soft) ** 1.6);
        }
        if (ao > 0) c.multiplyScalar(1 - ao);
        col.push(c.r, c.g, c.b);
        detail.push(grassy);
      }
    };
    for (let i = 1; i <= rings; i++) {
      ring(i);
      if (i % 8 === 0) yield;
    }
    for (let j = 0; j < segs; j++) idx.push(0, 1 + ((j + 1) % segs), 1 + j);
    for (let i = 1; i < rings; i++) {
      for (let j = 0; j < segs; j++) {
        const a = 1 + (i - 1) * segs + j;
        const b = 1 + (i - 1) * segs + ((j + 1) % segs);
        const c2 = 1 + i * segs + j;
        const d = 1 + i * segs + ((j + 1) % segs);
        idx.push(a, b, c2, b, d, c2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('detail', new THREE.Float32BufferAttribute(detail, 1));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, yield* paced(() => groundMat()));
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.ground = ground;
  }

  /** Дороги и тропы — ленты с фактурой поверх земли; у костра — вытоптанная поляна; у ворот городов — мостовая. */
  private *buildRoads(): Generator<void> {
    const half = this.roadHalf;
    const mat = yield* paced(() => trackMat(trackTex(this.open ? 'road' : 'trail')));
    if (this.open) yield* paced(() => trackMat(cobbleTex(), 0xb2a89a));
    for (const p of this.paths) {
      yield;
      const curve = new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(q.x, 0, q.z)), false, 'centripetal');
      // У перекрёстка лента растворяется в поляне, у портала острова — в порченой земле
      // В открытом мире грунт уходит под мостовую у ворот и там растворяется
      const L = curve.getLength();
      const rib = ribbon(curve, half, 0.5, mat, { vLen: 5, from: 1.5, to: this.open ? L - 6 : L, fadeIn: 2.5, fadeOut: 2.5 });
      if (rib) this.scene.add(rib);
      if (this.open) this.buildCobble(curve);
    }
    yield;
    // Вытоптанная поляна у костра
    this.scene.add(dirtPatch(4.2, 0.021));
  }

  /** Последние метры тракта перед воротами — мостовая с бордюром из тёсаного камня; вдаль она растворяется в земле. */
  private buildCobble(curve: THREE.CatmullRomCurve3) {
    const L = curve.getLength();
    const len = 11;
    const half = 1.3;
    const mat = trackMat(cobbleTex(), 0xb2a89a);
    const cob = ribbon(curve, half, 0.12, mat, { vLen: 1.6, uScale: 1.6, from: L - len, to: L - 0.4, fadeIn: 3.5, y: 0.024, jitter: 0.15 });
    if (!cob) return;
    cob.renderOrder = -3; // поверх дорог, но под огнём и дымом
    this.scene.add(cob);
    const curb = new THREE.Group();
    const P = new THREE.Vector3();
    const T = new THREE.Vector3();
    const ash = ashlarTex();
    for (let d = L - len + 3; d < L - 0.6; d += 0.42) {
      curve.getPointAt(d / L, P);
      curve.getTangentAt(d / L, T);
      const nx = -T.z, nz = T.x, nl = Math.hypot(nx, nz) || 1;
      for (const sg of [-1, 1]) {
        const k = Math.round(d * 7 + sg) % 3;
        curb.add(part(wbox(0.38, 0.1, 0.2, 1), [0x9a9088, 0x8a8078, 0xa49a8e][(k + 3) % 3], { pos: [P.x + (nx / nl) * sg * (half + 0.06), 0.04, P.z + (nz / nl) * sg * (half + 0.06)], rot: [0, Math.atan2(T.x, T.z) + Math.PI / 2, 0], map: ash, outline: false }));
      }
    }
    this.scene.add(curb);
    bakeStatic(curb, 40, true);
  }

  private buildWater() {
    const water = new THREE.Mesh(seaGeometry((a) => this.shore(a), this.open), waterMaterial({ deep: 0x12405f, mid: 0x1f7f92, shallow: 0x5cc4bc, sand: 0xd8c79a, rocks: this.seaRocks }));
    water.position.y = WATER_Y;
    this.scene.add(water);
    // Пруд
    const p = this.world.pond;
    if (p.r <= 0) return;
    const pondM = new THREE.Mesh(pondGeometry(p.r), waterMaterial({ deep: 0x173f4a, mid: 0x24606a, shallow: 0x4c8a78, sand: 0x6a6a44, pond: true }));
    pondM.position.set(p.x, 0.04, p.z);
    this.scene.add(pondM);
    // Берег пруда: полоса влажной земли и обкладка из валунов
    const rim = new THREE.Mesh(new THREE.RingGeometry(p.r - 0.15, p.r + 0.3, 40).rotateX(-Math.PI / 2), toon(0x5c4c30));
    rim.position.set(p.x, 0.045, p.z);
    this.scene.add(rim);
    const st = new Rng(this.world.seed + 6);
    const ns = Math.round(p.r * 7);
    for (let i = 0; i < ns; i++) {
      const a = ((i + st.range(-0.25, 0.25)) / ns) * Math.PI * 2;
      const s = st.range(0.17, 0.34);
      const d = p.r + 0.14 + st.range(-0.08, 0.1);
      this.scene.add(part(boulderGeo(st.int(1, 9), i % 3 === 0, true), st.pick([0x8c8e88, 0x7c7e7a, 0x9a9486]), { pos: [p.x + Math.cos(a) * d, 0.02, p.z + Math.sin(a) * d], scale: [s * 1.2, s * 0.8, s], rot: [0, st.range(0, 6), 0], outline: false, map: rockTex(), vertexColors: true }));
    }
    const rng = new Rng(this.world.seed + 5);
    // Кувшинки
    for (let i = 0; i < 6; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(0.5, p.r - 0.6);
      const pad = new THREE.Mesh(new THREE.CircleGeometry(0.35, 12, 0.3, Math.PI * 2 - 0.6).rotateX(-Math.PI / 2), toon(0x3a6a30, { side: THREE.DoubleSide }));
      pad.position.set(p.x + Math.cos(a) * d, 0.07, p.z + Math.sin(a) * d);
      pad.rotation.y = rng.range(0, 6);
      this.scene.add(pad);
      if (i % 2 === 0) {
        const fl = part(G.sphere(0.1, 8, 6), 0xff9ad0, { pos: [pad.position.x, 0.14, pad.position.z], scale: [1, 0.6, 1], outline: 0.015 });
        this.scene.add(fl);
      }
    }
    // Камыши
    for (let i = 0; i < 14; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = p.r + rng.range(-0.2, 0.3);
      const g = new THREE.Group();
      g.add(part(G.cyl(0.025, 0.035, 1.1, 5), 0x5a9a3a, { pos: [0, 0.55, 0], outline: false }));
      g.add(part(G.capsule(0.06, 0.18), 0x7a4a26, { pos: [0, 1.05, 0], outline: 0.015 }));
      g.position.set(p.x + Math.cos(a) * d, 0, p.z + Math.sin(a) * d);
      g.rotation.set(rng.range(-0.15, 0.15), 0, rng.range(-0.15, 0.15));
      this.scene.add(g);
    }
  }

  private buildObstacle(o: Obstacle, rng: Rng) {
    const s = this.scene;
    switch (o.kind) {
      case 'rock': {
        const g = new THREE.Group();
        const mossy = rng.chance(0.65);
        const tint = rng.pick([0x8c8e8c, 0x86888a, 0x958f84]);
        const m = new THREE.Mesh(boulderGeo(Math.round(o.x * 7 + o.z * 13), mossy), toon(tint, { map: rockTex(), vertexColors: true }));
        m.scale.set(o.r * 1.15, o.r * rng.range(0.75, 1.05), o.r * 1.05);
        m.position.y = o.r * 0.3;
        m.rotation.set(0, o.rot, 0);
        m.castShadow = m.receiveShadow = true;
        g.add(m);
        // Осколки у подножия
        const n = rng.int(1, 3);
        for (let i = 0; i < n; i++) {
          const a = rng.range(0, Math.PI * 2);
          const sm = new THREE.Mesh(boulderGeo((i * 31 + Math.abs(Math.round(o.x))) % 12, false, true), toon(tint, { map: rockTex(), vertexColors: true }));
          const k = o.r * rng.range(0.18, 0.34);
          sm.scale.set(k * 1.2, k * 0.8, k);
          sm.position.set(Math.cos(a) * o.r * 1.05, k * 0.25, Math.sin(a) * o.r * 1.05);
          sm.rotation.y = rng.range(0, 6);
          sm.castShadow = DETAIL.level >= 2;
          g.add(sm);
        }
        g.position.set(o.x, 0, o.z);
        s.add(g);
        break;
      }
      case 'stump': {
        const g = new THREE.Group();
        g.add(stumpProp(Math.round(o.x * 3 + o.z), rng.chance(0.6)));
        g.traverse((q) => ((q as THREE.Mesh).isMesh && (q.castShadow = q.receiveShadow = true)));
        g.position.set(o.x, 0, o.z);
        g.rotation.y = o.rot;
        s.add(g);
        break;
      }
      case 'pillar': {
        const g = new THREE.Group();
        const h = 2.6 * o.scale;
        const broken = o.variant === 1;
        const seed = Math.abs(Math.round(o.x * 3 + o.z * 5)) % 23 + 1;
        const stone = () => toon(0xcabfa8, { map: rockTex(), vertexColors: true });
        const put = (geo: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rz = 0) => {
          const m = new THREE.Mesh(geo, stone());
          m.position.set(x, y, z);
          m.rotation.set(0, ry, rz);
          m.castShadow = m.receiveShadow = true;
          g.add(m);
          return m;
        };
        if (!broken) put(columnGeo(h, seed, o.variant === 2 ? 1 : 0.55), 0, 0, 0);
        else {
          put(stumpColumnGeo(h * 0.55 + 0.3, seed, 0.8), 0, 0, 0);
          // Упавший барабан, осевший в землю, и осколки
          put(drumGeo(1.05, seed + 1, 0.75), 1.25, 0.34, 0.35, 0.6 + (seed % 5) * 0.2, 0.04);
          for (let i = 0; i < 4; i++) {
            const a = 0.9 + i * 1.45 + seed, k = 0.1 + ((seed + i * 3) % 5) * 0.025;
            put(boulderGeo((seed + i) % 12, i % 2 === 0, true), Math.cos(a) * 0.85, k * 0.3, Math.sin(a) * 0.85, a).scale.set(k * 1.2, k * 0.8, k);
          }
        }
        // Плющ
        const top = (broken ? h * 0.55 : h) * 0.8;
        const vine: [number, number, number][] = [];
        for (let k = 0; k <= 8; k++) {
          const a = 0.3 + k * 0.28;
          vine.push([Math.cos(a) * 0.475, 0.25 + (top * k) / 8, Math.sin(a) * 0.475]);
        }
        g.add(part(tube(`ivy${broken}|${o.scale.toFixed(2)}`, vine, 0.022, 0.01, 5, 24), 0x4a6a2a, { outline: false }));
        if (fine()) {
          const leaves = new THREE.Mesh(leafCards(vine.map(([x, y, z], k) => [x, y, z, 0.1 - k * 0.005]), 34, 0.26, 23), swayToon(0x7aa842, 0.008, { map: leafCardTex(), alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true }));
          leaves.userData.noBake = true;
          g.add(leaves);
        } else for (let k = 1; k < 8; k += 2) g.add(part(G.sphere(0.12, 6, 5), 0x4f9a3a, { pos: vine[k], scale: [1, 1, 0.5], outline: false }));
        g.position.set(o.x, 0, o.z);
        g.rotation.y = o.rot;
        s.add(g);
        break;
      }
      case 'tent': {
        const g = buildTent(o.variant === 0 ? 0xa84a3a : 0x3a5a8a, o.variant ?? 0);
        g.position.set(o.x, 0, o.z);
        g.rotation.y = Math.atan2(-o.x, -o.z);
        s.add(g);
        break;
      }
      default:
        break;
    }
  }

  private *buildDecor(rng: Rng): Generator<void> {
    const dummy = new THREE.Object3D();
    const R = this.world.radius;
    // Трава
    const tuft = grassTuft();
    // Трава — самая «дорогая» мелочь (по 6 треугольников на травинку), поэтому своя шкала
    const grassN = Math.round([0, 2600, 3700, 6000][DETAIL.level] * this.dens);
    const grass = new THREE.InstancedMesh(tuft, grassMat(), grassN);
    const grassCol = GRASS_COL();
    const gc = new THREE.Color();
    let n = 0;
    for (let tries = 0; tries < grassN * 3 && n < grassN; tries++) {
      if (tries % 1024 === 1023) yield;
      const a = rng.range(0, Math.PI * 2);
      const d = Math.sqrt(rng.next()) * (R + 0.5);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (d > this.shore(a) - 2.6) continue;
      if (!this.isFree(x, z, 0.3, 1.2) || (this.trodden(x, z) && rng.next() < 0.93)) continue;
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, rng.range(0, 6.28), 0);
      dummy.scale.setScalar(rng.range(0.7, 1.4));
      dummy.updateMatrix();
      grass.setMatrixAt(n, dummy.matrix);
      grass.setColorAt(n, gc.set(rng.pick(grassCol)));
      n++;
    }
    grass.count = n;
    grass.receiveShadow = true;
    this.scene.add(grass);
    yield;

    // Цветы
    const flowerN = Math.round(count(420) * this.dens);
    const flowers: Sprout[] = [];
    const fcolors = [0xc85a6a, 0xe0c040, 0xeeeee6, 0x9a6ad0, 0x5a90d0, 0xd08a3a];
    n = 0;
    for (let tries = 0; tries < flowerN * 4 && n < flowerN; tries++) {
      if (tries % 1024 === 1023) yield;
      // Цветы растут полянками
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(5, R - 2);
      const cx = Math.cos(a) * d;
      const cz = Math.sin(a) * d;
      const col = rng.pick(fcolors);
      for (let k = 0; k < 7 && n < flowerN; k++) {
        const x = cx + rng.range(-1.4, 1.4);
        const z = cz + rng.range(-1.4, 1.4);
        if (!this.isFree(x, z, 0.4, 1.3) || this.trodden(x, z)) continue;
        flowers.push({ x, z, tx: rng.range(-0.15, 0.15), rot: rng.range(0, 6.28), tz: rng.range(-0.15, 0.15), scale: rng.range(0.8, 1.3), color: col });
        n++;
      }
    }
    plantFlowers(this.scene, flowers);
    yield;

    // Кусты
    const bushN = Math.round(count(55) * this.dens);
    const bushes: Sprout[] = [];
    n = 0;
    for (let tries = 0; tries < 600 * this.dens && n < bushN; tries++) {
      if (tries % 1024 === 1023) yield;
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(7, R - 1);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (d > this.shore(a) - 2.5 || !this.isFree(x, z, 1.0, 1.8)) continue;
      // Не на стоянках: иначе куст растёт сквозь шатёр или посреди логова
      if ((this.world.camps ?? []).some((c) => Math.hypot(x - c.x, z - c.z) < (c.boss ? 9.5 : 5.6))) continue;
      bushes.push({ x, z, rot: rng.range(0, 6.28), scale: rng.range(0.7, 1.2), color: rng.pick([0x3a6a30, 0x447a36, 0x335f2c]), berries: rng.chance(0.35) });
      n++;
    }
    plantBushes(this.scene, bushes);
    yield;

    // Грибы и камешки
    const mushN = Math.round(count(50) * this.dens);
    const lush = DETAIL.level >= 2;
    const caps = lush ? new THREE.InstancedMesh(mushroomGeo(), tintToon(0), mushN) : new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.17, 0), toon(0xffffff), mushN);
    const mstems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.07, 0.18, 6).translate(0, 0.09, 0), toon(0xfff2d6), mushN);
    n = 0;
    for (let tries = 0; tries < 400 && n < mushN; tries++) {
      if (tries % 1024 === 1023) yield;
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(6, R - 2);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (!this.isFree(x, z, 0.3, 1.3) || this.trodden(x, z)) continue;
      dummy.position.set(x, 0, z);
      // Каждый гриб чуть наклонён и повёрнут по-своему
      dummy.rotation.set(Math.sin(x * 5) * 0.16, x * 3, Math.sin(z * 5) * 0.16);
      dummy.scale.setScalar(rng.range(0.7, 1.5));
      dummy.updateMatrix();
      caps.setMatrixAt(n, dummy.matrix);
      mstems.setMatrixAt(n, dummy.matrix);
      caps.setColorAt(n, gc.set(rng.pick([0xb8453a, 0xb8453a, 0xb07a40, 0x8a6a5a])));
      n++;
    }
    caps.count = mstems.count = n;
    this.scene.add(caps);
    if (!lush) this.scene.add(mstems);
    yield;

    const pebN = 160;
    const pebbles = new THREE.InstancedMesh(pebbleGeo(1), toon(0xb0aca4, { vertexColors: true }), pebN);
    n = 0;
    for (let tries = 0; tries < 800 && n < pebN; tries++) {
      if (tries % 1024 === 1023) yield;
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(2, R + 1);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (!this.isFree(x, z, 0.2, 0.3)) continue;
      dummy.position.set(x, 0.03, z);
      dummy.rotation.set(rng.range(0, 3), rng.range(0, 3), 0);
      dummy.scale.set(rng.range(0.6, 1.6), rng.range(0.4, 0.8), rng.range(0.6, 1.4)).multiplyScalar(0.14);
      dummy.updateMatrix();
      pebbles.setMatrixAt(n++, dummy.matrix);
    }
    pebbles.count = n;
    this.scene.add(pebbles);
    yield;

    // Камни по краям троп: тропа читается утоптанной дорожкой, а не пятном цвета
    const edgeN = count(110);
    const edge = new THREE.InstancedMesh(pebbleGeo(2), toon(0x9c958a, { vertexColors: true }), edgeN);
    n = 0;
    for (const p of this.paths) {
      for (let i = 0; i < p.length - 1 && n < edgeN; i++) {
        const a = p[i];
        const b = p[i + 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const steps = Math.ceil(len / 0.9);
        for (let k = 0; k < steps && n < edgeN; k++) {
          if (!rng.chance(0.55)) continue;
          const t = (k + rng.next()) / steps;
          const side = rng.chance(0.5) ? 1 : -1;
          const off = (this.roadHalf + rng.range(0.15, 0.55)) * side;
          const x = a.x + (b.x - a.x) * t + (-(b.z - a.z) / len) * off;
          const z = a.z + (b.z - a.z) * t + ((b.x - a.x) / len) * off;
          let hit = false;
          for (const o of this.world.obstacles) if (Math.hypot(o.x - x, o.z - z) < (o.kind === 'city' ? CITY_R : o.r) + 0.2) hit = true;
          if (hit) continue;
          dummy.position.set(x, 0.02, z);
          dummy.rotation.set(rng.range(0, 3), rng.range(0, 3), 0);
          dummy.scale.set(rng.range(0.6, 1.5), rng.range(0.35, 0.7), rng.range(0.6, 1.3)).multiplyScalar(0.16);
          dummy.updateMatrix();
          edge.setMatrixAt(n, dummy.matrix);
          edge.setColorAt(n, gc.set(rng.pick([0xffffff, 0xe8e2d8, 0xd4ccbe])));
          n++;
        }
      }
    }
    edge.count = n;
    edge.receiveShadow = true;
    this.scene.add(edge);
    yield;

    // Опавшие листья и хвоя под деревьями
    const trees = this.world.obstacles.filter((o) => o.kind === 'tree');
    const litterN = count(trees.length * 9);
    const leaf = new THREE.InstancedMesh(fallenLeaf(), toon(0xffffff, { side: THREE.DoubleSide, vertexColors: true }), litterN);
    n = 0;
    for (const t of trees) {
      const per = Math.round(litterN / Math.max(1, trees.length));
      for (let k = 0; k < per && n < litterN; k++) {
        const a = rng.range(0, Math.PI * 2);
        const d = rng.range(0.5, 1.9) * t.scale;
        const x = t.x + Math.cos(a) * d;
        const z = t.z + Math.sin(a) * d;
        dummy.position.set(x, 0.025, z);
        dummy.rotation.set(rng.range(-0.2, 0.2), rng.range(0, 6.28), rng.range(-0.2, 0.2));
        dummy.scale.setScalar(rng.range(0.7, 1.5));
        dummy.updateMatrix();
        leaf.setMatrixAt(n, dummy.matrix);
        const pal = t.variant === 0 ? [0x5a4a2a, 0x6a5430, 0x4a3e24] : t.variant === 2 ? [0xc8a83a, 0xb89a34, 0x9a8a3a] : [0x8a6a30, 0x6a7a34, 0xa07a3a, 0x5a6a2c];
        leaf.setColorAt(n, gc.set(rng.pick(pal)));
        n++;
      }
    }
    leaf.count = n;
    leaf.receiveShadow = true;
    this.scene.add(leaf);
    yield;

    // Фонари вдоль тропинок
    for (const p of this.paths) {
      for (const i of [Math.round(p.length * 0.4), Math.round(p.length * 0.7)]) {
        const a = p[i];
        const b = p[i + 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const x = a.x + (-(b.z - a.z) / len) * (this.roadHalf + 0.65);
        const z = a.z + ((b.x - a.x) / len) * (this.roadHalf + 0.65);
        if (!this.isFree(x, z, 0.5, 1.4)) continue;
        const g = lanternPost();
        const lamp = g.getObjectByName('lamp')!;
        g.traverse((q) => ((q as THREE.Mesh).isMesh && (q.castShadow = true)));
        const halo = new THREE.Mesh(G.sphere(0.46, 16, 12), haloGlow(0xffc35a, 0.5));
        halo.position.copy(lamp.position);
        g.add(halo);
        g.position.set(x, 0, z);
        g.rotation.y = rng.range(0, 6);
        this.scene.add(g);
      }
    }

    // Бабочки
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Group();
      const col = rng.pick([0xffe14a, 0xff7ab0, 0x7ad0ff, 0xffffff]);
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(butterflyWing(s), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, vertexColors: true }));
        w.position.x = s * 0.008;
        w.name = s < 0 ? 'wl' : 'wr';
        m.add(w);
      }
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(6, 28 * this.k);
      this.butterflies.push({ m, cx: Math.cos(a) * d, cz: Math.sin(a) * d, ph: rng.range(0, 10), r: rng.range(1.5, 3.5) });
      this.scene.add(m);
    }
  }

  private buildPortal(s: Vec2) {
    const { group, disc } = portalGate(this.portals.length);
    group.position.set(s.x, 0, s.z);
    group.rotation.y = Math.atan2(-s.x, -s.z);
    this.scene.add(group);
    this.portals.push({ x: s.x, z: s.z, disc });
  }

  private buildCamp(rng: Rng) {
    const s = this.scene;
    // Костёр
    s.add(firePit(0.66, 1));
    const flame = new Flame(1);
    flame.group.position.y = 0.1;
    s.add(flame.group);
    this.flames.push(flame);
    // Брёвна-скамейки боком к огню — в промежутках между местами, где герои начинают волну (Game.placeAtCamp)
    for (const a of [0.97, 2.17, 4.71]) {
      const log = logProp(0.22, 1.6, Math.round(a * 10));
      log.position.set(Math.cos(a) * 1.75, 0.2, Math.sin(a) * 1.75);
      log.rotation.order = 'YXZ';
      log.rotation.set(Math.PI / 2, -a, 0);
      log.traverse((q) => ((q as THREE.Mesh).isMesh && (q.castShadow = q.receiveShadow = true)));
      s.add(log);
    }
    // Указатель
    const sign = signPost(3);
    sign.rotation.y = 0.25;
    sign.traverse((q) => ((q as THREE.Mesh).isMesh && (q.castShadow = true)));
    sign.position.set(2.0, 0, -2.3);
    s.add(sign);
    // Бочки и ящики у палаток
    for (const [x, z] of [
      [-5.6, -1.8],
      [6.1, -1.6],
    ]) {
      const b = barrelProp();
      b.position.set(x, 0, z);
      b.rotation.y = rng.range(0, 6);
      const crate = crateProp();
      crate.position.set(x + 0.85 * Math.sign(x), 0, z + 0.4);
      crate.rotation.y = rng.range(0, 1);
      for (const q of [b, crate]) {
        q.traverse((o) => ((o as THREE.Mesh).isMesh && (o.castShadow = o.receiveShadow = true)));
        s.add(q);
      }
    }
  }

  // ------------------------------------------------------------------ открытый мир: лагеря, логова, поля

  /** Обустройство лагерей стай и логов боссов (без столкновений — только вид, середина лагеря свободна). */
  private *buildOpenCamps(rng: Rng): Generator<void> {
    const s = this.scene;
    for (const cp of this.world.camps ?? []) {
      const g = new THREE.Group();
      g.position.set(cp.x, 0, cp.z);
      // Лицом к центру карты: вещи — на дальней стороне
      g.rotation.y = Math.atan2(-cp.x, -cp.z) + Math.PI;
      const kind = cp.pack[0];
      if (kind === 'bandit') yield* this.furnish(g, rng, (to, r) => this.banditCamp(to, r));
      else if (kind === 'direwolf') yield* this.furnish(g, rng, (to, r) => this.wolfDen(to, r));
      else if (kind === 'boar') yield* this.furnish(g, rng, (to, r) => this.boarWallow(to, r));
      else if (kind === 'ogre') yield* this.furnish(g, rng, (to, r) => this.ogreLair(to, r));
      else if (kind === 'treant') yield* this.treantGrove(g, rng);
      g.traverse((o) => ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
      // Вещи лагеря не ложатся на дорогу (лагерь может стоять у обочины)
      g.updateMatrixWorld(true);
      const wp = new THREE.Vector3();
      for (const ch of [...g.children]) {
        ch.getWorldPosition(wp);
        if (this.pathDist(wp.x, wp.z) < this.roadHalf + 0.9) ch.removeFromParent();
      }
      s.add(g);
      yield;
      yield* bakeStaticSteps(g, 40, true);
    }
    for (const [i, f] of (this.world.farms ?? []).entries()) {
      yield* this.buildFarm(f, rng, i);
      yield;
    }
    if (this.smokeTops.length) {
      this.smoke = new ChimneySmoke(this.smokeTops);
      const holder = new THREE.Group();
      holder.userData.dynamic = true;
      holder.add(this.smoke.mesh);
      this.scene.add(holder);
    }
    // Указатели на дорогах от перекрёстка к городам
    for (const p of this.paths) {
      const m = p[Math.floor(p.length * 0.5)];
      const n = p[Math.floor(p.length * 0.5) + 1] ?? m;
      const dx = n.x - m.x, dz = n.z - m.z;
      const l = Math.hypot(dx, dz) || 1;
      const sign = signPost(5);
      sign.position.set(m.x - (dz / l) * (this.roadHalf + 0.8), 0, m.z + (dx / l) * (this.roadHalf + 0.8));
      sign.rotation.y = Math.atan2(dx, dz) - Math.PI / 2;
      s.add(sign);
      bakeStatic(sign, 40, true);
    }
  }

  /** Обставить лагерь порциями: сперва лепка его вещей на пробной расстановке, потом настоящая — с теми же случайными числами. */
  private *furnish(g: THREE.Group, rng: Rng, make: (to: THREE.Group, r: Rng) => void): Generator<void> {
    const dry = new Rng(1), n = this.flames.length;
    yield* sculptAhead(() => {
      dry.state = rng.state;
      try {
        make(new THREE.Group(), dry);
      } finally {
        this.flames.length = n;
      }
    });
    yield* pacedInto(g, () => make(g, rng), rng, this.flames);
  }

  /** Стоянка разбойников: палатки, костёр с котелком, ящики, стойка с оружием, колья. */
  private banditCamp(g: THREE.Group, rng: Rng) {
    for (const [a, col] of [[-0.6, 0xc8a878], [0.7, 0xa8784e]] as const) {
      const t = ridgeTent(col, a > 0 ? 1 : 2);
      t.position.set(Math.sin(a) * 3.4, 0, Math.cos(a) * 3.4);
      t.rotation.y = a + Math.PI;
      g.add(t);
    }
    // Костёр с котелком на треноге
    const fx = 0, fz = -1.6;
    const pit = firePit(0.52, 4);
    pit.position.set(fx, 0, fz);
    g.add(pit);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      g.add(part(G.cyl(0.025, 0.025, 1.3, 4), 0x3a2a1e, { pos: [fx + Math.cos(a) * 0.35, 0.6, fz + Math.sin(a) * 0.35], rot: [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35], outline: false }));
    }
    g.add(part(lathe('pot', [[0.0, -0.18], [0.16, -0.16], [0.22, -0.02], [0.2, 0.12], [0.17, 0.14]], 12), 0x2a2a2e, { pos: [fx, 0.62, fz], metal: 0.6, outline: false }));
    const f = new Flame(0.55);
    f.group.position.set(fx, 0.08, fz);
    g.add(f.group);
    this.flames.push(f);
    // Ящики, бочка, мешки
    for (let i = 0; i < 3; i++) {
      const c = crateProp(0.88);
      c.position.set(2.6 + (i % 2) * 0.62, Math.floor(i / 2) * 0.55, -2.1 + (i % 2) * 0.1);
      c.rotation.y = rng.range(-0.3, 0.3);
      g.add(c);
    }
    const keg = barrelProp(0.9);
    keg.position.set(-2.6, 0, -2.2);
    g.add(keg);
    for (let i = 0; i < 3; i++) {
      const sk = sackProp(i + 1);
      sk.position.set(-2.1 + (i % 2) * 0.5, 0.02, -2.65 + Math.floor(i / 2) * 0.5);
      g.add(sk);
    }
    // Стойка с оружием
    const rack = new THREE.Group();
    rack.add(part(wbox(1.2, 0.07, 0.1, 1), 0x5a3a22, { pos: [0, 0.9, 0], map: woodTex(), outline: false }));
    for (const x of [-0.55, 0.55]) rack.add(part(G.cyl(0.04, 0.05, 1.0, 5), 0x5a3a22, { pos: [x, 0.5, 0], outline: false }));
    for (let i = 0; i < 3; i++) {
      const sp = rackSpear(i);
      sp.position.set(-0.36 + i * 0.36, 0, 0.2);
      sp.rotation.x = -0.14;
      rack.add(sp);
    }
    rack.position.set(-3.4, 0, -0.6);
    rack.rotation.y = 1.2;
    g.add(rack);
    // Колья полукругом с тыла
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * 0.65 + (i / 8) * Math.PI * 0.7;
      const st = stake(1.05 + rng.range(0, 0.35), 0.085, i);
      st.position.set(Math.sin(a) * 4.5, -0.05, Math.cos(a) * 4.5);
      st.rotation.set(Math.cos(a) * 0.42, 0, -Math.sin(a) * 0.42);
      g.add(st);
    }
  }

  /** Логово волков: валуны, кости и черепа, сухое дерево. */
  private wolfDen(g: THREE.Group, rng: Rng) {
    // Глыбы полукругом: щели между ними — логово
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * 0.55 + (i / 5) * Math.PI * 0.9;
      const r = i === 2 || i === 3 ? rng.range(1.0, 1.25) : rng.range(0.6, 0.9);
      g.add(part(boulderGeo(10 + i, true), i % 2 ? 0x86827a : 0x7a766e, { pos: [Math.sin(a) * 3.4, r * 0.36, Math.cos(a) * 3.4], rot: [0, rng.range(0, 6), 0], scale: [r * 1.15, r * 0.9, r], map: rockTex(), vertexColors: true, outline: false }));
    }
    // Лёжка: примятая трава и клочья шерсти
    const lair = dirtPatch(1.35, 0.03, 0xb8a27a);
    lair.position.set(-0.6, 0, -2.0);
    lair.scale.set(1.25, 1, 0.85);
    g.add(lair);
    const ribs = ribCage(5, 0.85);
    ribs.position.set(1.7, 0, 1.5);
    ribs.rotation.y = 0.7;
    g.add(ribs);
    for (let i = 0; i < 9; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(1.4, 2.9);
      const b = boneProp(rng.range(0.3, 0.6), i);
      b.position.set(Math.cos(a) * d, 0.045, Math.sin(a) * d);
      b.rotation.y = rng.range(0, 3);
      g.add(b);
    }
    for (let i = 0; i < 2; i++) {
      const sk = skullProp(i ? 'ram' : 'man', i ? 1.1 : 0.85);
      sk.position.set(-1.8 + i * 3.2, 0.12, -2.0);
      sk.rotation.set(-0.15, rng.range(-0.8, 0.8), i ? 0.25 : -0.3);
      g.add(sk);
    }
    const tr = deadTree(1);
    tr.position.set(2.8, 0, -1.4);
    g.add(tr);
  }

  /** Лёжка кабанов: грязевая лужа, поваленное бревно, грибы и папоротник. */
  private boarWallow(g: THREE.Group, rng: Rng) {
    const mud = dirtPatch(1.9, 0.03, 0xa09a86);
    mud.position.set(-2.4, 0, -1.2);
    mud.scale.set(1.3, 1, 0.9);
    // Влажная середина лужи
    const wet = dirtPatch(1.05, 0.034, 0x746e62);
    (wet.material as THREE.MeshStandardMaterial).roughness = 0.4;
    wet.position.set(-2.5, 0, -1.1);
    wet.scale.set(1.35, 1, 0.85);
    g.add(wet);
    g.add(mud);
    const log = fallenTrunk(3.2);
    log.position.set(2.2, 0.3, -1.8);
    log.rotation.set(Math.PI / 2, 0, 0.9);
    g.add(log);
    // Подрытая земля: комья и вывороченные камни
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2, r = rng.range(0.1, 0.24);
      g.add(part(boulderGeo(1 + (i % 9), false, true), i % 3 ? 0x7a5c3e : 0x8a867e, { pos: [-2.45 + Math.cos(a) * 2.15, r * 0.3, -1.15 + Math.sin(a) * 1.5], rot: [0, i, 0], scale: [r * 1.2, r * 0.7, r], map: rockTex(), vertexColors: true, outline: false }));
    }
    for (let i = 0; i < 6; i++) {
      const m = part(mushroomGeo(), i % 2 ? 0xd24a34 : 0xb8824e, { pos: [rng.range(1, 3.4), 0, rng.range(-3, -0.8)], scale: rng.range(0.8, 1.3), vertexColors: true, outline: false });
      g.add(m);
    }
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * 0.6 + i * 0.4;
const f = new THREE.Mesh(fernGeo(31 + i), toon(0x3f7d36, { map: leafTex(), side: THREE.DoubleSide, vertexColors: true }));
      f.position.set(Math.sin(a) * 3.8, 0, Math.cos(a) * 3.8);
      f.scale.setScalar(0.85 + (i % 3) * 0.14);
      g.add(f);
    }
  }

  /** Логово огра: шатёр из шкур, котёл на огне, тотемы с черепами, кучи костей, частокол. */
  private ogreLair(g: THREE.Group, rng: Rng) {
    const tent = hideTent();
    tent.position.set(0, 0, -6.2);
    g.add(tent);
    const cx = 2.6, cz = -3.4;
    const pot = cauldron();
    pot.position.set(cx, 0.1, cz);
    pot.rotation.y = 0.6;
    g.add(pot);
    const f = new Flame(0.7);
    f.group.position.set(cx, 0.05, cz);
    g.add(f.group);
    this.flames.push(f);
    for (const x of [-3.8, 3.8]) {
      const t = skullTotem(x > 0 ? 2 : 5);
      t.position.set(x, 0, -2.8);
      g.add(t);
    }
    // Объедки: рёбра туши, черепа и кости
    const ribs = ribCage(6, 1.15);
    ribs.position.set(-2.6, 0, -4.4);
    ribs.rotation.y = -0.5;
    g.add(ribs);
    for (let i = 0; i < 14; i++) {
      const a = rng.range(Math.PI * 0.6, Math.PI * 1.4);
      const d = rng.range(2.5, 5);
      const b = boneProp(rng.range(0.45, 0.95), i);
      b.position.set(Math.sin(a) * d, 0.06, Math.cos(a) * d);
      b.rotation.y = rng.range(0, 3);
      g.add(b);
    }
    for (let i = 0; i < 3; i++) {
      const sk = skullProp(i === 1 ? 'ram' : 'man', i === 1 ? 1.3 : 0.95);
      sk.position.set([-1.7, 1.2, 3.7][i], 0.13, [-3.4, -4.3, -4.4][i]);
      sk.rotation.set(-0.1, rng.range(-1, 1), [0.3, -0.2, 0.9][i]);
      g.add(sk);
    }
    // Частокол за логовом: колья разной высоты, кое-где наклонены
    for (let i = 0; i < 18; i++) {
      const a = Math.PI * 0.6 + (i / 17) * Math.PI * 0.8;
      const st = stake(1.75 + rng.range(0, 0.75), 0.17 + (i % 3) * 0.02, i);
      st.position.set(Math.sin(a) * 8, -0.05, Math.cos(a) * 8);
      st.rotation.set(rng.range(-0.07, 0.07), i, rng.range(-0.08, 0.08));
      g.add(st);
    }
    // Две перекладины держат колья
    for (const y of [0.6, 1.35])
      g.add(part(tube(`palRail${y}`, Array.from({ length: 9 }, (_, k): [number, number, number] => {
        const a = Math.PI * 0.6 + (k / 8) * Math.PI * 0.8;
        return [Math.sin(a) * 7.78, y + (k % 2) * 0.05, Math.cos(a) * 7.78];
      }), 0.06, 0.055, 6, 40), 0x5c3f26, { map: barkTex(), outline: false }));
  }

  /** Роща древня: кольцо замшелых камней, огромные корни, светящиеся грибы. */
  private *treantGrove(g: THREE.Group, rng: Rng): Generator<void> {
    // Круг менгиров; один повалился
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const st = menhir(1.9 + rng.range(0, 0.9), i);
      st.position.set(Math.sin(a) * 6.6, 0, Math.cos(a) * 6.6);
      st.rotation.set(rng.range(-0.06, 0.06), a, i === 4 ? 0.42 : rng.range(-0.08, 0.08));
      g.add(st);
      yield;
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const P = (r: number, y: number, t: number): [number, number, number] => [Math.sin(a + t) * r, y, Math.cos(a + t) * r];
      // Корень выныривает из земли горбом и уходит обратно; от горба — отростки, у концов — тонкие корешки
      const k = 0.85 + ((i * 7) % 5) * 0.09;
      const root = (pts: [number, number, number][], r0: number, r1: number, seed: number, moss?: number) => g.add(part(rootGeo(pts, r0, r1, seed, moss), 0x7a6048, { map: barkTex(), vertexColors: true, outline: false }));
      root([P(0.9, -0.35, -0.12), P(1.6, 0.16, 0), P(2.5, 0.36 * k, 0.07), P(3.5, 0.14, 0.2), P(4.3, 0.12 * k, 0.24), P(5.3, -0.18, 0.36)], 0.29 * k, 0.07, i * 1.7);
      root([P(2.2, 0.22, 0.05), P(2.8, 0.26, -0.1), P(3.5, 0.08, -0.2), P(4.3, -0.12, -0.23)], 0.15 * k, 0.04, i * 2.9 + 1);
      root([P(3.2, 0.12, 0.2), P(3.7, 0.16, 0.34), P(4.3, 0.04, 0.43), P(4.9, -0.1, 0.45)], 0.1, 0.025, i * 3.7 + 2, 0.35);
      if (fine()) for (let j = 0; j < 4; j++) {
        const r = 2.6 + j * 0.65, t = (j % 2 ? -1 : 1) * 0.11, at = [0.08, 0.17, 0.23, 0.26][j];
        root([P(r, 0.12, at), P(r + 0.22, 0.13, at + t), P(r + 0.5, 0.03, at + t * 2), P(r + 0.8, -0.08, at + t * 2.4)], 0.045, 0.012, i * 5 + j, 0.2);
      }
      g.add(part(boulderGeo(10 + i, true), 0x7e8076, { pos: P(1.9, 0.02, 0.32), rot: [0, i * 1.4, 0], scale: [0.34, 0.22, 0.28], map: rockTex(), vertexColors: true, outline: false }));
      yield;
    }
    // Светящиеся грибы семейками вдоль корней
    g.add(glowShrooms(Array.from({ length: 18 }, (_, i): [number, number, number, number, number] => {
      const a = Math.floor(i / 3) * 1.05 + rng.range(-0.14, 0.14);
      const d = 3.2 + (Math.floor(i / 3) % 3) * 1.1 + rng.range(-0.25, 0.25);
      return [Math.cos(a) * d, Math.sin(a) * d, [1.5, 0.95, 0.7][i % 3] * rng.range(0.85, 1.15), rng.range(0, 6), rng.range(-0.15, 0.15)];
    })));
  }

  /** Поля и изгороди у города: пашня с рядами колосьев, огород, загон. */
  /**
   * Хутор у стен города (координаты хутора: дом сзади у −z, двор и колодец слева, огород и поле справа):
   * мазанка с фахверком, соломенной крышей и печной трубой, огород с грядками за плетнём, поле в изгороди,
   * колодец, поленница с колодой, стог. Живое — крестьянин, куры и дым из трубы — в `farmLife`.
   */
  private *buildFarm(f: Farm, rng: Rng, idx: number): Generator<void> {
    const g = new THREE.Group();
    const H = FARM_COTTAGE;
    const wood = woodTex();
    const bark = barkTex();
    const TIMB = 0x4a3222;
    // --- Мазанка
    const cot = new THREE.Group();
    cot.position.set(H.x, 0, H.z);
    const wallH = 1.55;
    const base = 0.28;
    cot.add(part(wbox(H.w + 0.14, base, H.d + 0.14, 1.2), 0x8a8278, { pos: [0, base / 2, 0], map: ashlarTex(), outline: false }));
    cot.add(part(wbox(H.w, wallH, H.d, 1.6), 0xe6dcc4, { pos: [0, base + wallH / 2, 0], map: plasterTex(), outline: false }));
    // Фахверк по длинным сторонам (перед — с проёмами двери и окна) и по торцам
    const front = halfTimber(H.w, wallH, [[-0.25, 0.45], [0.75, 1.45]]);
    front.position.set(0, base, H.d / 2);
    cot.add(front);
    const back = halfTimber(H.w, wallH);
    back.position.set(0, base, -H.d / 2);
    back.rotation.y = Math.PI;
    cot.add(back);
    for (const sx of [-1, 1]) {
      const side = halfTimber(H.d, wallH);
      side.position.set(sx * (H.w / 2), base, 0);
      side.rotation.y = sx * Math.PI / 2;
      cot.add(side);
    }
    // Фронтоны под соломой
    const rise = 1.25;
    for (const sx of [-1, 1]) cot.add(part(gableGeo(H.d, rise, 0.12, 1.6), 0xe0d6be, { pos: [sx * (H.w / 2 - 0.06), base + wallH, 0], rot: [0, sx * Math.PI / 2, 0], map: plasterTex(), outline: false }));
    const roof = gableRoof(H.d, rise, H.w, { color: 0xc8a450, map: thatchTex(), ov: 0.38, thick: 0.24, tile: 1.1, round: true });
    roof.position.y = base + wallH;
    roof.rotation.y = Math.PI / 2;
    cot.add(roof);
    // Дверь, окно со ставнями и цветами, скамья, бочка
    const door = doorPart({ w: 0.72, h: 1.25, leaf: 0x6a4a2e, frame: TIMB, step: 0x8a8278 });
    door.position.set(0.1, base - 0.02, H.d / 2 + 0.03);
    cot.add(door);
    flowersFrom(idx);
    const win = windowPart({ w: 0.55, h: 0.5, frame: TIMB, shutter: [0x4a6a8a, 0x6a8a4a, 0x8a4a3a][idx % 3], lit: 0.25, flowers: true });
    win.position.set(1.1, base + 0.95, H.d / 2 + 0.03);
    cot.add(win);
    const win2 = windowPart({ w: 0.45, h: 0.45, frame: TIMB, shutter: 0x5a4a3a, lit: 0.2 });
    win2.position.set(H.w / 2 + 0.03, base + 0.95, -0.3);
    win2.rotation.y = Math.PI / 2;
    cot.add(win2);
    cot.add(part(wbox(1.0, 0.07, 0.3, 1), 0x8a6a42, { pos: [-0.9, 0.42, H.d / 2 + 0.25], map: wood, outline: false }));
    for (const x of [-1.3, -0.5]) cot.add(part(G.box(0.07, 0.4, 0.22), 0x6a4a2e, { pos: [x, 0.2, H.d / 2 + 0.25], map: wood, outline: false }));
    cot.add(part(wcyl(0.24, 0.22, 0.62, 12, 0.8), 0x7a5a36, { pos: [-H.w / 2 - 0.25, 0.31, H.d / 2 - 0.3], map: boardTex(), outline: false }));
    for (const y of [0.12, 0.5]) cot.add(part(G.torus(0.24, 0.015, Math.PI * 2, 4, 14), IRON_C, { pos: [-H.w / 2 - 0.25, y, H.d / 2 - 0.3], rot: [Math.PI / 2, 0, 0], metal: 0.6, outline: false }));
    // Связки лука и чеснока под свесом
    if (fine()) for (let i = 0; i < 3; i++) cot.add(part(G.cone(0.08, 0.38, 6), i % 2 ? 0xd8c890 : 0xb06a3a, { pos: [-0.35 + i * 0.16 - 0.9, base + wallH - 0.15, H.d / 2 + 0.22], rot: [Math.PI, 0, 0], outline: false }));
    // Труба у левого торца
    const ch = chimney(0.46, 1.35, 0x9a8a7a);
    ch.position.set(-H.w / 2 + 0.45, base + wallH + 0.55, -0.35);
    cot.add(ch);
    this.smokeTops.push(new THREE.Vector3(H.x - H.w / 2 + 0.45, base + wallH + 0.55 + 1.6, H.z - 0.35).applyAxisAngle(new THREE.Vector3(0, 1, 0), f.rot).add(new THREE.Vector3(f.x, 0, f.z)));
    g.add(cot);
    // --- Огород за плетнём: грядки с капустой, морковью, луком и тыквами
    const gx0 = -0.3, gx1 = 3.9, gz0 = -3.6, gz1 = -0.7;
    const beds = 4;
    for (let b = 0; b < beds; b++) {
      const z = gz0 + 0.45 + (b * (gz1 - gz0 - 0.9)) / (beds - 1);
      g.add(part(wbox(gx1 - gx0 - 0.5, 0.14, 0.52, 1), 0x5a3e26, { pos: [(gx0 + gx1) / 2, 0.07, z], map: sandTex(), outline: false }));
      const n = fine() ? 8 : 5;
      for (let k = 0; k < n; k++) {
        const x = gx0 + 0.5 + (k * (gx1 - gx0 - 1.0)) / (n - 1);
        const kind = (b + idx) % 4;
        const plant = (geo: THREE.BufferGeometry, y: number, sc = 1) => g.add(part(geo, 0xffffff, { pos: [x, y, z], rot: [0, k * 1.7 + b, 0], scale: sc * (0.9 + (k % 3) * 0.1), vertexColors: true, outline: false }));
        if (kind === 0) plant(crop('cabbage', k % 2), 0.12, 0.9);
        else if (kind === 1) plant(crop('carrot', k % 3), 0);
        else if (kind === 2) plant(crop('onion', k % 3), 0);
        else if (k % 2 === 0) plant(crop('pumpkin', 0), 0.13, 1.05);
        else g.add(part(crop('cabbage', 1), 0x5a8a50, { pos: [x, 0.05, z], scale: [1.15, 0.6, 1.15], vertexColors: true, outline: false }));
      }
    }
    // Плетень вокруг огорода (с калиткой со стороны двора)
    const wattle = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const a = Math.atan2(x1 - x0, z1 - z0);
      const n = Math.max(2, Math.round(len / 0.55));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        g.add(part(G.cyl(0.03, 0.035, 0.72, 5), 0x5a4030, { pos: [x0 + (x1 - x0) * t, 0.36, z0 + (z1 - z0) * t], map: bark, outline: false }));
      }
      for (const y of [0.18, 0.32, 0.46, 0.58]) g.add(part(wbox(0.05, 0.1, len, 0.6), 0x8a6a42, { pos: [(x0 + x1) / 2, y, (z0 + z1) / 2], rot: [0, a, 0], map: thatchTex(), outline: false }));
    };
    wattle(gx0, gz0, gx1, gz0);
    wattle(gx1, gz0, gx1, gz1);
    wattle(gx0, gz0, gx0, gz1 - 0.9);
    wattle(gx0 + 1.2, gz1, gx1, gz1);
    // --- Поле в изгороди из жердей
    const wheat = f.crop === 0;
    const fx0 = 0.2, fx1 = 6.0, fz0 = 0.5, fz1 = 4.0;
    g.add(part(wbox(fx1 - fx0, 0.04, fz1 - fz0, 2), 0x6a4a2e, { pos: [(fx0 + fx1) / 2, 0.02, (fz0 + fz1) / 2], map: sandTex(), outline: false }));
    const rows = 6;
    for (let i = 0; i < rows; i++) {
      const z = fz0 + 0.35 + (i * (fz1 - fz0 - 0.7)) / (rows - 1);
      g.add(part(wbox(fx1 - fx0 - 0.3, 0.1, 0.32, 1), 0x5e4028, { pos: [(fx0 + fx1) / 2, 0.06, z], map: sandTex(), outline: false }));
      const n = fine() ? 14 : 8;
      for (let k = 0; k < n; k++) {
        const x = fx0 + 0.35 + (k * (fx1 - fx0 - 0.7)) / (n - 1) + rng.range(-0.06, 0.06);
        if (wheat) {
          for (const dz of fine() ? [-0.13, 0.13] : [0]) g.add(part(crop('wheat', (k + i + (dz > 0 ? 2 : 0)) % 4), 0xffffff, { pos: [x + (dz > 0 ? 0.18 : 0), 0.08, z + dz], rot: [0, 0.35 * Math.sin(k * 3 + i), 0], scale: rng.range(0.92, 1.12), vertexColors: true, outline: false }));
        } else {
          g.add(part(crop('cabbage', k % 3), 0xffffff, { pos: [x, 0.09, z], rot: [0, k * 2.1 + i, 0], scale: rng.range(0.95, 1.2), vertexColors: true, outline: false }));
        }
      }
    }
    const rail = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const a = Math.atan2(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(len / 1.4));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        g.add(part(G.cyl(0.05, 0.06, 1.0, 5), 0x6a4a32, { pos: [x0 + (x1 - x0) * t, 0.5, z0 + (z1 - z0) * t], map: bark, outline: false }));
      }
      for (const y of [0.42, 0.8]) g.add(part(G.cyl(0.035, 0.035, len, 5), 0x8a6a42, { pos: [(x0 + x1) / 2, y, (z0 + z1) / 2], rot: [Math.PI / 2, 0, 0], map: bark, outline: false }).rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), a));
    };
    rail(fx0 - 0.25, fz0 - 0.25, fx1 + 0.25, fz0 - 0.25);
    rail(fx1 + 0.25, fz0 - 0.25, fx1 + 0.25, fz1 + 0.25);
    rail(fx0 - 0.25, fz1 + 0.25, fx1 + 0.25, fz1 + 0.25);
    rail(fx0 - 0.25, fz0 + 1.2, fx0 - 0.25, fz1 + 0.25);
    // Пугало на пшенице, стог у капусты
    if (wheat) {
      const sc = new THREE.Group();
      sc.add(part(G.cyl(0.04, 0.04, 1.9, 5), 0x6a4a32, { pos: [0, 0.95, 0], outline: false }));
      sc.add(part(G.cyl(0.03, 0.03, 1.1, 5), 0x6a4a32, { pos: [0, 1.45, 0], rot: [0, 0, Math.PI / 2], outline: false }));
      sc.add(part(G.capsule(0.18, 0.35), 0x7a5a8a, { pos: [0, 1.35, 0], map: clothTex(), outline: false }));
      sc.add(part(G.sphere(0.16, 8, 6), 0xd8c8a0, { pos: [0, 1.82, 0], map: clothTex(), outline: false }));
      sc.add(part(G.cone(0.3, 0.26, 8), 0xc8a040, { pos: [0, 1.98, 0], map: thatchTex(), outline: false }));
      for (const s of [-1, 1]) sc.add(part(G.cone(0.06, 0.2, 4), 0xd8b860, { pos: [s * 0.58, 1.42, 0], rot: [0, 0, s * 1.9], map: thatchTex(), outline: false }));
      sc.position.set(3.4, 0, 2.3);
      sc.rotation.y = 0.4;
      g.add(sc);
    }
    // Стог: стоит на жердях, верх конусом, по нему — жерди-прижимы
    g.add(part(G.cyl(0.8, 0.9, 0.9, 12), 0xd8b860, { pos: [6.0, 0.45, -2.4], map: thatchTex(), outline: false }));
    g.add(part(G.cone(0.86, 1.2, 12), 0xd0ac58, { pos: [6.0, 1.5, -2.4], map: thatchTex(), outline: false }));
    g.add(part(G.cyl(0.03, 0.03, 2.6, 4), 0x6a4a32, { pos: [6.0, 1.4, -2.4], outline: false }));
    for (const a of [0.4, 2.5, 4.6]) g.add(part(G.cyl(0.025, 0.025, 1.3, 4), 0x6a4a32, { pos: [6.0 + Math.cos(a) * 0.42, 1.55, -2.4 + Math.sin(a) * 0.42], rot: [Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6], outline: false }));
    // --- Колодец
    const W = FARM_WELL;
    const well = new THREE.Group();
    well.position.set(W.x, 0, W.z);
    well.add(wellRing(0.58, 0.7, 0x9a9288));
    for (const x of [-0.5, 0.5]) well.add(part(G.cyl(0.05, 0.06, 1.5, 6), 0x5a3a22, { pos: [x, 1.05, 0], map: bark, outline: false }));
    well.add(part(G.cyl(0.06, 0.06, 1.1, 8), 0x6a4a2e, { pos: [0, 1.4, 0], rot: [0, 0, Math.PI / 2], map: wood, outline: false }));
    well.add(part(G.box(0.04, 0.3, 0.04), 0x5a3a22, { pos: [0.62, 1.3, 0], outline: false }));
    well.add(part(G.cyl(0.008, 0.008, 0.6, 3), 0xb8a070, { pos: [0, 1.1, 0], outline: false }));
    well.add(part(G.cyl(0.12, 0.1, 0.18, 10), 0x7a5a36, { pos: [0, 0.82, 0], map: boardTex(), outline: false }));
    const wr = gableRoof(0.9, 0.4, 1.0, { color: 0xc8a450, map: thatchTex(), ov: 0.1, thick: 0.06, tile: 0.9, edge: 0x5a3a22 });
    wr.position.y = 1.78;
    wr.rotation.y = Math.PI / 2;
    well.add(wr);
    g.add(well);
    // Корыто у колодца
    g.add(part(wbox(0.9, 0.28, 0.38, 0.8), 0x7a5a36, { pos: [W.x + 1.05, 0.14, W.z + 0.35], rot: [0, 0.3, 0], map: boardTex(), outline: false }));
    g.add(part(G.box(0.78, 0.02, 0.28), 0x3a6a8a, { pos: [W.x + 1.05, 0.25, W.z + 0.35], rot: [0, 0.3, 0], outline: false }));
    // --- Поленница под навесом и колода с топором
    const P = FARM_WOOD;
    const pile = new THREE.Group();
    pile.position.set(P.x, 0, P.z);
    for (let row = 0; row < 4; row++)
      for (let i = 0; i < 6 - row; i++)
        pile.add(part(G.cyl(0.11, 0.11, 0.9, 7), i % 2 ? 0x8a5a32 : 0x7a4e2c, { pos: [-0.6 + (i + row * 0.5) * 0.24, 0.12 + row * 0.2, 0], rot: [Math.PI / 2, 0, 0], map: bark, outline: false }));
    for (let i = 0; i < 6; i++) pile.add(part(G.cyl(0.1, 0.1, 0.012, 7), 0xd8b080, { pos: [-0.6 + i * 0.24, 0.12, 0.455], rot: [Math.PI / 2, 0, 0], outline: false }));
    // Колья по краям держат поленницу
    for (const x of [-0.82, 0.82]) for (const z of [-0.3, 0.3]) pile.add(part(G.cyl(0.04, 0.05, 1.05, 5), 0x5a3a22, { pos: [x, 0.5, z], map: bark, outline: false }));
    pile.rotation.y = Math.PI / 2;
    g.add(pile);
    // Колода — у неё колет дрова хозяин (если его работа — дрова)
    g.add(part(G.cyl(0.3, 0.33, 0.45, 10), 0x7a5a3a, { pos: [-5.3, 0.22, 1.6], map: bark, outline: false }));
    g.add(part(G.cyl(0.29, 0.29, 0.01, 10), 0xd8b080, { pos: [-5.3, 0.455, 1.6], outline: false }));
    for (let i = 0; i < 5; i++) g.add(part(G.cyl(0.09, 0.09, 0.35, 5), 0xc89a6a, { scale: [1, 1, 0.55], map: barkTex(), pos: [-5.6 + rng.range(-0.5, 0.5), 0.06, 2.1 + rng.range(-0.3, 0.3)], rot: [Math.PI / 2, rng.range(0, 3), Math.PI / 2], outline: false }));
    // --- Двор: вытоптанная земля и дорожка к воротам огорода
    const yard = dirtPatch(2.6, 0.022);
    yard.position.set(-2.4, 0, 0.6);
    yard.scale.set(1.5, 1, 1);
    g.add(yard);
    g.position.set(f.x, 0, f.z);
    g.rotation.y = f.rot;
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o !== yard) o.castShadow = true;
    });
    this.scene.add(g);
    // Пятно двора — прозрачное: склейка его не трогает
    yard.removeFromParent();
    yard.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), f.rot).add(new THREE.Vector3(f.x, 0, f.z));
    yard.rotation.y = f.rot;
    this.scene.add(yard);
    yield;
    yield* bakeStaticSteps(g, 40, true);
    // --- Живое: хозяин за работой, куры
    yield;
    const life = new THREE.Group();
    life.position.set(f.x, 0, f.z);
    life.rotation.y = f.rot;
    life.userData.dynamic = true;
    const job = (['hoe', 'water', 'chop'] as const)[f.job % 3];
    // По два облика на занятие: одинаковые крестьяне делят одну форму в памяти (каждая — пара мегабайт)
    const v = (a: number, b: number) => (Math.floor(idx / 3) % 2 ? b : a);
    let man: PeasantModel;
    if (job === 'hoe') {
      man = yield* crafted(() => new PeasantModel('hoe', v(0.2, 0.9)));
      man.root.position.set(0.3, 0, -0.35);
      man.root.rotation.y = Math.PI;
    } else if (job === 'chop') {
      man = yield* crafted(() => new PeasantModel('chop', v(0.7, 0.3)));
      man.root.position.set(-5.3, 0, 2.35);
      man.root.rotation.y = Math.PI;
    } else man = yield* crafted(() => new PeasantModel('water', v(0.6, 0.7), [W.x + 0.75, W.z - 0.45, gx0 - 0.55, -1.6]));
    life.add(man.root);
    this.farmFolk.push({ m: man, x: f.x, z: f.z });
    if (fine()) {
      for (let i = 0; i < 3; i++) {
        yield;
        const hen = yield* crafted(() => new ChickenModel(-1.6, 0.6, 1.3, (idx * 3 + i) * 0.173));
        life.add(hen.root);
        this.farmFolk.push({ m: hen, x: f.x, z: f.z });
      }
    }
    this.scene.add(life);
  }

  private buildDistant(rng: Rng) {
    const firs: [number, number, number, number, number][] = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rng.range(-0.3, 0.3);
      const d = rng.range(55, 75) * this.k;
      const g = new THREE.Group();
      const r = rng.range(3, 7);
      // Песчаная отмель полого уходит под воду, сверху — травяной холм с неровным краем и ельник
      const ph = i * 2.3 + this.world.seed;
      const wavy = (pts: [number, number][], n: number, lo: THREE.Color, hi: THREE.Color, amp: number) => {
        const geo = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
        const p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
        for (let j = 0; j < p.count; j++) {
          const px = p.getX(j), pz = p.getZ(j), ang = Math.atan2(pz, px), rr = Math.hypot(px, pz) / r;
          const k = 1 + amp * rr * (Math.sin(ang * 3 + ph) * 0.6 + Math.sin(ang * 5 + ph * 2) * 0.4);
          const nn = noise2(px * 0.8 + ph, pz * 0.8);
          p.setXYZ(j, px * k, p.getY(j) + (rr < 0.95 ? nn * 0.16 : 0), pz * k);
          c.copy(lo).lerp(hi, THREE.MathUtils.clamp(0.5 + nn * 0.7 + (1 - rr) * 0.3, 0, 1));
          col.set([c.r, c.g, c.b], j * 3);
        }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geo.computeVertexNormals();
        return new THREE.Mesh(geo, toon(0xffffff, { vertexColors: true }));
      };
      g.add(wavy([[r * 1.75, -1.5], [r * 1.5, -0.75], [r * 1.36, -0.42], [r * 1.18, -0.12], [r * 0.95, 0.05], [0, 0.1]], 40, new THREE.Color(0xc4ae7c), new THREE.Color(0xdccb9e), 0.05));
      g.add(wavy([[r * 1.1, -0.12], [r * 1.02, 0.14], [r * 0.86, 0.34], [r * 0.66, 0.52], [r * 0.45, 0.68], [r * 0.24, 0.8], [0, 0.85]], 36, new THREE.Color(0x3f6e2e), new THREE.Color(0x6f9c48), 0.09));
      const x0 = Math.cos(a) * d, z0 = Math.sin(a) * d;
      for (let k = 0; k < Math.round(r * 1.6); k++) {
        const ta = rng.range(0, Math.PI * 2);
        const td = Math.sqrt(rng.range(0, 1)) * r * 0.75;
        const h = rng.range(0.8, 1.25);
        firs.push([x0 + Math.cos(ta) * td, 0.7 * (1 - td / r), z0 + Math.sin(ta) * td, h, ta * 7]);
      }
      // Пара камней у кромки
      for (let k = 0; k < 2; k++) {
        const ta = ph + k * 2.2, s = 0.35 + 0.25 * ((i + k) % 3);
        g.add(part(seaRockGeo(1 + ((i + k * 4) % 9)), 0x96948a, { map: rockTex(), vertexColors: true, rough: 0.6, pos: [Math.cos(ta) * r * 1.12, -0.25, Math.sin(ta) * r * 1.12], scale: s, rot: [0, ta, 0], outline: false }));
      }
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      g.position.set(x, 0, z);
      this.scene.add(g);
      this.seaRocks.push([x, z, r * 1.37, 1]);
    }
    const wood = new THREE.InstancedMesh(farFir(), toon(0xffffff, { vertexColors: true }), firs.length);
    const o = new THREE.Object3D(), tint = new THREE.Color();
    firs.forEach(([x, y, z, h, turn], i) => {
      o.position.set(x, y, z);
      o.rotation.set(Math.sin(turn) * 0.04, turn, 0);
      o.scale.set(h * (0.9 + 0.12 * Math.sin(i * 3.1)), h, h * (0.9 + 0.12 * Math.sin(i * 3.1)));
      o.updateMatrix();
      wood.setMatrixAt(i, o.matrix);
      wood.setColorAt(i, tint.setRGB(1, 1, 1).multiplyScalar(0.82 + 0.3 * ((i * 7) % 5) / 4));
    });
    this.scene.add(wood);
    // Кусты: приземистые комки между ёлками
    const bush = new THREE.InstancedMesh(boulderGeo(5, false, true), toon(0xffffff), firs.length);
    firs.forEach(([x, y, z, h, turn], i) => {
      const [ix, iz] = [x + Math.cos(turn) * 1.3, z + Math.sin(turn) * 1.3], s = 0.42 * h + 0.12 * (i % 3);
      o.position.set(ix, y - 0.02, iz);
      o.rotation.set(0, turn * 2, 0);
      o.scale.set(s * 1.25, s * 0.85, s * 1.15);
      o.updateMatrix();
      bush.setMatrixAt(i, o.matrix);
      bush.setColorAt(i, tint.set([0x3f6f30, 0x4f8038, 0x5f8c3a][i % 3]));
    });
    this.scene.add(bush);
    // По островкам: из середины карты их не видно — и рисовать незачем
    splitInstanced(wood, 24);
    splitInstanced(bush, 24);
  }

  /** Камни на мелководье: торчат из воды, вокруг них шумит пена; на песке — ракушки, звёзды и плавник. */
  private buildShoreRocks() {
    const rng = new Rng(this.world.seed + 901);
    const n = 13;
    for (let i = 0; i < n; i++) {
      const a = ((i + rng.range(-0.35, 0.35)) / n) * Math.PI * 2;
      const d = this.shore(a) + rng.range(2.6, 5.4);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      const s = rng.range(0.55, 1.15);
      const main = part(seaRockGeo(rng.int(1, 9)), rng.pick([0x94968f, 0xa0988a, 0x8a9296]), { map: rockTex(), vertexColors: true, rough: 0.6, pos: [x, -0.62, z], scale: [s, s * rng.range(0.7, 1.05), s * 0.9], rot: [0, rng.range(0, 6), 0], outline: false });
      this.scene.add(main);
      this.seaRocks.push([x, z, s * 0.82, 0]);
      for (let k = 0; k < 2; k++) {
        const sa = rng.range(0, 6.28);
        const ss = s * rng.range(0.25, 0.42);
        this.scene.add(part(seaRockGeo(rng.int(1, 9)), 0x96948a, { map: rockTex(), vertexColors: true, rough: 0.6, pos: [x + Math.cos(sa) * s * 1.25, -0.6, z + Math.sin(sa) * s * 1.25], scale: ss, rot: [0, rng.range(0, 6), 0], outline: false }));
      }
    }
    if (!fine()) return;
    const cnt = Math.round(46 * this.k);
    for (let i = 0; i < cnt; i++) {
      const a = rng.range(0, Math.PI * 2);
      const off = rng.range(-1.3, 0.7);
      const d = this.shore(a) + off;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      const y = shelfY(off) + 0.03;
      const kind = i % 6;
      if (kind === 0) {
        // Морская звезда
        const g = new THREE.Group();
        const col = rng.pick([0xe0683a, 0xd8485a, 0xe8a04a]);
        for (let k = 0; k < 5; k++) g.add(part(G.cone(0.055, 0.2, 6), col, { pos: [Math.cos((k / 5) * 6.283) * 0.09, 0, Math.sin((k / 5) * 6.283) * 0.09], rot: [Math.PI / 2, 0, (k / 5) * 6.283 - Math.PI / 2], scale: [1, 1, 0.5], outline: false }));
        g.position.set(x, y + 0.02, z);
        g.rotation.y = rng.range(0, 6);
        this.scene.add(g);
      } else if (kind === 1) {
        // Плавник — выбеленная коряга
        const L = rng.range(0.5, 1.1);
        const g = new THREE.Group();
        g.add(part(tube(`drift${i % 4}`, [[-L / 2, 0.02, 0], [-L * 0.15, 0.06, 0.05], [L * 0.2, 0.03, -0.03], [L / 2, 0.08, 0.06]], 0.055, 0.025, 7, 10), 0xb0a088, { outline: false }));
        g.add(part(tube(`driftB${i % 4}`, [[0, 0.05, 0.02], [L * 0.12, 0.12, 0.16], [L * 0.2, 0.2, 0.2]], 0.028, 0.01, 6, 6), 0xa8987e, { outline: false }));
        g.position.set(x, y, z);
        g.rotation.y = a + Math.PI / 2 + rng.range(-0.5, 0.5);
        this.scene.add(g);
      } else if (kind === 2) {
        // Ракушка-веер
        this.scene.add(part(G.halfSphere(0.075), rng.pick([0xf4e4d0, 0xf0c8b8, 0xe8d8e8]), { pos: [x, y, z], scale: [1, 0.55, 1.25], rot: [0, rng.range(0, 6), 0.15], outline: false }));
      } else {
        // Галька
        const s = rng.range(0.04, 0.11);
        this.scene.add(part(G.sphere(1, 8, 6), rng.pick([0x9a9890, 0x7e8286, 0xb8ab94, 0x6e6a64]), { pos: [x, y, z], scale: [s * 1.3, s * 0.6, s], rot: [0, rng.range(0, 6), 0], outline: false }));
      }
    }
  }

  /** Ворота города: подошли — открываются, отошли (внутрь или наружу) — закрываются. */
  private updateGate(c: CityModel, dt: number) {
    const g = c.gate;
    if (!g) return;
    const ry = c.root.rotation.y;
    const x = c.root.position.x + Math.sin(ry) * GATE_POS.z;
    const z = c.root.position.z + Math.cos(ry) * GATE_POS.z;
    // Закрываются чуть дальше, чем открываются, — чтобы створки не дёргались у самой границы
    const k = g.isOpen ? 1.2 : 1;
    let near = false;
    for (const w of this.walkers) {
      const r = (w.hero ? 7 : 4.5) * k;
      const dx = w.at.x - x;
      const dz = w.at.z - z;
      if (dx * dx + dz * dz < r * r) {
        near = true;
        break;
      }
    }
    g.near(near);
    g.update(dt, (e) => this.onGate?.(e, x, z, g.lvl));
  }

  update(dt: number, fx: Particles) {
    this.t += dt;
    // Далёкое от героя за кадром: дым и флаги городов не считаем, жителей и торговцев усыпляем. Расстояния — с запасом:
    // проснутся раньше, чем покажутся на экране или попадут в карту теней
    const { x: fx0, z: fz0 } = FOCUS.value;
    this.cities.forEach((c, i) => {
      if (!c.root.visible) return;
      const d = Math.hypot(c.root.position.x - fx0, c.root.position.z - fz0);
      if (d < 62 || c.busy) c.update(dt, fx);
      this.updateGate(c, dt);
      if (c.dirty) {
        c.dirty = false;
        this.shadowsDirty = true;
      }
      const m = this.merchants[i];
      if (!m) return;
      sleep(m.root, d > 58);
      if (d <= 58) m.update(dt);
    });
    for (const p of this.farmFolk) {
      const far = Math.hypot(p.x - fx0, p.z - fz0) > 50;
      sleep(p.m.root, far);
      if (!far) p.m.update(dt);
    }
    this.smoke?.update(dt);
    for (const f of this.flames) f.update(dt);
    this.fireLight.intensity = 6 + Math.sin(this.t * 13) * 0.8 + Math.sin(this.t * 31) * 0.5;
    this.emitT -= dt;
    if (this.emitT <= 0) {
      this.emitT = 0.06;
      // Искры костра
      fx.glow({ x: (Math.random() - 0.5) * 0.4, y: 0.6, z: (Math.random() - 0.5) * 0.4, vx: (Math.random() - 0.5) * 0.4, vy: 1.5 + Math.random(), vz: (Math.random() - 0.5) * 0.4, life: 1.2, size: 0.12, color: 0xffa040 });
      if (Math.random() < 0.3) fx.puff({ x: 0, y: 1.2, z: 0, vx: 0.2, vy: 0.8, vz: 0.1, life: 2.2, size: 0.4, grow: 0.5, color: 0x7a7a7a, alpha: 0.3 });
      // Частицы порталов
      for (const p of this.portals) {
        if (Math.random() < 0.5) {
          const a = Math.random() * Math.PI * 2;
          fx.glow({ x: p.x + Math.cos(a) * 1.4, y: 0.2, z: p.z + Math.sin(a) * 1.4, vy: 1.2 + Math.random(), life: 1.4, size: 0.18, color: Math.random() < 0.5 ? 0xb06aff : 0xff7aff });
        }
      }
      // Пыльца
      if (Math.random() < 0.5) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.random() * 30 * this.k;
        fx.glow({ x: Math.cos(a) * d, y: 0.5 + Math.random() * 2, z: Math.sin(a) * d, vx: 0.3, vy: 0.1, vz: 0.1, life: 3, size: 0.08, color: 0xfff6b0, alpha: 0.7 });
      }
    }
    for (const b of this.butterflies) {
      const tt = this.t * 0.6 + b.ph;
      b.m.position.set(b.cx + Math.cos(tt) * b.r, 1.0 + Math.sin(tt * 3) * 0.4, b.cz + Math.sin(tt * 1.3) * b.r);
      b.m.rotation.y = -tt;
      const flap = Math.sin(this.t * 18 + b.ph) * 1.1;
      b.m.children[0].rotation.y = flap;
      b.m.children[1].rotation.y = -flap;
    }
  }
}
