import * as THREE from 'three';
import { DETAIL } from './detail';

/**
 * «Живая» материя умений: огонь, лёд, ветер, дух, синее пламя. Один шейдер на всё: по поверхности бежит узор из
 * карты шума, края рвутся и растворяются, цвет идёт по накалу (тёмный край → основной → раскалённая середина).
 * Смешивание предумноженное: тёмные края закрашивают фон, а горячая середина светит — поэтому эффект читается
 * и на светлом песке, и в тёмном логове.
 */

const N = 256;
let noise: THREE.DataTexture | null = null;

/** Карта шума 256², повторяется без швов. R — облака, G — жилы (языки пламени, разряды), B — ячейки, A — струи вдоль u. */
export function noiseTex(): THREE.DataTexture {
  if (noise) return noise;
  let seed = 1337;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const lat = Array.from({ length: 4 }, () => Float32Array.from({ length: 4096 }, rnd));
  // Сглаженный шум с периодом px × py клеток
  const val = (L: Float32Array, u: number, v: number, px: number, py: number) => {
    const x = u * px;
    const y = v * py;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let fx = x - xi;
    let fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const at = (a: number, b: number) => L[((((b % py) + py) % py) * 64 + (((a % px) + px) % px)) & 4095];
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * fx;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * fx;
    return a + (b - a) * fy;
  };
  const cells = Array.from({ length: 49 }, () => [rnd(), rnd()]);
  const out = new Float32Array(N * N * 4);
  const lo = [9, 9, 9, 9];
  const hi = [-9, -9, -9, -9];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const v = y / N;
      const i = (y * N + x) * 4;
      let f = 0;
      let rg = 0;
      let am = 0.5;
      for (let o = 0; o < 4; o++) {
        const p = 4 << o;
        const n = val(lat[o], u, v, p, p);
        f += n * am;
        rg += (1 - Math.abs(2 * val(lat[(o + 1) & 3], u, v, p, p) - 1)) * am;
        am *= 0.5;
      }
      // Ячейки: до ближайшей точки
      const cx = Math.floor(u * 7);
      const cy = Math.floor(v * 7);
      let d1 = 9;
      let d2 = 9;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const c = cells[((cy + b + 7) % 7) * 7 + ((cx + a + 7) % 7)];
          const dx = cx + a + c[0] - u * 7;
          const dy = cy + b + c[1] - v * 7;
          const d = dx * dx + dy * dy;
          if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
        }
      const st = val(lat[2], u, v, 3, 34) * 0.5 + val(lat[3], u, v, 5, 60) * 0.32 + val(lat[0], u, v, 4, 12) * 0.18;
      const q = [f, Math.pow(rg, 2.2), Math.sqrt(d2) - Math.sqrt(d1), st];
      for (let c = 0; c < 4; c++) {
        out[i + c] = q[c];
        lo[c] = Math.min(lo[c], q[c]);
        hi[c] = Math.max(hi[c], q[c]);
      }
    }
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < data.length; i++) data[i] = 255 * ((out[i] - lo[i & 3]) / (hi[i & 3] - lo[i & 3]));
  noise = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.minFilter = noise.magFilter = THREE.LinearFilter;
  noise.needsUpdate = true;
  return noise;
}

/** Форма: на чём лежит узор. */
export const SHAPE = {
  /** Кольцо на земле (плоскость ±1): a — внутренний край, b — внешний. */
  ring: 0,
  /** Стенка-цилиндр: у земли плотно, кверху рвётся. a — высота плотной части, b — мягкость низа. */
  wall: 1,
  /** Лента-серп (arcGeo): u вдоль, v поперёк, кромка снаружи. */
  arc: 2,
  /** Шар: ярче к середине (a = 1) или по краю (a = 0). */
  ball: 3,
  /** Клуб лицом к камере. */
  puff: 4,
  /** Шлейф (trailGeo): нос у начала, хвост рвётся. */
  trail: 5,
  /** Пятно на земле: a — где начинает таять край. */
  disc: 6,
  /** Водоворот на земле: рукава закручены к середине; a — сколько рукавов, b — крутизна. */
  vortex: 7,
  /** Знак лицом к камере: узор горит внутри рисунка mask. */
  mark: 8,
  /** Полоса на земле со скруглёнными концами (roadGeo): a — длина в долях полуширины, b — где начинает таять край; b < 0 — начало уже выгорело до −b. */
  road: 9,
} as const;

