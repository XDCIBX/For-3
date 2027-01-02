// Эффекты умений покадрово: /dev/fx.html?q=high
// window.__fx('warrior:0', 0.12) — сбрасывает сцену, применяет умение и проматывает время ровно на 0,12 с.
import { releaseBaked } from '../src/render/bake';
import * as THREE from 'three';
import { installGrade } from '../src/render/grade';
import { MOBS, PATHS, REACTION_N, REACTION_STEP, reactionSpot } from '@game/shared';
import { BODY, hitKind } from '../src/render/hitmap';
import { MobModel } from '../src/render/mobs';
import { setDetail } from '../src/render/detail';
import type { ComboId, HeroClass, PathId, MobKind, ProjKind, ZoneKind, ZoneSnap } from '@game/shared';
import { HERO_COLORS, HeroModel } from '../src/render/heroes';
import { MinionModel } from '../src/render/minions';
import { makeEnvironment } from '../src/render/env';
import { Particles } from '../src/render/particles';
import { Effects, ProjView, ZoneView } from '../src/render/effects';
import { comboFx, powerAura, powerFx } from '../src/render/powerfx';
import { ReviveView } from '../src/render/revive';
import { loadFaces } from '../src/render/heads';
import { sandTex, repeated } from '../src/render/textures';

await loadFaces();

