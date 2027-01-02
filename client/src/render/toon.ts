import * as THREE from 'three';
import { hideTex, normalFor } from './textures';
import { patchCharShader } from './charAtlas';
import { DETAIL, seg } from './detail';

/** Ступенчатая карта освещения — мультяшный «cel-shading». */
function makeGradient(): THREE.DataTexture {
  const steps = [90, 160, 215, 255];
  const data = new Uint8Array(steps.length * 4);
  steps.forEach((v, i) => data.set([v, v, v, 255], i * 4));
  const tex = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export const GRADIENT = makeGradient();
export const OUTLINE_COLOR = new THREE.Color(0x24160f);

const cache = new Map<string, THREE.Material>();
/** Материалы из общего кэша toon(): их никто не меняет на ходу, поэтому свечение такой детали можно запечь в вершины. */
const common = new WeakSet<THREE.Material>();
export const isCommon = (m: THREE.Material): boolean => common.has(m);

export interface ToonOpts {
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  vertexColors?: boolean;
  /** Текстура деталей (умножается на цвет). */
  map?: THREE.Texture;
  /** Явно задать металличность и шероховатость (иначе — по палитре). */
  metal?: number;
  rough?: number;
  /** Для склеенных моделей: шероховатость/металл берутся из вершин. */
  pbrAttr?: boolean;
  /** Контровой свет по силуэту (только персонажи). */
  rim?: boolean;
}

/**
 * Реалистичная поверхность: металл блестит и отражает небо, кожа и ткань матовые.
 * Тип поверхности определяется по палитре (металлы, кожа) и текстуре (ткань, дерево, камень).
 */
const METAL_HEX = new Set([
  0xd6dde3, 0x9fd4ff, 0xd4a6ff, 0xffe07a, 0xff7a6a, 0xffc93c, 0xffd54a, 0xffcf4a, 0xc7ced6, 0x8a96a0, 0x6d7680, 0x4a4a52, 0x6a6e76,
  0x8a8e96, 0xc8a24a, 0xa8822a, 0xb8c2cc, 0xcfd8dc, 0xa9b4bf, 0x7aa6d8, 0x8e62c9, 0xe7b84a, 0x6a1c22, 0x9aa6b2, 0x5b8fd0, 0x8a5ac7,
  0xf0c04a, 0x7d8894, 0x8e9aa6, 0xe0e8f0, 0x6a6a6a, 0xd8dee4, 0xfff0a0, 0x6f7b85, 0x3a3a42,
]);
const SKIN_HEX = new Set([0xffd3ac, 0xf5b98f, 0xe8b890, 0xffd0a8]);
const ROUGH_BY_TEX: Record<string, number> = { cloth: 0.95, clothbrocade: 0.8, clothbraid: 0.7, leathergrain: 0.62, wood: 0.85, bark: 0.92, rock: 0.9, stone: 0.88, leaf: 0.8, grass: 0.95, shingle: 0.82, thatch: 0.97, plaster: 0.93, cobble: 0.9, ashlar: 0.88, board: 0.86, thickhide: 0.66, dragonhide: 0.46 };

/** Приглушаем «конфетные» цвета: чуть меньше насыщенности и яркости — ближе к натуральным. */
export function natural(c: THREE.Color): THREE.Color {
  const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
  return c.setRGB(l + (c.r - l) * 0.8, l + (c.g - l) * 0.8, l + (c.b - l) * 0.8).multiplyScalar(0.94);
}

export interface Surface {
  rough: number;
  metal: number;
}
export function surfaceOf(hex: number, o: ToonOpts = {}): Surface {
  if (o.metal !== undefined) return { metal: o.metal, rough: o.rough ?? 0.35 };
  if (METAL_HEX.has(hex)) return { metal: 0.85, rough: o.rough ?? (hex === 0xffc93c || hex === 0xffd54a ? 0.3 : 0.38) };
  if (SKIN_HEX.has(hex)) return { metal: 0, rough: 0.55 };
  const texRough = o.map ? ROUGH_BY_TEX[(o.map.name || '').replace(/[^a-z]/g, '')] : undefined;
  return { metal: 0, rough: o.rough ?? texRough ?? 0.72 };
}

/** Цвета кожи мобов: на «высоком» и «ультра» они получают текстуру шкуры с рельефом. */
const HIDE_HEX = new Set([0x7a8f4a, 0x5f7438, 0x7d8a86, 0x8e9a92, 0x6a7f40, 0x6f7c78, 0x52662e, 0xb08a5a, 0xc09a6a]);

export function toon(color: THREE.ColorRepresentation, o: ToonOpts = {}): THREE.MeshStandardMaterial {
  if (!o.map && !o.vertexColors && DETAIL.level >= 2 && typeof color === 'number' && HIDE_HEX.has(color)) o = { ...o, map: hideTex() };
  const key = `${new THREE.Color(color).getHexString()}|${o.emissive ?? ''}|${o.emissiveIntensity ?? ''}|${o.transparent ?? ''}|${o.opacity ?? ''}|${o.side ?? ''}|${o.vertexColors ?? ''}|${o.map?.uuid ?? ''}|${o.metal ?? ''}|${o.rough ?? ''}|${o.pbrAttr ?? ''}|${o.rim ?? ''}`;
  let m = cache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    const hex = new THREE.Color(color).getHex();
    const sf = surfaceOf(hex, o);
    m = new THREE.MeshStandardMaterial({
      color: o.vertexColors ? new THREE.Color(color) : natural(new THREE.Color(color)),
      roughness: sf.rough,
      metalness: sf.metal,
      emissive: o.emissive ?? 0x000000,
      emissiveIntensity: o.emissiveIntensity ?? 1,
      transparent: o.transparent ?? false,
      opacity: o.opacity ?? 1,
      side: o.side ?? THREE.FrontSide,
      vertexColors: o.vertexColors ?? false,
      map: o.map ?? null,
      normalMap: o.map ? normalFor(o.map) : null,
      envMapIntensity: 0.55,
    });
    m.userData.surface = sf;
    // Исходный цвет из палитры (до приглушения) — по нему ищут материалы, например для текстур
    m.userData.hex = hex;
    if (m.normalMap) m.normalScale.set(0.6, 0.6);
    if (o.pbrAttr) withPbrAttr(m, !!o.rim);
    cache.set(key, m);
    common.add(m);
  }
  return m;
}

