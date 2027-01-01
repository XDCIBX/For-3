import * as THREE from 'three';
import { BUILDINGS, GATE_ARC, Rng, YARD_PROPS, HOUSE_SCALE, GATE_POS, MERCHANT, MERCHANT_NPC, PLAZA, SIEGE_CAMP, TOWER_ANGLES, TOWN_SPOTS, TREB_SPOTS, WALL_C, WALL_R, emptyTown, trebCount, type BuildingId, type HeroClass, type Town } from '@game/shared';
import { G, glow, part, toon } from './toon';
import { ashlarTex, barkTex, clothTex, cobbleTex, repeated, rockTex, trackTex, woodTex } from './textures';
import { IRON, arcWallGeo, flowersFrom, gableRoof, loophole, roundTower, wbox, wcyl } from './architecture';
import { cached, plate, tube } from './forge';
import { barrelProp, crateProp, firePit, flagCloth, hayHeap, logProp, spokedWheel, streetLamp, wellRing } from './props';
import { sackProp } from './camps';
import { buildingSite, weaponRack } from './yardprops';
import { marketStall } from './innprops';
import { buildHouse, buildShrine } from './houses';
import { fine } from './details';
import { bakePiece, bakeStatic, bakeStaticSteps, crafted, releaseBaked } from './bake';
import { dirtPatch, noise2, ribbon, trackMat } from './tracks';
import { plazaEdge, type Mouth } from './paving';
import { DETAIL, count } from './detail';
import { boulderGeo } from './rocks';
import { groundMat, plantBushes, plantFlowers, plantGrass, plantTrees, type PlantedTree, type Sprout } from './flora';
import { finishStage, makeSun, motes, skyTexture, type Stage } from './env';
import { Flame } from './fire';
import type { Particles } from './particles';
import { forgeFolk } from './folk';
import { sculptAhead } from './sculpt';
import { paced, pacedInto } from './pace';
import { DARK_WOOD, GOLD, MerchantModel, ROOF_RED, STONE, WOOD, LOOKS, lookOf, newAnim, soldierFigure, towerModel, trebModel, type Anim } from './soldiers';
import { buildTent } from './tent';
import { CityGate, type GateEvent } from './gate';

/**
 * Поселение героя. Пять домов (кузница, оружейная, храм, алтарь возрождения, банк), укрепления (стены,
 * башни лучников, требушеты) и войска (копейщики, лучники, рыцари, катапульты строем на плацу).
 * Каждый дом перестраивается при улучшении: уровень 0 — стройплощадка, 1 — хижина, дальше растут размер,
 * камень, фахверк, пристройка, золото и флаги.
 *
 * CityModel — сам город (его ставят и сцена поселения, и открытый мир, и поле осады), TownStage — диорама
 * после таверны, SiegeStage — город защитника с лагерем штурмующих перед воротами.
 */

/** Где стоит каждый дом, отряд или укрепление (x, z) и куда смотрит фасад. */
const SPOTS: Record<BuildingId, { x: number; z: number; rot: number }> = {
  ...TOWN_SPOTS,
  // Укрепления: точка для подсветки и эффектов
  walls: { x: 0, z: -15.6, rot: 0 },
  towers: { x: -11, z: -10, rot: 0 },
  trebuchet: { x: 0, z: -13.2, rot: 0 },
  // Войска строем на плацу у ворот
  spearmen: { x: -5.4, z: 6.6, rot: 0 },
  bowmen: { x: -7.8, z: 3.4, rot: 0.5 },
  knights: { x: 5.4, z: 6.6, rot: 0 },
  catapults: { x: 7.9, z: 3.3, rot: -0.5 },
};
const ARMY = new Set<BuildingId>(['spearmen', 'bowmen', 'knights', 'catapults']);

/** Рыночная лавка на площади. */
function stall(x: number, z: number, ry: number, col: number, kind: 0 | 1): THREE.Group {
  const g = marketStall(col, kind);
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  return g;
}

/** Контрфорс: столб кладки, у которого верх скошен наружу на drop. Низ — в нуле, наружу — +z. */
function buttressGeo(w: number, h: number, d: number, drop: number): THREE.BufferGeometry {
  return cached(`buttress|${w}|${h.toFixed(3)}|${d}|${drop}`, () => {
    const g = wbox(w, h, d, 2).clone();
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0 && p.getZ(i) > 0) {
      p.setY(i, p.getY(i) - drop);
      // У боковых и передней граней кладка не растягивается
      if (Math.abs(g.attributes.normal.getY(i)) < 0.5) uv.setY(i, uv.getY(i) - drop / 2);
    }
    g.translate(0, h / 2, 0);
    g.computeVertexNormals();
    return g;
  });
}

/** Скамья у дорожки и фонарь рядом. */
function bench(x: number, z: number, ry: number): THREE.Group {
  const g = new THREE.Group();
  const wood = woodTex();
  // Сиденье и спинка из реек на кованых боковинах
  for (let i = 0; i < 3; i++) g.add(part(G.box(0.045, 1.36, 0.105), i % 2 ? 0x96683c : WOOD, { pos: [0, 0.46, -0.11 + i * 0.118], rot: [0, 0, Math.PI / 2], map: wood, outline: false }));
  for (let i = 0; i < 2; i++) g.add(part(G.box(0.12, 1.36, 0.035), i ? 0x96683c : WOOD, { pos: [0, 0.65 + i * 0.145, -0.2 - i * 0.03], rot: [-0.18, 0, Math.PI / 2], map: wood, outline: false }));
  for (const s of [-1, 1]) {
    const x = s * 0.56;
    g.add(part(tube('benchLeg', [[0, 0, 0.2], [0, 0.05, 0.16], [0, 0.3, 0.15], [0, 0.43, 0.17]], 0.024, 0.022, 7, 12), IRON, { pos: [x, 0, 0], metal: 0.7, rough: 0.5, outline: false }));
    g.add(part(tube('benchBack', [[0, 0, -0.26], [0, 0.05, -0.2], [0, 0.42, -0.17], [0, 0.66, -0.225], [0, 0.88, -0.27], [0, 0.93, -0.32]], 0.024, 0.018, 7, 18), IRON, { pos: [x, 0, 0], metal: 0.7, rough: 0.5, outline: false }));
    g.add(part(tube('benchArm', [[0, 0.43, 0.17], [0, 0.6, 0.22], [0, 0.66, 0.14], [0, 0.63, -0.02], [0, 0.66, -0.22]], 0.02, 0.018, 7, 18), IRON, { pos: [x, 0, 0], metal: 0.7, rough: 0.5, outline: false }));
    g.add(part(G.box(0.03, 0.03, 0.36), IRON, { pos: [x, 0.42, 0], metal: 0.7, rough: 0.5, outline: false }));
  }
  const lamp = lampPost(0.95, 0);
  g.add(lamp);
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  return g;
}

/** Телега с сеном и бочками. */
function cart(x: number, z: number, ry: number): THREE.Group {
  const g = new THREE.Group();
  const wood = woodTex();
  // Дно из досок поперёк, решётчатые борта, ось, оглобли с перекладиной
  for (let i = 0; i < 7; i++) g.add(part(G.box(0.05, 1.02, 0.215), i % 2 ? 0x9a6a3c : WOOD, { pos: [0, 0.56, -0.69 + i * 0.23], rot: [0, 0, Math.PI / 2], map: wood, outline: false }));
  for (const s of [-1, 1]) {
    g.add(part(G.box(0.08, 0.1, 1.66), DARK_WOOD, { pos: [s * 0.42, 0.49, 0], map: wood, outline: false }));
    for (const y of [0.72, 0.92]) g.add(part(G.box(0.035, 0.09, 1.66), y > 0.8 ? 0x96683c : WOOD, { pos: [s * (0.52 + (y - 0.58) * 0.18), y, 0], rot: [0, 0, -s * 0.18], map: wood, outline: false }));
    for (const zz of [-0.78, -0.26, 0.26, 0.78]) g.add(part(G.box(0.05, 0.5, 0.055), DARK_WOOD, { pos: [s * 0.545, 0.76, zz], rot: [0, 0, -s * 0.18], map: wood, outline: false }));
    const w = spokedWheel(0.38, 0.09, 8);
    w.position.set(s * 0.66, 0.38, 0.12);
    g.add(w);
    g.add(part(tube(`shaft${s}`, [[s * 0.4, 0.5, 0.7], [s * 0.36, 0.36, 1.3], [s * 0.3, 0.12, 2.0]], 0.036, 0.028, 8, 10), DARK_WOOD, { map: wood, outline: false }));
  }
  g.add(part(G.cyl(0.04, 0.04, 1.36, 8), DARK_WOOD, { pos: [0, 0.38, 0.12], rot: [0, 0, Math.PI / 2], map: wood, outline: false }));
  g.add(part(G.box(0.05, 0.98, 0.3), WOOD, { pos: [0, 0.75, -0.82], rot: [0, 0, Math.PI / 2], map: wood, outline: false }));
  g.add(part(G.cyl(0.026, 0.026, 0.66, 8), DARK_WOOD, { pos: [0, 0.14, 1.94], rot: [0, 0, Math.PI / 2], outline: false }));
  const hay = hayHeap(3);
  hay.position.set(0, 0.7, -0.22);
  hay.scale.set(0.5, 0.42, 0.58);
  g.add(hay);
  const keg = barrelProp(0.62);
  keg.position.set(0.16, 0.585, 0.53);
  g.add(keg);
  const sack = sackProp(2);
  sack.position.set(-0.24, 0.585, 0.55);
  sack.scale.multiplyScalar(0.8);
  g.add(sack);
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  return g;
}