const q = new URLSearchParams(location.search);
const quality = (q.get('q') ?? 'high') as 'low' | 'high' | 'ultra';
setDetail(quality);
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
const cx = Number(q.get('cx') ?? 2.5);
cam.position.set(cx, far ? 13 : 7, far ? 13 : 8);
cam.lookAt(cx, far ? 1.6 : 0.6, 0);
cam.updateMatrixWorld();
// ?zoom=2 — крупнее
if (q.has('zoom')) {
  cam.zoom = Number(q.get('zoom'));
  cam.lookAt(1.9, 1.1, 0);
  cam.updateProjectionMatrix();
}
// ?eye=x,y,z&at=x,y,z — своя камера
if (q.has('eye')) {
  cam.position.fromArray(q.get('eye')!.split(',').map(Number));
  cam.lookAt(new THREE.Vector3().fromArray((q.get('at') ?? '0,1,0').split(',').map(Number)));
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
  if (hero) drop(hero.root);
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
/** Умения путей (path:имя), карточки и боссы (fx:вид), связки (combo:вид), снаряды (proj:вид), зоны (zone:вид:радиус:срок:задержка). */
function setupPower(skill: string): boolean {
  const [type, k, a1, a2, a3] = skill.split(':');
  if (!['path', 'fx', 'combo', 'proj', 'zone', 'revive'].includes(type)) return false;
  const at = (t: number, fn: () => void) => acts.push({ t, fn });
  const follow = () => hero!.root.position;
  const F = (kind: string, x: number, z: number, o: object = {}) => powerFx(effects, { k: kind, x, z, rot: ROT, ...o }, { follow, y: 1.6 });
  const Z = (kind: ZoneKind, x: number, z: number, r: number, delay: number, dur: number, anchor = false) => {
    const v = zone(kind, x, z, r, delay, dur);
    if (anchor) v.anchor = () => ({ x: hero!.root.position.x, z: hero!.root.position.z, rot: ROT });
    if (kind === 'lane' || kind === 'beam') { v.data.a = ROT; v.data.arc = 1.5; }
    // Дорога огня: тянется за рывком 0,22 с
    if (kind === 'duskfire') { v.data.a = ROT; v.data.arc = 0; for (let i = 1; i <= 5; i++) at(time + i * 0.045, () => (v.data.arc = i * 1.32)); }
    // Дорога за фениксом: 1,43 с полёта
    if (kind === 'firepath') { v.data.a = ROT; v.data.arc = 0; for (let i = 1; i <= 30; i++) at(time + i * 0.0477, () => (v.data.arc = i * 0.667)); }
    at(time + delay + dur, () => {
      zones = zones.filter((q) => q !== v);
      leaving.push(v);
    });
    return v;
  };
  stFlags = '';
  st = { whirl: false, dash: false, demon: false, beast: false, buff: false };
  heroPath = null;
  if (type === 'path') {
    // double — подмастерье кукловода
    const id = (k === 'double' ? 'puppeteer' : k) as PathId;
    const p = PATHS[id];
    setHero(p.cls);
    hero!.setPath?.(id);
    hero!.root.position.set(0, 0, 0);
    hero!.root.rotation.y = ROT;
    at(0, () => {
      hero!.playCast(4);
      effects.cast(p.cls, 4, 0, 0, ROT);
    });
    const R = p.skill.radius ?? 0;
    const X = 6;
    switch (k) {
      case 'paladin': at(0, () => Z('judge', X, 0, R, 0.8, 0)); at(0.8, () => { F('judge', X, 0, { r: R }); Z('holy', X, 0, R + 0.6, 0.2, 5); }); break;
      case 'berserker': stFlags = 'o'; at(0, () => F('bloodstorm', 0, 0, { r: R })); break;
      case 'frost': at(0, () => Z('blizzard', X, 0, R, 0.4, 5)); break;
      case 'pyro': at(0, () => { F('phoenix', 0, 0); proj('phoenix', ROT, 14); Z('firepath', 0.6, 0, 1.7, 0.1, 5.43); }); at(1.43, () => { projs.forEach((q) => q.obj.removeFromParent()); projs = []; F('phoenixend', 20.6, 0, { r: 4 }); }); break;
      case 'hawkeye': stFlags = 'a'; at(0, () => F('draw', 0, 0, { r: 28 })); at(0.6, () => { stFlags = ''; F('dawnshot', 0, 0, { r: 28 }); proj('dawnarrow', ROT, 62); }); break;
      case 'tempest': at(0, () => Z('storm', X, 0, R, 0.6, 5)); for (let i = 0; i < 14; i++) at(0.6 + i * 0.33, () => { const q = i * 2.4; F('bolt', X + Math.cos(q) * (1 + (i % 4)), Math.sin(q) * (1 + (i % 4)), { r: 1.4 }); }); break;
      case 'voidlord': at(0, () => Z('rift', X, 0, R, 0.35, 2.6)); at(2.95, () => F('riftend', X, 0, { r: R * 0.8 })); break;
      case 'avenger': stFlags = 'b'; at(0, () => Z('beam', 0, 0, 11, 0.3, 2.2, true)); at(2.4, () => (stFlags = '')); break;
      case 'wildcaller': at(0, () => { F('wildhunt', 0, 0); for (let i = -3; i <= 3; i++) { const q = proj('hunt', ROT, 15 + (i % 2 ? 1.2 : 0), -1.2 - Math.abs(i) * 0.55); const f = ticks.get(q)!; ticks.set(q, () => { f(); q.z += i * 1.25; }); } }); break;
      case 'lifespring': at(0, () => Z('spring', X, 0, R, 0.5, 6)); for (let i = 0; i < 4; i++) at(0.5 + i * 1.5, () => F('springwave', X, 0, { r: R })); break;
      case 'catalyst':
        at(0, () => { F('flask', X, 0, { fx: 0, fz: 0, r: 11 }); Z('reaction', X, 0, R, 0.45, 3); });
        for (let i = 0; i < REACTION_N; i++) at(0.45 + i * REACTION_STEP, () => { const q = reactionSpot({ x: X, z: 0, r: R }, i); F('reaction', q.x, q.z, { fx: X, fz: 0, rot: i, r: i === REACTION_N - 1 ? R : R * 0.62 }); });
        break;
      case 'grove': {
        const foes = ([[X + 2.6, 2.4, 'orc'], [X - 1.8, 3.2, 'goblin'], [X + 0.8, 4.3, 'goblin'], [X - 3.6, 0.9, 'orc']] as const).map(([x, z, k]) => {
          const m = new MobModel(k);
          m.root.position.set(x, 0, z);
          m.root.rotation.y = Math.atan2(X - x, -z);
          scene.add(m.root);
          extra.push(m.root);
          foesOf.push(m);
          return m;
        });
        at(0, () => Z('grove', X, 0, R, 0.5, 7));
        const aim = (k: string, m: MobModel, o: object) => powerFx(effects, { k, x: m.root.position.x, z: m.root.position.z, ...o }, { follow, prey: () => ({ x: m.root.position.x, z: m.root.position.z, r: 0.5, h: m.height }) });
        at(0.5, () => { F('grove', X, 0, { r: R }); foes.forEach((m) => aim('rootgrip', m, { r: 0.5, rot: 1.6 })); });
        for (let i = 0; i < 9; i++) at((a1 ? Number(a1) : 0.5) + i * 0.7, () => foes.forEach((m) => aim('lash', m, { r: 0.5, fx: X, fz: 0 })));
        break;
      }
      case 'alpha': at(0, () => Z('moon', 0, 0, R, 0.6, 6, true)); for (let i = 0; i < 12; i++) at(0.7 + i * 0.42, () => F('moonray', Math.cos(i * 2.4) * (3 + (i % 3)), Math.sin(i * 2.4) * (3 + (i % 3)), { r: 1.6 })); break;
      case 'bloodfang': {
        stFlags = 'y';
        at(0, () => F('bloodmark', 0, 0, { r: R }));
        const P = [[4, -2], [5, 2.5], [1, 3.5], [-2, 1], [3, 0], [6, -1], [2, -3], [4.5, 1]];
        let lx = 0, lz = 0;
        P.forEach(([px, pz], i) => at(0.12 + i * 0.16, () => { F('massacre', px, pz, { fx: lx, fz: lz, rot: i }); lx = px + 0.9; lz = pz; hero!.playCast(0); }));
        heroPath = (t) => { const i = Math.floor((t - 0.12) / 0.16); return i < 0 ? [0, 0] : [P[Math.min(i, 7)][0] + 0.9, P[Math.min(i, 7)][1]]; };
        break;
      }
      case 'gunner': at(0, () => F('barrage', 0, 0)); for (let i = 0; i < 12; i++) { const q = i * 2.4; const d = R * Math.sqrt((i + 0.5) / 12); const [px, pz] = [X + 1 + Math.cos(q) * d, Math.sin(q) * d]; at(0, () => Z('rocketfall', px, pz, 2.1, 0.75 + i * 0.13, 0)); at(0.75 + i * 0.13, () => F('rocketpop', px, pz, { r: 2.1 })); } break;
      case 'mountain': at(0, () => Z('volcano', X, 0, R, 0.5, 6)); at(0.5, () => F('volcano', X, 0, { r: R })); for (let i = 0; i < 9; i++) { const [px, pz] = [X + Math.cos(i * 2.4) * 5, Math.sin(i * 2.4) * 5]; at(0.6 + i * 0.45, () => { F('lavalob', px, pz, { fx: X, fz: 0 }); Z('lavaball', px, pz, 2, 0.7, 0); }); at(1.3 + i * 0.45, () => F('lavapop', px, pz, { r: 2 })); } break;
      case 'midnight':
        at(0, () => Z('midnight', X, 0, 5.5, 0.5, 3.4));
        for (let n = 1; n <= 12; n++) at(0.5 + (n - 1) * 0.2, () => F('hourblade', X + Math.cos(n * 2.4) * (1 + (n % 4)), Math.sin(n * 2.4) * (1 + (n % 4)), { fx: X, fz: 0, r: n }));
        at(3.4, () => F('midnight', X, 0, { r: 5.5 }));
        break;
      case 'puppeteer': {
        const P3 = [[X, 0], [X - 2.5, 1.8], [X + 3, -0.6], [X, 2.4]];
        at(0, () => Z('nightcat', P3[0][0], P3[0][1], 3.2, 0.45, 2.9));
        for (let n = 1; n <= 3; n++) {
          const [[ax, az], [bx, bz]] = [P3[n - 1], P3[n]];
          at(0.45 + (n - 1) * 0.75, () => { F('catleap', bx, bz, { fx: ax, fz: az, r: n }); for (const z of zones) z.data = { ...z.data, x: bx, z: bz }; });
          at(0.83 + (n - 1) * 0.75, () => F('catland', bx, bz, { r: 3.2, rot: n }));
        }
        break;
      }
      case 'double':
        at(0, () => {
          effects.doubleUp(2, 1);
          const m = new MinionModel('double');
          m.root.position.set(2, 0, 1);
          m.root.rotation.y = ROT;
          scene.add(m.root);
          minions.push(m);
        });
        for (let k = 0.5; k < 3; k += 0.5) at(k, () => minions[0]?.playAttack());
        break;
      case 'magnate': at(0, () => { F('goldrush', 0, 0); proj('goldwave', ROT, 12); }); at(0.95, () => { projs.forEach((q) => q.obj.removeFromParent()); projs = []; F('goldcrash', 11.5, 0, { r: 4.2 }); }); break;
      case 'fairmaster': at(0, () => Z('fair', X, 0, R, 0.6, 6)); at(0.6, () => F('fair', X, 0, { r: R })); for (let i = 0; i < 9; i++) at(1 + i * 0.5, () => { const q = i * 2.4; F('firework', X + Math.cos(q) * 3.4, Math.sin(q) * 2.6, { fx: X, fz: 0, r: i % 5 }); }); break;
    }
    return true;
  }
  if (!hero) setHero('warrior');
  hero!.root.position.set(-5, 0, 0);
  hero!.root.rotation.y = ROT;
  const r = Number(a1 ?? 3);
  if (type === 'fx') {
    if (k === 'webbed' || k === 'echo' || k === 'bloodstorm') hero!.root.position.set(2.5, 0, 0);
    at(0, () => F(k, 2.5, 0, { r, fx: -3, fz: -2 }));
  } else if (type === 'combo') at(0, () => comboFx(effects, k as ComboId, 2.5, 0));
  else if (type === 'proj') at(0, () => proj(k as ProjKind, ROT, Number(a1 ?? 12), -3));
  else if (type === 'zone') at(0, () => Z(k as ZoneKind, k === 'lane' ? -3 : 2.5, 0, r, Number(a3 ?? 1), Number(a2 ?? 3)));
  else {
    const v = new ReviveView(2.4);
    v.obj.position.set(2.5, 0, 0);
    scene.add(v.obj);
    extra.push(v.obj);
    revive = v;
  }
  return true;
}
let revive: ReviveView | null = null;
/** Противники на показе умений: стоят и дышат. */
const foesOf: MobModel[] = [];
let leaving: ZoneView[] = [];

function setup(skill: string) {
  if (setupPower(skill)) return;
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
  const U = (k: string, o: object = {}) => powerFx(effects, { k, x: 0, z: 0, rot: ROT, ...o }, { follow: () => h.root.position, y: 1.3 });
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
    case 'trader:0': case 'trader:0b': {
      const third = ss === '0b';
      at(0, () => powerFx(effects, { k: 'purse', x: 0, z: 0, rot: ROT, ...(third ? { r: 1 } : {}) }, { follow: () => h.root.position, y: 1.6 }));
      if (third) at(0.1, () => { for (let i = -2; i <= 2; i++) proj('coin', ROT + i * 0.24, 17 + (i & 1) * 1.5, 1.2); });
      break;
    }
    case 'trader:1':
      at(0, () => powerFx(effects, { k: 'belly', x: 0, z: 0, rot: ROT }, { follow: () => h.root.position, y: 1.6 }));
      heroPath = (t) => [DX * 21 * Math.min(t, 0.31), DZ * 21 * Math.min(t, 0.31)];
      st.dash = true;
      stFlags = 'd';
      break;
    case 'trader:1b': at(0, () => { for (let i = -1; i <= 1; i++) proj('barrel', ROT + i * 0.35, 11.5, 0.8); }); break;
    case 'trader:2':
      at(0, () => {
        effects.chestDown(DX * 4, DZ * 4);
        const m = new MinionModel('chest');
        m.root.position.set(DX * 4, 0, DZ * 4);
        m.root.rotation.y = Number(q.get('crot') ?? 0.5);
        scene.add(m.root);
        minions.push(m);
      });
      for (const k of [1.2, 2]) at(k, () => minions[0]?.playAttack());
      at(2.8, () => { minions.forEach((m) => m.root.removeFromParent()); minions = []; powerFx(effects, { k: 'chestpop', x: DX * 4, z: DZ * 4, r: 3.2 }, { follow: () => h.root.position, y: 1.6 }); });
      break;
    case 'umbra:0': at(0, () => U('stab')); at(0.42, () => U('stab')); break;
    case 'umbra:1':
      at(0, () => hero!.setVeil('ink'));
      at(0.15, () => hero!.setVeil(null));
      at(0, () => U('slip', { fx: 0, fz: 0, x: DX * 7, z: DZ * 7 }));
      at(0.15, () => U('slipout', { x: DX * 7, z: DZ * 7, r: 1 }));
      heroPath = (t) => [DX * 46 * Math.min(t, 0.15), DZ * 46 * Math.min(t, 0.15)];
      break;
    case 'umbra:1b':
      at(0, () => zone('gift', 0, 0, 2.7, 0.6, 0.6));
      at(0.6, () => { zones.forEach((z) => z.obj.removeFromParent()); zones = []; U('giftpop', { r: 2.7 }); });
      heroPath = (t) => [DX * 46 * Math.min(t, 0.15), DZ * 46 * Math.min(t, 0.15)];
      break;
    case 'umbra:2': at(0.05, () => hero!.setVeil('veil')); at(0, () => { U('smoke', { r: 3.6 }); zone('smoke', 0, 0, 3.6, 0, 4); }); stFlags = 'n'; break;
    case 'umbra:3': at(0, () => { U('threads', { r: 7 }); zone('threads', 0, 0, 7, 0, 1.05); }); break;
    case 'umbra:k': at(0, () => { for (let i = -1; i <= 1; i++) proj('knife', ROT + i * 0.22, 15, 1); }); break;
    case 'alchemist:0': at(0, () => proj('glob', ROT, 15, 0.8)); break;
    case 'alchemist:0b': at(0, () => proj('vitaglob', ROT, 15, 0.8)); break;
    case 'alchemist:1': case 'alchemist:2': {
      const acid = ss === '2', r = acid ? 3.2 : 3.6;
      const k = acid ? 'vitriol' : 'phial';
      at(0, () => { U('flask', { fx: 0, fz: 0, x: DX * 6, z: DZ * 6, r: acid ? 3 : 1 }); zone(k, DX * 6, DZ * 6, r, 0.45, 0.45); });
      at(0.45, () => { zones.forEach((z) => z.obj.removeFromParent()); zones = []; U(k, { x: DX * 6, z: DZ * 6, r }); if (acid) zone('acid', DX * 6, DZ * 6, r, 0.05, 4); });
      break;
    }
    case 'alchemist:3': at(0, () => U('panacea', { r: 9 })); stFlags = 'e'; break;
    case 'trader:3':
      at(0, () => zone('weight', DX * 6, DZ * 6, 3.4, 0, 0.95));
      at(0.95, () => { zones.forEach((z) => z.obj.removeFromParent()); zones = []; powerFx(effects, { k: 'weight', x: DX * 6, z: DZ * 6, r: 3.4 }, { follow: () => h.root.position, y: 1.6 }); });
      break;
  }
}

