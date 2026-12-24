import * as THREE from 'three';
import { Rng, type Obstacle, type WorldData } from '@game/shared';
import { G, TIME, faceted, part, toon } from './toon';
import { normalFor, rockTex, woodTex } from './textures';
import { bakeStaticSteps } from './bake';
import { boulderGeo } from './rocks';
import { sheet } from './bodywork';
import { tube } from './forge';
import { DETAIL, count } from './detail';
import { finishStage, makeSun, motes, skyTexture, type Stage } from './env';
import type { Particles } from './particles';

/**
 * Логово дракона (волны 21–25): кратер вулкана. Пол из базальта со
 * светящимися трещинами, лавовое озеро, лавовое море за стенами кратера,
 * сталагмиты, кости, груда сокровищ в гнезде и пещерные ходы, откуда
 * вылетают стражи логова.
 */

/** Череп дракона: длинная морда, надбровья, глазницы, ноздри, зубы и загнутые назад рога. Морда в +z, челюсть на y ≈ −0.45. */
export function dragonSkull(): THREE.Group {
  const g = new THREE.Group();
  const bone = 0xcfc2a2;
  const dark = 0x140c08;
  const map = rockTex();
  // Профиль вдоль морды: [z, полуширина, верх, низ]
  const K: [number, number, number, number][] = [
    [-1.15, 0.02, 0.3, 0.2], [-1.08, 0.42, 0.62, -0.1], [-0.7, 0.8, 0.86, -0.3], [-0.2, 0.92, 0.9, -0.36], [0.35, 0.82, 0.72, -0.34], [0.8, 0.56, 0.42, -0.3],
    [1.4, 0.46, 0.28, -0.28], [1.95, 0.47, 0.3, -0.26], [2.25, 0.36, 0.2, -0.22], [2.42, 0.02, 0, -0.06],
  ];
  const at = (t: number) => {
    const f = t * (K.length - 1);
    const i = Math.min(K.length - 2, Math.floor(f));
    const u = f - i, w = u * u * (3 - 2 * u);
    return K[i].map((v, q) => v + (K[i + 1][q] - v) * (q === 0 ? u : w));
  };
  const skull = sheet('dragonskull', 28, 30, (u, v) => {
    const [z, w, top, bot] = at(v);
    const a = -u * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const mid = (top + bot) / 2, h = (top - bot) / 2;
    const k = 1 + 0.025 * Math.sin(z * 9 + a * 3) + 0.02 * Math.sin(a * 7 + z * 4);
    // Книзу скулы уже, по темени — неглубокая борозда
    const nar = s < 0 ? 1 + s * 0.22 : 1;
    return [c * w * nar * k, mid + s * h * k - Math.max(0, s - 0.92) * 0.6 * h, z];
  }, [2, 3], true);
  g.add(part(skull, bone, { map, rough: 0.85, side: THREE.DoubleSide, outline: false }));
  g.add(part(G.sphere(0.12, 10, 8), bone, { pos: [0, -0.4, 2.2], scale: [1.1, 0.75, 0.9], map, outline: false }));
  for (const s of [-1, 1]) {
    // Глазница с костяным ободом, надбровье, ноздря
    g.add(part(G.sphere(0.27, 12, 9), dark, { pos: [s * 0.61, 0.26, 0.42], scale: [0.62, 0.72, 1.05], rot: [0, s * 0.5, s * 0.25], outline: false }));
    g.add(part(G.torus(0.27, 0.065, Math.PI * 2, 6, 20), bone, { pos: [s * 0.69, 0.27, 0.46], scale: [1, 0.76, 0.8], rot: [0, s * 1.05, s * 0.2], map, outline: false }));
    g.add(part(tube(`dsbrow${s}`, [[s * 0.8, 0.3, -0.3], [s * 0.74, 0.48, 0.15], [s * 0.6, 0.45, 0.6], [s * 0.4, 0.26, 1.0], [s * 0.26, 0.18, 1.3]], 0.15, 0.05, 7, 14), bone, { map, outline: false }));
    g.add(part(G.sphere(0.09, 8, 6), dark, { pos: [s * 0.25, 0.2, 2.13], scale: [0.7, 0.8, 1.3], rot: [0.3, s * 0.5, 0], outline: false }));
    // Рога растут из затылка
    g.add(part(tube(`dshorn${s}`, [[s * 0.42, 0.42, -0.45], [s * 0.82, 0.85, -1.1], [s * 1.12, 0.95, -1.75], [s * 1.2, 0.75, -2.35], [s * 1.08, 0.5, -2.75]], 0.24, 0.02, 9, 26), 0x8a7a62, { map, outline: false }));
    g.add(part(tube(`dscheek${s}`, [[s * 0.75, -0.1, -0.5], [s * 1.0, -0.12, -0.95], [s * 1.12, -0.05, -1.35]], 0.13, 0.015, 7, 12), 0x9a8a70, { map, outline: false }));
    // Нижняя челюсть
    g.add(part(tube(`dsjaw${s}`, [[s * 0.7, -0.22, -0.55], [s * 0.62, -0.46, 0.1], [s * 0.42, -0.5, 1.1], [s * 0.26, -0.44, 1.95], [s * 0.04, -0.4, 2.2]], 0.13, 0.075, 7, 20), bone, { map, outline: false }));
    // Зубы: клыки спереди, мельче к глотке
    for (let i = 0; i < 7; i++) {
      const z = 2.12 - i * 0.24;
      const L = i === 1 ? 0.34 : 0.22 - i * 0.012;
      const [, w] = at((8.2 - i * 0.62) / 9);
      g.add(part(G.cone(0.05, L, 6), 0xf0e6cc, { pos: [s * (w * 0.74 - 0.02), -0.22 - L * 0.42, z], rot: [Math.PI, 0, s * 0.12], outline: false }));
    }
  }
  return g;
}

