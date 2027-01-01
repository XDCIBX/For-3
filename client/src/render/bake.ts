import * as THREE from 'three';
import { releaseFlow } from './flow';
import { addOutline, charMat, isCommon, toon } from './toon';
import { atlasSolo, charLayer, freshLayer, GLOW_MAX } from './charAtlas';
import { creases, openness, weather } from './shade';
import { sculptAhead, sketching } from './sculpt';
import { paced, whole } from './pace';

/**
 * «Запекание» моделей: детали внутри каждой анимируемой группы (рука, нога,
 * голова…) склеиваются в один меш с цветами в вершинах. Вместо десятков
 * отрисовок на персонажа остаётся по 2–3 на группу, а анимация групп
 * сохраняется. Оригинальные детали прячутся и возвращаются при unbake().
 */

const geoCache = new Map<string, THREE.BufferGeometry>();
/**
 * Сколько мешей пользуется склеенной геометрией. Без пользователей она освобождается
 * (с задержкой до конца текущей задачи — при смене экипировки неизменные части
 * сразу же берутся снова и не пересобираются). Без этого каждая покупка в лавке
 * оставляла в видеопамяти новые склейки, и к 25-й волне их набирались тысячи.
 */
const refs = new Map<THREE.BufferGeometry, number>();
const keyOf = new Map<THREE.BufferGeometry, string>();
const pending = new Set<THREE.BufferGeometry>();
let flushQueued = false;

function acquire(g: THREE.BufferGeometry): THREE.BufferGeometry {
  refs.set(g, (refs.get(g) ?? 0) + 1);
  return g;
}

function release(g: THREE.BufferGeometry) {
  const n = (refs.get(g) ?? 0) - 1;
  refs.set(g, Math.max(0, n));
  if (n > 0) return;
  pending.add(g);
  if (!flushQueued) {
    flushQueued = true;
    setTimeout(flush, 0);
  }
}

function flush() {
  flushQueued = false;
  for (const g of pending) {
    if ((refs.get(g) ?? 0) > 0) continue;
    const k = keyOf.get(g);
    if (k !== undefined && geoCache.get(k) === g) geoCache.delete(k);
    refs.delete(g);
    keyOf.delete(g);
    unfinished.delete(g);
    g.dispose();
  }
  pending.clear();
}

/** Склейки, которые ещё считаются порциями: что доделать и кому сообщить, когда форма готова. */
const unfinished = new Map<THREE.BufferGeometry, { job: Generator<void>; then: (() => void)[] }>();
/** Работы текущей сборки «в рассрочку» (см. begin): что досчитать и что взято; null — склеиваем сразу. */
let queue: { todo: THREE.BufferGeometry[]; got: THREE.BufferGeometry[] } | null = null;

function* complete(g: THREE.BufferGeometry): Generator<void> {
  const u = unfinished.get(g);
  if (!u) return;
  // Прерывать саму склейку нельзя: она генератор и второй раз не начнётся
  while (!whole(() => u.job.next()).done) yield;
  finished(g);
}

function finished(g: THREE.BufferGeometry) {
  const u = unfinished.get(g);
  unfinished.delete(g);
  for (const f of u?.then ?? []) f();
}

/** Доделать форму прямо сейчас: модель понадобилась раньше, чем её досчитали. */
function finishNow(g: THREE.BufferGeometry) {
  for (const _ of complete(g)) void _;
}

/** Вызвать, когда форма будет готова (обычно — сразу). */
function whenReady(g: THREE.BufferGeometry, f: () => void) {
  const u = unfinished.get(g);
  if (u) u.then.push(f);
  else f();
}

/**
 * Собрать модель сейчас, а тяжёлую склейку её деталей отложить: возвращает модель и остаток работы порциями.
 * Пока склейка не досчитана, она спрятана.
 */
export function begin<T>(make: () => T): [T, Generator<void>] {
  const outer = queue;
  const mine = (queue = { todo: [] as THREE.BufferGeometry[], got: [] as THREE.BufferGeometry[] });
  let ok = false;
  try {
    const made = make();
    ok = true;
    return [made, completeAll(mine.todo)];
  } finally {
    queue = outer;
    // Сборка прервана — начнётся заново, а взятое вернём
    if (!ok) for (const g of mine.got) release(g);
  }
}

function* completeAll(list: THREE.BufferGeometry[]): Generator<void> {
  for (const g of list) yield* complete(g);
}

/** То же для подготовки между кадрами: модель целиком готова, когда генератор закончился. */
export function* inSteps<T>(make: () => T): Generator<void, T> {
  const [made, rest] = yield* paced(() => begin(make));
  yield;
  yield* rest;
  return made;
}

/** Модель целиком порциями: сперва лепка (sculptAhead), потом сборка и склейка. make вызывается не раз — ничего снаружи не меняет. */
export function* crafted<T>(make: () => T): Generator<void, T> {
  yield* sculptAhead(() => void make());
  return yield* inSteps(make);
}

/** Пока форма считается, рисовать её нельзя; userData.hold — показать позже сам хозяин. */
function showWhenReady(m: THREE.Mesh) {
  if (!unfinished.has(m.geometry)) return;
  m.visible = false;
  whenReady(m.geometry, () => (m.visible = !m.userData.hold));
}

/** Помечает геометрию, принадлежащую одной модели: её освобождает releaseBaked (общие из кэша не помечать). */
export function own<T extends THREE.BufferGeometry>(g: T): T {
  g.userData.own = true;
  return g;
}

/** Склейкой ещё кто-то пользуется (геометрия со счётчиком ссылок). */
export const inUse = (g: THREE.BufferGeometry): boolean => refs.has(g);

/** Освободить склейки внутри объекта (модель героя снята, сцена больше не нужна). */
export function releaseBaked(root: THREE.Object3D) {
  releaseFlow(root);
  const skeletons = new Set<THREE.Skeleton>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    // Контур делит геометрию со своим мешем — считаем её один раз
    if (m.isMesh && m.userData.baked && m.name !== 'outline' && refs.has(m.geometry)) {
      // Одна деталь отпускает форму один раз: повторный вызов отнял бы её у чужой модели с той же склейкой
      if (!m.userData.freed) release(m.geometry);
      m.userData.freed = true;
    } else if (m.geometry?.userData.own) m.geometry.dispose();
    const sk = m.userData?.skeleton as THREE.Skeleton | undefined;
    if (sk) skeletons.add(sk);
  });
  // Текстура матриц костей скелета живёт в видеопамяти — освобождаем вместе со склейкой
  for (const sk of skeletons) sk.dispose();
}