/** Наборы цветов: край, основной, раскалённая середина. */
export const PAL = {
  fire: [0x7a1204, 0xff5a10, 0xffe48a],
  lava: [0x3a0a04, 0xff4208, 0xffc850],
  arcane: [0x2a0a78, 0x8a3cff, 0xf0dcff],
  ice: [0x0a5a9a, 0x5ac8ff, 0xf4fdff],
  frost: [0x4a9ac8, 0xb4e8ff, 0xffffff],
  raven: [0x0d1050, 0x3a58ff, 0xd6deff],
  shadow: [0x12061f, 0x5a24a0, 0xb878ff],
  spirit: [0x04484e, 0x1cc8c4, 0xe0fffa],
  wind: [0x3f8a34, 0x9ade62, 0xf6ffe4],
  steel: [0x2a5a9a, 0x8ac8ff, 0xffffff],
  gold: [0x8a4a04, 0xffb024, 0xfff6c8],
  rage: [0x5a0a04, 0xf03a14, 0xffd070],
  blood: [0x3a0208, 0xc8142a, 0xff9a90],
  amber: [0x6a2a04, 0xff8a1c, 0xfff0b8],
  dust: [0x7a6448, 0xc4ac84, 0xeee0c4],
  smoke: [0x1c1614, 0x4a403a, 0x8a7c72],
  nature: [0x1c4a10, 0x5cc42c, 0xecffa0],
  moon: [0x1e3a8a, 0x7aacff, 0xffffff],
  storm: [0x10307a, 0x3a9cff, 0xf0faff],
  /** Сумеречное пламя вороньего клинка: почти чёрный край, густо-фиолетовое тело, сиреневый накал. */
  dusk: [0x0e0320, 0x6420c8, 0xdcb0ff],
  /** Купец: звонкое золото монет и карамельная розовая ярмарка. */
  coin: [0xa85a04, 0xffc02a, 0xfff4b8],
  party: [0x9a1458, 0xff6aa8, 0xffe9b0],
  /** Тень: чернила с лунным отливом и янтарный свет ночного фонаря. */
  ink: [0x04040a, 0x191b33, 0x6a78c4],
  lantern: [0x2a1004, 0xe8821c, 0xffdc90],
  /** Алхимик: мятный эликсир с медовым накалом, едкая кислота, живая вода источника, пар перегонного куба. */
  elixir: [0x0a6a50, 0x52e0a8, 0xfff6c0],
  acid: [0x3a5a04, 0xb4dc18, 0xfbffb4],
  spring: [0x0a5f86, 0x54cdee, 0xf2fffb],
  steam: [0x9fc4bc, 0xdff2ea, 0xffffff],
} as const;
export type PalId = keyof typeof PAL;

export interface FlowOpts {
  shape: number;
  pal: PalId | readonly [number, number, number];
  /** Повторы узора вдоль и поперёк (вдоль круга — целое число). */
  rep?: [number, number];
  /** Скорость бега узора. */
  flow?: [number, number];
  /** Доли каналов шума: облака, жилы, ячейки, струи. */
  chan?: [number, number, number, number];
  a?: number;
  b?: number;
  /** Растворение 0..1 и мягкость его края. */
  erode?: number;
  soft?: number;
  /** Насколько середина светит поверх фона (0 — краска, 1 — свет). */
  add?: number;
  op?: number;
  /** Искажение узора облаками. */
  warp?: number;
  /** Струи поперёк (для столпов: вверх, а не вокруг). */
  turn?: boolean;
  mask?: THREE.Texture;
  /** Сдвиг узора (для отрицательных долей шума: швы лавы светятся, корка темнеет). */
  bias?: number;
  /** Насколько раскаляется середина: меньше 1 — цвет гуще, белого почти нет. */
  heat?: number;
}