function noise(x: number, z: number): number {
  return (Math.sin(x * 0.31 + z * 0.17) + Math.sin(x * 0.13 - z * 0.29 + 1.7) + Math.sin((x + z) * 0.53 + 0.3) * 0.5) / 2.5;
}

/** «Хребтовый» шум для сети трещин: близко к нулю — на линии трещины. */
function crack(x: number, z: number): number {
  const a = Math.sin(x * 0.42 + Math.sin(z * 0.3) * 1.6) + Math.sin(z * 0.37 + Math.sin(x * 0.23) * 1.9) * 0.8;
  const b = Math.sin((x - z) * 0.21 + 2.1) * 0.6;
  return Math.abs(a + b);
}

function vhash(x: number, y: number, z: number): number {
  const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return h - Math.floor(h);
}

/** Текучая лава: корка остывшей породы плывёт по раскалённому расплаву. */
export function lavaMaterial(scale = 0.35): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), time: TIME, scale: { value: scale } },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      #include <fog_pars_vertex>
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform float scale;
      varying vec3 vW;
      #include <fog_pars_fragment>
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), u.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * n(p); p *= 2.03; a *= 0.5; } return s; }
      void main() {
        vec2 p = vW.xz * scale;
        vec2 flow = vec2(time * 0.05, time * 0.03);
        float q = fbm(p + flow + fbm(p * 0.7 - flow) * 1.3);
        float heat = smoothstep(0.38, 0.72, q);
        vec3 crust = vec3(0.09, 0.035, 0.025);
        vec3 hot = mix(vec3(1.6, 0.32, 0.05), vec3(2.4, 1.3, 0.35), smoothstep(0.62, 0.9, q));
        vec3 col = mix(crust, hot, heat);
        col *= 0.85 + 0.15 * sin(time * 2.0 + q * 9.0);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

/**
 * Сеть трещин как у остывшей лавы: ячейки Вороного — плиты корки, их границы — раскалённые швы.
 * vEdge(p) — разность двух ближайших расстояний (F2 − F1): у шва близко к нулю.
 */
const VORO_GLSL = /* glsl */ `
  vec2 lvHash2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
  float lvHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float lvNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(lvHash(i), lvHash(i + vec2(1, 0)), u.x), mix(lvHash(i + vec2(0, 1)), lvHash(i + vec2(1, 1)), u.x), u.y);
  }
  float vEdge(vec2 x) {
    vec2 n = floor(x), f = fract(x);
    float d1 = 8.0, d2 = 8.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 r = g + lvHash2(n + g) * 0.85 + 0.075 - f;
      float d = length(r);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    return d2 - d1;
  }
`;

/**
 * Базальт логова (скалы, сталагмиты, арки пещер): тёмный камень, по которому в мировых координатах идут
 * светящиеся жилы — те же «швы» Вороного, спроецированные с трёх сторон по нормали. Жар неравномерный: где-то
 * жилы раскалены, где-то едва тлеют. На «низком» — без жил (только цвет).
 */
const basaltCache = new Map<string, THREE.MeshStandardMaterial>();
export function basaltMaterial(color: number, heat = 1): THREE.MeshStandardMaterial {
  const key = `${DETAIL.level}|${color}|${heat}`;
  const hit = basaltCache.get(key);
  if (hit) return hit;
  const m = new THREE.MeshStandardMaterial({ color, map: rockTex(), roughness: 0.78, metalness: 0.05, envMapIntensity: 0.35, normalMap: normalFor(rockTex(), 3), normalScale: new THREE.Vector2(1.1, 1.1), flatShading: false });
  basaltCache.set(key, m);
  if (DETAIL.level < 2) return m;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.time = TIME;
    sh.vertexShader = 'varying vec3 vLW;\nvarying vec3 vLN;\n' + sh.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      vLW = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vLN = normalize(mat3(modelMatrix) * objectNormal);`,
    );
    sh.fragmentShader = 'uniform float time;\nvarying vec3 vLW;\nvarying vec3 vLN;\n' + VORO_GLSL + sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      {
        vec3 w = abs(vLN); w = w / (w.x + w.y + w.z);
        float e = vEdge(vLW.zy * 0.9) * w.x + vEdge(vLW.xz * 0.9 + 7.3) * w.y + vEdge(vLW.xy * 0.9 + 3.1) * w.z;
        float hot = smoothstep(0.25, 0.75, lvNoise(vLW.xz * 0.11 + vLW.y * 0.2)) * ${heat.toFixed(2)};
        // Внизу камень горячее (жар от пола), к вершине жилы гаснут
        hot *= 1.0 - smoothstep(0.6, 3.2, vLW.y) * 0.75;
        float core = 1.0 - smoothstep(0.0, 0.045, e);
        float halo = 1.0 - smoothstep(0.0, 0.2, e);
        float pulse = 0.8 + 0.2 * sin(time * 1.6 + vLW.x * 0.7 + vLW.z * 0.5);
        diffuseColor.rgb *= 1.0 - halo * 0.45;
        totalEmissiveRadiance += (vec3(2.6, 0.75, 0.12) * core + vec3(0.55, 0.09, 0.015) * halo * halo) * hot * pulse;
      }`,
    );
  };
  m.customProgramCacheKey = () => `basalt-${heat.toFixed(2)}`;
  return m;
}

