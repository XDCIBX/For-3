import * as THREE from 'three';

/** Формы частиц (клетки атласа 4×4). */
export const PSHAPE = { soft: 0, spark: 1, flame: 2, smoke: 3, snow: 4, leaf: 5, shard: 6, chip: 7, star: 8, feather: 9, ring: 10, wisp: 11, drop: 12, splint: 13, rune: 14, zap: 15 } as const;
export type PShape = keyof typeof PSHAPE;
/** Во сколько раз крупнее рисовать: узкие формы занимают малую часть клетки. */
const SCALE = [1.25, 2.6, 1.7, 1.35, 1.5, 1.6, 1.5, 1.3, 2.4, 1.9, 1.3, 1.7, 1.5, 1.9, 1.5, 1.9];
/** Эти формы вытянуты по ходу полёта. */
const ALONG = new Set<number>([PSHAPE.spark, PSHAPE.drop]);

let atlas: THREE.CanvasTexture | null = null;
/** Атлас форм: красный — светотень, зелёный — раскалённая середина, прозрачность — маска. */
function particleAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const C = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = C * 4;
  const g = cv.getContext('2d')!;
  let seed = 77;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const ink = (shade: number, core = 0, a = 1) => `rgba(${Math.round(shade * 255)},${Math.round(core * 255)},0,${a})`;
  const cell = (k: PShape, draw: () => void) => {
    const i = PSHAPE[k];
    g.save();
    g.beginPath();
    g.rect((i % 4) * C, Math.floor(i / 4) * C, C, C);
    g.clip();
    g.translate((i % 4) * C + C / 2, Math.floor(i / 4) * C + C / 2);
    g.scale(C / 2, C / 2);
    g.lineCap = g.lineJoin = 'round';
    draw();
    g.restore();
  };
  const blob = (x: number, y: number, r: number, stops: [number, string][]) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    for (const [o, c] of stops) gr.addColorStop(o, c);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  const poly = (p: [number, number][], fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
  };
  cell('soft', () => blob(0, 0, 0.92, [[0, ink(1, 1)], [0.18, ink(1, 0.75, 0.95)], [0.42, ink(1, 0.15, 0.42)], [0.7, ink(1, 0, 0.12)], [1, ink(1, 0, 0)]]));
  // Искра: игла с горячей головой справа
  cell('spark', () => {
    for (const [w, c, a] of [[0.2, 0, 0.35], [0.11, 0.4, 0.8], [0.05, 1, 1]] as const) {
      const lg = g.createLinearGradient(-0.95, 0, 0.92, 0);
      lg.addColorStop(0, ink(1, c, 0));
      lg.addColorStop(0.75, ink(1, c, a));
      lg.addColorStop(1, ink(1, c, a));
      g.fillStyle = lg;
      g.beginPath();
      g.moveTo(-0.95, 0);
      g.quadraticCurveTo(0.5, -w * 1.2, 0.86, 0);
      g.quadraticCurveTo(0.5, w * 1.2, -0.95, 0);
      g.fill();
    }
  });
  // Язык пламени: капля с раздвоенным, загнутым кончиком
  cell('flame', () => {
    for (const [k, c, a] of [[1, 0, 0.35], [0.82, 0.12, 0.6], [0.58, 0.55, 0.8], [0.34, 1, 1]] as const) {
      g.fillStyle = ink(1, c, a);
      const y0 = 0.62;
      const q = (x: number, y: number): [number, number] => [x * k, y0 + (y - y0) * (0.35 + 0.65 * k)];
      g.beginPath();
      g.moveTo(...q(0, 0.86));
      g.bezierCurveTo(...q(-0.62, 0.84), ...q(-0.62, 0.2), ...q(-0.3, -0.12));
      g.bezierCurveTo(...q(-0.16, -0.3), ...q(-0.24, -0.5), ...q(-0.34, -0.66));
      g.bezierCurveTo(...q(-0.02, -0.52), ...q(0.06, -0.26), ...q(0.05, -0.08));
      g.bezierCurveTo(...q(0.2, -0.28), ...q(0.22, -0.62), ...q(0.1, -0.94));
      g.bezierCurveTo(...q(0.5, -0.6), ...q(0.68, 0.0), ...q(0.56, 0.4));
      g.bezierCurveTo(...q(0.48, 0.74), ...q(0.24, 0.86), ...q(0, 0.86));
      g.fill();
    }
  });
  // Клуб дыма: кучевые завитки, свет сверху
  cell('smoke', () => {
    for (let i = 0; i < 46; i++) {
      const a = rnd() * 6.283;
      const d = Math.sqrt(rnd()) * 0.56;
      const r = 0.2 + rnd() * 0.24;
      const x = Math.cos(a) * d;
      const y = Math.sin(a) * d;
      const l = Math.max(0.42, Math.min(1, 0.78 - y * 0.55 + rnd() * 0.12));
      blob(x, y, r, [[0, ink(l, 0, 0.42)], [0.55, ink(l * 0.94, 0, 0.26)], [1, ink(l * 0.8, 0, 0)]]);
    }
  });
  cell('snow', () => {
    blob(0, 0, 0.5, [[0, ink(1, 0.6, 0.5)], [1, ink(1, 0, 0)]]);
    g.strokeStyle = ink(1, 0.9);
    for (let i = 0; i < 6; i++) {
      g.save();
      g.rotate((i / 6) * Math.PI * 2);
      g.lineWidth = 0.085;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -0.84);
      for (const y of [-0.4, -0.62]) for (const s of [-1, 1]) { g.moveTo(0, y); g.lineTo(s * 0.2, y - 0.17); }
      g.stroke();
      g.restore();
    }
  });
  cell('leaf', () => {
    for (const s of [-1, 1]) {
      g.fillStyle = ink(s < 0 ? 0.72 : 1);
      g.beginPath();
      g.moveTo(-0.8, 0);
      g.quadraticCurveTo(-0.1, s * 0.62, 0.84, 0);
      g.closePath();
      g.fill();
    }
    g.strokeStyle = ink(0.45);
    g.lineWidth = 0.05;
    g.beginPath();
    g.moveTo(-0.92, 0);
    g.lineTo(0.7, 0);
    for (const x of [-0.4, -0.05, 0.3]) for (const s of [-1, 1]) { g.moveTo(x, 0); g.lineTo(x + 0.2, s * 0.2); }
    g.stroke();
  });
  // Осколок кристалла: четыре грани
  cell('shard', () => {
    const [t, b, l, r, m]: [number, number][] = [[0.05, -0.92], [-0.05, 0.88], [-0.34, 0.12], [0.36, -0.02], [0.04, -0.12]];
    poly([t, l, m], ink(1, 0.9));
    poly([t, r, m], ink(0.86, 0.35));
    poly([b, l, m], ink(0.78, 0.2));
    poly([b, r, m], ink(0.58, 0));
  });
  cell('chip', () => {
    const p: [number, number][] = [[-0.62, 0.22], [-0.5, -0.4], [0.02, -0.68], [0.56, -0.34], [0.66, 0.28], [0.12, 0.62]];
    const m: [number, number] = [-0.05, -0.1];
    [0.85, 1, 0.92, 0.7, 0.5, 0.58].forEach((c, i) => poly([p[i], p[(i + 1) % 6], m], ink(c)));
  });
  cell('star', () => {
    blob(0, 0, 0.42, [[0, ink(1, 1)], [0.3, ink(1, 0.5, 0.6)], [1, ink(1, 0, 0)]]);
    for (const [a, L, w] of [[0, 0.95, 0.09], [Math.PI / 2, 0.95, 0.09], [Math.PI / 4, 0.5, 0.06], [-Math.PI / 4, 0.5, 0.06]]) {
      g.save();
      g.rotate(a);
      poly([[-L, 0], [0, -w], [L, 0], [0, w]], ink(1, 0.85, 0.95));
      g.restore();
    }
  });
  cell('feather', () => {
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
      const x = -0.5 + i * 0.145;
      const w = 0.32 * Math.sin(((i + 1.6) / 11) * Math.PI);
      poly([[x, 0], [x + 0.06, s * w], [x + 0.2, s * w * 0.92], [x + 0.17, 0]], ink((s < 0 ? 0.74 : 1) - (i % 2) * 0.1, 0.15));
    }
    g.strokeStyle = ink(0.55);
    g.lineWidth = 0.045;
    g.beginPath();
    g.moveTo(-0.92, 0.05);
    g.quadraticCurveTo(0, -0.04, 0.84, 0);
    g.stroke();
  });
  cell('ring', () => blob(0, 0, 0.9, [[0, ink(1, 0, 0.08)], [0.62, ink(1, 0, 0.12)], [0.82, ink(1, 0.8, 0.95)], [0.92, ink(1, 0.2, 0.5)], [1, ink(1, 0, 0)]]));
  // Завиток духа: голова и вьющийся хвост
  cell('wisp', () => {
    for (let i = 0; i < 40; i++) {
      const k = i / 39;
      const x = Math.sin(k * 5.2) * 0.3 * (1 - k * 0.2);
      const y = 0.5 - k * 1.3;
      const r = 0.36 * Math.pow(1 - k, 0.8) + 0.03;
      blob(x, y, r, [[0, ink(1, 0.9 * (1 - k), 0.34)], [0.5, ink(1, 0.3 * (1 - k), 0.18)], [1, ink(1, 0, 0)]]);
    }
  });
  cell('drop', () => {
    const f = (k: number, c: string) => {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(-0.9, 0);
      g.quadraticCurveTo(0.1, -0.12 * k, 0.32, -0.36 * k);
      g.arc(0.42, 0, 0.38 * k, -1.8, 1.8);
      g.quadraticCurveTo(0.1, 0.12 * k, -0.9, 0);
      g.fill();
    };
    f(1, ink(0.72));
    f(0.72, ink(0.95));
    blob(0.5, -0.14, 0.12, [[0, ink(1, 1)], [1, ink(1, 0.4, 0)]]);
  });
  cell('splint', () => {
    poly([[-0.9, 0.05], [-0.6, -0.14], [0.5, -0.17], [0.92, -0.02], [0.6, 0.02]], ink(1));
    poly([[-0.9, 0.05], [0.6, 0.02], [0.92, -0.02], [0.55, 0.16], [-0.7, 0.16]], ink(0.62));
  });
  cell('rune', () => {
    g.strokeStyle = ink(1, 0.7);
    g.lineWidth = 0.13;
    g.beginPath();
    g.moveTo(-0.3, 0.7);
    g.lineTo(-0.3, -0.7);
    g.lineTo(0.36, -0.28);
    g.lineTo(-0.3, 0.1);
    g.lineTo(0.38, 0.68);
    g.stroke();
  });
  cell('zap', () => {
    for (const [w, c, a] of [[0.24, 0, 0.3], [0.1, 1, 1]] as const) {
      g.strokeStyle = ink(1, c, a);
      g.lineWidth = w;
      g.beginPath();
      [[-0.86, 0.1], [-0.42, -0.26], [-0.2, 0.2], [0.18, -0.3], [0.36, 0.14], [0.86, -0.12]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    }
  });
  atlas = new THREE.CanvasTexture(cv);
  atlas.colorSpace = THREE.NoColorSpace;
  atlas.generateMipmaps = true;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.flipY = false;
  // Цвет умножен на прозрачность: иначе при уменьшении в края подмешивается чёрное
  atlas.premultiplyAlpha = true;
  return atlas;
}