/** Фонарный столб: кованый кронштейн и фонарь с тёплым светом. */
function lampPost(x: number, z: number): THREE.Group {
  const g = streetLamp();
  g.position.set(x, 0, z);
  return g;
}

/** Свободно ли место во дворе и вокруг города: не на домах, площади, тропах, дороге, стене и плацу. pad — запас. */
function openSpot(x: number, z: number, pad: number): boolean {
  if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.r + 0.35 + pad) return false;
  if (Math.abs(x) < 1.35 + pad && z > PLAZA.z) return false;
  if (Math.abs(Math.hypot(x - WALL_C.x, z - WALL_C.z) - WALL_R) < 0.85 + pad) return false;
  for (const b of ['forge', 'armory', 'temple', 'shrine', 'bank'] as const) {
    const s = TOWN_SPOTS[b];
    if (Math.hypot(x - s.x, z - s.z) < 2.35 + pad) return false;
    // Тропинка от площади к дому
    const dx = s.x - PLAZA.x, dz = s.z - PLAZA.z;
    const t = Math.max(0, Math.min(1, ((x - PLAZA.x) * dx + (z - PLAZA.z) * dz) / (dx * dx + dz * dz)));
    if (Math.hypot(PLAZA.x + dx * t - x, PLAZA.z + dz * t - z) < 0.75 + pad) return false;
  }
  for (const [px, pz, r] of YARD_PROPS) if (Math.hypot(x - px, z - pz) < r + pad) return false;
  return true;
}

/** Высота луга вокруг города: у стен ровно, дальше — пологие холмы; поле боя перед воротами осады совсем плоское. */
function meadowY(x: number, z: number, openFront: boolean): number {
  const r = Math.hypot(x, z + 3);
  const front = openFront && z > 0 ? 14 : 0;
  const k = THREE.MathUtils.smoothstep(r, 25 + front, 58 + front);
  return k * (5.5 + 3.4 * noise2(x * 0.55 + 7, z * 0.55)) + THREE.MathUtils.smoothstep(r, 18, 24) * (1 - k) * noise2(x * 1.3, z * 1.3) * 0.12 * (openFront ? THREE.MathUtils.smoothstep(-z, 0, 6) : 1);
}