export class LairStage implements Stage {
  readonly name = 'lair';
  readonly scene = new THREE.Scene();
  sun!: THREE.DirectionalLight;
  shadowsDirty = true;
  readonly world: WorldData;
  private lights: { l: THREE.PointLight; base: number; ph: number }[] = [];
  private vents: { x: number; z: number }[] = [];
  private t = 0;
  private emitT = 0;

  /** Стройка по частям (см. Stage.building). */
  building: Generator<void> | null;

  constructor(world: WorldData, lazy = false) {
    this.world = world;
    this.building = this.build();
    if (!lazy) finishStage(this);
  }

  private *build(): Generator<void> {
    const { world, scene: s } = this;
    // Дымная багровая мгла: дальние стены кратера тонут в ней
    s.fog = new THREE.Fog(0x2a0e08, 38, 118);
    s.background = skyTexture('#0c0403', '#2a0c06', '#5a1a08');
    // Сверху — тусклый пепельный свет из жерла, снизу — жар лавы, подсвечивающий всё оранжевым
    s.add(new THREE.HemisphereLight(0xb08070, 0x8a2a08, 1.05));
    // Свет из жерла вулкана над головой: тёплый, приглушённый
    this.sun = makeSun(2.5, 0xffc290, [-18, 46, 20], 40, 2048);
    s.add(this.sun, this.sun.target);
    // Контровой свет от лавового моря за стенами: огненная кромка по силуэтам героев и чудовищ
    const rim = new THREE.DirectionalLight(0xff5a18, 1.5);
    rim.position.set(20, 9, -34);
    s.add(rim);

    const rng = new Rng(world.seed + 333);
    this.buildGround();
    yield;
    this.buildLava();
    yield;
    for (const [i, o] of world.obstacles.entries()) {
      this.buildObstacle(o, rng);
      if (i % 8 === 7) yield;
    }
    yield;
    this.buildCaves();
    yield;
    this.buildDecor(rng);
    yield;
    yield* bakeStaticSteps(s, 12);

    // Свет от лавы и сокровищ
    const p = world.pond;
    this.addLight(p.x, 2.2, p.z, 0xff6a20, 26, 16);
    this.addLight(world.ruins.x, 3, world.ruins.z - 2, 0xffb040, 14, 12);
    this.addLight(0, 6, 0, 0xff7a3a, 8, 30);
  }

  private addLight(x: number, y: number, z: number, color: number, intensity: number, dist: number) {
    const l = new THREE.PointLight(color, intensity, dist, 1.6);
    l.position.set(x, y, z);
    this.scene.add(l);
    this.lights.push({ l, base: intensity, ph: Math.random() * 10 });
  }