/**
 * Склеенные модели хранят шероховатость и металличность каждой детали в вершинах
 * (атрибут pbr) — один меш, но меч блестит, а плащ остаётся матовым.
 */
function withPbrAttr(m: THREE.MeshStandardMaterial, rim: boolean) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.rimK = rim ? CHAR_RIM : { value: 0 };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 pbr;\nvarying vec2 vPbr;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPbr = pbr.xy;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPbr;\nuniform float rimK;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPbr.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPbr.y;')
      // Контровой свет по краю силуэта (как в кино): отделяет персонажа от фона, окрашен цветом детали
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float rimF = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        totalEmissiveRadiance += (diffuseColor.rgb * 0.6 + vec3(0.25, 0.27, 0.32)) * pow(rimF, 3.0) * rimK;`,
      );
  };
  m.customProgramCacheKey = () => (rim ? 'pbr-attr-rim' : 'pbr-attr');
}

const charMats = new Map<string, THREE.MeshStandardMaterial>();
let stub: THREE.DataTexture | null = null;
/**
 * Материал склеенного персонажа: один на всех. Цвет детали, её шероховатость/металличность и номер слоя
 * текстуры лежат в вершинах (см. charAtlas.ts) — герой или моб целиком рисуется одним вызовом.
 */
export function charMat(rim: boolean): THREE.MeshStandardMaterial {
  const key = String(rim);
  let m = charMats.get(key);
  if (!m) {
    // Заглушка нужна только затем, чтобы шейдер получил UV и ветку карты нормалей; читается массив слоёв
    if (!stub) {
      stub = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
      stub.needsUpdate = true;
    }
    m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: stub, normalMap: stub, envMapIntensity: 0.55 });
    m.normalScale.set(0.95, 0.95);
    m.userData.surface = surfaceOf(0xffffff, {});
    m.userData.hex = 0xffffff;
    const mat = m;
    withPbrAttr(mat, rim);
    const base = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      base.call(mat, sh, r);
      patchCharShader(sh);
    };
    mat.customProgramCacheKey = () => (rim ? 'char-rim' : 'char');
    charMats.set(key, m);
  }
  return m;
}

/** Сила контрового света персонажей (меняется с качеством графики; 0 — выключен). */
export const CHAR_RIM = { value: 0.3 };

const basicCache = new Map<string, THREE.MeshBasicMaterial>();
export function glow(color: THREE.ColorRepresentation, opacity = 1, additive = true): THREE.MeshBasicMaterial {
  const key = `${new THREE.Color(color).getHexString()}|${opacity}|${additive}`;
  let m = basicCache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
      toneMapped: false,
    });
    basicCache.set(key, m);
  }
  return m;
}

const haloCache = new Map<string, THREE.MeshBasicMaterial>();
/**
 * Мягкое сияние на шаре: к краю сходит на нет (rim — наоборот, светится кромка, как у пузыря). Обычный glow() на
 * шаре виден плоским кругом с резкой границей.
 */
export function haloGlow(color: THREE.ColorRepresentation, opacity = 1, rim = false): THREE.MeshBasicMaterial {
  const key = `${new THREE.Color(color).getHexString()}|${opacity}|${rim}`;
  let m = haloCache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHaloN;\nvarying vec3 vHaloP;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvHaloN = normalMatrix * normal;\nvHaloP = mvPosition.xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHaloN;\nvarying vec3 vHaloP;')
        .replace(
          '#include <opaque_fragment>',
          `float hf = clamp(dot(normalize(vHaloN), normalize(-vHaloP)), 0.0, 1.0);
          diffuseColor.a *= ${rim ? '(0.25 + 1.6 * pow(1.0 - hf, 2.2)) * smoothstep(0.0, 0.12, hf)' : 'hf * hf * hf * 2.0'};
          #include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => `halo${rim ? 1 : 0}`;
    haloCache.set(key, m);
  }
  return m;
}

