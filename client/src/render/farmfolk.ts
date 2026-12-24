import * as THREE from 'three';
import { G, blobShadow, part } from './toon';
import { boardTex, clothTex, thatchTex, woodTex } from './textures';
import { bake, releaseBaked } from './bake';
import { INF_K, apron, fistOn, infantry, type Rig } from './soldiers';
import { fine } from './details';

/**
 * Жители хуторов открытого мира: крестьяне за работой (мотыга в огороде, вёдра от колодца, топор у колоды)
 * и куры во дворе. Каждый — один склеенный меш со скелетом; координаты — в системе хутора.
 */

const IRON = 0x5a5f66;
const smooth = (x: number) => x * x * (3 - 2 * x);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Чем занят крестьянин: мотыжит грядки, носит воду от колодца к огороду или колет дрова. */
/** Где на древке вторая рука (от первой, вдоль древка). */
const GRIP2 = -0.2;
const P = new THREE.Vector3();
const Q = new THREE.Vector3();
const E = new THREE.Vector3();
const N = new THREE.Vector3();
const R = new THREE.Quaternion();

export type PeasantJob = 'hoe' | 'water' | 'chop';

const TUNICS = [0xb8a47a, 0x8a6a48, 0x6a7a8a, 0x9a5a3a, 0x7a8a5a];

export class PeasantModel {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private rig: Rig;
  private tool = new THREE.Group();
  private t = Math.random() * 20;
  /** Носильщик воды: от колодца (a) к огороду (b) и обратно. */
  private path: { ax: number; az: number; bx: number; bz: number } | null = null;
  private walk = 0;
  private leg = 0;
  private stage = 0;
  private stageT = 0;