/**
 * Копии вершин в памяти страницы нужны только до загрузки в видеопамять. Раньше каждая склейка лежала дважды, и к логову
 * и открытому миру набиралось больше гигабайта — телефон закрывал игру. Теперь копия отпускается сразу после загрузки.
 * Потерянный видеоконтекст поэтому не восстановить на месте: игра сохраняет место и перезагружается (platform/lifeline.ts).
 * Инструментам, которые читают вершины, копии нужны: страницы dev/ и адрес с `?keep` их оставляют (`?slim` в dev/ — отпустить).
 */
export const SLIM = { on: !(import.meta.env.DEV && (location.pathname.includes('/dev/') ? !/[?&]slim\b/.test(location.search) : /[?&]keep/.test(location.search))) };
function drop(this: THREE.BufferAttribute) {
  (this as { array: unknown }).array = NONE;
}
const NONE = new Uint8Array(0);

/** Отпустить копию вершин после загрузки. Только для форм, чьи вершины больше никто не читает и не меняет. */
export function slim<T extends THREE.BufferGeometry>(g: T, solo = atlasSolo()): T {
  if (!SLIM.on || solo) return g;
  if (!g.boundingSphere) g.computeBoundingSphere();
  for (const a of [...Object.values(g.attributes), g.index]) if (a && !(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) (a as THREE.BufferAttribute).onUpload(drop);
  return g;
}
const tmp = new THREE.Matrix4();
const tmpColor = new THREE.Color();

interface Part {
  /** Материал на миг сбора: склейка идёт порциями, а вспышка удара или невидимость тем временем подменяют материал. */
  mat: THREE.MeshStandardMaterial;
  mesh: THREE.Mesh;
  matrix: THREE.Matrix4;
  outline: number;
  /** Номер кости (для скелетной склейки персонажа). */
  bone?: number;
  /**
   * Гибкая деталь (плащ, борода, кончик шляпы): вершины плавно распределены по цепочке костей вдоль ломаной
   * их опор — деталь гнётся волной, а не поворачивается доской. Задаётся userData.chain = [кость, …] у меша.
   */
  chain?: { bones: number[]; p: [number, number, number][] };
  /** Живое тело одной лепкой: веса костей лежат в самой геометрии, здесь — какой номер кости чему соответствует. */
  rig?: number[];
  /**
   * Подол на ногах: кости [своя, левая сзади, правая сзади, левая спереди, правая спереди] и общая опора p. Ткань ниже опоры
   * плавно переходит от своей кости к той ноге, над которой висит. Задаётся userData.cling = [4 кости] у меша.
   */
  cling?: { bones: number[]; p: [number, number, number] };
  /** Мягкое место тела (живот купца): корпус → своя кость. Задаётся у корня — userData.soft. */
  soft?: { bones: [number, number]; c: [number, number, number]; r: [number, number, number] };
}

/** Мягкое место: всё, что лежит на кости `from` рядом с точкой `at` (в её осях), плавно переходит к кости `to`. */
export interface Soft {
  from: THREE.Object3D;
  to: THREE.Object3D;
  at: [number, number, number];
  r: [number, number, number];
}

const shines = (m: THREE.MeshStandardMaterial) => m.emissive.getHex() !== 0 && m.emissiveIntensity > 0;

/** glow — склейка умеет свечение (общий материал персонажей). Свой, не из кэша toon() материал может пульсировать — такая деталь остаётся отдельной. */
function canBake(m: THREE.Mesh, glow = true): boolean {
  const mat = m.material as THREE.MeshStandardMaterial;
  if (Array.isArray(mat) || !mat || !(mat as THREE.Material & { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial) return false;
  if (mat.transparent) return false;
  if (shines(mat) && !(glow && isCommon(mat) && !mat.emissiveMap)) return false;
  // Цвета в вершинах склейка умеет перенести (умножает на цвет материала), если они есть в геометрии
  if (mat.vertexColors && !m.geometry.attributes.color) return false;
  if (m.userData.noBake || m.name === 'outline' || !m.visible) return false;
  // Свой шейдер (базальт с прожилками, земля логова, качание листвы) склейка не перенесёт
  if (mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return false;
  return !!m.geometry.attributes.normal;
}

/** Непрозрачная деталь со своим, живым материалом (меняется каждый кадр): в общую склейку нельзя, но друг с другом — можно. */
function isLive(m: THREE.Mesh): boolean {
  const mat = m.material as THREE.MeshStandardMaterial;
  return (
    !Array.isArray(mat) && !!mat.isMeshStandardMaterial && !mat.transparent && !mat.alphaTest && !isCommon(mat) && m.visible && !m.userData.noBake && m.name !== 'outline' &&
    mat.onBeforeCompile === THREE.Material.prototype.onBeforeCompile && !mat.vertexColors && !!m.geometry.attributes.normal && !(m as THREE.InstancedMesh).isInstancedMesh && m.children.length === 0
  );
}

/** Нельзя прятать меш, если внутри него есть детали, которые не склеиваются (они бы исчезли вместе с ним). */
function safeToHide(m: THREE.Mesh, glow = true): boolean {
  let ok = true;
  m.traverse((c) => {
    if (c === m || c.name === 'outline') return;
    if (!(c as THREE.Mesh).isMesh || !canBake(c as THREE.Mesh, glow)) ok = false;
  });
  return ok;
}

function outlineOf(m: THREE.Mesh): number {
  const o = m.children.find((c) => c.name === 'outline') as THREE.Mesh | undefined;
  return o ? ((o.material as THREE.ShaderMaterial).uniforms.thickness.value as number) : 0;
}

/** Неподвижный объект: матрица считается один раз, а не каждый кадр (сдвинуть потом — вернуть matrixAutoUpdate). */
export function freeze(o: THREE.Object3D) {
  o.updateMatrix();
  o.matrixAutoUpdate = false;
  o.matrixWorldNeedsUpdate = true;
}

/**
 * Сцена собрана: всё, что в ней лежит прямо (склейки, участки земли, трава, деревья), неподвижно. Сама сцена тоже —
 * иначе она каждый кадр заставляла бы пересчитывать все вложенные матрицы. Подвижное помечено userData.dynamic
 * или лежит в группах — группы не трогаем.
 */
export function freezeScene(scene: THREE.Scene) {
  freeze(scene);
  for (const o of scene.children) {
    if (o.userData.dynamic || !o.matrixAutoUpdate) continue;
    if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.HemisphereLight).isHemisphereLight) {
      freeze(o);
      for (const c of o.children) if (c.name === 'outline') freeze(c);
    }
  }
}

const skipMatrices = () => {};

/** Далёкая модель за краем кадра «спит»: не рисуется, не обходится и не анимируется. */
export function sleep(o: THREE.Object3D, on: boolean) {
  if (!!o.userData.asleep === on) return;
  o.userData.asleep = on;
  o.visible = !on;
  if (on) o.updateMatrixWorld = skipMatrices;
  else delete (o as { updateMatrixWorld?: unknown }).updateMatrixWorld;
}

/**
 * Прячет деталь, вошедшую в склейку. Таких деталей в модели до сотни: three каждый кадр пересчитывал бы их матрицы,
 * хотя рисуется только склейка. Пока деталь спрятана, обход сцены её (и её детей — они тоже в склейке) пропускает;
 * запросы вроде getWorldPosition идут другим путём (updateWorldMatrix) и работают как прежде.
 */
function hidePart(m: THREE.Mesh) {
  m.visible = false;
  m.userData.hiddenByBake = true;
  // Деталь, которая сама движется (пульсирует, вертится), — тоже кость: её матрица нужна каждый кадр
  if (!m.userData.anim) m.updateMatrixWorld = skipMatrices;
}

function showPart(o: THREE.Object3D) {
  o.visible = true;
  o.userData.hiddenByBake = false;
  delete (o as { updateMatrixWorld?: unknown }).updateMatrixWorld;
}

/** Детали группы, включая неподвижные подгруппы; группы с userData.anim запекаются отдельно. */
function collect(group: THREE.Object3D, out: Part[], groups: THREE.Object3D[]) {
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const walk = (o: THREE.Object3D) => {
    for (const c of o.children) {
      if (c.userData.baked) continue;
      const m = c as THREE.Mesh;
      if (m.isMesh) {
        // Сама движется (пульсирует камень) — здесь костей нет, остаётся отдельной
        if (!m.userData.anim && canBake(m) && safeToHide(m)) out.push({ mesh: m, mat: m.material as THREE.MeshStandardMaterial, matrix: tmp.multiplyMatrices(inv, m.matrixWorld).clone(), outline: outlineOf(m) });
        walk(m);
      } else if (!(c as THREE.Sprite).isSprite && !(c as THREE.Points).isPoints) {
        // Анимируемые группы запекаются отдельно, неподвижные — вклеиваются в текущую
        if (c.userData.anim) groups.push(c);
        else walk(c);
      }
    }
  };
  walk(group);
}

const nm = new THREE.Matrix3();

/** Числа атрибута подряд (у обычного атрибута — его собственный массив, без копии). */
function plain(at: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number): ArrayLike<number> {
  const b = at as THREE.BufferAttribute;
  if (!(at as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && !b.normalized && b.itemSize === size) return b.array;
  const out = new Float32Array(at.count * size);
  for (let i = 0; i < at.count; i++) for (let c = 0; c < size; c++) out[i * size + c] = at.getComponent(i, c);
  return out;
}

/**
 * Гибкая привязка: вершина проецируется на ближайший отрезок ломаной опор — так получается её место
 * вдоль цепочки (u). Между соседними опорами вес плавно переходит к следующей кости. Для вертикальной
 * цепочки (плащ, борода) это просто высота; загнутые детали (свисающий кончик капюшона) гнутся верно.
 */
function chainWeights(chain: NonNullable<Part['chain']>, pos: Float32Array, si: Uint16Array, sw: Float32Array, from: number, n: number) {
  const cb = chain.bones;
  const P = chain.p;
  const acc = [0];
  const len2: number[] = [0];
  for (let j = 1; j < P.length; j++) {
    const l = Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1], P[j][2] - P[j - 1][2]);
    acc.push(acc[j - 1] + l);
    len2.push(Math.max(1e-8, l * l));
  }
  const ss = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  for (let i = from; i < from + n; i++) {
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    let best = Infinity;
    let u = 0;
    for (let j = 1; j < P.length; j++) {
      const A = P[j - 1];
      const dx = P[j][0] - A[0];
      const dy = P[j][1] - A[1];
      const dz = P[j][2] - A[2];
      const t = ((x - A[0]) * dx + (y - A[1]) * dy + (z - A[2]) * dz) / len2[j];
      const c = Math.min(1, Math.max(0, t));
      // За первой и последней опорой цепочка продолжается прямо
      const tc = j === 1 && t < 0 ? t : j === P.length - 1 && t > 1 ? t : c;
      const dist = (x - A[0] - dx * c) ** 2 + (y - A[1] - dy * c) ** 2 + (z - A[2] - dz * c) ** 2;
      if (dist < best - 1e-9) {
        best = dist;
        u = -(acc[j - 1] + tc * Math.sqrt(len2[j]));
      }
    }
    // Две самые весомые кости
    let prev = 1;
    let w0 = -Infinity;
    let w1 = -Infinity;
    let b0 = 0;
    let b1 = 0;
    for (let j = 1; j <= cb.length; j++) {
      // s[j] — насколько вершина уже «дальше» опоры j (j ≥ 1)
      const band = j < cb.length ? Math.max(0.03, (acc[j] - acc[j - 1]) * 0.55) : 0;
      const sj = j < cb.length ? ss((-acc[j] + band - u) / (2 * band)) : 0;
      const w = prev - sj;
      prev = sj;
      if (w > w0) {
        w1 = w0;
        b1 = b0;
        w0 = w;
        b0 = j - 1;
      } else if (w > w1) {
        w1 = w;
        b1 = j - 1;
      }
    }
    if (w1 === -Infinity) w1 = 0;
    const sum = w0 + w1 || 1;
    si[i * 4] = cb[b0];
    si[i * 4 + 1] = cb[b1];
    sw[i * 4] = w0 / sum;
    sw[i * 4 + 1] = w1 / sum;
  }
}

/** Веса подола: чем ниже опоры, тем больше ткань слушается ноги своей стороны (перед — колена, зад — голени и пятки). */
function clingWeights(c: NonNullable<Part['cling']>, pos: Float32Array, si: Uint16Array, sw: Float32Array, from: number, n: number) {
  const ss = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const [own, bl, br, fl, fr] = c.bones;
  for (let i = from; i < from + n; i++) {
    const z = pos[i * 3 + 2] - c.p[2];
    const k = ss((c.p[1] - pos[i * 3 + 1]) / 0.3) * ss(Math.abs(z) / 0.16);
    const r = ss((pos[i * 3] - c.p[0] + 0.11) / 0.22);
    si[i * 4] = own;
    si[i * 4 + 1] = z < 0 ? bl : fl;
    si[i * 4 + 2] = z < 0 ? br : fr;
    sw[i * 4] = 1 - k;
    sw[i * 4 + 1] = k * (1 - r);
    sw[i * 4 + 2] = k * r;
  }
}

/** Веса мягкого места: в середине — своя кость, к краям и за спину — корпус. */
function softWeights({ bones, c, r }: NonNullable<Part['soft']>, pos: Float32Array, si: Uint16Array, sw: Float32Array, from: number, n: number) {
  for (let i = from; i < from + n; i++) {
    const x = (pos[i * 3] - c[0]) / r[0], y = (pos[i * 3 + 1] - c[1]) / r[1], z = (pos[i * 3 + 2] - c[2]) / r[2];
    const d = Math.max(0, 1 - (x * x + y * y + (z > 0 ? z * z * 0.25 : z * z)));
    const k = d * d * (3 - 2 * d);
    si[i * 4] = bones[0];
    si[i * 4 + 1] = bones[1];
    sw[i * 4] = 1 - k;
    sw[i * 4 + 1] = k;
  }
}

/** Склеенная форма деталей: из запаса, посчитанная сразу или (внутри inSteps) поставленная в очередь. */
function buildGeometry(parts: Part[], withUv: boolean, char = false, worn = false): THREE.BufferGeometry {
  const key = parts
    .map((p) => {
      const mt = p.mat;
      return `${p.mesh.geometry.uuid}:${mt.color.getHexString()}:${mt.roughness}:${mt.metalness}:${mt.side}:${mt.map ? `${mt.map.source.uuid},${mt.map.repeat.x},${mt.map.repeat.y}` : ''}:${shines(mt) ? `${mt.emissive.getHexString()}*${mt.emissiveIntensity}` : ''}:${p.bone ?? ''}:${p.chain ? `${p.chain.bones.join(',')}/${p.chain.p.map((v) => v.map((c) => c.toFixed(3)).join(' ')).join(',')}` : ''}:${p.rig?.join(',') ?? ''}:${p.cling ? `${p.cling.bones.join(',')}/${p.cling.p.map((c) => c.toFixed(3)).join(',')}` : ''}:${p.soft ? `s${[...p.soft.bones, ...p.soft.c, ...p.soft.r].map((c) => c.toFixed(3)).join(',')}` : ''}:${p.matrix.elements.map((e) => e.toFixed(3)).join(',')}`;
    })
    .join('|') + (withUv ? 'uv' : '') + (char ? (worn ? 'worn' : 'char') : '') + (parts[0]?.bone !== undefined ? 'skin' : '') + (atlasSolo() ? 'solo' : '');
  const known = geoCache.get(key);
  if (known) {
    if (unfinished.has(known)) {
      if (queue) queue.todo.push(known);
      else finishNow(known);
    }
    queue?.got.push(known);
    return acquire(known);
  }
  const g = new THREE.BufferGeometry();
  geoCache.set(key, g);
  keyOf.set(g, key);
  unfinished.set(g, { job: fillGeometry(g, parts, withUv, char, worn, atlasSolo()), then: [] });
  if (queue) queue.todo.push(g);
  else finishNow(g);
  queue?.got.push(g);
  return acquire(g);
}

/** Общие массивы склейки. */
interface Pages {
  pos: Float32Array;
  nrm: Float32Array;
  uvs: Float32Array | null;
  col: Float32Array;
  pbr: Float32Array;
  layer: Float32Array | null;
  glow: Uint8Array | null;
  si: Uint16Array | null;
  sw: Float32Array | null;
  index: Uint16Array | Uint32Array;
}

/** Одна деталь — на своё место в общих массивах. Отдельная функция, а не тело генератора: её браузер ускоряет в разы лучше. */
function writePart({ pos, nrm, uvs, col, pbr, layer, glow, si, sw, index }: Pages, p: Part, n: number, ni: number, twice: number, v0: number, i0: number, char: boolean) {
  const src = p.mesh.geometry;
  const mt = p.mat;
  const pmap = mt.map;
  const e = p.matrix.elements;
  const ne = nm.getNormalMatrix(p.matrix).elements;
  const P0 = plain(src.attributes.position, 3);
  const N0 = plain(src.attributes.normal, 3);
  for (let i = 0; i < n; i++) {
    const j = i * 3;
    const o = (v0 + i) * 3;
    const x = P0[j];
    const y = P0[j + 1];
    const z = P0[j + 2];
    pos[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
    pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    const a = N0[j];
    const b = N0[j + 1];
    const c = N0[j + 2];
    const nx = ne[0] * a + ne[3] * b + ne[6] * c;
    const ny = ne[1] * a + ne[4] * b + ne[7] * c;
    const nz = ne[2] * a + ne[5] * b + ne[8] * c;
    const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    nrm[o] = nx * l;
    nrm[o + 1] = ny * l;
    nrm[o + 2] = nz * l;
  }
  if (uvs && src.attributes.uv && (pmap || !char)) {
    const U = plain(src.attributes.uv, 2);
    // Повтор и сдвиг текстуры детали — сразу в координаты (материал у склейки персонажа общий)
    const { repeat: rp, offset: of } = char && pmap ? pmap : { repeat: { x: 1, y: 1 }, offset: { x: 0, y: 0 } };
    for (let i = 0; i < n; i++) {
      uvs[(v0 + i) * 2] = U[i * 2] * rp.x + of.x;
      uvs[(v0 + i) * 2 + 1] = U[i * 2 + 1] * rp.y + of.y;
    }
  }
  // Зеркальная деталь (отрицательный масштаб): three разворачивает её при отрисовке, в склейке — разворачиваем сами
  const flip = p.matrix.determinant() < 0;
  const faces = (to: number, base: number, rev: boolean) => {
    const idx = src.index?.array;
    for (let i = 0; i < ni; i++) {
      const k = rev ? (i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i) : i;
      index[to + i] = base + (idx ? idx[k] : k);
    }
  };
  faces(i0, v0, flip);
  if (twice === 2) {
    // Двусторонняя деталь (плащ, капюшон, перепонка): склейка рисует только лицевую сторону,
    // поэтому добавляем вывернутую копию — изнанка не пропадает
    pos.copyWithin((v0 + n) * 3, v0 * 3, (v0 + n) * 3);
    uvs?.copyWithin((v0 + n) * 2, v0 * 2, (v0 + n) * 2);
    for (let i = 0; i < n * 3; i++) nrm[(v0 + n) * 3 + i] = -nrm[v0 * 3 + i];
    faces(i0 + ni, v0 + n, !flip);
  }
  tmpColor.copy(mt.color);
  const all = n * twice;
  // Слой массива текстур персонажей (0 — деталь без текстуры)
  if (layer) layer.fill(charLayer(pmap), v0, v0 + all);
  // Лепные детали несут затенение складок в цвете вершин, даже если их перекрасили обычным материалом
  if (glow && shines(mt)) {
    // Цвет свечения и его сила: в байтах — цвет относительно самого яркого канала и доля от GLOW_MAX
    const { r, g: gr, b } = mt.emissive;
    const top = Math.max(r, gr, b);
    const q = [r / top, gr / top, b / top, Math.min(1, (top * mt.emissiveIntensity) / GLOW_MAX)].map((x) => Math.round(x * 255));
    for (let i = v0; i < v0 + all; i++) glow.set(q, i * 4);
  }
  const vc = mt.vertexColors || src.userData.tinted ? (src.attributes.color as THREE.BufferAttribute | undefined) : undefined;
  const VC = vc && plain(vc, vc.itemSize), cs = vc?.itemSize ?? 3;
  const { r: cr, g: cg, b: cb } = tmpColor;
  for (let i = 0; i < all; i++) {
    const o = v0 + i;
    // Запечённое затенение: поверхности, смотрящие вниз (под подбородком, подмышки, низ одежды), темнее —
    // объём как от рассеянного света неба без дорогого SSAO
    const ao = 0.74 + 0.26 * Math.min(1, Math.max(0, (nrm[o * 3 + 1] + 0.85) / 1.5));
    let r = cr * ao;
    let gr = cg * ao;
    let b = cb * ao;
    if (VC) {
      const j = (i % n) * cs;
      r *= VC[j];
      gr *= VC[j + 1];
      b *= VC[j + 2];
    }
    col[o * 3] = r;
    col[o * 3 + 1] = gr;
    col[o * 3 + 2] = b;
    // Шероховатость и металличность детали — в вершины (см. pbrAttr в toon.ts)
    pbr[o * 2] = mt.roughness;
    pbr[o * 2 + 1] = mt.metalness;
  }
  if (si && sw) {
    if (p.chain) chainWeights(p.chain, pos, si, sw, v0, all);
    else if (p.cling) clingWeights(p.cling, pos, si, sw, v0, all);
    else if (p.rig) {
      const I0 = src.attributes.skinIndex.array, W0 = src.attributes.skinWeight.array;
      for (let i = 0; i < all; i++) {
        const j = (i % n) * 4;
        for (let c = 0; c < 4; c++) {
          si[(v0 + i) * 4 + c] = p.rig[I0[j + c]];
          sw[(v0 + i) * 4 + c] = W0[j + c];
        }
      }
    } else if (p.soft) softWeights(p.soft, pos, si, sw, v0, all);
    else
      // Жёсткая привязка к одной кости: деталь движется вместе со своей группой (рука, голова…)
      for (let i = v0; i < v0 + all; i++) {
        si[i * 4] = p.bone ?? 0;
        sw[i * 4] = 1;
      }
  }
}

function* fillGeometry(g: THREE.BufferGeometry, parts: Part[], withUv: boolean, char: boolean, worn: boolean, solo: boolean): Generator<void> {
  // Все детали пишутся сразу в общие массивы: без копии и промежуточной геометрии на каждую деталь.
  // Надевание вещи пересобирает героя целиком прямо в кадре, и раньше это было заметным рывком.
  const sizes = parts.map((p) => {
    const src = p.mesh.geometry;
    const twice = p.mat.side === THREE.DoubleSide ? 2 : 1;
    const v = src.attributes.position.count;
    return { v, i: src.index ? src.index.count : v, twice };
  });
  let V = 0;
  let I = 0;
  for (const z of sizes) {
    V += z.v * z.twice;
    I += z.i * z.twice;
  }
  const skin = parts.some((p) => p.bone !== undefined || p.chain);
  // Большой участок (город, лагерь) — это десяток мегабайт: память берём частями
  const big = V > 40000;
  const pos = new Float32Array(V * 3);
  const nrm = new Float32Array(V * 3);
  if (big) yield;
  const uvs = withUv ? new Float32Array(V * 2) : null;
  const col = new Float32Array(V * 3);
  if (big) yield;
  const pbr = new Float32Array(V * 2);
  const layer = char ? new Float32Array(V) : null;
  const glow = char && parts.some((p) => shines(p.mat)) ? new Uint8Array(V * 4) : null;
  const si = skin ? new Uint16Array(V * 4) : null;
  const sw = skin ? new Float32Array(V * 4) : null;
  const index = new (V > 65535 ? Uint32Array : Uint16Array)(I);
  if (big) yield;
  // Новая фактура в общем массиве — это перерисовка и рельеф: по одной за шаг
  if (char) for (const p of parts) if (freshLayer(p.mat.map)) yield;
  const put: Pages = { pos, nrm, uvs, col, pbr, layer, glow, si, sw, index };
  let v0 = 0;
  let i0 = 0;
  let work = 0;
  for (let at = 0; at < parts.length; at++) {
    const { v, i, twice } = sizes[at];
    if ((work += v * twice) > 9000 && at) {
      work = 0;
      yield;
    }
    writePart(put, parts[at], v, i, twice, v0, i0, char);
    v0 += v * twice;
    i0 += i * twice;
  }
  if (char && skin) {
    // Лицо под шлемом и капюшоном темнеет лишь слегка — его должно быть видно
    const face: [number, number][] = [];
    const lamps: [number, number][] = [];
    let from = 0;
    parts.forEach((p, i) => {
      const n = sizes[i].v * sizes[i].twice;
      if (p.mesh.userData.face) face.push([from, from + n]);
      else if (glow?.[from * 4 + 3] && sizes[i].v < 2000) lamps.push([from, from + n]);
      from += n;
    });
    // Мелкие огоньки (глаза, руны, камни) не затеняются: они светят сами
    const keep = lamps.map(([a, b]) => [a, col.slice(a * 3, b * 3), pbr.slice(a * 2, b * 2)] as const);
    yield;
    yield* shadeAll(pos, nrm, col, pbr, index, face, worn);
    for (const [a, c, m] of keep) {
      col.set(c, a * 3);
      pbr.set(m, a * 2);
    }
  }
  yield;
  const packed = { n: new Int16Array(V * 4), c: new Uint16Array(V * 4), s: new Uint8Array(V * 4), w: sw && new Uint8Array(V * 4) };
  for (let a = 0; a < V; a += 24000) {
    if (a) yield;
    const b = Math.min(V, a + 24000);
    packNormals(nrm, packed.n, a, b);
    packColors(col, packed.c, a, b);
    packSurface(pbr, layer, packed.s, a, b);
    if (sw && packed.w) packWeights(sw, packed.w, a, b);
  }
  if (V > 24000) yield;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(packed.n, 4, true));
  if (uvs) g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float16BufferAttribute(packed.c, 4));
  g.setAttribute('pbr', new THREE.BufferAttribute(packed.s, 4, true));
  if (glow) g.setAttribute('glow', new THREE.BufferAttribute(glow, 4, true));
  if (si && packed.w) {
    const wide = parts.some((p) => (p.bone ?? 0) > 255 || [p.chain?.bones, p.cling?.bones, p.rig].some((l) => l?.some((b) => b > 255)));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(wide ? si : new Uint8Array(si), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(packed.w, 4, true));
  }
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.boundingSphere = sphereOf(pos);
  slim(g, solo);
}