/** Общее время для шейдеров (ветер, вода, порталы). */
export const TIME = { value: 0 };
/** Точка фокуса (герой игрока): кроны между камерой и героем становятся полупрозрачными. */
export const FOCUS = { value: new THREE.Vector3(0, 1, 0) };
export const FADE_R = { value: 0 };

/** see — непрозрачность: крона на линии взгляда тает плавно. */
const FADE_GLSL = /* glsl */ `
  float see = 1.0;
  if (fadeR > 0.0) {
    vec3 toP = focus - cameraPosition;
    vec3 toF = vWPos - cameraPosition;
    float t = clamp(dot(toF, toP) / dot(toP, toP), 0.0, 1.0);
    float d = length(vWPos - (cameraPosition + toP * t));
    see = mix(0.4, 1.0, max(smoothstep(0.78, 1.16, d / fadeR), smoothstep(0.88, 0.97, t)));
  }`;

/** Контур по нормалям в пространстве камеры — одинаковая толщина при любом масштабе. Поддерживает инстансинг и ветер. */
function makeOutlineMaterial(thickness: number, sway = 0, fade = false) {
  return new THREE.ShaderMaterial({
    defines: fade ? { FADE: 1 } : {},
    uniforms: { thickness: { value: thickness }, color: { value: OUTLINE_COLOR }, time: TIME, sway: { value: sway }, focus: FOCUS, fadeR: FADE_R },
    vertexShader: /* glsl */ `
      uniform float thickness;
      uniform float time;
      uniform float sway;
      varying vec3 vWPos;
      void main() {
        vec4 local = vec4(position, 1.0);
        vec3 nrm = normal;
        float s = sway * max(0.0, position.y);
        #ifdef USE_INSTANCING
          float ph = time * 1.6 + instanceMatrix[3][0] * 0.3 + instanceMatrix[3][2] * 0.2;
          local.x += sin(ph) * s;
          local.z += sin(ph * 0.8) * s * 0.6;
          local = instanceMatrix * local;
          nrm = mat3(instanceMatrix) * nrm;
        #endif
        vWPos = (modelMatrix * local).xyz;
        vec4 mv = modelViewMatrix * local;
        vec3 n = normalize(normalMatrix * nrm);
        mv.xyz += n * thickness;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform vec3 focus;
      uniform float fadeR;
      varying vec3 vWPos;
      void main() {
        #ifdef FADE
        ${FADE_GLSL}
        if (see < 0.9) discard;
        #endif
        gl_FragColor = vec4(color, 1.0);
      }`,
    side: THREE.BackSide,
  });
}