  constructor(
    readonly job: PeasantJob,
    v: number,
    path?: [number, number, number, number],
  ) {
    const B = this.body;
    const tunic = TUNICS[Math.floor(v * 37) % TUNICS.length];
    const bend: [number, number] = job === 'water' ? [-0.15, -0.2] : [-0.6, -0.6];
    const r = infantry(B, { tunic, sleeve: 0xd8ccb0, legs: 0x5a4a38, boots: 0x4a3422, bend, v, hold: job === 'water' ? [0, 0.014] : [0.03, 0.03], skirt: tunic });
    this.rig = r;
    const cloth = clothTex();
    // Фартук и закатанные рукава
    r.torso.add(part(apron('farm', 0.2, 0.3, -0.24), 0xd8c8a0, { map: cloth, side: THREE.DoubleSide, outline: false }));
    // Голова: соломенная шляпа или платок
    if (v < 0.55) {
      const hat = new THREE.Group();
      hat.position.y = 0.3;
      hat.rotation.x = -0.1;
      hat.add(part(G.cyl(0.72, 0.74, 0.04, 20), 0xd8b860, { map: thatchTex(), outline: false }));
      hat.add(part(G.cone(0.42, 0.42, 16), 0xd0b058, { pos: [0, 0.22, 0], map: thatchTex(), outline: false }));
      hat.add(part(G.cyl(0.4, 0.42, 0.07, 16), 0x8a3a2a, { pos: [0, 0.06, 0], outline: false }));
      r.head.add(hat);
    } else {
      r.head.add(part(G.halfSphere(0.43), 0xc84a3a, { pos: [0, 0.06, -0.02], scale: [1, 1.05, 1.05], map: cloth, outline: false }));
      r.head.add(part(G.cone(0.12, 0.3, 6), 0xc84a3a, { pos: [0, -0.05, -0.42], rot: [-2.2, 0, 0], map: cloth, outline: false }));
    }
    // Инструмент в правой руке: древко вдоль +z «инструмента», рабочая часть — к −y
    const T = this.tool;
    if (job === 'hoe') {
      T.add(part(G.cyl(0.026, 0.03, 1.45, 6), 0x9a7a4a, { pos: [0, 0, 0.42], rot: [Math.PI / 2, 0, 0], map: woodTex(), outline: false }));
      T.add(part(G.box(0.2, 0.2, 0.025), IRON, { pos: [0, -0.09, 1.13], rot: [-0.25, 0, 0], metal: 0.7, outline: false }));
      T.add(part(G.cyl(0.035, 0.035, 0.08, 6), IRON, { pos: [0, -0.01, 1.12], metal: 0.7, outline: false }));
      T.rotation.x = 2.0;
    } else if (job === 'chop') {
      T.add(part(G.cyl(0.024, 0.03, 0.9, 6), 0x9a7a4a, { pos: [0, 0, 0.22], rot: [Math.PI / 2, 0, 0], map: woodTex(), outline: false }));
      const head = new THREE.Group();
      head.add(part(G.box(0.07, 0.1, 0.12), IRON, { pos: [0, 0, 0], metal: 0.75, outline: false }));
      head.add(part(G.box(0.04, 0.2, 0.15), 0x9aa2aa, { pos: [0, -0.12, 0], metal: 0.85, outline: false }));
      head.position.set(0, 0, 0.62);
      T.add(head);
      T.rotation.x = 2.1;
    } else {
      // Деревянное ведро на дужке
      T.add(part(G.cyl(0.15, 0.12, 0.26, 12), 0x8a6a3a, { pos: [0, -0.26, 0.02], map: boardTex(), outline: false }));
      for (const y of [-0.18, -0.34]) T.add(part(G.torus(y > -0.2 ? 0.148 : 0.128, 0.012, Math.PI * 2, 4, 14), IRON, { pos: [0, y, 0.02], rot: [Math.PI / 2, 0, 0], metal: 0.6, outline: false }));
      T.add(part(G.torus(0.15, 0.01, Math.PI, 4, 10), IRON, { pos: [0, -0.13, 0.02], rot: [0, Math.PI / 2, 0], metal: 0.6, outline: false }));
      T.add(part(G.cyl(0.135, 0.135, 0.01, 12), 0x4a7a9a, { pos: [0, -0.15, 0.02], outline: false }));
      T.userData.anim = true;
    }
    if (fine()) T.add(fistOn(job === 'water' ? 0.014 : 0.03, r.skin, false, [Math.PI / 2, 0, 0], job === 'water' ? [0, 0.02, 0.02] : [0, 0, 0]));
    if (fine() && job !== 'water') T.add(fistOn(0.03, r.skin, true, [Math.PI / 2, 0, 0], [0, 0, GRIP2]));
    r.handR.add(T);
    if (path) {
      this.path = { ax: path[0], az: path[1], bx: path[2], bz: path[3] };
      this.root.position.set(path[0], 0, path[1]);
    }
    B.scale.setScalar(INF_K);
    this.root.add(B);
    bake(B);
    this.root.add(blobShadow(0.8));
    this.update(0);
  }

  update(dt: number) {
    this.t += dt;
    const r = this.rig;
    if (this.job === 'water') return this.updateWater(dt);
    const chop = this.job === 'chop';
    // Удары сериями, между сериями — передышка: выпрямился, огляделся
    const cyc = chop ? 2.3 : 1.9;
    const n = chop ? 3 : 4;
    const total = cyc * n + 3.2;
    const u = this.t % total;
    let th: number, lean: number, look = 0;
    if (u < cyc * n) {
      const s = (u % cyc) / cyc;
      const top = chop ? 2.85 : 2.35;
      const low = chop ? 0.7 : 0.45;
      const rest = chop ? 0.65 : 0.55;
      if (s < 0.42) {
        const k = smooth(s / 0.42);
        th = lerp(rest, top, k);
        lean = lerp(chop ? 0.25 : 0.45, chop ? -0.05 : 0.1, k);
      } else if (s < 0.5) {
        const k = (s - 0.42) / 0.08;
        th = lerp(top, low, k * k);
        lean = lerp(chop ? -0.05 : 0.1, chop ? 0.35 : 0.52, k);
      } else if (s < 0.75) {
        const k = smooth((s - 0.5) / 0.25);
        th = lerp(low, chop ? low : 0.32, k);
        lean = chop ? 0.35 : lerp(0.52, 0.45, k);
      } else {
        const k = smooth((s - 0.75) / 0.25);
        th = lerp(chop ? low : 0.32, rest, k);
        lean = lerp(chop ? 0.35 : 0.45, chop ? 0.25 : 0.45, k);
      }
    } else {
      const k = (u - cyc * n) / 3.2;
      const e = Math.min(1, k * 4, (1 - k) * 4);
      th = lerp(chop ? 0.65 : 0.55, 0.25, e);
      lean = lerp(chop ? 0.25 : 0.45, -0.04, e);
      look = Math.sin(k * Math.PI * 2) * 0.6 * e;
    }
    r.torso.rotation.x = lean;
    r.torso.rotation.y = look * 0.25;
    r.head.rotation.y = look;
    r.head.rotation.x = -lean * 0.4;
    // Руки — дети корпуса: наклон вперёд уводит их назад, поэтому угол к вертикали задаём с поправкой на наклон
    r.armR.rotation.x = -(th + lean);
    r.armR.rotation.z = -0.42;
    this.leftToShaft();
    // Ноги чуть расставлены, вес на них
    r.legs[0].rotation.x = -0.18;
    r.legs[1].rotation.x = 0.12;
    this.body.position.y = -Math.max(0, lean) * 0.05;
  }

