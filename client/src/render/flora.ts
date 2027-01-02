import * as THREE from 'three';
import { memo } from './pace';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng, type Obstacle } from '@game/shared';
import { DETAIL } from './detail';
import { leafCards } from './rocks';
import { bushBeads, firBoughs, firCore, firTrunk, flowerGeo, grassBlades, tintToon } from './plants';
import { barkTex, birchTex, firBoughTex, foliageTex, grassTex, leafCardTex, normalFor, repeated, sandTex } from './textures';
import { instancedOutline, swayToon, toon } from './toon';

/** Растительность и луг: общие для острова, открытого мира, поселения и поля осады. */

export type PlantedTree = Pick<Obstacle, 'x' | 'z' | 'rot' | 'scale' | 'variant'> & { y?: number };

/** Детерминированный «шум» по координате вершины — швы геометрии не расходятся. */
function vhash(x: number, y: number, z: number): number {
  const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return h - Math.floor(h);
}

/**
 * Делает форму живой: смещает вершины шумом и запекает затенение в цвет вершин
 * (низ и глубина кроны темнее — дешёвая имитация ambient occlusion).
 */
function organic(geo: THREE.BufferGeometry, amp: number, ao: number, droop: boolean): THREE.BufferGeometry {
  const p = geo.attributes.position;
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const maxR = Math.max(bb.max.x, -bb.min.x, bb.max.z, -bb.min.z);
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    const n1 = vhash(x, y, z) - 0.5;
    const n2 = vhash(z + 3.1, x - 1.7, y + 0.3) - 0.5;
    const k = 1 + n1 * amp * 2.2;
    let ny = y + n2 * amp;
    if (droop) ny -= (r / maxR) * (r / maxR) * 0.25 * (0.6 + n2);
    p.setXYZ(i, x * k, ny, z * k);
    const hK = (y - bb.min.y) / Math.max(0.01, bb.max.y - bb.min.y);
    const out = Math.min(1, r / (maxR * 0.85));
    const shade = ao + (1 - ao) * Math.min(1, 0.35 + hK * 0.45 + out * 0.45) + n1 * 0.08;
    col[i * 3] = shade;
    col[i * 3 + 1] = shade;
    col[i * 3 + 2] = shade * 0.96;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Корневое расширение и неровная кора у основания ствола. */
function flare(geo: THREE.BufferGeometry, k: number): THREE.BufferGeometry {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const f = 1 + k * Math.max(0, 1 - y / 0.6) ** 2 * (0.7 + vhash(x, 0, z) * 0.6) + (vhash(x, y, z) - 0.5) * 0.12;
    p.setXYZ(i, x * f, y, z * f);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Формы деревьев — одни на все сцены: считаются по одной, поэтому посадка леса делится между кадрами. */
const treeForms = new Map<string, THREE.BufferGeometry>();
const form = (key: string, make: () => THREE.BufferGeometry) => memo(treeForms, `${key}|${DETAIL.level}`, make);

/** Лиственная крона — много неровных комков разного размера. */
function crownLumps(n: number, r: number, h: number, cy: number, seed: number): [number, number, number, number][] {
  const rr = new Rng(seed);
  const bl: [number, number, number, number][] = [[0, cy, 0, r * 0.75]];
  for (let i = 0; i < n; i++) {
    const a = rr.range(0, Math.PI * 2);
    const d = rr.range(0.35, 0.85) * r;
    bl.push([Math.cos(a) * d, cy + rr.range(-0.45, 0.6) * h, Math.sin(a) * d, r * rr.range(0.38, 0.6)]);
  }
  return bl;
}

function crownGeo(bl: [number, number, number, number][], amp: number, k: number): THREE.BufferGeometry {
  const g = organic(mergeGeometries(bl.map(([x, y, z, br]) => new THREE.IcosahedronGeometry(br, 1).translate(x, y, z)))!, amp, k, false);
  // Нормали — наполовину «облаком»: крона читается объёмом, но комки видны
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const v = new THREE.Vector3();
  const m = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i) - 2.8, p.getZ(i)).normalize();
    m.set(n.getX(i), n.getY(i), n.getZ(i)).lerp(v, 0.55).normalize();
    n.setXYZ(i, m.x, m.y, m.z);
  }
  return g;
}

