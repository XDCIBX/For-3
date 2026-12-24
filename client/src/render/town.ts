import * as THREE from 'three';
import { BUILDINGS, GATE_ARC, HOUSE_SCALE, GATE_POS, PLAZA, SIEGE_CAMP, TOWER_ANGLES, TOWN_SPOTS, TREB_SPOTS, WALL_C, WALL_R, emptyTown, trebCount, type BuildingId, type HeroClass, type Town } from '@game/shared';
import { G, glow, part, toon } from './toon';
import { ashlarTex, barkTex, boardTex, clothTex, cobbleTex, grassTex, leafTex, repeated, rockTex, stoneTex, thatchTex, trackTex, woodTex } from './textures';
import { IRON, arcWallGeo, gableRoof, roundTower, wbox, wcyl } from './architecture';
import { plate } from './forge';
import { buildHouse, buildShrine } from './houses';
import { fine } from './details';
import { bakeStatic, bakeStaticSteps, releaseBaked } from './bake';
import { dirtPatch, ribbon, trackMat } from './tracks';
import { finishStage, makeSun, skyTexture, type Stage } from './env';
import { Flame } from './fire';
import type { Particles } from './particles';
import { DARK_WOOD, GOLD, ROOF_RED, STONE, WOOD, newAnim, soldierFigure, towerModel, trebModel, type Anim } from './soldiers';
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

/** Дерево для окрестностей города: ствол с корнями, крона из нескольких шапок (лиственное) или ярусы хвои. */
export function addTree(parent: THREE.Object3D, x: number, z: number, k: number, pine: boolean) {
  const g = new THREE.Group();
  const bark = barkTex();
  g.add(part(G.cyl(0.16 * k, 0.3 * k, 1.7 * k, 8), 0x6a4428, { pos: [0, 0.85 * k, 0], map: bark }));
  if (fine()) for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + x;
    g.add(part(G.cone(0.12 * k, 0.5 * k, 5), 0x5a3a22, { pos: [Math.cos(a) * 0.25 * k, 0.12 * k, Math.sin(a) * 0.25 * k], rot: [Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2], map: bark, outline: false }));
  }
  const leaf = leafTex();
  if (pine) {
    for (let i = 0; i < 4; i++) g.add(part(G.cone((1.55 - i * 0.32) * k, (1.5 - i * 0.18) * k, 9), i % 2 ? 0x3a7a3a : 0x2f6a34, { pos: [0, (1.5 + i * 0.75) * k, 0], map: leaf }));
  } else {
    for (const [dx, dy, dz, r, c] of [[0, 2.3, 0, 1.25, 0x5a9a3a], [0.7, 1.9, 0.35, 0.9, 0x4e8c34], [-0.65, 2.0, -0.25, 0.95, 0x5a9a3a], [0.1, 3.0, -0.1, 0.85, 0x66a842], [-0.2, 1.8, 0.7, 0.7, 0x4e8c34]] as const) g.add(part(G.ico(r * k, 1), c, { pos: [dx * k, dy * k, dz * k], map: leaf }));
  }
  g.position.set(x, 0, z);
  g.rotation.y = x * 1.7 + z;
  g.traverse((o) => (o.castShadow = true));
  parent.add(g);
}

/** Рыночная лавка: столбы, полосатый навес, прилавок с товаром. */
function stall(x: number, z: number, ry: number, col: number): THREE.Group {
  const g = new THREE.Group();
  const wood = woodTex();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(part(G.box(0.08, 1.9, 0.08), DARK_WOOD, { pos: [sx * 0.75, 0.95, sz * 0.5], map: wood, outline: false }));
  const roof = gableRoof(1.2, 0.35, 1.7, { color: col, map: clothTex(), ov: 0.12, thick: 0.03, tile: 0.5 });
  roof.position.y = 1.9;
  roof.rotation.y = Math.PI / 2;
  g.add(roof);
  if (fine()) for (let i = 0; i < 6; i++) g.add(part(G.box(0.29, 0.14, 0.02), i % 2 ? col : 0xf0e8d8, { pos: [-0.72 + i * 0.29, 1.84, 0.62], map: clothTex(), outline: false }));
  g.add(part(wbox(1.6, 0.08, 0.7, 1), WOOD, { pos: [0, 0.8, 0.05], map: wood, outline: false }));
  g.add(part(wbox(1.5, 0.75, 0.08, 1), DARK_WOOD, { pos: [0, 0.4, 0.38], map: boardTex(), outline: false }));
  // Товар: корзины с яблоками, хлеб, кувшины
  for (let i = 0; i < 3; i++) {
    const bx = -0.5 + i * 0.5;
    g.add(part(G.cyl(0.18, 0.14, 0.14, 10), 0xb08848, { pos: [bx, 0.91, 0.05], map: wood, outline: false }));
    const fc = [0xc83a2a, 0xe8a040, 0x7ab03a][i];
    const n = fine() ? 5 : 2;
    for (let k = 0; k < n; k++) g.add(part(G.sphere(0.055, 6, 5), fc, { pos: [bx - 0.08 + (k % 3) * 0.08, 1.0 + Math.floor(k / 3) * 0.05, 0.02 + (k % 2) * 0.06], outline: false }));
  }
  g.add(part(G.cyl(0.06, 0.09, 0.22, 8), 0xa0583a, { pos: [0.65, 0.95, -0.15], outline: false }));
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  return g;
}

