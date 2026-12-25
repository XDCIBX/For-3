import * as THREE from 'three';
import { Rng, type MobKind, type Town } from '@game/shared';
import { DETAIL } from './detail';
import { MobModel, forgeMob } from './mobs';
import { HERO_COLORS, HeroModel } from './heroes';
import { IslandStage, roadPoints } from './island';
import { sleep } from './bake';
import { openWorld } from './worlds';

/**
 * Облёт мира на экране загрузки (пока просыпается сервер): камера кругами летит над настоящим открытым миром — города,
 * дороги, хутора, логова, берег; по дороге бегут трое героев, над головой кружит дракон. Карта с тем же миром рисуется
 * рядом (ui/voyage.ts), зерно — то же, что в tools/art/worldmap.ts.
 */
export const FLIGHT_SEED = 77;

/** Замкнутый путь камеры: x, высота, z. Начинается над морем, заходит на зелёный город. */
const ROUTE: [number, number, number][] = [
  [10, 16, 90],
  [3, 14, 73],
  [1, 14, 54],
  [5, 9, 30],
  [2, 7, 11],
  [-12, 9, -4],
  [-30, 12, -8],
  [-44, 15, -26],
  [-34, 13, -48],
  [-12, 10, -54],
  [12, 12, -53],
  [32, 15, -42],
  [46, 15, -22],
  [60, 13, 2],
  [54, 11, 24],
  [32, 10, 28],
  [8, 11, 20],
  [-18, 10, 14],
  [-40, 11, 16],
  [-56, 13, 34],
  [-44, 16, 62],
  [-18, 17, 82],
];
/** Скорость камеры, м/с. */
const SPEED = 7.2;

const V = new THREE.Vector3();
const HAZE = 0xc9dbe6;

/** Небо облёта: у горизонта — цвета дымки, выше — синева и кучевые облака. */
function skyDome(r: number): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 512;
  const g = c.getContext('2d')!;
  // Низ холста — горизонт, верх — зенит
  const sky = g.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, '#2f6fc0');
  sky.addColorStop(0.55, '#5f9ddb');
  sky.addColorStop(0.86, '#a9cbe4');
  sky.addColorStop(0.97, '#c9dbe6');
  g.fillStyle = sky;
  g.fillRect(0, 0, 2048, 512);
  const rng = new Rng(5);
  const puff = (x: number, y: number, q: number, a: number, tint: string) => {
    for (const dx of [-2048, 0, 2048]) {
      const p = g.createRadialGradient(x + dx, y, 0, x + dx, y, q);
      p.addColorStop(0, `rgba(${tint},${a})`);
      p.addColorStop(0.55, `rgba(${tint},${a * 0.7})`);
      p.addColorStop(1, `rgba(${tint},0)`);
      g.fillStyle = p;
      g.fillRect(x + dx - q, y - q, q * 2, q * 2);
    }
  };
  for (let i = 0; i < 26; i++) {
    const x = rng.range(0, 2048);
    const y = 512 - rng.range(45, 210);
    const k = 0.5 + (512 - y) / 260;
    // Плоское серо-голубое дно и пышный белый верх
    for (let j = 0; j < 9; j++) puff(x + rng.range(-62, 62) * k, y + rng.range(0, 7) * k, rng.range(13, 24) * k, 0.3, '190,208,226');
    for (let j = 0; j < 12; j++) {
      const u = rng.range(-1, 1);
      puff(x + u * 56 * k, y - (1 - u * u) * rng.range(6, 26) * k, rng.range(10, 22) * k, 0.5, '255,255,255');
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  // Верхняя половина сферы, чуть ниже горизонта — дымка
  const geo = new THREE.SphereGeometry(r, 48, 16, 0, Math.PI * 2, 0, Math.PI * 0.54);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, fog: false, depthWrite: false }));
  m.renderOrder = -10;
  m.userData.noAO = true;
  m.frustumCulled = false;
  return m;
}

export class WorldFlight {
  readonly stage: IslandStage;
  readonly curve: THREE.CatmullRomCurve3;
  readonly length: number;
  /** Дальность видимости: за ней только дымка и небо. */
  readonly far: number;
  /** Пройденный путь, м. */
  dist = 0;
  /** Куда смотрит камера (туда же едут тени). */
  readonly look = new THREE.Vector3();
  private t = 0;
  private bank = 0;
  private camY = 15;
  private sky: THREE.Mesh;
  private dragon: MobModel | null = null;
  private trio: HeroModel[] = [];
  private mobs: MobModel[] = [];
  /** Дорога троицы: от зелёных ворот к костру и дальше к красным. */
  private road: THREE.CatmullRomCurve3;
  private roadLen: number;
  private walkers: { at: THREE.Vector3; hero: boolean }[] = [];

