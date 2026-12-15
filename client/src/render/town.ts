import * as THREE from 'three';
import { BUILDINGS, emptyTown, type BuildingId, type HeroClass, type Town } from '@game/shared';
import { G, glow, part, toon } from './toon';
import { clothTex, grassTex, leafTex, metalTex, repeated, rockTex, sandTex, stoneTex, woodTex } from './textures';
import { bakeStatic, releaseBaked } from './bake';
import { fine } from './details';
import { Flame, makeSun, skyTexture, type Stage } from './env';
import type { Particles } from './particles';

/**
 * Поселение героя — диорама после таверны. Пять домов (кузница, оружейная, храм, алтарь возрождения, банк)
 * и укрепления (стены, башни лучников, требушеты). Каждый дом перестраивается при улучшении: уровень 0 —
 * стройплощадка, 1 — хижина, дальше растут размер, камень, фахверк, пристройка, золото и флаги.
 */

type V3 = [number, number, number];

/** Где стоит каждый дом (x, z) и куда смотрит фасад (угол поворота). */
const SPOTS: Record<BuildingId, { x: number; z: number; rot: number }> = {
  forge: { x: -8.6, z: -0.6, rot: 0.75 },
  armory: { x: -5.2, z: -6.6, rot: 0.35 },
  temple: { x: 0, z: -9, rot: 0 },
  shrine: { x: 5.2, z: -6.6, rot: -0.35 },
  bank: { x: 8.6, z: -0.6, rot: -0.75 },
  // Укрепления: точка для подсветки и эффектов
  walls: { x: 0, z: -15.6, rot: 0 },
  towers: { x: -11, z: -10, rot: 0 },
  trebuchet: { x: 0, z: -13.2, rot: 0 },
};
/** Центр кольца стен и его радиус. */
const WC = { x: 0, z: -3 };
const WR = 13;
/** Ворота — разрыв стены спереди (к камере). */
const GATE = [Math.PI * 0.36, Math.PI * 0.64];
/** Места башен в порядке постройки. */
const TOWER_ANGLES = [Math.PI * 1.15, Math.PI * 1.85, Math.PI * 1.5, Math.PI * 0.06, Math.PI * 0.94];
const TREB_SPOTS: V3[] = [[-6.8, 0, -12.6], [6.8, 0, -12.6], [-3.2, 0, -14.0]];

/** Двускатная крыша: треугольник шириной w и высотой h, вытянутый на длину len (конёк вдоль z). */
const roofCache = new Map<string, THREE.BufferGeometry>();
function roofGeo(w: number, h: number, len: number): THREE.BufferGeometry {
  const key = `${w.toFixed(2)}|${h.toFixed(2)}|${len.toFixed(2)}`;
  let g = roofCache.get(key);
  if (!g) {
    const sh = new THREE.Shape();
    sh.moveTo(-w / 2, 0);
    sh.lineTo(w / 2, 0);
    sh.lineTo(0, h);
    sh.closePath();
    g = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false });
    g.translate(0, 0, -len / 2);
    // Развёртка текстуры по скату — доски и черепица ложатся вдоль ската, а не растягиваются
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getZ(i) + len / 2) / 1.2, (Math.abs(p.getX(i)) + p.getY(i)) / 1.2);
    g.computeVertexNormals();
    roofCache.set(key, g);
  }
  return g;
}

const ROOF: Record<string, number> = { forge: 0x5a4f4a, armory: 0x9a3a2a, temple: 0x3a62a8, bank: 0x2f7a4a };
const WOOD = 0x8a5a2b;
const DARK_WOOD = 0x5a3a22;
const STONE = 0x9a9088;
const PLASTER = 0xeadcc0;
const GOLD = 0xffc93c;
const THATCH = 0xc8a04a;

interface Anim {
  spin: THREE.Object3D[];
  bob: THREE.Object3D[];
  flags: THREE.Object3D[];
  archers: THREE.Object3D[];
  arms: THREE.Object3D[];
  smoke: THREE.Vector3[];
  sparks: THREE.Vector3[];
  flames: Flame[];
}

export class TownStage implements Stage {
  readonly name = 'town';
  readonly scene = new THREE.Scene();
  readonly sun: THREE.DirectionalLight;
  shadowsDirty = true;
  /** Куда встаёт свой герой. */
  readonly heroSpot = new THREE.Vector3(0, 0, 2.4);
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