/** Тот же шар, что у three (середина рамки, самая дальняя вершина), без разбора каждой вершины через атрибут. */
function sphereOf(pos: Float32Array): THREE.Sphere {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const c = new THREE.Vector3((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
  let r2 = 0;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i] - c.x, y = pos[i + 1] - c.y, z = pos[i + 2] - c.z;
    r2 = Math.max(r2, x * x + y * y + z * z);
  }
  return new THREE.Sphere(c, Math.sqrt(r2));
}

// Плотная запись вершин: 44 байта вместо 80 у персонажа, 36 вместо 56 у декораций. На глаз разницы нет: нормаль — 16 бит на
// ось, цвет — половинная точность. У каждого атрибута размер кратен четырём байтам: иначе видеодрайвер iPhone держит ещё и свою копию.

function packNormals(n: Float32Array, out: Int16Array, from: number, to: number) {
  for (let i = from, j = from * 3, k = from * 4; i < to; i++, j += 3, k += 4) for (let c = 0; c < 3; c++) out[k + c] = Math.round(n[j + c] * 32767);
}

function packColors(c: Float32Array, out: Uint16Array, from: number, to: number) {
  const one = THREE.DataUtils.toHalfFloat(1);
  for (let i = from, j = from * 3, k = from * 4; i < to; i++, j += 3, k += 4) {
    for (let e = 0; e < 3; e++) out[k + e] = THREE.DataUtils.toHalfFloat(c[j + e]);
    out[k + 3] = one;
  }
}

