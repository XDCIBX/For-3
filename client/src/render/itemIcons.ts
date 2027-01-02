import * as THREE from 'three';
import { TEMPLATE_BY_ID, emptyEquip, makeItem, type Equip, type HeroClass, type PathId, type Rarity } from '@game/shared';
import { buildWeapon } from './weapons';
import { buildAmulet, buildRing, type Built } from './equipment';
import { buildWarShield } from './shields';
import { buildHelmet } from './headwear';
import { HeroModel } from './heroes';
import { CompanionModel } from './companions';
import { headShape } from './anatomy';
import { crafted } from './bake';
import { makeEnvironment } from './env';
import { G, part } from './toon';
import { spectralAhead } from './spectral';
import { forSecondRenderer, withSecondRenderer } from './charAtlas';

/**
 * Иконки предметов для лавки: рендер настоящих 3D-моделей оружия и доспехов
 * в маленьком отдельном рендерере, один раз на предмет — дальше из кэша.
 * Рендер идёт по одному предмету за кадр, чтобы открытие таверны не подвисало.
 */

const SIZE = 256;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let failed = false;
const cache = new Map<string, string>();
/** Работа над картинкой — порциями: сборка модели, склейка, два снимка. */
type Job = Generator<void | 'wait', string | null>;
const queue: { key: string; make: () => Job }[] = [];
let pumping = false;

function setup(): boolean {
  if (renderer) return true;
  if (failed) return false;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(SIZE, SIZE, false);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    scene = new THREE.Scene();
    scene.environment = makeEnvironment(renderer, '#5a6a8a', '#e8e0d0', '#5a4a3a', 'rgba(255,250,235,1)');
    scene.add(new THREE.HemisphereLight(0xfff4e8, 0x5a4a3a, 0.9));
    const key = new THREE.DirectionalLight(0xfff0dc, 3.2);
    key.position.set(2, 3, 4);
    const rim = new THREE.DirectionalLight(0xa8c8ff, 2.2);
    rim.position.set(-3, 2, -2);
    scene.add(key, rim);
    return true;
  } catch {
    failed = true;
    return false;
  }
}

