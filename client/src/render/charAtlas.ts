import * as THREE from 'three';
import { normalFor, textureAnisotropy } from './textures';

/**
 * Массив текстур персонажей. У героя или моба детали из разных материалов (кожа, металл, кольчуга, ткань,
 * шерсть…) — раньше на каждую фактуру уходила своя отрисовка (5–8 на моба). Здесь все фактуры лежат слоями
 * одного массива текстур, а номер слоя записан в вершинах — весь персонаж рисуется одним вызовом,
 * картинка та же. Слой 0 — «без текстуры» (белый цвет, ровная нормаль).
 */
const SIZE = 256;
const BYTES = SIZE * SIZE * 4;
let cap = 32;
let count = 1;
const layerOf = new Map<string, number>();

function blank(n: number): { map: THREE.DataArrayTexture; norm: THREE.DataArrayTexture } {
  const mk = (srgb: boolean) => {
    const t = new THREE.DataArrayTexture(new Uint8Array(BYTES * n), SIZE, SIZE, n);
    t.format = THREE.RGBAFormat;
    t.type = THREE.UnsignedByteType;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = textureAnisotropy();
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.onUpdate = () => {
      t.userData.uploaded = true;
    };
    return t;
  };
  const map = mk(true);
  const norm = mk(false);
  const m = map.image.data as Uint8Array;
  const nn = norm.image.data as Uint8Array;
  m.fill(255, 0, BYTES);
  for (let i = 0; i < BYTES; i += 4) {
    // Синий канал — не глубина нормали (она восстанавливается), а светлота рисунка: от неё зависит блеск
    nn[i] = nn[i + 1] = nn[i + 2] = 128;
    nn[i + 3] = 255;
  }
  // Слой 0 нужен и тогда, когда фактур ещё нет: без загрузки детали были бы чёрными
  map.needsUpdate = norm.needsUpdate = true;
  return { map, norm };
}

let arrays: { map: THREE.DataArrayTexture; norm: THREE.DataArrayTexture } | null = null;
/** Общие uniform-ы материалов персонажей (значение подменяется при росте массива). */
export const CHAR_MAP = { value: null as THREE.DataArrayTexture | null };
export const CHAR_NORM = { value: null as THREE.DataArrayTexture | null };

function ensure() {
  if (!arrays) {
    arrays = blank(cap);
    CHAR_MAP.value = arrays.map;
    CHAR_NORM.value = arrays.norm;
  }
  return arrays;
}

let scratch: CanvasRenderingContext2D | null = null;
/** Пиксели картинки 256×256, строки снизу вверх (как грузит обычная текстура с flipY). */
function pixels(img: CanvasImageSource): Uint8ClampedArray {
  if (!scratch) {
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    scratch = c.getContext('2d', { willReadFrequently: true })!;
  }
  scratch.setTransform(1, 0, 0, -1, 0, SIZE);
  scratch.clearRect(0, 0, SIZE, SIZE);
  scratch.drawImage(img, 0, 0, SIZE, SIZE);
  return scratch.getImageData(0, 0, SIZE, SIZE).data;
}

/** Номер слоя для текстуры детали (0 — без текстуры). Новая текстура дописывается в массив. */
export function charLayer(tex: THREE.Texture | null | undefined): number {
  const a0 = ensure();
  if (!tex || !(tex.image instanceof HTMLCanvasElement)) return 0;
  const key = tex.source.uuid;
  const known = layerOf.get(key);
  if (known !== undefined) return known;
  let a = a0;
  if (count >= cap) {
    // Места нет — массив больше на 16 слоёв, старые переносятся. Не вдвое: пустые слои — это десятки мегабайт
    cap += 16;
    const bigger = blank(cap);
    (bigger.map.image.data as Uint8Array).set(a.map.image.data as Uint8Array);
    (bigger.norm.image.data as Uint8Array).set(a.norm.image.data as Uint8Array);
    a.map.dispose();
    a.norm.dispose();
    a = arrays = bigger;
    CHAR_MAP.value = a.map;
    CHAR_NORM.value = a.norm;
  }
  const i = count++;
  layerOf.set(key, i);
  (a.map.image.data as Uint8Array).set(pixels(tex.image), i * BYTES);
  const n = normalFor(tex);
  if (n) {
    const at = i * BYTES;
    const N = a.norm.image.data as Uint8Array;
    const C = a.map.image.data as Uint8Array;
    N.set(pixels(n.image as HTMLCanvasElement), at);
    let mean = 0;
    for (let q = at; q < at + BYTES; q += 4) mean += C[q] * 0.3 + C[q + 1] * 0.59 + C[q + 2] * 0.11;
    mean /= SIZE * SIZE;
    for (let q = at; q < at + BYTES; q += 4) N[q + 2] = Math.max(0, Math.min(255, 128 + (C[q] * 0.3 + C[q + 1] * 0.59 + C[q + 2] * 0.11 - mean) * 1.6));
  }
  else (a.norm.image.data as Uint8Array).copyWithin(i * BYTES, 0, BYTES);
  for (const t of [a.map, a.norm]) {
    // Массив уже в видеопамяти — догружаем только новый слой, а не весь массив заново
    if (t.userData.uploaded) t.addLayerUpdate(i);
    t.needsUpdate = true;
  }
  return i;
}