export interface EmitOpts {
  /** Форма; не задана — по смыслу: быстрые мелкие — искры, крупное тающее — языки, дым — клубы, тяжёлое — крошка. */
  shape?: PShape;
  /** Начальный поворот и вращение (рад/с). */
  rot?: number;
  spin?: number;
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  life?: number;
  size?: number;
  /** Изменение размера в секунду. */
  grow?: number;
  color?: THREE.ColorRepresentation;
  alpha?: number;
  gravity?: number;
  drag?: number;
}

export interface BurstOpts {
  n: number;
  shape?: PShape;
  spin?: number;
  speed?: number;
  up?: number;
  spread?: number;
  life?: number;
  size?: number;
  grow?: number;
  colors?: THREE.ColorRepresentation[];
  gravity?: number;
  drag?: number;
  alpha?: number;
  /** Разброс точки появления. */
  radius?: number;
}

const tmpColor = new THREE.Color();

class ParticlePool {
  readonly points: THREE.Points;
  private cap: number;
  private pos: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private grow: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private alpha0: Float32Array;
  private baseSize: Float32Array;
  /** Форма и угол. */
  private look: Float32Array;
  private spin: Float32Array;
  private additive: boolean;
  private next = 0;
  /** Есть ли живые частицы (иначе не гоняем буферы в видеокарту). */
  private alive = 0;
  private uploaded = true;
  /** Частицы живут в ячейках [0, hi): обновляются, загружаются и рисуются только они. */
  private hi = 0;
  private geo: THREE.BufferGeometry;
  readonly mat: THREE.ShaderMaterial;