/** Шероховатость, металличность и слой фактуры — по байту. */
function packSurface(p: Float32Array, layer: Float32Array | null, out: Uint8Array, from: number, to: number) {
  for (let i = from; i < to; i++) {
    out[i * 4] = Math.round(Math.min(1, Math.max(0, p[i * 2])) * 255);
    out[i * 4 + 1] = Math.round(Math.min(1, Math.max(0, p[i * 2 + 1])) * 255);
    if (layer) out[i * 4 + 2] = layer[i];
  }
}

/** Веса костей — по байту, в сумме ровно 255: иначе вершины на долю процента стягивались бы к началу координат. */
function packWeights(w: Float32Array, out: Uint8Array, from: number, to: number) {
  for (let k = from * 4; k < to * 4; k += 4) {
    const sum = w[k] + w[k + 1] + w[k + 2] + w[k + 3] || 1;
    let left = 255;
    let top = 0;
    for (let c = 0; c < 4; c++) {
      out[k + c] = Math.round((w[k + c] / sum) * 255);
      left -= out[k + c];
      if (w[k + c] > w[k + top]) top = c;
    }
    out[k + top] += left;
  }
}

/** Затенение тесных мест, пыль у земли и живая неровность цвета у собранного персонажа. */
function* shadeAll(pos: Float32Array, nrm: Float32Array, col: Float32Array, pbr: Float32Array, index: ArrayLike<number>, face: [number, number][], worn = false): Generator<void> {
  const open = yield* openness(pos, nrm, index);
  yield;
  for (const [a, b] of face) for (let i = a; i < b; i++) open[i] = 1 - (1 - open[i]) * 0.32;
  const tint = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      const o = i * 3;
      const a = open[i];
      const w = weather(pos[o], pos[o + 1], pos[o + 2]);
      // В щелях темнее и чуть теплее; металл там же тусклее — в складках доспеха копится копоть
      col[o] *= w * (0.3 + 0.7 * a);
      col[o + 1] *= w * (0.26 + 0.74 * a);
      col[o + 2] *= w * (0.25 + 0.75 * a);
      if (pbr[i * 2 + 1] > 0.3) pbr[i * 2] = Math.min(0.9, pbr[i * 2] + (1 - a) * 0.35 + (w - 1) * -1.2);
    }
  };
  for (let i = 0; i < open.length; i += 6000) {
    if (i) yield;
    tint(i, Math.min(open.length, i + 6000));
  }
  if (worn) {
    yield;
    yield* wear(pos, nrm, col, pbr, index, face);
  }
}