/** Модель предмета для иконки и как на неё смотреть. */
function build(tpl: string, rarity: Rarity, cls: HeroClass): { obj: THREE.Object3D; focus?: (o: THREE.Object3D) => THREE.Box3; tight?: boolean; dispose?: () => void } {
  const slot = TEMPLATE_BY_ID[tpl]?.slot ?? 'weapon';
  const built: Built = { parts: [], glow: [], spin: [] };
  if (slot === 'weapon') {
    const w = buildWeapon(tpl, rarity, built);
    const g = new THREE.Group();
    g.add(w);
    // Наискосок, остриём вверх-вправо, слегка в три четверти — видно фаски и объём
    if (tpl === 'crossbow' || tpl === 'repeater') {
      // В профиль болтом вверх-вправо, сверху чуть видна дуга с тетивой
      w.rotation.y = Math.PI / 2 - 0.45;
      g.rotation.set(0.55, 0, 0.55);
    }
    else if (tpl === 'bow' || tpl === 'recurve' || tpl === 'harpbow') {
      // Лук плоскостью к зрителю, чуть наклонён
      w.rotation.set(0, -Math.PI / 2 + 0.35, 0);
      g.rotation.z = -0.55;
    }
    else if (tpl === 'tome' || tpl === 'claws' || tpl === 'knuckles' || tpl === 'gauntlets' || tpl === 'chakrams' || tpl === 'drum' || tpl === 'astrolabe') w.rotation.set(0.2, 0.5, 0);
    else if (TEMPLATE_BY_ID[tpl].cls === 'umbra') {
      // Оружие Тени парное: два клинка накрест
      const w2 = buildWeapon(tpl, rarity, built);
      const k = tpl === 'knitpins' ? 2 : 1;
      for (const [o, s] of [[w, -1], [w2, 1]] as const) {
        const tilt = new THREE.Group();
        o.rotation.y = s * 0.5;
        tilt.add(o);
        tilt.scale.set(k, 1, k);
        tilt.rotation.z = s * 0.62;
        tilt.position.set(-s * 0.1, 0, s * 0.05);
        g.add(tilt);
      }
    }
    else if (TEMPLATE_BY_ID[tpl].cls === 'alchemist') {
      // Сосуды стоят горлом вверх, носик — в сторону; в ступку видно сверху, рядом пестик
      w.rotation.y = tpl === 'gourd' || tpl === 'mortar' ? 0.5 : 1.15;
      g.rotation.set(tpl === 'mortar' ? 0.62 : 0.16, 0, tpl === 'mortar' ? 0 : -0.16);
      if (tpl === 'mortar') {
        const p = buildWeapon('pestle', rarity, built);
        p.rotation.set(0.25, 0, Math.PI + 0.62);
        p.position.set(0.13, 0.36, 0.02);
        g.add(p);
      }
    }
    else w.rotation.set(0, 0.55, -Math.PI / 4);
    // Воину с оружием достаётся и щит — он виден за клинком
    const sh = new THREE.Group();
    if (buildWarShield(sh, tpl, rarity, built)) {
      sh.position.set(tpl === 'spear' ? 0.42 : 0.52, 0.16, -0.35);
      sh.rotation.set(0.08, 0.3, 0);
      sh.scale.setScalar(tpl === 'spear' ? 1.15 : 0.85);
      g.add(sh);
    }
    return { obj: g };
  }
  if (slot === 'helmet') {
    const g = new THREE.Group();
    // Болванка — тёмная, матовая, на стойке: видно, что вещь — сам убор
    const form = part(headShape('human'), 0x2c2a36, { outline: false, rough: 0.95 });
    form.scale.multiplyScalar(0.97);
    g.add(form, part(G.cyl(0.13, 0.19, 0.26, 20), 0x2c2a36, { pos: [0, -0.47, -0.02], outline: false, rough: 0.95 }));
    buildHelmet(g, tpl, rarity, built);
    // Венец тонкий — без болванки: иначе в кадре одна голова
    if (tpl === 'circlet') g.children.slice(0, 2).forEach((o) => (o.visible = false));
    g.rotation.set(tpl === 'circlet' ? 0.42 : 0.15, 0.55, 0);
    return { obj: g };
  }
  if (slot === 'amulet') {
    const g = new THREE.Group();
    buildAmulet(g, tpl, rarity, built, 'icon', (_a, y) => 0.281 - Math.max(0, y - 0.5) * 0.36, 0);
    // Гривна — жёсткий обруч: сверху, чтобы читался круг
    g.rotation.set(tpl === 'torc' ? 0.75 : 0, 0.35, 0);
    return { obj: g };
  }
  if (slot === 'ring') {
    const g = new THREE.Group();
    buildRing(g, rarity, built, tpl);
    // Камнем вверх, к зрителю
    g.rotation.set(-0.95, 0.5, 0, 'YXZ');
    return { obj: g };
  }
  if (slot === 'companion') {
    // Спутник сам по себе: полсекунды жизни — поза и пламя успевают установиться
    const m = new CompanionModel(tpl, true);
    const g = new THREE.Group();
    const pose = new THREE.Group();
    const host = new THREE.Object3D();
    for (let i = 0; i < 14; i++) m.update(host, { dt: 0.04, speed: 0, dead: false, cast: 9 });
    m.group.position.set(0, 0, 0);
    m.group.rotation.set(0, 0, 0);
    pose.add(m.group);
    pose.rotation.set(...m.icon.rot);
    g.add(pose);
    const { c, r } = m.icon;
    return { obj: g, focus: () => new THREE.Box3(new THREE.Vector3(c[0] - r / 0.6 / 2, c[1] - r / 0.6 / 2, c[2]), new THREE.Vector3(c[0] + r / 0.6 / 2, c[1] + r / 0.6 / 2, c[2])), dispose: () => m.dispose() };
  }
  // Доспех и обувь — на манекене со сложением героя: без лица, бороды и чужой одежды видно саму вещь
  const h = new HeroModel(cls, false);
  h.mannequin(slot as 'armor' | 'boots', tpl, rarity);
  const eq = emptyEquip();
  eq[slot] = makeItem(TEMPLATE_BY_ID[tpl], rarity, 1);
  h.setEquip(eq);
  // Круги и сияния под ногами — не часть вещи
  for (const o of h.root.children) if (o !== h.body) o.visible = false;
  h.root.rotation.y = slot === 'boots' ? 0.6 : 0.45;
  h.root.updateMatrixWorld(true);
  const focus = () => {
    const b = visibleBox(h.root);
    // Длинная мантия и плащ — не до земли: важнее грудь и плечи
    if (slot === 'armor') b.min.y = Math.max(b.min.y, b.max.y - 0.95);
    return b;
  };
  // Модель нужна на один кадр: без освобождения каждая иконка доспеха оставляла в видеопамяти целого героя
  return { obj: h.root, focus, tight: true, dispose: () => h.dispose() };
}

/** Габариты только видимых мешей (без скрытых эффектов: льда, щита, ореолов). */
function visibleBox(root: THREE.Object3D): THREE.Box3 {
  const box = new THREE.Box3();
  const tmp = new THREE.Box3();
  const walk = (o: THREE.Object3D) => {
    if (!o.visible) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry && !(m.material as THREE.Material).transparent) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      tmp.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld);
      box.union(tmp);
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  return box;
}