const VERT = /* glsl */ `
  #ifdef FLOW_PACK
    // Пачка (flowbatch.ts): у каждого слоя свои матрица и параметры
    attribute mat4 iM;
    attribute vec4 i0;
    attribute vec4 i1;
    attribute vec4 i2;
    attribute vec4 i3;
    attribute vec4 i4;
    attribute vec4 i5;
    attribute vec4 i6;
    attribute vec4 i7;
    flat varying vec4 v0;
    flat varying vec4 v1;
    flat varying vec4 v2;
    flat varying vec4 v3;
    flat varying vec4 v4;
    flat varying vec4 v5;
    flat varying vec4 v6;
    flat varying vec4 v7;
    #define uBill i6.w
    #define uSpin i5.w
    #define modelMatrix iM
    #define modelViewMatrix (viewMatrix * iM)
    #define normalMatrix transpose(inverse(mat3(viewMatrix * iM)))
  #else
    uniform float uBill;
    uniform float uSpin;
  #endif
  varying vec2 vUv;
  varying float vRim;
  void main() {
    #ifdef FLOW_PACK
      v0 = i0; v1 = i1; v2 = i2; v3 = i3; v4 = i4; v5 = i5; v6 = i6; v7 = i7;
    #endif
    vUv = uv;
    vec4 mv;
    if (uBill > 0.5) {
      // Лицом к камере: размер берём из матрицы, поворот — свой
      mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      vec2 s = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
      float c = cos(uSpin);
      float n = sin(uSpin);
      mv.xy += mat2(c, n, -n, c) * (position.xy * s);
      vRim = 1.0;
    } else {
      mv = modelViewMatrix * vec4(position, 1.0);
      vRim = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
    }
    gl_Position = projectionMatrix * mv;
  }`;

const FRAG = /* glsl */ `
  uniform sampler2D uNoise;
  uniform sampler2D uMask;
  uniform float uTime;
  #ifdef FLOW_PACK
    flat varying vec4 v0;
    flat varying vec4 v1;
    flat varying vec4 v2;
    flat varying vec4 v3;
    flat varying vec4 v4;
    flat varying vec4 v5;
    flat varying vec4 v6;
    flat varying vec4 v7;
    #define uSeed v0.x
    #define uA v0.y
    #define uB v0.z
    #define uErode v0.w
    #define uSoft v1.x
    #define uAdd v1.y
    #define uOp v1.z
    #define uWarp v1.w
    #define uTurn v2.x
    #define uShape int(v2.y + 0.5)
    #define uBias v2.z
    #define uHeat v2.w
    #define uRep v3.xy
    #define uFlow v3.zw
    #define uChan v4
    #define uDark v5.rgb
    #define uMid v6.rgb
    #define uHot v7.rgb
  #else
    uniform float uSeed;
    uniform vec2 uRep;
    uniform vec2 uFlow;
    uniform vec4 uChan;
    uniform float uA;
    uniform float uB;
    uniform float uErode;
    uniform float uSoft;
    uniform float uAdd;
    uniform float uOp;
    uniform float uWarp;
    uniform float uTurn;
    uniform int uShape;
    uniform float uBias;
    uniform float uHeat;
    uniform vec3 uDark;
    uniform vec3 uMid;
    uniform vec3 uHot;
  #endif
  varying vec2 vUv;
  varying float vRim;
  float field(vec2 c) {
    vec2 q = c + uFlow * uTime + uSeed;
    vec2 q2 = c * 2.0 - uFlow.yx * uTime * 0.35 + uFlow * uTime * 1.5 + uSeed * 1.7;
    vec4 n1 = texture2D(uNoise, q);
    vec4 n2 = texture2D(uNoise, q2);
    if (uTurn > 0.5) {
      n1.a = texture2D(uNoise, q.yx).a;
      n2.a = texture2D(uNoise, q2.yx).a;
    }
    return uBias + dot(n1, uChan) * 0.62 + dot(n2, uChan) * 0.38;
  }
  void main() {
    vec2 c = vUv;
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float m = 1.0;
    float heat = 0.0;
    if (uShape == 0) {
      if (r > 1.0) discard;
      c = vec2(atan(p.y, p.x) * 0.15915494, r);
      float band = smoothstep(uA, uB, r);
      m = band * band * (1.0 - smoothstep(uB, min(1.0, uB + 0.06), r));
    } else if (uShape == 1) {
      m = (1.0 - smoothstep(uA, 1.0, vUv.y)) * smoothstep(0.0, uB, vUv.y + 0.001);
      m *= 0.55 + 0.45 * min(1.0, vRim * 1.6);
    } else if (uShape == 2) {
      float head = pow(max(0.0, vUv.x), 1.1) * smoothstep(1.0, 0.93, vUv.x);
      m = head * (0.22 + 0.78 * pow(max(0.0, vUv.y), 1.5));
      float edge = (vUv.y - 0.9) / 0.075;
      heat = head * exp(-edge * edge);
      m = max(m, heat);
    } else if (uShape == 3) {
      m = mix(1.0 - vRim * 0.85, 0.25 + 0.75 * vRim, uA);
    } else if (uShape == 4) {
      if (r > 1.0) discard;
      c = p * 0.5;
      // Край клуба бугрится
      r += (texture2D(uNoise, p * 0.3 + uSeed * 3.1).r - 0.35) * 0.55 * smoothstep(0.2, 0.8, r);
      m = (1.0 - smoothstep(uA, 1.0, r)) * (1.0 - smoothstep(0.82, 1.0, length(p)));
    } else if (uShape == 5) {
      // Нос закруглён
      float side = 1.0 - abs(p.x) / (sqrt(clamp(vUv.y * 9.0, 0.001, 1.0)) * (1.0 - 0.6 * vUv.y));
      float w = smoothstep(0.0, 0.25 + 0.6 * vUv.y, side);
      m = w * pow(max(0.0, 1.0 - vUv.y), uA);
      heat = w * pow(max(0.0, 1.0 - vUv.y * 1.8), 2.0) * smoothstep(0.35, 0.9, side);
    } else if (uShape == 6) {
      if (r > 1.0) discard;
      c = p * 0.5;
      m = 1.0 - smoothstep(uA, 1.0, r);
    } else if (uShape == 9) {
      vec2 q = vec2(p.x, vUv.y * (uA + 2.0) - 1.0);
      c = q * 0.5;
      // Края рвутся крупно, а не ровной лентой
      r = length(vec2(q.x, q.y - clamp(q.y, max(0.0, -uB), max(uA, -uB)))) + (texture2D(uNoise, c * 0.35 + uSeed * 2.3).r - 0.5) * 0.6;
      if (r > 1.0) discard;
      m = (1.0 - smoothstep(uB < 0.0 ? 0.2 : uB, 1.0, r)) * (1.0 - smoothstep(0.84, 1.0, abs(p.x)));
    } else if (uShape == 8) {
      c = p * 0.5;
      m = texture2D(uMask, vUv).a;
    } else {
      if (r > 1.0) discard;
      float an = atan(p.y, p.x) * 0.15915494;
      float lr = log(r + 0.06);
      c = vec2(an + lr * uB, lr * 0.55);
      float arm = 0.5 + 0.5 * sin((an * uA + lr * uB * uA) * 6.2831853 + uTime * 3.0);
      m = (1.0 - smoothstep(0.7, 1.0, r)) * smoothstep(0.0, 0.14, r) * (0.35 + 0.65 * arm);
    }
    c *= uRep;
    if (uWarp > 0.0) c += (texture2D(uNoise, c * 0.5 + uTime * 0.07 + uSeed).rg - 0.5) * uWarp;
    float n = field(c);
    float v = m * (0.3 + 1.25 * n);
    float a = smoothstep(uErode, uErode + uSoft, v);
    if (a * uOp < 0.004) discard;
    float h = clamp((v - uErode) / max(0.05, 0.95 - uErode) + heat * 0.7, 0.0, 1.0) * uHeat;
    vec3 col = h < 0.34 ? mix(uDark, uMid, h / 0.34) : mix(uMid, uHot, pow((h - 0.34) / 0.66, 1.7));
    a *= uOp;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - uAdd * smoothstep(0.3, 1.0, h)));
  }`;

