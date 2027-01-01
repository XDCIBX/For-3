import * as THREE from 'three';
import { noiseTex } from './flow';
import { LOOK_TIME, tickLooks } from './lookkit';

/**
 * Живая тень: чернильное тело с рваным краем, по силуэту — отсвет месяца или фонаря. Этим веществом нарисованы двойник Тени, ночной
 * зверь, силуэты на месте шага сквозь тень и сама Тень, пока она невидима. Берёт только форму и кости — годится для любой
 * склеенной модели. Программа шейдера одна на всех, виды отличаются числами.
 */

const VERT = /* glsl */ `
  #include <common>
  #include <skinning_pars_vertex>
  varying vec3 vN;
  varying vec3 vE;
  varying vec3 vP;
  varying float vH;
  void main() {
    #include <skinbase_vertex>
    vec3 objectNormal = normal;
    #include <skinnormal_vertex>
    vec3 transformed = position;
    #include <skinning_vertex>
    vec4 w = modelMatrix * vec4(transformed, 1.0);
    vec4 mv = viewMatrix * w;
    vN = normalize(normalMatrix * objectNormal);
    vE = -mv.xyz;
    vP = w.xyz;
    vH = w.y - modelMatrix[3].y;
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG = /* glsl */ `
  #include <common>
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform float uOp;
  uniform float uBody;
  uniform float uErode;
  uniform float uHot;
  uniform float uMelt;
  uniform vec3 uDeep;
  uniform vec3 uEdge;
  varying vec3 vN;
  varying vec3 vE;
  varying vec3 vP;
  varying float vH;
  void main() {
    vec3 V = normalize(vE);
    float f = 1.0 - abs(dot(normalize(vN), V));
    // Дым поднимается по телу: шум по двум плоскостям, чтобы не тянулся на боках
    vec2 up = vec2(0.0, -uTime * 0.11);
    float n = texture2D(uNoise, vP.xy * 0.33 + up).r * 0.5 + texture2D(uNoise, vP.zy * 0.33 + up + 0.37).r * 0.5;
    float m = texture2D(uNoise, vP.xz * 0.9 + vec2(uTime * 0.05, 0.0)).g;
    // Низ и рваные места тают
    float low = uMelt > 0.0 ? smoothstep(0.0, uMelt, vH + (n - 0.5) * uMelt * 0.9) : uMelt < 0.0 ? 1.0 - smoothstep(-uMelt * 0.35, -uMelt, vH + (n - 0.5) * 0.5) : 1.0;
    float cut = smoothstep(uErode - 0.12, uErode + 0.12, n * 0.75 + m * 0.35 + 0.02);
    float live = low * cut;
    if (live * uOp < 0.02) discard;
    float rim = pow(f, 3.4) * (0.55 + 0.8 * n);
    // Кромка распада светится
    float burn = (1.0 - smoothstep(0.0, 0.9, cut)) * step(0.02, uErode) + (1.0 - low) * 0.35;
    float a = clamp(uBody + rim * 0.75 + burn * 0.4, 0.0, 1.0) * live * uOp;
    // Предумноженная прозрачность: край светит, тело затемняет
    gl_FragColor = vec4((uDeep * (0.55 + 0.9 * n) * a + uEdge * (rim * (1.0 + uHot) + burn * 0.5 + uHot * 0.1 * n) * live * uOp), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export type GloomKind = 'ink' | 'night' | 'veil';
const KIND: Record<GloomKind, { deep: number; edge: number; body: number; gain: number }> = {
  // Полуночная: почти чёрная, край — лунное серебро
  ink: { deep: 0x0c0c1c, edge: 0xb9c6ff, body: 0.93, gain: 1.15 },
  // Театр теней: край — янтарный свет фонаря
  night: { deep: 0x120c12, edge: 0xffa23c, body: 0.95, gain: 1.35 },
  // Невидимка: сквозь тело видно землю, остался только край
  veil: { deep: 0x181a34, edge: 0xc2ccff, body: 0.5, gain: 1.05 },
};

export class Gloom extends THREE.ShaderMaterial {
  constructor(readonly kind: GloomKind, o: { op?: number; erode?: number; melt?: number } = {}) {
    const k = KIND[kind];
    super({
      uniforms: {
        uNoise: { value: noiseTex() }, uTime: LOOK_TIME, uOp: { value: o.op ?? 1 }, uBody: { value: k.body }, uErode: { value: o.erode ?? 0 }, uHot: { value: 0 }, uMelt: { value: o.melt ?? 0 },
        uDeep: { value: new THREE.Color(k.deep) }, uEdge: { value: new THREE.Color(k.edge).multiplyScalar(k.gain) },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: kind !== 'veil',
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquation: THREE.AddEquation,
    });
    this.uniforms.uTime = LOOK_TIME;
    this.uniforms.uNoise.value = noiseTex();
    this.userData.noAO = true;
  }
  set op(v: number) { this.uniforms.uOp.value = v; }
  /** Распад: 0 — целая, 1 — рассыпалась. */
  set erode(v: number) { this.uniforms.uErode.value = v; }
  set hot(v: number) { this.uniforms.uHot.value = v; }
  /** До какой высоты от земли тает низ; меньше нуля — тает верх: до этой высоты над началом координат детали. */
  set melt(v: number) { this.uniforms.uMelt.value = v; }
}

/** Перекрасить склеенную модель в тень; светящиеся детали (глаза) остаются собой. */
export function enshade(root: THREE.Object3D, mat: Gloom) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData.noBake || !(m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
    m.material = mat;
    m.renderOrder = 3;
    m.castShadow = m.receiveShadow = false;
    m.userData.noAO = true;
  });
}

/** Запас вещества для коротких силуэтов: эффекты рождаются часто, своё на каждый не заводим. */
export const ghostGloom = {
  free: new Map<GloomKind, Gloom[]>(),
  take(kind: GloomKind): Gloom {
    return this.free.get(kind)?.pop() ?? new Gloom(kind);
  },
  give(m: Gloom) {
    const k = m.kind;
    this.free.set(k, [...(this.free.get(k) ?? []), m]);
  },
};

const worn: Partial<Record<GloomKind, Gloom>> = {};
/**
 * Тело героя из тени: 'veil' — невидимка в дыму (прозрачный силуэт), 'ink' — чернила на время шага сквозь тень.
 * Исходные материалы возвращаются на место.
 */
export class Veil {
  private list: { m: THREE.Mesh; mat: THREE.Material | THREE.Material[]; order: number }[] = [];
  private on: GloomKind | null = null;
  constructor(private root: THREE.Object3D) {}
  get active() { return this.on !== null; }
  set(kind: GloomKind | null) {
    if (kind === this.on) return;
    const was = this.on && worn[this.on];
    for (const e of this.list) {
      if (e.m.material === was) e.m.material = e.mat;
      e.m.renderOrder = e.order;
    }
    this.list = [];
    this.on = kind;
    if (!kind) return;
    const mat = (worn[kind] ??= new Gloom(kind, kind === 'ink' ? { melt: 0.3 } : {}));
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      // Мягкая тень под ногами, свечение и частицы не трогаем
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || !m.geometry.attributes.normal || !(m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
      this.list.push({ m, mat: m.material, order: m.renderOrder });
      m.material = mat;
      m.renderOrder = 3;
    });
  }
  update() {
    if (this.on) tickLooks();
  }
}