/** Небо, свет, луг, холмы и лес вокруг города (сцены поселения и осады). */
function* countryside(s: THREE.Scene, openFront: boolean, seed: number): Generator<void, THREE.DirectionalLight> {
  s.background = skyTexture('#4f8fd0', '#cfe2ea', '#f6dfb0');
  s.fog = new THREE.Fog(0xcddde0, 46, 125);
  s.add(new THREE.HemisphereLight(0xdfe9f4, 0x66703c, 0.5));
  // Тёплое солнце сбоку и невысоко: фасады освещены, от домов и деревьев — длинные мягкие тени
  const sun = makeSun(2.75, 0xffe6bc, [-17, 21, 14], openFront ? 36 : 23, 2048);
  s.add(sun, sun.target);
  // Луг: пятна трёх трав, вытоптанная земля у ворот и под стенами, мягкие холмы вдали
  const rings = [0, 34, 46, 60][DETAIL.level], segs = [0, 64, 96, 128][DETAIL.level], R = 82;
  const pos: number[] = [], col: number[] = [], uv: number[] = [], det: number[] = [], idx: number[] = [];
  const A = new THREE.Color(0x71924e), B = new THREE.Color(0x5c7a40), C = new THREE.Color(0x8fa560), D = new THREE.Color(0x9a8058), c = new THREE.Color();
  const ring = (i: number) => {
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const r = Math.pow(i / rings, 1.25) * R;
      const x = Math.cos(a) * r, z = Math.sin(a) * r - 3;
      pos.push(x, meadowY(x, z, openFront), z);
      uv.push(x / 3.2, z / 3.2);
      const n = noise2(x * 1.6, z * 1.6);
      c.copy(A).lerp(n > 0 ? C : B, Math.abs(n) * 0.85);
      let g = 1;
      const w = Math.abs(r - WALL_R);
      if (w < 2.2) {
        const k = (1 - w / 2.2) * 0.75 * (0.7 + 0.3 * noise2(x * 4, z * 4));
        c.lerp(D, k);
        g = 1 - k * 0.9;
      }
      const gate = Math.hypot(x, (z - GATE_POS.z - 1.5) * 0.7);
      if (gate < 4) {
        const k = (1 - gate / 4) * 0.8;
        c.lerp(D, k);
        g = Math.min(g, 1 - k);
      }
      col.push(c.r, c.g, c.b);
      det.push(g);
    }
  };
  for (let i = 0; i <= rings; i++) {
    ring(i);
    if (i % 10 === 9) yield;
  }
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < segs; j++) {
      const a = i * segs + j, b = i * segs + ((j + 1) % segs);
      if (i > 0) idx.push(a, b, a + segs);
      idx.push(b, b + segs, a + segs);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('detail', new THREE.Float32BufferAttribute(det, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, yield* paced(() => groundMat()));
  ground.receiveShadow = true;
  s.add(ground);
  yield;
  const rng = new Rng(seed);
  // Лес кольцом: у стен — отдельные дубы и берёзы с подлеском, дальше гуще и хвойный
  const trees: PlantedTree[] = [];
  const free = (x: number, z: number, gap: number) => trees.every((t) => Math.hypot(t.x - x, t.z - z) > gap);
  const plant = (x: number, z: number, scale: number, variant: number, gap: number) => {
    if (free(x, z, gap)) trees.push({ x, z, y: meadowY(x, z, openFront) - 0.05, rot: rng.range(0, 6.28), scale, variant });
  };
  const N = [0, 60, 84, 110][DETAIL.level];
  for (let i = 0; i < N; i++) {
    const a = rng.range(0, Math.PI * 2);
    if (Math.sin(a) > (openFront ? 0.35 : 0.62)) continue; // не загораживаем вид спереди
    const far = i % 3 !== 0;
    const r = WALL_R + (far ? rng.range(9, 27) : rng.range(3.6, 9));
    plant(WALL_C.x + Math.cos(a) * r, WALL_C.z + Math.sin(a) * r, rng.range(0.95, 1.5), far && rng.chance(0.55) ? 0 : rng.chance(0.65) ? 1 : 2, 2.3);
  }
  // Поле боя перед воротами открыто, по бокам — перелески
  if (openFront) for (let i = 0; i < 26; i++) plant((i % 2 ? 1 : -1) * rng.range(17, 31), rng.range(6, 36), rng.range(0.9, 1.4), rng.chance(0.5) ? 0 : rng.chance(0.6) ? 1 : 2, 2.4);
  yield* pacedInto(s, () => plantTrees(s, trees));
  yield;
  const bushes: Sprout[] = [];
  for (let i = 0; i < count(34); i++) {
    const a = rng.range(0, Math.PI * 2), r = WALL_R + rng.range(1.7, 9);
    const x = Math.cos(a) * r, z = WALL_C.z + Math.sin(a) * r;
    if (Math.abs(x) < (openFront ? 13 : 5) && z > 8) continue; // по полю боя ходят войска
    bushes.push({ x, z, rot: rng.range(0, 6.28), scale: rng.range(0.8, 1.5), color: rng.pick([0x3a6a30, 0x447a36, 0x335f2c]), berries: rng.chance(0.3) });
  }
  yield* pacedInto(s, () => plantBushes(s, bushes));
  const grass: { x: number; z: number; k?: number }[] = [];
  const gn = [0, 900, 1500, 2600][DETAIL.level];
  for (let i = 0; i < gn; i++) {
    const a = rng.range(0, Math.PI * 2), r = WALL_R + 0.8 + Math.pow(rng.next(), 1.4) * 13;
    const x = Math.cos(a) * r, z = WALL_C.z + Math.sin(a) * r;
    if (Math.abs(x) < 1.7 && z > 0) continue;
    if (openFront && z > 11 && Math.abs(x) < 13 && rng.chance(0.75)) continue; // поле боя вытоптано
    grass.push({ x, z, k: 1.15 });
  }
  yield* pacedInto(s, () => plantGrass(s, grass, seed + 3));
  yield;
  // Валуны у опушки
  yield* paced(() => {
    for (let i = 0; i < 14; i++) boulderGeo(1 + (i % 7), i % 2 === 0);
  });
  const deco = new THREE.Group();
  for (let i = 0; i < 16; i++) {
    const a = rng.range(0, Math.PI * 2), r = WALL_R + rng.range(2.4, 11), k = rng.range(0.35, 0.95);
    const x = Math.cos(a) * r, z = WALL_C.z + Math.sin(a) * r;
    if (Math.abs(x) < (openFront ? 14 : 6) && z > 8) continue;
    deco.add(part(boulderGeo(1 + (i % 7), i % 2 === 0), rng.pick([0x8c8e8c, 0x86888a, 0x958f84]), { pos: [x, k * 0.25, z], scale: [k * 1.15, k * 0.85, k], rot: [0, rng.range(0, 6.28), 0], map: rockTex(), vertexColors: true, outline: false }));
  }
  s.add(deco);
  yield* bakeStaticSteps(deco, 14);
  if (DETAIL.level >= 2) s.add(motes({ count: DETAIL.level >= 3 ? 220 : 120, color: 0xfff2c0, color2: 0xe8ffd0, size: 0.07, area: 30, height: 6, rise: 0.06, drift: 1, flicker: 0.6 }));
  return sun;
}

export interface CityOpts {
  /** Башни, требушеты и створки ворот (при осаде их показывают отряды-сооружения). */
  structures: boolean;
  /** Войска строем на плацу. */
  army: boolean;
  /** Мощёная дорога от ворот прямо наружу (в открытом мире к воротам ведёт свой тракт). */
  outerRoad?: boolean;
}

/** Постройки одного хозяина. Обычно он один; в осадах города всех героев стоят на одном месте и сменяются целиком. */
interface Built {
  root: THREE.Group;
  color: number;
  levels: Town;
  groups: Map<BuildingId, THREE.Group>;
  /** Анимируемые детали каждого здания (пересоздаются вместе с ним). */
  anim: Map<BuildingId, Anim>;
  gate: CityGate | null;
}

export class CityModel {
  readonly root = new THREE.Group();
  private opts: CityOpts;
  private base = new THREE.Group();
  private owners = new Map<string, Built>();
  private cur!: Built;
  /** Улучшение, которое сейчас строится понемногу, кадр за кадром: старый дом стоит, пока новый не готов. */
  private job: Generator<void> | null = null;
  private pop = new Map<BuildingId, number>();
  private banner = new THREE.Group();
  private bannerCloth: THREE.Mesh;
  /** Цвет хозяина построек, которые собираются сейчас. */
  private classColor = 0xe0533d;
  private ring: THREE.Mesh;
  private t = 0;
  private emitT = 0;
  private tmp = new THREE.Vector3();
  /** Ворота, которые открываются сами (при осаде их нет — там ворота-сооружение). */
  get gate(): CityGate | null {
    return this.cur.gate;
  }
  /** Сцена должна перерисовать тени (город перестроился). */
  dirty = true;

  /** lazy — без домов: их поставит setTownSteps сразу нужного уровня. bare — ещё и без площади с лавками: её соберёт baseSteps. */
  constructor(opts: CityOpts, lazy = false, bare = false) {
    this.opts = opts;
    this.root.add(this.base);
    if (!bare) for (const _ of this.baseSteps()) void _;
    // Знамя героя на площади — цвет класса
    this.banner.add(part(G.cyl(0.07, 0.09, 4.2, 8), DARK_WOOD, { pos: [0, 2.1, 0], map: woodTex() }));
    this.banner.add(part(G.sphere(0.13, 10, 8), GOLD, { pos: [0, 4.25, 0], metal: 0.9 }));
    this.bannerCloth = flagCloth('pole', 1.7, 1.15, this.classColor);
    this.bannerCloth.position.set(0.06, 3.45, 0);
    this.banner.add(this.bannerCloth);
    this.banner.position.set(-1.7, 0, 0.6);
    this.banner.userData.dynamic = true;
    this.root.add(this.banner);
    // Кольцо подсветки под выбранным домом
    this.ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.0, 48).rotateX(-Math.PI / 2), glow(0xffe07a, 0.55));
    this.ring.position.y = 0.06;
    this.ring.visible = false;
    this.root.add(this.ring);
    this.show(this.owner('', this.classColor));
    if (!lazy) this.setTown(emptyTown(), this.classColor);
  }

  private owner(key: string, color: number): Built {
    let o = this.owners.get(key);
    if (!o) {
      o = { root: new THREE.Group(), color, levels: emptyTown(), groups: new Map(), anim: new Map(), gate: null };
      o.root.visible = false;
      this.root.add(o.root);
      this.owners.set(key, o);
    }
    return o;
  }

  /** Убрать знамя с площади (оно стоит между камерой и лавкой торговца). */
  flagless(on: boolean) {
    this.banner.visible = !on;
  }

  /** Показать город этого хозяина. */
  private show(o: Built) {
    if (this.cur === o) return;
    if (this.cur) this.cur.root.visible = false;
    this.cur = o;
    o.root.visible = true;
    this.pop.clear();
    this.paintBanner(o.color);
    this.dirty = true;
  }

  private paintBanner(color: number) {
    this.bannerCloth.geometry = flagCloth('pole', 1.7, 1.15, color).geometry;
  }

  /** Площадь, тропинки, лавки — порциями. */
  *baseSteps(): Generator<void> {
    // Фактуры при первом показе рисуются долго — по одной за шаг
    for (const tex of [cobbleTex, ashlarTex, () => trackTex('trail')]) {
      tex();
      yield;
    }
    yield* pacedInto(this.base, () => this.buildGround());
    yield;
    yield* pacedInto(this.base, () => this.buildDecor());
    yield;
    yield* bakeStaticSteps(this.base, 12, true);
  }

  /**
   * Уровни домов и цвет класса хозяина (для знамён и войск). Новый город (и всё, что с now) ставится сразу, а улучшение
   * на глазах строится понемногу в update и появляется, когда готово. key — чей город, если их несколько.
   */
  setTown(town: Town | undefined, color: number, key = '', now = false) {
    const o = this.owner(key, color);
    this.show(o);
    if (now || o.groups.size < BUILDINGS.length) for (const _ of this.setTownSteps(town, color, key)) void _;
    else if (!this.job && (color !== o.color || (town && BUILDINGS.some((b) => town[b] !== o.levels[b])))) this.job = this.build(o, town, color);
  }

  /** То же по одному дому за шаг (город готовится заранее, между кадрами). */
  *setTownSteps(town: Town | undefined, color: number, key = ''): Generator<void> {
    if (this.job) {
      const j = this.job;
      this.job = null;
      yield* j;
    }
    yield* this.build(this.owner(key, color), town, color);
  }

  private *build(o: Built, town: Town | undefined, color: number): Generator<void> {
    const recolor = color !== o.color;
    if (recolor) {
      o.color = color;
      if (o === this.cur) this.paintBanner(color);
    }
    for (const b of BUILDINGS) {
      const lvl = town ? town[b] : o.levels[b];
      const first = !o.groups.has(b);
      // Знамёна на стенах, башнях и крышах и ткани войск тоже в цвет класса
      const paint = recolor && (o.levels[b] >= 5 || ARMY.has(b) || b === 'walls');
      if (!first && !paint && lvl === o.levels[b]) continue;
      const { g, a, gate } = yield* crafted(() => this.construct(b, lvl, o.color));
      const old = o.groups.get(b);
      if (old) {
        releaseBaked(old);
        old.removeFromParent();
      }
      // «Вырастает» только улучшенный на глазах дом, а не весь город при первом показе
      if (!first && lvl > o.levels[b] && o === this.cur) {
        this.pop.set(b, 0);
        this.raised = b;
      }
      o.levels[b] = lvl;
      o.root.add(g);
      o.groups.set(b, g);
      o.anim.set(b, a);
      if (b === 'walls') {
        if (o.gate?.isOpen) gate?.fling();
        o.gate = gate;
      }
      this.dirty = true;
      yield;
    }
  }

  /** Заготовки для следующих улучшений (лица солдат, рисунки, балки): тогда купленное встаёт почти сразу. */
  private ahead: Generator<void> | null = null;
  private foreseen = new Set<string>();
  private *foresee(): Generator<void> {
    const o = this.cur;
    for (const b of BUILDINGS) {
      const lvl = o.levels[b] + 1, k = `${b}|${lvl}`;
      if (lvl > 5 || this.foreseen.has(k)) continue;
      this.foreseen.add(k);
      yield* sculptAhead(() => void this.construct(b, lvl, o.color));
      yield;
    }
  }

  /** Работа между кадрами: строится улучшение, а когда строить нечего — заготовки (если idle). */
  work(ms: number, idle = false) {
    if (!this.job && !idle) return;
    const end = performance.now() + ms;
    const g = this.job ?? (this.ahead ??= this.foresee());
    while (performance.now() < end)
      if (g.next().done) {
        if (g === this.job) this.job = null;
        else this.ahead = null;
        return;
      }
  }

  /** Что улучшили с прошлого вопроса — туда посмотрит камера. */
  private raised: BuildingId | null = null;
  takeRaised(): BuildingId | null {
    const b = this.raised;
    this.raised = null;
    return b;
  }

  /** Идёт «вырастание» улучшенного дома — его надо доиграть, даже если город далеко. */
  get busy(): boolean {
    return this.pop.size > 0 || !!this.job;
  }

  /** Подсветить дом (карточка под курсором). */
  highlight(b: BuildingId | null) {
    this.ring.visible = !!b;
    if (!b) return;
    const sp = SPOTS[b];
    this.ring.position.x = sp.x;
    this.ring.position.z = sp.z;
    const big = b === 'walls' || b === 'trebuchet' || b === 'towers';
    this.ring.scale.setScalar(big ? 1.6 : b === 'temple' ? 1.25 : 1);
  }

  /** Точка дома в мире — для эффектов улучшения. */
  spot(b: BuildingId): THREE.Vector3 {
    const sp = SPOTS[b];
    this.root.updateWorldMatrix(true, false);
    return new THREE.Vector3(sp.x, 0, sp.z).applyMatrix4(this.root.matrixWorld);
  }

  // ------------------------------------------------------------------ площадь, дорожки, мелочи

  private buildGround() {
    const s = this.base;
    // Мощёная площадь с бордюром
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(PLAZA.r + 0.15, 48).rotateX(-Math.PI / 2), toon(0xb4aa9c, { map: repeated(cobbleTex(), 4, 4) }));
    plaza.position.set(PLAZA.x, 0.03, PLAZA.z);
    plaza.receiveShadow = true;
    s.add(plaza);
    // Узор в центре площади: круг из светлого камня
    const inlay = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.35, 40).rotateX(-Math.PI / 2), toon(0xd8d0c0, { map: repeated(cobbleTex(), 2, 2) }));
    inlay.position.set(PLAZA.x, 0.035, PLAZA.z);
    inlay.receiveShadow = true;
    s.add(inlay);
    const path = (x0: number, z0: number, x1: number, z1: number, w: number, mat: THREE.Material) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2), mat);
      m.position.set((x0 + x1) / 2, 0.025, (z0 + z1) / 2);
      m.rotation.y = Math.atan2(x1 - x0, z1 - z0);
      m.receiveShadow = true;
      s.add(m);
    };
    // Тропинки к домам — утоптанная земля с рваным мягким краем и лёгким изгибом. У площади тропинка расходится шире,
    // упирается в порог из плит, а пыль с неё разнесена по брусчатке
    const trail = trackMat(trackTex('trail')), dust = trackMat(trackTex('plain'), 0xf2ead8);
    const edge = PLAZA.r + 0.25;
    const mouths: Mouth[] = [{ a: Math.PI / 2, half: 1.2 }];
    for (const [i, b] of (['forge', 'armory', 'temple', 'shrine', 'bank'] as const).entries()) {
      const ex = SPOTS[b].x * 0.84, ez = SPOTS[b].z * 0.84;
      const dx = ex - PLAZA.x, dz = ez - PLAZA.z;
      const l = Math.hypot(dx, dz);
      const bend = (i % 2 ? 1 : -1) * 0.28;
      const at = (k: number, side: number) => new THREE.Vector3(PLAZA.x + dx * k - (dz / l) * side, 0, PLAZA.z + dz * k + (dx / l) * side);
      const way = new THREE.CatmullRomCurve3([at(0, 0), at(0.4, bend * 0.5), at(0.7, bend), at(1, 0)]);
      const m = way.getPointAt(edge / way.getLength());
      mouths.push({ a: Math.atan2(m.z - PLAZA.z, m.x - PLAZA.x), half: 0.78, stray: true });
      const from = edge + 0.32;
      const rib = ribbon(way, 0.6, 0.32, trail, { vLen: 4, from, fadeIn: 0.22, fadeOut: 1.6, y: 0.022, jitter: 0.8, wide: (d) => 1 + 0.3 * Math.exp(-(d - from) / 0.6) });
      const spill = ribbon(way, 0.42, 0.45, dust, { vLen: 5, from: PLAZA.r - 1.5, to: from + 0.5, fadeIn: 1.7, fadeOut: 0.4, y: 0.06, jitter: 1.6, alpha: 0.36 });
      if (rib) s.add(rib);
      if (spill) s.add(spill);
    }
    const curb = plazaEdge(edge, mouths);
    curb.position.set(PLAZA.x, 0, PLAZA.z);
    s.add(curb);
    // У домов земля вытоптана
    for (const b of ['forge', 'armory', 'temple', 'shrine', 'bank'] as const) {
      const d = dirtPatch(b === 'shrine' ? 2.9 : 3.2, 0.014, 0xe6dcc4);
      d.position.set(SPOTS[b].x * 0.95, 0, SPOTS[b].z * 0.95 + 0.2);
      s.add(d);
    }
    // Мощёная дорога от ворот наружу
    const roadEnd = this.opts.outerRoad === false ? 11 : 30;
    path(0, 4.6, 0, roadEnd, 2.4, toon(0xa89e90, { map: repeated(cobbleTex(), 1.5, Math.round((roadEnd - 4.6) / 1.6)) }));
    // Колодец на площади: каменный сруб, навес, ворот с ведром
    const well = new THREE.Group();
    well.add(wellRing(0.8, 0.85, 0xa8a298));
    for (const x of [-0.7, 0.7]) well.add(part(wbox(0.12, 1.55, 0.12, 1), DARK_WOOD, { pos: [x, 1.2, 0], map: woodTex(), outline: false }));
    const wr = gableRoof(1.7, 0.6, 1.2, { color: 0x9a3a2a, ov: 0.12, thick: 0.07, tile: 1.1, edge: DARK_WOOD });
    wr.position.y = 1.95;
    wr.rotation.y = Math.PI / 2;
    well.add(wr);
    well.add(part(G.cyl(0.07, 0.07, 1.5, 8), DARK_WOOD, { pos: [0, 1.62, 0], rot: [0, 0, Math.PI / 2], map: woodTex(), outline: false }));
    well.add(part(G.box(0.05, 0.3, 0.05), DARK_WOOD, { pos: [0.82, 1.5, 0], outline: false }));
    well.add(part(G.cyl(0.008, 0.008, 0.45, 3), 0xd8c8a0, { pos: [0.1, 1.38, 0], outline: false }));
    well.add(part(wcyl(0.13, 0.11, 0.22, 10, 0.8), WOOD, { pos: [0.1, 1.06, 0], map: woodTex(), outline: false }));
    well.position.set(1.9, 0, -0.4);
    s.add(well);
  }

  private buildDecor() {
    // Кусты с цветами у домов и вдоль стены, валуны, трава пучками — земля двора живая, а не ровный коврик
    const rng = new Rng(7);
    const bushes: Sprout[] = [], flowers: Sprout[] = [], grass: { x: number; z: number; k?: number }[] = [];
    const place = (n: number, r0: number, r1: number, pad: number, f: (x: number, z: number) => void) => {
      for (let i = 0; i < n; i++) {
        const a = rng.range(0, Math.PI * 2), r = Math.sqrt(rng.range(r0 * r0, r1 * r1));
        const x = Math.cos(a) * r, z = WALL_C.z + Math.sin(a) * r;
        if (openSpot(x, z, pad)) f(x, z);
      }
    };
    // Плац (войска) — без кустов
    const parade = (x: number, z: number) => z > 1.5 && Math.abs(x) > 3;
    place(60, 5, WALL_R - 1.1, 0.75, (x, z) => {
      if (parade(x, z) || bushes.some((b) => Math.hypot(b.x - x, b.z - z) < 2)) return;
      if (rng.chance(0.25)) this.base.add(part(boulderGeo(1 + Math.floor(rng.next() * 7), true), 0x8c8e88, { pos: [x, 0.08, z], scale: 0.42, rot: [0, rng.range(0, 6), 0], map: rockTex(), vertexColors: true, outline: false }));
      else bushes.push({ x, z, rot: rng.range(0, 6.28), scale: rng.range(0.6, 0.95), color: rng.pick([0x3f7234, 0x4a8038, 0x376530]), berries: rng.chance(0.4) });
      const col = rng.pick([0xd0606e, 0xe8c84a, 0xf2f0e8, 0x9a70d0, 0x6a98d8]);
      for (let k = 0; k < 6; k++) {
        const fx = x + rng.range(-1.1, 1.1), fz = z + rng.range(-1.1, 1.1);
        if (openSpot(fx, fz, 0.1)) flowers.push({ x: fx, z: fz, rot: rng.range(0, 6), scale: rng.range(0.6, 0.9), color: col });
      }
    });
    place([0, 420, 800, 1300][DETAIL.level], 0, WALL_R - 0.9, 0, (x, z) => { if (!parade(x, z) || rng.chance(0.3)) grass.push({ x, z, k: 0.8 }); });
    plantBushes(this.base, bushes);
    plantFlowers(this.base, flowers);
    plantGrass(this.base, grass, 19);
    // Рыночные лавки по сторонам площади
    for (const [x, z, ry, col, kind] of [[-4.6, -2.0, 1.0, 0xc84a3a, 0], [4.6, -2.0, -1.0, 0x3a6ac8, 1]] as const) this.base.add(stall(x, z, ry, col, kind));
    // Скамья и фонарь у храмовой дорожки, бочки и ящики у алтарной
    this.base.add(bench(-1.7, -4.4, 0.3));
    this.base.add(cart(1.8, -4.6, -0.4));
    // Деревья в задних углах двора
    plantTrees(this.base, [{ x: -9.6, z: -4.9, rot: 0.4, scale: 0.85, variant: 1 }, { x: 9.6, z: -4.9, rot: 2.1, scale: 0.8, variant: 1 }]);
    // Фонари вдоль главной дороги
    for (const x of [-1.6, 1.6]) this.base.add(lampPost(x, 6.5));
  }

  // ------------------------------------------------------------------ здания

  /** Здание, отряд или стены отдельной группой: в город их ставит build, когда всё готово. */
  private construct(b: BuildingId, lvl: number, color: number): { g: THREE.Group; a: Anim; gate: CityGate | null } {
    this.classColor = color;
    this.newGate = null;
    flowersFrom(BUILDINGS.indexOf(b) * 2);
    const a = newAnim();
    const g = new THREE.Group();
    if (b === 'walls') this.buildWalls(g, lvl, a);
    else if (b === 'towers') this.opts.structures && this.buildTowers(g, lvl, a);
    else if (b === 'trebuchet') this.opts.structures && this.buildTrebuchets(g, lvl, a);
    else if (ARMY.has(b)) this.opts.army && this.buildSquad(g, b, lvl);
    else {
      const sp = SPOTS[b];
      const inner = new THREE.Group();
      if (lvl === 0) inner.add(buildingSite(b, b === 'temple' ? 3.2 : 2.6));
      else if (b === 'shrine') buildShrine(inner, lvl, a);
      else buildHouse(inner, b, lvl, a, this.classColor);
      inner.position.set(sp.x, 0, sp.z);
      inner.rotation.y = sp.rot;
      // Дома чуть меньше своих чертежей — так соседние крыши не сходятся (места домов — в TOWN_SPOTS)
      if (lvl > 0) inner.scale.setScalar(HOUSE_SCALE);
      inner.userData.pop = true;
      inner.userData.base = inner.scale.x;
      g.add(inner);
      // Точки дыма и искр — в координатах города
      inner.updateMatrix();
      for (const v of [...a.smoke, ...a.sparks]) v.applyMatrix4(inner.matrix);
    }
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    for (const o of [...a.spin, ...a.bob, ...a.archers, ...a.arms]) bakePiece(o);
    for (const o of [...a.spin, ...a.bob, ...a.flags, ...a.archers, ...a.arms]) o.userData.dynamic = true;
    for (const f of a.flames) f.group.userData.dynamic = true;
    // Дом склеивается внутри своей группы — «вырастание» при улучшении тянет его целиком
    const inner = g.children.find((c) => c.userData.pop);
    if (inner) bakeStatic(inner, 40, true);
    bakeStatic(g, 40, true);
    return { g, a, gate: this.newGate };
  }
  private newGate: CityGate | null = null;

  /** Отряд строем: фигур тем больше, чем выше уровень (до шести). */
  private buildSquad(g: THREE.Group, b: BuildingId, lvl: number) {
    if (lvl === 0) return;
    const kind = b === 'spearmen' ? 'spearman' : b === 'bowmen' ? 'bowman' : b === 'knights' ? 'knight' : 'catapult';
    const n = kind === 'catapult' ? trebCount(lvl) : Math.min(6, kind === 'knight' ? lvl + 1 : lvl * 2);
    const cols = kind === 'catapult' ? 3 : kind === 'knight' ? 2 : 3;
    const dx = kind === 'catapult' ? 2.3 : kind === 'knight' ? 1.4 : 0.85;
    const dz = kind === 'knight' ? 2.2 : 1.0;
    const sp = SPOTS[b];
    const sq = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const f = soldierFigure(kind, this.classColor, lookOf(i % LOOKS));
      f.position.set((c - (Math.min(n, cols) - 1) / 2) * dx, 0, -r * dz);
      if (kind === 'catapult') f.rotation.y = Math.PI;
      sq.add(f);
    }
    if (kind !== 'catapult' && lvl >= 3) {
      // Знаменосец отряда
      const pole = new THREE.Group();
      pole.add(part(G.cyl(0.04, 0.04, 2.6, 5), DARK_WOOD, { pos: [0, 1.3, 0], outline: false }));
      const cloth = flagCloth('pole', 0.95, 0.6, this.classColor);
      cloth.position.set(0, 2.25, 0.03);
      cloth.rotation.y = -Math.PI / 2;
      cloth.userData.dynamic = true;
      pole.add(cloth, part(G.sphere(0.06, 8, 6), GOLD, { pos: [0, 2.63, 0], metal: 0.85, outline: false }));
      pole.position.set(((Math.min(n, cols) - 1) / 2) * dx + 0.7, 0, 0.2);
      sq.add(pole);
    }
    sq.position.set(sp.x, 0, sp.z);
    sq.rotation.y = sp.rot;
    g.add(sq);
  }

  /** Стены по кругу с воротами спереди: колышки → частокол → высокий частокол с настилом → камень → зубцы, контрфорсы и надвратные башни → знамёна и факелы. */
  private buildWalls(g: THREE.Group, lvl: number, a: Anim) {
    const wood = woodTex();
    const ash = ashlarTex();
    const A0 = GATE_ARC[1];
    const A1 = GATE_ARC[0] + Math.PI * 2;
    const arcLen = (A1 - A0) * WALL_R;
    const at = (ang: number, r = WALL_R): [number, number] => [WALL_C.x + Math.cos(ang) * r, WALL_C.z + Math.sin(ang) * r];
    const each = (step: number, fn: (ang: number, i: number, end: boolean) => void) => {
      const n = Math.floor(arcLen / step);
      for (let i = 0; i <= n; i++) fn(A0 + (i / n) * (A1 - A0), i, i === 0 || i === n);
    };
    const hash = (i: number) => {
      const x = Math.sin(i * 12.9898) * 43758.5453;
      return x - Math.floor(x);
    };
    const ring = (geo: THREE.BufferGeometry, col: number, map: THREE.Texture, y = 0) => g.add(part(geo, col, { pos: [WALL_C.x, y, WALL_C.z], map, outline: false }));
    // Створки и проём ворот: середина хорды между концами стены
    const gz = WALL_C.z + WALL_R * Math.sin(GATE_ARC[0]);
    const gx = WALL_R * Math.cos(GATE_ARC[0]);
    const leafH = lvl <= 1 ? 1.7 : lvl === 2 ? 2.3 : 2.6 + (lvl - 3) * 0.4;
    if (lvl === 0) {
      // Разметка будущих стен: колышки с верёвкой
      each(3, (ang) => {
        const [x, z] = at(ang);
        g.add(part(G.cyl(0.05, 0.05, 0.7, 5), WOOD, { pos: [x, 0.35, z], outline: false }));
      });
      return;
    }
    if (lvl <= 2) {
      // Частокол: брёвна разной толщины и высоты, заострённые, с поперечинами изнутри
      const hgt = lvl === 1 ? 1.7 : 2.4;
      const bark = barkTex();
      each(0.4, (ang, i) => {
        const r = 0.17 + hash(i) * 0.05;
        const hh = hgt + hash(i + 7) * 0.35;
        const [x, z] = at(ang + (hash(i + 3) - 0.5) * 0.004);
        const tilt = (hash(i + 11) - 0.5) * 0.06;
        const log = new THREE.Group();
        log.add(part(G.cyl(r, r * 1.08, hh, 8), hash(i + 5) > 0.5 ? 0x7a5230 : 0x6a4628, { pos: [0, hh / 2, 0], map: bark, outline: false }));
        log.add(part(G.cone(r, 0.38, 8), 0xa87a48, { pos: [0, hh + 0.19, 0], map: wood, outline: false }));
        log.position.set(x, 0, z);
        log.rotation.set(tilt, 0, (hash(i + 13) - 0.5) * 0.06);
        g.add(log);
      });
      // Поперечины изнутри
      each(2.3, (ang) => {
        if (ang > A1 - 0.01) return; // последняя легла бы поперёк ворот
        const [x, z] = at(ang + 1.15 / WALL_R, WALL_R - 0.26);
        for (const y of [0.45, hgt - 0.45]) g.add(part(wbox(0.12, 0.16, 2.4, 1.2), DARK_WOOD, { pos: [x, y, z], rot: [0, -ang, 0], map: wood, outline: false }));
      });
      if (lvl === 2) {
        // Настил для стрелков на столбах, с перилами; лестницы
        each(2.2, (ang0, i) => {
          if (ang0 > A1 - 0.01) return;
          const ang = ang0 + 1.1 / WALL_R;
          const [x, z] = at(ang, WALL_R - 0.62);
          g.add(part(wbox(0.85, 0.08, 2.3, 1.2), 0xa8743f, { pos: [x, 1.5, z], rot: [0, -ang, 0], map: wood, outline: false }));
          g.add(part(G.box(0.12, 1.5, 0.12), DARK_WOOD, { pos: [x, 0.75, z], outline: false }));
          const [bx, bz] = at(ang, WALL_R - 0.95);
          g.add(part(G.box(0.06, 0.08, 2.3), DARK_WOOD, { pos: [bx, 1.6, bz], rot: [0, -ang, 0], outline: false }));
          if (i % 7 === 3) {
            const [lx, lz] = at(ang, WALL_R - 1.5);
            const lad = new THREE.Group();
            for (const s of [-1, 1]) lad.add(part(G.box(0.06, 1.75, 0.06), DARK_WOOD, { pos: [s * 0.22, 0.85, 0], outline: false }));
            for (let k = 0; k < 5; k++) lad.add(part(G.box(0.44, 0.04, 0.05), WOOD, { pos: [0, 0.2 + k * 0.32, 0], outline: false }));
            lad.position.set(lx, 0, lz);
            lad.rotation.set(0, -ang + Math.PI / 2, 0);
            lad.rotateX(-0.35);
            g.add(lad);
          }
        });
      }
      // Ворота: два толстых столба и бревно-перекладина, на втором уровне — навес
      for (const s of [-1, 1]) {
        g.add(part(G.cyl(0.3, 0.34, lvl < 2 ? hgt + 1.0 : leafH + 0.6, 14), 0x6a4628, { pos: [s * gx, (lvl < 2 ? hgt + 1.0 : leafH + 0.6) / 2, gz], map: bark, outline: false }));
        if (lvl < 2) g.add(part(G.cone(0.3, 0.4, 9), 0xa87a48, { pos: [s * gx, hgt + 1.2, gz], map: wood, outline: false }));
      }
      g.add(part(G.cyl(0.2, 0.2, gx * 2 + 0.6, 9), 0x7a5230, { pos: [0, leafH + 0.35, gz], rot: [0, 0, Math.PI / 2], map: bark, outline: false }));
      if (lvl === 2) {
        const r = gableRoof(1.3, 0.55, gx * 2 + 0.2, { color: 0x6a4a32, ov: 0.15, tile: 1.3, edge: DARK_WOOD });
        r.position.set(0, leafH + 0.55, gz);
        r.rotation.y = Math.PI / 2;
        g.add(r);
      }
    } else {
      // Каменная стена: цоколь с откосом, кладка, карниз, парапет; дальше — зубцы, бойницы, контрфорсы
      const hgt = 2.4 + (lvl - 3) * 0.5;
      const sc = STONE;
      ring(arcWallGeo(WALL_R - 0.55, WALL_R + 0.62, 0.6, A0, A1, 2), 0x857b72, ash);
      ring(arcWallGeo(WALL_R - 0.45, WALL_R + 0.45, hgt, A0, A1, 2), sc, ash);
      ring(arcWallGeo(WALL_R + 0.4, WALL_R + 0.56, 0.14, A0, A1, 2, hgt - 0.2), 0x8a8078, ash);
      ring(arcWallGeo(WALL_R + 0.18, WALL_R + 0.5, 0.4, A0, A1, 2, hgt - 0.08), sc, ash);
      // Настил по верху стены
      ring(arcWallGeo(WALL_R - 0.45, WALL_R + 0.18, 0.04, A0, A1, 1.2, hgt), 0x9a7a52, woodTex());
      if (lvl >= 4) {
        each(1.05, (ang, i, end) => {
          if (end) return;
          const [mx, mz] = at(ang, WALL_R + 0.34);
          g.add(part(wbox(0.55, 0.5, 0.32, 1), i % 2 ? sc : 0x948a80, { pos: [mx, hgt + 0.32 + 0.25, mz], rot: [0, -ang + Math.PI / 2, 0], map: ash, outline: false }));
          if (i % 2 === 0 && fine()) {
            const slit = loophole(0xa39990), [sx, sz] = at(ang, WALL_R + 0.45);
            slit.position.set(sx, hgt * 0.55, sz);
            slit.rotation.y = -ang + Math.PI / 2;
            g.add(slit);
          }
        });
        // Контрфорсы снаружи
        each(4.2, (ang, _i, end) => {
          if (end) return;
          const but = new THREE.Group(), [bx, bz] = at(ang, WALL_R + 0.68);
          const bh = hgt * 0.84;
          but.add(part(buttressGeo(0.62, bh, 0.62, 0.46), 0x8f857c, { pos: [0, 0, 0], map: ash, outline: false }));
          but.add(part(buttressGeo(0.8, bh * 0.36, 0.86, 0.16), 0x857b72, { pos: [0, 0, 0.06], map: ash, outline: false }));
          // Покатая плита сверху — вода стекает от стены
          but.add(part(wbox(0.72, 0.09, 0.82, 1.4), 0xa39990, { pos: [0, bh - 0.2, 0.02], rot: [Math.atan2(0.46, 0.62), 0, 0], map: ash, outline: false }));
          but.position.set(bx, 0, bz);
          but.rotation.y = -ang + Math.PI / 2;
          g.add(but);
        });
      } else {
        each(1.6, (ang, _i, end) => {
          if (end) return;
          const [mx, mz] = at(ang, WALL_R + 0.34);
          g.add(part(wbox(0.6, 0.28, 0.32, 1), 0x948a80, { pos: [mx, hgt + 0.32 + 0.14, mz], rot: [0, -ang + Math.PI / 2, 0], map: ash, outline: false }));
        });
      }
      // Лестницы на стену изнутри
      for (const ang of [Math.PI * 0.95, Math.PI * 0.05 + Math.PI * 2]) {
        for (let k = 0; k < 6; k++) {
          const sh = ((k + 1) / 6) * hgt;
          const [x, z] = at(ang + (k * 0.32) / WALL_R, WALL_R - 0.85);
          g.add(part(wbox(0.8, sh, 0.34, 1), 0x8f857c, { pos: [x, sh / 2, z], rot: [0, -ang - (k * 0.32) / WALL_R + Math.PI / 2, 0], map: ash, outline: false }));
        }
      }
      if (lvl >= 5) {
        // Знамёна — посередине между контрфорсами, через один пролёт
        const nb = Math.floor(arcLen / 4.2);
        each(4.2, (edge, i) => {
          if (i % 2 === 0 || i >= nb) return;
          const ang = edge + (A1 - A0) / nb / 2;
          // Знамя в цвет героя снаружи и факел на стене
          const fl = new THREE.Group();
          fl.add(flagCloth('hang', 0.74, 1.7, this.classColor));
          fl.add(part(G.box(0.8, 0.08, 0.08), GOLD, { metal: 0.9, outline: false }));
          const [bx, bz] = at(ang, WALL_R + 0.62);
          fl.position.set(bx, hgt - 0.1, bz);
          fl.rotation.y = -ang + Math.PI / 2;
          g.add(fl);
          a.flags.push(fl);
          const [tx, tz] = at(ang + 0.08, WALL_R - 0.5);
          g.add(part(G.cyl(0.04, 0.06, 0.7, 6), DARK_WOOD, { pos: [tx, hgt + 0.3, tz], outline: false }));
          const f = new Flame(0.26);
          f.group.position.set(tx, hgt + 0.72, tz);
          g.add(f.group);
          a.flames.push(f);
        });
      }
      // Надвратное сооружение: портал над проёмом, по сторонам — пилоны (3) или круглые башни (4–5)
      const hw = lvl >= 4 ? 1.5 : 2.3;
      const T = Math.max(hgt, leafH) + (lvl >= 4 ? 1.3 : 0.8);
      const L = gx * 2;
      g.add(part(wbox(L, T - leafH - 0.05, 1.1, 2), sc, { pos: [0, (T + leafH + 0.05) / 2, gz], map: ash }));
      // Пилоны заходят за торец стены: иначе сбоку от ворот просвет
      const pw = gx - hw + 0.5;
      for (const s of [-1, 1]) g.add(part(wbox(pw, T, 1.1, 2), sc, { pos: [s * (hw + pw / 2), T / 2, gz], map: ash }));
      // Арка-обрамление и замковый камень
      for (const zf of [0.56, -0.56]) {
        // Пологая арка из настоящих клинчатых камней: швы сходятся к центру дуги
        const w = hw + 0.12, rise = 0.5, R = (w * w + rise * rise) / (2 * rise), half = Math.asin(w / R);
        const nk = lvl >= 4 ? 9 : 13;
        for (let k = 0; k < nk; k++) {
          const a0 = ((k / nk) * 2 - 1) * half + 0.004, a1 = (((k + 1) / nk) * 2 - 1) * half - 0.004;
          const key = k === nk >> 1, r1 = R + (key ? 0.56 : k % 2 ? 0.4 : 0.35);
          const at = (r: number, q: number): [number, number] => [Math.sin(q) * r, Math.cos(q) * r - R];
          g.add(part(plate(`gateV${nk}|${k}`, [at(R, a0), at(r1, a0), at(r1, a1), at(R, a1)], 0.16, 0.022), key ? 0xd8cfc0 : k % 2 ? 0xb4aa9e : 0xc4bbad, {
            pos: [0, leafH - 0.2 + rise, gz + zf], map: rockTex(), outline: false,
          }));
        }
      }
      // Зубцы поверху портала
      const mn = Math.round(L / 0.85);
      for (let i = 0; i < mn; i++) g.add(part(wbox(0.5, 0.46, 1.1, 1), sc, { pos: [-L / 2 + (i + 0.5) * (L / mn), T + 0.23, gz], map: ash, outline: false }));
      // Решётка — подвижная, у ворот (CityGate); при осаде — поднятая: зубья видны над проёмом
      if (lvl >= 4 && !this.opts.structures) for (let i = 0; i < 9; i++) g.add(part(G.cone(0.045, 0.22, 4), IRON, { pos: [-hw + 0.15 + (i * (hw * 2 - 0.3)) / 8, leafH - 0.06, gz + 0.42], rot: [Math.PI, 0, 0], metal: 0.7, outline: false }));
      if (lvl >= 5) {
        // Герб — щит над замковым камнем
        const y = (T + leafH + 0.75) / 2;
        g.add(part(plate('gateArms', [[-0.36, 0.32], [0.36, 0.32], [0.36, -0.05], [0, -0.38], [-0.36, -0.05]], 0.05, 0.012), GOLD, { pos: [0, y, gz + 0.6], metal: 0.85, outline: false }));
        g.add(part(plate('gateArms2', [[-0.3, 0.26], [0.3, 0.26], [0.3, -0.03], [0, -0.31], [-0.3, -0.03]], 0.05, 0.01), this.classColor, { pos: [0, y, gz + 0.625], map: clothTex(), outline: false }));
        g.add(part(G.cyl(0.12, 0.12, 0.04, 14), GOLD, { pos: [0, y + 0.02, gz + 0.66], rot: [Math.PI / 2, 0, 0], metal: 0.9, outline: false }));
      }
      if (lvl >= 4) {
        for (const s of [-1, 1]) {
          const tw = roundTower({ r: 1.12, h: T + 0.3, color: 0x9a948c, roof: 'cone', roofColor: ROOF_RED, slits: 3 });
          tw.g.position.set(s * gx, 0, gz);
          g.add(tw.g);
          if (lvl >= 5) {
            const fl = new THREE.Group();
            fl.add(flagCloth('pole', 0.85, 0.46, this.classColor));
            fl.position.set(s * gx, tw.roofTop + 0.2, gz);
            g.add(part(G.cyl(0.03, 0.03, 0.7, 5), DARK_WOOD, { pos: [s * gx, tw.roofTop, gz], outline: false }));
            g.add(fl);
            a.flags.push(fl);
          }
        }
      }
      // Факелы у ворот снаружи
      for (const s of [-1, 1]) {
        const tx = s * (hw + 0.45);
        g.add(part(G.box(0.06, 0.06, 0.3), IRON, { pos: [tx, leafH * 0.75, gz + 0.66], metal: 0.6, outline: false }));
        g.add(part(G.cyl(0.04, 0.05, 0.45, 6), DARK_WOOD, { pos: [tx, leafH * 0.75 + 0.15, gz + 0.8], outline: false }));
        const f = new Flame(0.22);
        f.group.position.set(tx, leafH * 0.75 + 0.42, gz + 0.8);
        g.add(f.group);
        a.flames.push(f);
      }
    }
    if (this.opts.structures && lvl > 0) {
      this.newGate = new CityGate(lvl, this.classColor);
      g.add(this.newGate.root);
    }
  }

  /** Башни лучников: столько башен, каков уровень; лучник наверху каждой. */
  private buildTowers(g: THREE.Group, lvl: number, a: Anim) {
    for (let i = 0; i < Math.min(lvl, TOWER_ANGLES.length); i++) {
      const ang = TOWER_ANGLES[i];
      const t = towerModel(lvl, this.classColor, ang, a);
      t.position.set(WALL_C.x + Math.cos(ang) * WALL_R, 0, WALL_C.z + Math.sin(ang) * WALL_R);
      g.add(t);
    }
  }

  /** Требушеты внутри стен: катапульта на первом уровне, затем больше и крупнее. */
  private buildTrebuchets(g: THREE.Group, lvl: number, a: Anim) {
    for (let i = 0; i < trebCount(lvl); i++) {
      const t = trebModel(lvl, a);
      t.position.set(TREB_SPOTS[i].x, 0, TREB_SPOTS[i].z);
      // Метает к воротам
      t.rotation.y = Math.atan2(GATE_POS.x - TREB_SPOTS[i].x, GATE_POS.z - TREB_SPOTS[i].z);
      g.add(t);
    }
  }

  // ------------------------------------------------------------------ жизнь поселения

  update(dt: number, fx: Particles) {
    this.work(6);
    this.t += dt;
    const t = this.t;
    this.bannerCloth.rotation.y = Math.sin(t * 2.2) * 0.16;
    if (this.ring.visible) (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.4 + Math.sin(t * 5) * 0.2;
    for (const [b, a] of this.cur.anim) {
      for (const f of a.flames) f.update(dt);
      if (b === 'temple') for (const o of a.spin) o.rotation.z = Math.sin(t * 2.4) * 0.2;
      else for (const o of a.spin) o.rotation.y += dt * 0.8;
      // Высота — от времени, а не прибавкой за кадр: иначе на 120 Гц кристалл уплывал вдвое выше, а на паузе полз
      for (const o of a.bob) o.position.y = (o.userData.y0 ??= o.position.y) + 0.133 * (1 - Math.cos(t * 1.8));
      a.flags.forEach((o, i) => (o.rotation.y = (o.userData.ry ??= o.rotation.y) + Math.sin(t * 2.6 + i) * 0.18));
      a.archers.forEach((o, i) => (o.rotation.y = (o.userData.ry ??= o.rotation.y) + Math.sin(t * 0.7 + i * 1.3) * 0.35));
      a.arms.forEach((o, i) => (o.rotation.x = o.userData.base + Math.sin(t * 0.9 + i * 2) * 0.06));
    }
    // Улучшенный дом «вырастает» и осыпается искрами
    for (const [b, k] of this.pop) {
      const nk = k + dt;
      const g = this.cur.groups.get(b);
      const inner = g?.children.find((c) => c.userData.pop) ?? g;
      if (inner) {
        const e = Math.min(1, nk / 0.6);
        const s = e < 1 ? 0.82 + 0.18 * (1 - Math.pow(1 - e, 3)) + Math.sin(e * Math.PI) * 0.08 : 1;
        const base = inner.userData.base ?? 1;
        inner.scale.set(base, s * base, base);
      }
      if (k === 0) {
        const p = this.spot(b);
        for (let i = 0; i < 40; i++) {
          const ang = Math.random() * Math.PI * 2;
          const sp = 1.5 + Math.random() * 3;
          fx.glow({ x: p.x + Math.cos(ang) * 1.5, y: 0.4 + Math.random() * 2, z: p.z + Math.sin(ang) * 1.5, vx: Math.cos(ang) * sp, vy: 2 + Math.random() * 3, vz: Math.sin(ang) * sp, life: 0.9 + Math.random() * 0.5, size: 0.18, grow: -0.1, color: Math.random() < 0.6 ? 0xffd54a : 0xfff2c0, drag: 1.5 });
        }
        for (let i = 0; i < 10; i++) fx.puff({ x: p.x + (Math.random() - 0.5) * 3, y: 0.3, z: p.z + (Math.random() - 0.5) * 3, vy: 0.8, life: 1.1, size: 0.7, grow: 1.4, color: 0xd8c8a8, alpha: 0.45 });
      }
      if (nk > 0.6) this.pop.delete(b);
      else this.pop.set(b, nk);
    }
    this.emitT -= dt;
    if (this.emitT <= 0) {
      this.emitT = 0.12;
      const m = this.root.matrixWorld;
      const v = this.tmp;
      for (const [b, a] of this.cur.anim) {
        for (const p of a.smoke) {
          v.copy(p).applyMatrix4(m);
          fx.puff({ x: v.x + (Math.random() - 0.5) * 0.2, y: v.y, z: v.z, vx: 0.25, vy: 1.0, vz: 0, life: 2.4, size: 0.35, grow: 1.1, color: 0x8a8480, alpha: 0.4 });
        }
        for (const p of a.sparks) {
          if (Math.random() > 0.5) continue;
          v.copy(p).applyMatrix4(m);
          const col = b === 'forge' ? 0xffa030 : b === 'bank' ? 0xffe07a : 0xc8a0ff;
          fx.glow({ x: v.x + (Math.random() - 0.5) * 0.5, y: v.y + Math.random() * 0.3, z: v.z + (Math.random() - 0.5) * 0.5, vy: b === 'forge' ? 1.6 : 0.6, life: 0.8, size: 0.09, color: col });
        }
      }
    }
  }
}