/**
 * Потёртости и рисунок формы у героев: кромки лат натёрты до блеска, гребни складок и швы светлее, ложбины темнее,
 * обувь и подол — в дорожной пыли. Так деталь читается и крупно в таверне, и мелко в бою.
 */
function* wear(pos: Float32Array, nrm: Float32Array, col: Float32Array, pbr: Float32Array, index: ArrayLike<number>, face: [number, number][]): Generator<void> {
  const cr = yield* creases(pos, nrm, index);
  yield;
  for (const [a, b] of face) for (let i = a; i < b; i++) cr[i] *= 0.25;
  const rub = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      const o = i * 3;
      const c = cr[i];
      const metal = pbr[i * 2 + 1] > 0.3;
      const k = c > 0 ? 1 + c * (metal ? 0.3 : 0.36) : 1 + c * (metal ? 0.42 : 0.55);
      // Светлая кромка чуть бледнее самой краски, тень в складке — гуще и теплее
      const l = (col[o] * 0.3 + col[o + 1] * 0.59 + col[o + 2] * 0.11) * k;
      const s = c > 0 ? c * 0.14 : c * 0.12;
      for (let e = 0; e < 3; e++) col[o + e] = Math.max(0, col[o + e] * k + (l - col[o + e] * k) * s);
      if (metal && c > 0) pbr[i * 2] = Math.max(0.16, pbr[i * 2] - c * 0.1);
      const d = Math.max(0, 1 - pos[o + 1] / 0.3) * 0.22;
      if (d > 0) {
        col[o] += (0.2 - col[o]) * d;
        col[o + 1] += (0.145 - col[o + 1]) * d;
        col[o + 2] += (0.09 - col[o + 2]) * d;
      }
    }
  };
  for (let i = 0; i < cr.length; i += 9000) {
    if (i) yield;
    rub(i, Math.min(cr.length, i + 9000));
  }
}