/** Где на снимке сама вещь: края непрозрачных точек, −1…1 по каждой оси. */
function inked(): { x0: number; x1: number; y0: number; y1: number } | null {
  const gl = renderer!.getContext();
  const px = new Uint8Array(SIZE * SIZE * 4);
  gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let [x0, x1, y0, y1] = [SIZE, -1, SIZE, -1];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++)
      if (px[(y * SIZE + x) * 4 + 3] > 90) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  const k = 2 / SIZE;
  return { x0: x0 * k - 1, x1: (x1 + 1) * k - 1, y0: y0 * k - 1, y1: (y1 + 1) * k - 1 };
}

/** Шейдеры второго рендера собираются в фоне: ждём их между кадрами, а не останавливаем игру (не дольше трёх секунд). */
function* compiled(cam: THREE.Camera): Generator<'wait', void> {
  // Без withSecondRenderer: тот отмечает фактуры загруженными, а здесь они не загружаются
  renderer!.compile(scene!, cam);
  const list = (renderer!.info.programs ?? []) as unknown as { isReady?: () => boolean }[];
  const t0 = performance.now();
  while (performance.now() - t0 < 3000 && list.some((p) => p.isReady && !p.isReady())) yield 'wait';
}

let sheet2d: HTMLCanvasElement | null = null;

/** Длинная вещь уходит за нижний край кадра — край мягко тает, а не обрублен. */
function faded(): string {
  sheet2d ??= document.createElement('canvas');
  sheet2d.width = sheet2d.height = SIZE;
  const c = sheet2d.getContext('2d')!;
  c.drawImage(renderer!.domElement, 0, 0);
  const g = c.createLinearGradient(0, SIZE * 0.84, 0, SIZE);
  g.addColorStop(0, '#000');
  g.addColorStop(1, 'transparent');
  c.globalCompositeOperation = 'destination-in';
  c.fillStyle = g;
  c.fillRect(0, 0, SIZE, SIZE);
  return sheet2d.toDataURL('image/png');
}

function* render(tpl: string, rarity: Rarity, cls: HeroClass): Job {
  if (!setup() || !renderer || !scene) return null;
  const slot = TEMPLATE_BY_ID[tpl]?.slot;
  const { obj, focus, tight, dispose } = yield* crafted(() => build(tpl, rarity, cls));
  yield;
  scene.add(obj);
  obj.updateMatrixWorld(true);
  const box = focus ? focus(obj) : visibleBox(obj);
  const c = box.getCenter(new THREE.Vector3());
  const sz = box.getSize(new THREE.Vector3());
  let r = Math.max(sz.x, sz.y, sz.z * 0.6) * (slot === 'companion' ? 0.66 : 0.62);
  const cam = new THREE.PerspectiveCamera(28, 1, 0.01, 100);
  const shoot = () => {
    const d = r / Math.tan((28 * Math.PI) / 360);
    cam.position.copy(c).add(new THREE.Vector3(0, r * 0.15, d));
    cam.lookAt(c);
    cam.updateMatrixWorld();
    withSecondRenderer(() => renderer!.render(scene!, cam));
  };
  yield* compiled(cam);
  shoot();
  yield;
  let cut = false;
  if (slot !== 'companion') {
    // Второй снимок — по тому, что вышло на первом: вещь ровно посередине и во весь кадр
    const b = inked();
    if (b) {
      const w = b.x1 - b.x0;
      const h = b.y1 - b.y0;
      // Доспех — грудь и плечи крупно, полы уходят за край
      const f = Math.max(w, tight && slot === 'armor' ? Math.min(h, w * 1.06) : h);
      cut = f < h - 0.01;
      const mid = cut ? b.y1 - f / 2 : (b.y0 + b.y1) / 2;
      const [X, Y] = [new THREE.Vector3(), new THREE.Vector3()];
      cam.matrixWorld.extractBasis(X, Y, new THREE.Vector3());
      c.addScaledVector(X, ((b.x0 + b.x1) / 2) * r).addScaledVector(Y, mid * r);
      r *= f / 2 / 0.95;
      shoot();
      yield;
    }
  }
  const url = cut ? faded() : renderer.domElement.toDataURL('image/png');
  scene.remove(obj);
  dispose?.();
  return url;
}

/** Размер портрета героя (карточка пути). */
const PW = 330;
const PH = 430;

