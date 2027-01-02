// Сцена целиком без игры: /dev/scene.html?s=town|siege|lair|island|world|tavern|arena&lv=4&cams=x,y,z>tx,ty,tz>fov;…&cols=2
// В мире (s=world) место камеры можно считать от лагеря или города: cams=@ogre:0,6,9>0,1,-3>40 (вид стаи, city, farm)
// put=mob:x:z:rot,… — поставить мобов или героев (id класса); detail=1|2|3; t= — секунд до съёмки
// unit=knight:x:z:rot:скорость:a0.4|d0.8:1.3,… — войска осады на ходу; a — через 0,4 с после начала удара, d — после гибели; последнее — сколько секунд прошло
import * as THREE from 'three';
import { BUILDINGS, cityRot, generateLair, generateOpenWorld, generateWorld, type HeroClass, type MobKind, type Town } from '@game/shared';
import { ArenaStage } from '../src/render/arena';
import { TavernStage } from '../src/render/tavern';
import { DETAIL } from '../src/render/detail';
import { makeEnvironment } from '../src/render/env';
import { installGrade } from '../src/render/grade';
import { HeroModel } from '../src/render/heroes';
import { MobModel } from '../src/render/mobs';
import { IslandStage } from '../src/render/island';
import { LairStage } from '../src/render/lair';
import { Particles } from '../src/render/particles';
import { PeasantModel } from '../src/render/farmfolk';
import { KeeperModel, MerchantModel, UnitModel } from '../src/render/soldiers';
import { CHAR_RIM } from '../src/render/toon';
import { loadFaces } from '../src/render/heads';
import { SiegeStage, TownStage } from '../src/render/town';

await loadFaces();

