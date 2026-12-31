// Просмотрщик моделей для разработки: /dev/preview.html
import * as THREE from 'three';
import { installGrade } from '../src/render/grade';
import { buildWeapon } from '../src/render/weapons';
import { HeroModel } from '../src/render/heroes';
import { MobModel } from '../src/render/mobs';
import { MinionModel } from '../src/render/minions';
import { makeEnvironment } from '../src/render/env';
import { COMPANION_OF, makeItem, TEMPLATE_BY_ID, emptyEquip, type MobKind } from '@game/shared';
import { loadFaces } from '../src/render/heads';
import { DETAIL } from '../src/render/detail';

await loadFaces();
// ?detail=1|2|3 — уровень детализации моделей
const detailQ = Number(new URLSearchParams(location.search).get('detail'));
if (detailQ >= 1 && detailQ <= 3) DETAIL.level = detailQ as 1 | 2 | 3;

const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(innerWidth, innerHeight);
installGrade();
renderer.toneMapping = THREE.CustomToneMapping;
renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8cc4ea);
scene.environment = makeEnvironment(renderer, '#4a8ad0', '#d8ecf6', '#5a6a3a', 'rgba(255,250,230,1)');
const cam = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 100);
cam.position.set(0, 4, 9);
cam.lookAt(0, 1, 0);
scene.add(new THREE.HemisphereLight(0xdff2ff, 0x6a8a4a, 0.35));
const sun = new THREE.DirectionalLight(0xfff1d6, 3);
sun.position.set(4, 8, 6);
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(8, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5e8a44, roughness: 0.95 }));
scene.add(ground);

