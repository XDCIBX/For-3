import * as THREE from 'three';
import { bake } from './bake';
import { Follower, damp, disposeSprites, halo, wrap, type Companion, type CompanionInput } from './companions';
import { DETAIL } from './detail';
import { fine, finest } from './details';
import { tube } from './forge';
import { merge } from './trader';
import { memo } from './pace';
import { Sculpture, boneWeights, both, noise3, sculpt, type BoneLine, type Clay, type V3 } from './sculpt';
import { G, TIME, blobShadow, part } from './toon';

/**
 * Аксолотль в Живом Пузыре — спутник алхимика. Шар целебной воды плывет у плеча хозяйки, внутри — розовый аксолотль:
 * шевелит пышными жабрами, виляет хвостом, заглядывает ей в лицо. Колдует она — он кувыркается, а пузырь вспыхивает
 * и роняет капли; хозяйка пала — пузырь опускается к земле и ждёт.
 *
 * Оси тела: нос к +z, начало — середина туловища.
 */
const ss = THREE.MathUtils.smoothstep;
const PINK = 0xf6c3c6, BELLY = 0xffe9e4, CORAL = 0xf0566e, ROSE = 0xe98a9c;
const R = 0.335;
const TAIL: V3[] = [[0, 0.004, -0.1], [0, 0.006, -0.17], [0, 0.004, -0.235], [0, 0, -0.29], [0, -0.004, -0.335]];
const HEAD: V3 = [0, 0.012, 0.085];
const cache = new Map<string, THREE.BufferGeometry>();
const cached = (key: string, make: () => THREE.BufferGeometry) => memo(cache, `${DETAIL.level}|${key}`, make);

const BODY = (): Clay[] =>
  both([
    { a: [0, 0, 0.0], s: [0.058, 0.05, 0.1] },
    { a: [0, 0.004, 0.07], s: [0.052, 0.044, 0.05], k: 0.03 },
    { a: [0, -0.014, 0.005], s: [0.05, 0.04, 0.075], k: 0.02 },
    { a: TAIL[0], b: TAIL[1], r: 0.038, r2: 0.025, k: 0.03 },
    { a: TAIL[1], b: TAIL[2], r: 0.025, r2: 0.016, k: 0.02 },
    { a: TAIL[2], b: TAIL[3], r: 0.016, r2: 0.01, k: 0.02 },
    { a: TAIL[3], b: TAIL[4], r: 0.01, r2: 0.005, k: 0.02 },
    // Плечи и бёдра, чтобы лапки росли из тела
    { a: [0.045, -0.018, 0.055], r: 0.02, k: 0.02 },
    { a: [0.04, -0.018, -0.06], r: 0.022, k: 0.02 },
  ]);

/** Голова в осях своей кости: широкая, плоская, с улыбкой от щеки до щеки. */
const HEADCLAY = (): Clay[] =>
  both([
    { a: [0, 0.0, 0.055], s: [0.085, 0.052, 0.068] },
    { a: [0, -0.008, 0.1], s: [0.066, 0.036, 0.045], k: 0.03 },
    { a: [0.05, -0.004, 0.045], s: [0.04, 0.04, 0.045], k: 0.03 },
    { a: [0, 0.032, 0.05], s: [0.05, 0.022, 0.05], k: 0.03 },
    { a: [0.052, 0.024, 0.085], r: 0.0155, k: 0.012 },
  ]);

/** Улыбка: линия точно по поверхности морды, уголки губ приподняты. */
const smileGeo = () =>
  cached('axSmile', () => {
    const h = new Sculpture(HEADCLAY());
    return tube('axSmileT', Array.from({ length: 23 }, (_, i): V3 => {
      const a = ((i / 22) * 2 - 1) * 1.18, q = Math.abs(a) / 1.18;
      const y = -0.0145 - 0.003 * Math.sin(q * Math.PI) + 0.019 * ss(q, 0.62, 1);
      const r = h.hit(0, y, 0.05, Math.sin(a), 0, Math.cos(a), 0.2) + 0.0004;
      return [Math.sin(a) * r, y, 0.05 + Math.cos(a) * r];
    }), 0.0021, 0.0021, 6, finest() ? 60 : 36);
  });