/** Деревья острова, поселения и поля осады: хвойные (0), дубы (1) и берёзы (2) — по три отрисовки на вид. */
export function plantTrees(parent: THREE.Object3D, trees: PlantedTree[]): void {
  const byVar = [0, 1, 2].map((v) => trees.filter((t) => t.variant === v));
  const dummy = new THREE.Object3D();
  // Ель: на high/ultra — настоящие лапы мутовками (plants.ts), на low — ярусы конусов с рваными краями
  const lush = DETAIL.level >= 2;
  const pineFoliage = form('fir', () => (lush ? firCore() : organic(
    mergeGeometries(
      [0, 1, 2, 3, 4, 5].map((i) => new THREE.ConeGeometry(1.65 - i * 0.24, 1.25 - i * 0.05, 14, 2).translate(0, 1.55 + i * 0.5, 0).rotateY(i * 0.7)),
    )!,
    0.16,
    0.5,
    true,
  )));
  const oak = crownLumps(11, 1.6, 1.2, 2.75, 7);
  const birch = crownLumps(8, 1.15, 1.3, 3.05, 11);
  const oakFoliage = form('oak', () => crownGeo(oak, 0.12, 0.42));
  const birchFoliage = form('birch', () => crownGeo(birch, 0.1, 0.48));
  const cardsN = [0, 0, 150, 240][DETAIL.level];
  const oakCards = cardsN ? form('oakCards', () => leafCards(oak, cardsN, 0.86, 71)) : null;
  const birchCards = cardsN ? form('birchCards', () => leafCards(birch, Math.round(cardsN * 0.75), 0.66, 113)) : null;
  // Ствол с корневым расширением и парой сучьев в крону
  const trunkGeo = form('trunk', () => mergeGeometries([
    flare(new THREE.CylinderGeometry(0.17, 0.3, 2.2, 10, 4).translate(0, 1.1, 0), 0.45),
    new THREE.CylinderGeometry(0.05, 0.1, 1.1, 6).rotateZ(-0.8).translate(0.4, 2.0, 0),
    new THREE.CylinderGeometry(0.04, 0.09, 1.0, 6).rotateZ(0.9).rotateY(1.2).translate(-0.12, 2.15, -0.35),
  ])!);
  const birchTrunk = form('birchTrunk', () => mergeGeometries([
    flare(new THREE.CylinderGeometry(0.13, 0.2, 2.8, 10, 4).translate(0, 1.4, 0), 0.3),
    new THREE.CylinderGeometry(0.035, 0.07, 0.9, 6).rotateZ(-0.7).translate(0.3, 2.3, 0),
  ])!);
  const defs = [
    { trees: byVar[0], foliage: pineFoliage, cards: lush ? form('boughs', () => firBoughs()) : null, trunk: lush ? form('firTrunk', () => firTrunk()) : trunkGeo, fcol: lush ? [0x4a8a4c, 0x568f48, 0x41805a, 0x5f9448] : [0x2f6a40, 0x367447, 0x2c5e3a], tcol: 0x7a4a26 },
    { trees: byVar[1], foliage: oakFoliage, cards: oakCards, trunk: trunkGeo, fcol: [0x5a8e3a, 0x669a40, 0x508236, 0x7a9a40], tcol: 0x80522a },
    { trees: byVar[2], foliage: birchFoliage, cards: birchCards, trunk: birchTrunk, fcol: [0x8aa23c, 0xa0a03c, 0x78963a], tcol: 0xf2efe6 },
  ];
  const c = new THREE.Color();
  // Рисунки — заранее: остановка в середине посадки снимала бы уже поставленные деревья
  foliageTex();
  if (lush) {
    firBoughTex();
    leafCardTex();
  }
  if (byVar[2].length) birchTex();
  barkTex();
  for (const d of defs) {
    if (d.trees.length === 0) continue;
    const fir = d === defs[0];
    const fMat = swayToon(0xffffff, 0.035, { map: repeated(foliageTex(), 2, 2), vertexColors: true }, true);
    const foliage = new THREE.InstancedMesh(d.foliage, fMat, d.trees.length);
    const trunk = new THREE.InstancedMesh(d.trunk, toon(d.tcol, { map: d.tcol === 0xf2efe6 ? repeated(birchTex(), 1, 2) : barkTex() }), d.trees.length);
    d.trees.forEach((t, i) => {
      dummy.position.set(t.x, t.y ?? 0, t.z);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      foliage.setMatrixAt(i, dummy.matrix);
      trunk.setMatrixAt(i, dummy.matrix);
      foliage.setColorAt(i, c.set(d.fcol[i % d.fcol.length]));
    });
    foliage.castShadow = trunk.castShadow = true;
    foliage.receiveShadow = trunk.receiveShadow = true;
    if (d.cards) {
      const cMat = swayToon(0xffffff, 0.045, { map: fir ? firBoughTex() : leafCardTex(), alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true }, true);
      const cards = new THREE.InstancedMesh(d.cards, cMat, d.trees.length);
      for (let i = 0; i < d.trees.length; i++) {
        foliage.getMatrixAt(i, dummy.matrix);
        cards.setMatrixAt(i, dummy.matrix);
        // Листва на карточках чуть светлее и теплее комков — край кроны ловит солнце
        cards.setColorAt(i, c.set(d.fcol[i % d.fcol.length]).multiplyScalar(1.12));
      }
      cards.castShadow = DETAIL.level >= 3;
      cards.receiveShadow = true;
      parent.add(cards);
    }
    parent.add(foliage, trunk, instancedOutline(foliage, 0.05, 0.035, true), instancedOutline(trunk, 0.04));
  }
}