  /** Пол кратера и его стены: базальт с трещинами, у пещерных ходов стены расступаются. */
  private buildGround() {
    const R = this.world.radius;
    const rings = 86;
    const segs = 220;
    const maxR = R + 10;
    const pos: number[] = [];
    const col: number[] = [];
    const glowA: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const c = new THREE.Color();
    const basalt = new THREE.Color(0x3c3330);
    const ash = new THREE.Color(0x5e524b);
    const scorch = new THREE.Color(0x1e1716);
    const wallC = new THREE.Color(0x2e2522);
    const gold = new THREE.Color(0x8a6a2a);
    const { pond, ruins, spawns } = this.world;
    // На высоком и ультра трещины рисует шейдер (чёткие швы плит), на низком — свечение по вершинам
    const fine = DETAIL.level >= 2;
    const caveAngles = spawns.map((sp) => Math.atan2(sp.z, sp.x));
    const push = (x: number, y: number, z: number, glowV: number) => {
      pos.push(x, y, z);
      col.push(c.r, c.g, c.b);
      glowA.push(glowV);
      uvs.push(x / 4, z / 4);
    };
    c.copy(ash);
    push(0, 0, 0, 0);
    for (let i = 1; i <= rings; i++) {
      const rr = Math.pow(i / rings, 0.9) * maxR;
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2;
        const x = Math.cos(a) * rr;
        const z = Math.sin(a) * rr;
        // Стена кратера, расступающаяся у пещер
        let cave = 0;
        for (const ca of caveAngles) {
          let da = a - ca;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          cave = Math.max(cave, Math.exp(-((da / 0.11) ** 2)));
        }
        const wallStart = R + 0.6 + noise(x * 2, z * 2) * 0.6;
        let y = noise(x * 3, z * 3) * 0.06;
        if (rr > wallStart) {
          const k = Math.min(1, (rr - wallStart) / 6.5);
          y += (k * k * (3 - 2 * k)) * (7.5 + noise(x * 0.9, z * 0.9) * 2.5 + (vhash(Math.round(x), 0, Math.round(z)) - 0.5) * 1.2) * (1 - cave * 0.85);
        }
        // Цвет: пепел и базальт, тёмные подпалины, у сокровищ золотистая пыль
        const n = noise(x * 1.3, z * 1.3);
        c.copy(basalt).lerp(n > 0 ? ash : scorch, Math.abs(n) * 0.9);
        if (rr > wallStart) c.lerp(wallC, Math.min(1, (rr - wallStart) / 2));
        const gd = Math.hypot(x - ruins.x, z - (ruins.z - 2));
        if (gd < 5) c.lerp(gold, (1 - gd / 5) * 0.6);
        // Свечение: трещины, кромка лавового озера, жар у основания стен
        let gl = 0;
        if (rr < R - 0.5 && !fine) gl = Math.max(0, 1 - crack(x, z) / 0.075) * (0.5 + 0.5 * Math.max(0, noise(x * 0.5 + 3, z * 0.5)));
        const pd = Math.hypot(x - pond.x, z - pond.z);
        if (pd < pond.r + 2.2) {
          gl = Math.max(gl, Math.max(0, 1 - (pd - pond.r) / 2.2) * 0.8);
          c.lerp(scorch, 0.6);
        }
        if (rr > wallStart - 0.8 && rr < wallStart + 0.6) gl = Math.max(gl, 0.35 * (1 - cave));
        if (cave > 0.3 && rr > R - 3) c.lerp(scorch, cave * 0.8);
        push(x, y, z, gl);
      }
    }
    for (let j = 0; j < segs; j++) idx.push(0, 1 + ((j + 1) % segs), 1 + j);
    for (let i = 1; i < rings; i++) {
      for (let j = 0; j < segs; j++) {
        const a = 1 + (i - 1) * segs + j;
        const b = 1 + (i - 1) * segs + ((j + 1) % segs);
        const c2 = 1 + i * segs + j;
        const d = 1 + i * segs + ((j + 1) % segs);
        idx.push(a, b, c2, b, d, c2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('glow', new THREE.Float32BufferAttribute(glowA, 1));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: rockTex(), roughness: 0.92, metalness: 0, envMapIntensity: 0.4, normalMap: normalFor(rockTex(), 3), normalScale: new THREE.Vector2(0.9, 0.9) });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.time = TIME;
      sh.vertexShader = 'attribute float glow;\nvarying float vGlow;\nvarying vec2 vXZ;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;\nvXZ = position.xz;');
      sh.fragmentShader =
        'uniform float time;\nvarying float vGlow;\nvarying vec2 vXZ;\n' +
        (fine ? VORO_GLSL : '') +
        sh.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          float pulse = 0.75 + 0.25 * sin(time * 1.7 + vXZ.x * 0.4 + vXZ.y * 0.3);
          totalEmissiveRadiance += vec3(1.6, 0.42, 0.06) * vGlow * vGlow * pulse;
          #ifdef LAIR_CRACKS
          {
            // Плиты остывшей корки и раскалённые швы между ними; крупная сеть и мелкая внутри плит
            vec2 q = vXZ + vec2(lvNoise(vXZ * 0.35), lvNoise(vXZ * 0.35 + 9.1)) * 1.4;
            float e1 = vEdge(q * 0.42);
            float e2 = vEdge(q * 1.15 + 4.7);
            float r = length(vXZ);
            // Раскалённые зоны — пятнами; вне их швы остывшие: тёмные бороздки без свечения
            float zone = smoothstep(0.6, 0.86, lvNoise(vXZ * 0.075 + 2.0)) * (1.0 - smoothstep(LAIR_R - 3.0, LAIR_R, r));
            float wcore = mix(0.012, 0.05, zone);
            float core = 1.0 - smoothstep(0.0, wcore, e1);
            float halo = 1.0 - smoothstep(0.0, mix(0.08, 0.24, zone), e1);
            float fineC = (1.0 - smoothstep(0.0, 0.03, e2)) * 0.5;
            float flow = 0.7 + 0.3 * sin(time * 1.3 + lvNoise(vXZ * 0.6 + time * 0.15) * 6.0);
            // Пепел и сажа пятнами по плитам
            float ash = smoothstep(0.45, 0.8, lvNoise(vXZ * 0.33 + 7.3));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.38, 0.36), ash * 0.35 * (1.0 - zone));
            diffuseColor.rgb *= 1.0 - halo * (0.35 + 0.3 * zone) - fineC * 0.45 - core * 0.3 * (1.0 - zone);
            totalEmissiveRadiance += (vec3(2.0, 0.52, 0.08) * core + vec3(0.36, 0.06, 0.01) * halo * halo + vec3(0.9, 0.22, 0.04) * fineC * zone) * zone * flow;
            // Остывающие швы на краю зон — тусклое тление
            totalEmissiveRadiance += vec3(0.3, 0.05, 0.01) * core * smoothstep(0.42, 0.6, lvNoise(vXZ * 0.075 + 2.0)) * (1.0 - zone);
          }
          #endif`,
        );
    };
    if (fine) (mat as THREE.MeshStandardMaterial & { defines: Record<string, string> }).defines = { LAIR_CRACKS: "", LAIR_R: R.toFixed(1) };
    mat.customProgramCacheKey = () => `lair-ground-${fine}`;
    const ground = new THREE.Mesh(geo, mat);
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  private buildLava() {
    // Лавовое море за стенами кратера и озеро внутри
    const sea = new THREE.Mesh(new THREE.RingGeometry(this.world.radius + 14, 240, 64, 1).rotateX(-Math.PI / 2), lavaMaterial(0.12));
    sea.position.y = 3;
    this.scene.add(sea);
    const p = this.world.pond;
    const lake = new THREE.Mesh(new THREE.CircleGeometry(p.r, 48).rotateX(-Math.PI / 2), lavaMaterial(0.45));
    lake.position.set(p.x, 0.05, p.z);
    this.scene.add(lake);
    // Остывшая корка по берегу
    const rim = new THREE.Mesh(new THREE.RingGeometry(p.r - 0.25, p.r + 0.5, 48).rotateX(-Math.PI / 2), toon(0x1a1210, { rough: 0.95 }));
    rim.position.set(p.x, 0.06, p.z);
    this.scene.add(rim);
    this.vents.push({ x: p.x, z: p.z });
  }

  private buildObstacle(o: Obstacle, rng: Rng) {
    const s = this.scene;
    switch (o.kind) {
      case 'stalagmite': {
        // Сталагмит: несколько неровных конусов, темнее к основанию
        const g = new THREE.Group();
        const h = (2.2 + o.variant * 0.8) * o.scale;
        const main = new THREE.Mesh(jagged(new THREE.ConeGeometry(o.r * 1.15, h, 10, 6), 0.12, o.x + o.z), basaltMaterial(0x3a302c));
        main.position.y = h / 2;
        g.add(main);
        for (let i = 0; i < 3; i++) {
          const a = rng.range(0, Math.PI * 2);
          const hh = h * rng.range(0.3, 0.55);
          const m = new THREE.Mesh(jagged(new THREE.ConeGeometry(o.r * rng.range(0.4, 0.6), hh, 8, 3), 0.12, a), basaltMaterial(0x4a3e38));
          m.position.set(Math.cos(a) * o.r * 0.85, hh / 2, Math.sin(a) * o.r * 0.85);
          m.rotation.set(Math.sin(a) * 0.15, 0, Math.cos(a) * 0.15);
          g.add(m);
        }
        for (const m of g.children) (m as THREE.Mesh).castShadow = (m as THREE.Mesh).receiveShadow = true;
        g.position.set(o.x, 0, o.z);
        g.rotation.y = o.rot;
        s.add(g);
        break;
      }
      case 'rock': {
        // Глыба базальта: основной блок со сколами и пара обломков рядом; жилы лавы — в материале
        // Валун со сколами (плоские грани читаются сверху), чуть вытянут и приплюснут
        const m = new THREE.Mesh(boulderGeo(Math.round(o.x * 11 + o.z * 5), false), basaltMaterial(0x2e2624));
        m.scale.set(o.r * 1.15, o.r * rng.range(0.7, 0.95), o.r * 1.0);
        m.position.set(o.x, o.r * 0.3, o.z);
        m.rotation.set(0, o.rot, 0);
        m.castShadow = m.receiveShadow = true;
        s.add(m);
        for (let i = 0; i < 2; i++) {
          const a = o.rot + i * 2.4 + rng.range(-0.5, 0.5);
          const rr = o.r * rng.range(0.28, 0.42);
          const c = new THREE.Mesh(boulderGeo(i * 17 + Math.round(o.z * 3), false), basaltMaterial(0x3a302c, 0.6));
          c.position.set(o.x + Math.cos(a) * (o.r + rr * 0.6), rr * 0.3, o.z + Math.sin(a) * (o.r + rr * 0.6));
          c.rotation.set(0, a * 2, 0);
          c.scale.set(rr * 1.1, rr * 0.75, rr);
          c.castShadow = c.receiveShadow = true;
          s.add(c);
        }
        if (DETAIL.level < 2) {
          // Тлеющая трещина на глыбе (на высоком и ультра жилы рисует материал)
          const vein = new THREE.Mesh(G.box(o.r * 1.4, 0.04, 0.06), toon(0xff6a1a, { emissive: 0xff5a10, emissiveIntensity: 1.4 }));
          vein.position.set(o.x, o.r * 0.55, o.z);
          vein.rotation.set(0.4, o.rot + 0.7, 0.2);
          s.add(vein);
        }
        break;
      }
      case 'hoard':
        this.buildHoard(o, rng);
        break;
      default:
        break;
    }
  }

  /** Груда сокровищ в гнезде дракона: золото, сундуки, кубки, самоцветы. */
  private buildHoard(o: Obstacle, rng: Rng) {
    const s = this.scene;
    const g = new THREE.Group();
    const gold = 0xd8a830;
    const heapCol = 0x9a6e1c;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const d = i === 0 ? 0 : o.r * 0.7;
      g.add(part(G.sphere(o.r * (i === 0 ? 0.85 : 0.55), 16, 10), heapCol, { pos: [Math.cos(a) * d, -o.r * 0.25, Math.sin(a) * d], scale: [1, 0.45, 1], metal: 0.9, rough: 0.35 }));
    }
    // Монеты россыпью
    const heap = count(260);
    const coin = new THREE.CylinderGeometry(0.11, 0.11, 0.025, 10);
    const coins = new THREE.InstancedMesh(coin, toon(0xf0c040, { metal: 0.95, rough: 0.3 }), 160 + heap);
    const dm = new THREE.Object3D();
    for (let i = 0; i < 160; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = Math.sqrt(rng.next()) * (o.r + 2.4);
      const top = Math.max(0, o.r * 0.42 * (1 - d / (o.r + 0.6)));
      dm.position.set(o.x + Math.cos(a) * d, 0.02 + top + rng.range(0, 0.05), o.z + Math.sin(a) * d);
      dm.rotation.set(rng.range(-0.5, 0.5), rng.range(0, 6), rng.range(-0.5, 0.5));
      dm.updateMatrix();
      coins.setMatrixAt(i, dm.matrix);
    }
    // Верх груды сложен из монет: лежат по склону каждой горки
    const nv = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < heap; i++) {
      const k = i % 6;
      const a = (k / 6) * Math.PI * 2;
      const d = k === 0 ? 0 : o.r * 0.7;
      const R = o.r * (k === 0 ? 0.85 : 0.55);
      const th = rng.range(0, Math.PI * 2);
      const ph = Math.sqrt(rng.next()) * 1.15;
      nv.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
      dm.position.set(o.x + Math.cos(a) * d + nv.x * R, -o.r * 0.25 + nv.y * R * 0.45 + 0.012, o.z + Math.sin(a) * d + nv.z * R);
      nv.set(nv.x * 0.45 + rng.range(-0.25, 0.25), nv.y, nv.z * 0.45 + rng.range(-0.25, 0.25)).normalize();
      dm.quaternion.setFromUnitVectors(up, nv);
      dm.updateMatrix();
      coins.setMatrixAt(160 + i, dm.matrix);
    }
    s.add(coins);
    // Сундуки и кубки
    for (const [a, d] of [
      [0.6, o.r + 0.9],
      [2.6, o.r + 1.1],
    ] as const) {
      const ch = new THREE.Group();
      ch.add(part(G.box(0.9, 0.55, 0.6), 0x7a4a24, { pos: [0, 0.28, 0], rough: 0.8, map: woodTex() }));
      ch.add(part(G.cyl(0.3, 0.3, 0.9, 12, ), 0x7a4a24, { pos: [0, 0.55, 0], rot: [0, 0, Math.PI / 2], map: woodTex() }));
      for (const x of [-0.35, 0.35]) ch.add(part(G.box(0.06, 0.62, 0.64), 0xc8a040, { pos: [x, 0.33, 0], metal: 0.9, rough: 0.35 }));
      ch.add(part(G.box(0.14, 0.16, 0.05), 0xd8b040, { pos: [0, 0.42, 0.31], metal: 0.9, rough: 0.3 }));
      ch.position.set(o.x + Math.cos(a) * d, 0, o.z + Math.sin(a) * d);
      ch.rotation.y = -a + Math.PI / 2;
      s.add(ch);
    }
    for (let i = 0; i < 5; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(o.r * 0.4, o.r + 1.4);
      const cup = new THREE.Group();
      cup.add(part(G.cyl(0.12, 0.05, 0.22, 10), gold, { pos: [0, 0.3, 0], metal: 0.95, rough: 0.25 }));
      cup.add(part(G.cyl(0.03, 0.03, 0.16, 6), gold, { pos: [0, 0.12, 0], metal: 0.95, rough: 0.25 }));
      cup.add(part(G.cyl(0.09, 0.09, 0.03, 10), gold, { pos: [0, 0.03, 0], metal: 0.95, rough: 0.25 }));
      cup.position.set(o.x + Math.cos(a) * d, Math.max(0, o.r * 0.35 * (1 - d / (o.r + 0.6))), o.z + Math.sin(a) * d);
      cup.rotation.z = rng.range(-0.6, 0.6);
      s.add(cup);
    }
    // Самоцветы
    for (let i = 0; i < 9; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(0, o.r);
      const col = [0xff2a3a, 0x3a8aff, 0x3aff8a, 0xb04aff][i % 4];
      const gem = new THREE.Mesh(faceted(new THREE.OctahedronGeometry(0.16, 0)), toon(col, { emissive: col, emissiveIntensity: 0.6, rough: 0.1 }));
      gem.position.set(o.x + Math.cos(a) * d, o.r * 0.45 * (1 - d / (o.r + 0.6)) + 0.1, o.z + Math.sin(a) * d);
      s.add(gem);
    }
    g.position.set(o.x, 0, o.z);
    s.add(g);
  }

  /** Пещерные ходы в стене кратера — оттуда вылетают стражи логова. */
  private buildCaves() {
    for (const sp of this.world.spawns) {
      const a = Math.atan2(sp.z, sp.x);
      const r = this.world.radius + 2.6;
      const g = new THREE.Group();
      // Тёмный зев и каменная арка
      const mouth = new THREE.Mesh(new THREE.CircleGeometry(2.6, 20, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0x050202 }));
      mouth.position.y = 0.02;
      g.add(mouth);
      for (let i = 0; i <= 6; i++) {
        const t = (i / 6) * Math.PI;
        {
          const st = new THREE.Mesh(jagged(new THREE.DodecahedronGeometry(0.8, 1), 0.18, i + a), basaltMaterial(0x30282a, 0.8));
          st.position.set(Math.cos(t) * 2.8, Math.sin(t) * 2.8, 0);
          st.rotation.set(i, i * 2, 0);
          g.add(st);
        }
      }
      // Тлеющие глаза во тьме
      for (const x of [-0.5, 0.5]) {
        const e = new THREE.Mesh(G.sphere(0.07, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff7a20 }));
        e.position.set(x + Math.cos(a * 3) * 0.6, 1.1, -0.3);
        g.add(e);
      }
      g.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      g.lookAt(0, 0, 0);
      this.scene.add(g);
      this.vents.push({ x: sp.x * 1.05, z: sp.z * 1.05 });
    }
  }

  private buildDecor(rng: Rng) {
    const s = this.scene;
    const R = this.world.radius;
    const free = (x: number, z: number, pad: number) => this.world.obstacles.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + pad);
    const bone = 0xcfc2a2;
    // Огромный череп дракона-предка у гнезда
    {
      const g = dragonSkull();
      g.position.set(this.world.ruins.x + 5.5, 0.42, this.world.ruins.z + 1.5);
      g.rotation.set(0.15, -0.7, 0.1);
      s.add(g);
    }
    // Рёбра и черепа поменьше
    for (let n = 0, tries = 0; n < 10 && tries < 200; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(7, R - 3);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (!free(x, z, 1.4)) continue;
      const g = new THREE.Group();
      if (n % 2 === 0) {
        // Грудная клетка
        g.add(part(G.cyl(0.07, 0.07, 2.2, 6), bone, { rot: [0, 0, Math.PI / 2], pos: [0, 0.08, 0] }));
        for (let i = 0; i < 5; i++) g.add(part(G.torus(0.55 - Math.abs(i - 2) * 0.06, 0.045, Math.PI * 0.9, 4, 10), bone, { pos: [-0.8 + i * 0.4, 0.05, 0], rot: [0, Math.PI / 2, Math.PI * 0.05] }));
      } else {
        const sk = dragonSkull();
        sk.scale.setScalar(0.32);
        sk.position.y = 0.13;
        sk.rotation.set(0.1, 0, 0.12);
        g.add(sk);
      }
      g.position.set(x, 0, z);
      g.rotation.y = rng.range(0, 6);
      s.add(g);
      n++;
    }
    // Кристаллы обсидиана с алым свечением
    const crystals = count(14);
    for (let n = 0, tries = 0; n < crystals && tries < 500; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(6, R - 1);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (!free(x, z, 1)) continue;
      const g = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const h = rng.range(0.5, 1.2);
        const c = new THREE.Mesh(faceted(new THREE.ConeGeometry(0.16, h, 5)), toon(0x1a0a10, { emissive: 0xc0201a, emissiveIntensity: 0.55, rough: 0.15, metal: 0.3 }));
        c.position.set(rng.range(-0.25, 0.25), h / 2, rng.range(-0.25, 0.25));
        c.rotation.set(rng.range(-0.4, 0.4), 0, rng.range(-0.4, 0.4));
        g.add(c);
      }
      g.position.set(x, 0, z);
      s.add(g);
      n++;
    }
    // Мелкие обломки базальта
    const pebGeo = faceted(new THREE.DodecahedronGeometry(0.16, 0));
    const pebN = count(260);
    const pebbles = new THREE.InstancedMesh(pebGeo, basaltMaterial(0x2c2422, 0.35), pebN);
    pebbles.castShadow = DETAIL.level >= 3;
    const dm = new THREE.Object3D();
    let k = 0;
    // Обломки лежат осыпями — у глыб, сталагмитов и подножия стен, а не ровной россыпью по всему полу
    const anchors = this.world.obstacles.filter((o) => o.kind === 'rock' || o.kind === 'stalagmite');
    for (let tries = 0; tries < pebN * 4 && k < pebN; tries++) {
      let x: number, z: number, sc: number;
      const pick = rng.next();
      if (pick < 0.55 && anchors.length) {
        const o = anchors[(rng.next() * anchors.length) | 0];
        const a = rng.range(0, Math.PI * 2);
        const d = o.r + 0.15 + Math.pow(rng.next(), 1.8) * 2.2;
        x = o.x + Math.cos(a) * d;
        z = o.z + Math.sin(a) * d;
        sc = rng.range(0.6, 2.2) * (1.4 - (d - o.r) / 2.6);
      } else if (pick < 0.85) {
        const a = rng.range(0, Math.PI * 2);
        const d = R - Math.pow(rng.next(), 1.5) * 3.5;
        x = Math.cos(a) * d;
        z = Math.sin(a) * d;
        sc = rng.range(0.7, 2.4);
      } else {
        const a = rng.range(0, Math.PI * 2);
        const d = Math.sqrt(rng.next()) * (R - 0.5);
        x = Math.cos(a) * d;
        z = Math.sin(a) * d;
        sc = rng.range(0.4, 1.0);
      }
      if (!free(x, z, 0.3) || Math.hypot(x, z) > R + 0.3) continue;
      dm.position.set(x, 0.03 * sc, z);
      dm.rotation.set(rng.range(0, 3), rng.range(0, 3), 0);
      dm.scale.set(sc, sc * rng.range(0.5, 0.9), sc);
      dm.updateMatrix();
      pebbles.setMatrixAt(k++, dm.matrix);
    }
    pebbles.count = k;
    pebbles.receiveShadow = true;
    s.add(pebbles);
    const emberN = count(90);
    const embers = new THREE.InstancedMesh(faceted(new THREE.DodecahedronGeometry(0.07, 0)), toon(0x3a1008, { emissive: 0xff5a1a, emissiveIntensity: 1.1 }), emberN);
    k = 0;
    for (let tries = 0; tries < emberN * 4 && k < emberN; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const d = Math.sqrt(rng.next()) * (R - 1);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (!free(x, z, 0.2)) continue;
      dm.position.set(x, 0.03, z);
      dm.rotation.set(rng.range(0, 3), rng.range(0, 3), 0);
      dm.scale.setScalar(rng.range(0.6, 1.8));
      dm.updateMatrix();
      embers.setMatrixAt(k++, dm.matrix);
    }
    embers.count = k;
    s.add(embers);
    // Искры поднимаются от трещин, хлопья пепла кружат (всё в шейдере)
    if (DETAIL.level >= 2) {
      s.add(motes({ count: DETAIL.level >= 3 ? 320 : 180, color: 0xff7a20, color2: 0xffc060, size: 0.08, area: 34, height: 9, rise: 0.9, drift: 0.8, flicker: 0.7 }));
      s.add(motes({ count: DETAIL.level >= 3 ? 160 : 90, color: 0x5a524e, color2: 0x8a807a, size: 0.09, area: 34, height: 8, rise: -0.25, drift: 1.6, additive: false, flicker: 0 }));
    }
    // Дымящие трещины
    for (let i = 0; i < 2 + DETAIL.level * 2; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(8, R - 4);
      this.vents.push({ x: Math.cos(a) * d, z: Math.sin(a) * d });
    }
  }

  update(dt: number, fx: Particles) {
    this.t += dt;
    for (const L of this.lights) L.l.intensity = L.base * (0.85 + Math.sin(this.t * 3.1 + L.ph) * 0.08 + Math.sin(this.t * 7.3 + L.ph * 2) * 0.05);
    this.emitT -= dt;
    if (this.emitT > 0) return;
    this.emitT = 0.05 / DETAIL.level;
    // Искры и пепел в воздухе
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * this.world.radius;
    fx.glow({ x: Math.cos(a) * d, y: 0.2, z: Math.sin(a) * d, vx: (Math.random() - 0.5) * 0.6, vy: 1.4 + Math.random() * 1.6, vz: (Math.random() - 0.5) * 0.6, life: 2.2, size: 0.09, color: Math.random() < 0.6 ? 0xff8a2a : 0xffd060 });
    const v = this.vents[(Math.random() * this.vents.length) | 0];
    if (v) {
      fx.puff({ x: v.x + (Math.random() - 0.5) * 1.5, y: 0.4, z: v.z + (Math.random() - 0.5) * 1.5, vy: 1.2, life: 2.6, size: 0.9, grow: 1.4, color: 0x3a2a26, alpha: 0.35 });
      if (Math.random() < 0.5) fx.glow({ x: v.x + (Math.random() - 0.5), y: 0.3, z: v.z + (Math.random() - 0.5), vy: 2.5, life: 1.2, size: 0.14, color: 0xffa040 });
    }
  }
}

/** Неровная, «каменная» поверхность: смещение вершин шумом по позиции. */
function jagged(geo: THREE.BufferGeometry, amp: number, seed: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = 1 + (vhash(x + seed, y, z) - 0.5) * amp * 2;
    p.setXYZ(i, x * k, y * (1 + (vhash(z, x + seed, y) - 0.5) * amp), z * k);
  }
  g.computeVertexNormals();
  return g;
}