const outlineMats = new Map<string, THREE.ShaderMaterial>();
export function outlineMaterial(thickness: number, sway = 0, fade = false) {
  const key = `${thickness}|${sway}|${fade}`;
  let m = outlineMats.get(key);
  if (!m) {
    m = makeOutlineMaterial(thickness, sway, fade);
    outlineMats.set(key, m);
  }
  return m;
}

/** Тун-материал с покачиванием на ветру (для крон деревьев, травы). fade — просвечивание перед героем. */
export function swayToon(color: THREE.ColorRepresentation, amount: number, opts: THREE.MeshStandardMaterialParameters = {}, fade = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: natural(new THREE.Color(color)), roughness: 0.82, metalness: 0, envMapIntensity: 0.7, ...opts });
  // Качается на ветру в шейдере — в проход затенения (AO) не идёт: там оно стоит неподвижно
  m.userData.noAO = true;
  // Листва и трава: нормаль общая у обеих сторон листа (иначе изнанка чернеет), край — сглаженный, вдали не редеет
  const leafy = opts.side === THREE.DoubleSide, cut = !!opts.alphaTest && !!opts.map;
  // Просвет — той же долей сглаживания: гладкий, без сортировки и без клетки из выброшенных точек (она на экране телефона читалась зерном)
  if (cut || fade) m.alphaToCoverage = true;
  if (opts.map && !opts.normalMap) {
    m.normalMap = normalFor(opts.map);
    m.normalScale.set(0.5, 0.5);
  }
  m.onBeforeCompile = (sh) => {
    sh.uniforms.time = TIME;
    sh.uniforms.focus = FOCUS;
    sh.uniforms.fadeR = FADE_R;
    sh.vertexShader =
      'uniform float time;\nvarying vec3 vWPos;\n' +
      sh.vertexShader
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        {
          float s = ${amount.toFixed(3)} * max(0.0, position.y);
          #ifdef USE_INSTANCING
            float ph = time * 1.6 + instanceMatrix[3][0] * 0.3 + instanceMatrix[3][2] * 0.2;
          #else
            float ph = time * 1.6;
          #endif
          transformed.x += sin(ph) * s;
          transformed.z += sin(ph * 0.8) * s * 0.6;
        }`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
        {
          vec4 wp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
          #endif
          vWPos = (modelMatrix * wp).xyz;
        }`,
        );
    if (leafy) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#undef DOUBLE_SIDED\n#include <normal_fragment_begin>');
    if (cut)
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec2 tc = vMapUv * vec2(textureSize(map, 0));
          vec2 tx = dFdx(tc), ty = dFdy(tc);
          diffuseColor.a *= 1.0 + 0.25 * max(0.0, 0.5 * log2(max(dot(tx, tx), dot(ty, ty))));
        }`,
      );
    if (fade) {
      sh.fragmentShader =
        'uniform vec3 focus;\nuniform float fadeR;\nvarying vec3 vWPos;\n' +
        sh.fragmentShader.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n${FADE_GLSL}\n  diffuseColor.a *= see;`);
    }
  };
  m.customProgramCacheKey = () => `sway${amount}|${fade}|${leafy}|${cut}`;
  return m;
}