/** Пучок травы. */
export function grassTuft(): THREE.BufferGeometry {
  if (DETAIL.level >= 2) return grassBlades();
  // Пучок тонких изогнутых травинок: тёмные у земли, светлые на концах
  const blades: THREE.BufferGeometry[] = [];
  const bladesN = 7;
  for (let i = 0; i < bladesN; i++) {
    const a = i * 2.4;
    const h = 0.32 + ((i * 37) % 10) * 0.025;
    const tilt = 0.15 + ((i * 53) % 7) * 0.05;
    blades.push(new THREE.ConeGeometry(0.028, h, 3, 1, true).translate(0, h / 2, 0).rotateZ(tilt).rotateY(a).translate(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05));
  }
  const tuft = mergeGeometries(blades)!;
  {
    const p = tuft.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const k = 0.45 + 0.6 * Math.min(1, p.getY(i) / 0.45);
      col[i * 3] = col[i * 3 + 1] = k;
      col[i * 3 + 2] = k * 0.9;
    }
    tuft.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  return tuft;
}

/** Цвета травинок: на high/ultra светлее — у плоских травинок тон луга, а не тёмной хвои. */
export const GRASS_COL = () => (DETAIL.level >= 2 ? [0x65943e, 0x739f45, 0x80a84c, 0x5a8a38] : [0x557f3a, 0x648c44, 0x76994e, 0x4a7535]);

export const grassMat = () => swayToon(0xffffff, 0.25, { vertexColors: true, side: THREE.DoubleSide });

