import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DETAIL } from './detail';
import { noiseTex } from './flow';
import { memo } from './pace';

/**
 * Заготовки обликов путей (pathLook.ts): объёмные вещи в одном щите — чёрная дыра, грозовая туча, кольцо огня (луч идёт сквозь
 * объём, поэтому они объёмны с любой стороны), — кристаллы, тлеющий камень, крылья и звери из света, шлейфы орбит.
 * Всё умеет «расти»: деталь выходит из своей опоры в свой черёд (`Matter.grow`).
 */

export type V3 = [number, number, number];
const TAU = Math.PI * 2;
/** Общие часы обликов: идут по настоящему времени, как у костров. */
export const LOOK_TIME = { value: 0 };
export const tickLooks = () => (LOOK_TIME.value = (performance.now() / 1000) % 900);

const PREMUL = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendEquation: THREE.AddEquation,
} as const;

const lin = (hex: number) => new THREE.Color(hex);

// ------------------------------------------------------------------ объёмы

/** Щит лицом к камере, на котором рисуется объём; единица — радиус объёма. Оси объёма — оси самого объекта. */
const VOL_VERT = /* glsl */ `
  varying vec3 vW;
  varying vec3 vC;
  varying mat3 vInv;
  void main() {
    vC = modelMatrix[3].xyz;
    float s = length(modelMatrix[0].xyz);
    vec3 to = normalize(cameraPosition - vC);
    vec3 right = normalize(cross(vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), to));
    vec3 up = cross(to, right);
    vW = vC + (right * position.x + up * position.y) * s * 1.04;
    // Обратный поворот объекта с масштабом: мир → оси объёма
    vInv = transpose(mat3(modelMatrix)) / (s * s);
    gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
  }`;
