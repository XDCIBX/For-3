// Вода и берег острова: /dev/water.html?detail=3&views=shore:0,shore:3,far:0,pond:0 — плитка видов «ракурс:секунда»
// Ракурсы: shore — как в игре у берега, close — кромка крупно, far — открытое море, top — сверху, pond — пруд. ang= — угол берега.
import * as THREE from 'three';
import { generateOpenWorld, generateWorld } from '@game/shared';
import { DETAIL } from '../src/render/detail';
import { installGrade } from '../src/render/grade';
import { makeEnvironment } from '../src/render/env';
import { TIME } from '../src/render/toon';
import { IslandStage, shoreRadius } from '../src/render/island';

const q = new URLSearchParams(location.search);
DETAIL.level = Number(q.get('detail') ?? 2) as 1 | 2 | 3;
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = DETAIL.level > 1;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
installGrade();
renderer.toneMapping = THREE.CustomToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.setScissorTest(true);
const seed = Number(q.get('seed') ?? 7);
const st = new IslandStage(q.has('open') ? generateOpenWorld(seed) : generateWorld(seed));
st.scene.environment = makeEnvironment(renderer, '#4a8ad0', '#d8ecf6', '#5a6a3a', 'rgba(255,250,230,1)');
const views = (q.get('views') ?? 'shore:2').split(',').map((v) => v.split(':'));
const cols = Number(q.get('cols') ?? Math.ceil(Math.sqrt(views.length)));
const rows = Math.ceil(views.length / cols);
const [W, H] = [innerWidth / cols, innerHeight / rows];
const ang = Number(q.get('ang') ?? 1.3);
const k = q.has('open') ? (st.world.radius + 2.4) / 35.4 : 1;
views.forEach(([kind, t], i) => {
  TIME.value = Number(t ?? 0) + 20;
  const r = shoreRadius(ang) * k;
  const at = (d: number, y = 0) => new THREE.Vector3(Math.cos(ang) * (r + d), y, Math.sin(ang) * (r + d));
  const cam = new THREE.PerspectiveCamera(38, W / H, 0.3, 400);
  if (kind === 'pond') {
    const p = st.world.pond;
    cam.position.set(p.x, 9, p.z + 9);
    cam.lookAt(p.x, 0, p.z);
  } else {
    // В игре камера смотрит с юга сверху
    const look = at(kind === 'far' ? 16 : kind === 'close' ? 1.4 : 1);
    const [h, b] = { shore: [15, 13], close: [4.2, 5], far: [9, 26], top: [34, 6] }[kind] ?? [15, 13];
    cam.position.copy(look).add(new THREE.Vector3(0, h, b));
    if (kind === 'far') cam.position.copy(at(-14, 9));
    cam.lookAt(look);
  }
  const [x, y] = [(i % cols) * W, innerHeight - (Math.floor(i / cols) + 1) * H];
  renderer.setViewport(x, y, W, H);
  renderer.setScissor(x, y, W, H);
  renderer.render(st.scene, cam);
});
(window as unknown as { ready: boolean }).ready = true;