const nose = (s: number): V3 => {
  const r = new Sculpture(HEADCLAY()).hit(0, 0.0065, 0.05, s * 0.17, 0, 0.985, 0.2) - 0.0008;
  return [s * 0.17 * r, 0.0065, 0.05 + 0.985 * r];
};

/** Лапка с растопыренными пальчиками: висит вниз от плеча. */
const pawGeo = (side: number, back: boolean) =>
  cached(`axPaw${side}${back}`, () => {
    const d = back ? -1 : 1;
    const elbow: V3 = [side * 0.03, -0.02, -0.006 * d], wrist: V3 = [side * 0.042, -0.048, 0.012 * d];
    const list = [tube(`axLeg${side}${back}`, [[0, 0, 0], elbow, wrist], 0.0125, 0.0085, 8, 10)];
    const n = back ? 5 : 4;
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1) - 0.5) * 1.7;
      list.push(tube(`axToe${side}${back}${i}`, [wrist, [wrist[0] + side * 0.006 + Math.sin(a) * 0.014, wrist[1] - 0.008, wrist[2] + Math.cos(a) * 0.015], [wrist[0] + side * 0.01 + Math.sin(a) * 0.023, wrist[1] - 0.014, wrist[2] + Math.cos(a) * 0.026]], 0.0055, 0.0026, 6, 6));
    }
    return merge(list);
  });