const VOL_HEAD = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform float uOp;
  uniform float uHot;
  varying vec3 vW;
  varying vec3 vC;
  varying mat3 vInv;
  vec3 ro, rd;
  /** Вход и выход луча из шара радиуса R; мимо — пиксель пуст. */
  vec2 shell(float R) {
    ro = vInv * (cameraPosition - vC);
    rd = normalize(vInv * (vW - cameraPosition));
    float b = dot(ro, rd);
    float h = b * b - dot(ro, ro) + R * R;
    if (h <= 0.0) discard;
    h = sqrt(h);
    return vec2(max(0.0, -b - h), -b + h);
  }
  // Ровный узор вместо случайного шума: сглаживается соседними точками, зерна не видно
  float grain() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }`;
const VOL_TAIL = /* glsl */ `
    if (al * uOp < 0.004) discard;
    gl_FragColor = vec4(col / max(al, 0.001), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * al * uOp, al * uOp * (1.0 - uAdd));`;

const steps = (a: number, b: number, c: number) => [a, b, c][DETAIL.level - 1];

/**
 * Чёрная дыра. Лучи света гнутся её тяготением (шаги по геодезической, радиус горизонта — 1), поэтому дальняя сторона диска видна
 * дугой над и под чёрным шаром, а вокруг него горит кольцо захваченного света. Диск — в плоскости xz объекта.
 */
const HOLE = () => /* glsl */ `
  ${VOL_HEAD}
  #define uAdd 0.0
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uHotC;
  uniform float uGrow;
  const float B = 7.0;
  void main() {
    vec2 io = shell(1.0);
    // Единицы дыры: горизонт = 1, край диска ≈ 6,4
    vec3 p = (ro + rd * io.x) * B;
    vec3 v = rd;
    vec3 h0 = cross(p, v);
    float h2 = dot(h0, h0);
    vec3 col = vec3(0.0);
    float al = 0.0;
    float rmin = 99.0;
    float fell = 0.0;
    p += v * grain() * 0.22;
    float R1 = mix(2.0, 6.5, uGrow);
    for (int i = 0; i < ${steps(26, 40, 54)}; i++) {
      float r2 = dot(p, p);
      float r = sqrt(r2);
      rmin = min(rmin, r);
      if (r < 1.03) { fell = 1.0; break; }
      if (r > B * 1.02 && dot(p, v) > 0.0) break;
      float dt = clamp(r * 0.17, 0.07, 0.7);
      v += -1.5 * h2 * p / (r2 * r2 * r) * dt;
      vec3 q = p + v * dt;
      // Дымка над диском и сполохи вдоль оси
      float haze = exp(-abs(p.y) * 2.6) * smoothstep(B, 2.6, r) * 0.05 + exp(-length(p.xz) * (3.4 - uHot * 1.4)) * smoothstep(6.8, 1.6, abs(p.y)) * (0.05 + uHot * 0.35);
      float ha = clamp(haze * dt * 2.0, 0.0, 1.0) * (1.0 - al);
      col += uMid * 1.25 * ha;
      al += ha * 0.8;
      if (p.y * q.y < 0.0) {
        vec3 c = mix(p, q, p.y / (p.y - q.y));
        float rr = length(c.xz);
        if (rr > 2.05 && rr < R1) {
          float an = atan(c.z, c.x) * 0.15915494;
          float k = (rr - 2.05) / (R1 - 2.05);
          // Внутренние витки бегут быстрее: два слоя с разной скоростью, оба затягивает внутрь
          float s1 = texture2D(uNoise, vec2(an + uTime * 0.16 - log(rr) * 0.55, rr * 0.105 + uTime * 0.02)).a;
          float s2 = texture2D(uNoise, vec2(an * 2.0 + uTime * 0.42 - log(rr) * 0.9, rr * 0.2 + uTime * 0.035)).a;
          float cl = texture2D(uNoise, vec2(an + uTime * 0.1 - log(rr) * 0.4, rr * 0.06)).r;
          float d = (s1 * 0.6 + s2 * 0.45) * (0.45 + cl * 1.05);
          d = smoothstep(0.16 + k * 0.2, 0.62 + k * 0.12, d) * smoothstep(0.0, 0.05, k) * (1.0 - smoothstep(0.62, 1.0, k + (cl - 0.5) * 0.5));
          // Сторона, что летит к нам, ярче
          float dop = 1.0 + 0.75 * dot(normalize(vec3(-c.z, 0.0, c.x)), -v);
          vec3 tone = mix(uHotC * 1.9, uMid * 1.35, smoothstep(0.0, 0.34, k));
          tone = mix(tone, uDeep, smoothstep(0.34, 0.95, k));
          tone *= dop * dop * (0.85 + s2 * 0.75) * (1.0 + uHot * 0.9);
          float a = clamp(d * 0.95, 0.0, 1.0) * (1.0 - al);
          col += tone * a;
          al += a;
          if (al > 0.985) break;
        }
      }
      p = q;
    }
    // Кольцо захваченного света и тень вокруг шара — дыра читается и на белом песке
    float rd2 = (rmin - 1.56) * 7.5;
    float ring = exp(-rd2 * rd2) * (1.0 - fell);
    float ra = clamp(ring * 1.1, 0.0, 1.0) * (1.0 - al);
    col += (uHotC * 1.6 + 0.35) * ra;
    al += ra;
    float dark = max(fell, smoothstep(3.6, 1.5, rmin) * 0.72);
    al += dark * (1.0 - al);
    ${VOL_TAIL}
  }`;

/** Грозовая туча: шары, рваные шумом, сверху светлее; внутри вспыхивает молния (uBolt: место и сила). */
const STORM = () => /* glsl */ `
  ${VOL_HEAD}
  #define uAdd 0.0
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uHotC;
  uniform float uGrow;
  uniform vec4 uBolt;
  float puff(vec3 p, vec3 c, float r) { return 1.0 - length((p - c) * vec3(1.0, 1.35, 1.0)) / r; }
  float cloud(vec3 p) {
    float d = puff(p, vec3(0.0, -0.02, 0.0), 0.56);
    d = max(d, puff(p, vec3(0.42, -0.1, 0.05), 0.42));
    d = max(d, puff(p, vec3(-0.44, -0.08, -0.04), 0.44));
    d = max(d, puff(p, vec3(0.16, 0.2, -0.1), 0.42));
    d = max(d, puff(p, vec3(-0.2, 0.16, 0.12), 0.4));
    d = max(d, puff(p, vec3(0.1, -0.06, 0.4), 0.36));
    d = max(d, puff(p, vec3(-0.12, -0.08, -0.42), 0.36));
    vec3 q = p + vec3(uTime * 0.05, 0.0, 0.0);
    float n = texture2D(uNoise, q.xy * 0.55 + q.z * vec2(0.31, 0.17)).r * 0.6 + texture2D(uNoise, q.zy * 1.25 + q.x * vec2(0.23, 0.41) - uTime * 0.02).r * 0.4;
    return d * uGrow * 1.25 + (n - 0.56) * 0.95 - (1.0 - uGrow) * 0.6;
  }
  void main() {
    vec2 io = shell(1.0);
    float st = (io.y - io.x) / ${steps(9, 14, 20)}.0;
    vec3 p = ro + rd * (io.x + st * grain());
    vec3 col = vec3(0.0);
    float al = 0.0;
    vec3 sun = normalize(vInv * vec3(0.35, 1.0, 0.45));
    for (int i = 0; i < ${steps(9, 14, 20)}; i++) {
      float d = cloud(p);
      if (d > 0.0) {
        // Свет сверху: чем толще туча над точкой, тем темнее; низ — почти чёрный
        float over = max(0.0, cloud(p + sun * 0.16)) + max(0.0, cloud(p + sun * 0.36)) * 0.8;
        float lit = exp(-over * 2.6) * (0.55 + 0.45 * smoothstep(-0.5, 0.5, p.y)) + 0.12 * texture2D(uNoise, p.xz * 1.4 + p.y).r;
        float a = clamp(d * st * 24.0, 0.0, 1.0) * (1.0 - al);
        vec3 c = mix(uDeep, uMid, clamp(lit, 0.0, 1.0));
        vec3 e = p - uBolt.xyz;
        c += uHotC * uBolt.w * exp(-dot(e, e) * 5.5) * 3.2 + uHotC * uHot * 0.25;
        col += c * a;
        al += a;
        if (al > 0.98) break;
      }
      p += rd * st;
    }
    ${VOL_TAIL}
  }`;

/** Кольцо живого пламени (плоскость xy объекта): огонь течёт вокруг и срывается наружу. */
const PLASMA = () => /* glsl */ `
  ${VOL_HEAD}
  #define uAdd 0.45
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uHotC;
  uniform float uGrow;
  void main() {
    vec2 io = shell(1.0);
    float st = (io.y - io.x) / ${steps(10, 16, 22)}.0;
    vec3 p = ro + rd * (io.x + st * grain());
    vec3 col = vec3(0.0);
    float al = 0.0;
    vec3 upv = normalize(vInv * vec3(0.0, 1.0, 0.0));
    for (int i = 0; i < ${steps(10, 16, 22)}; i++) {
      float r = length(p.xy);
      float an = atan(p.y, p.x) * 0.15915494;
      // Кольцо разгорается по кругу
      float arc = smoothstep(0.0, 0.06, uGrow * 1.08 - fract(an + 0.25));
      float off = r - 0.56;
      float up = dot(p / max(r, 0.01), upv);
      float w = mix(0.13, 0.2 + 0.2 * smoothstep(-0.4, 1.0, up) + uHot * 0.1, smoothstep(-0.05, 0.05, off));
      float d = 1.0 - length(vec2(off / w, p.z / 0.15));
      if (d > -0.9) {
        float n = texture2D(uNoise, vec2(an * 2.0 + uTime * 0.09, off * 0.85 - uTime * 0.55 + p.z * 0.35)).r * 0.6 + texture2D(uNoise, vec2(an * 5.0 - uTime * 0.12, off * 1.7 - uTime * 1.05)).g * 0.55;
        d = (d * 0.9 + (n - 0.48) * 1.5) * arc;
        if (d > 0.02) {
          float a = clamp(d * st * 15.0, 0.0, 1.0) * (1.0 - al);
          vec3 c = mix(uDeep, uMid, smoothstep(0.0, 0.4, d));
          c = mix(c, uHotC * 1.7, smoothstep(0.42, 1.0, d));
          col += c * a;
          al += a;
          if (al > 0.97) break;
        }
      }
      p += rd * st;
    }
    ${VOL_TAIL}
  }`;

export type VolumeKind = 'hole' | 'storm' | 'plasma';
const quad = new THREE.PlaneGeometry(2, 2);
quad.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.5);
export type Volume = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
/** Объём в щите: deep — тёмный край, mid — тело, hot — накал. Размер (радиус) — масштабом, наклон — поворотом объекта. */
export function volume(kind: VolumeKind, deep: number, mid: number, hot: number): Volume {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uNoise: { value: noiseTex() }, uTime: LOOK_TIME, uOp: { value: 1 }, uHot: { value: 0 }, uGrow: { value: 1 },
      uDeep: { value: lin(deep) }, uMid: { value: lin(mid) }, uHotC: { value: lin(hot) }, uBolt: { value: new THREE.Vector4() },
    },
    vertexShader: VOL_VERT,
    fragmentShader: kind === 'hole' ? HOLE() : kind === 'storm' ? STORM() : PLASMA(),
    ...PREMUL,
  });
  m.uniforms.uTime = LOOK_TIME;
  const o = new THREE.Mesh(quad, m);
  o.userData.noBake = o.userData.noAO = true;
  o.renderOrder = 4;
  return o;
}

// ------------------------------------------------------------------ вещество: самоцвет, тлеющий камень, свет

/** Одна деталь составной формы: сама форма, место, поворот, масштаб, черёд роста 0…1; опора — её начало координат. */
export type Piece = [THREE.BufferGeometry, V3?, V3?, (number | V3)?, number?];

const M4 = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const P = new THREE.Vector3();
/**
 * Слить детали в одну форму. У каждой вершины — опора детали и её черёд (`piv`), место вдоль детали 0…1 (`along`, по оси y), отлёт от
 * тела у крыльев (`flap`, если задан в исходной форме). flat — гранёные нормали.
 */
export function pieces(list: Piece[], flat = false): THREE.BufferGeometry {
  const geos = list.map(([g0, p = [0, 0, 0], r = [0, 0, 0], s = 1, order = 0]) => {
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'flap') g.deleteAttribute(k);
    const pos = g.attributes.position;
    const n = pos.count;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < n; i++) {
      lo = Math.min(lo, pos.getY(i));
      hi = Math.max(hi, pos.getY(i));
    }
    const along = new Float32Array(n);
    for (let i = 0; i < n; i++) along[i] = (pos.getY(i) - lo) / Math.max(1e-5, hi - lo);
    Q.setFromEuler(new THREE.Euler(...r));
    M4.compose(P.set(...p), Q, typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));
    g.applyMatrix4(M4);
    // Зеркальная деталь: развернуть грани
    if (M4.determinant() < 0) flip(g);
    const piv = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) piv.set([p[0], p[1], p[2], order], i * 4);
    g.setAttribute('piv', new THREE.BufferAttribute(piv, 4));
    g.setAttribute('along', new THREE.BufferAttribute(along, 1));
    if (!g.attributes.flap) g.setAttribute('flap', new THREE.BufferAttribute(new Float32Array(n), 1));
    if (flat) g.computeVertexNormals();
    return g;
  });
  const out = mergeGeometries(geos)!;
  for (const g of geos) g.dispose();
  return out;
}
function flip(g: THREE.BufferGeometry) {
  for (const k of Object.keys(g.attributes)) {
    const a = g.attributes[k] as THREE.BufferAttribute;
    const w = a.itemSize;
    const arr = a.array as Float32Array;
    for (let i = 0; i < a.count; i += 3)
      for (let j = 0; j < w; j++) {
        const x = arr[(i + 1) * w + j];
        arr[(i + 1) * w + j] = arr[(i + 2) * w + j];
        arr[(i + 2) * w + j] = x;
      }
  }
}

const MATTER_VERT = /* glsl */ `
  attribute vec4 piv;
  attribute float along;
  attribute float flap;
  uniform float uTime;
  uniform float uGrow;
  uniform float uBob;
  uniform float uSpread;
  uniform float uFlap;
  uniform float uPhase;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vP;
  varying float vA;
  varying float vK;
  #ifdef MOON
    varying mat3 vB;
  #endif
  void main() {
    // Каждая деталь выходит из опоры в свой черёд, с лёгким перелётом
    float k = clamp(uGrow * 1.7 - piv.w * 0.7, 0.0, 1.0);
    float q = k - 1.0;
    float kk = 1.0 + 2.4 * q * q * q + 1.4 * q * q;
    vec3 p = position - piv.xyz;
    vec3 n = normal;
    float ph = uPhase;
    #ifdef USE_INSTANCING
      ph += float(gl_InstanceID) * 1.9;
    #endif
    if (flap != 0.0) {
      // Взмах: дальше от тела — позже и сильнее
      float w = sin(uTime * uFlap + ph - abs(flap) * 1.1) * 0.75 + 0.18;
      float a = w * (0.6 + 0.5 * abs(flap)) * sign(flap);
      float c = cos(a), s = sin(a);
      p.xy = mat2(c, s, -s, c) * p.xy;
      n.xy = mat2(c, s, -s, c) * n.xy;
    }
    p = p * kk + piv.xyz;
    vec3 out3 = normalize(vec3(piv.x, piv.y * 0.6 + 0.12, piv.z * 0.4) + 1e-4);
    p += out3 * (sin(uTime * 1.7 + piv.w * 17.0 + ph) * uBob + uSpread * (0.7 + 0.3 * piv.w));
    #ifdef USE_INSTANCING
      p = (instanceMatrix * vec4(p, 1.0)).xyz;
      n = mat3(instanceMatrix) * n;
    #endif
    vA = along;
    vK = k;
    vP = position;
    #ifdef MOON
      vB = normalMatrix;
    #endif
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vN = normalize(normalMatrix * n);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const MATTER_HEAD = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform float uOp;
  uniform float uHot;
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uHotC;
  uniform vec4 uCut;
  uniform float uTile;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vP;
  varying float vA;
  varying float vK;
  float tri(vec3 p, float s) {
    s *= uTile;
    vec3 w = abs(vN) + 0.01;
    return (texture2D(uNoise, p.yz * s).g * w.x + texture2D(uNoise, p.zx * s).g * w.y + texture2D(uNoise, p.xy * s).g * w.z) / (w.x + w.y + w.z);
  }`;
/** Самоцвет: тёмная глубина, белые трещинки внутри, светлые рёбра и блики. */
const GEM = /* glsl */ `
  ${MATTER_HEAD}
  void main() {
    vec3 N = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
    float nv = clamp(dot(N, vV), 0.0, 1.0);
    float fr = pow(1.0 - nv, 2.2);
    // Трещины лежат в глубине: сдвигаются со взглядом
    vec3 q = vP + (vV - N * nv) * 0.05;
    float cr = tri(q, 1.6);
    float vein = smoothstep(0.62, 0.95, cr);
    vec3 c = mix(uDeep, uMid, clamp(0.16 + vA * 0.62 + (cr - 0.4) * 0.5 + N.y * 0.18, 0.0, 1.0));
    // Свет сквозь камень с дальней стороны
    c += uMid * pow(clamp(dot(-N, normalize(vec3(0.3, 0.8, 0.45))) * 0.5 + 0.5, 0.0, 1.0), 2.0) * 0.35;
    c = mix(c, uHotC, clamp(fr * 0.75 + vein * 0.32 + smoothstep(0.72, 1.0, vA) * 0.3, 0.0, 1.0));
    float sp = pow(clamp(dot(N, normalize(vec3(0.35, 0.8, 0.5) + vV)), 0.0, 1.0), 46.0) + 0.6 * pow(clamp(dot(N, normalize(vec3(-0.6, 0.35, 0.6) + vV)), 0.0, 1.0), 70.0);
    c += uHotC * sp * 1.3 + uMid * uHot * (0.5 + 0.8 * vA) + uHotC * (1.0 - vK) * 1.5;
    gl_FragColor = vec4(c, uOp);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
/** Тлеющий камень: базальт, в трещинах — лава (uHot добавляет жару). */
const ROCK = /* glsl */ `
  ${MATTER_HEAD}
  void main() {
    vec3 N = normalize(vN);
    vec3 L = normalize((viewMatrix * vec4(0.35, 0.8, 0.5, 0.0)).xyz);
    float g = tri(vP, 2.3);
    float g2 = tri(vP + 3.7, 1.1);
    vec3 c = uDeep * (0.55 + 0.75 * g) * (0.42 + 0.85 * clamp(dot(N, L) * 0.6 + 0.4, 0.0, 1.0));
    float cr = 1.0 - smoothstep(0.0, 0.11, abs(g2 - 0.46));
    float br = 0.72 + 0.28 * sin(uTime * 2.1 + vP.y * 7.0 + vP.x * 5.0);
    float h = cr * br * (0.85 + uHot) + smoothstep(0.35, 0.0, vA) * 0.5 * g + (1.0 - vK) * 1.4;
    c = mix(c, uMid, clamp(h * 1.2, 0.0, 1.0));
    c += uHotC * pow(clamp(h, 0.0, 1.6), 3.0) * 0.8;
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
/** Свет: крылья, стрелы, духи. Край горит, по телу бегут струи, кончик тает; uCut — плоскость, за которой дух рассеивается. */
const LIGHT = /* glsl */ `
  ${MATTER_HEAD}
  void main() {
    vec3 N = normalize(vN);
    float nv = abs(dot(N, vV));
    float fr = pow(1.0 - nv, 1.6);
    float n = texture2D(uNoise, vec2(vP.x * 0.9 + vP.z * 0.6, vP.y * 0.5 - vP.z * 0.3 - uTime * 0.22)).r;
    float g = tri(vP - vec3(0.0, uTime * 0.12, 0.0), 0.9);
    float cut = uCut.w > -90.0 ? smoothstep(0.0, 0.3, dot(vP, uCut.xyz) + uCut.w + (n - 0.5) * 0.5) : 1.0;
    float a = (0.42 + 0.5 * fr + (g - 0.4) * 0.45) * smoothstep(1.02, 0.7, vA + (n - 0.5) * 0.35) * cut;
    a = clamp(a + uHot * 0.35 * cut, 0.0, 1.0) * smoothstep(0.0, 0.15, vK);
    if (a * uOp < 0.01) discard;
    vec3 c = mix(uDeep, uMid, clamp(0.12 + g * 1.0 + fr * 0.3, 0.0, 1.0));
    c = mix(c, uHotC * 1.15, clamp(fr * 0.42 + (1.0 - vA) * 0.12 + smoothstep(0.6, 0.95, g) * 0.42 + uHot * 0.35 + (1.0 - vK), 0.0, 1.0));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a * uOp, a * uOp * 0.72);
  }`;

/** Луна: моря и кратеры с тенью от света, край тени медленно ползёт — видна фаза. */
const MOON = /* glsl */ `
  ${MATTER_HEAD}
  varying mat3 vB;
  float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.103, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  /** Кратеры на шаре: наклон стенок (xyz) и насколько глубоко (w). */
  vec4 pits(vec3 q, float s, float dens) {
    vec3 c = q * s, f = floor(c);
    vec4 o = vec4(0.0);
    for (int i = 0; i < 27; i++) {
      vec3 g = f + vec3(float(i % 3), float((i / 3) % 3), float(i / 9)) - 1.0;
      float h = h31(g);
      if (h > dens) continue;
      vec3 at = normalize(g + 0.2 + 0.6 * vec3(h31(g + 7.1), h31(g + 13.7), h31(g + 29.3)));
      vec3 d = q - at;
      float r = (0.16 + 0.3 * h31(g + 41.0)) / s * 1.6;
      float k = length(d) / r;
      if (k > 1.35) continue;
      // Чаша, вал по краю и пологий склон снаружи
      float w = k < 1.0 ? k * k : -(1.35 - k) * 2.4;
      o.xyz += normalize(d + 1e-4) * w * smoothstep(1.35, 1.15, k);
      o.w += (1.0 - smoothstep(0.72, 0.98, k)) * 0.8 - smoothstep(0.82, 1.0, k) * (1.0 - smoothstep(1.0, 1.3, k)) * 0.5;
    }
    return o;
  }
  void main() {
    vec3 q = normalize(vP);
    vec3 w3 = q * q;
    float sea = (texture2D(uNoise, q.xy * 0.24 + 0.1).r * w3.z + texture2D(uNoise, q.zy * 0.24 + 0.4).r * w3.x + texture2D(uNoise, q.xz * 0.24 + 0.7).r * w3.y);
    float fine = (texture2D(uNoise, q.xy * 1.5).r * w3.z + texture2D(uNoise, q.zy * 1.5).r * w3.x + texture2D(uNoise, q.xz * 1.5).r * w3.y);
    vec4 a = pits(q, 2.6, 0.55), b = pits(q, 6.5, 0.5);
    vec3 dent = a.xyz * 0.42 + b.xyz * 0.07;
    float dip = a.w * 0.6 + b.w * 0.4;
    vec3 N = normalize(vN + vB * dent * 0.9);
    vec3 c = mix(uMid, uHotC, smoothstep(0.34, 0.6, sea)) * (0.86 + fine * 0.28) * (1.0 - clamp(dip, -0.3, 1.0) * 0.26);
    float ph = dot(N, normalize(vec3(sin(uTime * 0.13) * 0.85 - 0.15, 0.4, 0.75)));
    c = mix(uDeep, c * 1.05, smoothstep(-0.18, 0.62, ph));
    float fr = pow(1.0 - clamp(dot(normalize(vN), vV), 0.0, 1.0), 2.8);
    c += uHotC * (fr * 0.6 + uHot * 0.4 + (1.0 - vK));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export type MatterKind = 'gem' | 'rock' | 'light' | 'moon';
const SHADER: Record<MatterKind, string> = { gem: GEM, rock: ROCK, light: LIGHT, moon: MOON };
export class Matter extends THREE.ShaderMaterial {
  constructor(kind: MatterKind, deep: number, mid: number, hot: number, o: { op?: number; bob?: number; phase?: number; flap?: number; cut?: [number, number, number, number]; tile?: number } = {}) {
    super({
      uniforms: {
        uNoise: { value: noiseTex() }, uTime: LOOK_TIME, uOp: { value: o.op ?? 1 }, uHot: { value: 0 }, uGrow: { value: 1 }, uBob: { value: o.bob ?? 0 }, uSpread: { value: 0 },
        uFlap: { value: o.flap ?? 0 }, uPhase: { value: o.phase ?? 0 }, uTile: { value: o.tile ?? 1 }, uCut: { value: new THREE.Vector4(...(o.cut ?? [0, 0, 0, -99])) },
        uDeep: { value: lin(deep) }, uMid: { value: lin(mid) }, uHotC: { value: lin(hot) },
      },
      vertexShader: MATTER_VERT,
      fragmentShader: SHADER[kind],
      defines: kind === 'moon' ? { MOON: 1 } : {},
      ...(kind === 'light' ? { ...PREMUL, side: THREE.DoubleSide, forceSinglePass: true } : {}),
    });
    this.uniforms.uTime = LOOK_TIME;
    this.uniforms.uNoise.value = noiseTex();
  }
  set grow(v: number) { this.uniforms.uGrow.value = v; }
  set hot(v: number) { this.uniforms.uHot.value = v; }
  set op(v: number) { this.uniforms.uOp.value = v; }
  set spread(v: number) { this.uniforms.uSpread.value = v; }
  set flap(v: number) { this.uniforms.uFlap.value = v; }
}

/** Одинаковые вещи, кружащие вокруг героя, — одной отрисовкой; места задаются в мировых координатах. */
export class Swarm {
  readonly mesh: THREE.InstancedMesh;
  constructor(geo: THREE.BufferGeometry, readonly mat: THREE.Material, readonly n: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noBake = this.mesh.userData.noAO = true;
    this.mesh.matrixAutoUpdate = this.mesh.matrixWorldAutoUpdate = false;
  }
  set(i: number, at: THREE.Vector3, q: THREE.Quaternion, s: number, stretch = 1) {
    this.mesh.setMatrixAt(i, M4.compose(at, q, P.set(s, s, s * stretch)));
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.mesh.dispose();
  }
}

// ------------------------------------------------------------------ шлейфы

/**
 * Шлейфы за тем, что кружит вокруг героя: ленты в мировых координатах. Герой бежит — хвосты остаются позади него сами.
 * Ширину ленты к камере разворачивает шейдер; узор — бегущий шум, к хвосту рвётся.
 */
const LINKS = 16;
const STEP = 0.034;
export class Tails {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Своя прозрачность шлейфа. */
  readonly base: number;
  private pts: Float32Array;
  private pos: THREE.BufferAttribute;
  private tan: THREE.BufferAttribute;
  private acc = 0;
  private fresh = true;
  /** n лент; w — ширина у головы, м; deep/mid/hot — цвета; add — насколько светит поверх фона. */
  constructor(readonly n: number, w: number, deep: number, mid: number, hot: number, o: { add?: number; torn?: number; op?: number } = {}) {
    this.base = o.op ?? 1;
    const V = n * LINKS * 2;
    const g = new THREE.BufferGeometry();
    this.pts = new Float32Array(n * LINKS * 3);
    this.pos = new THREE.BufferAttribute(new Float32Array(V * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.tan = new THREE.BufferAttribute(new Float32Array(V * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array(V * 3);
    const idx: number[] = [];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < LINKS; j++) {
        const v = (i * LINKS + j) * 2;
        uv.set([j / (LINKS - 1), -1, i * 0.37, j / (LINKS - 1), 1, i * 0.37], v * 3);
        if (j < LINKS - 1) idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    g.setAttribute('position', this.pos);
    g.setAttribute('tangent3', this.tan);
    g.setAttribute('link', new THREE.BufferAttribute(uv, 3));
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      uniforms: { uNoise: { value: noiseTex() }, uTime: LOOK_TIME, uW: { value: w }, uOp: { value: o.op ?? 1 }, uAdd: { value: o.add ?? 0.6 }, uTorn: { value: o.torn ?? 0.5 }, uDeep: { value: lin(deep) }, uMid: { value: lin(mid) }, uHotC: { value: lin(hot) } },
      vertexShader: /* glsl */ `
        attribute vec3 tangent3;
        attribute vec3 link;
        uniform float uW;
        varying vec3 vL;
        void main() {
          vL = link;
          vec3 side = cross(tangent3, normalize(cameraPosition - position));
          side /= max(length(side), 1e-4);
          // Нос закруглён, хвост сходит в нить
          float w = uW * pow(1.0 - link.x, 0.8) * smoothstep(-0.02, 0.09, link.x);
          // У самой камеры лента не разрастается на полэкрана
          w *= smoothstep(0.8, 3.4, distance(cameraPosition, position));
          gl_Position = projectionMatrix * viewMatrix * vec4(position + side * link.y * w, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uNoise;
        uniform float uTime;
        uniform float uOp;
        uniform float uAdd;
        uniform float uTorn;
        uniform vec3 uDeep;
        uniform vec3 uMid;
        uniform vec3 uHotC;
        varying vec3 vL;
        void main() {
          float u = vL.x, v = abs(vL.y);
          float n = texture2D(uNoise, vec2(vL.y * 0.16 + vL.z, u * 0.75 - uTime * 0.9)).r * 0.65 + texture2D(uNoise, vec2(vL.y * 0.3 - vL.z, u * 1.7 - uTime * 1.6)).g * 0.35;
          float d = (1.0 - v) * (1.0 - u * 0.55) + (n - 0.5) * uTorn * (0.4 + u * 1.5) - u * 0.32;
          float a = smoothstep(0.0, 0.3, d) * (1.0 - smoothstep(0.75, 1.0, u)) * uOp;
          if (a < 0.006) discard;
          float h = clamp(d * 1.15 - u * 0.3, 0.0, 1.0);
          vec3 c = mix(uDeep, uMid, smoothstep(0.0, 0.42, h));
          c = mix(c, uHotC * 1.5, smoothstep(0.45, 0.95, h));
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - uAdd * smoothstep(0.25, 0.9, h)));
        }`,
      ...PREMUL,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    });
    m.uniforms.uTime = LOOK_TIME;
    m.uniforms.uNoise.value = noiseTex();
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.userData.noBake = this.mesh.userData.noAO = true;
    // Точки — в мировых координатах: место родителя не нужно
    this.mesh.matrixAutoUpdate = this.mesh.matrixWorldAutoUpdate = false;
  }
  set op(v: number) { this.mesh.material.uniforms.uOp.value = v; }
  /** Начать заново (герой появился в другом месте). */
  reset() {
    this.fresh = true;
  }
  /** Одну ленту начать с нового места. */
  restart(i: number, at: THREE.Vector3) {
    for (let j = 0; j < LINKS; j++) at.toArray(this.pts, (i * LINKS + j) * 3);
  }
  /** heads — где сейчас головы лент (мировые координаты). */
  update(dt: number, heads: readonly THREE.Vector3[]) {
    const p = this.pts;
    const h0 = heads[0];
    if (!this.fresh && h0 && (h0.x - p[0]) ** 2 + (h0.y - p[1]) ** 2 + (h0.z - p[2]) ** 2 > 16) this.fresh = true;
    if (this.fresh) {
      for (let i = 0; i < this.n; i++) for (let j = 0; j < LINKS; j++) heads[i].toArray(p, (i * LINKS + j) * 3);
      this.fresh = false;
      this.acc = 0;
    }
    this.acc += Math.min(dt, STEP * LINKS);
    let shift = 0;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      shift++;
    }
    shift = Math.min(shift, LINKS - 1);
    for (let i = 0; i < this.n; i++) {
      const o = i * LINKS * 3;
      const h = heads[i];
      if (shift) {
        const [ax, ay, az] = [p[o], p[o + 1], p[o + 2]];
        p.copyWithin(o + shift * 3, o, o + (LINKS - shift) * 3);
        // Между прежним местом и новым — ровно, без излома
        for (let j = 1; j < shift; j++) {
          const k = j / shift;
          p[o + j * 3] = h.x + (ax - h.x) * k;
          p[o + j * 3 + 1] = h.y + (ay - h.y) * k;
          p[o + j * 3 + 2] = h.z + (az - h.z) * k;
        }
      }
      h.toArray(p, o);
      for (let j = 0; j < LINKS; j++) {
        const a = o + Math.max(0, j - 1) * 3;
        const b = o + Math.min(LINKS - 1, j + 1) * 3;
        const [tx, ty, tz] = [p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]];
        const v = (i * LINKS + j) * 2;
        const q = o + j * 3;
        for (let s = 0; s < 2; s++) {
          this.pos.setXYZ(v + s, p[q], p[q + 1], p[q + 2]);
          this.tan.setXYZ(v + s, tx, ty, tz);
        }
      }
    }
    this.pos.needsUpdate = this.tan.needsUpdate = true;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** Слить крашеные детали: цвет — в вершинах, одна отрисовка. */
export type Daub = [THREE.BufferGeometry, number, V3?, V3?, (number | V3)?];
export function painted(list: Daub[]): THREE.BufferGeometry {
  const c = new THREE.Color();
  const geos = list.map(([g0, hex, p = [0, 0, 0], r = [0, 0, 0], s = 1]) => {
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.applyMatrix4(M4.compose(P.set(...p), Q.setFromEuler(new THREE.Euler(...r)), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s)));
    if (M4.determinant() < 0) flip(g);
    c.set(hex);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  });
  const out = mergeGeometries(geos)!;
  for (const g of geos) g.dispose();
  return out;
}

// ------------------------------------------------------------------ формы

const forms = new Map<string, THREE.BufferGeometry>();
/** Общая форма облика: собирается один раз. */
export function form(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const k = `${key}|${DETAIL.level}`;
  return memo(forms, k, make);
}

/** Гранёный кристалл: остриё вверх, основание в нуле; sk — скос вершины, n — граней. */
export const shardGeo = (r: number, h: number, n = 5, sk = 0.25) =>
  form(`shard|${r}|${h}|${n}|${sk}`, () => {
    const rows: [number, number][] = [[0.3, 0], [0.86, 0.16], [1, 0.4], [0.82, 0.68], [0, 1]];
    const pos: number[] = [];
    const at = (j: number, i: number): V3 => {
      const [k, y] = rows[j];
      const a = ((i % n) / n) * TAU + j * 0.18;
      const q = r * k * (1 + Math.sin((i % n) * 2.7 + j) * 0.12);
      return [Math.cos(a) * q + (y > 0.6 ? sk * r * (y - 0.6) * 2 : 0), y * h, Math.sin(a) * q];
    };
    for (let j = 0; j < rows.length - 1; j++)
      for (let i = 0; i < n; i++) {
        const [a, b, c, d] = [at(j, i), at(j, i + 1), at(j + 1, i), at(j + 1, i + 1)];
        pos.push(...a, ...c, ...b);
        if (rows[j + 1][0]) pos.push(...b, ...c, ...d);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  });

/** Изогнутый клык или коготь: растёт из нуля вверх и загибается к +z. */
export const fangHorn = (r: number, h: number, bend: number) =>
  form(`fh|${r}|${h}|${bend}`, () => {
    const [n, m] = [7, 9];
    const pos: number[] = [];
    const at = (j: number, i: number): V3 => {
      const t = j / m;
      const a = t * bend;
      const [y, z] = bend ? [(Math.sin(a) / bend) * h, ((1 - Math.cos(a)) / bend) * h] : [t * h, 0];
      const q = r * Math.pow(1 - t, 0.7) * (1 + 0.1 * Math.cos((i / n) * TAU * 2));
      const b = (i / n) * TAU;
      return [Math.cos(b) * q, y - Math.sin(b) * q * Math.sin(a), z + Math.sin(b) * q * Math.cos(a)];
    };
    for (let j = 0; j < m; j++)
      for (let i = 0; i < n; i++) {
        const [a, b, c, d] = [at(j, i), at(j, i + 1), at(j + 1, i), at(j + 1, i + 1)];
        pos.push(...a, ...c, ...b, ...b, ...c, ...d);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  });

/** Перо или лист света: плоская форма по точкам в плоскости xy. */
const Q90 = -Math.PI / 2;

/** Крыло птицы или бабочки для взмаха: у вершин — отлёт от тела (знак — сторона). span — размах одного крыла. */
function winged(g: THREE.BufferGeometry, span: number, side: number): THREE.BufferGeometry {
  const p = g.attributes.position;
  const f = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) f[i] = side * Math.max(0.02, Math.min(1.6, Math.abs(p.getX(i)) / span));
  g.setAttribute('flap', new THREE.BufferAttribute(f, 1));
  return g;
}
/** Призрачный ворон носом к +z: размах около метра. */
export const birdGeo = (feather: (len: number, w: number) => THREE.BufferGeometry) =>
  form('bird', () => {
    const list: Piece[] = [
      [new THREE.SphereGeometry(1, 10, 8), [0, 0, 0], [0, 0, 0], [0.062, 0.06, 0.17]],
      [new THREE.SphereGeometry(1, 10, 8), [0, 0.035, 0.175], [0, 0, 0], [0.05, 0.048, 0.06]],
      [new THREE.ConeGeometry(0.022, 0.1, 6), [0, 0.028, 0.255], [Math.PI / 2 + 0.15, 0, 0]],
    ];
    for (let i = -2; i <= 2; i++) list.push([feather(0.26 - Math.abs(i) * 0.02, 0.034), [i * 0.012, -0.005, -0.12], [Q90, 0, -i * 0.17]]);
    for (const s of [-1, 1]) {
      const w: Piece[] = [];
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        w.push([feather(0.2 + Math.sin(0.35 + t * 1.9) * 0.16, 0.036), [s * (0.03 + t * 0.27), 0.012 - i * 0.0015, 0.07 - t * t * 0.03], [Q90, 0, -s * (0.12 + t * 1.25)]]);
      }
      for (let i = 0; i < 6; i++) w.push([feather(0.13, 0.03), [s * (0.03 + i * 0.05), 0.022, 0.085 - i * 0.004], [Q90, 0, -s * (0.1 + i * 0.16)]]);
      list.push([winged(pieces(w), 0.5, s)]);
    }
    return pieces(list);
  });
/** Бабочка носом к +z. */
export const moth = () =>
  form('moth', () => {
    const shape = (pts: [number, number][]) => new THREE.ShapeGeometry(new THREE.Shape().setFromPoints(new THREE.SplineCurve(pts.map((p) => new THREE.Vector2(...p))).getPoints(18)), 6);
    const fore = shape([[0, 0], [0.05, 0.1], [0.15, 0.14], [0.17, 0.06], [0.1, -0.01], [0, 0]]);
    const hind = shape([[0, 0], [0.1, -0.005], [0.12, -0.07], [0.06, -0.12], [0.015, -0.06], [0, 0]]);
    const list: Piece[] = [[new THREE.SphereGeometry(1, 6, 5), [0, 0, 0], [0, 0, 0], [0.011, 0.011, 0.06]]];
    for (const s of [-1, 1]) list.push([winged(pieces([[fore, [0, 0, 0], [Math.PI / 2, 0, 0], [s, 1, 1]], [hind, [0, 0, 0], [Math.PI / 2, 0, 0], [s, 1, 1]]]), 0.13, s)]);
    return pieces(list);
  });

/** Готовая форма без своих опор (дух из чужой лепки): растёт вся разом из точки at. */
export function plain(src: THREE.BufferGeometry, at: V3): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', src.attributes.position);
  g.setAttribute('normal', src.attributes.normal);
  if (src.index) g.setIndex(src.index);
  const n = src.attributes.position.count;
  const piv = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) piv.set([...at, 0], i * 4);
  g.setAttribute('piv', new THREE.BufferAttribute(piv, 4));
  g.setAttribute('along', new THREE.BufferAttribute(new Uint8Array(n), 1));
  g.setAttribute('flap', new THREE.BufferAttribute(new Uint8Array(n), 1));
  return g;
}

/** Образцы для прогрева шейдеров (engine.extras): по одному на программу. */
export function lookSamples(): THREE.Object3D[] {
  const g = pieces([[shardGeo(0.05, 0.2)]]);
  const out: THREE.Object3D[] = [volume('hole', 0, 0x8040ff, 0xffffff), volume('storm', 0, 0x8080a0, 0xffffff), volume('plasma', 0, 0xff8020, 0xffffff), new Tails(1, 0.1, 0, 0x8080ff, 0xffffff).mesh];
  for (const k of ['gem', 'rock', 'light'] as const) out.push(new THREE.Mesh(g, new Matter(k, 0x101010, 0x808080, 0xffffff)), new Swarm(g, new Matter(k, 0x101010, 0x808080, 0xffffff), 1).mesh);
  out.push(new THREE.Mesh(g, new Matter('moon', 0x101010, 0x808080, 0xffffff)));
  return out;
}