const q = new URLSearchParams(location.search);
const rarities = (q.get('r') ?? 'common').split(',') as 'common'[];
const rarity = rarities[0];
const heroes: HeroModel[] = [];
const list = (q.get('cls') ?? 'warrior,mage,archer').split(',') as ('warrior' | 'mage' | 'archer' | 'hunter' | 'summoner')[];
list.forEach((c, i) => {
  const h = new HeroModel(c);
  h.root.position.x = (i - (list.length - 1) / 2) * 2.4;
  // ?rots=0.3,3.4,1.6 — свой поворот у каждого героя (вид спереди, сзади, сбоку)
  h.root.rotation.y = Number(q.get('rots')?.split(',')[i] ?? q.get('rot') ?? 0.4);
  if (q.get('eq')) {
    const eq = emptyEquip();
    // ?eq=1&r=epic&armor=plate&helm=helm&boots=greaves&amulet=talisman&w=axe,orb,crossbow
    const weapons = (q.get('w') ?? '').split(',');
    const tpls = [weapons[i] || null, q.get('helm'), q.get('armor'), q.get('boots'), q.get('amulet'), q.get('ring') ?? 'ring'];
    // ?comp=1 — у каждого класса его спутник
    if (q.has('comp')) tpls.push(COMPANION_OF[c].id);
    for (const t of tpls) {
      if (!t || t === 'none') continue;
      const it = makeItem(TEMPLATE_BY_ID[t], rarities[i] ?? rarity, 1);
      eq[it.slot] = it;
    }
    h.setEquip(eq);
  }
  // ?paths=paladin,frost — путь героя (вид с 10-й волны)
  const pt = q.get('paths')?.split(',')[i];
  if (pt) h.setPath(pt as never);
  scene.add(h.root);
  heroes.push(h);
});
const mobs: MobModel[] = [];
if (q.get('mobs')) {
  heroes.forEach((h) => h.root.removeFromParent());
  heroes.length = 0;
  const ml = (q.get('mobs') === '1' ? 'slime,goblin,skeleton,orc,troll' : q.get('mobs')!).split(',') as MobKind[];
  ml.forEach((k, i) => {
    const m = new MobModel(k);
    m.root.position.set((i - (ml.length - 1) / 2) * 2.2 + (k === 'troll' ? 0.8 : 0), 0, k === 'troll' || k === 'dragon' ? -2 : 0);
    m.root.rotation.y = Number(q.get('rot') ?? 0.4);
    scene.add(m.root);
    mobs.push(m);
  });
  cam.position.set(0, 5, 12);
  cam.lookAt(0, 1.3, 0);
}
if (q.get('weapons')) {
  // Сетка: 9 видов оружия × 4 редкости
  heroes.forEach((h) => h.root.removeFromParent());
  heroes.length = 0;
  const tpls = (q.get('wl') ?? 'sword,axe,hammer,staff,wand,orb,bow,recurve,crossbow').split(',');
  const rars = ['common', 'rare', 'epic', 'legendary', 'relic'] as const;
  tpls.forEach((t, i) =>
    rars.forEach((r, j) => {
      const w = buildWeapon(t, r, { parts: [], glow: [], spin: [] });
      w.position.set((i - (tpls.length - 1) / 2) * 1.15, 4.2 - j * 1.15 - (t === 'staff' || t === 'totemstaff' || t === 'lantern' ? 0.5 : 0), 0);
      if (t === 'crossbow' || t === 'repeater') w.rotation.set(-Math.PI / 2 + 0.4, 0, 0);
      else if (t === 'bow' || t === 'recurve' || t === 'harpbow') w.rotation.set(0, 0, 0);
      w.scale.setScalar(t === 'staff' || t === 'totemstaff' || t === 'lantern' ? 0.7 : 0.95);
      scene.add(w);
    }),
  );
  ground.visible = false;
  cam.position.set(0, 1.6, 11.5);
  cam.lookAt(0, 1.6, 0);
}
const minions: MinionModel[] = [];
if (q.get('minions')) {
  heroes.forEach((h) => h.root.removeFromParent());
  heroes.length = 0;
  (['wolf', 'golem', 'totem'] as const).forEach((k, i) => {
    const m = new MinionModel(k);
    m.root.position.set((i - 1) * 2.6, 0, 0);
    m.root.rotation.y = Number(q.get('rot') ?? 0.4);
    scene.add(m.root);
    minions.push(m);
  });
  cam.position.set(0, 4, 9);
  cam.lookAt(0, 1.1, 0);
}
// ?loopcast=1 — умение повторяется ровно раз в 0,6 с (для покадровой проверки)
if (q.has('loopcast')) setInterval(() => heroes.forEach((h) => h.playCast(Number(q.get('cast') ?? 0))), 600);
// ?zoom=0.5 — камера ближе (для проверки анатомии)
if (q.has('zoom')) {
  const z = Number(q.get('zoom'));
  cam.position.multiplyScalar(z);
  cam.position.y = Math.max(cam.position.y, 1.2);
  cam.lookAt(0, Number(q.get('ly') ?? 1), 0);
}
// ?el=55 — камера сверху под этим углом (как в игре), расстояние сохраняется
if (q.has('el')) {
  const ly = Number(q.get('ly') ?? 1);
  const d = cam.position.distanceTo(new THREE.Vector3(0, ly, 0));
  const e = (Number(q.get('el')) * Math.PI) / 180;
  const az = Math.atan2(cam.position.x, cam.position.z);
  cam.position.set(Math.sin(az) * Math.cos(e) * d, ly + Math.sin(e) * d, Math.cos(az) * Math.cos(e) * d);
  cam.lookAt(0, ly, 0);
}
let last = performance.now();
const cast = q.get('cast');
function loop(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  heroes.forEach((h) => {
    if (cast !== null && Math.random() < 0.01) h.playCast(Number(cast));
    h.update(dt, { speed: Number(q.get('speed') ?? 0), dead: false, stun: false, frozen: false, whirl: false, dash: false, invuln: false, buff: false, demon: q.has('demon'), beast: q.has('beast') });
  });
  minions.forEach((m) => {
    if (cast !== null && Math.random() < 0.01) m.playAttack();
    m.update(dt, Number(q.get('speed') ?? 0) > 0);
  });
  // ?mobs=1&throw=1 — цикл броска молота: замах 0.9 с, полёт 1.4 с, пауза
  const cyc = (now / 1000) % 3.3;
  const thr = q.has('throw');
  mobs.forEach((m) => {
    if (cast !== null && Math.random() < 0.01) m.playAttack();
    m.update(dt, { skill: q.get('skill') ?? '', moving: Number(q.get('speed') ?? 0) > 0, windup: q.has('windup'), stun: false, frozen: false, burn: false, slow: false, spawning: false, throwWind: thr && cyc < 0.9, hammerOut: thr && cyc >= 0.9 && cyc < 2.3 });
  });
  renderer.render(scene, cam);
  requestAnimationFrame(loop);
}
// ?freeze=1 — без живого цикла: window.__pose(умение, время) ставит кадр удара на заданный момент
if (!q.has('freeze')) requestAnimationFrame(loop);
// ?speed= действует и в режиме freeze — покадровая съёмка бега
const still = { speed: Number(q.get('speed') ?? 0), dead: false, stun: false, frozen: false, whirl: false, dash: false, invuln: false, buff: false, demon: q.has('demon'), beast: q.has('beast') };
for (let i = 0; i < 30; i++) heroes.forEach((h) => h.update(1 / 30, still));
renderer.render(scene, cam);
(window as unknown as { __pose: (s: number, t: number) => void }).__pose = (s, t) => {
  heroes.forEach((h) => {
    if (s >= 0) h.playCast(s);
    for (let e = 0; e < t - 1e-6; e += 1 / 120) h.update(Math.min(1 / 120, t - e), still);
    h.update(0, still);
  });
  renderer.render(scene, cam);
};
// Разбор ударов: строки — варианты удара, столбцы — доли времени. __strike(размер, доли, поворот, угол камеры)
(window as unknown as { __strike: (S: number, ks: number[], rot: number, el: number, n: number, s?: number) => void }).__strike = (S, ks, rot, el, n, s = 0) => {
  renderer.setScissorTest(true);
  const c2 = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  const h = heroes[0];
  h.root.rotation.y = rot;
  const x = h.root.position.x;
  const e = (el * Math.PI) / 180;
  c2.position.set(x, 1.15 + Math.sin(e) * 6.6, Math.cos(e) * 6.6);
  c2.lookAt(x, 1.05, 0);
  for (let v = 0; v < n; v++) {
    for (let q = 0; q < 60 && v === 0; q++) h.update(1 / 30, still);
    h.playCast(s);
    const dur = (h as unknown as { castDur: number }).castDur;
    let t = 0;
    ks.forEach((k, j) => {
      for (; t < k * dur - 1e-6; t += 1 / 240) h.update(1 / 240, still);
      h.root.updateMatrixWorld(true);
      renderer.setViewport(j * S, v * S, S, S);
      renderer.setScissor(j * S, v * S, S, S);
      renderer.render(scene, c2);
    });
    for (; t < dur + 0.1; t += 1 / 60) h.update(1 / 60, still);
  }
  renderer.setScissorTest(false);
};
// Портреты: сетка «герой × поворот» крупно. mode: face — голова, full — в полный рост, top — как камера игры
(window as unknown as { __portraits: (S: number, V: number[], mode: string) => void }).__portraits = (S, V, mode) => {
  renderer.setScissorTest(true);
  const c2 = new THREE.PerspectiveCamera(mode === 'face' ? 24 : 26, 1, 0.1, 100);
  const head = new THREE.Vector3();
  heroes.forEach((h, i) => {
    heroes.forEach((o) => (o.root.visible = o === h));
    const x = h.root.position.x;
    V.forEach((rot, j) => {
      h.root.rotation.y = rot;
      h.root.updateMatrixWorld(true);
      h.headWorld(head);
      if (mode === 'face') {
        c2.position.set(head.x, head.y + 0.25, head.z + 3.1);
        c2.lookAt(head.x, head.y + 0.08, head.z);
      } else if (mode === 'top') {
        c2.position.set(x, 6.4, 5.2);
        c2.lookAt(x, 0.95, 0);
      } else {
        c2.position.set(x, 1.7, 6.2);
        c2.lookAt(x, 1.12, 0);
      }
      renderer.setViewport(i * S, innerHeight - (j + 1) * S, S, S);
      renderer.setScissor(i * S, innerHeight - (j + 1) * S, S, S);
      renderer.render(scene, c2);
    });
  });
};
(window as unknown as { ready: boolean; heroes: HeroModel[]; THREE: typeof THREE }).ready = true;
(window as unknown as { heroes: HeroModel[] }).heroes = heroes;
(window as unknown as { mobs: MobModel[] }).mobs = mobs;
(window as unknown as { THREE: typeof THREE }).THREE = THREE;
// Проверка посадки: любой набор ячеек «герой + вещи + ракурс + поза» за одну загрузку страницы.
// Ячейка: { cls, eq: [id…], r, rot, cam: full|face|torso|feet|top|side, el, skill, k, speed, t, n }
type FitCell = { cls: 'warrior'; eq?: string[]; r?: 'common'; rot?: number; cam?: string; el?: number; skill?: number; k?: number; speed?: number; t?: number; n?: number; dead?: boolean; dir?: number; v?: number };
const fitHeroes = new Map<string, { h: HeroModel; key: string }>();
(window as unknown as { __fit: (S: number, cols: number, cells: FitCell[]) => void }).__fit = (S, cols, cells) => {
  heroes.forEach((o) => (o.root.visible = false));
  renderer.setScissorTest(true);
  const c2 = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  const at = new THREE.Vector3();
  cells.forEach((c, i) => {
    let f = fitHeroes.get(c.cls);
    if (!f) {
      fitHeroes.set(c.cls, (f = { h: new HeroModel(c.cls), key: '' }));
      scene.add(f.h.root);
    }
    const h = f.h;
    const key = (c.eq ?? []).join() + (c.r ?? 'rare');
    if (f.key !== key) {
      const eq = emptyEquip();
      for (const id of c.eq ?? []) {
        const it = makeItem(TEMPLATE_BY_ID[id], c.r ?? ('rare' as 'common'), 1);
        eq[it.slot] = it;
      }
      h.setEquip(eq);
      f.key = key;
    }
    const st = { ...still, speed: c.speed ?? 0, dead: !!c.dead, dir: c.dir, v: c.v };
    // Поворот — вместе с героем: разворот на месте не должен давать ложного «переступания»
    h.root.rotation.y = c.rot ?? 0.4;
    h.root.position.set(0, 0, 0);
    if (c.t === undefined) for (let e = 0; e < 40; e++) h.update(1 / 30, st);
    else for (let e = 0; e < c.t - 1e-6; e += 1 / 120) h.update(1 / 120, st);
    if (c.skill !== undefined) {
      for (let v = 0; v < (c.n ?? 0) + 1; v++) {
        h.playCast(c.skill);
        const dur = (h as unknown as { castDur: number }).castDur;
        const end = v === (c.n ?? 0) ? (c.k ?? 0.4) * dur : dur + 0.05;
        for (let e = 0; e < end; e += 1 / 120) h.update(1 / 120, st);
      }
    }
    h.root.updateMatrixWorld(true);
    fitHeroes.forEach((o) => (o.h.root.visible = o === f));
    const el = ((c.el ?? 10) * Math.PI) / 180;
    h.headWorld(at);
    const [ly, d] = c.cam === 'face' ? [at.y + 0.05, 3] : c.cam === 'torso' ? [at.y - 0.62, 3.2] : c.cam === 'feet' ? [0.35, 2.6] : c.cam === 'mid' ? [at.y - 0.72, 4.3] : c.cam === 'shoe' ? [0.16, 1.25] : c.cam === 'wide' ? [1.2, 8.2] : [1.12, 6.2];
    if (c.cam === 'handR' || c.cam === 'handL') {
      // Крупно: кисть с оружием
      (h as unknown as Record<string, THREE.Object3D>)[c.cam].getWorldPosition(at);
      c2.position.set(at.x, at.y + Math.sin(el) * 2.3, at.z + Math.cos(el) * 2.3);
      c2.lookAt(at);
      const [hx, hy] = [i % cols, Math.floor(i / cols)];
      renderer.setViewport(hx * S, innerHeight - (hy + 1) * S, S, S);
      renderer.setScissor(hx * S, innerHeight - (hy + 1) * S, S, S);
      renderer.render(scene, c2);
      return;
    }
    const x = c.cam === 'face' || c.cam === 'torso' || c.cam === 'mid' ? at.x : 0;
    const z = c.cam === 'face' || c.cam === 'torso' || c.cam === 'mid' ? at.z : 0;
    c2.position.set(x, ly + Math.sin(el) * d, z + Math.cos(el) * d);
    c2.lookAt(x, ly, z);
    const [cx, cy] = [i % cols, Math.floor(i / cols)];
    renderer.setViewport(cx * S, innerHeight - (cy + 1) * S, S, S);
    renderer.setScissor(cx * S, innerHeight - (cy + 1) * S, S, S);
    renderer.render(scene, c2);
  });
};
// Витрина: предметы отдельно от героя, крупно. Ячейка: { tpl, r, rot }
(window as unknown as { __show: (S: number, cols: number, cells: { tpl: string; r?: 'common'; rot?: number }[]) => void }).__show = (S, cols, cells) => {
  heroes.forEach((o) => (o.root.visible = false));
  fitHeroes.forEach((o) => (o.h.root.visible = false));
  renderer.setScissorTest(true);
  const c2 = new THREE.PerspectiveCamera(20, 1, 0.1, 100);
  cells.forEach((c, i) => {
    const w = buildWeapon(c.tpl, c.r ?? 'common', { objs: [], glow: [], spin: [] } as unknown as Parameters<typeof buildWeapon>[2]);
    const g = new THREE.Group();
    w.rotation.y = c.rot ?? 0.5;
    g.add(w);
    g.rotation.z = -0.62;
    const b = new THREE.Box3().setFromObject(g);
    const s = b.getSize(new THREE.Vector3());
    g.position.copy(b.getCenter(new THREE.Vector3())).multiplyScalar(-1).setY(-(b.min.y + b.max.y) / 2 + 3);
    scene.add(g);
    const d = (Math.max(s.x, s.y) / 2 / Math.tan((10 * Math.PI) / 180)) * 1.04;
    c2.position.set(0, 3, d + s.z / 2);
    c2.lookAt(0, 3, 0);
    const [cx, cy] = [i % cols, Math.floor(i / cols)];
    renderer.setViewport(cx * S, innerHeight - (cy + 1) * S, S, S);
    renderer.setScissor(cx * S, innerHeight - (cy + 1) * S, S, S);
    renderer.render(scene, c2);
    g.removeFromParent();
  });
};