  /** Левая рука держит древко ближе к концу: локоть и плечо подбираются под точку хвата. */
  private leftToShaft() {
    const r = this.rig;
    for (const o of [r.armR, r.elbowR, r.handR, this.tool]) o.updateMatrix();
    P.set(0, 0, GRIP2).applyMatrix4(this.tool.matrix).applyMatrix4(r.handR.matrix).applyMatrix4(r.elbowR.matrix).applyMatrix4(r.armR.matrix).sub(r.armL.position);
    const up = 0.32, fore = 0.38;
    const d = Math.min(up + fore - 0.005, Math.max(0.12, P.length()));
    const b = Math.acos(Math.min(1, Math.max(-1, (d * d - up * up - fore * fore) / (2 * up * fore))));
    r.elbowL.rotation.set(-b, 0, 0);
    Q.set(0, -up - fore * Math.cos(b), fore * Math.sin(b)).normalize();
    r.armL.quaternion.setFromUnitVectors(Q, P.normalize());
    // Локоть — наружу и вниз, а не сквозь грудь
    Q.set(0, -1, 0).applyQuaternion(r.armL.quaternion).addScaledVector(P, -Q.dot(P)).normalize();
    E.set(-1, -0.7, -0.2).addScaledVector(P, -E.dot(P)).normalize();
    const turn = Math.atan2(N.crossVectors(Q, E).dot(P), Q.dot(E));
    r.armL.quaternion.premultiply(R.setFromAxisAngle(P, turn));
  }