function bakeGroup(group: THREE.Object3D) {
  const parts: Part[] = [];
  const nested: THREE.Object3D[] = [];
  collect(group, parts, nested);
  if (parts.length >= 2) {
    // Корзины: (текстура) × (с контуром / без)
    const buckets = new Map<string, Part[]>();
    for (const p of parts) {
      const key = String(p.outline > 0);
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = []));
      b.push(p);
    }
    for (const b of buckets.values()) {
      const merged = new THREE.Mesh(buildGeometry(b, true, true), charMat(true));
      merged.userData.baked = true;
      merged.raycast = () => {};
      showWhenReady(merged);
      const ol = b.reduce((s, p) => s + p.outline, 0) / b.length;
      if (ol > 0) {
        addOutline(merged, Math.round(ol * 1000) / 1000);
        merged.children[0].userData.baked = true;
      }
      group.add(merged);
      for (const p of b) hidePart(p.mesh);
    }
  }
  for (const n of nested) bakeGroup(n);
}

/**
 * Склеить детали персонажа. Вызывать после того, как модель полностью собрана.
 *
 * Скелетная склейка: каждая анимируемая группа (userData.anim) становится костью одного скелета,
 * а все детали — одним мешем на текстуру (SkinnedMesh с жёсткой привязкой вершин к костям). Анимация
 * групп работает как прежде, а вместо 9–25 отрисовок на персонажа остаётся 1–4. Группы, которые
 * прячутся во время игры (крылья ворона, облик зверя, летящий молот — userData.ownMesh или скрытые
 * при склейке), склеиваются по-старому, отдельным мешем внутри группы, чтобы их можно было скрыть.
 * worn — потёртости и рисунок складок (герои).
 */
