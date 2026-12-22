// Просмотрщик моделей для разработки: /dev/preview.html
import * as THREE from 'three';
import { installGrade } from '../src/render/grade';
import { HeroModel } from '../src/render/heroes';
import { buildWeapon } from '../src/render/weapons';
import { MobModel } from '../src/render/mobs';
import { MinionModel } from '../src/render/minions';
import { makeEnvironment } from '../src/render/env';
import { COMPANION_OF, makeItem, TEMPLATE_BY_ID, emptyEquip, type MobKind } from '@game/shared';
import { DETAIL } from '../src/render/detail';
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
      w.position.set((i - (tpls.length - 1) / 2) * 1.15, 4.2 - j * 1.15 - (t === 'staff' || t === 'totemstaff' ? 0.5 : 0), 0);
      if (t === 'crossbow') w.rotation.set(-Math.PI / 2 + 0.4, 0, 0);
      else if (t === 'bow' || t === 'recurve') w.rotation.set(0, 0, 0);
      w.scale.setScalar(t === 'staff' || t === 'totemstaff' ? 0.7 : 0.95);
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
(window as unknown as { ready: boolean; heroes: HeroModel[]; THREE: typeof THREE }).ready = true;
(window as unknown as { heroes: HeroModel[] }).heroes = heroes;
(window as unknown as { THREE: typeof THREE }).THREE = THREE;