/** Земля: цвет — в вершинах, атрибут detail — трава (1) или песок и грунт (0). */
export function groundMat(): THREE.MeshStandardMaterial {
  // Трава и песок смешиваются по атрибуту detail; песок рисуем сразу, а не при сборке шейдера
  sandTex();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: grassTex(), roughness: 0.95, metalness: 0, envMapIntensity: 0.6, normalMap: normalFor(grassTex(), 2.2), normalScale: new THREE.Vector2(0.6, 0.6) });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.sandMap = { value: sandTex() };
    sh.vertexShader = 'attribute float detail;\nvarying float vDetail;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDetail = detail;');
    sh.fragmentShader =
      'uniform sampler2D sandMap;\nvarying float vDetail;\n' +
      sh.fragmentShader.replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          float gTex = texture2D(map, vMapUv).r;
          float sTex = texture2D(sandMap, vMapUv * 1.6).r;
          // Крупные пятна поверх мелкого узора: повтор плитки не виден, луг живой и вдали
          float macro = texture2D(map, vMapUv * 0.137 + vec2(0.31, 0.17)).r * 0.6 + texture2D(sandMap, vMapUv * 0.061).r * 0.4;
          diffuseColor.rgb *= mix(sTex, gTex, vDetail) * mix(0.84, 1.12, smoothstep(0.55, 0.95, macro));
        #endif`,
      );
  };
  mat.customProgramCacheKey = () => 'ground';
  return mat;
}

/** Кустик или цветок: место, поворот, наклон, размер и цвет. */
export interface Sprout {
  x: number;
  z: number;
  rot: number;
  scale: number;
  color: number;
  tx?: number;
  tz?: number;
  berries?: boolean;
}

/** Цветы: стебель, головка своего цвета и жёлтая серединка. */
export function plantFlowers(parent: THREE.Object3D, list: Sprout[]): void {
  if (!list.length) return;
  if (DETAIL.level >= 2) {
    // Вид цветка — по цвету: белые и жёлтые — ромашки, красные и рыжие — маки, синие и лиловые — люпины
    const kindOf = (hex: number) => {
      const h = { h: 0, s: 0, l: 0 };
      new THREE.Color(hex).getHSL(h);
      return h.s < 0.25 || (h.h > 0.11 && h.h < 0.2) ? 0 : h.h > 0.5 && h.h < 0.9 ? 2 : 1;
    };
    const o = new THREE.Object3D(), c = new THREE.Color();
    for (const kind of [0, 1, 2] as const) {
      const own = list.filter((f) => kindOf(f.color) === kind);
      if (!own.length) continue;
      const m = new THREE.InstancedMesh(flowerGeo(kind), tintToon(0.12), own.length);
      own.forEach((f, i) => {
        o.position.set(f.x, 0, f.z);
        o.rotation.set(f.tx ?? 0, f.rot, f.tz ?? 0);
        o.scale.setScalar(f.scale * 1.12);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
        // Соседи чуть разнятся тоном — поляна не выглядит отштампованной
        m.setColorAt(i, c.set(f.color).offsetHSL(((i * 37) % 9 - 4) * 0.005, 0, ((i * 53) % 7 - 3) * 0.018));
      });
      m.receiveShadow = true;
      parent.add(m);
    }
    return;
  }
  const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.015, 0.02, 0.35, 4).translate(0, 0.17, 0), toon(0x4f9a3a), list.length);
  const heads = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.065, 1).translate(0, 0.37, 0), toon(0xffffff), list.length);
  const centers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.028, 6, 4).translate(0, 0.4, 0.03), toon(0xffd54a), list.length);
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  list.forEach((f, i) => {
    o.position.set(f.x, 0, f.z);
    o.rotation.set(f.tx ?? 0, f.rot, f.tz ?? 0);
    o.scale.setScalar(f.scale);
    o.updateMatrix();
    for (const m of [stems, heads, centers]) m.setMatrixAt(i, o.matrix);
    heads.setColorAt(i, c.set(f.color));
  });
  parent.add(stems, heads, centers);
}

