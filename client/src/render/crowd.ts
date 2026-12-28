/**
 * Зрители арены: один сидящий на ступени человечек с лицом, причёской, руками и ногами, повторённый сотни раз одной отрисовкой.
 * Рубаха, кожа и волосы у каждого свои, причёска или шляпа — по номеру; самые горячие машут вымпелами. Всё движение — в шейдере.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DETAIL } from './detail';
import { natural } from './toon';

export interface Fan {
  x: number;
  y: number;
  z: number;
  rot: number;
  ph: number;
  /** Темперамент: как охотно вскакивает и машет. */
  zeal: number;
  scale: number;
}

export interface CrowdMood {
  t: { value: number };
  ex: { value: number };
}

type P3 = [number, number, number];
/** Чем красится деталь: рубаха, кожа, волосы, тёмное (глаза, рот, башмаки), штаны, цвет вымпела. */
const SHIRT = 0, SKIN = 1, HAIR = 2, DARK = 3, LEGS = 4, FLAG = 5;
/** Когда деталь видна: всегда, волосы, длинные волосы, шляпа, вымпел. */
const ALWAYS = 0, LOCKS = 1, LONG = 2, HAT = 3, PENNANT = 4;

const _y = new THREE.Vector3(0, 1, 0);

/** Человечек: сидит на краю ступени, ладони на коленях; +z — к арене, y = 0 — сиденье. */
function fanGeo(): THREE.BufferGeometry {
  const lv = DETAIL.level;
  const rad = lv === 1 ? 5 : 7;
  const parts: THREE.BufferGeometry[] = [];
  const put = (g: THREE.BufferGeometry, kind: number, wear = ALWAYS, arm = 0) => {
    g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([kind, wear, arm], i * 3);
    g.setAttribute('look', new THREE.BufferAttribute(a, 3));
    parts.push(g);
  };
  /** Рука, нога, древко: конус от точки к точке. */
  const limb = (a: P3, b: P3, r0: number, r1: number, seg = 5) => {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const g = new THREE.CylinderGeometry(r1, r0, d.length(), seg, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_y, d.normalize()));
    return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  };
  const ball = (p: P3, s: P3, w = 5, h = 3) => new THREE.SphereGeometry(1, w, h).scale(...s).translate(...p);
  const lathe = (prof: [number, number][], n = rad) => new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), n);

  // Туловище: пояс, грудь, плечи, шея
  put(lathe([[0.17, 0], [0.185, 0.1], [0.19, 0.36], [0.2, 0.47], [0.15, 0.56], [0.06, 0.6]], rad).scale(1, 1, 0.74), SHIRT);
  put(lathe([[0.065, 0.56], [0.06, 0.68]], 5), SKIN);
  // Голова с носом, глазами и ртом
  put(new THREE.SphereGeometry(1, rad, 5).scale(0.125, 0.145, 0.13).translate(0, 0.78, 0.01), SKIN);
  if (lv > 1) {
    put(new THREE.ConeGeometry(0.026, 0.06, 4).rotateX(-0.35).translate(0, 0.772, 0.142), SKIN);
    for (const s of [-1, 1]) {
      put(new THREE.CircleGeometry(0.019, 5).scale(0.85, 1.15, 1).rotateY(s * 0.4).translate(s * 0.05, 0.802, 0.136), DARK);
      put(ball([s * 0.128, 0.775, 0.005], [0.018, 0.034, 0.026], 4, 2), SKIN);
    }
    put(new THREE.CircleGeometry(0.026, 6).scale(1, 0.55, 1).rotateX(0.35).translate(0, 0.713, 0.129), DARK);
  }
  // Волосы шапкой, длинные волосы, соломенная шляпа
  put(new THREE.SphereGeometry(1, rad, 3, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.152, 0.168, 0.162).rotateX(-0.42).translate(0, 0.795, -0.008), HAIR, LOCKS);
  put(new THREE.CylinderGeometry(0.135, 0.15, 0.2, rad, 1, true, Math.PI * 0.42, Math.PI * 1.16).translate(0, 0.7, -0.015), HAIR, LONG);
  put(lathe([[0.27, 0], [0.15, 0.025], [0.125, 0.13], [0, 0.155]], rad).rotateX(-0.12).translate(0, 0.84, 0), HAIR, HAT);
  if (lv > 1) put(lathe([[0.148, 0.028], [0.143, 0.06]], rad).scale(1.03, 1, 1.03).rotateX(-0.12).translate(0, 0.84, 0), DARK, HAT);
  for (const s of [-1, 1]) {
    // Рукав до локтя, предплечье и кисть на колене
    const sh: P3 = [s * 0.185, 0.5, 0], el: P3 = [s * 0.255, 0.31, 0.02], ha: P3 = [s * 0.15, 0.19, 0.21];
    put(limb(sh, el, 0.066, 0.06, 4), SHIRT, ALWAYS, 1);
    put(limb(el, ha, 0.046, 0.036, 4), SKIN, ALWAYS, 1);
    put(ball(ha, [0.048, 0.045, 0.054], 4, 2), SKIN, ALWAYS, 1);
    if (lv > 1) put(ball(sh, [0.075, 0.07, 0.07], 4, 3), SHIRT, ALWAYS, 1);
    // Бедро вперёд, голень через край ступени, башмак
    put(limb([s * 0.09, 0.07, 0.02], [s * 0.11, 0.09, 0.25], 0.088, 0.075), LEGS);
    put(limb([s * 0.11, 0.11, 0.25], [s * 0.12, -0.27, 0.27], 0.072, 0.052), LEGS);
    put(ball([s * 0.11, 0.095, 0.25], [0.077, 0.074, 0.08], 5, 3), LEGS);
    if (lv > 1) put(ball([s * 0.125, -0.28, 0.31], [0.052, 0.045, 0.09], 4, 3), DARK);
  }
  // Вымпел в правой руке: виден только у самых горячих
  put(limb([0.15, 0.19, 0.2], [0.17, 0.13, 0.62], 0.011, 0.008, 3), DARK, PENNANT, 1);
  const flag = new THREE.BufferGeometry();
  const tri = [0.162, 0.155, 0.44, 0.17, 0.13, 0.62, 0.42, 0.13, 0.54];
  flag.setAttribute('position', new THREE.Float32BufferAttribute([...tri, ...tri.slice(0, 3), ...tri.slice(6), ...tri.slice(3, 6)], 3));
  flag.setAttribute('uv', new THREE.Float32BufferAttribute(12, 2));
  flag.setIndex([0, 1, 2, 3, 4, 5]);
  flag.computeVertexNormals();
  put(flag, FLAG, PENNANT, 1);
  const out = mergeGeometries(parts)!;
  for (const g of parts) g.dispose();
  return out;
}

