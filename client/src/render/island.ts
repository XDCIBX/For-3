import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CITY_R, FARM_COTTAGE, FARM_R, FARM_WELL, FARM_WOOD, GATE_POS, MERCHANT, MERCHANT_NPC, Rng, cityRot, cityToWorld, type Farm, type Obstacle, type Town, type WorldData, type Vec2 } from '@game/shared';
import { CityModel } from './town';
import type { GateEvent } from './gate';
import { MerchantModel } from './soldiers';
import { ChickenModel, ChimneySmoke, PeasantModel } from './farmfolk';
import { G, addOutline, faceted, glow, instancedOutline, part, swayToon, toon } from './toon';
import { ashlarTex, barkTex, boardTex, clothTex, cobbleTex, foliageTex, grassTex, trackTex, hideTex, leafCardTex, leafTex, normalFor, plasterTex, repeated, rockTex, sandTex, stoneTex, thatchTex, woodTex } from './textures';
import { IRON as IRON_C, chimney, doorPart, gableGeo, gableRoof, halfTimber, shadeHex as shade, wbox, wcyl, windowPart } from './architecture';
import { lathe, tube } from './forge';
import { fine } from './details';
import { bakeStatic, bakeStaticSteps, freeze, sleep } from './bake';
import { boulderGeo, leafCards, seaRockGeo } from './rocks';
import { splitInstanced, splitMesh } from './chunks';
import { DETAIL, count } from './detail';
import { FOCUS } from './toon';
import { Flame, finishStage, makeSun, motes, portalMaterial, skyTexture, type Stage } from './env';
import { WATER_Y, pondGeometry, seaGeometry, shelfY, waterMaterial, type WaterRock } from './water';
import type { Particles } from './particles';

/** Форма береговой линии (одинаковая для земли, пены и воды). */
export function shoreRadius(a: number): number {
  return 35.4 + 0.9 * Math.sin(3 * a + 1.3) + 0.6 * Math.sin(5 * a + 0.4) + 0.35 * Math.sin(11 * a + 2);
}

function distToSeg(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x;
  const abz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.z - a.z) * abz) / (abx * abx + abz * abz || 1)));
  return Math.hypot(a.x + abx * t - p.x, a.z + abz * t - p.z);
}

function noise2(x: number, z: number): number {
  return (Math.sin(x * 0.31 + z * 0.17) + Math.sin(x * 0.13 - z * 0.29 + 1.7) + Math.sin((x + z) * 0.53 + 0.3) * 0.5) / 2.5;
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
function roadPoints(c: Vec2): Vec2[] {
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

/** Материал ленты дороги: цветная фактура, прозрачность по вершинам (рваный край), поверх земли без мерцания. */
function trackMat(map: THREE.Texture, color: THREE.ColorRepresentation = 0xffffff): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color,
    map,
    normalMap: normalFor(map, 1.6),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    roughness: 0.96,
    metalness: 0,
    envMapIntensity: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
  });
  m.normalScale.set(0.75, 0.75);
  return m;
}

/**
 * Лента дороги вдоль кривой: семь вершин поперёк — внутри непрозрачно, к краю плавно в ноль, а ширина и мягкость
 * края «гуляют» вдоль дороги, поэтому край рваный и живой, а не по линейке. u — поперёк, v — вдоль (в метрах / vLen).
 */