export function bake(root: THREE.Object3D, worn = false) {
  // Примерка перед лепкой (sculptAhead): вместо тел заглушки, склеивать нечего
  if (sketching()) return;
  root.updateWorldMatrix(true, true);
  const bones: THREE.Object3D[] = [root];
  const parts: Part[] = [];
  const separate: THREE.Object3D[] = [];
  /** Детали с живым материалом (пульсирующее нутро яиц, угли доспеха): у каждого материала — своя склейка на том же скелете. */
  const live = new Map<THREE.Material, Part[]>();
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const walk = (o: THREE.Object3D, bone: number) => {
    for (const c of o.children) {
      if (c.userData.baked) continue;
      const m = c as THREE.Mesh;
      if (m.isMesh) {
        const ok = canBake(m) && safeToHide(m);
        let b = bone;
        if (ok && m.userData.anim) b = bones.push(m) - 1;
        if (ok) parts.push({ mesh: m, mat: m.material as THREE.MeshStandardMaterial, matrix: tmp.multiplyMatrices(inv, m.matrixWorld).clone(), outline: 0, bone: b });
        else if (isLive(m)) {
          const mt = m.material as THREE.Material;
          if (m.userData.anim) b = bones.push(m) - 1;
          const p = { mesh: m, mat: m.material as THREE.MeshStandardMaterial, matrix: tmp.multiplyMatrices(inv, m.matrixWorld).clone(), outline: 0, bone: b };
          live.get(mt)?.push(p) ?? live.set(mt, [p]);
        }
        walk(m, b);
      } else if (!(c as THREE.Sprite).isSprite && !(c as THREE.Points).isPoints) {
        if (!c.visible || c.userData.ownMesh) {
          // Переключаемые группы — своим мешем
          if (c.userData.anim || c.userData.ownMesh) separate.push(c);
          continue;
        }
        if (c.userData.anim) {
          bones.push(c);
          walk(c, bones.length - 1);
        } else walk(c, bone);
      }
    }
  };
  walk(root, 0);
  // Гибкие детали: номера костей цепочки и места их опор (в координатах склейки)
  const pv = new THREE.Vector3();
  const soft = root.userData.soft as Soft | undefined;
  const softAt = soft ? pv.set(...soft.at).applyMatrix4(soft.from.matrixWorld).applyMatrix4(inv).toArray() : ([0, 0, 0] as [number, number, number]);
  for (const p of [...parts, ...[...live.values()].flat()]) {
    const rig = p.mesh.userData.bones as THREE.Object3D[] | undefined;
    if (rig && p.mesh.geometry.attributes.skinIndex) p.rig = rig.map((b) => Math.max(0, bones.indexOf(b)));
    const cling = (p.mesh.userData.cling as THREE.Object3D[] | undefined)?.map((b) => bones.indexOf(b));
    if (cling?.every((i) => i >= 0)) {
      const b = p.mesh.userData.cling[0] as THREE.Object3D;
      p.cling = { bones: [p.bone ?? 0, ...cling], p: pv.setFromMatrixPosition(b.matrixWorld).applyMatrix4(inv).toArray() };
      continue;
    }
    const chain = p.mesh.userData.chain as THREE.Object3D[] | undefined;
    if (!chain) {
      if (soft && !p.rig && p.bone === bones.indexOf(soft.from)) p.soft = { bones: [p.bone, bones.indexOf(soft.to)], c: softAt, r: soft.r };
      continue;
    }
    const idx = chain.map((b) => bones.indexOf(b));
    if (idx.some((i) => i < 0)) continue;
    p.chain = { bones: idx, p: chain.map((b) => pv.setFromMatrixPosition(b.matrixWorld).applyMatrix4(inv).toArray()) };
  }
  // Все детали — одним мешем: фактуры лежат слоями общего массива текстур (charAtlas.ts)
  const sets: [Part[], THREE.Material | null][] = parts.length >= 2 ? [[parts, null]] : [];
  // Живой материал не запечь, но его детали тоже можно свести в один меш. Одинокая деталь без костей остаётся собой
  for (const [mat, list] of live) if (list.length >= 2 || list[0].rig || list[0].chain || list[0].cling) sets.push([list, mat]);
  if (sets.length) {
    const skeleton = new THREE.Skeleton(bones as THREE.Bone[]);
    for (const [b, mat] of sets) {
      const merged = new THREE.SkinnedMesh(buildGeometry(b, true, !mat, worn), mat ?? charMat(true));
      merged.renderOrder = b[0].mesh.renderOrder;
      merged.userData.baked = true;
      merged.userData.skeleton = skeleton;
      merged.raycast = () => {};
      root.add(merged);
      merged.updateMatrixWorld(true);
      merged.bind(skeleton, merged.matrixWorld);
      // Рамка для отсечения камерой — по позе склейки с запасом на взмахи рук и ног
      // (в позе склейки кости стоят на своих местах, поэтому рамка скелетного меша — та же, что у геометрии)
      whenReady(merged.geometry, () => {
        merged.boundingSphere = merged.geometry.boundingSphere!.clone();
        merged.boundingSphere.radius *= 1.3;
      });
      showWhenReady(merged);
      for (const p of b) hidePart(p.mesh);
    }
  }
  for (const g of separate) bakeGroup(g);
}

