// Студия: каждая модель крупно, с нескольких сторон. /dev/studio.html?m=warrior,mage|troll,dragon&view=face|bust|full&rots=0,0.6,1.5
// Помощники — n-wolf, n-golem, n-totem, n-turret (atk= — через столько кадров после удара). light=day|tavern|lair; r=, armor=, helm=, boots=, w=, amulet= — снаряжение; demon, beast; pose — покой/ход: speed=
import * as THREE from 'three';
import { COMPANION_OF, emptyEquip, makeItem, TEMPLATE_BY_ID, type HeroClass, type MobKind } from '@game/shared';
import { DETAIL } from '../src/render/detail';
import { makeEnvironment } from '../src/render/env';
import { installGrade } from '../src/render/grade';
import { HeroModel } from '../src/render/heroes';
import { MinionModel } from '../src/render/minions';
import { MobModel } from '../src/render/mobs';
import { CHAR_RIM } from '../src/render/toon';
import { loadFaces } from '../src/render/heads';
import { loadHeads, useHead } from './heads';

await loadFaces();

const q = new URLSearchParams(location.search);
DETAIL.level = Number(q.get('detail') ?? 3) as 1 | 2 | 3;
const HEROES = ['warrior', 'mage', 'archer', 'hunter', 'summoner', 'werewolf', 'dwarf', 'trader', 'umbra', 'alchemist'];
const names = (q.get('m') ?? 'warrior,mage,archer,hunter,summoner,dwarf,trader').split(',');
const rots = (q.get('rots') ?? '0,0.6,1.5').split(',').map(Number);
const view = q.get('view') ?? 'face';
const light = q.get('light') ?? 'day';
const el = (Number(q.get('el') ?? (view === 'face' ? 4 : 14)) * Math.PI) / 180;
const zoom = Number(q.get('zoom') ?? 1);
const byRow = q.get('layout') !== 'cols';
// cols=7 — сетка: по ячейке на героя, 7 в ряду; тогда helm=, armor=, r= и прочее — списком, своё у каждой ячейки
const cols = Number(q.get('cols') ?? 0);
/** Значение для ячейки i: из списка или общее. */
const pick = (k: string, i: number) => { const l = q.get(k)?.split(','); return l && (l[i] ?? l[0]); };

