// Сцена целиком без игры: /dev/scene.html?s=town|siege|lair|island&lv=4&cams=x,y,z>tx,ty,tz>fov;…&cols=2
// put=mob:x:z:rot,… — поставить мобов или героев (id класса); detail=1|2|3; t= — секунд до съёмки
import * as THREE from 'three';
import { BUILDINGS, generateLair, generateWorld, type HeroClass, type MobKind, type Town } from '@game/shared';
import { DETAIL } from '../src/render/detail';
import { makeEnvironment } from '../src/render/env';
import { installGrade } from '../src/render/grade';
import { HeroModel } from '../src/render/heroes';
import { MobModel } from '../src/render/mobs';
import { IslandStage } from '../src/render/island';
import { LairStage } from '../src/render/lair';
import { Particles } from '../src/render/particles';
import { CHAR_RIM } from '../src/render/toon';
import { SiegeStage, TownStage } from '../src/render/town';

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
const stage = kind === 'siege' ? new SiegeStage() : kind === 'lair' ? new LairStage(generateLair(77)) : kind === 'island' ? new IslandStage(generateWorld(77)) : new TownStage();
if (stage instanceof TownStage) stage.setTown(town, 'warrior', 0xe0533d);
if (stage instanceof SiegeStage) stage.setSiege(town, 0xe0533d, 0x4a7ae0);
const s = stage.scene;
s.environment = kind === 'lair' ? makeEnvironment(r, '#3a1810', '#c05a2a', '#6a2a14', 'rgba(255,170,90,1)', [0.3, 0.6]) : makeEnvironment(r, '#4a8ad0', '#d8ecf6', '#5a6a3a', 'rgba(255,250,230,1)');
const fx = new Particles();
s.add(fx.group);
const upd: ((dt: number) => void)[] = [];
for (const p of (q.get('put') ?? '').split(',').filter(Boolean)) {
  const [id, x, z, rot] = p.split(':');
  const hero = ['warrior', 'mage', 'archer', 'hunter', 'summoner', 'werewolf', 'dwarf'].includes(id);
  const m = hero ? new HeroModel(id as HeroClass) : new MobModel(id as MobKind);
  m.root.position.set(+x, 0, +z);
  m.root.rotation.y = +(rot ?? 0);
  m.root.traverse((o) => ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
  s.add(m.root);
  if (m instanceof HeroModel) upd.push((dt) => m.update(dt, { speed: 0, dead: false, stun: false, frozen: false, whirl: false, dash: false, invuln: false, buff: false }));
  else upd.push((dt) => m.update(dt, { moving: q.has('move'), windup: false, stun: false, frozen: false, burn: false, slow: false, spawning: false }));
}
for (let i = 0; i < Number(q.get('t') ?? 2) * 30; i++) {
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
    const [p, t, f] = c.split('>');
    const W = innerWidth / cols, H = innerHeight / rows;
    const x = (i % cols) * W, y = innerHeight - (Math.floor(i / cols) + 1) * H;
    r.setViewport(x, y, W, H);
    r.setScissor(x, y, W, H);
    cam.fov = +(f ?? 38);
    cam.aspect = W / H;
    cam.updateProjectionMatrix();
    cam.position.set(...(p.split(',').map(Number) as [number, number, number]));
    cam.lookAt(...(t.split(',').map(Number) as [number, number, number]));
    r.info.reset();
    r.render(s, cam);
  });
}
draw();
console.log('кадр', r.info.render.calls, 'отрисовок', r.info.render.triangles, 'треугольников');
(window as unknown as { __ready: boolean }).__ready = true;
