/**
 * Спутник купца — золотая свинка-копилка. Тело — одна литая форма (лепка), на спине прорезь, откуда в бою и на бегу выскакивают
 * монеты; эмалевая попона с монетной бахромой, рубиновые глаза, хвост пружинкой. Бегает сама: семенит, на полном ходу скачет,
 * в покое роется пятачком в земле и изредка встряхивается так, что внутри звенит.
 */
import * as THREE from 'three';
import { G, blobShadow, natural, part, toon } from './toon';
import { DETAIL, seg } from './detail';
import { bake } from './bake';
import { limb } from './anatomy';
import { tube } from './forge';
import { fine } from './details';
import { metalTex, softTex } from './textures';
import { memo } from './pace';
import { both, sculpt, type Clay } from './sculpt';
import { coin } from './trader';
import { Heel, bone, damp, disposeSprites, halo, ss, wrap, type Companion, type CompanionInput } from './companions';

const GOLD = 0xffc03a;
const DEEP = 0xb9761c;
const ENAMEL = 0xb02a58;
const K = 1.3;
/** Ноги: длина от бедра до земли. */
const LEG = 0.15;
const forms = new Map<string, THREE.BufferGeometry>();
const form = (key: string, make: () => THREE.BufferGeometry) => memo(forms, `${DETAIL.level}|${key}`, make);

/** Полированное золото: во впадинах и снизу темнее и теплее. */
const gild = (c: THREE.Color, _x: number, y: number, _z: number, _n: THREE.Vector3, open: number) => {
  c.lerp(_c.setHex(DEEP), Math.min(0.9, 0.8 * (1 - open) + 0.28 * ss(-0.02, -0.17, y)));
};
const _c = new THREE.Color();

const bodyGeo = () =>
  sculpt('goldpig|body', () => {
    const c: Clay[] = [
      { a: [0, 0, 0], s: [0.19, 0.18, 0.23] },
      { a: [0, 0.012, -0.11], s: [0.172, 0.172, 0.14], k: 0.06 },
      { a: [0, 0.03, 0.14], s: [0.15, 0.15, 0.12], k: 0.06 },
      { a: [0, -0.05, 0.03], s: [0.16, 0.15, 0.18], k: 0.05 },
      // Ложбинка между окороками
      { a: [0, -0.02, -0.262], b: [0, -0.16, -0.17], r: 0.012, cut: true, k: 0.03 },
    ];
    c.push(...both([{ a: [0.085, -0.06, -0.13], s: [0.075, 0.1, 0.085], k: 0.04 }]), ...both([{ a: [0.08, -0.07, 0.11], s: [0.062, 0.085, 0.066], k: 0.04 }]));
    return c;
  }, { cell: 0.0125, col: GOLD, paint: gild, ao: 0.5, uv: 3 });

const headGeo = () =>
  sculpt('goldpig|head', () => {
    const c: Clay[] = [
      { a: [0, 0, 0], s: [0.13, 0.122, 0.118] },
      { a: [0, -0.02, 0.09], b: [0, -0.026, 0.155], r: 0.068, r2: 0.058, k: 0.04 },
      // Пятачок диском
      { a: [0, -0.024, 0.163], b: [0, -0.024, 0.178], r: 0.05, r2: 0.066, k: 0.01 },
      { a: [0, -0.024, 0.305], s: [0.2, 0.2, 0.1], cut: true, k: 0.007 },
      { a: [0, -0.085, 0.06], s: [0.075, 0.045, 0.07], k: 0.035 },
      { a: [0, 0.02, 0.118], b: [0, 0.012, 0.145], r: 0.004, cut: true, k: 0.01 },
    ];
    c.push(...both([{ a: [0.07, -0.035, 0.065], s: [0.055, 0.05, 0.052], k: 0.03 }]), ...both([{ a: [0.045, 0.078, 0.082], b: [0.09, 0.07, 0.058], r: 0.011, k: 0.03 }]));
    // Улыбка и ноздри
    c.push(...both([{ a: [0.0, -0.078, 0.142], b: [0.062, -0.058, 0.105], r: 0.0075, cut: true, k: 0.008 }]), ...both([{ a: [0.023, -0.022, 0.21], s: [0.0105, 0.019, 0.045], cut: true, k: 0.004 }]));
    return c;
  }, { cell: 0.0082, col: GOLD, paint: (c, x, y, z, n, open) => (gild(c, x, y, z, n, open), z > 0.17 && c.lerp(_c.setHex(0xf0907a), 0.35)), ao: 0.75, uv: 3 });