const q = new URLSearchParams(location.search);
DETAIL.level = Number(q.get('detail') ?? 2) as 1 | 2 | 3;
const kind = q.get('s') ?? 'town';
const r = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true, preserveDrawingBuffer: true });
r.setSize(innerWidth, innerHeight);
installGrade();
r.toneMapping = THREE.CustomToneMapping;
r.toneMappingExposure = 0.95;
r.shadowMap.enabled = DETAIL.level > 1;
r.shadowMap.type = THREE.PCFSoftShadowMap;
r.setScissorTest(true);
CHAR_RIM.value = 0.24;
const lv = (q.get('lv') ?? '4').split(',').map(Number);
const town = Object.fromEntries(BUILDINGS.map((b, i) => [b, lv[i] ?? lv[0]])) as Town;
const open = kind === 'world' ? generateOpenWorld(Number(q.get('seed') ?? 77)) : null;
const stage = kind === 'siege' ? new SiegeStage() : kind === 'lair' ? new LairStage(generateLair(77)) : kind === 'island' ? new IslandStage(generateWorld(77)) : open ? new IslandStage(open) : kind === 'arena' ? new ArenaStage() : kind === 'tavern' ? new TavernStage() : new TownStage();
if (stage instanceof TownStage) stage.setTown(town, 'warrior', 0xe0533d);
if (stage instanceof SiegeStage) stage.setSiege('', town, 0xe0533d, 0x4a7ae0);
const s = stage.scene;
s.environment = kind === 'lair' ? makeEnvironment(r, '#3a1810', '#c05a2a', '#6a2a14', 'rgba(255,170,90,1)', [0.3, 0.6]) : kind === 'arena' ? makeEnvironment(r, '#3a4a7a', '#f0b080', '#5a4030', 'rgba(255,210,150,0.95)') : kind === 'tavern' ? makeEnvironment(r, '#7a5a3a', '#e0a868', '#4a3020', 'rgba(255,220,160,1)', [0.5, 0.45]) : makeEnvironment(r, '#4a8ad0', '#d8ecf6', '#5a6a3a', 'rgba(255,250,230,1)');
const fx = new Particles();
s.add(fx.group);
const upd: ((dt: number) => void)[] = [];
for (const p of (q.get('put') ?? '').split(',').filter(Boolean)) {
  const [id, x, z, rot] = p.split(':');
  const hero = ['warrior', 'mage', 'archer', 'hunter', 'summoner', 'werewolf', 'dwarf', 'trader', 'umbra', 'alchemist'].includes(id);
  const m = hero ? new HeroModel(id as HeroClass) : new MobModel(id as MobKind);
  m.root.position.set(+x, 0, +z);
  m.root.rotation.y = +(rot ?? 0);
  m.root.traverse((o) => ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
  s.add(m.root);
  if (m instanceof HeroModel) upd.push((dt) => m.update(dt, { speed: 0, dead: false, stun: false, frozen: false, whirl: false, dash: false, invuln: false, buff: false }));
  else upd.push((dt) => m.update(dt, { moving: q.has('move'), windup: false, stun: false, frozen: false, burn: false, slow: false, spawning: false }));
}
// folk=hoe|water|chop|merchant|keeper:x:z:rot:v — крестьяне и торговцы
for (const p of (q.get('folk') ?? '').split(',').filter(Boolean)) {
  const [id, x, z, rot, v] = p.split(':');
  const m = id === 'merchant' ? new MerchantModel() : id === 'keeper' ? new KeeperModel() : new PeasantModel(id as 'hoe', +(v ?? 0.3));
  const at = new THREE.Group();
  at.add(m.root);
  at.position.set(+x, 0, +z);
  at.rotation.y = +(rot ?? 0);
  at.traverse((o) => ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
  s.add(at);
  upd.push((dt) => (m.update as (dt: number, look?: null) => void)(dt, null));
}
for (const p of (q.get('unit') ?? '').split(',').filter(Boolean)) {
  const [id, x, z, rot, speed, act, sec] = p.split(':');
  const m = new UnitModel(id as ConstructorParameters<typeof UnitModel>[0], Number(q.get('col') ?? 0xe0533d), 4, +x, +z);
  m.root.position.set(+x, 0, +z);
  m.root.rotation.y = +(rot ?? 0);
  m.root.traverse((o) => ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
  s.add(m.root);
  const v = +(speed ?? 0), at = +(act ?? '').slice(1) || 0;
  for (let t = 0; t < +(sec ?? 2); t += 1 / 60) m.update(1 / 60, v > 0, v);
  if (act?.[0] === 'a') m.playAttack();
  if (act?.[0] === 'd') m.dying = 1 / 60;
  for (let t = 0; t < at; t += 1 / 60) m.update(1 / 60, v > 0 && act?.[0] !== 'd', v);
}
for (let i = 0; i < Number(q.get('t') ?? 2) * 30; i++) {
  if (q.has('cheer') && stage instanceof ArenaStage) stage.excitement = 1.5;
  stage.update(1 / 30, fx);
  fx.update(1 / 30);
  for (const u of upd) u(1 / 30);
}
r.shadowMap.autoUpdate = false;
r.shadowMap.needsUpdate = true;
const cams = (q.get('cams') ?? '0,18,14>0,0,-4.8>38').split(';');
const cols = Number(q.get('cols') ?? (cams.length > 1 ? 2 : 1));
const rows = Math.ceil(cams.length / cols);
const cam = new THREE.PerspectiveCamera(38, 1, 0.5, 400);
r.info.autoReset = false;
function draw() {
  cams.forEach((c, i) => {
    const at = /^@(\w+):(.*)$/.exec(c);
    const [p, t, f] = (at ? at[2] : c).split('>');
    // Точка отсчёта: лагерь (вещи на дальней стороне), хутор или город
    const camp = at && open ? (open.camps ?? []).find((k) => k.pack[0] === at[1]) ?? (at[1] === 'farm' ? open.farms?.[0] : open.cities?.[0]) : null;
    const turn = camp ? (at![1] === 'city' ? cityRot(camp) : Math.atan2(-camp.x, -camp.z) + Math.PI) : 0;
    const place = (v: string) => new THREE.Vector3(...(v.split(',').map(Number) as [number, number, number])).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn).add(new THREE.Vector3(camp?.x ?? 0, 0, camp?.z ?? 0));
    const W = innerWidth / cols, H = innerHeight / rows;
    const x = (i % cols) * W, y = innerHeight - (Math.floor(i / cols) + 1) * H;
    r.setViewport(x, y, W, H);
    r.setScissor(x, y, W, H);
    cam.fov = +(f ?? 38);
    cam.aspect = W / H;
    cam.updateProjectionMatrix();
    cam.position.copy(place(p));
    cam.lookAt(place(t));
    r.info.reset();
    r.render(s, cam);
    console.log('вид', i + 1, r.info.render.calls, 'отрисовок', r.info.render.triangles, 'треугольников');
  });
}
draw();
(window as unknown as { __ready: boolean }).__ready = true;
(window as unknown as { __scene: THREE.Scene }).__scene = s;
(window as unknown as { __cam: THREE.Camera }).__cam = cam;