/** Убрать со сцены так же, как движок: со своими формами и скелетами. */
function drop(o: THREE.Object3D) {
  o.removeFromParent();
  releaseBaked(o);
}

function reset() {
  effects.clear();
  fx.clear();
  for (const p of projs) drop(p.obj);
  for (const z of [...zones, ...leaving]) {
    z.dispose();
    drop(z.obj);
  }
  leaving = [];
  revive = null;
  for (const m of minions) drop(m.root);
  for (const o of extra) drop(o);
  foesOf.length = 0;
  projs = [];
  zones = [];
  minions = [];
  acts = [];
  hero?.setVeil(null);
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
  leaving = leaving.filter((z) => z.leave(dt, fx) || (drop(z.obj), false));
  revive?.update(dt, true, Math.min(1, time / 2), fx);
  if (flags) powerAura(effects, flags, h.root.position.x, h.root.position.z, dt);
  for (const m of minions) m.update(dt, false);
  for (const m of foesOf) m.update(dt, { moving: false, windup: false, stun: time > 0.5 && time < 2.1, frozen: false, burn: false, slow: false, spawning: false });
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
  const melee = cls === 'warrior' || cls === 'hunter' || cls === 'werewolf' || cls === 'trader' || cls === 'umbra';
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
(window as unknown as { __r: THREE.WebGLRenderer }).__r = renderer;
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