/** Общие часы узора: идут вместе с эффектами (на паузе стоят). */
export const FLOW_TIME = { value: 0 };

const LOOK: THREE.ShaderMaterialParameters = {
  vertexShader: VERT,
  fragmentShader: FRAG,
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  forceSinglePass: true,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendEquation: THREE.AddEquation,
  polygonOffset: true,
  polygonOffsetFactor: -2,
};
/** Тот же шейдер для пачки слоёв: параметры — в данных каждого экземпляра, рисунок знака — один на пачку. */
export function flowPack(offset: number, mask: THREE.Texture | null): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({ ...LOOK, defines: { FLOW_PACK: 1 }, uniforms: { uNoise: { value: noiseTex() }, uTime: FLOW_TIME, uMask: { value: mask ?? noiseTex() } }, polygonOffsetFactor: offset });
  m.uniforms.uTime = FLOW_TIME;
  return m;
}

export class FlowMat extends THREE.ShaderMaterial {
  constructor() {
    super({
      uniforms: {
        uNoise: { value: noiseTex() },
        uTime: FLOW_TIME,
        uSeed: { value: 0 },
        uRep: { value: new THREE.Vector2(1, 1) },
        uFlow: { value: new THREE.Vector2(0, 0) },
        uChan: { value: new THREE.Vector4(1, 0, 0, 0) },
        uA: { value: 0 },
        uB: { value: 1 },
        uErode: { value: 0 },
        uSoft: { value: 0.25 },
        uAdd: { value: 0 },
        uOp: { value: 1 },
        uWarp: { value: 0 },
        uTurn: { value: 0 },
        uBill: { value: 0 },
        uSpin: { value: 0 },
        uShape: { value: 0 },
        uMask: { value: null },
        uBias: { value: 0 },
        uHeat: { value: 1 },
        uDark: { value: new THREE.Color() },
        uMid: { value: new THREE.Color() },
        uHot: { value: new THREE.Color() },
      },
      ...LOOK,
    });
    // Общие часы: конструктор копирует значения, а нужна одна и та же ссылка
    this.uniforms.uTime = FLOW_TIME;
    this.uniforms.uNoise.value = noiseTex();
  }
  set(o: FlowOpts): this {
    const u = this.uniforms;
    const pal = typeof o.pal === 'string' ? PAL[o.pal] : o.pal;
    u.uSeed.value = Math.random() * 7;
    u.uRep.value.set(...(o.rep ?? [1, 1]));
    u.uFlow.value.set(...(o.flow ?? [0, -0.6]));
    u.uChan.value.set(...(o.chan ?? [0.6, 0.4, 0, 0]));
    u.uA.value = o.a ?? 0.2;
    u.uB.value = o.b ?? 0.9;
    u.uErode.value = o.erode ?? 0.2;
    u.uSoft.value = o.soft ?? 0.25;
    u.uAdd.value = o.add ?? 0.7;
    u.uOp.value = o.op ?? 1;
    u.uWarp.value = DETAIL.level > 1 ? (o.warp ?? 0.18) : 0;
    u.uTurn.value = o.turn ? 1 : 0;
    u.uBill.value = o.shape === SHAPE.puff || o.shape === SHAPE.mark ? 1 : 0;
    u.uSpin.value = o.shape === SHAPE.mark ? 0 : Math.random() * 6.28;
    u.uMask.value = o.mask ?? noiseTex();
    u.uBias.value = o.bias ?? 0;
    u.uHeat.value = o.heat ?? 1;
    u.uShape.value = o.shape;
    u.uDark.value.setHex(pal[0]);
    u.uMid.value.setHex(pal[1]);
    u.uHot.value.setHex(pal[2]);
    return this;
  }
  get op() { return this.uniforms.uOp.value as number; }
  set op(v: number) { this.uniforms.uOp.value = v; }
  get erode() { return this.uniforms.uErode.value as number; }
  set erode(v: number) { this.uniforms.uErode.value = v; }
  set a(v: number) { this.uniforms.uA.value = v; }
  set b(v: number) { this.uniforms.uB.value = v; }
  get spin() { return this.uniforms.uSpin.value as number; }
  set spin(v: number) { this.uniforms.uSpin.value = v; }
  /** Перейти к другим цветам (огонь → дым): k = 0..1 от одного набора к другому. */
  blend(from: PalId, to: PalId, k: number) {
    const A = PAL[from];
    const B = PAL[to];
    KEYS.forEach((n, i) => (this.uniforms[n].value as THREE.Color).setHex(A[i]).lerp(tmp.setHex(B[i]), k));
  }
}
const KEYS = ['uDark', 'uMid', 'uHot'] as const;
const tmp = new THREE.Color();