/** Склейки внутри объекта (контуры — вместе со своими склейками). */
export function skins(root: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o.userData.baked && !o.parent?.userData.baked && !o.userData.worn) out.push(o);
  });
  return out;
}

/** Вернуть исходные детали (перед изменением экипировки). Склейки с пометкой userData.worn ещё донашиваются — их не трогаем. */
export function unbake(root: THREE.Object3D) {
  const remove = skins(root);
  root.traverse((o) => {
    if (o.userData.hiddenByBake) showPart(o);
  });
  for (const o of remove) discard(o);
}

/** Снять склейку и освободить её. */
export function discard(o: THREE.Object3D) {
  releaseBaked(o);
  o.removeFromParent();
}

/**
 * Склейка неподвижных декораций сцены по участкам (chunk × chunk):
 * сотни мелких деталей превращаются в несколько мешей на участок,
 * а участки вне экрана по-прежнему отсекаются камерой.
 * atlas — фактуры деталей берутся из общего массива текстур (как у персонажей): участок — одна отрисовка
 * (две с контуром) при любом числе фактур. Подходит для зданий и сооружений с текстурами до 256².
 */
export function bakeStatic(root: THREE.Object3D, chunk = 12, atlas = false) {
  for (const _ of bakeStaticSteps(root, chunk, atlas, queue !== null)) void _;
}

/** Склеить подвижную деталь (створку ворот) в один меш: она поворачивается целиком, а внутри неподвижна. */
export function bakePiece(o: THREE.Object3D) {
  // Полотнище или одинокая деталь — склеивать нечего; помеченное подвижным склейка обходит, поэтому метку ставить после
  if ((o as THREE.Mesh).isMesh) return;
  const parent = o.parent;
  const p = o.position.clone();
  o.removeFromParent();
  // Подальше от нуля — чтобы границы участков не разрезали деталь пополам
  o.position.set(500, 0, 500);
  bakeStatic(o, 1000, true);
  o.position.copy(p);
  parent?.add(o);
}

/** То же по частям: после каждого участка отдаёт управление (сцену следующей фазы готовим между кадрами). */
export function* bakeStaticSteps(root: THREE.Object3D, chunk = 12, atlas = false, queued = false): Generator<void> {
  if (sketching()) return;
  root.updateWorldMatrix(true, true);
  // Склейка добавляется в сам root — матрицы деталей считаем относительно него (root может быть сдвинут)
  const inv = root.matrixWorld.clone().invert();
  const groups = new Map<string, Part[]>();
  const pos = new THREE.Vector3();
  const victims: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || m.userData.baked) return;
    if (!canBake(m, atlas) || !safeToHide(m, atlas)) return;
    // Пропускаем скрытое и всё, что анимируется (помечено userData.dynamic)
    for (let q: THREE.Object3D | null = m; q; q = q.parent) if (!q.visible || q.userData.dynamic) return;
    m.getWorldPosition(pos);
    const cx = Math.floor(pos.x / chunk);
    const cz = Math.floor(pos.z / chunk);
    const map = (m.material as THREE.MeshStandardMaterial).map;
    const ol = outlineOf(m);
    const key = `${cx},${cz}|${atlas ? 'atlas' : (map?.uuid ?? '-')}|${ol > 0}|${m.castShadow}|${m.receiveShadow}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push({ mesh: m, mat: m.material as THREE.MeshStandardMaterial, matrix: inv.clone().multiply(m.matrixWorld), outline: ol });
    victims.push(m);
  });
  for (const parts of groups.values()) {
    if (parts.length < 2) continue;
    const map = parts[0].mat.map ?? undefined;
    // Форма участка — тоже порциями: большой участок поселения занимал бы кадр целиком. Внутри сборки «в рассрочку» (begin)
    // она просто встаёт в общую очередь
    const fill = () => (atlas ? buildGeometry(parts, true, true) : buildGeometry(parts, !!map));
    const shape = queued ? fill() : yield* inSteps(fill);
    const merged = atlas
      ? new THREE.Mesh(shape, charMat(false))
      : new THREE.Mesh(shape, toon(0xffffff, { vertexColors: true, map, pbrAttr: true }));
    merged.userData.baked = true;
    merged.raycast = () => {};
    const ol = parts.reduce((s, p) => s + p.outline, 0) / parts.length;
    if (ol > 0) addOutline(merged, Math.round(ol * 1000) / 1000);
    merged.castShadow = parts[0].mesh.castShadow;
    merged.receiveShadow = parts[0].mesh.receiveShadow;
    // Склейка стоит в начале координат root — своя матрица не меняется никогда
    freeze(merged);
    for (const c of merged.children) freeze(c);
    root.add(merged);
    showWhenReady(merged);
    for (const p of parts) p.mesh.userData.staticBaked = true;
    yield;
  }
  // Убираем склеенные оригиналы из сцены — меньше обхода графа каждый кадр
  for (const m of victims) {
    if (!m.userData.staticBaked) continue;
    const parent = m.parent;
    m.removeFromParent();
    // пустые группы-контейнеры тоже убираем
    let p = parent;
    while (p && p !== root && p.children.length === 0) {
      const up: THREE.Object3D | null = p.parent;
      p.removeFromParent();
      p = up;
    }
  }
}