/** Кусты: пять комков листвы, на high/ultra — листовые карточки по поверхности, ягоды или соцветия; пропорции у каждого свои. */
export function plantBushes(parent: THREE.Object3D, list: Sprout[]): void {
  if (!list.length) return;
  const lush = DETAIL.level >= 2;
  const bl: [number, number, number, number][] = lush
    ? [[0, 0.42, 0, 0.52], [0.46, 0.32, 0.12, 0.4], [-0.42, 0.34, -0.1, 0.42], [0.1, 0.3, 0.42, 0.36], [-0.1, 0.34, -0.4, 0.38], [0.14, 0.72, -0.04, 0.32]]
    : [[0, 0.45, 0, 0.6], [0.5, 0.35, 0.1, 0.45], [-0.45, 0.32, -0.1, 0.42]];
  const geo = mergeGeometries(bl.map(([x, y, z, r]) => new THREE.IcosahedronGeometry(r * (lush ? 0.94 : 1), 1).translate(x, y, z)))!;
  if (lush) organic(geo, 0.08, 0.4, false);
  const n = list.length;
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  const at = (f: Sprout) => {
    o.position.set(f.x, 0, f.z);
    o.rotation.set(0, f.rot, 0);
    // Свои пропорции: по повороту, чтобы карта оставалась той же
    const u = Math.sin(f.rot * 7.3), v = Math.sin(f.rot * 4.1 + 1);
    o.scale.set(f.scale * (1 + 0.16 * u), f.scale * (1 + 0.18 * v), f.scale * (1 - 0.1 * u));
    o.updateMatrix();
    return o.matrix;
  };
  const bushes = new THREE.InstancedMesh(geo, swayToon(0xffffff, 0.04, { map: repeated(foliageTex(), 1.5, 1.5), vertexColors: lush }), n);
  bushes.castShadow = true;
  bushes.receiveShadow = true;
  list.forEach((f, i) => {
    bushes.setMatrixAt(i, at(f));
    bushes.setColorAt(i, c.set(f.color).multiplyScalar(lush ? 1.5 : 1));
  });
  parent.add(bushes);
  const red = list.filter((f) => f.berries);
  if (!lush) {
    if (!red.length) return;
    const berries = new THREE.InstancedMesh(
      mergeGeometries([[0.3, 0.7, 0.4], [-0.2, 0.8, 0.45], [0.55, 0.45, 0.35]].map(([x, y, z]) => new THREE.SphereGeometry(0.07, 6, 4).translate(x, y, z)))!,
      toon(0xe0303a),
      red.length,
    );
    red.forEach((f, i) => berries.setMatrixAt(i, at(f)));
    parent.add(berries);
    return;
  }
  // С ягодами — красные гроздья, без ягод каждый второй цветёт: белым, розовым, лиловым
  const bloom = list.filter((f) => !f.berries && Math.sin(f.rot * 9.7) > -0.1);
  for (const [own, berry] of [[red, true], [bloom, false]] as const) {
    if (!own.length) continue;
    const m = new THREE.InstancedMesh(bushBeads(bl, berry), tintToon(0.05), own.length);
    own.forEach((f, i) => {
      m.setMatrixAt(i, at(f));
      m.setColorAt(i, c.set(berry ? 0xd23440 : [0xfaf2ec, 0xf0a8c0, 0xc8a0e6][Math.floor(f.rot * 10) % 3]));
    });
    parent.add(m);
  }
  const cards = new THREE.InstancedMesh(
    leafCards(bl, DETAIL.level >= 3 ? 110 : 70, 0.42, 57),
    swayToon(0xffffff, 0.05, { map: leafCardTex(), alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true }),
    n,
  );
  list.forEach((f, i) => {
    cards.setMatrixAt(i, at(f));
    cards.setColorAt(i, c.set(f.color).offsetHSL(-0.02, 0.02, 0.0).multiplyScalar(2.1));
  });
  cards.receiveShadow = true;
  parent.add(cards);
}

/** Трава пучками в цвет луга. */
export function plantGrass(parent: THREE.Object3D, spots: { x: number; z: number; k?: number }[], seed: number): void {
  if (!spots.length) return;
  const r = new Rng(seed);
  const grass = new THREE.InstancedMesh(grassTuft(), grassMat(), spots.length);
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  spots.forEach((g, i) => {
    o.position.set(g.x, 0, g.z);
    o.rotation.set(0, r.range(0, 6.28), 0);
    o.scale.setScalar(r.range(0.7, 1.3) * (g.k ?? 1));
    o.updateMatrix();
    grass.setMatrixAt(i, o.matrix);
    grass.setColorAt(i, c.set(r.pick(GRASS_COL())));
  });
  grass.receiveShadow = true;
  parent.add(grass);
}