/** Ухо: широкий лист с приподнятыми краями, кончик загнут вперёд; внутри розоватое золото. */
const earGeo = () =>
  form('ear', () => {
    const nu = seg(10), nv = seg(14);
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    const a = natural(new THREE.Color(GOLD)), b = natural(new THREE.Color(0xe08a74));
    let y = 0, z = 0;
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      const w = 0.076 * Math.pow(Math.sin(Math.PI * Math.min(0.999, 0.24 + 0.76 * v)), 0.85) * (1 - 0.2 * v) + 0.002;
      const th = 2.1 * ss(0.4, 1, v);
      if (j) {
        y += (Math.cos(th) * 0.145) / nv;
        z += (Math.sin(th) * 0.145) / nv;
      }
      for (let i = 0; i <= nu; i++) {
        const u = (i / nu) * 2 - 1;
        const dish = 0.026 * u * u * (1 - v * 0.6);
        pos.push(u * w, y + Math.sin(th) * dish * -1, z + Math.cos(th) * dish);
        const c = a.clone().lerp(b, 0.85 * (1 - ss(0.55, 0.8, Math.abs(u))) * ss(0, 0.15, v) * (1 - ss(0.8, 0.95, v)));
        col.push(c.r, c.g, c.b);
      }
    }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const p = j * (nu + 1) + i, q = p + nu + 1;
        idx.push(p, p + 1, q, q, p + 1, q + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });

const legGeo = () =>
  sculpt('goldpig|leg', () => [
    { a: [0, 0.02, 0], b: [0, -0.06, 0], r: 0.056, r2: 0.043 },
    { a: [0, -0.06, 0], b: [0, -0.115, 0], r: 0.043, r2: 0.033, k: 0.02 },
  ], { cell: 0.0115, col: GOLD, ao: 0.3, uv: 3 });