/** Диорама своего поселения после таверны. */
export class TownStage implements Stage {
  readonly name = 'town';
  readonly scene = new THREE.Scene();
  sun!: THREE.DirectionalLight;
  shadowsDirty = true;
  /** Куда встаёт свой герой. */
  readonly heroSpot = new THREE.Vector3(0, 0, 2.4);
  city!: CityModel;

  /** Стройка по частям (см. Stage.building); дома ставит setTown. */
  building: Generator<void> | null;

  constructor(lazy = false) {
    this.building = this.build();
    if (!lazy) finishStage(this);
  }

  private *build(): Generator<void> {
    this.sun = yield* countryside(this.scene, false, 7);
    yield;
    this.city = new CityModel({ structures: true, army: true }, true, true);
    yield* this.city.baseSteps();
    this.scene.add(this.city.root);
  }

  setTown(town: Town | undefined, cls: HeroClass, color: number) {
    void cls;
    this.city.setTown(town, color);
  }

  highlight(b: BuildingId | null) {
    this.city.highlight(b);
  }

  spot(b: BuildingId): THREE.Vector3 {
    return this.city.spot(b);
  }

  onGate: ((e: GateEvent, x: number, z: number, lvl: number) => void) | null = null;
  private gateT = 0;

  /** Герой только что вошёл в свой город: ворота ещё распахнуты и закрываются за ним. */
  welcome() {
    this.gateT = 1.4;
    this.city.gate?.fling();
  }

