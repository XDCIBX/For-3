import * as THREE from 'three';

/**
 * Живое пламя: щит лицом к камере, языки рисует шейдер (шум течёт вверх и рвёт край). Смешивание с предумноженной
 * прозрачностью: оранжевый край красит, сердцевина светит — видно и на светлом песке, и на тёмном камне (с простым
 * сложением цветов пламя на песке пропадало). Материал один на все костры, фаза — от места.
 */
const time = { value: 0 };
const mats: (THREE.ShaderMaterial | undefined)[] = [];
const geos = new Map<number, THREE.BufferGeometry>();

/** Цвета языка: край, тело, жар, сердцевина (линейные; больше 1 — светится). */
type Ramp = readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
export const FLAME = {
  fire: [[0.86, 0.1, 0.01], [1, 0.36, 0.02], [1.25, 0.8, 0.14], [1.6, 1.4, 0.75]],
  /** Сумеречное пламя: тёмно-фиолетовое, с сиреневым накалом. */
  dusk: [[0.03, 0.003, 0.11], [0.13, 0.014, 0.46], [0.36, 0.08, 1.0], [0.9, 0.5, 1.55]],
  raven: [[0.01, 0.02, 0.3], [0.03, 0.16, 0.95], [0.25, 0.6, 1.4], [1.1, 1.35, 1.7]],
  rage: [[0.32, 0.0, 0.01], [0.85, 0.05, 0.01], [1.25, 0.4, 0.04], [1.6, 1.15, 0.45]],
  spirit: [[0.0, 0.14, 0.2], [0.02, 0.5, 0.48], [0.25, 1.15, 0.95], [1.1, 1.6, 1.45]],
  gold: [[0.6, 0.24, 0.01], [1.0, 0.5, 0.05], [1.3, 0.95, 0.3], [1.65, 1.5, 1.05]],
  lava: [[0.3, 0.02, 0.0], [0.95, 0.16, 0.01], [1.3, 0.56, 0.05], [1.65, 1.25, 0.5]],
} satisfies Record<string, Ramp>;
export type FlameId = keyof typeof FLAME;

/** carried — огонь на движущемся существе: фаза своя (из геометрии), иначе на ходу языки мелькали бы. */
function fireMaterial(carried = false): THREE.ShaderMaterial {
  return (mats[+carried] ??= flameMaterial(carried ? 'CARRIED' : '', 'fire'));
}