/** То же заранее; true — фактура была новая, и на неё ушло время. */
export function freshLayer(tex: THREE.Texture | null | undefined): boolean {
  const n = count;
  charLayer(tex);
  return count > n;
}

let solo = false;
/** Сейчас собирается модель для второго рендера (иконки, портреты): её формы не делим с игрой — видеопамять у них разная. */
export const atlasSolo = () => solo;
/** Собрать и отрисовать модель вторым рендером. */
export function forSecondRenderer<T>(make: () => T): T {
  solo = true;
  try {
    return make();
  } finally {
    solo = false;
  }
}

/** Сколько слоёв какого массива уже видел второй рендер (иконки лавки, портреты). */
const seen = new WeakMap<THREE.DataArrayTexture, { count: number; aniso: number }>();

/**
 * Отрисовка вторым рендером. Видеопамять у каждого рендера своя, а список «догрузить слои» у текстуры один: без этой
 * обёртки новые фактуры доставались только тому, кто рисовал первым, и у второго вещи выходили чёрными.
 */
export function withSecondRenderer(draw: () => void) {
  const a = ensure();
  const saved = [a.map, a.norm].map((t) => {
    const keep = { t, pending: [...t.layerUpdates], uploaded: t.userData.uploaded as boolean | undefined };
    const s = seen.get(t);
    t.layerUpdates.clear();
    // Видел этот массив раньше — догрузить пропущенное, не видел — пустой список значит «целиком»
    if (s && s.aniso === t.anisotropy) for (let i = s.count; i < count; i++) t.addLayerUpdate(i);
    return keep;
  });
  draw();
  for (const { t, pending, uploaded } of saved) {
    // Отрисовка могла обойтись без массива — тогда он и не загружался
    if (t.userData.uploaded) seen.set(t, { count, aniso: t.anisotropy });
    t.layerUpdates.clear();
    for (const i of pending) t.addLayerUpdate(i);
    t.userData.uploaded = uploaded;
  }
}

/** Сколько слоёв занято (для проверки). */
export const charLayers = () => ({ count, cap });
if (import.meta.env.DEV) (globalThis as unknown as { __layers: typeof charLayers }).__layers = charLayers;

/** Смена качества графики: та же анизотропная фильтрация, что у остальных текстур. */
export function setCharAnisotropy(n: number) {
  if (!arrays || arrays.map.anisotropy === n) return;
  for (const t of [arrays.map, arrays.norm]) {
    t.anisotropy = n;
    // Новая фильтрация — новая текстура: загружается целиком
    t.layerUpdates.clear();
    t.userData.uploaded = false;
    t.needsUpdate = true;
  }
}

/** Вставки в шейдер стандартного материала: цвет и нормаль берутся из слоя массива. */
/** Самое яркое свечение детали, какое помещается в байт (glow.a — доля от него). */
export const GLOW_MAX = 4;

export function patchCharShader(sh: { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string }) {
  ensure();
  sh.uniforms.charMap = CHAR_MAP;
  sh.uniforms.charNorm = CHAR_NORM;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 glow;\nvarying float vLayer;\nvarying vec3 vGlow;')
    // Свечение детали — в вершинах (bake.ts). Нет светящихся деталей — нет и атрибута: он читается как (0, 0, 0, 1)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLayer = pbr.z * 255.0;\nvGlow = glow.rgb * (glow.a * ${GLOW_MAX.toFixed(1)});`);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vLayer;\nvarying vec3 vGlow;\nuniform mediump sampler2DArray charMap;\nuniform mediump sampler2DArray charNorm;')
    .replace('#include <map_fragment>', 'diffuseColor *= texture(charMap, vec3(vMapUv, floor(vLayer + 0.5)));\nvec3 charN = texture(charNorm, vec3(vNormalMapUv, floor(vLayer + 0.5))).xyz * 2.0 - 1.0;')
    .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive + vGlow;')
    // Углубления рисунка матовые, выступы натёрты до блеска — ткань, кожа и сталь перестают быть одинаково гладкими
    .replace('float metalnessFactor = vPbr.y;', 'float metalnessFactor = vPbr.y;\nroughnessFactor = clamp(roughnessFactor * (1.0 - 0.45 * charN.z), 0.12, 1.0);')
    .replace(
      '#include <normal_fragment_maps>',
      `vec3 mapN = vec3(charN.xy, sqrt(max(0.05, 1.0 - dot(charN.xy, charN.xy))));
      mapN.xy *= normalScale;
      normal = normalize(tbn * mapN);`,
    );
}
