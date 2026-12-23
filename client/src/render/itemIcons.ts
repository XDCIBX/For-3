import * as THREE from 'three';
import { TEMPLATE_BY_ID, emptyEquip, makeItem, type Equip, type HeroClass, type PathId, type Rarity } from '@game/shared';
import { buildWeapon } from './weapons';
import { buildAmulet, buildRing, type Built } from './equipment';
import { buildWarShield } from './shields';
import { buildHelmet } from './headwear';
import { HeroModel } from './heroes';
import { CompanionModel } from './companions';
import { headShape } from './anatomy';
import { makeEnvironment } from './env';
import { part } from './toon';

/**
 * Иконки предметов для лавки: рендер настоящих 3D-моделей оружия и доспехов
 * в маленьком отдельном рендерере, один раз на предмет — дальше из кэша.
 * Рендер идёт по одному предмету за кадр, чтобы открытие таверны не подвисало.
 */

const SIZE = 192;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let failed = false;
const cache = new Map<string, string>();
const queue: { key: string; make: () => string | null }[] = [];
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
function build(tpl: string, rarity: Rarity, cls: HeroClass): { obj: THREE.Object3D; focus?: (o: THREE.Object3D) => THREE.Box3; dispose?: () => void } {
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
    g.add(part(headShape('human'), 0x6a5a50, { outline: false, rough: 0.7 }));
    buildHelmet(g, tpl, rarity, built);
    g.rotation.set(0.15, 0.55, 0);
    return { obj: g };
  }
  if (slot === 'amulet') {
    const g = new THREE.Group();
    buildAmulet(g, tpl, rarity, built, 'icon', (_a, y) => 0.281 - Math.max(0, y - 0.5) * 0.36, 0);
    g.rotation.y = 0.35;
    return { obj: g };
  }
  if (slot === 'ring') {
    const g = new THREE.Group();
    buildRing(g, rarity, built, tpl);
    g.rotation.set(0.9, 0.5, 0);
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
  // Доспех и обувь — на самом герое: кадрируем торс или ноги
  const h = new HeroModel(cls);
  const eq = emptyEquip();
  eq[slot] = makeItem(TEMPLATE_BY_ID[tpl], rarity, 1);
  h.setEquip(eq);
  for (let i = 0; i < 3; i++) h.update(0.05, { speed: 0, dead: false, stun: false, frozen: false, whirl: false, dash: false, invuln: false, buff: false });
  h.root.rotation.y = 0.45;
  h.root.children[0].visible = false;
  // Оружие и щит не загораживают доспех
  // (после склейки кости — часть одного SkinnedMesh, visible = false их не прячет; сжимаем кости в точку)
  const hands = h as unknown as { handL: THREE.Object3D; handR: THREE.Object3D };
  if (slot === 'armor') for (const hd of [hands.handL, hands.handR]) hd.scale.setScalar(0.0001);
  h.root.updateMatrixWorld(true);
  const focus = () => {
    const b = visibleBox(h.root);
    const hgt = b.max.y - b.min.y;
    if (slot === 'boots') b.max.y = b.min.y + hgt * 0.3;
    else {
      b.min.y = b.min.y + hgt * 0.4;
      b.max.y = b.min.y + hgt * 0.38;
    }
    // По ширине — только корпус, без оружия и щита
    const half = slot === 'boots' ? 0.32 : 0.42;
    for (const k of ['x', 'z'] as const) {
      const c = h.root.position[k];
      b.min[k] = c - half;
      b.max[k] = c + half;
    }
    return b;
  };
  // Модель нужна на один кадр: без освобождения каждая иконка доспеха оставляла в видеопамяти целого героя
  return { obj: h.root, focus, dispose: () => h.dispose() };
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

function render(tpl: string, rarity: Rarity, cls: HeroClass): string | null {
  if (!setup() || !renderer || !scene) return null;
  const { obj, focus, dispose } = build(tpl, rarity, cls);
  scene.add(obj);
  obj.updateMatrixWorld(true);
  const box = focus ? focus(obj) : visibleBox(obj);
  const c = box.getCenter(new THREE.Vector3());
  const sz = box.getSize(new THREE.Vector3());
  const r = Math.max(sz.x, sz.y, sz.z * 0.6) * 0.6;
  const cam = new THREE.PerspectiveCamera(28, 1, 0.01, 100);
  const d = r / Math.tan((28 * Math.PI) / 360);
  cam.position.copy(c).add(new THREE.Vector3(0, r * 0.15, d));
  cam.lookAt(c);
  renderer.render(scene, cam);
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(obj);
  dispose?.();
  return url;
}

/** Размер портрета героя (карточка пути). */
const PW = 330;
const PH = 430;

/** Герой в облике пути, в своём снаряжении — по пояс, чуть снизу, на прозрачном фоне. */
function portrait(path: PathId, cls: HeroClass, eq: Equip | null): string | null {
  if (!setup() || !renderer || !scene) return null;
  const h = new HeroModel(cls);
  h.setPath(path);
  h.setEquip(eq ?? emptyEquip());
  const still = { speed: 0, dead: false, stun: false, frozen: false, whirl: false, dash: false, invuln: false, buff: false };
  // Полторы секунды жизни: плащ, пламя и парящие детали успевают занять свои места
  for (let i = 0; i < 30; i++) h.update(0.05, still);
  h.root.rotation.y = 0.32;
  h.root.children[0].visible = false;
  scene.add(h.root);
  h.root.updateMatrixWorld(true);
  const cam = new THREE.PerspectiveCamera(30, PW / PH, 0.05, 60);
  const tall = cls === 'dwarf' ? 1.05 : cls === 'werewolf' ? 1.28 : 1.22;
  cam.position.set(0, tall * 0.95, 5.1 * (cls === 'dwarf' ? 0.94 : 1));
  cam.lookAt(0, tall, 0);
  renderer.setSize(PW, PH, false);
  renderer.render(scene, cam);
  const url = renderer.domElement.toDataURL('image/png');
  renderer.setSize(SIZE, SIZE, false);
  scene.remove(h.root);
  h.dispose();
  return url;
}

function pump() {
  pumping = true;
  const job = queue.shift();
  if (!job) {
    pumping = false;
    return;
  }
  if (!cache.has(job.key)) {
    let url: string | null = null;
    try {
      url = job.make();
    } catch (e) {
      console.warn('icon', job.key, e);
    }
    if (url) {
      cache.set(job.key, url);
      document.querySelectorAll<HTMLElement>(`[data-icon="${job.key}"]`).forEach((el) => {
        el.outerHTML = `<img class="i3d" src="${url}" alt="">`;
      });
    }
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

function order(key: string, make: () => string | null) {
  if (!queue.some((q) => q.key === key)) queue.push({ key, make });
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