function ribbon(
  curve: THREE.Curve<THREE.Vector3>,
  half: number,
  soft: number,
  mat: THREE.Material,
  o: { vLen: number; uScale?: number; from?: number; to?: number; fadeIn?: number; fadeOut?: number; y?: number; jitter?: number },
): THREE.Mesh | null {
  const L = curve.getLength();
  const from = Math.max(0, o.from ?? 0);
  const to = Math.min(L, o.to ?? L);
  // Слишком короткая или вырожденная кривая (портал у самого лагеря) — ленты нет
  if (!Number.isFinite(L) || to - from < 0.5) return null;
  const N = Math.max(2, Math.ceil((to - from) / 0.3));
  const jit = o.jitter ?? 1;
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const P = new THREE.Vector3();
  const T = new THREE.Vector3();
  const W = half + soft;
  const C = 7;
  for (let i = 0; i <= N; i++) {
    const d = from + ((to - from) * i) / N;
    const u = Math.min(1, Math.max(0, d / L));
    curve.getPointAt(u, P);
    curve.getTangentAt(u, T);
    const nx = -T.z;
    const nz = T.x;
    const nl = Math.hypot(nx, nz) || 1;
    const side = (sgn: number) => {
      const e = half * (1 + jit * (0.1 * Math.sin(d * 1.1 + sgn * 1.7) + 0.06 * Math.sin(d * 2.9 + sgn * 4.1)));
      const sf = soft * (0.75 + 0.5 * (0.5 + 0.5 * Math.sin(d * 1.7 + sgn * 3)));
      return [e, sf];
    };
    const [eL, sL] = side(-1);
    const [eR, sR] = side(1);
    const offs = [-(eL + sL), -eL, -eL * 0.5, 0, eR * 0.5, eR, eR + sR];
    const al = [0, 1, 1, 1, 1, 1, 0];
    let fade = 1;
    if (o.fadeIn) fade = Math.min(fade, (d - from) / o.fadeIn);
    if (o.fadeOut) fade = Math.min(fade, (to - d) / o.fadeOut);
    fade = Math.max(0, Math.min(1, fade));
    const lum = 0.95 + 0.07 * noise2(P.x * 0.6, P.z * 0.6);
    for (let k = 0; k < C; k++) {
      const off = offs[k];
      pos.push(P.x + (nx / nl) * off, o.y ?? 0.02, P.z + (nz / nl) * off);
      col.push(lum, lum, lum, al[k] * fade);
      uv.push((0.5 + off / (2 * W)) * (o.uScale ?? 1), d / o.vLen);
      nrm.push(0, 1, 0);
    }
    if (i > 0) {
      const a = (i - 1) * C;
      const b = i * C;
      for (let k = 0; k < C - 1; k++) idx.push(a + k, a + k + 1, b + k, a + k + 1, b + k + 1, b + k);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  m.renderOrder = 1;
  // Общая склейка статики не должна трогать ленты: у них прозрачность по вершинам
  m.userData.baked = true;
  return m;
}

/** Детерминированный «шум» по координате вершины — швы геометрии не расходятся. */
function vhash(x: number, y: number, z: number): number {
  const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return h - Math.floor(h);
}

/**
 * Делает форму живой: смещает вершины шумом и запекает затенение в цвет вершин
 * (низ и глубина кроны темнее — дешёвая имитация ambient occlusion).
 */
function organic(geo: THREE.BufferGeometry, amp: number, ao: number, droop: boolean): THREE.BufferGeometry {
  const p = geo.attributes.position;
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const maxR = Math.max(bb.max.x, -bb.min.x, bb.max.z, -bb.min.z);
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    const n1 = vhash(x, y, z) - 0.5;
    const n2 = vhash(z + 3.1, x - 1.7, y + 0.3) - 0.5;
    const k = 1 + n1 * amp * 2.2;
    let ny = y + n2 * amp;
    if (droop) ny -= (r / maxR) * (r / maxR) * 0.25 * (0.6 + n2);
    p.setXYZ(i, x * k, ny, z * k);
    const hK = (y - bb.min.y) / Math.max(0.01, bb.max.y - bb.min.y);
    const out = Math.min(1, r / (maxR * 0.85));
    const shade = ao + (1 - ao) * Math.min(1, 0.35 + hK * 0.45 + out * 0.45) + n1 * 0.08;
    col[i * 3] = shade;
    col[i * 3 + 1] = shade;
    col[i * 3 + 2] = shade * 0.96;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Корневое расширение и неровная кора у основания ствола. */
function flare(geo: THREE.BufferGeometry, k: number): THREE.BufferGeometry {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const f = 1 + k * Math.max(0, 1 - y / 0.6) ** 2 * (0.7 + vhash(x, 0, z) * 0.6) + (vhash(x, y, z) - 0.5) * 0.12;
    p.setXYZ(i, x * f, y, z * f);
  }
  geo.computeVertexNormals();
  return geo;
}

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
    this.buildRoads();
    yield;

    const rng = new Rng(world.seed + 77);
    for (let i = 0; i < world.obstacles.length; i++) {
      this.buildObstacle(world.obstacles[i], rng);
      if (i % 10 === 9) yield;
    }
    yield;
    this.buildTrees(world.obstacles.filter((o) => o.kind === 'tree'));
    yield;
    yield* this.buildDecor(rng);
    yield;
    if (!this.open) for (const s of world.spawns) this.buildPortal(s);
    this.buildCamp(rng);
    yield;
    if (this.open) yield* this.buildOpenCamps(rng);
    this.buildDistant(rng);
    yield;
    this.buildShoreRocks();
    yield;
    this.buildWater();
    // Пыльца и пушинки в лучах солнца вокруг героя (high/ultra)
    if (DETAIL.level >= 2) {
      this.scene.add(motes({ count: DETAIL.level >= 3 ? 260 : 150, color: 0xfff2c0, color2: 0xe8ffd0, size: 0.07, area: 36, height: 5, rise: 0.06, drift: 1.2, flicker: 0.6 }));
    }
    yield;

    // Неподвижные декорации склеиваем по участкам карты
    yield* bakeStaticSteps(this.scene, 12);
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
      const c = new CityModel({ structures: true, army: true, outerRoad: false }, true);
      c.root.position.set(o.x, 0, o.z);
      c.root.rotation.y = o.rot;
      this.scene.add(c.root);
      freeze(c.root);
      c.root.updateMatrixWorld(true);
      this.cities.push(c);
      yield;
      // Торговец у левой лавки площади — сбоку от прилавка, не под навесом (иначе сверху его не видно), лицом к площади
      const m = new MerchantModel();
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
    for (const _ of this.citySteps(list)) void _;
  }

  /** То же по одному дому за шаг. */
  *citySteps(list: { town: Town | undefined; color: number }[]): Generator<void> {
    for (let i = 0; i < this.cities.length; i++) {
      const c = this.cities[i];
      const it = list[i];
      // В открытом мире у города всегда есть стены (хотя бы частокол): они твёрдые, внутрь — через ворота
      if (it) yield* c.setTownSteps(it.town ? { ...it.town, walls: Math.max(1, it.town.walls) } : it.town, it.color);
      c.root.visible = !!it;
    }
  }

  /** Занятые круги (препятствия, города, хутора) по клеткам — проверок места под траву и цветы десятки тысяч. */
  private busyGrid: Map<number, { x: number; z: number; r: number }[]> | null = null;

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
    const stone = new THREE.Color(0xa29c8e);
    const { pond, ruins, spawns } = this.world;
    pos.push(0, 0, 0);
    col.push(dirt.r, dirt.g, dirt.b);
    uvs.push(0, 0);
    detail.push(0);
    for (let i = 1; i <= rings; i++) {
      if (i % 12 === 0) yield;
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
        if (rd < 4.6) {
          c.lerp(stone, (Math.floor(x * 1.2) + Math.floor(z * 1.2)) % 2 === 0 ? 0.85 : 0.7);
          grassy = 0;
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
    // Трава и песок смешиваются по атрибуту detail
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: grassTex(), roughness: 0.95, metalness: 0, envMapIntensity: 0.6, normalMap: normalFor(grassTex(), 3), normalScale: new THREE.Vector2(0.7, 0.7) });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.sandMap = { value: sandTex() };
      sh.vertexShader = 'attribute float detail;\nvarying float vDetail;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDetail = detail;');
      sh.fragmentShader =
        'uniform sampler2D sandMap;\nvarying float vDetail;\n' +
        sh.fragmentShader.replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
            float gTex = texture2D(map, vMapUv).r;
            float sTex = texture2D(sandMap, vMapUv * 1.6).r;
            // Крупные пятна поверх мелкого узора: повтор плитки не виден, луг живой и вдали
            float macro = texture2D(map, vMapUv * 0.137 + vec2(0.31, 0.17)).r * 0.6 + texture2D(sandMap, vMapUv * 0.061).r * 0.4;
            diffuseColor.rgb *= mix(sTex, gTex, vDetail) * mix(0.84, 1.12, smoothstep(0.55, 0.95, macro));
          #endif`,
        );
    };
    mat.customProgramCacheKey = () => 'ground';
    const ground = new THREE.Mesh(geo, mat);
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.ground = ground;
  }

  /** Дороги и тропы — ленты с фактурой поверх земли; у костра — вытоптанная поляна; у ворот городов — мостовая. */
  private buildRoads() {
    const half = this.roadHalf;
    const mat = trackMat(trackTex(this.open ? 'road' : 'trail'));
    for (const p of this.paths) {
      const curve = new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(q.x, 0, q.z)), false, 'centripetal');
      // У перекрёстка лента растворяется в поляне, у портала острова — в порченой земле
      // В открытом мире грунт уходит под мостовую у ворот и там растворяется
      const L = curve.getLength();
      const rib = ribbon(curve, half, 0.5, mat, { vLen: 5, from: 1.5, to: this.open ? L - 6 : L, fadeIn: 2.5, fadeOut: 2.5 });
      if (rib) this.scene.add(rib);
      if (this.open) this.buildCobble(curve);
    }
    // Вытоптанная поляна у костра
    this.scene.add(this.dirtPatch(4.2, 0.021));
  }

  /** Последние метры тракта перед воротами — мостовая с бордюром из тёсаного камня; вдаль она растворяется в земле. */
  private buildCobble(curve: THREE.CatmullRomCurve3) {
    const L = curve.getLength();
    const len = 11;
    const half = 1.3;
    const mat = trackMat(cobbleTex(), 0xb2a89a);
    const cob = ribbon(curve, half, 0.12, mat, { vLen: 1.6, uScale: 1.6, from: L - len, to: L - 0.4, fadeIn: 3.5, y: 0.024, jitter: 0.15 });
    if (!cob) return;
    cob.renderOrder = 2;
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
      this.scene.add(part(boulderGeo(st.int(1, 9), i % 3 === 0), st.pick([0x8c8e88, 0x7c7e7a, 0x9a9486]), { pos: [p.x + Math.cos(a) * d, 0.02, p.z + Math.sin(a) * d], scale: [s * 1.2, s * 0.8, s], rot: [0, st.range(0, 6), 0], outline: false, map: rockTex(), vertexColors: true }));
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
          const sm = new THREE.Mesh(boulderGeo(i * 31 + Math.round(o.x), false), toon(tint, { map: rockTex(), vertexColors: true }));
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
        const st = part(G.cyl(0.42, 0.5, 0.5, 12), 0x7a4a26, { pos: [0, 0.25, 0], outline: 0.035, map: barkTex() });
        st.castShadow = true;
        g.add(st);
        g.add(part(G.cyl(0.38, 0.38, 0.02, 12), 0xe0b77a, { pos: [0, 0.51, 0], outline: false }));
        g.add(part(G.torus(0.22, 0.02, Math.PI * 2, 4, 16), 0xb3884f, { pos: [0, 0.52, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
        if (rng.chance(0.6)) {
          g.add(part(G.cyl(0.03, 0.03, 0.12, 6), 0xfff2d6, { pos: [0.35, 0.06, 0.2], outline: false }));
          g.add(part(G.halfSphere(0.09), 0xe0453a, { pos: [0.35, 0.12, 0.2], outline: 0.015 }));
        }
        g.position.set(o.x, 0, o.z);
        g.rotation.y = o.rot;
        s.add(g);
        break;
      }
      case 'pillar': {
        const g = new THREE.Group();
        const h = 2.6 * o.scale;
        const broken = o.variant === 1;
        const col = 0xd9d0bd;
        g.add(part(G.box(1.1, 0.3, 1.1), 0xc4baa6, { pos: [0, 0.15, 0], outline: 0.03, map: stoneTex() }));
        const shaft = part(new THREE.CylinderGeometry(0.42, 0.48, broken ? h * 0.55 : h, 12), col, { pos: [0, (broken ? h * 0.55 : h) / 2 + 0.3, 0], outline: 0.035, map: stoneTex() });
        shaft.castShadow = true;
        g.add(shaft);
        if (!broken) {
          g.add(part(G.box(1.05, 0.28, 1.05), 0xc4baa6, { pos: [0, h + 0.44, 0], outline: 0.03, map: stoneTex() }));
          if (o.variant === 2) g.add(part(G.box(1.2, 0.16, 0.5), 0x7bb04a, { pos: [0, h + 0.62, 0.1], outline: 0.02 }));
        } else {
          g.add(part(G.cone(0.42, 0.5, 12), col, { pos: [0, h * 0.55 + 0.55, 0], rot: [0.2, 0, 0.3], outline: 0.03 }));
          // Упавший обломок
          const piece = part(new THREE.CylinderGeometry(0.4, 0.4, 1.2, 12), col, { map: stoneTex(), pos: [1.2, 0.4, 0.3], rot: [0, 0.6, Math.PI / 2], outline: 0.035 });
          piece.castShadow = true;
          g.add(piece);
        }
        // Плющ
        const ivy = part(G.capsule(0.08, 0.9), 0x4f9a3a, { pos: [0.42, 0.9, 0], rot: [0, 0, 0.1], outline: false });
        g.add(ivy);
        g.position.set(o.x, 0, o.z);
        g.rotation.y = o.rot;
        s.add(g);
        break;
      }
      case 'tent': {
        const g = new THREE.Group();
        const col = o.variant === 0 ? 0xa84a3a : 0x3a5a8a;
        const tent = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.0, 4, 1), toon(col, { map: clothTex() }));
        tent.position.y = 1.0;
        tent.rotation.y = Math.PI / 4;
        tent.castShadow = true;
        addOutline(tent, 0.04);
        g.add(tent);
        const stripe = new THREE.Mesh(new THREE.ConeGeometry(1.52, 0.5, 4, 1, true), toon(0xfff2d6));
        stripe.position.y = 0.55;
        stripe.rotation.y = Math.PI / 4;
        g.add(stripe);
        const door = new THREE.Mesh(new THREE.CircleGeometry(0.55, 3), toon(0x3a2418));
        door.position.set(0, 0.5, 1.07);
        door.rotation.set(-0.47, 0, Math.PI / 2 + Math.PI);
        door.rotation.z = Math.PI / 2;
        g.add(door);
        g.add(part(G.cyl(0.04, 0.04, 0.6, 5), 0x7a4a26, { pos: [0, 2.2, 0], outline: false }));
        const flag = part(G.box(0.4, 0.25, 0.02), 0xffd54a, { pos: [0.2, 2.35, 0], outline: 0.015 });
        g.add(flag);
        g.position.set(o.x, 0, o.z);
        g.rotation.y = Math.atan2(-o.x, -o.z);
        s.add(g);
        break;
      }
      default:
        break;
    }
  }

  private buildTrees(trees: Obstacle[]) {
    const byVar = [0, 1, 2].map((v) => trees.filter((t) => t.variant === v));
    const dummy = new THREE.Object3D();
    // Хвоя ярусами с рваными, чуть провисшими краями
    const pineFoliage = organic(
      mergeGeometries(
        [0, 1, 2, 3, 4, 5].map((i) => new THREE.ConeGeometry(1.65 - i * 0.24, 1.25 - i * 0.05, 14, 2).translate(0, 1.55 + i * 0.5, 0).rotateY(i * 0.7)),
      )!,
      0.16,
      0.5,
      true,
    );
    // Лиственные кроны — много неровных комков разного размера
    const balls: Record<number, [number, number, number, number][]> = {};
    const lumps = (n: number, r: number, h: number, cy: number, seed: number) => {
      const rr = new Rng(seed);
      const bl: [number, number, number, number][] = [[0, cy, 0, r * 0.75]];
      for (let i = 0; i < n; i++) {
        const a = rr.range(0, Math.PI * 2);
        const d = rr.range(0.35, 0.85) * r;
        bl.push([Math.cos(a) * d, cy + rr.range(-0.45, 0.6) * h, Math.sin(a) * d, r * rr.range(0.38, 0.6)]);
      }
      balls[seed] = bl;
      return mergeGeometries(bl.map(([x, y, z, br]) => new THREE.IcosahedronGeometry(br, 1).translate(x, y, z)))!;
    };
    const oakFoliage = organic(lumps(11, 1.6, 1.2, 2.75, 7), 0.12, 0.42, false);
    const birchFoliage = organic(lumps(8, 1.15, 1.3, 3.05, 11), 0.1, 0.48, false);
    const cardsN = [0, 0, 70, 110][DETAIL.level];
    const oakCards = cardsN ? leafCards(balls[7], cardsN, 1.0, 71) : null;
    const birchCards = cardsN ? leafCards(balls[11], Math.round(cardsN * 0.7), 0.8, 113) : null;
    // Нормали — наполовину «облаком»: крона читается объёмом, но комки видны
    for (const g of [oakFoliage, birchFoliage]) {
      const p = g.attributes.position;
      const n = g.attributes.normal;
      const v = new THREE.Vector3();
      const m = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.set(p.getX(i), p.getY(i) - 2.8, p.getZ(i)).normalize();
        m.set(n.getX(i), n.getY(i), n.getZ(i)).lerp(v, 0.55).normalize();
        n.setXYZ(i, m.x, m.y, m.z);
      }
    }
    // Ствол с корневым расширением и парой сучьев в крону
    const trunkGeo = mergeGeometries([
      flare(new THREE.CylinderGeometry(0.17, 0.3, 2.2, 10, 4).translate(0, 1.1, 0), 0.45),
      new THREE.CylinderGeometry(0.05, 0.1, 1.1, 6).rotateZ(-0.8).translate(0.4, 2.0, 0),
      new THREE.CylinderGeometry(0.04, 0.09, 1.0, 6).rotateZ(0.9).rotateY(1.2).translate(-0.12, 2.15, -0.35),
    ])!;
    const birchTrunk = mergeGeometries([
      flare(new THREE.CylinderGeometry(0.13, 0.2, 2.8, 10, 4).translate(0, 1.4, 0), 0.3),
      new THREE.CylinderGeometry(0.035, 0.07, 0.9, 6).rotateZ(-0.7).translate(0.3, 2.3, 0),
    ])!;
    const defs = [
      { trees: byVar[0], foliage: pineFoliage, cards: null as THREE.BufferGeometry | null, trunk: trunkGeo, fcol: [0x2f6a40, 0x367447, 0x2c5e3a], tcol: 0x7a4a26 },
      { trees: byVar[1], foliage: oakFoliage, cards: oakCards, trunk: trunkGeo, fcol: [0x4a7a35, 0x568a3c, 0x3f6c30, 0x6a8a3c], tcol: 0x80522a },
      { trees: byVar[2], foliage: birchFoliage, cards: birchCards, trunk: birchTrunk, fcol: [0x7a9038, 0x8f923a, 0x6a8636], tcol: 0xf2efe6 },
    ];
    const c = new THREE.Color();
    for (const d of defs) {
      if (d.trees.length === 0) continue;
      const fMat = swayToon(0xffffff, 0.035, { map: repeated(foliageTex(), 2, 2), vertexColors: true }, true);
      const foliage = new THREE.InstancedMesh(d.foliage, fMat, d.trees.length);
      const trunk = new THREE.InstancedMesh(d.trunk, toon(d.tcol, { map: barkTex() }), d.trees.length);
      d.trees.forEach((t, i) => {
        dummy.position.set(t.x, 0, t.z);
        dummy.rotation.set(0, t.rot, 0);
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        foliage.setMatrixAt(i, dummy.matrix);
        trunk.setMatrixAt(i, dummy.matrix);
        foliage.setColorAt(i, c.set(d.fcol[i % d.fcol.length]));
      });
      foliage.castShadow = trunk.castShadow = true;
      foliage.receiveShadow = trunk.receiveShadow = true;
      if (d.cards) {
        const cMat = swayToon(0xffffff, 0.045, { map: leafCardTex(), alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true }, true);
        const cards = new THREE.InstancedMesh(d.cards, cMat, d.trees.length);
        for (let i = 0; i < d.trees.length; i++) {
          foliage.getMatrixAt(i, dummy.matrix);
          cards.setMatrixAt(i, dummy.matrix);
          // Листва на карточках чуть светлее и теплее комков — край кроны ловит солнце
          cards.setColorAt(i, c.set(d.fcol[i % d.fcol.length]).multiplyScalar(1.12));
        }
        cards.castShadow = DETAIL.level >= 3;
        cards.receiveShadow = true;
        this.scene.add(cards);
      }
      this.scene.add(foliage, trunk, instancedOutline(foliage, 0.05, 0.035, true), instancedOutline(trunk, 0.04));
      if (d.tcol === 0xf2efe6) {
        // Тёмные полоски берёзы
        const stripes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.06, 0.42), toon(0x2a2420), d.trees.length * 3);
        let k = 0;
        d.trees.forEach((t) => {
          for (let j = 0; j < 3; j++) {
            dummy.position.set(t.x, (0.5 + j * 0.65) * t.scale, t.z);
            dummy.rotation.set(0, t.rot + j, 0);
            dummy.scale.set(t.scale * 0.95, t.scale, t.scale * 0.2);
            dummy.updateMatrix();
            stripes.setMatrixAt(k++, dummy.matrix);
          }
        });
        this.scene.add(stripes);
      }
    }
  }

  private *buildDecor(rng: Rng): Generator<void> {
    const dummy = new THREE.Object3D();
    const R = this.world.radius;
    // Трава
    // Пучок тонких изогнутых травинок: тёмные у земли, светлые на концах
    const blades: THREE.BufferGeometry[] = [];
    const bladesN = [0, 7, 8, 10][DETAIL.level];
    for (let i = 0; i < bladesN; i++) {
      const a = i * 2.4;
      const h = 0.32 + ((i * 37) % 10) * 0.025;
      const tilt = 0.15 + ((i * 53) % 7) * 0.05;
      blades.push(new THREE.ConeGeometry(0.028, h, 3, 1, true).translate(0, h / 2, 0).rotateZ(tilt).rotateY(a).translate(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05));
    }
    const tuft = mergeGeometries(blades)!;
    {
      const p = tuft.attributes.position;
      const col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const k = 0.45 + 0.6 * Math.min(1, p.getY(i) / 0.45);
        col[i * 3] = col[i * 3 + 1] = k;
        col[i * 3 + 2] = k * 0.9;
      }
      tuft.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    // Трава — самая «дорогая» мелочь (по 6 треугольников на травинку), поэтому своя шкала
    const grassN = Math.round([0, 2600, 3700, 6000][DETAIL.level] * this.dens);
    const grass = new THREE.InstancedMesh(tuft, swayToon(0xffffff, 0.25, { vertexColors: true, side: THREE.DoubleSide }), grassN);
    const gc = new THREE.Color();
    let n = 0;
    for (let tries = 0; tries < grassN * 3 && n < grassN; tries++) {
      if (tries % 1024 === 1023) yield;
      const a = rng.range(0, Math.PI * 2);
      const d = Math.sqrt(rng.next()) * (R + 0.5);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (d > this.shore(a) - 2.6) continue;
      if (!this.isFree(x, z, 0.3, 1.2)) continue;
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, rng.range(0, 6.28), 0);
      dummy.scale.setScalar(rng.range(0.7, 1.4));
      dummy.updateMatrix();
      grass.setMatrixAt(n, dummy.matrix);
      grass.setColorAt(n, gc.set(rng.pick([0x557f3a, 0x648c44, 0x76994e, 0x4a7535])));
      n++;
    }
    grass.count = n;
    grass.receiveShadow = true;
    this.scene.add(grass);
    yield;

    // Цветы
    const flowerN = Math.round(count(420) * this.dens);
    const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.015, 0.02, 0.35, 4).translate(0, 0.17, 0), toon(0x4f9a3a), flowerN);
    const heads = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.065, 1).translate(0, 0.37, 0), toon(0xffffff), flowerN);
    const centers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.028, 6, 4).translate(0, 0.4, 0.03), toon(0xffd54a), flowerN);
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
        if (!this.isFree(x, z, 0.4, 1.3)) continue;
        dummy.position.set(x, 0, z);
        dummy.rotation.set(rng.range(-0.15, 0.15), rng.range(0, 6.28), rng.range(-0.15, 0.15));
        dummy.scale.setScalar(rng.range(0.8, 1.3));
        dummy.updateMatrix();
        stems.setMatrixAt(n, dummy.matrix);
        heads.setMatrixAt(n, dummy.matrix);
        centers.setMatrixAt(n, dummy.matrix);
        heads.setColorAt(n, gc.set(col));
        n++;
      }
    }
    stems.count = heads.count = centers.count = n;
    this.scene.add(stems, heads, centers);
    yield;

    // Кусты
    const bushGeo = mergeGeometries([
      new THREE.IcosahedronGeometry(0.6, 1).translate(0, 0.45, 0),
      new THREE.IcosahedronGeometry(0.45, 1).translate(0.5, 0.35, 0.1),
      new THREE.IcosahedronGeometry(0.42, 1).translate(-0.45, 0.32, -0.1),
    ])!;
    const bushN = Math.round(count(55) * this.dens);
    const bushes = new THREE.InstancedMesh(bushGeo, swayToon(0xffffff, 0.04, { map: repeated(foliageTex(), 1.5, 1.5) }), bushN);
    const berries = new THREE.InstancedMesh(
      mergeGeometries([
        new THREE.SphereGeometry(0.07, 6, 4).translate(0.3, 0.7, 0.4),
        new THREE.SphereGeometry(0.07, 6, 4).translate(-0.2, 0.8, 0.45),
        new THREE.SphereGeometry(0.07, 6, 4).translate(0.55, 0.45, 0.35),
      ])!,
      toon(0xe0303a),
      bushN,
    );
    n = 0;
    let nb = 0;
    for (let tries = 0; tries < 600 * this.dens && n < bushN; tries++) {
      if (tries % 1024 === 1023) yield;
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(7, R - 1);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (d > this.shore(a) - 2.5 || !this.isFree(x, z, 1.0, 1.8)) continue;
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, rng.range(0, 6.28), 0);
      dummy.scale.setScalar(rng.range(0.7, 1.2));
      dummy.updateMatrix();
      bushes.setMatrixAt(n, dummy.matrix);
      bushes.setColorAt(n, gc.set(rng.pick([0x3a6a30, 0x447a36, 0x335f2c])));
      if (rng.chance(0.35)) berries.setMatrixAt(nb++, dummy.matrix);
      n++;
    }
    bushes.count = n;
    berries.count = nb;
    bushes.castShadow = true;
    this.scene.add(bushes, berries, instancedOutline(bushes, 0.035, 0));
    yield;
    if (DETAIL.level >= 2 && n > 0) {
      // Листовые карточки по поверхности куста — рваный лиственный край вместо гладкого шара
      const bl: [number, number, number, number][] = [[0, 0.45, 0, 0.6], [0.5, 0.35, 0.1, 0.45], [-0.45, 0.32, -0.1, 0.42]];
      const cards = new THREE.InstancedMesh(
        leafCards(bl, DETAIL.level >= 3 ? 34 : 22, 0.5, 57),
        swayToon(0xffffff, 0.05, { map: leafCardTex(), alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true }),
        n,
      );
      for (let i = 0; i < n; i++) {
        bushes.getMatrixAt(i, dummy.matrix);
        cards.setMatrixAt(i, dummy.matrix);
        bushes.getColorAt(i, gc);
        cards.setColorAt(i, gc.multiplyScalar(1.15));
      }
      cards.receiveShadow = true;
      this.scene.add(cards);
    }

    // Грибы и камешки
    const mushN = Math.round(count(50) * this.dens);
    const caps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.17, 0), toon(0xffffff), mushN);
    const mstems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.07, 0.18, 6).translate(0, 0.09, 0), toon(0xfff2d6), mushN);
    n = 0;
    for (let tries = 0; tries < 400 && n < mushN; tries++) {
      if (tries % 1024 === 1023) yield;
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(6, R - 2);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (!this.isFree(x, z, 0.3, 1.3)) continue;
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(rng.range(0.7, 1.5));
      dummy.updateMatrix();
      caps.setMatrixAt(n, dummy.matrix);
      mstems.setMatrixAt(n, dummy.matrix);
      caps.setColorAt(n, gc.set(rng.pick([0xb8453a, 0xb8453a, 0xb07a40, 0x8a6a5a])));
      n++;
    }
    caps.count = mstems.count = n;
    this.scene.add(caps, mstems);
    yield;

    const pebN = 160;
    const pebbles = new THREE.InstancedMesh(faceted(new THREE.DodecahedronGeometry(0.14, 0)), toon(0xb0aca4), pebN);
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
      dummy.scale.set(rng.range(0.6, 1.6), rng.range(0.4, 0.8), rng.range(0.6, 1.4));
      dummy.updateMatrix();
      pebbles.setMatrixAt(n++, dummy.matrix);
    }
    pebbles.count = n;
    this.scene.add(pebbles);
    yield;

    // Камни по краям троп: тропа читается утоптанной дорожкой, а не пятном цвета
    const edgeN = count(110);
    const edge = new THREE.InstancedMesh(faceted(new THREE.DodecahedronGeometry(0.16, 0)), toon(0x9c958a, { map: stoneTex() }), edgeN);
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
          dummy.scale.set(rng.range(0.6, 1.5), rng.range(0.35, 0.7), rng.range(0.6, 1.3));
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
    const leaf = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.1).rotateX(-Math.PI / 2), toon(0xffffff, { side: THREE.DoubleSide }), litterN);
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
        const g = new THREE.Group();
        g.add(part(G.cyl(0.06, 0.08, 1.6, 6), 0x5a3a22, { pos: [0, 0.8, 0], outline: 0.02 }));
        g.add(part(G.box(0.5, 0.06, 0.06), 0x5a3a22, { pos: [0.2, 1.55, 0], outline: 0.015 }));
        const lamp = new THREE.Mesh(G.box(0.22, 0.28, 0.22), toon(0xffe08a, { emissive: 0xffb84a, emissiveIntensity: 0.9 }));
        lamp.position.set(0.4, 1.35, 0);
        addOutline(lamp, 0.02);
        g.add(lamp);
        const halo = new THREE.Mesh(G.sphere(0.35, 10, 8), glow(0xffc35a, 0.25));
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
        const w = new THREE.Mesh(new THREE.CircleGeometry(0.12, 6), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
        w.position.x = s * 0.1;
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
    const g = new THREE.Group();
    const a = Math.atan2(-s.x, -s.z);
    const ringGeo = faceted(new THREE.TorusGeometry(1.5, 0.28, 6, 14));
    const ring = new THREE.Mesh(ringGeo, toon(0x6f6a7a, { map: stoneTex() }));
    ring.position.y = 1.75;
    addOutline(ring, 0.04);
    ring.castShadow = true;
    g.add(ring);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const rune = new THREE.Mesh(G.box(0.18, 0.24, 0.08), toon(0xc07aff, { emissive: 0x9a4aff, emissiveIntensity: 1 }));
      rune.position.set(Math.cos(ang) * 1.5, 1.75 + Math.sin(ang) * 1.5, 0.25);
      g.add(rune);
    }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.35, 40), portalMaterial(0x6a2ad0, 0xd05aff));
    disc.position.y = 1.75;
    g.add(disc);
    g.add(part(G.box(1.2, 0.4, 0.8), 0x5f5a6a, { pos: [-1.3, 0.2, 0], outline: 0.03 }));
    g.add(part(G.box(1.2, 0.4, 0.8), 0x5f5a6a, { pos: [1.3, 0.2, 0], outline: 0.03 }));
    // Кристаллы вокруг
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.4;
      const cr = new THREE.Mesh(faceted(new THREE.OctahedronGeometry(0.3, 0)), toon(0xb06aff, { emissive: 0x7a2ad0, emissiveIntensity: 0.7 }));
      cr.position.set(Math.cos(ang) * 2.4, 0.35, Math.sin(ang) * 1.6);
      cr.scale.set(0.7, 1.6, 0.7);
      cr.rotation.z = Math.cos(ang) * 0.4;
      addOutline(cr, 0.025);
      g.add(cr);
    }
    g.position.set(s.x, 0, s.z);
    g.rotation.y = a;
    this.scene.add(g);
    this.portals.push({ x: s.x, z: s.z, disc });
  }

  private buildCamp(rng: Rng) {
    const s = this.scene;
    // Костёр
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const st = new THREE.Mesh(G.dodeca(0.2), toon(0x8f8a84));
      st.position.set(Math.cos(a) * 0.65, 0.1, Math.sin(a) * 0.65);
      st.scale.set(1, 0.7, 1);
      addOutline(st, 0.025);
      s.add(st);
    }
    for (let i = 0; i < 3; i++) {
      const log = part(G.cyl(0.08, 0.08, 0.9, 6), 0x6a4024, { pos: [0, 0.12, 0], rot: [Math.PI / 2, (i / 3) * Math.PI, 0.25], outline: 0.02 });
      s.add(log);
    }
    const flame = new Flame(1);
    flame.group.position.y = 0.1;
    s.add(flame.group);
    this.flames.push(flame);
    // Брёвна-скамейки
    for (const a of [0.3, 2.3, 4.3]) {
      const log = part(G.cyl(0.22, 0.22, 1.6, 10), 0x7a4a26, { map: barkTex(), pos: [Math.cos(a) * 2.1, 0.22, Math.sin(a) * 2.1], rot: [Math.PI / 2, 0, 0], outline: 0.03 });
      log.rotation.set(Math.PI / 2, 0, a + Math.PI / 2);
      log.rotation.order = 'YXZ';
      log.rotation.set(Math.PI / 2, a, 0);
      log.castShadow = true;
      s.add(log);
    }
    // Указатель
    const sign = new THREE.Group();
    sign.add(part(G.cyl(0.07, 0.08, 1.8, 6), 0x6a4024, { pos: [0, 0.9, 0], outline: 0.02 }));
    sign.add(part(G.box(0.9, 0.25, 0.06), 0xc79a5a, { pos: [0.3, 1.5, 0], rot: [0, 0, 0.08], outline: 0.02, map: woodTex() }));
    sign.add(part(G.box(0.8, 0.22, 0.06), 0xc79a5a, { pos: [-0.25, 1.15, 0.02], rot: [0, 0.3, -0.06], outline: 0.02, map: woodTex() }));
    sign.position.set(2.0, 0, -2.3);
    s.add(sign);
    // Бочки и ящики у палаток
    for (const [x, z] of [
      [-5.6, -1.8],
      [6.1, -1.6],
    ]) {
      const b = part(G.cyl(0.35, 0.3, 0.8, 12), 0x8a5a2b, { pos: [x, 0.4, z], outline: 0.03, map: woodTex() });
      b.castShadow = true;
      s.add(b, part(G.torus(0.34, 0.025, Math.PI * 2, 4, 16), 0x5a5a5a, { pos: [x, 0.62, z], rot: [Math.PI / 2, 0, 0], outline: false }));
      const crate = part(G.box(0.6, 0.6, 0.6), 0xb07a3a, { map: woodTex(), pos: [x + 0.8 * Math.sign(x), 0.3, z + 0.4], rot: [0, rng.range(0, 1), 0], outline: 0.03 });
      crate.castShadow = true;
      s.add(crate);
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
      if (kind === 'bandit') this.banditCamp(g, rng);
      else if (kind === 'direwolf') this.wolfDen(g, rng);
      else if (kind === 'boar') this.boarWallow(g, rng);
      else if (kind === 'ogre') this.ogreLair(g, rng);
      else if (kind === 'treant') this.treantGrove(g, rng);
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
      const sign = new THREE.Group();
      sign.add(part(G.cyl(0.07, 0.09, 1.9, 7), 0x5a3a22, { pos: [0, 0.95, 0], map: barkTex(), outline: false }));
      sign.add(part(wbox(0.95, 0.24, 0.06, 0.8), 0xc79a5a, { pos: [0.35, 1.55, 0], rot: [0, 0, 0.06], map: woodTex(), outline: false }));
      sign.add(part(G.cone(0.14, 0.2, 3), 0xc79a5a, { pos: [0.88, 1.55, 0], rot: [0, 0, -Math.PI / 2], scale: [1, 1, 0.25], outline: false }));
      sign.add(part(wbox(0.8, 0.22, 0.06, 0.8), 0xb88a4a, { pos: [-0.3, 1.2, 0], rot: [0, 0.4, -0.05], map: woodTex(), outline: false }));
      for (let i = 0; i < 3; i++) sign.add(part(G.dodeca(0.16), 0x8f8a84, { pos: [Math.cos(i * 2.1) * 0.2, 0.08, Math.sin(i * 2.1) * 0.2], map: rockTex(), outline: false }));
      sign.position.set(m.x - (dz / l) * (this.roadHalf + 0.8), 0, m.z + (dx / l) * (this.roadHalf + 0.8));
      sign.rotation.y = Math.atan2(dx, dz) - Math.PI / 2;
      s.add(sign);
      bakeStatic(sign, 40, true);
    }
  }

  /** Стоянка разбойников: палатки, костёр с котелком, ящики, стойка с оружием, колья. */
  private banditCamp(g: THREE.Group, rng: Rng) {
    for (const [a, col] of [[-0.6, 0xc8a878], [0.7, 0xa8784e]] as const) {
      const t = new THREE.Group();
      const r = gableRoof(1.8, 1.25, 2.0, { color: col, map: clothTex(), ov: 0.05, thick: 0.03, tile: 0.8 });
      t.add(r);
      t.add(part(gableGeo(1.8, 1.25, 0.04, 1), shade(col, 0.7), { pos: [0, 0, -1.0], map: clothTex(), outline: false }));
      for (const z of [-1.05, 1.05]) t.add(part(G.cyl(0.04, 0.04, 1.45, 5), 0x5a3a22, { pos: [0, 0.72, z], outline: false }));
      for (const sx of [-1, 1]) t.add(part(G.cyl(0.015, 0.015, 0.9, 3), 0xd8c8a0, { pos: [sx * 1.25, 0.35, 1.15], rot: [0.5, 0, sx * 0.9], outline: false }));
      t.position.set(Math.sin(a) * 3.4, 0, Math.cos(a) * 3.4);
      t.rotation.y = a + Math.PI;
      g.add(t);
    }
    // Костёр с котелком на треноге
    const fx = 0, fz = -1.6;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.add(part(G.dodeca(0.16), 0x8f8a84, { pos: [fx + Math.cos(a) * 0.5, 0.08, fz + Math.sin(a) * 0.5], scale: [1, 0.7, 1], map: rockTex(), outline: false }));
    }
    for (let i = 0; i < 3; i++) g.add(part(G.cyl(0.06, 0.06, 0.7, 6), 0x5a3a22, { pos: [fx, 0.1, fz], rot: [Math.PI / 2, (i / 3) * Math.PI, 0.2], map: barkTex(), outline: false }));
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
    for (let i = 0; i < 3; i++) g.add(part(wbox(0.55, 0.5, 0.55, 0.8), 0xa0743e, { pos: [2.6 + (i % 2) * 0.6, 0.25 + Math.floor(i / 2) * 0.5, -2.1 + (i % 2) * 0.1], rot: [0, rng.range(-0.3, 0.3), 0], map: boardTex(), outline: false }));
    g.add(part(wcyl(0.28, 0.25, 0.7, 12, 1), 0x8a5a2b, { pos: [-2.6, 0.35, -2.2], map: woodTex(), outline: false }));
    for (let i = 0; i < 2; i++) g.add(part(G.sphere(0.28, 10, 8), 0xc8b088, { pos: [-2.1 + i * 0.45, 0.22, -2.6], scale: [1, 0.8, 0.9], map: clothTex(), outline: false }));
    // Стойка с оружием
    const rack = new THREE.Group();
    rack.add(part(wbox(1.2, 0.07, 0.1, 1), 0x5a3a22, { pos: [0, 0.9, 0], map: woodTex(), outline: false }));
    for (const x of [-0.55, 0.55]) rack.add(part(G.cyl(0.04, 0.05, 1.0, 5), 0x5a3a22, { pos: [x, 0.5, 0], outline: false }));
    for (let i = 0; i < 3; i++) {
      rack.add(part(G.cyl(0.02, 0.02, 1.3, 4), 0x8a6a3a, { pos: [-0.3 + i * 0.3, 0.7, 0.07], rot: [0.1, 0, 0], outline: false }));
      rack.add(part(G.cone(0.05, 0.18, 4), 0xb8c0c8, { pos: [-0.3 + i * 0.3, 1.42, 0.14], metal: 0.85, outline: false }));
    }
    rack.position.set(-3.4, 0, -0.6);
    rack.rotation.y = 1.2;
    g.add(rack);
    // Колья полукругом с тыла
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * 0.65 + (i / 8) * Math.PI * 0.7;
      g.add(part(G.cone(0.1, 1.2 + rng.range(0, 0.4), 6), 0x6a4628, { pos: [Math.sin(a) * 4.6, 0.6, Math.cos(a) * 4.6], rot: [Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4], map: barkTex(), outline: false }));
    }
  }

  /** Логово волков: валуны, кости и черепа, сухое дерево. */
  private wolfDen(g: THREE.Group, rng: Rng) {
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * 0.55 + (i / 4) * Math.PI * 0.9;
      const r = rng.range(0.6, 1.1);
      g.add(part(G.dodeca(r), 0x7a7670, { pos: [Math.sin(a) * 3.3, r * 0.45, Math.cos(a) * 3.3], rot: [rng.range(0, 3), rng.range(0, 3), 0], scale: [1.2, 0.75, 1], map: rockTex(), outline: false }));
    }
    for (let i = 0; i < 7; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(1.6, 3.0);
      g.add(part(G.cyl(0.035, 0.035, rng.range(0.4, 0.7), 5), 0xe8dcc0, { pos: [Math.cos(a) * d, 0.04, Math.sin(a) * d], rot: [Math.PI / 2, 0, rng.range(0, 3)], outline: false }));
    }
    for (let i = 0; i < 2; i++) {
      const sk = new THREE.Group();
      sk.add(part(G.sphere(0.14, 8, 6), 0xe8dcc0, { scale: [0.9, 0.8, 1.2], outline: false }));
      for (const s of [-1, 1]) sk.add(part(G.sphere(0.035, 5, 4), 0x1a1410, { pos: [s * 0.05, 0.03, 0.12], outline: false }));
      sk.position.set(-1.8 + i * 3.2, 0.1, -2.2);
      sk.rotation.y = rng.range(-1, 1);
      g.add(sk);
    }
    // Сухое дерево
    const tr = new THREE.Group();
    tr.add(part(G.cyl(0.12, 0.22, 2.4, 7), 0x5a4a3a, { pos: [0, 1.2, 0], rot: [0, 0, 0.1], map: barkTex(), outline: false }));
    for (const [a, h] of [[0.8, 1.6], [-0.9, 2.0], [2.4, 1.3]] as const) tr.add(part(G.cyl(0.03, 0.07, 1.0, 5), 0x5a4a3a, { pos: [Math.cos(a) * 0.35, h + 0.3, Math.sin(a) * 0.35], rot: [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9], map: barkTex(), outline: false }));
    tr.position.set(2.8, 0, -1.4);
    g.add(tr);
  }

  /** Лёжка кабанов: грязевая лужа, поваленное бревно, грибы и папоротник. */
  private boarWallow(g: THREE.Group, rng: Rng) {
    const mud = new THREE.Mesh(new THREE.CircleGeometry(1.4, 20).rotateX(-Math.PI / 2), toon(0x4a3626, { rough: 0.35 }));
    mud.position.set(-2.4, 0.03, -1.2);
    mud.scale.set(1.3, 1, 0.9);
    mud.receiveShadow = true;
    g.add(mud);
    g.add(part(G.cyl(0.32, 0.36, 3.2, 10), 0x6a4a32, { pos: [2.2, 0.32, -1.8], rot: [Math.PI / 2, 0, 0.9], map: barkTex(), outline: false }));
    g.add(part(G.cyl(0.3, 0.3, 0.04, 10), 0xc8a070, { pos: [2.2 + Math.sin(0.9) * 1.6, 0.32, -1.8 - Math.cos(0.9) * 1.6], rot: [Math.PI / 2, 0, 0.9], outline: false }));
    for (let i = 0; i < 6; i++) {
      const x = rng.range(1, 3.4), z = rng.range(-3, -0.8);
      g.add(part(G.cyl(0.025, 0.03, 0.14, 5), 0xf0e8d8, { pos: [x, 0.07, z], outline: false }));
      g.add(part(G.halfSphere(0.08), i % 2 ? 0xc83a2a : 0xb07a4a, { pos: [x, 0.13, z], outline: false }));
    }
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * 0.6 + i * 0.4;
      g.add(part(G.cone(0.5, 0.7, 6), 0x3e7a34, { pos: [Math.sin(a) * 3.8, 0.35, Math.cos(a) * 3.8], scale: [1, 1, 0.6], map: leafTex(), outline: false }));
    }
  }

  /** Логово огра: шатёр из шкур, котёл на огне, тотемы с черепами, кучи костей, частокол. */
  private ogreLair(g: THREE.Group, rng: Rng) {
    const tent = new THREE.Group();
    tent.add(part(G.cone(2.6, 3.4, 9), 0x8a6a48, { pos: [0, 1.7, 0], map: hideTex(), outline: false }));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      tent.add(part(G.cyl(0.06, 0.08, 1.4, 5), 0x5a3a22, { pos: [Math.cos(a) * 0.25, 3.5, Math.sin(a) * 0.25], rot: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4], outline: false }));
    }
    tent.add(part(G.box(1.1, 1.5, 0.06), 0x2a1a10, { pos: [0, 0.75, 2.05], rot: [-0.6, 0, 0], outline: false }));
    tent.position.set(0, 0, -6.2);
    g.add(tent);
    // Котёл
    const cx = 2.6, cz = -3.4;
    g.add(part(lathe('cauldron', [[0, -0.5], [0.45, -0.45], [0.66, -0.15], [0.68, 0.15], [0.55, 0.38], [0.6, 0.42]], 14), 0x2a2a2e, { pos: [cx, 0.62, cz], metal: 0.6, outline: false }));
    g.add(part(G.cyl(0.54, 0.54, 0.03, 14), 0x6a8a2a, { pos: [cx, 1.0, cz], outline: false }));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      g.add(part(G.dodeca(0.25), 0x6a6460, { pos: [cx + Math.cos(a) * 0.55, 0.1, cz + Math.sin(a) * 0.55], map: rockTex(), outline: false }));
    }
    const f = new Flame(0.7);
    f.group.position.set(cx, 0.05, cz);
    g.add(f.group);
    this.flames.push(f);
    // Тотемы
    for (const x of [-3.8, 3.8]) {
      const t = new THREE.Group();
      t.add(part(G.cyl(0.1, 0.13, 3.0, 7), 0x5a3a22, { pos: [0, 1.5, 0], map: barkTex(), outline: false }));
      t.add(part(G.sphere(0.3, 10, 8), 0xe8dcc0, { pos: [0, 3.1, 0.05], scale: [1, 0.9, 1.1], outline: false }));
      for (const s of [-1, 1]) {
        t.add(part(G.sphere(0.07, 6, 4), 0x1a1410, { pos: [s * 0.11, 3.15, 0.33], outline: false }));
        t.add(part(tube(`horn${s}`, [[s * 0.2, 3.2, 0], [s * 0.45, 3.35, -0.05], [s * 0.55, 3.65, -0.1]], 0.07, 0.015, 6, 8), 0xd8c8a0, { outline: false }));
      }
      t.add(part(G.box(0.8, 0.5, 0.03), 0x8a2a1a, { pos: [0, 2.4, 0.12], map: clothTex(), outline: false }));
      t.position.set(x, 0, -2.8);
      g.add(t);
    }
    // Кости
    for (let i = 0; i < 14; i++) {
      const a = rng.range(Math.PI * 0.6, Math.PI * 1.4);
      const d = rng.range(2.5, 5);
      g.add(part(G.cyl(0.05, 0.06, rng.range(0.5, 1.1), 5), 0xe8dcc0, { pos: [Math.sin(a) * d, 0.06, Math.cos(a) * d], rot: [Math.PI / 2, 0, rng.range(0, 3)], outline: false }));
    }
    // Частокол за логовом
    for (let i = 0; i < 16; i++) {
      const a = Math.PI * 0.6 + (i / 15) * Math.PI * 0.8;
      const h = 1.8 + rng.range(0, 0.6);
      g.add(part(G.cyl(0.17, 0.2, h, 7), 0x6a4628, { pos: [Math.sin(a) * 8, h / 2, Math.cos(a) * 8], map: barkTex(), outline: false }));
      g.add(part(G.cone(0.17, 0.35, 7), 0xa87a48, { pos: [Math.sin(a) * 8, h + 0.17, Math.cos(a) * 8], outline: false }));
    }
  }

  /** Роща древня: кольцо замшелых камней, огромные корни, светящиеся грибы. */
  private treantGrove(g: THREE.Group, rng: Rng) {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const h = 1.8 + rng.range(0, 0.9);
      const st = new THREE.Group();
      st.add(part(wbox(0.6, h, 0.4, 1.5), 0x8a8a80, { pos: [0, h / 2, 0], map: rockTex(), outline: false }));
      st.add(part(G.sphere(0.36, 8, 6), 0x4e7a34, { pos: [0, h, 0], scale: [1, 0.35, 0.8], map: leafTex(), outline: false }));
      st.add(part(G.sphere(0.3, 8, 6), 0x4e7a34, { pos: [0.1, 0.15, 0.15], scale: [1.2, 0.45, 1], map: leafTex(), outline: false }));
      st.position.set(Math.sin(a) * 6.6, 0, Math.cos(a) * 6.6);
      st.rotation.set(0, a, rng.range(-0.08, 0.08));
      g.add(st);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      g.add(part(tube(`root${i}`, [[Math.sin(a) * 1.5, 0.3, Math.cos(a) * 1.5], [Math.sin(a) * 2.6, 0.45, Math.cos(a) * 2.6], [Math.sin(a + 0.2) * 3.8, 0.15, Math.cos(a + 0.2) * 3.8], [Math.sin(a + 0.3) * 4.6, -0.1, Math.cos(a + 0.3) * 4.6]], 0.28, 0.06, 7, 12), 0x5a4632, { map: barkTex(), outline: false }));
    }
    const shroom = toon(0x9affd0, { emissive: 0x3affb0, emissiveIntensity: 1.3 });
    for (let i = 0; i < 12; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(3, 6);
      const k = rng.range(0.7, 1.4);
      g.add(part(G.cyl(0.03 * k, 0.04 * k, 0.2 * k, 5), 0xe8f0e0, { pos: [Math.cos(a) * d, 0.1 * k, Math.sin(a) * d], outline: false }));
      const cap = new THREE.Mesh(G.halfSphere(0.1 * k), shroom);
      cap.position.set(Math.cos(a) * d, 0.2 * k, Math.sin(a) * d);
      g.add(cap);
    }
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
        if (kind === 0) g.add(part(G.ico(0.16, 1), k % 2 ? 0x6aaa54 : 0x5a9a48, { pos: [x, 0.22, z], scale: [1, 0.75, 1], map: leafTex(), outline: false }));
        else if (kind === 1) {
          for (const dx of [-0.06, 0.06]) g.add(part(G.cone(0.05, 0.3, 4), 0x4a9a3a, { pos: [x + dx, 0.29, z], rot: [0, 0, dx * 3], outline: false }));
          g.add(part(G.cyl(0.035, 0.03, 0.04, 6), 0xe07a2a, { pos: [x, 0.15, z], outline: false }));
        } else if (kind === 2) for (const dx of [-0.05, 0, 0.05]) g.add(part(G.cyl(0.012, 0.012, 0.32, 4), 0x6aaa4a, { pos: [x + dx, 0.3, z], rot: [0, 0, dx * 2], outline: false }));
        else if (k % 2 === 0) {
          g.add(part(G.sphere(0.17, 10, 8), 0xe08a2a, { pos: [x, 0.25, z], scale: [1.1, 0.75, 1.1], outline: false }));
          g.add(part(G.cyl(0.02, 0.025, 0.08, 5), 0x5a6a2a, { pos: [x, 0.39, z], outline: false }));
        } else g.add(part(G.ico(0.15, 0), 0x4a8a3a, { pos: [x, 0.18, z], scale: [1.4, 0.45, 1.1], map: leafTex(), outline: false }));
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
          const h = rng.range(0.55, 0.75);
          g.add(part(G.cone(0.15, h, 5), k % 2 ? 0xdcb44a : 0xcaa040, { pos: [x, 0.08 + h / 2, z], map: thatchTex(), outline: false }));
          if (fine()) g.add(part(G.cone(0.05, 0.18, 4), 0xe8c860, { pos: [x + 0.04, 0.12 + h, z], rot: [0.3, 0, 0.2], map: thatchTex(), outline: false }));
        } else {
          g.add(part(G.ico(0.17, 1), k % 3 ? 0x7ab45a : 0x8ac46a, { pos: [x, 0.2, z], scale: [1, 0.72, 1], map: leafTex(), outline: false }));
          g.add(part(G.ico(0.2, 0), 0x4a8a3a, { pos: [x, 0.12, z], scale: [1.3, 0.35, 1.3], map: leafTex(), outline: false }));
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
    well.add(part(wcyl(0.55, 0.6, 0.7, 14, 1.2), 0x9a9288, { pos: [0, 0.35, 0], map: ashlarTex(), outline: false }));
    well.add(part(G.cyl(0.46, 0.46, 0.04, 14), 0x2a4a6a, { pos: [0, 0.5, 0], outline: false }));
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
    const yard = this.dirtPatch(2.6, 0.022);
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
    const life = new THREE.Group();
    life.position.set(f.x, 0, f.z);
    life.rotation.y = f.rot;
    life.userData.dynamic = true;
    const job = (['hoe', 'water', 'chop'] as const)[f.job % 3];
    let man: PeasantModel;
    if (job === 'hoe') {
      man = new PeasantModel('hoe', 0.2 + ((idx * 0.37) % 0.8));
      man.root.position.set(0.3, 0, -0.35);
      man.root.rotation.y = Math.PI;
    } else if (job === 'chop') {
      man = new PeasantModel('chop', 0.15 + ((idx * 0.29) % 0.8));
      man.root.position.set(-5.3, 0, 2.35);
      man.root.rotation.y = Math.PI;
    } else man = new PeasantModel('water', 0.6 + ((idx * 0.21) % 0.4), [W.x + 0.75, W.z - 0.45, gx0 - 0.55, -1.6]);
    life.add(man.root);
    this.farmFolk.push({ m: man, x: f.x, z: f.z });
    if (fine()) {
      for (let i = 0; i < 3; i++) {
        const hen = new ChickenModel(-1.6, 0.6, 1.3, (idx * 3 + i) * 0.173);
        life.add(hen.root);
        this.farmFolk.push({ m: hen, x: f.x, z: f.z });
      }
    }
    this.scene.add(life);
  }

  /** Пятно вытоптанной земли с рваным мягким краем (поляна у костра, дворы хуторов). */
  private dirtPatch(r: number, y: number): THREE.Mesh {
    const segs = 40;
    const rings = [0, r * 0.55, r * 0.78, r];
    const pos: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    pos.push(0, y, 0);
    col.push(1, 1, 1, 1);
    uv.push(0, 0);
    for (let k = 1; k < rings.length; k++)
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2;
        const rr = rings[k] * (1 + 0.08 * Math.sin(a * 5 + k) + 0.05 * Math.sin(a * 11));
        const x = Math.cos(a) * rr;
        const z = Math.sin(a) * rr;
        pos.push(x, y, z);
        col.push(1, 1, 1, k === rings.length - 1 ? 0 : 1);
        uv.push(x / 5, z / 5);
      }
    for (let j = 0; j < segs; j++) idx.push(0, 1 + ((j + 1) % segs), 1 + j);
    for (let k = 1; k < rings.length - 1; k++)
      for (let j = 0; j < segs; j++) {
        const a = 1 + (k - 1) * segs + j;
        const b = 1 + (k - 1) * segs + ((j + 1) % segs);
        idx.push(a, b, a + segs, b, b + segs, a + segs);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, trackMat(trackTex('plain')));
    m.receiveShadow = true;
    m.renderOrder = 1;
    m.userData.baked = true;
    return m;
  }

  private buildDistant(rng: Rng) {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rng.range(-0.3, 0.3);
      const d = rng.range(55, 75) * this.k;
      const g = new THREE.Group();
      const r = rng.range(3, 7);
      // Песчаная отмель полого уходит под воду, сверху — травяной холм и ёлки
      const sand = new THREE.Mesh(new THREE.LatheGeometry([[r * 1.75, -1.5], [r * 1.5, -0.75], [r * 1.36, -0.42], [r * 1.18, -0.12], [r * 0.95, 0.05], [0, 0.1]].map(([x, y]) => new THREE.Vector2(x, y)), 28), toon(0xd8c79a));
      g.add(sand);
      const isle = new THREE.Mesh(new THREE.LatheGeometry([[r * 1.12, -0.1], [r * 1.02, 0.18], [r * 0.7, 0.5], [r * 0.3, 0.78], [0, 0.85]].map(([x, y]) => new THREE.Vector2(x, y)), 22), toon(0x5a8a40));
      g.add(isle);
      for (let k = 0; k < Math.round(r * 1.6); k++) {
        const ta = rng.range(0, Math.PI * 2);
        const td = Math.sqrt(rng.range(0, 1)) * r * 0.75;
        const h = rng.range(0.8, 1.25);
        const y = 0.75 * (1 - td / r);
        for (let j = 0; j < 3; j++) {
          const t = new THREE.Mesh(G.cone(0.95 - j * 0.24, 1.3, 8), toon([0x2a5a3a, 0x316642, 0x3a744a][j]));
          t.position.set(Math.cos(ta) * td, y + (0.9 + j * 0.62) * h, Math.sin(ta) * td);
          t.scale.setScalar(h);
          g.add(t);
        }
      }
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      g.position.set(x, 0, z);
      this.scene.add(g);
      this.seaRocks.push([x, z, r * 1.37, 1]);
    }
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
    for (const p of this.portals) p.disc.rotation.z += dt * 0.5;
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