/** Плавник хвоста: тонкая лопасть сверху и снизу от позвоночника, край волной. */
const finGeo = () =>
  cached('axFin', () => {
    const nu = finest() ? 40 : 24, nv = 8;
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    const a = new THREE.Color(ROSE), b = new THREE.Color(0xffd6d8), c = new THREE.Color();
    for (let i = 0; i <= nu; i++) {
      const u = i / nu, z = 0.02 - u * 0.4;
      const up = (0.03 + 0.045 * Math.sin(Math.min(1, u * 1.18) * Math.PI * 0.94)) * ss(u, 0, 0.18) * (1 - ss(u, 0.86, 1) * 0.94);
      const dn = 0.062 * ss(u, 0.26, 0.5) * (1 - ss(u, 0.84, 1) * 0.94);
      for (let j = 0; j <= nv; j++) {
        const v = j / nv;
        const y = -dn + (dn + up) * v, e = Math.abs(v * 2 - 1);
        pos.push(Math.sin(u * 26 + v * 3) * 0.0022 * e * e, y + 0.018 * (1 - u), z - 0.012 * e * u);
        c.copy(a).lerp(b, 1 - Math.pow(e, 1.6)).multiplyScalar(0.94 + 0.06 * Math.sin(u * 60 + e * 5));
        col.push(c.r, c.g, c.b);
        if (i < nu && j < nv) { const k = i * (nv + 1) + j; idx.push(k, k + 1, k + nv + 1, k + 1, k + nv + 2, k + nv + 1); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });

/** Ветвь жабр: стебель и бахрома тонких ресничек по обе стороны, к концу короче. */
const gillGeo = (side: number, i: number) =>
  cached(`axGill${side}${i}`, () => {
    const L = [0.115, 0.13, 0.105][i], lift = [0.075, 0.03, -0.02][i];
    const at = (t: number): V3 => [side * L * t, lift * t + 0.03 * t * t * (1 - i * 0.5), -0.035 * t - 0.03 * t * t];
    const list = [tube(`axGillS${side}${i}`, [0, 0.33, 0.66, 1].map(at), 0.0092, 0.0035, 7, 14)];
    const n = finest() ? 15 : fine() ? 11 : 6;
    for (let k = 0; k < n; k++) {
      const t = 0.16 + (k / (n - 1)) * 0.82, p = at(t);
      const l = 0.034 * Math.sin(Math.PI * (0.2 + t * 0.68)) + 0.006;
      for (const q of [-1, 1]) {
        const e: V3 = [p[0] + side * l * 0.42, p[1] + q * l * 0.95, p[2] - l * 0.35];
        list.push(tube(`axFr${side}${i}${k}${q}`, [p, [(p[0] + e[0]) / 2 + side * 0.002, (p[1] + e[1]) / 2 + q * 0.0035, (p[2] + e[2]) / 2], e], 0.0036, 0.0011, 4, 4));
      }
    }
    return merge(list);
  });

/** Стенка пузыря: почти прозрачная в середине, радужная и плотная по краю, с бликами окна; дрожит и вытягивается сама. */
const bubbleMat = (back: boolean) =>
  new THREE.ShaderMaterial({
    uniforms: { time: TIME, pulse: { value: 0 }, jolt: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float time; uniform float jolt;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vec3 p = position;
        float w = sin(p.y * 9.0 + time * 2.6) * 0.5 + sin(p.x * 11.0 - time * 2.1) * 0.3 + sin(p.z * 10.0 + time * 3.1) * 0.3;
        p += normal * w * (0.0055 + jolt * 0.022);
        vP = p;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float time; uniform float pulse;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vec3 n = normalize(vN) * ${back ? '-1.0' : '1.0'};
        float f = 1.0 - clamp(dot(n, normalize(vV)), 0.0, 1.0);
        float rim = f * f * f;
        float band = f * 7.0 + vP.y * 6.0 + sin(vP.x * 8.0 + time) * 0.6;
        vec3 film = 0.5 + 0.5 * cos(band + vec3(0.0, 2.1, 4.2));
        vec3 water = mix(vec3(0.16, 0.62, 0.66), vec3(0.42, 0.92, 0.8), clamp(vP.y * 1.6 + 0.5, 0.0, 1.0));
        vec3 col = mix(water, vec3(0.86, 1.0, 0.98), rim * 0.75);
        col = mix(col, film, 0.28 * f);
        float a = ${back ? '0.16 + 0.3 * f * f' : '0.07 + 0.62 * rim'};
        ${back ? '' : `
        // Отражение неба: серп сверху и маленькое пятно снизу
        float hi = smoothstep(0.8, 0.9, dot(n, normalize(vec3(-0.42, 0.72, 0.55)))) * (1.0 - smoothstep(0.9, 0.955, dot(n, normalize(vec3(-0.3, 0.6, 0.72)))));
        float lo = smoothstep(0.972, 0.99, dot(n, normalize(vec3(0.5, -0.5, 0.7))));
        col = mix(col, vec3(1.0), max(hi * 0.9, lo * 0.7));
        a = max(a, max(hi * 0.78, lo * 0.5));`}
        col += vec3(0.35, 1.0, 0.72) * pulse * (0.25 + 0.6 * f);
        a = min(0.95, a + pulse * 0.24 * (0.4 + f));
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: back ? THREE.BackSide : THREE.FrontSide,
    toneMapped: false,
  });

export class Axolotl implements Companion {
  readonly group = new THREE.Group();
  readonly icon = { rot: [0.16, 0.72, 0] as [number, number, number], c: [0, 0, 0] as [number, number, number], r: 0.38 };
  private f = new Follower();
  private ball = new THREE.Group();
  private rig = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private tail: THREE.Group[] = [];
  private legs: { g: THREE.Group; s: number; back: boolean }[] = [];
  private gills: { g: THREE.Group; s: number; i: number }[] = [];
  private eyes: THREE.Group[] = [];
  private shell: [THREE.ShaderMaterial, THREE.ShaderMaterial];
  private glow: THREE.Sprite;
  private beads: { m: THREE.Mesh; t: number; a: number; r: number }[] = [];
  private drops: { m: THREE.Mesh; t: number; a: number }[] = [];
  private shadow: THREE.Mesh;
  private t = Math.random() * 20;
  private swim = Math.random() * 6;
  private beat = 0;
  private flip = 0;
  private flipping = false;
  private lie = 0;
  private look = 0;
  private gaze = 0;
  private gazeT = 1;
  private blinkT = 2;
  private prevCast = 9;
  private pulse = 0;
  private jolt = 0;

  constructor() {
    const bone = (o: THREE.Group, to: THREE.Object3D, p: V3, from: V3 = [0, 0, 0]) => {
      o.userData.anim = true;
      o.position.set(p[0] - from[0], p[1] - from[1], p[2] - from[2]);
      to.add(o);
      return o;
    };
    this.shadow = blobShadow(0.4);
    this.group.add(this.shadow, this.ball);
    this.ball.add(this.rig);
    this.rig.scale.setScalar(1.14);
    const B = bone(this.body, this.rig, [0, 0, 0]);
    bone(this.head, B, HEAD);
    const rig: { b: THREE.Object3D; line: BoneLine }[] = [{ b: B, line: { p: [[0, 0, 0.08], [0, 0, -0.07]], r: 0.06 } }];
    for (let i = 0; i < 4; i++) {
      const g = bone(new THREE.Group(), i ? this.tail[i - 1] : B, TAIL[i], i ? TAIL[i - 1] : [0, 0, 0]);
      this.tail.push(g);
      rig.push({ b: g, line: { p: [TAIL[i], TAIL[i + 1]], r: 0.022 } });
    }
    const skin = (c: THREE.Color, x: number, y: number, z: number, n: THREE.Vector3, open: number) => {
      c.set(PINK).lerp(belly, ss(-n.y, -0.1, 0.7));
      // Просвечивающий румянец на спине и крошечные золотые искры
      c.lerp(rose, 0.34 * ss(n.y, 0.35, 0.95) + 0.16 * (1 - open));
      const sp = noise3(x * 95, y * 95, z * 95);
      if (sp > 0.62 && n.y > 0) c.lerp(gold, 0.55);
    };
    const O = { rough: 0.34, outline: false as const };
    const flesh = part(sculpt('axBody', BODY, { cell: 0.0078, col: 0xffffff, uv: 5, ao: 0.45, reach: 0.02, bump: (_x, y, z) => -0.0022 * ss(Math.cos(z * 150), 0.55, 1) * ss(0.035 - Math.abs(y), 0, 0.02) * (z < 0.06 && z > -0.1 ? 1 : 0), paint: skin, weights: boneWeights(rig.map((r) => r.line), 7) }), 0xffffff, O);
    flesh.userData.bones = rig.map((r) => r.b);
    this.rig.add(flesh);
    const fin = part(finGeo(), 0xffffff, { rough: 0.45, outline: false, side: THREE.DoubleSide, vertexColors: true });
    fin.userData.tinted = true;
    fin.userData.chain = [B, ...this.tail];
    this.rig.add(fin);
    const H = this.head;
    H.add(part(sculpt('axHead2', HEADCLAY, {
      cell: 0.0056, col: 0xffffff, uv: 6, ao: 0.5, reach: 0.014,
      paint: (c, x, y, z, n, open) => {
        skin(c, x, y, z, n, open);
        c.lerp(blush, 0.6 * (1 - ss(Math.hypot(Math.abs(x) - 0.066, y + 0.006, z - 0.088), 0.006, 0.026)));
      },
    }), 0xffffff, O));
    H.add(part(smileGeo(), 0xa8455a, { rough: 0.5, outline: false }));
    for (const s of [-1, 1]) {
      H.add(part(G.sphere(0.0024, 6, 4), 0xb05468, { pos: nose(s), outline: false }));
      const e = bone(new THREE.Group(), H, [s * 0.0595, 0.0275, 0.0935]);
      e.rotation.y = s * 0.72;
      e.add(part(G.sphere(0.0118, 14, 10), 0x1a1420, { rough: 0.08, metal: 0.2, outline: false }));
      e.add(part(G.sphere(0.0034, 7, 5), 0xffffff, { pos: [s * -0.003, 0.0052, 0.0092], emissive: 0xffffff, emissiveIntensity: 0.8, outline: false }));
      e.add(part(G.sphere(0.0018, 6, 4), 0xbff4ea, { pos: [s * 0.004, -0.004, 0.0098], emissive: 0xbff4ea, emissiveIntensity: 0.6, outline: false }));
      this.eyes.push(e);
      for (let i = 0; i < 3; i++) {
        const g = bone(new THREE.Group(), H, [s * 0.071, 0.024 - i * 0.017, 0.016 - i * 0.004]);
        g.add(part(gillGeo(s, i), [CORAL, 0xe8445f, 0xf26a7c][i], { rough: 0.55, outline: false, emissive: 0xc02848, emissiveIntensity: 0.18 }));
        this.gills.push({ g, s, i });
      }
      for (const back of [false, true]) {
        const g = bone(new THREE.Group(), B, [s * 0.05, -0.022, back ? -0.06 : 0.056]);
        g.add(part(pawGeo(s, back), ROSE, O));
        this.legs.push({ g, s, back });
      }
    }
    bake(this.rig);
    this.shell = [bubbleMat(true), bubbleMat(false)];
    this.shell.forEach((m, i) => {
      const b = new THREE.Mesh(G.sphere(R, finest() ? 48 : 32, finest() ? 32 : 22), m);
      b.renderOrder = i ? 3 : -1;
      b.userData.noBake = b.userData.noAO = true;
      this.ball.add(b);
    });
    this.glow = halo(0x6ff0c0, 1.15, 0.0);
    this.ball.add(this.glow);
    // Пузырьки внутри и капли, что срываются при колдовстве
    const bead = (r: number, col: number, glow: number) => {
      const m = part(G.sphere(r, 9, 7), col, { emissive: col, emissiveIntensity: glow, rough: 0.1, outline: false });
      m.userData.noBake = true;
      return m;
    };
    for (let i = 0; i < [0, 3, 6, 8][DETAIL.level]; i++) {
      const m = bead(0.0075, 0xe8fffb, 0.35);
      this.ball.add(m);
      this.beads.push({ m, t: i / 8, a: i * 2.4, r: 0.06 + (i % 3) * 0.06 });
    }
    for (let i = 0; i < [0, 4, 7, 9][DETAIL.level]; i++) {
      const m = bead(0.017, 0x7cf0cc, 0.6);
      m.visible = false;
      this.group.add(m);
      this.drops.push({ m, t: 1, a: (i / 9) * Math.PI * 2 });
    }
  }

  update(root: THREE.Object3D, s: CompanionInput) {
    const { dt } = s;
    const f = this.f;
    this.t += dt;
    const t = this.t;
    const mv = Math.min(1, s.speed * 1.4);
    this.lie += ((s.dead ? 1 : 0) - this.lie) * damp(2.2, dt);
    // Пузырь плывёт у плеча, в беге отстаёт и тянется следом
    f.chase(root, -0.74, THREE.MathUtils.lerp(1.5 + Math.sin(t * 1.25) * 0.06, 0.36, this.lie), THREE.MathUtils.lerp(0.18, -0.42, mv), 5.5, dt);
    const sp = Math.hypot(f.vel.x, f.vel.z);
    f.yaw += wrap((sp > 0.9 ? Math.atan2(f.vel.x, f.vel.z) : root.rotation.y + 0.12) - f.yaw) * damp(5, dt);
    f.place(root, this.group);
    this.shadow.position.y = 0.035 - this.group.position.y;
    const pull = Math.min(0.2, sp * 0.028);
    const wob = Math.sin(t * 2.1) * 0.014;
    this.ball.scale.set(1 - pull * 0.45 + wob, 1 - pull * 0.45 - wob - this.lie * 0.06, 1 + pull);
    // Хозяйка колдует: кувырок, вспышка, капли во все стороны
    if (s.cast < 0.3 && this.prevCast > s.cast + 0.05 && !s.dead) {
      this.flipping = true;
      this.pulse = 1;
      this.jolt = 1;
      for (const d of this.drops) d.t = 0;
    }
    this.prevCast = s.cast;
    this.pulse *= Math.exp(-dt * 2.6);
    this.jolt *= Math.exp(-dt * 3.4);
    for (const m of this.shell) {
      m.uniforms.pulse.value = this.pulse;
      m.uniforms.jolt.value = this.jolt + mv * 0.12;
    }
    this.glow.material.opacity = (0.1 + this.pulse * 0.5) * (1 - this.lie * 0.8);
    if (this.flipping) {
      this.flip += dt * 1.55;
      if (this.flip >= 1) { this.flip = 0; this.flipping = false; }
    }
    const fl = this.flip * this.flip * (3 - 2 * this.flip);
    // Плавает кругами внутри пузыря; в беге гребёт вперёд
    const calm = (1 - mv) * (1 - this.lie);
    this.swim += dt * (0.55 + mv * 0.9) * (1 - this.lie);
    const a = Math.sin(this.swim * 0.8) * 0.75;
    this.rig.position.set(Math.sin(this.swim * 0.8) * 0.045 * calm, Math.sin(this.swim * 1.7) * 0.03 * calm - this.lie * 0.13, -Math.cos(this.swim * 0.8) * 0.02 * calm + 0.055);
    this.rig.rotation.set(-fl * Math.PI * 2 + Math.cos(this.swim * 1.7) * -0.14 * calm, a * calm * 0.55, -a * 0.16 * calm + this.lie * 0.5);
    this.beat += dt * (3.6 + mv * 8 + (this.flipping ? 9 : 0)) * (1 - this.lie * 0.8);
    const amp = 0.17 + mv * 0.16 + (this.flipping ? 0.16 : 0) - this.lie * 0.1;
    this.body.rotation.y = Math.sin(this.beat) * amp * 0.28;
    this.tail.forEach((b, i) => {
      b.rotation.y = Math.sin(this.beat - 0.75 - i * 0.78) * amp * (0.8 + i * 0.42);
      b.rotation.x = Math.sin(t * 1.1 - i * 0.5) * 0.05 + (this.flipping ? 0.14 : 0);
    });
    // Смотрит на хозяйку, потом вокруг
    this.gazeT -= dt;
    if (this.gazeT < 0) {
      this.gazeT = 1.4 + Math.random() * 2.4;
      this.gaze = Math.random() < 0.55 ? 0.62 : (Math.random() - 0.6) * 0.8;
    }
    this.look += ((mv > 0.3 || s.dead ? 0 : this.gaze) - this.look) * damp(4, dt);
    this.head.rotation.set(Math.sin(t * 0.9) * 0.05 + this.lie * 0.25, this.look - this.body.rotation.y * 1.1, Math.sin(t * 0.7) * 0.07 * calm);
    for (const g of this.gills) {
      const w = Math.sin(t * 2.3 - g.i * 0.55 + (g.s > 0 ? 0 : 0.35));
      const back = mv * 0.55 + (this.flipping ? 0.35 : 0);
      g.g.rotation.set(0, g.s * (back + w * 0.16), g.s * (w * 0.12 - this.lie * 0.5 + Math.sin(t * 0.8) * 0.08));
    }
    for (const l of this.legs) {
      const row = Math.sin(this.beat * 0.5 + (l.back ? Math.PI * 0.6 : 0) + (l.s > 0 ? Math.PI : 0));
      // На ходу лапки прижаты к бокам, в покое лениво гребут
      l.g.rotation.set(row * 0.4 * (1 - mv) + mv * 1.15 + this.lie * 0.3, 0, l.s * (0.35 + row * 0.12 - mv * 0.3));
    }
    this.blinkT -= dt;
    if (this.blinkT < -0.14) this.blinkT = 1.8 + Math.random() * 3.4;
    const lid = s.dead || this.blinkT < 0 ? 0.12 : 1;
    for (const e of this.eyes) e.scale.y += (lid - e.scale.y) * damp(28, dt);
    for (const b of this.beads) {
      b.t += dt * (0.32 + this.pulse * 0.9);
      if (b.t > 1) { b.t -= 1; b.a += 2.4; }
      const y = -0.25 + b.t * 0.52;
      const q = Math.min(b.r, Math.sqrt(Math.max(0, 0.085 - y * y)));
      b.m.position.set(Math.cos(b.a + b.t * 1.6) * q + Math.sin(t * 5 + b.a) * 0.006, y, Math.sin(b.a + b.t * 1.6) * q);
      b.m.scale.setScalar((0.5 + b.t * 0.7) * Math.min(1, (1 - b.t) * 9));
    }
    for (const d of this.drops) {
      if (d.t >= 1) { d.m.visible = false; continue; }
      d.t += dt * 1.35;
      const q = R * 0.92 + d.t * 0.42;
      d.m.visible = d.t < 1;
      d.m.position.set(Math.cos(d.a) * q, 0.05 + 0.5 * d.t - 1.25 * d.t * d.t, Math.sin(d.a) * q);
      d.m.scale.setScalar(Math.max(0.01, (1 - d.t) * 1.15));
    }
  }

  dispose() {
    for (const m of this.shell) m.dispose();
    disposeSprites(this.group);
  }
}
const belly = new THREE.Color(BELLY), rose = new THREE.Color(ROSE), gold = new THREE.Color(0xffd27a), blush = new THREE.Color(0xf7788c);