  update(dt: number, fx: Particles) {
    this.city.update(dt, fx);
    if (!this.city.busy) this.city.work(3, true);
    const g = this.city.gate;
    if (g) {
      this.gateT -= dt;
      g.near(this.gateT > 0);
      g.update(dt, (e) => this.onGate?.(e, GATE_POS.x, GATE_POS.z, g.lvl));
    }
    if (this.city.dirty) {
      this.city.dirty = false;
      this.shadowsDirty = true;
    }
  }
}

interface Camp {
  root: THREE.Group;
  color: number;
  flames: Flame[];
  flags: THREE.Object3D[];
}

/** Поле осады: город защитника (башни, требушеты и ворота — отдельные сооружения-отряды) и лагерь штурмующих. */
export class SiegeStage implements Stage {
  readonly name = 'siege';
  readonly scene = new THREE.Scene();
  sun!: THREE.DirectionalLight;
  shadowsDirty = true;
  city!: CityModel;
  /** Лагерь штурмующих — свой у каждого героя (по цвету). */
  private camps = new Map<number, Camp>();
  private camp: Camp | null = null;
  /** Торговец приходит к лавке на площади после осады. */
  private merchant!: MerchantModel;
  /** Где перед ним стоят участники осады: чуть ближе к камере (она глядит под углом STALL_YAW), он — между ними. */
  readonly shopSpots = [new THREE.Vector3(-2.17, 0, -2.05), new THREE.Vector3(-3.78, 0, -1.07)];
  private t = 0;
  private emitT = 0;