// Мобы покадрово. Ячейка: { k, walk, v, wind, atk, die, rot, el, hard, n, dk } — ходьба (с), замах (с), время с удара/гибели.
type MobCell = { k: 'goblin'; walk?: number; v?: number; wind?: number; atk?: number; die?: number; rot?: number; el?: number; n?: number; dk?: string; hx?: number; hz?: number; stun?: boolean; act?: string; at?: number; down?: number; up?: number; ly?: number; zoom?: number };
(window as unknown as { __mob: (S: number, cols: number, cells: MobCell[]) => void }).__mob = (S, cols, cells) => {
  heroes.forEach((o) => (o.root.visible = false));
  renderer.setScissorTest(true);
  const c2 = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  const pool = new Map<string, MobModel>();
  const idle = { moving: false, windup: false, stun: false, frozen: false, burn: false, slow: false, spawning: false };
  cells.forEach((c, i) => {
    let m = pool.get(c.k);
    if (!m) pool.set(c.k, (m = new MobModel(c.k)));
    m.reset();
    const a = c.rot ?? 0.5;
    const X = m as unknown as { attackN: number; dieKind: string | null; hitX: number; hitZ: number; dieDir: number };
    X.attackN = c.n ?? 0;
    m.root.position.set(0, 0, 0);
    m.root.rotation.y = a;
    if (!m.root.parent) scene.add(m.root);
    const step = (sec: number, st: Partial<typeof idle>) => {
      for (let e = 0; e < sec - 1e-6; e += 1 / 120) {
        if (st.moving) {
          m!.root.position.x += (Math.sin(a) * (c.v ?? 3)) / 120;
          m!.root.position.z += (Math.cos(a) * (c.v ?? 3)) / 120;
        }
        m!.update(1 / 120, { ...idle, ...st });
      }
    };
    step(0.5, { stun: !!c.stun });
    if (c.walk) step(c.walk, { moving: true });
    if (c.wind) step(c.wind, { windup: true });
    // Умение босса act, кадр at секунд от начала; down — столько секунд на колене, up — затем встаёт
    if (c.act) step(c.at ?? 0, (c.k as string) === 'dragon' ? { skill: c.act } : ({ act: c.act } as object));
    if (c.down) step(c.down, { down: true } as object);
    if (c.up) step(c.up, {});
    if (c.atk !== undefined) {
      m.playAttack();
      step(c.atk, {});
    }
    if (c.die !== undefined) {
      m.dying = 0.001;
      if (c.dk) X.dieKind = c.dk;
      X.hitX = c.hx ?? 0;
      X.hitZ = c.hz ?? -1;
      X.dieDir = X.hitZ < 0 ? -1 : 1;
      step(c.die, {});
    }
    pool.forEach((o) => (o.root.visible = o === m));
    const el = ((c.el ?? 14) * Math.PI) / 180;
    const at = m.root.position;
    const h = m.height * (c.ly ?? 0.45);
    const d = m.height * (c.zoom ?? 4.2) + 0.8;
    c2.position.set(at.x, h + Math.sin(el) * d, at.z + Math.cos(el) * d);
    c2.lookAt(at.x, h, at.z);
    const [cx, cy] = [i % cols, Math.floor(i / cols)];
    renderer.setViewport(cx * S, innerHeight - (cy + 1) * S, S, S);
    renderer.setScissor(cx * S, innerHeight - (cy + 1) * S, S, S);
    renderer.render(scene, c2);
  });
  pool.forEach((o) => o.root.removeFromParent());
};