  /** Вёдра: идёт к огороду, поливает, возвращается к колодцу, набирает воду. */
  private updateWater(dt: number) {
    const r = this.rig;
    const p = this.path;
    if (!p) return;
    this.stageT += dt;
    const go = (tx: number, tz: number, next: number) => {
      const dx = tx - this.root.position.x;
      const dz = tz - this.root.position.z;
      const d = Math.hypot(dx, dz);
      const sp = 0.95;
      if (d < 0.05) {
        this.stage = next;
        this.stageT = 0;
        return;
      }
      const st = Math.min(d, sp * dt);
      this.root.position.x += (dx / d) * st;
      this.root.position.z += (dz / d) * st;
      const want = Math.atan2(dx, dz);
      let da = want - this.root.rotation.y;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      this.root.rotation.y += da * Math.min(1, dt * 6);
      this.walk = Math.min(1, this.walk + dt * 4);
    };
    let pour = 0;
    let draw = 0;
    if (this.stage === 0) go(p.bx, p.bz, 1);
    else if (this.stage === 1) {
      // Поливает грядки: ведро наклоняется
      pour = Math.min(1, this.stageT * 2, (2.6 - this.stageT) * 2);
      this.walk = Math.max(0, this.walk - dt * 4);
      if (this.stageT > 2.6) (this.stage = 2), (this.stageT = 0);
    } else if (this.stage === 2) go(p.ax, p.az, 3);
    else {
      // У колодца: тянет ворот, набирая воду
      draw = Math.min(1, this.stageT * 3, (3 - this.stageT) * 3);
      this.walk = Math.max(0, this.walk - dt * 4);
      if (this.stageT > 3) (this.stage = 0), (this.stageT = 0);
    }
    // Ведро к огороду полное — плечо тянет вниз
    const w = this.walk;
    if (w > 0) this.leg += dt * 7.5 * w;
    const sw = Math.sin(this.leg) * w;
    const lean = 0.04 + pour * 0.15 + draw * 0.1;
    r.torso.rotation.x = lean;
    r.legs[0].rotation.x = sw * 0.5;
    r.legs[1].rotation.x = -sw * 0.5;
    r.armL.rotation.x = -lean - sw * 0.35 * (1 - draw) - draw * (1.0 + Math.sin(this.stageT * 5) * 0.35);
    r.armL.rotation.z = 0.08;
    r.armR.rotation.x = -lean + sw * 0.12 - pour * 1.1 - draw * (1.0 - Math.sin(this.stageT * 5) * 0.35);
    r.armR.rotation.z = -0.14 + pour * 0.1;
    // Ведро висит отвесно, пока рука движется; при поливе наклоняется
    this.tool.rotation.x = -r.armR.rotation.x - r.torso.rotation.x + 0.2 - pour * 0.5;
    this.tool.rotation.z = pour * 1.1;

    r.torso.rotation.z = (this.stage === 0 ? 0.05 : 0) * w;
    r.head.rotation.x = pour * 0.3;
    r.head.rotation.y = 0;
    this.body.position.y = Math.abs(Math.cos(this.leg)) * 0.03 * w;
  }

  dispose() {
    this.root.removeFromParent();
    releaseBaked(this.root);
  }
}

const HENS = [0xf2eee2, 0xa8643a, 0x3a3230, 0xc8904a];

/** Курица: клюёт, переступает, перебегает к новому месту в пределах двора. */
export class ChickenModel {
  readonly root = new THREE.Group();
  private head = new THREE.Group();
  private legs: THREE.Group[] = [];
  private tx = 0;
  private tz = 0;
  private wait = Math.random() * 2;
  private peck = 0;
  private step = 0;

  constructor(
    private cx: number,
    private cz: number,
    private range: number,
    v: number,
  ) {
    const B = new THREE.Group();
    const c = HENS[Math.floor(v * 41) % HENS.length];
    const body = new THREE.Group();
    body.position.y = 0.26;
    body.add(part(G.sphere(0.15, 10, 8), c, { scale: [0.85, 0.85, 1.15], outline: false }));
    body.add(part(G.cone(0.09, 0.2, 6), c, { pos: [0, 0.09, -0.17], rot: [-0.9, 0, 0], scale: [0.55, 1, 1], outline: false }));
    if (fine()) for (const s of [-1, 1]) body.add(part(G.sphere(0.08, 8, 6), c === HENS[0] ? 0xe2dccc : c, { pos: [s * 0.11, 0.01, -0.01], scale: [0.35, 0.8, 1.3], outline: false }));
    B.add(body);
    for (const s of [-1, 1]) {
      const leg = new THREE.Group();
      leg.userData.anim = true;
      leg.position.set(s * 0.05, 0.17, 0);
      leg.add(part(G.cyl(0.012, 0.012, 0.15, 4), 0xe0a030, { pos: [0, -0.08, 0], outline: false }));
      leg.add(part(G.box(0.06, 0.01, 0.07), 0xe0a030, { pos: [0, -0.16, 0.02], outline: false }));
      B.add(leg);
      this.legs.push(leg);
    }
    const H = this.head;
    H.userData.anim = true;
    H.position.set(0, 0.36, 0.11);
    H.add(part(G.cyl(0.045, 0.06, 0.14, 7), c, { pos: [0, 0.03, 0.01], rot: [0.35, 0, 0], outline: false }));
    H.add(part(G.sphere(0.06, 8, 6), c, { pos: [0, 0.11, 0.03], outline: false }));
    H.add(part(G.cone(0.022, 0.06, 4), 0xe0a030, { pos: [0, 0.1, 0.11], rot: [Math.PI / 2, 0, 0], outline: false }));
    H.add(part(G.box(0.02, 0.06, 0.08), 0xd8302a, { pos: [0, 0.18, 0.02], outline: false }));
    H.add(part(G.sphere(0.022, 5, 4), 0xd8302a, { pos: [0, 0.06, 0.09], scale: [0.7, 1.2, 0.7], outline: false }));
    B.add(H);
    this.root.add(B);
    bake(B);
    this.root.position.set(cx + (Math.random() - 0.5) * range, 0, cz + (Math.random() - 0.5) * range);
    this.root.rotation.y = Math.random() * 6.28;
    this.tx = this.root.position.x;
    this.tz = this.root.position.z;
  }

