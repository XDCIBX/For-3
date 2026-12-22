// Эффекты умений покадрово: /dev/fx.html?q=high
// window.__fx('warrior:0', 0.12) — сбрасывает сцену, применяет умение и проматывает время ровно на 0,12 с.
import * as THREE from 'three';
import { installGrade } from '../src/render/grade';
import { MOBS } from '@game/shared';
import { BODY, hitKind } from '../src/render/impact';
import { MobModel } from '../src/render/mobs';
import type { HeroClass, MobKind, ProjKind, ZoneKind, ZoneSnap } from '@game/shared';
import { HERO_COLORS, HeroModel } from '../src/render/heroes';
import { MinionModel } from '../src/render/minions';
import { makeEnvironment } from '../src/render/env';
import { Particles } from '../src/render/particles';
import { Effects, ProjView, ZoneView } from '../src/render/effects';
import { sandTex, repeated } from '../src/render/textures';

const q = new URLSearchParams(location.search);
const quality = (q.get('q') ?? 'high') as 'low' | 'high' | 'ultra';
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(innerWidth, innerHeight);
installGrade();
renderer.toneMapping = THREE.CustomToneMapping;
renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x6a8aa8);
scene.environment = makeEnvironment(renderer, '#4a8ad0', '#d8ecf6', '#5a6a3a', 'rgba(255,250,230,1)');
const cam = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 200);
// ?far=1 — как в игре (камера выше и дальше)
const far = q.has('far');
cam.position.set(2.5, far ? 13 : 7, far ? 13 : 8);
cam.lookAt(2.5, 0.6, 0);
// ?zoom=2 — крупнее
if (q.has('zoom')) {
  cam.zoom = Number(q.get('zoom'));
  cam.lookAt(1.9, 1.1, 0);
  cam.updateProjectionMatrix();
}
scene.add(new THREE.HemisphereLight(0xdff2ff, 0x6a5a4a, 0.5));
const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
sun.position.set(4, 8, 6);
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc8b494, map: repeated(sandTex(), 6, 6), roughness: 0.95 }));
scene.add(ground);

const fx = new Particles();
scene.add(fx.group);
fx.setScale(innerHeight / (2 * Math.tan((cam.fov * Math.PI) / 360)));
const effects = new Effects(fx);
effects.scene = scene;
effects.setQuality(quality);

let hero: HeroModel | null = null;
let heroCls: HeroClass = 'warrior';
const extra: THREE.Object3D[] = [];
let projs: ProjView[] = [];
const ticks = new Map<ProjView, () => void>();
let zones: ZoneView[] = [];
let minions: MinionModel[] = [];
const ROT = Math.PI / 2; // герой смотрит вдоль +x
const DX = Math.sin(ROT);
const DZ = Math.cos(ROT);

function setHero(cls: HeroClass) {
  if (hero && heroCls === cls) return;
  hero?.root.removeFromParent();
  hero = new HeroModel(cls);
  heroCls = cls;
  scene.add(hero.root);
}

type Act = { t: number; fn: () => void; done?: boolean };
let acts: Act[] = [];
let heroPath: ((t: number) => [number, number]) | null = null;
let st = { whirl: false, dash: false, demon: false, beast: false, buff: false };
let stFlags = '';

function proj(kind: ProjKind, a: number, speed: number, from = 0.8) {
  const p = new ProjView(kind);
  p.vx = Math.sin(a) * speed;
  p.vz = Math.cos(a) * speed;
  scene.add(p.obj);
  projs.push(p);
  const born = time;
  ticks.set(p, () => {
    const tt = time - born;
    p.x = Math.sin(a) * (from + speed * tt);
    p.z = Math.cos(a) * (from + speed * tt);
    p.t0 = performance.now();
  });
  return p;
}
function zone(k: ZoneKind, x: number, z: number, r: number, delay: number, dur: number) {
  const snap: ZoneSnap = { id: 1, k, x, z, r, t: 0, dur, delay };
  const v = new ZoneView(snap);
  scene.add(v.obj);
  zones.push(v);
  return v;
}