/** Программа шейдера — одна на вид (костёр, на существе, стайка); цвета и прочее — в параметрах. */
function flameMaterial(kind: '' | 'CARRIED' | 'FLOCK', pal: FlameId): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uC: { value: FLAME[pal].map((c) => new THREE.Vector3(...c)) }, uLean: { value: new THREE.Vector3() }, uOp: { value: 1 }, uFoot: { value: 0.3 } },
    defines: kind ? { [kind]: 1 } : {},
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      varying vec2 vP;
      varying float vPh;
      varying float vFine;
      #ifdef CARRIED
        attribute float phase;
      #endif
      #ifdef FLOCK
        // Фаза и ширина каждого языка; наклон (куда сносит верхушки) — общий, в метрах на высоту языка
        attribute vec2 tongue;
        uniform vec3 uLean;
      #endif
      void main() {
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = m * instanceMatrix;
        #endif
        vec3 c = m[3].xyz;
        float s = length(m[1].xyz);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), camUp, 0.45));
        vP = position.xy;
        // Большому огню — мелкие струи: иначе это просто увеличенная свечка
        vFine = 1.0;
        #ifdef FLOCK
          vPh = tongue.x;
          vFine = clamp(s * 0.55, 1.0, 2.2);
          vec3 base = c + (right * position.x * 0.4 * tongue.y + up * (position.y * 1.5 - 0.08)) * s + uLean * position.y * position.y * s;
          gl_Position = projectionMatrix * viewMatrix * vec4(base, 1.0);
          return;
        #endif
        #ifdef CARRIED
          vPh = phase;
        #else
          vPh = fract(c.x * 0.37 + c.z * 0.73) * 31.0;
        #endif
        gl_Position = projectionMatrix * viewMatrix * vec4(c + (right * position.x * 0.46 + up * (position.y * 1.2 - 0.06)) * s, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uC[4];
      uniform float uOp;
      uniform float uFoot;
      varying vec2 vP;
      varying float vPh;
      varying float vFine;
      float h(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      float n(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        float y = vP.y, t = uTime + vPh;
        float a = n(vec2(vP.x * 1.7 + vPh, y * 2.2 - t * 2.1));
        float b = n(vec2(vP.x * 3.9 - vPh, y * 4.6 - t * 3.7));
        // Качание растёт к верхушке
        float x = vP.x + (a - 0.5) * 1.15 * y + (b - 0.5) * 0.35 * y;
        // Капля: широкая внизу, сходится кверху; язычки разной высоты
        float top = 0.58 + 0.42 * n(vec2(x * 3.4 + vPh, t * 1.6));
        float k = clamp(y / top, 0.0, 1.0);
        #if defined(CARRIED) || defined(FLOCK)
          // Снизу язык сходит на нет: опоры у него нет
          float foot = smoothstep(-0.03, 0.24, y);
          #ifdef FLOCK
            // В стайке языки сливаются: подножие тает, и луковиц не видно
            foot *= 0.62 + 0.38 * smoothstep(0.0, 0.5, y);
            // Сплошной вал огня: язык растёт широким основанием прямо из жара, а не висит каплей
            if (uFoot > 0.5) foot = 1.0;
          #endif
        #else
          float foot = smoothstep(-0.25, 0.22, y);
        #endif
        float w = 0.74 * pow(1.0 - k, 0.72) * foot;
        // Струи: узкие вытянутые волокна бегут вверх, к кромке рвут пламя на лоскуты
        float st = n(vec2(x * 7.5 * vFine + vPh * 1.7, y * 2.6 * vFine - t * 4.4));
        float st2 = n(vec2(x * 15.0 * vFine - vPh, y * 6.0 * vFine - t * 6.2));
        float d = (w - abs(x)) / 0.74 - b * 0.34 * k - (st * 0.3 + st2 * 0.12) * (0.25 + 0.95 * k) * (0.6 + 0.4 * vFine);
        float al = smoothstep(0.0, 0.1, d);
        if (al < 0.01) discard;
        float hot = clamp(d * 1.25 - y * 0.42 + 0.12 + (st - 0.5) * 0.4, 0.0, 1.0);
        vec3 c = mix(uC[0], uC[1], smoothstep(0.0, 0.3, hot));
        c = mix(c, uC[2], smoothstep(0.24, 0.56, hot));
        c = mix(c, uC[3], smoothstep(0.56, 0.9, hot));
        al *= uOp;
        #ifdef FLOCK
          al *= smoothstep(-0.02, uFoot, y);
        #endif
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * al, al * 0.94);
      }`,
  });
}

function fireGeo(phase = -1): THREE.BufferGeometry {
  let geo = geos.get(phase);
  if (geo) return geo;
  geo = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0);
  if (phase >= 0) geo.setAttribute('phase', new THREE.Float32BufferAttribute([phase, phase, phase, phase].map((v) => v * 4.7), 1));
  geos.set(phase, geo);
  // Щит разворачивает шейдер — границы для отсечения берём с запасом
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 1.3);
  return geo;
}

const tick = () => (time.value = (performance.now() / 1000) % 600);

/** Один костёр или факел. */
export class Flame {
  readonly group = new THREE.Group();
  /** phase ≥ 0 — огонь несёт существо: номер языка (0…7) задаёт его рисунок. */
  constructor(scale = 1, phase = -1) {
    const m = new THREE.Mesh(fireGeo(phase), fireMaterial(phase >= 0));
    m.userData.noBake = m.userData.noAO = true;
    this.group.add(m);
    this.group.scale.setScalar(scale);
  }
  update(_dt: number) {
    tick();
  }
}

/** Много огней одной отрисовкой (жаровни арены). */
export class FireField {
  readonly mesh: THREE.InstancedMesh;
  constructor(private spots: { x: number; y: number; z: number; s: number }[]) {
    this.mesh = new THREE.InstancedMesh(fireGeo(), fireMaterial(), spots.length);
    this.mesh.userData.noBake = this.mesh.userData.noAO = true;
    this.mesh.frustumCulled = false;
    const m = new THREE.Matrix4();
    spots.forEach((s, i) => this.mesh.setMatrixAt(i, m.makeScale(s.s, s.s, s.s).setPosition(s.x, s.y, s.z)));
  }
  update() {
    tick();
  }
  pick(): { x: number; y: number; z: number; s: number } | undefined {
    return this.spots[(Math.random() * this.spots.length) | 0];
  }
}

const M = new THREE.Matrix4();
const stock = new Map<string, Blaze[]>();
/**
 * Стайка языков пламени любого цвета одной отрисовкой: дорога огня, горящие плечи, плащ из пламени. Язык задают место, размер и
 * ширина; верхушки сносит ветром (`lean`, мировые координаты) — на бегу пламя стелется назад.
 */
export class Blaze {
  readonly mesh: THREE.InstancedMesh;
  private mat: THREE.ShaderMaterial;
  /** wide — во сколько раз языки шире обычного. */
  constructor(readonly n: number, pal: FlameId, wide = 1) {
    const geo = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0);
    const t = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      t[i * 2] = (i * 7.31) % 31;
      t[i * 2 + 1] = (0.85 + ((i * 0.37) % 0.4)) * wide;
    }
    geo.setAttribute('tongue', new THREE.InstancedBufferAttribute(t, 2));
    this.mat = flameMaterial('FLOCK', pal);
    this.mesh = new THREE.InstancedMesh(geo, this.mat, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.userData.noBake = this.mesh.userData.noAO = true;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, M.makeScale(0, 0, 0));
  }
  get lean(): THREE.Vector3 { return this.mat.uniforms.uLean.value; }
  set op(v: number) { this.mat.uniforms.uOp.value = v; }
  /** До какой доли высоты тает подножие языков; больше 0,5 — языки вырастают из сплошного жара. */
  set foot(v: number) { this.mat.uniforms.uFoot.value = v; }
  /** Язык i: место основания и высота (0 — погас). */
  set(i: number, x: number, y: number, z: number, s: number) {
    this.mesh.setMatrixAt(i, M.makeScale(s, s, s).setPosition(x, y, z));
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  tick() {
    tick();
  }
  /** Стайка для умения: берётся из запаса и возвращается туда, когда умение сняли со сцены (releaseBaked). */
  static take(n: number, pal: FlameId): Blaze {
    const key = `${n}|${pal}`;
    const free = stock.get(key) ?? [];
    stock.set(key, free);
    const b = free.pop() ?? new Blaze(n, pal);
    b.mesh.removeFromParent();
    b.mesh.userData.flowFree = false;
    b.mesh.userData.release = () => free.push(b);
    b.op = 1;
    b.foot = 0.3;
    b.lean.set(0, 0, 0);
    for (let i = 0; i < n; i++) b.set(i, 0, 0, 0, 0);
    return b;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
    this.mesh.dispose();
  }
}