  update(dt: number) {
    const p = this.root.position;
    const dx = this.tx - p.x;
    const dz = this.tz - p.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.04) {
      // Семенит к новому месту
      const st = Math.min(d, dt * 0.9);
      p.x += (dx / d) * st;
      p.z += (dz / d) * st;
      let da = Math.atan2(dx, dz) - this.root.rotation.y;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      this.root.rotation.y += da * Math.min(1, dt * 10);
      this.step += dt * 22;
      this.legs[0].rotation.x = Math.sin(this.step) * 0.6;
      this.legs[1].rotation.x = -Math.sin(this.step) * 0.6;
      this.head.rotation.x = Math.sin(this.step * 0.5) * 0.15;
      return;
    }
    this.legs[0].rotation.x = this.legs[1].rotation.x = 0;
    this.wait -= dt;
    this.peck += dt;
    // Клюёт: резкий кивок раз в ~0,7 с
    const k = this.peck % 0.7;
    this.head.rotation.x = k < 0.18 ? Math.sin((k / 0.18) * Math.PI) * 1.2 : 0;
    if (this.wait < 0) {
      this.wait = 1.5 + Math.random() * 3.5;
      const a = Math.random() * Math.PI * 2;
      const rr = Math.sqrt(Math.random()) * this.range;
      this.tx = this.cx + Math.cos(a) * rr;
      this.tz = this.cz + Math.sin(a) * rr;
    }
  }

  dispose() {
    this.root.removeFromParent();
    releaseBaked(this.root);
  }
}

/** Дым из печных труб всех хуторов — одна отрисовка: клубы поднимаются, растут и тают. */
export class ChimneySmoke {
  readonly mesh: THREE.InstancedMesh;
  private tops: THREE.Vector3[];
  private t = 0;
  private readonly per = 6;
  private dummy = new THREE.Object3D();

  constructor(tops: THREE.Vector3[]) {
    this.tops = tops;
    const mat = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 1, transparent: true, opacity: 0.32, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.3, 1), mat, Math.max(1, tops.length * this.per));
    this.mesh.count = tops.length * this.per;
    this.mesh.frustumCulled = false;
    this.mesh.userData.dynamic = true;
    this.update(0);
  }

  update(dt: number) {
    this.t += dt;
    const d = this.dummy;
    for (let i = 0; i < this.tops.length; i++) {
      const top = this.tops[i];
      for (let k = 0; k < this.per; k++) {
        // Клуб живёт 5 с: поднимается на 3 м, сносится ветром, растёт, к концу сжимается в ничто
        const life = ((this.t * 0.2 + k / this.per + i * 0.137) % 1 + 1) % 1;
        const s = Math.sin(life * Math.PI) * (0.25 + life * 0.85);
        d.position.set(top.x + life * 0.9 + Math.sin(life * 6 + i) * 0.12, top.y - 0.3 + life * 2.6, top.z + life * 0.4);
        d.rotation.set(life * 2 + k, life * 3, 0);
        d.scale.setScalar(Math.max(0.001, s));
        d.updateMatrix();
        this.mesh.setMatrixAt(i * this.per + k, d.matrix);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
