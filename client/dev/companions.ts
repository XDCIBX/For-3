// Лист спутников героев: /dev/companions.html?ids=hound,falcon&views=idle:0.6,run:1.6,cast:0.6,dead:0.6&el=20&zoom=1
// Строки — спутники, столбцы — виды «состояние:поворот:время». Хозяин невидим (hero=1 — показать).
import * as THREE from 'three';
import { installGrade } from '../src/render/grade';
import { makeEnvironment } from '../src/render/env';
import { DETAIL } from '../src/render/detail';
import { TIME } from '../src/render/toon';
import { loadFaces } from '../src/render/heads';
import { CompanionModel } from '../src/render/companions';

await loadFaces();

const q = new URLSearchParams(location.search);
DETAIL.level = Number(q.get('detail') ?? 3) as 1 | 2 | 3;
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight);
installGrade();
renderer.toneMapping = THREE.CustomToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.setScissorTest(true);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8cc4ea);
scene.environment = makeEnvironment(renderer, '#4a8ad0', '#d8ecf6', '#5a6a3a', 'rgba(255,250,230,1)');
scene.add(new THREE.HemisphereLight(0xdff2ff, 0x6a8a4a, 0.35));
const sun = new THREE.DirectionalLight(0xfff1d6, 3);
scene.add(sun, sun.target);
const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: q.has('sand') ? 0xd8c088 : 0x5e8a44, roughness: 0.95 }));
scene.add(ground);
const ids = (q.get('ids') ?? 'hound,livingbook,falcon,abyssaura,ancestors,bloodmoon,copperbot,goldpig,roofcat,axolotl').split(',');
const views = (q.get('views') ?? 'idle:0.6,run:1.6,cast:0.6,dead:0.6').split(',').map((v) => v.split(':'));
const el = Number(q.get('el') ?? 18) * (Math.PI / 180);
const W = innerWidth / views.length;
const H = innerHeight / ids.length;
const p = new THREE.Vector3();
ids.forEach((id, row) =>
  views.forEach(([state, rot, time], col) => {
    const m = new CompanionModel(id, q.has('icon'));
    const host = new THREE.Group();
    host.add(m.group);
    scene.add(host);
    const T = Number(time ?? 3.4);
    let cast = 9;
    for (let e = 0; e < T; e += 1 / 60) {
      if (state === 'run') host.position.z += 6.5 / 60;
      if (state === 'cast' && e > T - 0.32 && cast > 1) cast = 0;
      cast += 1 / 60;
      TIME.value += 1 / 60;
      m.update(host, { dt: 1 / 60, speed: state === 'run' ? 1 : 0, dead: state === 'dead' && e > 1, cast });
    }
    host.updateMatrixWorld(true);
    // Камера — на спутника (ауры и духи — на хозяина)
    const around = id === 'abyssaura' || (id === 'ancestors' && !q.has('icon'));
    if (around) p.copy(host.position).setY(id === 'ancestors' ? 1.35 : 0.6);
    else p.setFromMatrixPosition(m.group.matrixWorld).add(new THREE.Vector3(0, m.icon.c[1], 0));
    const a = Number(rot ?? 0.6);
    if (q.has('ly')) p.y = Number(q.get('ly'));
    const d = ((around ? 1.5 : m.icon.r) * 1.25) / Math.tan((14 * Math.PI) / 180) / Number(q.get('zoom') ?? 1);
    const cam = new THREE.PerspectiveCamera(28, W / H, 0.05, 200);
    cam.position.set(p.x + Math.sin(a) * Math.cos(el) * d, p.y + Math.sin(el) * d, p.z + Math.cos(a) * Math.cos(el) * d);
    cam.lookAt(p);
    ground.position.set(host.position.x, 0, host.position.z);
    sun.target.position.copy(host.position);
    sun.position.copy(host.position).add(new THREE.Vector3(4, 8, 6));
    scene.updateMatrixWorld(true);
    renderer.setViewport(col * W, innerHeight - (row + 1) * H, W, H);
    renderer.setScissor(col * W, innerHeight - (row + 1) * H, W, H);
    renderer.render(scene, cam);
    scene.remove(host);
    m.dispose();
  }),
);
(window as unknown as { ready: boolean }).ready = true;