// Лист любых моделей: __sheet(ячейка, столбцов, [{ o, rot, el, d, h, x, z }]) — для осмотра домов, войск, ворот (tools/browser/sheet.cjs)
interface SheetCell {
  o: THREE.Object3D;
  rot?: number;
  el?: number;
  d?: number;
  h?: number;
  x?: number;
  z?: number;
}
(window as unknown as { __sheet: (S: number, cols: number, cells: SheetCell[]) => void }).__sheet = (S, cols, cells) => {
  heroes.forEach((o) => (o.root.visible = false));
  const rows = Math.ceil(cells.length / cols);
  renderer.setSize(cols * S, rows * S);
  renderer.setScissorTest(true);
  const c2 = new THREE.PerspectiveCamera(28, 1, 0.05, 300);
  cells.forEach((k, i) => {
    scene.add(k.o);
    const a = k.rot ?? 0.5, el = k.el ?? 0.25, d = k.d ?? 5, h = k.h ?? 0.9, x = k.x ?? 0, z = k.z ?? 0;
    c2.position.set(x + Math.sin(a) * Math.cos(el) * d, h + Math.sin(el) * d, z + Math.cos(a) * Math.cos(el) * d);
    c2.lookAt(x, h, z);
    const vx = (i % cols) * S, vy = (rows - 1 - Math.floor(i / cols)) * S;
    renderer.setViewport(vx, vy, S, S);
    renderer.setScissor(vx, vy, S, S);
    renderer.render(scene, c2);
    scene.remove(k.o);
  });
};
(window as unknown as { __three: typeof THREE }).__three = THREE;
