// Щиты воина: столбцы — оружие (меч, топор, молот, копьё, кистень), строки — редкость. ?ry= — поворот, ?tpl= / ?r= — один вид крупно.
import * as THREE from 'three';
import type { Rarity } from '@game/shared';
import { buildWarShield } from '../src/render/shields';
import { DETAIL } from '../src/render/detail';
import { makeEnvironment } from '../src/render/env';

const q = new URLSearchParams(location.search);
DETAIL.level = +(q.get('lv') ?? 3);
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8a94a0);
scene.environment = makeEnvironment(renderer, '#5a6a8a', '#e8e0d0', '#5a4a3a', 'rgba(255,250,235,1)');
scene.add(new THREE.HemisphereLight(0xfff4e8, 0x5a4a3a, 0.8));
const key = new THREE.DirectionalLight(0xfff0dc, 3);
key.position.set(2, 3, 4);
scene.add(key);
const W = q.get('tpl')?.split(',') ?? ['sword', 'axe', 'hammer', 'spear', 'flail'];
const R = (q.get('r')?.split(',') ?? ['common', 'rare', 'epic', 'legendary', 'relic']) as Rarity[];
const [dx, dy] = [1.05, 1.3];
W.forEach((w, i) =>
  R.forEach((r, j) => {
    const g = new THREE.Group();
    buildWarShield(g, w, r, { parts: [], glow: [], spin: [] });
    let tris = 0;
    g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) tris += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3; });
    console.log(w, r, 'треугольников', Math.round(tris));
    g.position.set((i - (W.length - 1) / 2) * dx, ((R.length - 1) / 2 - j) * dy + 0.08, 0);
    g.rotation.set(+(q.get('rx') ?? 0.1), +(q.get('ry') ?? 0.35), 0);
    scene.add(g);
  }),
);
const H = Math.max(R.length * dy, (W.length * dx * innerHeight) / innerWidth);
const cam = new THREE.OrthographicCamera((-H / 2) * (innerWidth / innerHeight), (H / 2) * (innerWidth / innerHeight), H / 2, -H / 2, 0.1, 50);
cam.position.z = 10;
renderer.render(scene, cam);