  constructor() {
    const s = this.scene;
    s.background = skyTexture('#5a9ad8', '#cfe6f2', '#f6e2b8');
    s.fog = new THREE.Fog(0xcfe0e8, 60, 120);
    s.add(new THREE.HemisphereLight(0xdcecff, 0x5a6a3a, 0.55));
    this.sun = makeSun(2.3, 0xfff0d0, [14, 24, 12], 22, 2048);
    s.add(this.sun, this.sun.target);
    this.buildGround();
    this.buildDecor();
    // Знамя героя на площади — цвет класса
    this.banner.add(part(G.cyl(0.07, 0.09, 4.2, 8), DARK_WOOD, { pos: [0, 2.1, 0], map: woodTex() }));
    this.banner.add(part(G.sphere(0.13, 10, 8), GOLD, { pos: [0, 4.25, 0], metal: 0.9 }));
    this.bannerCloth = new THREE.Mesh(G.box(1.1, 1.5, 0.04), toon(this.classColor, { map: clothTex() }));
    this.bannerCloth.position.set(0.6, 3.3, 0);
    this.banner.add(this.bannerCloth);
    this.banner.position.set(-1.7, 0, 0.6);
    this.banner.userData.dynamic = true;
    s.add(this.banner);
    // Кольцо подсветки под выбранным домом
    this.ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.0, 48).rotateX(-Math.PI / 2), glow(0xffe07a, 0.55));
    this.ring.position.y = 0.06;
    this.ring.visible = false;
    s.add(this.ring);
    for (const b of BUILDINGS) this.rebuild(b);
  }

  /** Уровни домов своего поселения и цвет класса героя (для знамён). */
  setTown(town: Town | undefined, cls: HeroClass, color: number) {
    void cls;
    if (color !== this.classColor) {
      this.classColor = color;
      this.bannerCloth.material = toon(color, { map: clothTex() });
      // Знамёна на стенах, башнях и крышах тоже в цвет класса
      for (const b of BUILDINGS) if (this.levels[b] >= 5) this.rebuild(b);
    }
    if (!town) return;
    for (const b of BUILDINGS) {
      if (town[b] === this.levels[b]) continue;
      const up = town[b] > this.levels[b];
      this.levels[b] = town[b];
      this.rebuild(b);
      if (up) this.pop.set(b, 0);
    }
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

  /** Точка дома — для эффектов улучшения. */
  spot(b: BuildingId): THREE.Vector3 {
    const sp = SPOTS[b];
    return new THREE.Vector3(sp.x, 0, sp.z);
  }

  // ------------------------------------------------------------------ земля и окрестности

  private buildGround() {
    const s = this.scene;
    const grass = new THREE.Mesh(new THREE.CircleGeometry(60, 64).rotateX(-Math.PI / 2), toon(0x7aa84a, { map: repeated(grassTex(), 14, 14) }));
    grass.receiveShadow = true;
    s.add(grass);
    // Утоптанная площадь и дорожки к домам
    const dirt = toon(0xb89a6a, { map: repeated(sandTex(), 3, 3) });
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(3.6, 40).rotateX(-Math.PI / 2), dirt);
    plaza.position.set(0, 0.02, 1.2);
    plaza.receiveShadow = true;
    s.add(plaza);
    // Каменное кольцо площади
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      s.add(part(G.box(0.7, 0.12, 0.35), i % 2 ? 0x9a9088 : 0x8a8078, { pos: [Math.cos(a) * 3.7, 0.06, 1.2 + Math.sin(a) * 3.7], rot: [0, -a, 0], outline: false, map: stoneTex() }));
    }
    const path = (x0: number, z0: number, x1: number, z1: number, w: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2), dirt);
      m.position.set((x0 + x1) / 2, 0.015, (z0 + z1) / 2);
      m.rotation.y = Math.atan2(x1 - x0, z1 - z0);
      m.receiveShadow = true;
      s.add(m);
    };
    for (const b of ['forge', 'armory', 'temple', 'shrine', 'bank'] as BuildingId[]) path(0, 1.2, SPOTS[b].x * 0.82, SPOTS[b].z * 0.82, 1.3);
    // Дорога от ворот наружу
    path(0, 4.5, 0, 30, 2.2);
    // Колодец на площади
    const well = new THREE.Group();
    well.add(part(G.cyl(0.75, 0.8, 0.8, 16), STONE, { pos: [0, 0.4, 0], map: stoneTex() }));
    well.add(part(G.cyl(0.6, 0.6, 0.05, 16), 0x2a4a6a, { pos: [0, 0.78, 0], outline: false }));
    for (const x of [-0.65, 0.65]) well.add(part(G.box(0.12, 1.5, 0.12), DARK_WOOD, { pos: [x, 1.2, 0], map: woodTex() }));
    well.add(part(roofGeo(1.9, 0.7, 1.1), 0x9a3a2a, { pos: [0, 1.95, 0], rot: [0, Math.PI / 2, 0], map: woodTex() }));
    well.add(part(G.cyl(0.07, 0.07, 1.3, 8), DARK_WOOD, { pos: [0, 1.6, 0], rot: [0, 0, Math.PI / 2], outline: false }));
    well.add(part(G.cyl(0.14, 0.12, 0.22, 10), WOOD, { pos: [0.15, 1.15, 0], outline: 0.015 }));
    well.position.set(1.9, 0, -0.4);
    s.add(well);
  }

  private tree(x: number, z: number, k: number, pine: boolean) {
    const g = new THREE.Group();
    g.add(part(G.cyl(0.18 * k, 0.28 * k, 1.6 * k, 7), 0x6a4428, { pos: [0, 0.8 * k, 0] }));
    const leaf = leafTex();
    if (pine) {
      for (let i = 0; i < 3; i++) g.add(part(G.cone((1.5 - i * 0.35) * k, (1.7 - i * 0.2) * k, 8), i % 2 ? 0x3a7a3a : 0x2f6a34, { pos: [0, (1.6 + i * 0.9) * k, 0], map: leaf }));
    } else {
      for (const [dx, dy, dz, r] of [[0, 2.2, 0, 1.3], [0.6, 1.8, 0.3, 0.9], [-0.6, 1.9, -0.2, 0.95], [0.1, 2.9, -0.1, 0.85]] as const) g.add(part(G.ico(r * k, 1), 0x5a9a3a, { pos: [dx * k, dy * k, dz * k], map: leaf }));
    }
    g.position.set(x, 0, z);
    g.rotation.y = x * 1.7 + z;
    g.traverse((o) => (o.castShadow = true));
    this.scene.add(g);
  }

  private buildDecor() {
    // Лес за стенами и холмы на горизонте
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2;
      if (Math.sin(a) > 0.55) continue; // не загораживаем вид спереди
      const r = WR + 3.5 + rnd() * 12;
      this.tree(WC.x + Math.cos(a) * r, WC.z + Math.sin(a) * r, 0.9 + rnd() * 0.7, rnd() < 0.5);
    }
    for (const [x, z, sx, sy] of [[-40, -40, 22, 7], [-8, -52, 30, 10], [30, -44, 24, 8], [52, -16, 18, 6], [-55, -8, 16, 6]] as const) {
      const hill = new THREE.Mesh(G.sphere(1, 20, 10), toon(0x6a9a4a, { map: repeated(grassTex(), 4, 2) }));
      hill.scale.set(sx, sy, sx * 0.7);
      hill.position.set(x, -1, z);
      this.scene.add(hill);
    }
    // Камни и кусты у площади
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 4.5 + rnd() * 7;
      const x = Math.cos(a) * r, z = 1.2 + Math.sin(a) * r * 0.8;
      if (Math.abs(x) < 2.5 && z > 2) continue;
      if (BUILDINGS.some((b) => Math.hypot(SPOTS[b].x - x, SPOTS[b].z - z) < 3.4)) continue;
      if (i % 3 === 0) this.scene.add(part(G.dodeca(0.35 + rnd() * 0.3), 0x8a8a84, { pos: [x, 0.2, z], rot: [rnd(), rnd() * 3, 0], map: rockTex() }));
      else this.scene.add(part(G.ico(0.5 + rnd() * 0.3, 1), 0x4a8a3a, { pos: [x, 0.35, z], scale: [1, 0.7, 1], map: leafTex() }));
    }
    // Фонари вдоль главной дороги
    for (const x of [-1.6, 1.6]) {
      const lamp = new THREE.Group();
      lamp.add(part(G.cyl(0.06, 0.08, 2.2, 6), 0x3a3a3a, { pos: [0, 1.1, 0], metal: 0.6 }));
      lamp.add(part(G.box(0.3, 0.35, 0.3), 0x3a3a3a, { pos: [0, 2.35, 0], metal: 0.6 }));
      const l = new THREE.Mesh(G.box(0.2, 0.25, 0.2), toon(0xffd070, { emissive: 0xffa030, emissiveIntensity: 1.6 }));
      l.position.y = 2.35;
      lamp.add(l);
      lamp.position.set(x, 0, 6.5);
      this.scene.add(lamp);
    }
    bakeStatic(this.scene, 12);
  }

  // ------------------------------------------------------------------ здания

  private rebuild(b: BuildingId) {
    const old = this.groups.get(b);
    if (old) {
      releaseBaked(old);
      old.removeFromParent();
    }
    const a: Anim = { spin: [], bob: [], flags: [], archers: [], arms: [], smoke: [], sparks: [], flames: [] };
    this.anim.set(b, a);
    const g = new THREE.Group();
    const lvl = this.levels[b];
    if (b === 'walls') this.buildWalls(g, lvl, a);
    else if (b === 'towers') this.buildTowers(g, lvl, a);
    else if (b === 'trebuchet') this.buildTrebuchets(g, lvl, a);
    else {
      const sp = SPOTS[b];
      const inner = new THREE.Group();
      if (lvl === 0) this.buildSite(inner, b);
      else if (b === 'shrine') this.buildShrine(inner, lvl, a);
      else this.buildHouse(inner, b, lvl, a);
      inner.position.set(sp.x, 0, sp.z);
      inner.rotation.y = sp.rot;
      inner.userData.pop = true;
      g.add(inner);
      // Точки дыма и искр — в мировых координатах
      inner.updateMatrixWorld(true);
      for (const v of [...a.smoke, ...a.sparks]) v.applyMatrix4(inner.matrixWorld);
    }
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    for (const o of [...a.spin, ...a.bob, ...a.flags, ...a.archers, ...a.arms]) o.userData.dynamic = true;
    for (const f of a.flames) f.group.userData.dynamic = true;
    this.scene.add(g);
    bakeStatic(g, 40);
    this.groups.set(b, g);
    this.shadowsDirty = true;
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

  /** Дом: растёт с уровнем — хижина, бревенчатый дом, фахверк на каменном цоколе, пристройка, золото и флаг. */
  private buildHouse(g: THREE.Group, b: BuildingId, lvl: number, a: Anim) {
    const wood = woodTex();
    const stone = stoneTex();
    const temple = b === 'temple';
    const bank = b === 'bank';
    const w = (temple ? 3.0 : 2.4) + lvl * 0.28;
    const d = (temple ? 2.8 : 2.1) + lvl * 0.2;
    const h = 1.4 + lvl * 0.22;
    const stoneHouse = temple || bank;
    // Цоколь
    if (lvl >= 3 || stoneHouse) g.add(part(G.box(w + 0.3, 0.45, d + 0.3), 0x8a8078, { pos: [0, 0.22, 0], map: stone }));
    const base = lvl >= 3 || stoneHouse ? 0.45 : 0.05;
    // Стены: бревно → штукатурка с фахверком → камень (храм, банк)
    const wallCol = stoneHouse ? (temple ? 0xe8e0d0 : 0xb8b0a4) : lvl >= 3 ? PLASTER : 0xa8743f;
    const wallMap = stoneHouse ? stone : lvl >= 3 ? sandTex() : wood;
    g.add(part(G.box(w, h, d), wallCol, { pos: [0, base + h / 2, 0], map: wallMap }));
    if (!stoneHouse && lvl < 3) for (let i = 0; i < 4; i++) g.add(part(G.box(w + 0.04, 0.05, d + 0.04), 0x6a4024, { pos: [0, base + 0.25 + i * (h / 4), 0], outline: false }));
    if (!stoneHouse && lvl >= 3) {
      // Фахверк: тёмные балки по фасаду
      for (const x of [-w / 2 + 0.06, -w / 6, w / 6, w / 2 - 0.06]) g.add(part(G.box(0.12, h, 0.06), DARK_WOOD, { pos: [x, base + h / 2, d / 2 + 0.02], outline: false, map: wood }));
      g.add(part(G.box(w, 0.12, 0.06), DARK_WOOD, { pos: [0, base + h * 0.55, d / 2 + 0.02], outline: false, map: wood }));
      for (const s of [-1, 1]) g.add(part(G.box(0.1, h * 0.9, 0.06), DARK_WOOD, { pos: [s * w * 0.33, base + h * 0.5, d / 2 + 0.03], rot: [0, 0, s * 0.6], outline: false, map: wood }));
    }
    // Дверь и окна (тёплый свет)
    g.add(part(G.box(0.62, 1.0, 0.08), 0x5a3418, { pos: [0, base + 0.5, d / 2 + 0.04], map: wood }));
    g.add(part(G.sphere(0.04, 6, 4), GOLD, { pos: [0.2, base + 0.5, d / 2 + 0.1], outline: false, metal: 0.9 }));
    const winMat = { emissive: 0xffb050, emissiveIntensity: lvl >= 3 ? 1.0 : 0.6 };
    for (const x of [-w * 0.3, w * 0.3]) {
      const win = new THREE.Mesh(G.box(0.42, 0.42, 0.06), toon(0xffd890, winMat));
      win.position.set(x, base + h * 0.6, d / 2 + 0.05);
      g.add(win);
      g.add(part(G.box(0.5, 0.06, 0.1), DARK_WOOD, { pos: [x, base + h * 0.6 - 0.25, d / 2 + 0.07], outline: false }));
    }
    // Крыша: солома на первом уровне, черепица цвета дома дальше, золото на пятом у храма и банка
    const roofCol = lvl === 1 ? THATCH : lvl >= 5 && (temple || bank) ? GOLD : ROOF[b] ?? 0x8a3a2a;
    const rh = 1.0 + lvl * 0.12;
    const gold = roofCol === GOLD;
    g.add(part(roofGeo(w + 0.5, rh, d + 0.5), gold ? 0xe8a828 : roofCol, { pos: [0, base + h - 0.02, 0], map: lvl === 1 ? clothTex() : gold ? metalTex() : wood, metal: gold ? 0.9 : 0, rough: gold ? 0.3 : undefined }));
    // Фронтоны под скатами
    g.add(part(roofGeo(w, rh * 0.92, d), wallCol, { pos: [0, base + h - 0.02, 0], outline: false, map: wallMap }));
    // Конёк
    g.add(part(G.box(0.14, 0.14, d + 0.55), lvl >= 5 ? GOLD : DARK_WOOD, { pos: [0, base + h + rh, 0], outline: false, metal: lvl >= 5 ? 0.9 : 0 }));
    // Пристройка сбоку
    if (lvl >= 4) {
      const ax = w / 2 + 0.7;
      const ah = h * 0.85;
      g.add(part(G.box(1.4, ah, d * 0.7), stoneHouse ? wallCol : PLASTER, { pos: [ax, base + ah / 2, -0.2], map: stoneHouse ? stone : sandTex() }));
      g.add(part(roofGeo(1.8, 0.9, d * 0.75), gold ? 0xe8a828 : roofCol, { pos: [ax, base + ah, -0.2], map: gold ? metalTex() : wood, metal: gold ? 0.9 : 0, rough: gold ? 0.3 : undefined }));
      const win = new THREE.Mesh(G.box(0.36, 0.36, 0.06), toon(0xffd890, winMat));
      win.position.set(ax, base + ah * 0.55, -0.2 + d * 0.35 + 0.04);
      g.add(win);
    }
    // Флаг на крыше
    if (lvl >= 5) {
      g.add(part(G.cyl(0.04, 0.04, 1.4, 6), DARK_WOOD, { pos: [0, base + h + rh + 0.7, d / 2] }));
      const fl = new THREE.Group();
      fl.add(part(G.box(0.7, 0.42, 0.03), this.classColor, { pos: [0.36, 0, 0], map: clothTex() }));
      fl.position.set(0, base + h + rh + 1.2, d / 2);
      g.add(fl);
      a.flags.push(fl);
    }

    // Особенности каждого дома
    if (b === 'forge') {
      // Труба и горн
      g.add(part(G.box(0.6, 1.6 + lvl * 0.2, 0.6), 0x7a7068, { pos: [-w / 2 + 0.4, base + h + 0.4 + lvl * 0.1, -d / 4], map: stone }));
      a.smoke.push(new THREE.Vector3(-w / 2 + 0.4, base + h + 1.3 + lvl * 0.2, -d / 4));
      const furnace = new THREE.Group();
      furnace.add(part(G.box(0.9, 0.9, 0.7), 0x7a7068, { pos: [0, 0.45, 0], map: stone }));
      const mouth = new THREE.Mesh(G.box(0.45, 0.35, 0.05), toon(0xff7a20, { emissive: 0xff5010, emissiveIntensity: 2.2 }));
      mouth.position.set(0, 0.4, 0.36);
      furnace.add(mouth);
      furnace.position.set(w / 2 + 0.6, 0, d / 2 - 0.2);
      g.add(furnace);
      const fire = new Flame(0.35);
      fire.group.position.set(w / 2 + 0.6, 0.55, d / 2 + 0.1);
      g.add(fire.group);
      a.flames.push(fire);
      a.sparks.push(new THREE.Vector3(w / 2 + 0.6, 0.6, d / 2 + 0.2));
      // Наковальня на пне, бочка с водой
      g.add(part(G.cyl(0.32, 0.38, 0.5, 10), 0x6a4428, { pos: [w / 2 - 0.2, 0.25, d / 2 + 0.9], map: wood }));
      g.add(part(G.box(0.55, 0.22, 0.26), 0x4a4a52, { pos: [w / 2 - 0.2, 0.61, d / 2 + 0.9], metal: 0.85, map: metalTex() }));
      g.add(part(G.cone(0.12, 0.3, 6), 0x4a4a52, { pos: [w / 2 + 0.17, 0.66, d / 2 + 0.9], rot: [0, 0, Math.PI / 2], metal: 0.85 }));
      g.add(part(G.cyl(0.35, 0.32, 0.6, 12), WOOD, { pos: [-w / 2 - 0.5, 0.3, d / 2], map: wood }));
      g.add(part(G.cyl(0.3, 0.3, 0.02, 12), 0x3a6a9a, { pos: [-w / 2 - 0.5, 0.58, d / 2], outline: false }));
      if (lvl >= 3) {
        g.add(part(G.box(0.5, 1.2 + lvl * 0.15, 0.5), 0x6a6058, { pos: [w / 2 - 0.4, base + h + 0.3, d / 4], map: stone }));
        a.smoke.push(new THREE.Vector3(w / 2 - 0.4, base + h + 1.0 + lvl * 0.1, d / 4));
      }
      if (fine()) for (let i = 0; i < 3; i++) g.add(part(G.box(0.08, 0.5, 0.04), 0x8a8a94, { pos: [-w / 2 + 0.4 + i * 0.25, base + 0.9, d / 2 + 0.06], metal: 0.9, outline: false }));
    } else if (b === 'armory') {
      // Стойка с оружием, щиты на стене, манекен в доспехе
      const rack = new THREE.Group();
      rack.add(part(G.box(1.6, 0.1, 0.12), DARK_WOOD, { pos: [0, 1.1, 0], map: wood }));
      rack.add(part(G.box(1.6, 0.1, 0.12), DARK_WOOD, { pos: [0, 0.3, 0], map: wood }));
      for (const x of [-0.75, 0.75]) rack.add(part(G.box(0.1, 1.3, 0.1), DARK_WOOD, { pos: [x, 0.65, 0] }));
      for (let i = 0; i < 4; i++) {
        rack.add(part(G.box(0.07, 1.25, 0.02), 0xc7ced6, { pos: [-0.5 + i * 0.33, 0.85, 0.08], metal: 0.9, outline: false }));
        rack.add(part(G.box(0.22, 0.05, 0.06), 0x6a4024, { pos: [-0.5 + i * 0.33, 0.3, 0.08], outline: false }));
      }
      rack.position.set(-w / 2 - 0.2, 0, d / 2 + 0.8);
      rack.rotation.y = 0.4;
      g.add(rack);
      const shields = Math.min(4, 1 + Math.floor(lvl / 1.5));
      for (let i = 0; i < shields; i++) {
        const x = -w * 0.38 + (i / Math.max(1, shields - 1)) * w * 0.76;
        if (Math.abs(x) < 0.5) continue;
        g.add(part(G.cyl(0.26, 0.26, 0.06, 14), i % 2 ? 0x2a5aa8 : 0xa83a2a, { pos: [x, base + h * 0.88, d / 2 + 0.06], rot: [Math.PI / 2, 0, 0] }));
        g.add(part(G.sphere(0.07, 8, 6), GOLD, { pos: [x, base + h * 0.88, d / 2 + 0.1], metal: 0.9, outline: false }));
      }
      const dummy = new THREE.Group();
      const steel = lvl >= 3;
      dummy.add(part(G.cyl(0.05, 0.05, 1.2, 6), DARK_WOOD, { pos: [0, 0.6, 0] }));
      dummy.add(part(G.capsule(0.28, 0.4), steel ? 0xa8b2bc : 0x8a6a4a, { pos: [0, 1.3, 0], metal: steel ? 0.8 : 0, map: steel ? metalTex() : undefined }));
      dummy.add(part(G.sphere(0.2, 10, 8), steel ? 0xa8b2bc : 0xd8b880, { pos: [0, 1.85, 0], metal: steel ? 0.8 : 0 }));
      dummy.add(part(G.box(0.9, 0.08, 0.08), DARK_WOOD, { pos: [0, 1.4, 0] }));
      dummy.position.set(w / 2 + 0.8, 0, d / 2 + 0.6);
      g.add(dummy);
    } else if (b === 'temple') {
      // Колонны у входа, колокольня с колоколом, зелёное сияние в окнах — исцеление
      if (lvl >= 2) for (const x of [-w * 0.32, -0.55, 0.55, w * 0.32]) g.add(part(G.cyl(0.13, 0.15, h + 0.1, 10), 0xf2ecdc, { pos: [x, base + h / 2, d / 2 + 0.45], map: stone }));
      if (lvl >= 2) g.add(part(G.box(w, 0.18, 0.7), 0xe8e0d0, { pos: [0, base + h + 0.05, d / 2 + 0.3], map: stone }));
      const th = 1.4 + lvl * 0.4;
      const tz = -d / 4;
      g.add(part(G.box(1.0, th + rh * 0.6, 1.0), 0xe8e0d0, { pos: [0, base + h + (th + rh * 0.6) / 2, tz], map: stone }));
      const top = base + h + th + rh * 0.6;
      g.add(part(G.box(0.62, 0.62, 1.04), 0x2a2a3a, { pos: [0, top - 0.45, tz], outline: false }));
      g.add(part(G.box(1.04, 0.62, 0.62), 0x2a2a3a, { pos: [0, top - 0.45, tz], outline: false }));
      const bell = part(G.cone(0.22, 0.3, 10), GOLD, { pos: [0, top - 0.42, tz], metal: 0.9 });
      g.add(bell);
      a.spin.push(bell);
      const spire = lvl >= 5 ? part(G.sphere(0.62, 14, 10), GOLD, { pos: [0, top + 0.15, tz], metal: 0.85 }) : part(G.cone(0.78, 1.1 + lvl * 0.1, 4), ROOF.temple, { pos: [0, top + 0.55 + lvl * 0.05, tz], rot: [0, Math.PI / 4, 0], map: wood });
      g.add(spire);
      const sy = top + (lvl >= 5 ? 0.9 : 1.25 + lvl * 0.1);
      g.add(part(G.cyl(0.03, 0.03, 0.7, 5), GOLD, { pos: [0, sy, tz], metal: 0.9, outline: false }));
      g.add(part(G.box(0.4, 0.06, 0.06), GOLD, { pos: [0, sy + 0.15, tz], metal: 0.9, outline: false }));
      const heal = new THREE.Mesh(G.box(0.5, 0.75, 0.05), toon(0x9affb0, { emissive: 0x3aff7a, emissiveIntensity: 1.2 + lvl * 0.2 }));
      heal.position.set(0, base + h * 0.62, d / 2 + 0.05);
      g.add(heal);
      // Клумбы с цветами
      for (const s of [-1, 1]) {
        g.add(part(G.box(0.9, 0.2, 0.5), 0x6a4428, { pos: [s * (w / 2 + 0.2), 0.1, d / 2 + 0.6], map: wood }));
        for (let i = 0; i < 4; i++) g.add(part(G.sphere(0.09, 6, 5), [0xff6a8a, 0xffd54a, 0xffffff, 0xb07aff][i], { pos: [s * (w / 2 + 0.2) - 0.3 + i * 0.2, 0.28, d / 2 + 0.6], outline: false }));
      }
    } else if (b === 'bank') {
      // Вывеска-монета, сундуки и кучки золота, колонны с третьего уровня
      const coin = new THREE.Group();
      coin.add(part(G.cyl(0.42, 0.42, 0.1, 20), GOLD, { rot: [Math.PI / 2, 0, 0], metal: 0.95, rough: 0.25 }));
      coin.add(part(G.box(0.12, 0.4, 0.04), 0xc89a20, { pos: [0, 0, 0.06], metal: 0.9, outline: false }));
      coin.position.set(0, base + h + 0.25, d / 2 + 0.35);
      g.add(coin);
      a.spin.push(coin);
      if (lvl >= 3) for (const x of [-w * 0.36, w * 0.36]) g.add(part(G.cyl(0.14, 0.16, h, 10), 0xe8e0d0, { pos: [x, base + h / 2, d / 2 + 0.25], map: stone }));
      const chests = Math.min(3, 1 + Math.floor(lvl / 2));
      for (let i = 0; i < chests; i++) {
        const c = new THREE.Group();
        c.add(part(G.box(0.6, 0.38, 0.4), 0x7a4a26, { pos: [0, 0.19, 0], map: wood }));
        c.add(part(G.cyl(0.2, 0.2, 0.6, 10), 0x7a4a26, { pos: [0, 0.38, 0], rot: [0, 0, Math.PI / 2], map: wood }));
        c.add(part(G.box(0.62, 0.06, 0.42), GOLD, { pos: [0, 0.3, 0], metal: 0.9, outline: false }));
        c.position.set(w / 2 + 0.5, 0, d / 2 + 0.2 - i * 0.7);
        c.rotation.y = -0.3 + i * 0.2;
        g.add(c);
      }
      for (let i = 0; i < lvl * 2; i++) g.add(part(G.cyl(0.11, 0.11, 0.03, 10), GOLD, { pos: [-w / 2 - 0.4 + (i % 3) * 0.18, 0.02 + Math.floor(i / 3) * 0.035, d / 2 + 0.5 + (i % 2) * 0.1], metal: 0.95, outline: false }));
      a.sparks.push(new THREE.Vector3(0, base + h + 0.25, d / 2 + 0.45));
    }
  }

  /** Алтарь возрождения: каменный круг, светящийся кристалл над ним, руны. Камней и света больше с уровнем. */
  private buildShrine(g: THREE.Group, lvl: number, a: Anim) {
    const stone = stoneTex();
    g.add(part(G.cyl(1.7 + lvl * 0.12, 1.9 + lvl * 0.12, 0.3, 24), 0x8a8078, { pos: [0, 0.15, 0], map: stone }));
    g.add(part(G.cyl(1.1, 1.2, 0.25, 20), 0xa89e94, { pos: [0, 0.42, 0], map: stone }));
    g.add(new THREE.Mesh(new THREE.RingGeometry(0.8, 1.0, 32).rotateX(-Math.PI / 2), glow(0xb08aff, 0.7)).translateY(0.56));
    const stones = 3 + lvl;
    for (let i = 0; i < stones; i++) {
      const ang = (i / stones) * Math.PI * 2 + 0.3;
      const r = 1.9 + lvl * 0.15;
      const hgt = 1.2 + lvl * 0.18 + (i % 2) * 0.3;
      g.add(part(G.box(0.4, hgt, 0.3), 0x9a948c, { pos: [Math.cos(ang) * r, hgt / 2, Math.sin(ang) * r], rot: [0, -ang, (i % 3 - 1) * 0.05], map: stone }));
      const rune = new THREE.Mesh(G.box(0.18, 0.18, 0.02), toon(0xc8a0ff, { emissive: 0x9a6aff, emissiveIntensity: 1.6 }));
      rune.position.set(Math.cos(ang) * (r - 0.16), hgt * 0.62, Math.sin(ang) * (r - 0.16));
      rune.rotation.y = -ang + Math.PI / 2;
      g.add(rune);
      if (lvl >= 4) g.add(part(G.box(0.5, 0.15, 0.4), 0x8a847c, { pos: [Math.cos(ang) * r, hgt + 0.07, Math.sin(ang) * r], rot: [0, -ang, 0], map: stone }));
    }
    // Кристалл и кольца рун над алтарём
    const crystal = new THREE.Group();
    const cr = 0.35 + lvl * 0.08;
    crystal.add(new THREE.Mesh(G.cone(cr, cr * 2.6, 6), toon(0xd8c0ff, { emissive: 0x8a5aff, emissiveIntensity: 1.8 })).translateY(cr * 1.3));
    const lower = new THREE.Mesh(G.cone(cr, cr * 1.4, 6), toon(0xd8c0ff, { emissive: 0x8a5aff, emissiveIntensity: 1.8 }));
    lower.rotation.x = Math.PI;
    lower.position.y = -cr * 0.7;
    crystal.add(lower);
    crystal.add(new THREE.Mesh(G.sphere(cr * 2.2, 12, 10), glow(0xa070ff, 0.14)).translateY(cr * 0.4));
    crystal.position.y = 1.5 + lvl * 0.12;
    g.add(crystal);
    a.bob.push(crystal);
    a.spin.push(crystal);
    for (let i = 0; i < Math.min(3, Math.ceil(lvl / 2)); i++) {
      const ring = new THREE.Mesh(G.torus(0.9 + i * 0.35, 0.025, Math.PI * 1.6, 4, 32), glow(0xc8a0ff, 0.6));
      ring.position.y = 1.5 + lvl * 0.12;
      ring.rotation.set(Math.PI / 2 + i * 0.5, i, 0);
      g.add(ring);
      a.spin.push(ring);
    }
    a.sparks.push(new THREE.Vector3(0, 1.5 + lvl * 0.12, 0));
  }

  /** Стены по кругу с воротами спереди: колышки → частокол → высокий частокол с настилом → камень → зубцы и надвратные башни → знамёна и факелы. */
  private buildWalls(g: THREE.Group, lvl: number, a: Anim) {
    const wood = woodTex();
    const stone = stoneTex();
    const arcLen = (Math.PI * 2 - (GATE[1] - GATE[0])) * WR;
    const at = (ang: number, r = WR): [number, number] => [WC.x + Math.cos(ang) * r, WC.z + Math.sin(ang) * r];
    const each = (step: number, fn: (ang: number, i: number) => void) => {
      const n = Math.floor(arcLen / step);
      for (let i = 0; i <= n; i++) fn(GATE[1] + (i / n) * (Math.PI * 2 - (GATE[1] - GATE[0])), i);
    };
    if (lvl === 0) {
      // Разметка будущих стен: колышки
      each(3, (ang) => {
        const [x, z] = at(ang);
        g.add(part(G.cyl(0.05, 0.05, 0.7, 5), WOOD, { pos: [x, 0.35, z], outline: false }));
      });
      return;
    }
    if (lvl <= 2) {
      // Частокол из заострённых брёвен
      const hgt = lvl === 1 ? 1.6 : 2.3;
      each(0.42, (ang, i) => {
        const [x, z] = at(ang);
        const hh = hgt + (i % 3) * 0.1;
        g.add(part(G.cyl(0.19, 0.21, hh, 7), i % 2 ? 0x8a5a2b : 0x7a4e26, { pos: [x, hh / 2, z], map: wood, outline: 0.02 }));
        g.add(part(G.cone(0.19, 0.35, 7), 0x9a6a3a, { pos: [x, hh + 0.17, z], map: wood, outline: false }));
      });
      if (lvl === 2) {
        // Настил для стрелков изнутри
        each(2.2, (ang) => {
          const [x, z] = at(ang, WR - 0.55);
          g.add(part(G.box(0.9, 0.1, 2.3), 0xa8743f, { pos: [x, 1.45, z], rot: [0, -ang, 0], map: wood, outline: false }));
          g.add(part(G.box(0.12, 1.45, 0.12), DARK_WOOD, { pos: [x, 0.72, z], outline: false }));
        });
      }
    } else {
      // Каменная стена из блоков
      const hgt = 2.4 + (lvl - 3) * 0.5;
      const step = 2.0;
      each(step, (ang, i) => {
        const [x, z] = at(ang);
        g.add(part(G.box(0.95, hgt, step + 0.12), i % 2 ? STONE : 0x8f867e, { pos: [x, hgt / 2, z], rot: [0, -ang, 0], map: stone }));
        if (lvl >= 4) {
          // Зубцы
          for (const o of [-0.5, 0.5]) {
            const [mx, mz] = [x - Math.sin(ang) * o, z + Math.cos(ang) * o];
            g.add(part(G.box(0.55, 0.5, 0.55), 0x9a948c, { pos: [mx, hgt + 0.25, mz], rot: [0, -ang, 0], map: stone }));
          }
        }
        if (lvl >= 5 && i % 5 === 0) {
          // Знамя в цвет героя и факел
          const fl = new THREE.Group();
          fl.add(part(G.box(0.7, 1.3, 0.04), this.classColor, { pos: [0, -0.65, 0], map: clothTex() }));
          fl.add(part(G.box(0.8, 0.08, 0.08), GOLD, { metal: 0.9, outline: false }));
          const [bx, bz] = at(ang, WR + 0.52);
          fl.position.set(bx, hgt - 0.1, bz);
          fl.rotation.y = -ang + Math.PI / 2;
          g.add(fl);
          a.flags.push(fl);
          const [tx, tz] = at(ang + 0.08, WR - 0.6);
          g.add(part(G.cyl(0.05, 0.07, 0.8, 6), DARK_WOOD, { pos: [tx, hgt - 0.1, tz], outline: false }));
          const f = new Flame(0.28);
          f.group.position.set(tx, hgt + 0.32, tz);
          g.add(f.group);
          a.flames.push(f);
        }
      });
    }
    // Ворота: столбы, на четвёртом уровне — надвратные башни с аркой
    for (const ang of GATE) {
      const [x, z] = at(ang);
      if (lvl >= 4) {
        g.add(part(G.cyl(1.0, 1.15, 4.4, 10), 0x9a948c, { pos: [x, 2.2, z], map: stone }));
        g.add(part(G.cone(1.3, 1.6, 10), ROOF.armory, { pos: [x, 5.2, z], map: wood }));
      } else g.add(part(G.cyl(0.32, 0.36, lvl >= 3 ? 3.2 : 2.6, 8), lvl >= 3 ? 0x9a948c : DARK_WOOD, { pos: [x, lvl >= 3 ? 1.6 : 1.3, z], map: lvl >= 3 ? stone : wood }));
    }
    if (lvl >= 3) {
      const [x0, z0] = at(GATE[0]);
      const [x1, z1] = at(GATE[1]);
      const len = Math.hypot(x1 - x0, z1 - z0);
      g.add(part(G.box(len, 0.6, 0.9), 0x8a847c, { pos: [(x0 + x1) / 2, lvl >= 4 ? 3.9 : 3.0, (z0 + z1) / 2], rot: [0, -Math.atan2(z1 - z0, x1 - x0), 0], map: stone }));
    }
  }

  /** Башни лучников: столько башен, каков уровень; лучник наверху каждой. */
  private buildTowers(g: THREE.Group, lvl: number, a: Anim) {
    const wood = woodTex();
    const stone = stoneTex();
    for (let i = 0; i < lvl; i++) {
      const ang = TOWER_ANGLES[i];
      const x = WC.x + Math.cos(ang) * WR;
      const z = WC.z + Math.sin(ang) * WR;
      const t = new THREE.Group();
      const hgt = 4.2 + lvl * 0.2;
      const stoneT = lvl >= 3;
      if (stoneT) t.add(part(G.cyl(1.05, 1.25, hgt, 12), 0x9a948c, { pos: [0, hgt / 2, 0], map: stone }));
      else {
        // Деревянная вышка на четырёх столбах
        for (const [px, pz] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) t.add(part(G.cyl(0.13, 0.15, hgt, 7), DARK_WOOD, { pos: [px, hgt / 2, pz], map: wood }));
        for (const y of [hgt * 0.35, hgt * 0.7]) t.add(part(G.box(1.6, 0.1, 0.1), WOOD, { pos: [0, y, 0.7], rot: [0, 0, 0.5], outline: false }));
      }
      t.add(part(G.cyl(1.35, 1.35, 0.25, 12), stoneT ? 0x8a847c : 0xa8743f, { pos: [0, hgt, 0], map: stoneT ? stone : wood }));
      for (let k = 0; k < 8; k++) {
        const ak = (k / 8) * Math.PI * 2;
        t.add(part(G.box(0.38, 0.5, 0.25), stoneT ? 0x9a948c : 0x8a5a2b, { pos: [Math.cos(ak) * 1.2, hgt + 0.37, Math.sin(ak) * 1.2], rot: [0, -ak, 0], map: stoneT ? stone : wood }));
      }
      if (lvl >= 4) {
        // Крыша на столбиках
        for (const k of [0, 2, 4, 6]) {
          const ak = (k / 8) * Math.PI * 2 + 0.4;
          t.add(part(G.cyl(0.06, 0.06, 1.6, 6), DARK_WOOD, { pos: [Math.cos(ak) * 1.15, hgt + 0.9, Math.sin(ak) * 1.15], outline: false }));
        }
        t.add(part(G.cone(1.6, 1.3, 12), ROOF.armory, { pos: [0, hgt + 2.3, 0], map: wood }));
      }
      if (lvl >= 5) {
        const fl = new THREE.Group();
        fl.add(part(G.box(0.6, 0.38, 0.03), this.classColor, { pos: [0.32, 0, 0], map: clothTex() }));
        t.add(part(G.cyl(0.04, 0.04, 1.0, 5), DARK_WOOD, { pos: [0, hgt + 3.3, 0], outline: false }));
        fl.position.set(0, hgt + 3.6, 0);
        t.add(fl);
        a.flags.push(fl);
      }
      // Лучник: смотрит наружу, с луком
      const ar = this.archer();
      ar.position.set(Math.cos(ang) * 0.5, hgt + 0.12, Math.sin(ang) * 0.5);
      ar.rotation.y = Math.atan2(Math.cos(ang), Math.sin(ang));
      t.add(ar);
      a.archers.push(ar);
      t.position.set(x, 0, z);
      g.add(t);
    }
  }

  private archer(): THREE.Group {
    const g = new THREE.Group();
    g.add(part(G.capsule(0.16, 0.36), 0x3f8f3a, { pos: [0, 0.55, 0], map: clothTex() }));
    g.add(part(G.sphere(0.14, 10, 8), 0xe8b890, { pos: [0, 1.0, 0] }));
    g.add(part(G.cone(0.17, 0.26, 8), 0x2f6a2a, { pos: [0, 1.13, -0.02], map: clothTex() }));
    for (const s of [-1, 1]) g.add(part(G.capsule(0.06, 0.3), 0x3f8f3a, { pos: [s * 0.2, 0.62, 0.08], rot: [-0.9, 0, s * 0.25] }));
    g.add(part(G.torus(0.38, 0.025, Math.PI * 0.9, 4, 14), 0x6a4024, { pos: [0.05, 0.7, 0.4], rot: [0, Math.PI / 2, Math.PI / 2 + 0.15], outline: false }));
    g.add(part(G.cyl(0.08, 0.08, 0.45, 6), 0x7a4a26, { pos: [-0.12, 0.65, -0.17], rot: [0.3, 0, 0], outline: false }));
    return g;
  }

  /** Требушеты внутри стен: катапульта на первом уровне, затем больше и крупнее. */
  private buildTrebuchets(g: THREE.Group, lvl: number, a: Anim) {
    if (lvl === 0) return;
    const wood = woodTex();
    const n = lvl >= 5 ? 3 : lvl >= 3 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const k = 0.75 + lvl * 0.1;
      const t = new THREE.Group();
      // Основание на колёсах
      for (const s of [-1, 1]) t.add(part(G.box(0.18, 0.18, 2.6), DARK_WOOD, { pos: [s * 0.7, 0.35, 0], map: wood }));
      for (const z of [-1.0, 1.0]) t.add(part(G.box(1.6, 0.16, 0.16), DARK_WOOD, { pos: [0, 0.35, z], map: wood }));
      for (const s of [-1, 1]) for (const z of [-0.9, 0.9]) t.add(part(G.cyl(0.32, 0.32, 0.12, 12), WOOD, { pos: [s * 0.82, 0.32, z], rot: [0, 0, Math.PI / 2], map: wood }));
      // Стойки буквой А
      for (const s of [-1, 1]) {
        t.add(part(G.box(0.14, 2.4, 0.14), WOOD, { pos: [s * 0.62, 1.5, -0.5], rot: [0.35, 0, 0], map: wood }));
        t.add(part(G.box(0.14, 2.4, 0.14), WOOD, { pos: [s * 0.62, 1.5, 0.5], rot: [-0.35, 0, 0], map: wood }));
      }
      t.add(part(G.cyl(0.07, 0.07, 1.5, 8), 0x4a4a52, { pos: [0, 2.55, 0], rot: [0, 0, Math.PI / 2], metal: 0.8, outline: false }));
      // Рычаг с противовесом — покачивается
      const arm = new THREE.Group();
      arm.add(part(G.box(0.14, 0.14, lvl >= 2 ? 3.8 : 2.6), 0x9a6a3a, { pos: [0, 0, -0.4], map: wood }));
      if (lvl >= 2) arm.add(part(G.box(0.6, 0.6, 0.6), 0x6a6058, { pos: [0, -0.35, 1.35], map: stoneTex() }));
      else arm.add(part(G.cyl(0.22, 0.18, 0.2, 10), 0x6a4024, { pos: [0, 0.08, -1.65], map: wood }));
      if (lvl >= 2) arm.add(part(G.cyl(0.01, 0.01, 1.0, 4), 0xd8c8a0, { pos: [0, -0.5, -2.3], outline: false }));
      arm.position.y = 2.55;
      arm.rotation.x = lvl >= 2 ? 0.5 : -0.3;
      arm.userData.base = arm.rotation.x;
      t.add(arm);
      a.arms.push(arm);
      if (lvl >= 4) for (let r = 0; r < 4; r++) t.add(part(G.sphere(0.22, 8, 6), 0x7a7068, { pos: [1.0 + (r % 2) * 0.4, 0.22 + Math.floor(r / 2) * 0.35, -1.3 + (r % 2) * 0.2], map: stoneTex() }));
      const sp = TREB_SPOTS[i];
      t.position.set(sp[0], 0, sp[2]);
      t.rotation.y = Math.PI + (i - 1) * 0.25;
      t.scale.setScalar(k);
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
      for (const o of a.bob) o.position.y += Math.sin(t * 1.8) * 0.004;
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
        inner.scale.set(1, s, 1);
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
      for (const [b, a] of this.anim) {
        for (const p of a.smoke) fx.puff({ x: p.x + (Math.random() - 0.5) * 0.2, y: p.y, z: p.z, vx: 0.25, vy: 1.0, vz: 0, life: 2.4, size: 0.35, grow: 1.1, color: 0x8a8480, alpha: 0.4 });
        for (const p of a.sparks) {
          if (Math.random() > 0.5) continue;
          const col = b === 'forge' ? 0xffa030 : b === 'bank' ? 0xffe07a : 0xc8a0ff;
          fx.glow({ x: p.x + (Math.random() - 0.5) * 0.5, y: p.y + Math.random() * 0.3, z: p.z + (Math.random() - 0.5) * 0.5, vy: b === 'forge' ? 1.6 : 0.6, life: 0.8, size: 0.09, color: col });
        }
      }
    }
  }
}