/** Скамья у дорожки и фонарь рядом. */
function bench(x: number, z: number, ry: number): THREE.Group {
  const g = new THREE.Group();
  const wood = woodTex();
  g.add(part(wbox(1.3, 0.07, 0.36, 1), WOOD, { pos: [0, 0.45, 0], map: wood, outline: false }));
  g.add(part(wbox(1.3, 0.3, 0.05, 1), WOOD, { pos: [0, 0.72, -0.17], rot: [-0.15, 0, 0], map: wood, outline: false }));
  for (const s of [-1, 1]) g.add(part(G.box(0.08, 0.45, 0.32), 0x6a6258, { pos: [s * 0.55, 0.22, 0], map: ashlarTex(), outline: false }));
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
  g.add(part(wbox(1.0, 0.08, 1.6, 1), WOOD, { pos: [0, 0.55, 0], map: boardTex(), outline: false }));
  for (const s of [-1, 1]) g.add(part(wbox(0.05, 0.3, 1.6, 1), DARK_WOOD, { pos: [s * 0.5, 0.72, 0], map: boardTex(), outline: false }));
  for (const s of [-1, 1]) {
    g.add(part(G.cyl(0.36, 0.36, 0.06, 14), WOOD, { pos: [s * 0.58, 0.36, 0.15], rot: [0, 0, Math.PI / 2], map: wood, outline: false }));
    g.add(part(G.torus(0.35, 0.03, Math.PI * 2, 4, 16), IRON, { pos: [s * 0.6, 0.36, 0.15], rot: [0, Math.PI / 2, 0], metal: 0.7, outline: false }));
    for (let k = 0; k < 3; k++) g.add(part(G.box(0.03, 0.66, 0.04), DARK_WOOD, { pos: [s * 0.6, 0.36, 0.15], rot: [(k * Math.PI) / 3, 0, 0], outline: false }));
  }
  for (const s of [-1, 1]) g.add(part(G.cyl(0.03, 0.035, 1.3, 6), DARK_WOOD, { pos: [s * 0.3, 0.45, 1.3], rot: [Math.PI / 2 + 0.25, 0, 0], outline: false }));
  g.add(part(G.sphere(0.5, 10, 8), 0xd8b860, { pos: [0, 0.75, -0.25], scale: [0.85, 0.5, 1.2], map: thatchTex(), outline: false }));
  const barrel = part(wcyl(0.22, 0.2, 0.5, 10, 1), 0x8a5a2b, { pos: [0.1, 0.84, 0.45], map: wood, outline: false });
  g.add(barrel);
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  return g;
}

/** Фонарный столб: кованый кронштейн и фонарь с тёплым светом. */
function lampPost(x: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.add(part(G.cyl(0.13, 0.16, 0.2, 8), 0x6a6258, { pos: [0, 0.1, 0], map: ashlarTex(), outline: false }));
  g.add(part(G.cyl(0.045, 0.06, 2.3, 8), IRON, { pos: [0, 1.25, 0], metal: 0.6, outline: false }));
  g.add(part(G.box(0.45, 0.04, 0.04), IRON, { pos: [0.18, 2.3, 0], metal: 0.6, outline: false }));
  g.add(part(G.cone(0.15, 0.16, 4), IRON, { pos: [0.38, 2.2, 0], rot: [0, Math.PI / 4, 0], metal: 0.6, outline: false }));
  const l = new THREE.Mesh(G.box(0.17, 0.22, 0.17), toon(0xffd070, { emissive: 0xffa030, emissiveIntensity: 1.6 }));
  l.position.set(0.38, 2.01, 0);
  g.add(l);
  g.add(part(G.box(0.2, 0.03, 0.2), IRON, { pos: [0.38, 1.89, 0], metal: 0.6, outline: false }));
  g.position.set(x, 0, z);
  return g;
}