let time = 0;
function setup(skill: string) {
  const [cls, ss] = skill.split(':') as [HeroClass, string];
  const s = Number(ss);
  setHero(cls);
  const h = hero!;
  h.root.position.set(0, 0, 0);
  h.root.rotation.y = ROT;
  st = { whirl: false, dash: false, demon: false, beast: false, buff: false };
  stFlags = '';
  heroPath = null;
  const at = (t: number, fn: () => void) => acts.push({ t, fn });
  at(0, () => {
    h.playCast(s);
    effects.cast(cls, s, 0, 0, ROT);
  });
  switch (skill) {
    case 'warrior:0': at(0, () => effects.slash(0, 0, ROT)); break;
    case 'warrior:1':
      at(0, () => effects.charge(0, 0, ROT));
      heroPath = (t) => [DX * 26 * Math.min(t, 0.27), DZ * 26 * Math.min(t, 0.27)];
      st.dash = true;
      stFlags = 'd';
      break;
    case 'warrior:2':
      at(0, () => effects.whirl(() => h.root.position));
      st.whirl = true;
      break;
    case 'warrior:3': at(0, () => effects.warcry(0, 0, 9)); st.buff = true; stFlags = 'c'; break;
    case 'mage:0': at(0, () => proj('bolt', ROT, 18)); at(0.5, () => effects.hit(DX * 9.8, DZ * 9.8, 'bolt')); break;
    case 'mage:1': at(0, () => proj('fireball', ROT, 14)); at(0.45, () => { projs.forEach((p) => p.obj.removeFromParent()); projs = []; effects.explosion(DX * 7, DZ * 7, 2.8); zone('burn', DX * 7, DZ * 7, 2.8, 0, 3); }); break;
    case 'mage:2': at(0, () => effects.nova(0, 0, 5)); break;
    case 'mage:3': at(0, () => zone('meteor', DX * 6, DZ * 6, 3.5, 1.0, 1.0)); at(1.0, () => { zones.forEach((z) => z.obj.removeFromParent()); zones = []; effects.meteor(DX * 6, DZ * 6, 3.5); }); break;
    case 'archer:0': at(0, () => proj('arrow', ROT, 27)); at(0.35, () => effects.hit(DX * 10, DZ * 10, 'arrow')); break;
    case 'archer:1': at(0, () => { for (let i = -2; i <= 2; i++) proj('arrow', ROT + i * 0.2, 25); }); break;
    case 'archer:2':
      at(0, () => effects.roll(0, 0, ROT));
      heroPath = (t) => [DX * 22 * Math.min(t, 0.22), DZ * 22 * Math.min(t, 0.22)];
      st.dash = true;
      stFlags = 'd';
      break;
    case 'archer:3': at(0, () => zone('rain', DX * 6, DZ * 6, 3.5, 0, 3)); break;
    case 'hunter:0': at(0, () => effects.twin(0, 0, ROT)); break;
    case 'hunter:1':
      at(0, () => effects.shadowDash(0, 0, ROT));
      heroPath = (t) => [DX * 30 * Math.min(t, 0.22), DZ * 30 * Math.min(t, 0.22)];
      st.dash = true;
      stFlags = 'd';
      break;
    case 'hunter:2': at(0, () => proj('glaive', ROT, 20)); break;
    case 'hunter:3': at(0, () => effects.demon(0, 0, 3)); st.demon = true; stFlags = 'm'; break;
    case 'summoner:0': at(0, () => proj('spirit', ROT, 17)); at(0.5, () => effects.hit(DX * 9.3, DZ * 9.3, 'spirit')); break;
    case 'summoner:1':
      at(0, () => {
        for (const side of [-1, 1]) {
          const x = Math.cos(ROT) * side * 1.2;
          const z = -Math.sin(ROT) * side * 1.2;
          effects.summon(x, z, false);
          const m = new MinionModel('wolf');
          m.root.position.set(x, 0, z);
          m.root.rotation.y = ROT;
          scene.add(m.root);
          minions.push(m);
        }
      });
      break;
    case 'summoner:2':
      at(0, () => {
        effects.summon(DX * 1.6, DZ * 1.6, true);
        const m = new MinionModel('golem');
        m.root.position.set(DX * 1.6, 0, DZ * 1.6);
        m.root.rotation.y = ROT;
        scene.add(m.root);
        minions.push(m);
      });
      break;
    case 'summoner:3':
      at(0, () => {
        effects.summon(DX * 5, DZ * 5, true);
        const m = new MinionModel('totem');
        m.root.position.set(DX * 5, 0, DZ * 5);
        scene.add(m.root);
        minions.push(m);
      });
      for (let k = 0.5; k < 3; k += 0.5) at(k, () => effects.totemPulse(DX * 5, DZ * 5, 5.5));
      break;
    case 'werewolf:0': at(0, () => effects.rend(0, 0, ROT)); break;
    case 'werewolf:1':
      at(0, () => effects.pounce(0, 0));
      at(0.4, () => effects.pounceLand(DX * 6, DZ * 6, 2.6));
      heroPath = (t) => [DX * 15 * Math.min(t, 0.4), DZ * 15 * Math.min(t, 0.4)];
      st.dash = true;
      stFlags = 'd';
      break;
    case 'werewolf:2': at(0, () => effects.howl(0, 0, 6)); break;
    case 'werewolf:3': at(0, () => effects.beast(0, 0)); st.beast = true; stFlags = 'v'; break;
    case 'dwarf:0': at(0, () => { effects.muzzle(0, 0, ROT); for (const o of [-0.22, 0, 0.22]) proj('pellet', ROT + o, 24, 1); }); break;
    case 'dwarf:1': at(0, () => zone('bomb', DX * 6, DZ * 6, 3, 0.8, 0.8)); at(0.8, () => { zones.forEach((z) => z.obj.removeFromParent()); zones = []; effects.explosion(DX * 6, DZ * 6, 3); }); break;
    case 'dwarf:2':
      at(0, () => {
        effects.turretUp(DX * 4, DZ * 4);
        const m = new MinionModel('turret');
        m.root.position.set(DX * 4, 0, DZ * 4);
        m.root.rotation.y = ROT;
        scene.add(m.root);
        minions.push(m);
      });
      for (let k = 0.3; k < 3; k += 0.6) at(k, () => { effects.muzzle(DX * 4, DZ * 4, ROT, false); proj('pellet', ROT, 24, 5); });
      break;
    case 'dwarf:3': at(0, () => effects.quake(0, 0, 5)); break;
  }
}