/**
 * Материалы переиспользуются: three помнит каждый ShaderMaterial, пока его не освободят, а освобождение последнего
 * выбросило бы собранный шейдер — следующее умение дёрнуло бы кадр.
 */
const pool: FlowMat[] = [];

export type FlowMesh = THREE.Mesh<THREE.BufferGeometry, FlowMat>;
export function flow(geo: THREE.BufferGeometry, o: FlowOpts): FlowMesh {
  const mat = (pool.pop() ?? new FlowMat()).set(o);
  const m = new THREE.Mesh(geo, mat);
  const flat = o.shape === SHAPE.ring || o.shape === SHAPE.disc || o.shape === SHAPE.vortex || o.shape === SHAPE.road;
  m.renderOrder = flat ? 2 : 4;
  // Сдвиг к камере спасает лежащее на земле от мерцания, а объёмному ни к чему
  mat.polygonOffsetFactor = flat ? -2 : 0;
  // Клубы ставит лицом к камере шейдер — обычная проверка видимости их не знает
  if (o.shape === SHAPE.puff || o.shape === SHAPE.mark) m.frustumCulled = false;
  return m;
}

/** Вернуть материалы отыгравшего эффекта в запас. */
export function releaseFlow(root: THREE.Object3D) {
  root.traverse((o) => {
    if (o.userData.flowFree) return;
    const m = (o as THREE.Mesh).material;
    if (m instanceof FlowMat) {
      o.userData.flowFree = true;
      pool.push(m);
    } else if (o.userData.release) {
      // Другие детали из запаса (стайки пламени, fire.ts)
      o.userData.flowFree = true;
      (o.userData.release as () => void)();
    }
  });
}