/** Небо, свет, луг, холмы и лес вокруг города (сцены поселения и осады). */
function* countryside(s: THREE.Scene, openFront: boolean, seed: number): Generator<void, THREE.DirectionalLight> {
  s.background = skyTexture('#5a9ad8', '#cfe6f2', '#f6e2b8');
  s.fog = new THREE.Fog(0xcfe0e8, 60, 120);
  s.add(new THREE.HemisphereLight(0xe6ecf2, 0x5a6a3a, 0.58));
  const sun = makeSun(2.3, 0xfff0d0, [14, 24, 12], openFront ? 36 : 22, 2048);
  s.add(sun, sun.target);
  const grass = new THREE.Mesh(new THREE.CircleGeometry(70, 64).rotateX(-Math.PI / 2), toon(0x7aa84a, { map: repeated(grassTex(), 16, 16) }));
  grass.receiveShadow = true;
  s.add(grass);
  const deco = new THREE.Group();
  let r0 = seed;
  const rnd = () => ((r0 = (r0 * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 46; i++) {
    const a = rnd() * Math.PI * 2;
    if (Math.sin(a) > 0.55) continue; // не загораживаем вид спереди
    const r = WALL_R + 3.5 + rnd() * 12;
    addTree(deco, WALL_C.x + Math.cos(a) * r, WALL_C.z + Math.sin(a) * r, 0.9 + rnd() * 0.7, rnd() < 0.5);
  }
  if (openFront) {
    // Поле боя перед воротами открыто, по бокам — перелески
    for (let i = 0; i < 18; i++) {
      const side = i % 2 ? 1 : -1;
      addTree(deco, side * (16 + rnd() * 14), 8 + rnd() * 26, 0.9 + rnd() * 0.6, rnd() < 0.6);
    }
  }
  for (const [x, z, sx, sy] of [[-40, -40, 22, 7], [-8, -52, 30, 10], [30, -44, 24, 8], [52, -16, 18, 6], [-55, -8, 16, 6]] as const) {
    const hill = new THREE.Mesh(G.sphere(1, 20, 10), toon(0x6a9a4a, { map: repeated(grassTex(), 4, 2) }));
    hill.scale.set(sx, sy, sx * 0.7);
    hill.position.set(x, -1, z);
    deco.add(hill);
  }
  s.add(deco);
  yield;
  yield* bakeStaticSteps(deco, 12);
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

export class CityModel {
  readonly root = new THREE.Group();
  private opts: CityOpts;
  private base = new THREE.Group();
  private levels: Town = emptyTown();
  private groups = new Map<BuildingId, THREE.Group>();
  /** Анимируемые детали каждого здания (пересоздаются вместе с ним). */
  private anim = new Map<BuildingId, Anim>();
  private pop = new Map<BuildingId, number>();
  private banner = new THREE.Group();
  private bannerCloth: THREE.Mesh;
  private classColor = 0xe0533d;
  private ring: THREE.Mesh;
  private t = 0;
  private emitT = 0;
  private tmp = new THREE.Vector3();
  /** Ворота, которые открываются сами (при осаде их нет — там ворота-сооружение). */
  gate: CityGate | null = null;
  /** Сцена должна перерисовать тени (город перестроился). */
  dirty = true;

  /** lazy — без домов: их поставит setTownSteps сразу нужного уровня. */
  constructor(opts: CityOpts, lazy = false) {
    this.opts = opts;
    this.root.add(this.base);
    this.buildGround();
    this.buildDecor();
    bakeStatic(this.base, 12, true);
    // Знамя героя на площади — цвет класса
    this.banner.add(part(G.cyl(0.07, 0.09, 4.2, 8), DARK_WOOD, { pos: [0, 2.1, 0], map: woodTex() }));
    this.banner.add(part(G.sphere(0.13, 10, 8), GOLD, { pos: [0, 4.25, 0], metal: 0.9 }));
    this.bannerCloth = new THREE.Mesh(G.box(1.1, 1.5, 0.04), toon(this.classColor, { map: clothTex() }));
    this.bannerCloth.position.set(0.6, 3.3, 0);
    this.banner.add(this.bannerCloth);
    this.banner.position.set(-1.7, 0, 0.6);
    this.banner.userData.dynamic = true;
    this.root.add(this.banner);
    // Кольцо подсветки под выбранным домом
    this.ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.0, 48).rotateX(-Math.PI / 2), glow(0xffe07a, 0.55));
    this.ring.position.y = 0.06;
    this.ring.visible = false;
    this.root.add(this.ring);
    if (!lazy) for (const b of BUILDINGS) this.rebuild(b);
  }

  /** Уровни домов и цвет класса хозяина (для знамён и войск). */
  setTown(town: Town | undefined, color: number) {
    for (const _ of this.setTownSteps(town, color)) void _;
  }

  /** То же по одному дому за шаг (город готовится заранее, между кадрами). */
  *setTownSteps(town: Town | undefined, color: number): Generator<void> {
    const recolor = color !== this.classColor;
    if (recolor) {
      this.classColor = color;
      this.bannerCloth.material = toon(color, { map: clothTex() });
    }
    for (const b of BUILDINGS) {
      const lvl = town ? town[b] : this.levels[b];
      const first = !this.groups.has(b);
      // Знамёна на стенах, башнях и крышах и ткани войск тоже в цвет класса
      const paint = recolor && (this.levels[b] >= 5 || ARMY.has(b) || b === 'walls');
      if (!first && !paint && lvl === this.levels[b]) continue;
      // «Вырастает» только улучшенный на глазах дом, а не весь город при первом показе
      const up = !first && lvl > this.levels[b];
      this.levels[b] = lvl;
      this.rebuild(b);
      if (up) this.pop.set(b, 0);
      yield;
    }
  }

  /** Идёт «вырастание» улучшенного дома — его надо доиграть, даже если город далеко. */
  get busy(): boolean {
    return this.pop.size > 0;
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
    const ash = ashlarTex();
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      s.add(part(wbox(0.62, 0.14, 0.26, 1), i % 2 ? 0x9a9088 : 0x8a8078, { pos: [PLAZA.x + Math.cos(a) * 3.85, 0.07, PLAZA.z + Math.sin(a) * 3.85], rot: [0, -a + Math.PI / 2, 0], outline: false, map: ash }));
    }
    const path = (x0: number, z0: number, x1: number, z1: number, w: number, mat: THREE.Material) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2), mat);
      m.position.set((x0 + x1) / 2, 0.025, (z0 + z1) / 2);
      m.rotation.y = Math.atan2(x1 - x0, z1 - z0);
      m.receiveShadow = true;
      s.add(m);
    };
    // Тропинки к домам — утоптанная земля с рваным мягким краем и лёгким изгибом
    const trail = trackMat(trackTex('trail'));
    for (const [i, b] of (['forge', 'armory', 'temple', 'shrine', 'bank'] as const).entries()) {
      const ex = SPOTS[b].x * 0.84, ez = SPOTS[b].z * 0.84;
      const dx = ex - PLAZA.x, dz = ez - PLAZA.z;
      const l = Math.hypot(dx, dz);
      const bend = (i % 2 ? 1 : -1) * 0.28;
      const at = (k: number, side: number) => new THREE.Vector3(PLAZA.x + dx * k - (dz / l) * side, 0, PLAZA.z + dz * k + (dx / l) * side);
      const rib = ribbon(new THREE.CatmullRomCurve3([at(0, 0), at(0.4, bend * 0.5), at(0.7, bend), at(1, 0)]), 0.6, 0.32, trail, { vLen: 4, from: PLAZA.r - 0.2, y: 0.022, jitter: 0.8 });
      if (rib) s.add(rib);
    }
    // Мощёная дорога от ворот наружу
    const roadEnd = this.opts.outerRoad === false ? 11 : 30;
    path(0, 4.6, 0, roadEnd, 2.4, toon(0xa89e90, { map: repeated(cobbleTex(), 1.5, Math.round((roadEnd - 4.6) / 1.6)) }));
    // Колодец на площади: каменный сруб, навес, ворот с ведром
    const well = new THREE.Group();
    well.add(part(wcyl(0.78, 0.84, 0.85, 18, 1.5), STONE, { pos: [0, 0.42, 0], map: ash }));
    well.add(part(G.torus(0.78, 0.07, Math.PI * 2, 5, 24), 0x8a8078, { pos: [0, 0.86, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
    well.add(part(G.cyl(0.66, 0.66, 0.05, 18), 0x2a4a6a, { pos: [0, 0.6, 0], outline: false }));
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
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const props: [number, number][] = [[-4.6, -2.0], [4.6, -2.0], [-1.7, -4.4], [1.7, -4.4], [-9.6, -4.9], [9.6, -4.9]];
    // Камни и кусты у площади
    for (let i = 0; i < 16; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 4.6 + rnd() * 7;
      const x = Math.cos(a) * r, z = 1.2 + Math.sin(a) * r * 0.8;
      if (Math.abs(x) < 2.5 && z > 2) continue;
      if (BUILDINGS.some((b) => Math.hypot(SPOTS[b].x - x, SPOTS[b].z - z) < 4.2)) continue;
      if (props.some(([px, pz]) => Math.hypot(px - x, pz - z) < 1.8)) continue;
      if (i % 3 === 0) this.base.add(part(G.dodeca(0.3 + rnd() * 0.25), 0x8a8a84, { pos: [x, 0.16, z], rot: [rnd(), rnd() * 3, 0], map: rockTex() }));
      else {
        const k = 0.45 + rnd() * 0.3;
        this.base.add(part(G.ico(k, 1), 0x4a8a3a, { pos: [x, k * 0.6, z], scale: [1, 0.75, 1], map: leafTex() }));
        this.base.add(part(G.ico(k * 0.7, 1), 0x5a9a42, { pos: [x + k * 0.5, k * 0.45, z + k * 0.2], scale: [1, 0.75, 1], map: leafTex() }));
        if (fine()) for (let f = 0; f < 3; f++) this.base.add(part(G.sphere(0.05, 6, 4), [0xff6a8a, 0xffd54a, 0xffffff][f], { pos: [x + (f - 1) * k * 0.4, k * 1.05, z + k * 0.5], outline: false }));
      }
    }
    // Рыночные лавки по сторонам площади
    for (const [x, z, ry, col] of [[-4.6, -2.0, 1.0, 0xc84a3a], [4.6, -2.0, -1.0, 0x3a6ac8]] as const) this.base.add(stall(x, z, ry, col));
    // Скамья и фонарь у храмовой дорожки, бочки и ящики у алтарной
    this.base.add(bench(-1.7, -4.4, 0.3));
    this.base.add(cart(1.8, -4.6, -0.4));
    // Деревья в задних углах двора
    for (const [x, z] of [[-9.6, -4.9], [9.6, -4.9]] as const) addTree(this.base, x, z, 0.8, false);
    // Фонари вдоль главной дороги
    for (const x of [-1.6, 1.6]) this.base.add(lampPost(x, 6.5));
  }

  // ------------------------------------------------------------------ здания

  private rebuild(b: BuildingId) {
    const old = this.groups.get(b);
    if (old) {
      releaseBaked(old);
      old.removeFromParent();
    }
    const a = newAnim();
    this.anim.set(b, a);
    const g = new THREE.Group();
    this.root.add(g);
    const lvl = this.levels[b];
    if (b === 'walls') this.buildWalls(g, lvl, a);
    else if (b === 'towers') this.opts.structures && this.buildTowers(g, lvl, a);
    else if (b === 'trebuchet') this.opts.structures && this.buildTrebuchets(g, lvl, a);
    else if (ARMY.has(b)) this.opts.army && this.buildSquad(g, b, lvl);
    else {
      const sp = SPOTS[b];
      const inner = new THREE.Group();
      if (lvl === 0) this.buildSite(inner, b);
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
    for (const o of [...a.spin, ...a.bob, ...a.flags, ...a.archers, ...a.arms]) o.userData.dynamic = true;
    for (const f of a.flames) f.group.userData.dynamic = true;
    // Дом склеивается внутри своей группы — «вырастание» при улучшении тянет его целиком
    const inner = g.children.find((c) => c.userData.pop);
    if (inner) bakeStatic(inner, 40, true);
    bakeStatic(g, 40, true);
    this.groups.set(b, g);
    this.dirty = true;
  }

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
      const f = soldierFigure(kind, this.classColor, (i * 0.377 + 0.11) % 1);
      f.position.set((c - (Math.min(n, cols) - 1) / 2) * dx, 0, -r * dz);
      if (kind === 'catapult') f.rotation.y = Math.PI;
      sq.add(f);
    }
    if (kind !== 'catapult' && lvl >= 3) {
      // Знаменосец отряда
      const pole = new THREE.Group();
      pole.add(part(G.cyl(0.04, 0.04, 2.6, 5), DARK_WOOD, { pos: [0, 1.3, 0], outline: false }));
      pole.add(part(G.box(0.03, 0.6, 0.8), this.classColor, { pos: [0, 2.25, 0.42], map: clothTex(), outline: false }));
      pole.position.set(((Math.min(n, cols) - 1) / 2) * dx + 0.7, 0, 0.2);
      sq.add(pole);
    }
    sq.position.set(sp.x, 0, sp.z);
    sq.rotation.y = sp.rot;
    g.add(sq);
  }

  /** Стройплощадка: фундамент из камней, колышки с верёвкой, доски и табличка. */
  private buildSite(g: THREE.Group, b: BuildingId) {
    const w = b === 'temple' ? 3.2 : 2.6;
    const st = stoneTex();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      g.add(part(G.dodeca(0.22), 0x9a948c, { pos: [Math.cos(a) * w * 0.7, 0.12, Math.sin(a) * w * 0.55], rot: [a, a * 2, 0], map: st }));
    }
    for (const [x, z] of [[-w / 2, -w / 2.4], [w / 2, -w / 2.4], [-w / 2, w / 2.4], [w / 2, w / 2.4]]) g.add(part(G.cyl(0.05, 0.05, 0.8, 5), WOOD, { pos: [x, 0.4, z], map: woodTex() }));
    for (const z of [-w / 2.4, w / 2.4]) g.add(part(G.box(w, 0.02, 0.02), 0xe8dcc0, { pos: [0, 0.7, z], outline: false }));
    for (let i = 0; i < 4; i++) g.add(part(G.box(1.6, 0.1, 0.3), 0xb07a40, { pos: [0.6, 0.06 + i * 0.1, 0.9 - (i % 2) * 0.05], rot: [0, 0.1 * i, 0], map: woodTex() }));
    g.add(part(G.cyl(0.05, 0.05, 1.1, 5), DARK_WOOD, { pos: [-0.9, 0.55, 1.0] }));
    g.add(part(G.box(0.7, 0.45, 0.06), 0xd8b880, { pos: [-0.9, 1.05, 1.03], map: woodTex() }));
  }

  /** Стены по кругу с воротами спереди: колышки → частокол → высокий частокол с настилом → камень → зубцы, контрфорсы и надвратные башни → знамёна и факелы. */
  private buildWalls(g: THREE.Group, lvl: number, a: Anim) {
    const wood = woodTex();
    const ash = ashlarTex();
    const A0 = GATE_ARC[1];
    const A1 = GATE_ARC[0] + Math.PI * 2;
    const arcLen = (A1 - A0) * WALL_R;
    const at = (ang: number, r = WALL_R): [number, number] => [WALL_C.x + Math.cos(ang) * r, WALL_C.z + Math.sin(ang) * r];
    const each = (step: number, fn: (ang: number, i: number) => void) => {
      const n = Math.floor(arcLen / step);
      for (let i = 0; i <= n; i++) fn(A0 + (i / n) * (A1 - A0), i);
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
        g.add(part(G.cyl(0.3, 0.34, hgt + 1.0, 9), 0x6a4628, { pos: [s * gx, (hgt + 1.0) / 2, gz], map: bark, outline: false }));
        g.add(part(G.cone(0.3, 0.4, 9), 0xa87a48, { pos: [s * gx, hgt + 1.2, gz], map: wood, outline: false }));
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
      ring(arcWallGeo(WALL_R + 0.18, WALL_R + 0.5, 0.32, A0, A1, 2, hgt), sc, ash);
      // Настил по верху стены
      ring(arcWallGeo(WALL_R - 0.45, WALL_R + 0.18, 0.04, A0, A1, 1.2, hgt), 0x9a7a52, woodTex());
      if (lvl >= 4) {
        each(1.05, (ang, i) => {
          if (i === 0) return;
          const [mx, mz] = at(ang, WALL_R + 0.34);
          g.add(part(wbox(0.55, 0.5, 0.32, 1), i % 2 ? sc : 0x948a80, { pos: [mx, hgt + 0.32 + 0.25, mz], rot: [0, -ang + Math.PI / 2, 0], map: ash, outline: false }));
          if (i % 2 === 0 && fine()) {
            const [sx, sz] = at(ang, WALL_R + 0.46);
            g.add(part(G.box(0.1, 0.55, 0.04), 0x1c1a18, { pos: [sx, hgt * 0.55, sz], rot: [0, -ang + Math.PI / 2, 0], outline: false }));
          }
        });
        // Контрфорсы снаружи
        each(4.2, (ang, i) => {
          if (i === 0) return;
          const [bx, bz] = at(ang, WALL_R + 0.72);
          const bh = hgt * 0.78;
          g.add(part(wbox(0.6, bh, 0.55, 2), 0x8f857c, { pos: [bx, bh / 2, bz], rot: [0, -ang + Math.PI / 2, 0], map: ash, outline: false }));
          const [tx, tz] = at(ang, WALL_R + 0.62);
          const cap = part(wbox(0.64, 0.12, 0.8, 2), 0x9a9088, { map: ash, outline: false });
          cap.rotation.order = 'YXZ';
          cap.rotation.set(0.62, -ang + Math.PI / 2, 0);
          cap.position.set(tx, bh + 0.02, tz);
          g.add(cap);
        });
      } else {
        each(1.6, (ang, i) => {
          if (i === 0) return;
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
        each(2.0, (ang, i) => {
          if (i % 5 !== 2) return;
          // Знамя в цвет героя снаружи и факел на стене
          const fl = new THREE.Group();
          fl.add(part(G.box(0.7, 1.4, 0.04), this.classColor, { pos: [0, -0.7, 0], map: clothTex() }));
          fl.add(part(G.cone(0.35, 0.3, 3), this.classColor, { pos: [0, -1.5, 0], rot: [Math.PI, 0, 0], scale: [1, 1, 0.1], outline: false }));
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
      for (const s of [-1, 1]) g.add(part(wbox(gx - hw + 0.02, T, 1.1, 2), sc, { pos: [s * (hw + (gx - hw) / 2), T / 2, gz], map: ash }));
      // Арка-обрамление и замковый камень
      for (const zf of [0.56, -0.56]) {
        // Клинчатые камни пологой арки лежат на стене, а не висят перед ней
        const nk = 9;
        const rise = 0.5;
        for (let k = 0; k < nk; k++) {
          const u = ((k + 0.5) / nk) * 2 - 1;
          const key = k === (nk - 1) / 2;
          const slope = Math.atan((-2 * u * rise) / (hw + 0.12));
          g.add(part(wbox(((hw + 0.12) * 2) / nk - 0.02, key ? 0.52 : 0.36, 0.12, 1), key ? 0xc8bfb2 : k % 2 ? 0xaaa196 : 0xb8afa2, {
            pos: [u * (hw + 0.12), leafH + 0.22 + rise * (1 - u * u) - rise * 0.5, gz + zf], rot: [0, 0, slope], map: ash, outline: false,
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
            fl.add(part(G.box(0.6, 0.38, 0.03), this.classColor, { pos: [0.32, 0, 0], map: clothTex() }));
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
      const old = this.gate;
      this.gate = new CityGate(lvl, this.classColor);
      if (old?.isOpen) this.gate.fling();
      g.add(this.gate.root);
    } else this.gate = null;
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
      t.rotation.y = (i - 1) * 0.25;
      g.add(t);
    }
  }

  // ------------------------------------------------------------------ жизнь поселения

  update(dt: number, fx: Particles) {
    this.t += dt;
    const t = this.t;
    this.bannerCloth.rotation.y = Math.sin(t * 2.2) * 0.25;
    this.bannerCloth.position.x = 0.6 * Math.cos(Math.sin(t * 2.2) * 0.25);
    if (this.ring.visible) (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.4 + Math.sin(t * 5) * 0.2;
    for (const [b, a] of this.anim) {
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
      const g = this.groups.get(b);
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
      for (const [b, a] of this.anim) {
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
    this.city = new CityModel({ structures: true, army: true }, true);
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

/** Поле осады: город защитника (башни, требушеты и ворота — отдельные сооружения-отряды) и лагерь штурмующих. */
export class SiegeStage implements Stage {
  readonly name = 'siege';
  readonly scene = new THREE.Scene();
  sun!: THREE.DirectionalLight;
  shadowsDirty = true;
  city!: CityModel;
  private camp = new THREE.Group();
  private campColor = -1;
  private flames: Flame[] = [];
  private flags: THREE.Object3D[] = [];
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
    this.city = new CityModel({ structures: false, army: false, outerRoad: false }, true);
    this.scene.fog = new THREE.Fog(0xd8d0c4, 55, 115);
    this.scene.add(this.city.root, this.camp);
    // Вытоптанное поле боя перед воротами
    const mud = dirtPatch(13.5, 0.012, 0xd8cca8);
    mud.scale.set(1, 1, 0.85);
    mud.position.set(0, 0, 19);
    this.scene.add(mud);
  }

  /** Город защитника и цвет лагеря штурмующих. */
  setSiege(defTown: Town | undefined, defColor: number, attColor: number) {
    this.city.setTown(defTown, defColor);
    if (attColor !== this.campColor) this.buildCamp(attColor);
  }

  /** Лагерь штурмующих: шатры в цвет героя, знамя и костёр. */
  private buildCamp(color: number) {
    this.campColor = color;
    releaseBaked(this.camp);
    this.camp.clear();
    for (const f of this.flames) f.group.removeFromParent();
    this.flames = [];
    this.flags = [];
    const c = SIEGE_CAMP;
    for (const [x, z, r] of [[-6.5, 4.5, 0.5], [6.5, 4.5, -0.5], [-9.5, 1, 0.9], [9.5, 1, -0.9]] as const) {
      const tent = new THREE.Group();
      tent.add(part(G.cone(1.6, 2.4, 8), color, { pos: [0, 1.2, 0], map: clothTex() }));
      tent.add(part(G.cone(1.62, 0.5, 8), 0xeadcc0, { pos: [0, 0.25, 0], scale: [1, 1, 1], map: clothTex(), outline: false }));
      tent.add(part(G.cyl(0.04, 0.04, 0.8, 5), DARK_WOOD, { pos: [0, 2.6, 0], outline: false }));
      const fl = part(G.box(0.5, 0.3, 0.02), color, { pos: [0.27, 2.85, 0], map: clothTex(), outline: false });
      fl.userData.dynamic = true;
      tent.add(fl);
      this.flags.push(fl);
      tent.position.set(c.x + x, 0, c.z + z);
      tent.rotation.y = r;
      this.camp.add(tent);
    }
    // Костёр и ящики со снарядами
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.camp.add(part(G.dodeca(0.18), 0x8f8a84, { pos: [c.x + 3 + Math.cos(a) * 0.55, 0.1, c.z + 5 + Math.sin(a) * 0.55], outline: 0.02 }));
    }
    const f = new Flame(0.9);
    f.group.position.set(c.x + 3, 0.1, c.z + 5);
    f.group.userData.dynamic = true;
    this.camp.add(f.group);
    this.flames.push(f);
    for (const [x, z] of [[-3.5, 5.5], [-2.7, 6.1]]) this.camp.add(part(G.box(0.7, 0.6, 0.7), 0xb07a3a, { pos: [c.x + x, 0.3, c.z + z], rot: [0, x, 0], map: woodTex() }));
    for (let r = 0; r < 5; r++) this.camp.add(part(G.sphere(0.24, 8, 6), 0x7a7068, { pos: [c.x - 3 + (r % 3) * 0.5, 0.24 + Math.floor(r / 3) * 0.38, c.z + 6.5], map: stoneTex() }));
    // Большое знамя штурмующих
    this.camp.add(part(G.cyl(0.08, 0.1, 5, 8), DARK_WOOD, { pos: [c.x, 2.5, c.z + 7], map: woodTex() }));
    const big = part(G.box(1.6, 2.2, 0.05), color, { pos: [c.x + 0.85, 3.7, c.z + 7], map: clothTex() });
    big.userData.dynamic = true;
    this.camp.add(big);
    this.flags.push(big);
    this.camp.traverse((o) => ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
    bakeStatic(this.camp, 20);
    this.shadowsDirty = true;
  }

  update(dt: number, fx: Particles) {
    this.t += dt;
    this.city.update(dt, fx);
    if (this.city.dirty) {
      this.city.dirty = false;
      this.shadowsDirty = true;
    }
    for (const f of this.flames) f.update(dt);
    this.flags.forEach((o, i) => (o.rotation.y = Math.sin(this.t * 2.4 + i) * 0.2));
    this.emitT -= dt;
    if (this.emitT <= 0) {
      this.emitT = 0.08;
      const c = SIEGE_CAMP;
      fx.glow({ x: c.x + 3 + (Math.random() - 0.5) * 0.4, y: 0.6, z: c.z + 5 + (Math.random() - 0.5) * 0.4, vy: 1.5 + Math.random(), life: 1.1, size: 0.11, color: 0xffa040 });
    }
  }
}