/** Попона на спине: эмаль с золотой каймой, ромбами и волнистым нижним краем. */
const SADDLE = 1.32;
const saddleAt = (u: number, v: number, off = 0): [number, number, number] => {
  const a = u * SADDLE;
  const z = -0.1 + v * 0.17;
  const R = (z > 0 ? 0.187 * Math.sqrt(1 - (z / 0.25) ** 2) : 0.187 - 0.012 * (z / 0.11) ** 2) + 0.0075 + off;
  return [Math.sin(a) * R * 1.025, Math.cos(a) * R * 0.965 + 0.004, z];
};
const saddleGeo = () =>
  form('saddle', () => {
    // Границы цветов идут по линиям сетки: у каждой клетки свои вершины, край эмали чёткий
    const split = (marks: number[], step: number) => marks.flatMap((m, i) => {
      if (!i) return [m];
      const n = Math.max(1, Math.round((m - marks[i - 1]) / step));
      return Array.from({ length: n }, (_, k) => marks[i - 1] + ((m - marks[i - 1]) * (k + 1)) / n);
    });
    const us = split([-1, -0.94, -0.34, -0.28, 0.28, 0.34, 0.94, 1], 2 / seg(24)), vs = split([0, 0.09, 0.91, 1], 1 / seg(7));
    const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
    const [E0, Au, T] = [ENAMEL, 0xffd060, 0x12807e].map((c) => natural(new THREE.Color(c)));
    const P = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
    for (let j = 0; j + 1 < vs.length; j++)
      for (let i = 0; i + 1 < us.length; i++) {
        const u = (us[i] + us[i + 1]) / 2, v = (vs[j] + vs[j + 1]) / 2;
        const c = v < 0.09 || v > 0.91 || Math.abs(u) > 0.94 || (Math.abs(u) > 0.28 && Math.abs(u) < 0.34) ? Au : Math.abs(u) < 0.28 ? T : E0;
        const q = pos.length / 3;
        for (const [a, b] of [[us[i], vs[j]], [us[i + 1], vs[j]], [us[i], vs[j + 1]], [us[i + 1], vs[j + 1]]]) {
          P.set(...saddleAt(a, b));
          A.set(...saddleAt(a + 0.01, b)).sub(P);
          B.set(...saddleAt(a, b + 0.01)).sub(P);
          A.crossVectors(B, A).normalize();
          pos.push(P.x, P.y, P.z);
          nor.push(A.x, A.y, A.z);
          col.push(c.r, c.g, c.b);
        }
        idx.push(q, q + 2, q + 1, q + 2, q + 3, q + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return g;
  });

interface Leg { hip: THREE.Group; hoof: THREE.Group; front: boolean; side: number }
interface Flip { o: THREE.Object3D; t: number; vx: number; vy: number; vz: number; r: number }

export class GoldPig implements Companion {
  readonly group = new THREE.Group();
  readonly icon = { rot: [0.16, 0.72, 0] as [number, number, number], c: [0.02, 0.33, 0.06] as [number, number, number], r: 0.44 };
  private h = new Heel();
  private rig = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private ears: THREE.Group[] = [];
  private tail = new THREE.Group();
  private legs: Leg[] = [];
  private slotCoin = new THREE.Group();
  private flips: Flip[] = [];
  private shine: THREE.Sprite;
  private glints: { s: THREE.Sprite; t: number; x: number; y: number; z: number }[] = [];
  private t = Math.random() * 10;
  private phase = 0;
  private lie = 0;
  private dig = 0;
  private digT = 3;
  private shakeT = 9;
  private shakeIn = 4;
  private hop = 0;
  private lastCast = 9;
  private look = 0;
  private coinV = 0;
  private coinY = 0;

  constructor() {
    const g = this.group;
    g.add(blobShadow(0.72), this.rig);
    const met = fine() ? metalTex() : undefined;
    const AU = { metal: 0.82, rough: 0.24, map: met, outline: false } as const;
    const B = this.body;
    B.userData.anim = true;
    this.rig.add(B);
    this.rig.scale.setScalar(K);
    B.add(part(bodyGeo(), 0xffffff, { ...AU, map: undefined, vertexColors: true }));

    // ---- Попона, ободья, монетная бахрома
    B.add(part(saddleGeo(), 0xffffff, { vertexColors: true, metal: 0.25, rough: 0.16, outline: false, side: THREE.DoubleSide }));
    for (const v of [0, 1]) B.add(part(tube(`pigRim${v}`, Array.from({ length: 13 }, (_, i) => saddleAt((i / 12) * 2 - 1, v, 0.002)), 0.0062, 0.0062, 6, 40), 0xffe08a, AU));
    for (const s of [-1, 1]) {
      B.add(part(tube(`pigHem${s}`, Array.from({ length: 7 }, (_, i) => saddleAt(s, i / 6, 0.002)), 0.0062, 0.0062, 6, 14), 0xffe08a, AU));
      const n = fine() ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const c = coin(0.019, 0xffd257, false);
        c.position.set(...saddleAt(s * 1.06, (i + 0.5) / n, 0.01));
        c.rotation.set(0, (s * Math.PI) / 2, 0);
        B.add(c);
      }
      // Знак торговца на боку
      const m = coin(0.047, 0xffcf52, true);
      const [x, y, z] = saddleAt(s * 0.63, 0.5, 0.008);
      m.position.set(x, y, z);
      m.rotation.set(0, (s * Math.PI) / 2, 0);
      const t = new THREE.Group();
      t.position.copy(m.position);
      m.position.set(0, 0, 0);
      t.rotation.z = s * (Math.PI / 2 - SADDLE * 0.63);
      t.add(m);
      B.add(t);
    }
    // Бусы между завитками у шеи и у хвоста
    for (const [z, R] of [[0.112, 0.178], [-0.16, 0.172]] as const) {
      const n = fine() ? 30 : 16;
      const beads: THREE.BufferGeometry[] = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        beads.push(G.sphere(0.0075, 6, 5).clone().translate(Math.sin(a) * R, Math.cos(a) * R + 0.006, z));
      }
      for (const b of beads) B.add(part(b, 0xffe9a8, AU));
    }

    // ---- Прорезь: золотая рамка, тёмная щель, из неё выглядывает монета
    const S = new THREE.Group();
    S.position.set(0, 0.197, -0.012);
    S.add(part(G.capsule(0.019, 0.085), 0xffe08a, { ...AU, rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.55] }));
    S.add(part(G.box(0.0125, 0.012, 0.09), 0x1a0c04, { pos: [0, 0.0068, 0], outline: false }));
    B.add(S);
    this.slotCoin.userData.anim = true;
    this.slotCoin.position.set(0, 0.197, -0.012);
    const c0 = coin(0.036, 0xffd257, fine());
    c0.rotation.y = Math.PI / 2;
    this.slotCoin.add(c0);
    B.add(this.slotCoin);

    // ---- Голова
    const H = this.head;
    H.userData.anim = true;
    H.position.set(0, 0.075, 0.245);
    H.add(part(headGeo(), 0xffffff, { ...AU, map: undefined, vertexColors: true }));
    for (const s of [-1, 1]) {
      // Рубины в золотой оправе, блик и веко
      const e = new THREE.Group();
      e.position.set(s * 0.067, 0.03, 0.107);
      e.rotation.set(-0.12, s * 0.58, 0);
      e.add(part(G.torus(0.026, 0.0058, Math.PI * 2, 6, 18), 0xffe08a, AU));
      e.add(part(G.sphere(0.0255, 16, 12), 0xc4103a, { scale: [1, 1, 0.75], rough: 0.05, metal: 0.1, outline: false }));
      e.add(part(G.sphere(0.0135, 12, 8), 0x2a0410, { pos: [0, 0, 0.0115], scale: [1, 1, 0.66], rough: 0.06, outline: false }));
      e.add(part(G.halfSphere(0.0278), GOLD, { ...AU, pos: [0, 0.0015, -0.001], rot: [-0.42, 0, -s * 0.2], scale: [1, 1, 0.95] }));
      const gl = new THREE.Mesh(G.sphere(0.0056, 6, 5), toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.9 }));
      gl.position.set(-0.0075, 0.006, 0.0195);
      e.add(gl);
      const gl2 = new THREE.Mesh(G.sphere(0.003, 5, 4), toon(0xff8aa4, { emissive: 0xff5a80, emissiveIntensity: 0.9 }));
      gl2.position.set(0.0085, -0.009, 0.0165);
      e.add(gl2);
      H.add(e);
      for (let i = 0; i < 2; i++) H.add(part(G.sphere(0.021 - i * 0.004, 8, 6), 0xf0886a, { pos: [s * (0.1 + i * 0.004), -0.03, 0.082], scale: [0.35, 0.6, 0.75], rot: [0, s * 0.5, 0], rough: 0.3, metal: 0.3, outline: false }));
      const ear = bone(H, s * 0.07, 0.088, 0.012);
      ear.add(part(earGeo(), 0xffffff, { ...AU, map: undefined, vertexColors: true, side: THREE.DoubleSide, rot: [-0.25, s * 0.45, -s * 0.55] }));
      this.ears.push(ear);
    }
    B.add(H);
    // Ошейник: эмалевый обруч и бубенец под подбородком
    const ring = new THREE.Group();
    ring.position.set(0, 0.052, 0.19);
    ring.rotation.x = -0.18;
    ring.add(part(G.torus(0.143, 0.0165, Math.PI * 2, 8, 30), 0x1f8f8c, { rough: 0.2, metal: 0.3, scale: [1, 0.97, 1.25], outline: false }));
    for (const z of [-0.019, 0.019]) ring.add(part(G.torus(0.145, 0.006, Math.PI * 2, 6, 30), 0xffe08a, { ...AU, pos: [0, 0, z], scale: [1, 0.97, 1] }));
    ring.add(part(G.sphere(0.03, 12, 9), 0xffd257, { ...AU, pos: [0, -0.166, 0.018] }), part(G.torus(0.03, 0.0045, Math.PI * 2, 5, 16), 0xffe9a8, { ...AU, pos: [0, -0.166, 0.018], rot: [Math.PI / 2, 0, 0] }), part(G.box(0.006, 0.022, 0.012), 0x3a1c08, { pos: [0, -0.186, 0.036], outline: false }));
    B.add(ring);

    // ---- Хвост пружинкой
    this.tail.userData.anim = true;
    this.tail.position.set(0, 0.055, -0.238);
    const coil: [number, number, number][] = [];
    for (let i = 0; i <= 26; i++) {
      const q = i / 26, a = q * Math.PI * 2 * 2.1, r = 0.034 * Math.sin(Math.min(1, q * 3) * Math.PI * 0.5) * (1 - q * 0.45);
      coil.push([Math.sin(a) * r, (1 - Math.cos(a)) * r * 0.9 + q * 0.03, 0.02 - q * 0.115]);
    }
    this.tail.add(part(tube('pigTail', coil, 0.0125, 0.0055, 7, 54), GOLD, AU));
    B.add(this.tail);

    // ---- Ножки: столбики с манжетой и тёмными копытцами
    for (const [x, z] of [[-0.092, 0.12], [0.092, 0.12], [-0.096, -0.135], [0.096, -0.135]] as const) {
      const hip = bone(B, x, -0.09, z);
      hip.add(part(legGeo(), 0xffffff, { ...AU, map: undefined, vertexColors: true }));
      const hoof = bone(hip, 0, -(LEG - 0.03), 0);
      hoof.add(part(G.torus(0.036, 0.0075, Math.PI * 2, 6, 16), 0xffe08a, { ...AU, rot: [Math.PI / 2, 0, 0] }));
      for (const k of [-1, 1]) hoof.add(part(limb(0.021, 0.0255, 0.032, 0, 8), 0x6a3a14, { metal: 0.6, rough: 0.35, pos: [k * 0.0135, 0, 0.006], outline: false }));
      this.legs.push({ hip, hoof, front: z > 0, side: Math.sign(x) });
    }
    bake(this.rig);

    // Монеты, которые выскакивают из прорези
    for (let i = 0; i < [2, 4, 6, 6][DETAIL.level]; i++) {
      const o = coin(0.034, 0xffd257, false);
      o.visible = false;
      const hold = new THREE.Group();
      hold.add(o);
      bake(hold);
      hold.visible = false;
      o.visible = true;
      g.add(hold);
      this.flips.push({ o: hold, t: 9, vx: 0, vy: 0, vz: 0, r: 0 });
    }
    this.shine = halo(0xffd070, 1.5, 0.2);
    this.shine.position.set(0, 0.36, 0);
    g.add(this.shine);
    for (let i = 0; i < [0, 2, 3, 4][DETAIL.level]; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex(), color: 0xfff2c0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      g.add(s);
      this.glints.push({ s, t: i * 0.7, x: 0, y: 0, z: 0 });
    }
    this.pose(0);
  }

  /** Монета из прорези: подпрыгнула, сверкнула и упала. */
  private toss(power: number) {
    const c = this.flips.find((q) => q.t > 1.4);
    if (!c) return;
    c.t = 0;
    const a = Math.random() * 6.28;
    c.vx = Math.sin(a) * (0.35 + Math.random() * 0.5) * power;
    c.vz = Math.cos(a) * (0.35 + Math.random() * 0.5) * power;
    c.vy = (2.3 + Math.random() * 0.8) * (0.7 + 0.3 * power);
    c.r = 9 + Math.random() * 8;
    this.coinV = 1.6;
  }

  private pose(dt: number) {
    const { lie, t } = this;
    const { run, sp } = this.h;
    const mv = Math.min(1, sp / 0.6);
    const ph = this.phase;
    const B = this.body;
    const shake = this.shakeT < 0.7 ? Math.sin(this.shakeT * 46) * Math.sin((this.shakeT / 0.7) * Math.PI) : 0;
    const dig = this.dig * (1 - mv);
    const leap = Math.max(0, Math.sin(this.hop * Math.PI));
    // Семенит — мелкая тряска; скачет — взлёт и удар о землю
    const fly = Math.max(0, Math.sin(ph * Math.PI * 2 - 0.5)) * run * mv;
    const bob = Math.abs(Math.sin(ph * Math.PI * 2)) * 0.016 * mv * (1 - run);
    const squash = 1 - 0.045 * run * mv * Math.max(0, -Math.sin(ph * Math.PI * 2 - 0.5)) + 0.03 * fly + Math.sin(t * 2.2) * 0.006;
    B.position.y = THREE.MathUtils.lerp(0.256 + bob + fly * 0.075 + leap * 0.13 + dig * 0.014, 0.168, lie);
    B.scale.set(2 - squash, squash, 1);
    const pitch = Math.cos(ph * Math.PI * 2 - 0.5) * -0.17 * run * mv + dig * 0.12 - leap * 0.12;
    B.rotation.set(pitch * (1 - lie), shake * 0.12, Math.sin(ph * Math.PI * 2) * 0.06 * mv * (1 - run) + shake * 0.16 + lie * 0.1);
    for (const L of this.legs) {
      const trot = L.front === L.side > 0 ? 0 : 0.5;
      const gal = (L.front ? 0.42 : 0) + (L.side > 0 ? 0.07 : 0);
      const p = (((ph + THREE.MathUtils.lerp(trot, gal, run)) % 1) + 1) % 1;
      const duty = THREE.MathUtils.lerp(0.55, 0.34, run);
      const A = THREE.MathUtils.lerp(0.5, 0.8, run) * mv;
      const q = p < duty ? p / duty : (p - duty) / (1 - duty);
      let a = p < duty ? -A * (1 - 2 * q) : A * Math.cos(Math.PI * (1 - q));
      if (p >= duty) a = A * (1 - 2 * ss(0, 1, q));
      const up = p < duty ? 0 : Math.sin(q * Math.PI);
      const paw = L.front && L.side > 0 ? dig * Math.max(0, Math.sin(t * 9)) * 0.55 : 0;
      L.hip.rotation.x = THREE.MathUtils.lerp(a - pitch - paw + leap * (L.front ? -0.7 : 0.7), L.front ? -1.35 : 1.35, lie);
      L.hip.rotation.z = L.side * lie * 0.35;
      L.hip.position.y = -0.09 + up * 0.035 * mv;
      L.hoof.rotation.x = -L.hip.rotation.x * 0.6 * (1 - lie) + up * 0.7 * mv;
    }
    const H = this.head;
    const sniff = Math.sin(t * 13) * 0.02 * dig;
    H.rotation.set(-pitch * 0.7 + dig * 0.62 + sniff + lie * 0.35 + Math.sin(ph * Math.PI * 4) * 0.05 * mv - leap * 0.25, this.look * (1 - 0.6 * mv) * (1 - dig * 0.7) - shake * 0.2, Math.sin(t * 0.7) * 0.06 * (1 - mv) - shake * 0.2);
    H.position.set(0, 0.075 - dig * 0.05 - lie * 0.035, 0.245 + dig * 0.015);
    this.ears.forEach((e, i) => {
      const s = i ? 1 : -1;
      const tw = Math.max(0, Math.sin(t * 0.9 + i * 2.3)) ** 26 * 0.5;
      e.rotation.set(-fly * 0.55 + bob * 8 + lie * 0.3 - leap * 0.5, 0, -s * (tw + fly * 0.25 + Math.abs(shake) * 0.5));
    });
    const wag = Math.sin(t * (7 + mv * 9));
    this.tail.rotation.set(0.35 * fly - lie * 0.5, wag * 0.35 * (1 - lie), wag * 0.25);
    this.tail.scale.set(1, 1, 1 + 0.3 * fly + 0.14 * Math.sin(t * 7));
    // Монета в прорези подпрыгивает на ходу
    this.coinV += (-this.coinY * 190 - this.coinV * 9) * Math.min(dt, 0.04);
    if (mv > 0.1 && Math.random() < dt * 7) this.coinV += 0.5 * (0.4 + run);
    this.coinY = Math.max(-0.02, this.coinY + this.coinV * Math.min(dt, 0.04));
    this.slotCoin.position.y = 0.197 + this.coinY + Math.sin(t * 2.2) * 0.003;
    this.slotCoin.rotation.x = Math.sin(t * 1.3) * 0.1 + this.coinY * 4;
  }

  update(root: THREE.Object3D, s: CompanionInput) {
    const { dt } = s;
    const { h } = this;
    this.t += dt;
    this.shakeT += dt;
    h.step(root, s);
    this.phase = (this.phase + (h.sp * dt) / K / THREE.MathUtils.lerp(0.3, 0.78, h.run)) % 1;
    // Хозяин колдует — свинка подпрыгивает и сыплет монетами
    if (s.cast < this.lastCast && !s.dead && this.hop <= 0) {
      this.hop = 1;
      for (let i = 0; i < 3; i++) this.toss(1);
    }
    this.lastCast = s.cast;
    this.hop = Math.max(0, this.hop - dt * 2.6);
    if (h.run > 0.5 && Math.random() < dt * 1.3) this.toss(0.6);
    this.lie += ((s.dead ? 1 : 0) - this.lie) * damp(4, dt);
    // В покое: роется в земле, встряхивается, поглядывает на хозяина
    const calm = h.idle > 1.5 && s.cast > 2.5 && !s.dead;
    this.digT -= dt;
    if (this.digT < 0) this.digT = this.dig > 0.5 ? 3 + Math.random() * 4 : 2.2 + Math.random() * 2;
    const digging = calm && Math.sin(this.t * 0.55) > 0.15;
    this.dig += ((digging ? 1 : 0) - this.dig) * damp(5, dt);
    this.shakeIn -= calm ? dt : 0;
    if (this.shakeIn < 0) {
      this.shakeIn = 6 + Math.random() * 6;
      this.shakeT = 0;
      this.toss(0.7);
    }
    const at = s.dead ? 0 : THREE.MathUtils.clamp(wrap(Math.atan2(-h.hx, -h.hz) - h.f.yaw), -0.9, 0.9);
    this.look += (at * (0.5 + 0.5 * Math.sin(this.t * 0.4)) - this.look) * damp(4, dt);
    this.pose(dt);
    for (const c of this.flips) {
      c.t += dt;
      const y = 0.62 + c.vy * c.t - 4.6 * c.t * c.t;
      c.o.visible = c.t < 1.4 && y > 0.02;
      if (!c.o.visible) {
        c.t = Math.max(c.t, 1.5);
        continue;
      }
      c.o.position.set(c.vx * c.t, y, c.vz * c.t);
      c.o.rotation.set(c.r * c.t, c.r * 0.35 * c.t, 0);
    }
    this.shine.material.opacity = (0.16 + Math.sin(this.t * 1.7) * 0.03 + this.hop * 0.25) * (1 - this.lie * 0.6);
    for (const q of this.glints) {
      q.t += dt;
      if (q.t > 1.6) {
        q.t = -Math.random() * 1.4;
        const a = Math.random() * 6.28;
        q.x = Math.sin(a) * 0.26;
        q.y = 0.28 + Math.random() * 0.25;
        q.z = Math.cos(a) * 0.3;
      }
      const k = Math.max(0, Math.sin((Math.max(0, q.t) / 0.5) * Math.PI)) * (q.t < 0.5 ? 1 : 0);
      q.s.position.set(q.x, q.y, q.z);
      q.s.scale.set(0.05 + k * 0.16, 0.05 + k * 0.16, 1);
      q.s.material.opacity = k * 0.9 * (1 - this.lie);
    }
    h.f.place(root, this.group);
  }

  dispose() {
    disposeSprites(this.group);
  }
}