/** Инстансированная копия-контур для InstancedMesh. */
/**
 * Мультяшный контур выключен: реалистичный рендер обходится без чёрной обводки
 * (и экономит отрисовку на каждый склеенный меш). Функции оставлены, чтобы
 * не трогать сотни мест сборки моделей.
 */
export const OUTLINES = false;
export function instancedOutline(mesh: THREE.InstancedMesh, thickness = 0.04, sway = 0, fade = false): THREE.Object3D {
  if (!OUTLINES) return new THREE.Group();
  const o = new THREE.InstancedMesh(mesh.geometry, outlineMaterial(thickness, sway, fade), mesh.count);
  o.instanceMatrix = mesh.instanceMatrix;
  o.frustumCulled = false;
  return o;
}

export function addOutline<T extends THREE.Mesh>(mesh: T, thickness = 0.035): T {
  if (!OUTLINES) return mesh;
  const o = new THREE.Mesh(mesh.geometry, outlineMaterial(thickness));
  o.name = 'outline';
  o.raycast = () => {};
  mesh.add(o);
  return mesh;
}

/** Хелпер: меш с тун-материалом и (опционально) контуром. */
export function part(
  geo: THREE.BufferGeometry,
  color: THREE.ColorRepresentation,
  opts: ToonOpts & { outline?: number | false; pos?: [number, number, number]; rot?: [number, number, number]; scale?: [number, number, number] | number } = {},
): THREE.Mesh {
  // Геометрия со своим тоном в вершинах (пряди волос и шерсти): цвет детали умножается на него
  if (geo.userData.tinted && !opts.vertexColors) {
    opts = { ...opts, vertexColors: true };
    color = natural(new THREE.Color(color)).getHex();
  }
  const m = new THREE.Mesh(geo, toon(color, opts));
  if (opts.pos) m.position.set(...opts.pos);
  if (opts.rot) m.rotation.set(...opts.rot);
  if (opts.scale !== undefined) {
    if (typeof opts.scale === 'number') m.scale.setScalar(opts.scale);
    else m.scale.set(...opts.scale);
  }
  if (opts.outline !== false) addOutline(m, opts.outline ?? 0.03);
  return m;
}

// Общие геометрии
const geoCache = new Map<string, THREE.BufferGeometry>();
function cached<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  key = `${DETAIL.level}|${key}`;
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g as T;
}
export const G = {
  sphere: (r = 1, w = 16, h = 12) => cached(`s${r}|${w}|${h}`, () => new THREE.SphereGeometry(r, seg(w), seg(h))),
  box: (x: number, y: number, z: number) => cached(`b${x}|${y}|${z}`, () => new THREE.BoxGeometry(x, y, z)),
  cyl: (rt: number, rb: number, h: number, n = 12) => cached(`c${rt}|${rb}|${h}|${n}`, () => new THREE.CylinderGeometry(rt, rb, h, seg(n))),
  cone: (r: number, h: number, n = 12) => cached(`k${r}|${h}|${n}`, () => new THREE.ConeGeometry(r, h, n < 7 ? n : seg(n))),
  capsule: (r: number, l: number) => cached(`p${r}|${l}`, () => new THREE.CapsuleGeometry(r, l, seg(6), seg(12))),
  torus: (r: number, t: number, arc = Math.PI * 2, rs = 8, ts = 20) => cached(`t${r}|${t}|${arc}|${rs}|${ts}`, () => new THREE.TorusGeometry(r, t, rs < 5 ? rs : seg(rs), seg(ts), arc)),
  ico: (r: number, d = 0) => cached(`i${r}|${d}`, () => new THREE.IcosahedronGeometry(r, d)),
  dodeca: (r: number) => cached(`d${r}`, () => faceted(new THREE.DodecahedronGeometry(r, 0))),
  halfSphere: (r: number) => cached(`h${r}`, () => new THREE.SphereGeometry(r, seg(16), seg(10), 0, Math.PI * 2, 0, Math.PI / 2)),
};