  /** Стройка по частям (см. Stage.building); дома ставит setTown. */
  building: Generator<void> | null;

  constructor(lazy = false) {
    this.building = this.build();
    if (!lazy) finishStage(this);
  }

  private *build(): Generator<void> {
    this.sun = yield* countryside(this.scene, true, 11);
    yield;
    yield* forgeFolk();
    yield* sculptAhead(() => void soldierFigure('knight', 0xffffff, 0.4));
    this.city = new CityModel({ structures: false, army: false, outerRoad: false }, true, true);
    yield* this.city.baseSteps();
    this.scene.fog = new THREE.Fog(0xd8d0c4, 55, 115);
    this.scene.add(this.city.root);
    yield;
    this.merchant = yield* crafted(() => new MerchantModel());
    this.merchant.root.position.set(MERCHANT_NPC.x, 0, MERCHANT_NPC.z);
    this.merchant.root.rotation.y = MERCHANT.ry;
    this.merchant.root.visible = false;
    this.scene.add(this.merchant.root);
    // Вытоптанное поле боя перед воротами
    const mud = dirtPatch(13.5, 0.012, 0xc4b89c);
    mud.scale.set(1, 1, 0.85);
    mud.position.set(0, 0, 19);
    this.scene.add(mud);
  }

  /** Города и лагеря всех героев заранее, порциями: осады сменяют друг друга без остановок. */
  *prepare(list: { key: string; town: Town | undefined; color: number }[]): Generator<void> {
    for (const p of list) {
      yield* this.city.setTownSteps(p.town, p.color, p.key);
      yield* this.campSteps(p.color);
    }
  }