  constructor() {
    const world = openWorld(FLIGHT_SEED);
    this.stage = new IslandStage(world, true);
    this.curve = new THREE.CatmullRomCurve3(ROUTE.map((p) => new THREE.Vector3(...p)), true, 'centripetal');
    this.curve.arcLengthDivisions = 600;
    this.length = this.curve.getLength();
    const [red, , green] = world.cities!;
    // Костёр посередине обегают стороной
    const pts = [...roadPoints(green).reverse(), ...roadPoints(red)].filter((p) => Math.hypot(p.x, p.z) > 2.6);
    this.road = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, 0, p.z)), false, 'centripetal');
    this.roadLen = this.road.getLength();
    // Дальше дымки ничего не видно и рисовать незачем: телефону — ближе, компьютеру — дальше
    this.far = DETAIL.level >= 3 ? 170 : DETAIL.level === 2 ? 108 : 84;
    this.stage.scene.fog = new THREE.Fog(HAZE, this.far * 0.3, this.far * 0.97);
    this.sky = skyDome(this.far * 0.96);
  }

  /** Сборка по частям между кадрами: сцена, города, действующие лица. */
  *steps(): Generator<void> {
    const s = this.stage;
    while (s.building) {
      if (s.building.next().done) s.building = null;
      yield;
    }
    const a = DETAIL.level;
    const town = (n: number): Town => ({ forge: n, armory: n, temple: n, shrine: n, bank: n, walls: n, towers: n, trebuchet: a - 1, spearmen: a, bowmen: a - 1, knights: a - 1, catapults: a > 2 ? 1 : 0 });
    yield* s.citySteps([
      { town: town(4), color: HERO_COLORS.warrior },
      { town: town(5), color: HERO_COLORS.mage },
      { town: town(3), color: HERO_COLORS.archer },
    ]);
    yield* this.findTufts();
    yield* forgeMob('dragon');
    this.dragon = new MobModel('dragon');
    // Пятно тени под ногами в небе ни к чему
    this.dragon.root.traverse((o) => {
      if (o.name === 'blob') o.visible = false;
    });
    this.dragon.root.scale.setScalar(1.15);
    s.scene.add(this.dragon.root);
    yield;
    for (const cls of ['warrior', 'mage', 'archer'] as const) {
      const h = new HeroModel(cls);
      this.trio.push(h);
      this.walkers.push({ at: h.root.position, hero: true });
      s.scene.add(h.root);
      yield;
    }
    s.walkers.push(...this.walkers);
    // Хозяева лагерей: боссы — всегда, стаи — где пролетает камера
    const near = DETAIL.level >= 2 ? 16 : 9;
    const road = this.road.getSpacedPoints(40);
    for (const c of s.world.camps!) {
      if (!c.boss && !ROUTE.some((p) => Math.hypot(p[0] - c.x, p[2] - c.z) < near)) continue;
      // На самой дороге стае не место — там бегут герои
      if (road.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 5.5)) continue;
      const pack = c.boss || DETAIL.level < 2 ? c.pack.slice(0, 1) : c.pack;
      for (const [i, k] of pack.entries()) {
        yield* forgeMob(k as MobKind);
        const m = new MobModel(k as MobKind);
        const a = (i / pack.length) * Math.PI * 2 + c.x;
        const r = c.boss ? 0 : 2.1;
        m.root.position.set(c.x + Math.cos(a) * r, 0, c.z + Math.sin(a) * r);
        m.root.rotation.y = c.boss ? Math.atan2(-c.x, -c.z) : a + 2;
        this.mobs.push(m);
        s.scene.add(m.root);
        yield;
      }
    }
  }

  /** Участки травы и цветов: издали их не видно, а отрисовок они занимают половину. */
  private tufts: { o: THREE.InstancedMesh; x: number; z: number; r: number }[] = [];
  private tuftT = 0;

  private *findTufts(): Generator<void> {
    for (const o of this.stage.scene.children) {
      const m = o as THREE.InstancedMesh;
      if (!m.isInstancedMesh) continue;
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      if (!m.boundingSphere) m.computeBoundingSphere();
      const s = m.boundingSphere!;
      if (m.geometry.boundingSphere!.radius < 0.9) this.tufts.push({ o: m, x: s.center.x, z: s.center.z, r: s.radius });
      yield;
    }
  }

  private hideFar(dt: number, x: number, z: number) {
    if ((this.tuftT -= dt) > 0) return;
    this.tuftT = 0.25;
    const far = this.far * 0.36;
    for (const t of this.tufts) t.o.visible = Math.hypot(t.x - x, t.z - z) - t.r < far;
  }

  get actors(): THREE.Object3D[] {
    return [...this.mobs, ...this.trio, ...(this.dragon ? [this.dragon] : [])].map((m) => m.root);
  }

  /** Место и направление на карте: x, z, угол хода. */
  spot(): { x: number; z: number; rot: number; k: number } {
    const k = (this.dist / this.length) % 1;
    const p = this.curve.getPointAt(k);
    const d = this.curve.getTangentAt(k);
    return { x: p.x, z: p.z, rot: Math.atan2(d.z, d.x), k };
  }

  update(dt: number, cam: THREE.PerspectiveCamera) {
    this.t += dt;
    this.dist += SPEED * dt * Math.min(1, 0.35 + this.t * 0.3);
    const at = (d: number) => this.curve.getPointAt((((d / this.length) % 1) + 1) % 1);
    const p = at(this.dist);
    // Взгляд — на землю впереди по ходу: чем выше летим, тем дальше
    const a = at(this.dist + 19);
    const b = at(this.dist + 31);
    const l = a.lerp(b, 0.5);
    l.y = 1 + p.y * 0.12;
    // Над морем смотрим на остров, а не в пустую воду
    const out = Math.min(1, Math.max(0, (Math.hypot(p.x, p.z) - 62) / 26));
    l.lerp(V.set(0, -5, 0), out * 0.5);
    if (this.t < dt * 1.5) this.look.copy(l);
    else this.look.lerp(l, 1 - Math.exp(-dt * 1.6));
    cam.position.copy(p);
    cam.position.y += Math.sin(this.t * 0.6) * 0.35;
    this.camY = p.y;
    // Небо едет за камерой — в сцену попадает уже после того, как неподвижное в ней «заморожено»
    if (!this.sky.parent) this.stage.scene.add(this.sky);
    this.sky.position.set(p.x, 0, p.z);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
    // Крен на поворотах, как у птицы
    const d0 = this.curve.getTangentAt((this.dist / this.length) % 1);
    const d1 = V.copy(b).sub(p).setY(0).normalize();
    const turn = d0.x * d1.z - d0.z * d1.x;
    this.bank += (-turn * 0.16 - this.bank) * Math.min(1, dt * 1.2);
    cam.rotateZ(this.bank);

    this.hideFar(dt, p.x, p.z);
    this.fly(dt);
    this.run(dt);
    for (const m of this.mobs) {
      const far = Math.hypot(m.root.position.x - this.look.x, m.root.position.z - this.look.z) > 58;
      sleep(m.root, far);
      if (!far) m.update(dt, { moving: false, windup: false, stun: false, frozen: false, burn: false, slow: false, spawning: false });
    }
  }

  /** Дракон то обгоняет камеру и ведёт её за собой, то отстаёт и пролетает сбоку. */
  private fly(dt: number) {
    const g = this.dragon;
    if (!g) return;
    const w = this.t * 0.16;
    const lead = 31 + Math.sin(w) * 9;
    const side = Math.cos(w * 1.7) * 10;
    const k = (((this.dist + lead) / this.length) % 1 + 1) % 1;
    const p = this.curve.getPointAt(k);
    const d = this.curve.getTangentAt(k);
    const n = V.set(-d.z, 0, d.x).normalize();
    const to = p.addScaledVector(n, side);
    // Чуть ниже камеры — целиком в кадре, но выше деревьев и башен
    to.y = Math.max(4.6, this.camY - lead * 0.17 - 2.2) + Math.sin(this.t * 0.5) * 0.6;
    const from = g.root.position;
    if (from.lengthSq() < 0.01) from.copy(to);
    const vx = to.x - from.x;
    const vz = to.z - from.z;
    from.copy(to);
    if (Math.hypot(vx, vz) > dt * 1.5) {
      const want = Math.atan2(vx, vz);
      let da = want - g.root.rotation.y;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      g.root.rotation.y += da * Math.min(1, dt * 3);
      g.root.rotation.z += (-da * 0.9 - g.root.rotation.z) * Math.min(1, dt * 2);
    }
    g.update(dt, { moving: false, windup: false, stun: false, frozen: false, burn: false, slow: false, spawning: false, skill: 'F' });
  }

  /** Трое героев бегут по дороге; убежали — ждут следующего круга за воротами. */
  private run(dt: number) {
    const lap = this.dist % this.length;
    // Выходят из зелёных ворот, когда камера подлетает к городу
    const d = (lap - 34) * 0.92;
    this.trio.forEach((h, i) => {
      const s = d - Math.abs(i - 1) * 1.5;
      const on = s > 0 && s < this.roadLen;
      sleep(h.root, !on);
      if (!on) return;
      const p = this.road.getPointAt(s / this.roadLen);
      const t = this.road.getTangentAt(s / this.roadLen);
      h.root.position.set(p.x - t.z * (i - 1) * 1.15, 0, p.z + t.x * (i - 1) * 1.15);
      h.root.rotation.y = Math.atan2(t.x, t.z);
      h.update(dt, { speed: 1, dead: false, stun: false, frozen: false, whirl: false, dash: false, invuln: false, buff: false });
    });
  }

  dispose() {
    this.stage.walkers.length = 0;
    this.sky.removeFromParent();
    this.sky.geometry.dispose();
    (this.sky.material as THREE.MeshBasicMaterial).map?.dispose();
    (this.sky.material as THREE.Material).dispose();
    for (const m of [...this.mobs, ...this.trio, ...(this.dragon ? [this.dragon] : [])]) {
      m.root.removeFromParent();
      m.dispose();
    }
    this.mobs = [];
    this.trio = [];
    this.dragon = null;
  }
}