const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true, preserveDrawingBuffer: true });
r.setSize(innerWidth, innerHeight);
installGrade();
r.toneMapping = THREE.CustomToneMapping;
r.toneMappingExposure = 0.95;
r.setScissorTest(true);
CHAR_RIM.value = 0.24;
const still = { speed: Number(q.get('speed') ?? 0), dead: false, stun: false, frozen: q.has('frozen'), whirl: false, dash: false, invuln: false, buff: false, demon: q.has('demon'), beast: q.has('beast') };
const still2 = { skill: q.get('skill') ?? '', moving: Number(q.get('speed') ?? 0) > 0, windup: q.has('windup'), stun: false, frozen: q.has('frozen'), burn: false, slow: false, spawning: false, throwWind: false, hammerOut: false };
const L = { day: ['#4a8ad0', '#d8ecf6', '#5a6a3a', 'rgba(255,250,230,1)', 0xfff1d6, 3, 0xdff2ff, 0x6a8a4a, 0.35, 0x8fa8b4], tavern: ['#5a3a20', '#c08850', '#3a2410', 'rgba(255,220,160,1)', 0xffd8a0, 2.4, 0xffe8c8, 0x5a3a20, 0.5, 0x6a4a34], lair: ['#2a0c08', '#8a3010', '#3a1008', 'rgba(255,150,70,1)', 0xffc090, 2.2, 0x8a5a50, 0xff6a20, 0.7, 0x2a1410] }[light] as [string, string, string, string, number, number, number, number, number, number];
const env = makeEnvironment(r, L[0], L[1], L[2], L[3]);
// warrior@2 — герой со вторым вариантом лица
await loadHeads(names.filter((n) => n.includes('@')).map((n) => n.replace('@', '-')));
const cells: { scene: THREE.Scene; upd: (dt: number) => void; root: THREE.Object3D; hero: HeroModel | null; mob: MobModel | null }[] = [];
for (const name of names) {
  const n = name.split('@')[0];
  if (name.includes('@')) useHead(name.replace('@', '-'));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(L[9]);
  scene.environment = env;
  scene.add(new THREE.HemisphereLight(L[6], L[7], L[8]));
  const sun = new THREE.DirectionalLight(L[4], L[5]);
  sun.position.set(3.5, 7, 7);
  scene.add(sun);
  if (light === 'lair') {
    const back = new THREE.DirectionalLight(0xff7a30, 1.6);
    back.position.set(-4, 3, -6);
    scene.add(back);
  }
  if (HEROES.includes(n)) {
    const h = new HeroModel(n as HeroClass);
    const eq = emptyEquip();
    for (const k of ['w', 'helm', 'armor', 'boots', 'amulet', 'ring']) {
      const t = pick(k, cells.length);
      if (!t || t === '-') continue;
      const it = makeItem(TEMPLATE_BY_ID[t], (pick('r', cells.length) ?? 'epic') as 'epic', 1);
      eq[it.slot] = it;
    }
    if (q.has('comp')) eq.companion = makeItem(TEMPLATE_BY_ID[COMPANION_OF[n as HeroClass].id], 'relic', 1);
    h.setEquip(eq);
    const path = q.get('path')?.split(',');
    // rite=0.5,1.1 — превращение: путь выбран столько секунд назад (свой миг у каждой ячейки)
    const rite = q.get('rite')?.split(',').map(Number);
    if (path && !rite) h.setPath((path[cells.length] ?? path[0]) as never);
    scene.add(h.root);
    for (let i = 0; i < 40; i++) h.update(1 / 30, still);
    if (path && rite) {
      h.change(eq, (path[cells.length] ?? path[0]) as never, true);
      while (h.busy) h.changeStep(100);
      for (let t = rite[cells.length] ?? rite[0]; t > 0; t -= 1 / 60) h.update(1 / 60, still);
    }
    // Мимика настоящей головы, своя у каждой ячейки: mim=0:1 — глаза закрыты, 1 — ярость, 2 — крик, 3 — боль, 4 — улыбка
    const mim = pick('mim', cells.length)?.split(':').map(Number);
    const act = (dt: number) => {
      h.update(dt, still);
      const M = (h as unknown as { face: THREE.Mesh | null }).face?.morphTargetInfluences;
      if (mim && M) M[mim[0]] = mim[1];
    };
    if (mim) act(0);
    cells.push({ scene, upd: act, root: h.root, hero: h, mob: null });
  } else if (n.startsWith('n-')) {
    const m = new MinionModel(n.slice(2) as 'wolf');
    scene.add(m.root);
    const go = Number(q.get('speed') ?? 0) > 0;
    for (let i = 0; i < Number(q.get('n') ?? 40); i++) m.update(1 / 30, go);
    if (q.has('atk')) {
      m.playAttack();
      for (let i = 0; i < Number(q.get('atk')); i++) m.update(1 / 60, go);
    }
    cells.push({ scene, upd: (dt) => m.update(dt, go), root: m.root, hero: null, mob: null });
  } else {
    const m = new MobModel(n as MobKind);
    scene.add(m.root);
    for (let i = 0; i < Number(q.get('n') ?? 40); i++) m.update(1 / 30, still2 as never);
    cells.push({ scene, upd: (dt) => m.update(dt, still2 as never), root: m.root, hero: null, mob: m });
  }
}
const v = new THREE.Vector3();
const cam = new THREE.PerspectiveCamera(24, 1, 0.05, 200);
/** Точка съёмки и радиус кадра. */
function aim(c: (typeof cells)[number]): [THREE.Vector3, number] {
  c.scene.updateMatrixWorld(true);
  const at = new THREE.Vector3();
  let rad: number;
  if (c.hero) {
    c.hero.headWorld(at);
    const s = at.y;
    if (view === 'face') rad = s * 0.27;
    else if (view === 'bust') { at.y *= 0.82; rad = s * 0.5; } else { at.y *= 0.58; rad = s * 0.86; }
    // hy — высота прицела в долях роста (0 — ступни)
    if (q.has('hy')) at.y = s * Number(q.get('hy'));
  } else {
    const b = new THREE.Box3();
    c.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.visible && m.geometry) { (m as THREE.SkinnedMesh).computeBoundingBox?.(); b.expandByObject(m); } });
    b.getCenter(at);
    rad = Math.max(b.max.y - b.min.y, (b.max.x - b.min.x) * 0.8, (b.max.z - b.min.z) * 0.85) * 0.55;
    if (q.has('ty')) at.y = b.min.y + (b.max.y - b.min.y) * Number(q.get('ty'));
    if (q.has('tz')) at.z = b.min.z + (b.max.z - b.min.z) * Number(q.get('tz'));
    if (q.has('tx')) at.x = b.min.x + (b.max.x - b.min.x) * Number(q.get('tx'));
  }
  return [at, rad / zoom];
}
function draw() {
  const nr = cols ? Math.ceil(cells.length / cols) : byRow ? cells.length : rots.length;
  const nc = cols || (byRow ? rots.length : cells.length);
  const W = innerWidth / nc;
  const H = innerHeight / nr;
  cells.forEach((c, i) => {
    const [at, rad] = aim(c);
    (cols ? rots.slice(0, 1) : rots).forEach((a, j) => {
      const [cx, cy] = cols ? [i % cols, Math.floor(i / cols)] : byRow ? [j, i] : [i, j];
      const x = cx * W;
      const y = innerHeight - (cy + 1) * H;
      r.setViewport(x, y, W - 2, H - 2);
      r.setScissor(x, y, W - 2, H - 2);
      cam.aspect = W / H;
      cam.updateProjectionMatrix();
      const d = rad / Math.tan((12 * Math.PI) / 180) / Math.min(1, cam.aspect);
      // Поворачивается камера вокруг модели вместе со светом — как если бы повернулась модель
      v.set(Math.sin(-a) * Math.cos(el) * d, Math.sin(el) * d, Math.cos(-a) * Math.cos(el) * d);
      cam.position.copy(at).add(v);
      cam.lookAt(at);
      const sun = c.scene.children.find((o) => (o as THREE.DirectionalLight).isDirectionalLight) as THREE.DirectionalLight;
      sun.position.set(3.5, 7, 7).applyAxisAngle(new THREE.Vector3(0, 1, 0), -a);
      r.render(c.scene, cam);
    });
  });
}
draw();
draw();
(window as unknown as { __draw: () => void; __ready: boolean }).__draw = draw;
(window as unknown as { __ready: boolean }).__ready = true;