/** Материал зрителя: вскакивает (сильнее — самые горячие), машет руками, в покое покачивается и изредка машет — всё в вершинном шейдере. */
function fanMat(mood: CrowdMood): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, envMapIntensity: 0.55 });
  // В проход затенения (AO) не идёт: там толпа стояла бы неподвижно
  m.userData.noAO = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.crowdT = mood.t;
    sh.uniforms.crowdEx = mood.ex;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 look;
        attribute vec3 mood;
        attribute vec3 skinTone;
        attribute vec3 hairTone;
        uniform float crowdT;
        uniform float crowdEx;
        vec3 crowdTurn(vec3 v) {
          if (look.z > 0.5) {
            float hot = min(1.0, crowdEx * (0.5 + mood.y));
            float idle = mood.y > 0.75 ? max(0.0, sin(crowdT * 0.7 + mood.x * 3.0)) : 0.0;
            float up = max(hot, idle * 0.8);
            float an = -up * (2.05 + sin(crowdT * 9.0 + mood.x) * 0.35);
            // Поднятые руки расходятся в стороны и выпрямляются, а не ложатся на голову
            float far = length(v.yz);
            v = vec3(v.x + sign(v.x) * up * far * 0.6, v.yz * (1.0 + 0.3 * up));
            v = vec3(v.x, v.y * cos(an) - v.z * sin(an), v.y * sin(an) + v.z * cos(an));
          }
          float sw = sin(crowdT * 1.3 + mood.x) * 0.05;
          return vec3(v.x * cos(sw) + v.z * sin(sw), v.y, v.z * cos(sw) - v.x * sin(sw));
        }`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        if (look.x > 4.5) vColor.xyz = fract(mood.x * 0.37) > 0.5 ? vec3(0.62, 0.42, 0.07) : vec3(0.45, 0.05, 0.05);
        else if (look.x > 3.5) vColor.xyz = mix(vColor.zyx * 0.5, vec3(0.13, 0.085, 0.05), 0.65);
        else if (look.x > 2.5) vColor.xyz = vec3(0.035, 0.022, 0.016);
        else if (look.x > 1.5) vColor.xyz = hairTone;
        else if (look.x > 0.5) vColor.xyz = skinTone;`,
      )
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = crowdTurn(objectNormal);')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.y -= look.z * 0.5;
        transformed = crowdTurn(transformed);
        transformed.y += look.z * 0.5 + max(0.0, sin(crowdT * (5.5 + mood.y * 3.0) + mood.x)) * (0.03 + min(1.0, crowdEx * (0.5 + mood.y)) * 0.32) / length(instanceMatrix[1].xyz);
        // mood.z: 0 — стрижка, 1 — длинные волосы, 2 — шляпа, 3 — лысина
        bool worn = look.y < 0.5 || (look.y < 1.5 ? mood.z < 1.5 : look.y < 2.5 ? abs(mood.z - 1.0) < 0.5 : look.y < 3.5 ? abs(mood.z - 2.0) < 0.5 : mood.y > 0.86);
        if (!worn) transformed = vec3(0.0, 0.3, 0.0);`,
      );
  };
  m.customProgramCacheKey = () => 'crowd2';
  return m;
}

const SHIRTS = [0x8a3a30, 0x3a5070, 0x4a6a3a, 0xa08a4a, 0x5a4a6a, 0x9a6a3a, 0xc8c0b0, 0x6a4a30, 0xb4583a, 0x3a6a68, 0x7a3a4a, 0xd8c8a0];
const SKINS = [0xf0c8a0, 0xdfa983, 0xc89470, 0x9a6a48, 0x6a4830];
const HAIRS = [0x2a1a10, 0x4a2a18, 0x8a5a2a, 0xc8a058, 0x1a1414, 0xa8a8a8, 0x7a3418, 0xe0d8c8];

/** Толпа на местах: одна отрисовка. */
export function crowdMesh(fans: Fan[], mood: CrowdMood, rng: () => number): THREE.InstancedMesh {
  const n = fans.length;
  const geo = fanGeo();
  const mesh = new THREE.InstancedMesh(geo, fanMat(mood), n);
  const skin = new Float32Array(n * 3), hair = new Float32Array(n * 3), md = new Float32Array(n * 3);
  const c = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3();
  const pick = (list: number[]) => c.set(list[(rng() * list.length) | 0]);
  fans.forEach((f, i) => {
    mesh.setMatrixAt(i, m.compose(at.set(f.x, f.y, f.z), q.setFromAxisAngle(_y, f.rot), size.set(1, 0.94 + rng() * 0.12, 1).multiplyScalar(f.scale)));
    mesh.setColorAt(i, natural(pick(SHIRTS)).multiplyScalar(0.85 + rng() * 0.3));
    pick(SKINS).toArray(skin, i * 3);
    const style = rng();
    const kind = style < 0.5 ? 0 : style < 0.75 ? 1 : style < 0.92 ? 2 : 3;
    // Шляпы — солома и войлок
    (kind === 2 ? natural(pick([0xc8a860, 0xb89048, 0x6a4a30, 0x7a3a30, 0x4a5a4a])) : pick(HAIRS)).toArray(hair, i * 3);
    md.set([f.ph, f.zeal, kind], i * 3);
  });
  geo.setAttribute('skinTone', new THREE.InstancedBufferAttribute(skin, 3));
  geo.setAttribute('hairTone', new THREE.InstancedBufferAttribute(hair, 3));
  geo.setAttribute('mood', new THREE.InstancedBufferAttribute(md, 3));
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}