  constructor(cap: number, additive: boolean) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 4);
    this.size = new Float32Array(cap);
    this.vel = new Float32Array(cap * 3);
    this.life = new Float32Array(cap);
    this.maxLife = new Float32Array(cap).fill(1);
    this.grow = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    this.drag = new Float32Array(cap);
    this.alpha0 = new Float32Array(cap);
    this.baseSize = new Float32Array(cap);
    this.look = new Float32Array(cap * 2);
    this.spin = new Float32Array(cap);
    this.additive = additive;
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('look', new THREE.BufferAttribute(this.look, 2).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('vel', new THREE.BufferAttribute(this.vel, 3).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 600 }, atlas: { value: particleAtlas() }, uCore: { value: additive ? 0.34 : 0 } },
      vertexShader: /* glsl */ `
        attribute float size;
        attribute vec4 pcolor;
        attribute vec2 look;
        attribute vec3 vel;
        uniform float scale;
        varying vec4 vC;
        varying vec4 vL;
        varying vec3 vG;
        void main() {
          vC = pcolor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float a = look.y;
          // Искры и капли повёрнуты по ходу полёта на экране
          if (a > 50.0) {
            vec3 v = mat3(modelViewMatrix) * vel;
            a = atan(-v.y, v.x);
          }
          vL = vec4(mod(look.x, 4.0), floor(look.x * 0.25), cos(a), sin(a));
          gl_PointSize = size * scale / -mv.z;
          gl_Position = projectionMatrix * mv;
          // Клубы и языки — объёмные: их плоская картинка не должна обрезаться землёй по прямой. Глубину берём у передней стороны
          // клуба, а что всё же ниже земли — тает
          float k = look.x;
          float puff = float(k < 0.5 || (k > 1.5 && k < 3.5) || (k > 9.5 && k < 11.5));
          float up = viewMatrix[1][1], down = abs(viewMatrix[1][2]), y = (modelMatrix * vec4(position, 1.0)).y;
          float push = puff * size * 0.5 * min(1.0, up / max(down, 0.2));
          vec4 fr = projectionMatrix * (mv + vec4(0.0, 0.0, push, 0.0));
          if (fr.w > 0.1) gl_Position.z = fr.z / fr.w * gl_Position.w;
          vG = vec3(y - min(0.0, y - 0.02) + push * down, size * up, puff);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D atlas;
        uniform float uCore;
        varying vec4 vC;
        varying vec4 vL;
        varying vec3 vG;
        void main() {
          if (vC.a < 0.01) discard;
          vec2 c = gl_PointCoord - 0.5;
          c = vec2(c.x * vL.z + c.y * vL.w, c.y * vL.z - c.x * vL.w);
          if (abs(c.x) > 0.49 || abs(c.y) > 0.49) discard;
          vec4 t = texture2D(atlas, (vL.xy + 0.5 + c) * 0.25);
          float a = t.a * vC.a;
          if (vG.z > 0.5) a *= smoothstep(0.0, max(0.05, vG.y * 0.2), vG.x - (gl_PointCoord.y - 0.5) * vG.y);
          if (a < 0.01) discard;
          vec2 q = min(vec2(1.0), t.rg / t.a);
          vec3 col = mix(vC.rgb * q.r, vec3(1.0), q.g * uCore);
          // Светящиеся: край красит фон, середина светит — цвет виден и на светлом песке
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, uCore > 0.0 ? a * (0.88 - 0.45 * q.g) : a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquation: THREE.AddEquation,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
  }

  emit(o: EmitOpts) {
    // Держимся начала буфера: дошли до мягкой границы — возвращаемся к первым ячейкам, минуя живые
    const soft = Math.min(this.cap, Math.max(256, this.alive * 2 + 64));
    if (this.next >= soft) this.next = 0;
    for (let n = 0; n < 64 && this.life[this.next] > 0; n++) this.next = (this.next + 1) % this.cap;
    this.alive++;
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    if (i >= this.hi) this.hi = i + 1;
    this.pos[i * 3] = o.x;
    this.pos[i * 3 + 1] = o.y;
    this.pos[i * 3 + 2] = o.z;
    this.vel[i * 3] = o.vx ?? 0;
    this.vel[i * 3 + 1] = o.vy ?? 0;
    this.vel[i * 3 + 2] = o.vz ?? 0;
    this.life[i] = this.maxLife[i] = o.life ?? 0.6;
    const sz = o.size ?? 0.3;
    let sh: number;
    if (o.shape) sh = PSHAPE[o.shape];
    else if (this.additive) {
      const fast = (o.vx ?? 0) ** 2 + (o.vy ?? 0) ** 2 + (o.vz ?? 0) ** 2 > 5;
      sh = sz <= 0.24 && (fast || (o.gravity ?? 0) > 0) ? PSHAPE.spark : sz >= 0.32 && (o.grow ?? 0) < 0 ? PSHAPE.flame : PSHAPE.soft;
    } else sh = (o.gravity ?? 0) > 4 ? PSHAPE.chip : PSHAPE.smoke;
    const k = SCALE[sh];
    this.look[i * 2] = sh;
    this.look[i * 2 + 1] = ALONG.has(sh) && o.rot === undefined ? 99 : (o.rot ?? (sh === PSHAPE.flame || sh === PSHAPE.wisp ? (Math.random() - 0.5) * 0.8 : Math.random() * 6.28));
    this.spin[i] = o.spin ?? (sh === PSHAPE.smoke ? (Math.random() - 0.5) * 1.2 : sh === PSHAPE.leaf || sh === PSHAPE.chip || sh === PSHAPE.splint || sh === PSHAPE.feather || sh === PSHAPE.shard ? (Math.random() - 0.5) * 11 : 0);
    this.baseSize[i] = this.size[i] = sz * k;
    this.grow[i] = (o.grow ?? 0) * k;
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
    tmpColor.set(o.color ?? 0xffffff);
    this.col[i * 4] = tmpColor.r;
    this.col[i * 4 + 1] = tmpColor.g;
    this.col[i * 4 + 2] = tmpColor.b;
    this.alpha0[i] = o.alpha ?? 1;
    this.col[i * 4 + 3] = this.alpha0[i];
  }

  update(dt: number) {
    if (this.alive === 0) {
      if (!this.uploaded) this.upload();
      this.uploaded = true;
      return;
    }
    this.uploaded = false;
    let alive = 0;
    let top = 0;
    for (let i = 0; i < this.hi; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.col[i * 4 + 3] = 0;
        this.size[i] = 0;
        continue;
      }
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= d;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt;
      this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.pos[i * 3 + 1] < 0.02 && this.grav[i] > 0) {
        this.pos[i * 3 + 1] = 0.02;
        this.vel[i * 3 + 1] *= -0.3;
        this.vel[i * 3] *= 0.6;
        this.vel[i * 3 + 2] *= 0.6;
      }
      if (this.spin[i]) this.look[i * 2 + 1] += this.spin[i] * dt;
      const k = this.life[i] / this.maxLife[i];
      this.size[i] = Math.max(0, this.baseSize[i] + this.grow[i] * (this.maxLife[i] - this.life[i]));
      this.col[i * 4 + 3] = this.alpha0[i] * Math.min(1, k * 2.5);
      alive++;
      top = i + 1;
    }
    this.alive = alive;
    this.hi = top;
    if (!alive) this.next = 0;
    this.upload();
  }

  private upload() {
    this.geo.setDrawRange(0, this.hi);
    if (!this.hi) return;
    for (const name of ['position', 'pcolor', 'size', 'look', 'vel']) {
      const a = this.geo.attributes[name] as THREE.BufferAttribute;
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.hi * a.itemSize);
      a.needsUpdate = true;
    }
  }

  clear() {
    this.life.fill(0);
    this.col.fill(0);
    this.size.fill(0);
    this.alive = 0;
    this.hi = 0;
    this.next = 0;
    this.uploaded = false;
  }
}

/** Две системы частиц: аддитивная (огонь, магия) и обычная (дым, пыль). */
export class Particles {
  readonly add = new ParticlePool(4000, true);
  readonly norm = new ParticlePool(2400, false);
  /** Плотность частиц: на высоких настройках вспышки и взрывы гуще. */
  density = 1;
  readonly group = new THREE.Group();

  constructor() {
    this.group.add(this.add.points, this.norm.points);
  }

  setScale(s: number) {
    this.add.mat.uniforms.scale.value = s;
    this.norm.mat.uniforms.scale.value = s;
  }

  glow(o: EmitOpts) {
    this.add.emit(o);
  }
  puff(o: EmitOpts) {
    this.norm.emit(o);
  }

  burst(x: number, y: number, z: number, o: BurstOpts, additive = true) {
    const pool = additive ? this.add : this.norm;
    const colors = o.colors ?? [0xffffff];
    const n = Math.round(o.n * this.density);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (o.speed ?? 3) * (0.4 + Math.random() * 0.6);
      const rr = (o.radius ?? 0) * Math.sqrt(Math.random());
      pool.emit({
        x: x + Math.cos(a) * rr,
        y,
        z: z + Math.sin(a) * rr,
        vx: Math.cos(a) * sp,
        vy: (o.up ?? 2) * (0.5 + Math.random() * 0.8),
        vz: Math.sin(a) * sp,
        life: (o.life ?? 0.6) * (0.6 + Math.random() * 0.6),
        size: (o.size ?? 0.3) * (0.7 + Math.random() * 0.6),
        grow: o.grow,
        color: colors[(Math.random() * colors.length) | 0],
        gravity: o.gravity ?? 0,
        drag: o.drag ?? 1.5,
        alpha: o.alpha,
        shape: o.shape,
        spin: o.spin,
      });
    }
  }

  update(dt: number) {
    this.add.update(dt);
    this.norm.update(dt);
  }

  clear() {
    this.add.clear();
    this.norm.clear();
  }
}