/** Гранёная геометрия (плоские нормали) — для камней и кристаллов. */
export function faceted<T extends THREE.BufferGeometry>(geo: T): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

export const RARITY_HEX: Record<string, number> = {
  common: 0xc9d3da,
  rare: 0x47a8ff,
  epic: 0xbe6bff,
  legendary: 0xffb321,
  relic: 0xff3b3b,
};

/** Мягкая круглая тень под персонажами. */
let blobTex: THREE.CanvasTexture | null = null;
export function blobShadow(size = 1.2): THREE.Mesh {
  if (!blobTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)');
    gr.addColorStop(0.6, 'rgba(0,0,0,0.3)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    blobTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(
    cached('blobplane', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }),
  );
  m.name = 'blob';
  m.scale.setScalar(size);
  m.position.y = 0.03;
  m.renderOrder = 1;
  return m;
}

/** Листва карточками: изнанка освещается как лицо — иначе половина листьев чёрная. */
export function leafy<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#undef DOUBLE_SIDED\n#include <normal_fragment_begin>');
  };
  m.customProgramCacheKey = () => 'leafy';
  return m;
}

let flagM: THREE.MeshStandardMaterial | null = null;
/**
 * Ткань флагов: полотнище колышется, золотая кайма и восьмилучевая звезда рисуются прямо в шейдере — без лишней
 * геометрии и мерцания. Атрибут fl: [вдоль 0…1 от крепления, поперёк −1…1, длина, ширина] в метрах; цвет — в вершинах.
 */
export function flagMat(map: THREE.Texture): THREE.MeshStandardMaterial {
  if (flagM) return flagM;
  const m = (flagM = new THREE.MeshStandardMaterial({ map, vertexColors: true, side: THREE.DoubleSide, roughness: 0.85, envMapIntensity: 0.7 }));
  m.userData.noAO = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.time = TIME;
    sh.vertexShader = 'uniform float time;\nattribute vec4 fl;\nvarying vec4 vFl;\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vFl = fl;
        float fPh = position.x * 5.2 + position.y * 2.1 - time * 4.2 + modelMatrix[3].x * 1.7 + modelMatrix[3].z;
        float fW = min(0.09, fl.z * 0.085) * pow(fl.x, 0.8);
        objectNormal.xy -= fW * (cos(fPh) + 0.8 * cos(fPh * 2.3 + 1.0)) * vec2(5.2, 2.1);
        objectNormal = normalize(objectNormal);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.z += fW * (sin(fPh) + 0.35 * sin(fPh * 2.3 + 1.0));`);
    sh.fragmentShader = 'varying vec4 vFl;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        {
          float along = vFl.x * vFl.z, across = vFl.y * vFl.w * 0.5, B = vFl.w * 0.075;
          float edge = min(vFl.w * 0.5 - abs(across), (1.0 - vFl.x) * vFl.z);
          float R = vFl.w * 0.3, C = min(0.44 * vFl.z, vFl.w * 0.55);
          vec2 p = vec2(along - C, across);
          float a = atan(p.y, p.x), k = mod(a, 0.7853982) - 0.3926991, big = step(0.0, cos(a * 4.0));
          float tip = R * mix(0.72, 1.0, big), at = abs(mod(a + 0.3926991, 0.7853982) - 0.3926991);
          // Луч — отрезок от острия (угол 0) до впадины (угол π/8)
          vec2 T = vec2(tip, 0.0), V = R * 0.42 * vec2(0.9238795, 0.3826834), P = length(p) * vec2(cos(at), sin(at));
          vec2 E = V - T;
          float d = (E.x * (P.y - T.y) - E.y * (P.x - T.x)) / length(E);
          float w = fwidth(along) + fwidth(across);
          float mask = max(1.0 - smoothstep(B - w, B + w, edge), smoothstep(-w, w, d));
          float cloth = dot(diffuseColor.rgb, vec3(0.33)) / max(0.001, dot(vColor.rgb, vec3(0.33)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.53, 0.08) * cloth, mask);
        }`);
  };
  m.customProgramCacheKey = () => 'flag';
  return m;
}