  /** Лавка после осады: торговец на месте или ушёл. */
  trade(on: boolean) {
    this.merchant.root.visible = on;
    // Знамя посреди площади заслоняло бы лавку
    this.city.flagless(on);
  }

  /** Город защитника (key — кто он) и цвет лагеря штурмующих. */
  setSiege(key: string, defTown: Town | undefined, defColor: number, attColor: number) {
    this.city.setTown(defTown, defColor, key, true);
    if (attColor === this.camp?.color) return;
    for (const _ of this.campSteps(attColor)) void _;
    if (this.camp) this.camp.root.visible = false;
    this.camp = this.camps.get(attColor)!;
    this.camp.root.visible = true;
    this.shadowsDirty = true;
  }

  private *campSteps(color: number): Generator<void> {
    if (this.camps.has(color)) return;
    const c = yield* crafted(() => this.makeCamp(color));
    c.root.visible = false;
    this.scene.add(c.root);
    this.camps.set(color, c);
  }

  /** Лагерь штурмующих: шатры в цвет героя, знамя и костёр. */
  private makeCamp(color: number): Camp {
    const root = new THREE.Group(), flames: Flame[] = [], flags: THREE.Object3D[] = [];
    const c = SIEGE_CAMP;
    for (const [x, z, r] of [[-6.5, 4.5, 0.5], [6.5, 4.5, -0.5], [-9.5, 1, 0.9], [9.5, 1, -0.9]] as const) {
      const tent = buildTent(color, x < 0 ? 0 : 1);
      tent.scale.setScalar(1.35);
      tent.position.set(c.x + x, 0, c.z + z);
      tent.rotation.y = r;
      root.add(tent);
    }
    // Кострище с брёвнами-скамьями, припасы и ядра для катапульт — позади строя, у бойцов под ногами ничего нет
    const put = (o: THREE.Object3D, x: number, z: number, ry = 0, y = 0) => {
      o.position.set(c.x + x, y, c.z + z);
      o.rotation.y = ry;
      root.add(o);
    };
    put(firePit(0.6, 6), 3, 5);
    for (const [x, z, a] of [[3.1, 6.5, 1.5], [4.5, 5.3, 0.2]]) {
      const log = logProp(0.2, 1.4, Math.round(a * 10) + 3);
      log.rotation.order = 'YXZ';
      put(log, x, z, -a, 0.19);
      log.rotation.x = Math.PI / 2;
    }
    const f = new Flame(0.9);
    f.group.position.set(c.x + 3, 0.1, c.z + 5);
    f.group.userData.dynamic = true;
    root.add(f.group);
    flames.push(f);
    put(crateProp(0.95), -3.6, 5.4, 0.3);
    put(crateProp(0.8), -2.75, 6.1, -0.35);
    put(barrelProp(0.95), -4.3, 6.3, 0.8);
    put(sackProp(2), -2.5, 5.1, 0.6);
    put(sackProp(5), -4.6, 5.2, -0.9);
    put(weaponRack(), 1.5, 6.9, Math.PI);
    for (const [x, y, z, k] of [[0, 0.2, 0, 0.25], [0.48, 0.2, 0.06, 0.24], [0.24, 0.2, 0.42, 0.25], [-0.26, 0.18, 0.4, 0.22], [0.2, 0.52, 0.16, 0.23]])
      put(part(boulderGeo(1 + Math.round(k * 100 + x * 10 + 9) % 9, false, true), 0x8a857e, { scale: [k, k, k], map: rockTex(), vertexColors: true, outline: false }), x - 1.5, z + 6.7, x * 5, y);
    // Большое знамя штурмующих
    root.add(part(G.cyl(0.08, 0.1, 5, 8), DARK_WOOD, { pos: [c.x, 2.5, c.z + 7], map: woodTex() }));
    const big = flagCloth('pole', 2.3, 1.5, color);
    big.position.set(c.x + 0.07, 4.1, c.z + 7);
    big.userData.dynamic = true;
    root.add(big);
    flags.push(big);
    root.traverse((o) => ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
    bakeStatic(root, 20);
    return { root, color, flames, flags };
  }

  update(dt: number, fx: Particles) {
    this.t += dt;
    this.city.update(dt, fx);
    if (this.city.dirty) {
      this.city.dirty = false;
      this.shadowsDirty = true;
    }
    if (this.merchant.root.visible) this.merchant.update(dt);
    for (const f of this.camp?.flames ?? []) f.update(dt);
    this.camp?.flags.forEach((o, i) => (o.rotation.y = Math.sin(this.t * 2.4 + i) * 0.2));
    this.emitT -= dt;
    if (this.emitT <= 0) {
      this.emitT = 0.08;
      const c = SIEGE_CAMP;
      fx.glow({ x: c.x + 3 + (Math.random() - 0.5) * 0.4, y: 0.6, z: c.z + 5 + (Math.random() - 0.5) * 0.4, vy: 1.5 + Math.random(), life: 1.1, size: 0.11, color: 0xffa040 });
    }
  }
}