/** Герой в облике пути, в своём снаряжении — по пояс, чуть снизу, на прозрачном фоне. */
function* portrait(path: PathId, cls: HeroClass, eq: Equip | null): Job {
  if (!setup() || !renderer || !scene) return null;
  if (path === 'wildcaller') yield* spectralAhead('hunt');
  const h = yield* crafted(() => {
    const m = new HeroModel(cls, false);
    m.dress(path, eq ?? emptyEquip());
    return m;
  });
  yield;
  const still = { speed: 0, dead: false, stun: false, frozen: false, whirl: false, dash: false, invuln: false, buff: false };
  // Полторы секунды жизни: плащ, пламя и парящие детали успевают занять свои места
  for (let i = 0; i < 30; i++) {
    h.update(0.05, still);
    if (i % 10 === 9) yield;
  }
  h.root.rotation.y = 0.32;
  h.root.children[0].visible = false;
  yield;
  scene.add(h.root);
  h.root.updateMatrixWorld(true);
  const cam = new THREE.PerspectiveCamera(30, PW / PH, 0.05, 60);
  const tall = cls === 'dwarf' ? 0.98 : cls === 'werewolf' ? 1.28 : cls === 'trader' ? 1.25 : cls === 'umbra' ? 1.0 : cls === 'alchemist' ? 1.16 : 1.22;
  // Дыра, туча и дух волка висят над головой: им нужен запас сверху
  const over = path === 'voidlord' || path === 'tempest' ? 0.14 : path === 'wildcaller' ? 0.08 : 0;
  cam.position.set(0, tall * 0.95 + over, 5.1 * (cls === 'dwarf' ? 0.94 : cls === 'umbra' ? 0.9 : 1) + over * 2.6);
  cam.lookAt(0, tall + over, 0);
  yield* compiled(cam);
  // Холст, отрисовка, чтение картинки и уборка — каждое в своём кадре: вместе это заметная заминка
  renderer.setSize(PW, PH, false);
  yield 'wait';
  withSecondRenderer(() => renderer!.render(scene!, cam));
  yield 'wait';
  const url = renderer.domElement.toDataURL('image/png');
  yield 'wait';
  renderer.setSize(SIZE, SIZE, false);
  scene.remove(h.root);
  h.dispose();
  return url;
}

let current: { key: string; job: Job } | null = null;

/** Порция работы над картинками: не дольше пары миллисекунд за кадр (один шаг бывает длиннее). */
function pump() {
  const t0 = performance.now();
  while (performance.now() - t0 < 4) {
    if (!current) {
      const next = queue.shift();
      if (!next) {
        pumping = false;
        return;
      }
      if (cache.has(next.key)) continue;
      current = { key: next.key, job: next.make() };
    }
    const { key, job } = current;
    let url: string | null = null;
    try {
      const r = forSecondRenderer(() => job.next());
      if (!r.done) {
        if (r.value === 'wait') break;
        continue;
      }
      url = r.value;
    } catch (e) {
      console.warn('icon', key, e);
    }
    current = null;
    if (!url) continue;
    cache.set(key, url);
    const src = url;
    document.querySelectorAll<HTMLElement>(`[data-icon="${key}"]`).forEach((el) => {
      el.outerHTML = `<img class="i3d" src="${src}" alt="">`;
    });
  }
  requestAnimationFrame(pump);
}

/**
 * HTML иконки предмета: готовый 3D-рендер из кэша или, пока он не готов,
 * векторная иконка-заглушка, которую подменит рендер.
 */
export function itemIcon3d(tpl: string, rarity: Rarity, cls: HeroClass, fallback: string): string {
  const slot = TEMPLATE_BY_ID[tpl]?.slot;
  const key = `${tpl}|${rarity}|${slot === 'armor' || slot === 'boots' ? cls : ''}`;
  const url = cache.get(key);
  if (url) return `<img class="i3d" src="${url}" alt="">`;
  if (failed) return fallback;
  order(key, () => render(tpl, rarity, cls));
  return `<span class="i3d-wait" data-icon="${key}">${fallback}</span>`;
}

function order(key: string, make: () => Job) {
  if (current?.key !== key && !queue.some((q) => q.key === key)) queue.push({ key, make });
  if (pumping) return;
  pumping = true;
  requestAnimationFrame(pump);
}

/** Портрет героя в облике пути; пока не готов — подмена. Снаряжение запоминается с первого заказа. */
export function pathPortrait(path: PathId, cls: HeroClass, eq: Equip | null, fallback = ''): string {
  const key = `path|${path}|${eq ? Object.values(eq).map((i) => i?.id ?? '-').join() : ''}`;
  const url = cache.get(key);
  if (url) return `<img class="i3d" src="${url}" alt="">`;
  if (!failed) order(key, () => portrait(path, cls, eq));
  return `<span class="i3d-wait" data-icon="${key}">${fallback}</span>`;
}