/** Квадрат ±1 лицом к камере — для клубов. */
export const quadGeo = new THREE.PlaneGeometry(2, 2);

/** Подобрать набор по цвету: старые вызовы задают один цвет, край и накал выводим из него. */
const byColor = new Map<number, readonly [number, number, number]>();
export function palOf(hex: number): readonly [number, number, number] {
  let p = byColor.get(hex);
  if (!p) {
    const c = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl, THREE.SRGBColorSpace);
    const d = new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 1.05), hsl.l * 0.42, THREE.SRGBColorSpace);
    const h = new THREE.Color().setHSL(hsl.h, hsl.s, Math.min(0.97, hsl.l + (1 - hsl.l) * 0.78), THREE.SRGBColorSpace);
    p = [d.getHex(), hex, h.getHex()];
    byColor.set(hex, p);
  }
  return p;
}

/** Характер стихии: из каких слоёв шума узор, как бежит, насколько светит. */
export interface Nature {
  chan: [number, number, number, number];
  soft: number;
  add: number;
  speed: number;
  bias?: number;
}
export const NATURE: Record<'lava' | 'fire' | 'ice' | 'energy' | 'wind' | 'dust' | 'ink', Nature> = {
  fire: { chan: [0.55, 0.45, 0, 0], soft: 0.2, add: 0.8, speed: 1 },
  lava: { chan: [0.3, 0.35, -0.75, 0], soft: 0.16, add: 0.7, speed: 0.3, bias: 0.46 },
  ice: { chan: [0.3, 0.1, 0.6, 0], soft: 0.14, add: 0.45, speed: 0.25 },
  energy: { chan: [0.3, 0.7, 0, 0], soft: 0.22, add: 0.7, speed: 0.8 },
  wind: { chan: [0.2, 0, 0, 0.8], soft: 0.3, add: 0.35, speed: 1.4 },
  dust: { chan: [0.85, 0.15, 0, 0], soft: 0.4, add: 0, speed: 0.35 },
  // Чернила в воде: густые клубы, прожилки отсвечивают луной
  ink: { chan: [0.62, 0.38, 0, 0], soft: 0.3, add: 0.3, speed: 0.55 },
};
const PAL_NATURE: Record<PalId, keyof typeof NATURE> = {
  fire: 'fire', lava: 'lava', rage: 'fire', amber: 'fire', arcane: 'energy', ice: 'ice', frost: 'ice', raven: 'fire', shadow: 'fire', spirit: 'energy',
  wind: 'wind', steel: 'wind', gold: 'energy', blood: 'energy', dust: 'dust', smoke: 'dust', nature: 'energy', moon: 'energy', storm: 'energy', dusk: 'fire', coin: 'energy', party: 'energy', ink: 'ink', lantern: 'fire',
  elixir: 'energy', acid: 'energy', spring: 'energy', steam: 'dust',
};
const hslTmp = { h: 0, s: 0, l: 0 };
/** Стихия по набору или по цвету (жёлто-красное горит, бледное и серое пылит, голубое — лёд). */
export function natureOf(p: PalId | number): Nature {
  if (typeof p === 'string') return NATURE[PAL_NATURE[p]];
  new THREE.Color(p).getHSL(hslTmp, THREE.SRGBColorSpace);
  const { h, s, l } = hslTmp;
  if (s < 0.12 && l > 0.9) return NATURE.wind;
  if (s < 0.45 && l < 0.85) return NATURE.dust;
  return h < 0.13 || h > 0.96 ? NATURE.fire : NATURE.energy;
}
export const palette = (p: PalId | number) => (typeof p === 'string' ? PAL[p] : palOf(p));