function reset() {
  effects.clear();
  fx.clear();
  for (const p of projs) p.obj.removeFromParent();
  for (const z of zones) z.obj.removeFromParent();
  for (const m of minions) m.root.removeFromParent();
  for (const o of extra) o.removeFromParent();
  projs = [];
  zones = [];
  minions = [];
  acts = [];
  time = 0;
  effects.shake = 0;
}

function step(dt: number) {
  for (const a of acts) {
    if (!a.done && time >= a.t - 1e-6) {
      a.done = true;
      a.fn();
    }
  }
  const h = hero!;
  if (heroPath) {
    const [x, z] = heroPath(time);
    h.root.position.set(x, 0, z);
    if (time > 0.45) st.dash = false;
  }
  h.update(dt, { speed: 0, dead: false, stun: false, frozen: false, invuln: false, ...st });
  const flags = heroPath && time > 0.45 ? stFlags.replace('d', '') : stFlags;
  if (flags) effects.aura(heroCls, flags, h.root.position.x, h.root.position.z, dt);
  for (const p of projs) {
    ticks.get(p)?.();
    p.update(dt, performance.now(), fx);
  }
  for (const z of zones) z.update(dt, fx);
  for (const m of minions) m.update(dt, false);
  fx.update(dt);
  effects.update(dt);
  time += dt;
}

(window as unknown as { __fx: (skill: string, t: number) => void }).__fx = (skill, t) => {
  reset();
  setup(skill);
  const dt = 1 / 60;
  while (time < t - 1e-6) step(Math.min(dt, t - time));
  step(0);
  renderer.toneMappingExposure = 0.95 * (1 + effects.exposure);
  renderer.render(scene, cam);
};
/**
 * Удар по мобу: __hit('warrior', 'sword', 'goblin', 0.1, crit, n) — t секунд после касания, n — номер удара в серии.
 * Герой бьёт настоящей анимацией, искры и отдача — как в игре.
 */
let mob: MobModel | null = null;
(window as unknown as { __hit: (cls: HeroClass, w: string, kind: MobKind, t: number, crit?: boolean, n?: number) => void }).__hit = (cls, w, kind, t, crit = false, n = 0) => {
  reset();
  setHero(cls);
  heroPath = null;
  st = { whirl: false, dash: false, demon: false, beast: false, buff: false };
  stFlags = '';
  const h = hero!;
  h.setEquip({ weapon: { id: w, slot: 'weapon', tpl: w, rarity: 'epic' } } as never);
  const how = hitKind(cls, w);
  const melee = cls === 'warrior' || cls === 'hunter' || cls === 'werewolf';
  const R = MOBS[kind].radius;
  const D = melee ? R + 1.15 : 3.4;
  h.root.position.set(2.5 - D, 0, 0);
  h.root.rotation.y = ROT;
  if (mob?.kind !== kind) {
    mob?.root.removeFromParent();
    mob = new MobModel(kind);
  }
  mob.reset();
  scene.add(mob.root);
  extra.push(mob.root);
  mob.root.position.set(2.5, 0, 0);
  mob.root.rotation.y = -ROT;
  const mst = { moving: false, windup: false, stun: false, frozen: false, burn: false, slow: false, spawning: false };
  const run = (d: number) => {
    for (let l = d; l > 1e-6; l -= 1 / 120) {
      const dt = Math.min(l, 1 / 120);
      step(dt);
      mob!.update(dt, mst);
    }
  };
  run(2);
  for (let i = 0; i <= n; i++) {
    h.playCast(0);
    if (i < n) run(0.5);
  }
  run(Math.max(0.001, h.contactIn()));
  mob.strike(1, 0, crit, how === 'blunt');
  effects.impact(2.5 - R * 0.75, Math.min(mob.height * 0.58, 1.35), 0, 1, 0, how, BODY[kind], { crit, k: Math.min(1.7, 0.8 + R * 0.45), near: melee, color: HERO_COLORS[cls] });
  if (melee) h.hitStop(crit ? 0.09 : 0.05);
  run(t);
  step(0);
  renderer.render(scene, cam);
};
(window as unknown as { __ready: boolean }).__ready = true;
if (q.get('skill')) {
  const sk = q.get('skill')!;
  const loop = () => {
    if (time > 2.5) {
      reset();
      setup(sk);
    }
    step(1 / 60);
    renderer.render(scene, cam);
    requestAnimationFrame(loop);
  };
  reset();
  setup(sk);
  loop();
}
