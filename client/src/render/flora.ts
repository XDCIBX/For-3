import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng, type Obstacle } from '@game/shared';
import { DETAIL } from './detail';
import { leafCards } from './rocks';
import { barkTex, foliageTex, grassTex, leafCardTex, normalFor, repeated, sandTex } from './textures';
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

/** Деревья острова, поселения и поля осады: хвойные (0), дубы (1) и берёзы (2) — по три отрисовки на вид. */
export function plantTrees(parent: THREE.Object3D, trees: PlantedTree[]): void {
  const byVar = [0, 1, 2].map((v) => trees.filter((t) => t.variant === v));
  const dummy = new THREE.Object3D();
  // Хвоя ярусами с рваными, чуть провисшими краями
  const pineFoliage = organic(
    mergeGeometries(
      [0, 1, 2, 3, 4, 5].map((i) => new THREE.ConeGeometry(1.65 - i * 0.24, 1.25 - i * 0.05, 14, 2).translate(0, 1.55 + i * 0.5, 0).rotateY(i * 0.7)),
    )!,
    0.16,
    0.5,
    true,
  );
  // Лиственные кроны — много неровных комков разного размера
  const balls: Record<number, [number, number, number, number][]> = {};
  const lumps = (n: number, r: number, h: number, cy: number, seed: number) => {
    const rr = new Rng(seed);
    const bl: [number, number, number, number][] = [[0, cy, 0, r * 0.75]];
    for (let i = 0; i < n; i++) {
      const a = rr.range(0, Math.PI * 2);
      const d = rr.range(0.35, 0.85) * r;
      bl.push([Math.cos(a) * d, cy + rr.range(-0.45, 0.6) * h, Math.sin(a) * d, r * rr.range(0.38, 0.6)]);
    }
    balls[seed] = bl;
    return mergeGeometries(bl.map(([x, y, z, br]) => new THREE.IcosahedronGeometry(br, 1).translate(x, y, z)))!;
  };
  const oakFoliage = organic(lumps(11, 1.6, 1.2, 2.75, 7), 0.12, 0.42, false);
  const birchFoliage = organic(lumps(8, 1.15, 1.3, 3.05, 11), 0.1, 0.48, false);
  const cardsN = [0, 0, 70, 110][DETAIL.level];
  const oakCards = cardsN ? leafCards(balls[7], cardsN, 1.0, 71) : null;
  const birchCards = cardsN ? leafCards(balls[11], Math.round(cardsN * 0.7), 0.8, 113) : null;
  // Нормали — наполовину «облаком»: крона читается объёмом, но комки видны
  for (const g of [oakFoliage, birchFoliage]) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const v = new THREE.Vector3();
    const m = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.set(p.getX(i), p.getY(i) - 2.8, p.getZ(i)).normalize();
      m.set(n.getX(i), n.getY(i), n.getZ(i)).lerp(v, 0.55).normalize();
      n.setXYZ(i, m.x, m.y, m.z);
    }
  }
  // Ствол с корневым расширением и парой сучьев в крону
  const trunkGeo = mergeGeometries([
    flare(new THREE.CylinderGeometry(0.17, 0.3, 2.2, 10, 4).translate(0, 1.1, 0), 0.45),
    new THREE.CylinderGeometry(0.05, 0.1, 1.1, 6).rotateZ(-0.8).translate(0.4, 2.0, 0),
    new THREE.CylinderGeometry(0.04, 0.09, 1.0, 6).rotateZ(0.9).rotateY(1.2).translate(-0.12, 2.15, -0.35),
  ])!;
  const birchTrunk = mergeGeometries([
    flare(new THREE.CylinderGeometry(0.13, 0.2, 2.8, 10, 4).translate(0, 1.4, 0), 0.3),
    new THREE.CylinderGeometry(0.035, 0.07, 0.9, 6).rotateZ(-0.7).translate(0.3, 2.3, 0),
  ])!;
  const defs = [
    { trees: byVar[0], foliage: pineFoliage, cards: null as THREE.BufferGeometry | null, trunk: trunkGeo, fcol: [0x2f6a40, 0x367447, 0x2c5e3a], tcol: 0x7a4a26 },
    { trees: byVar[1], foliage: oakFoliage, cards: oakCards, trunk: trunkGeo, fcol: [0x4a7a35, 0x568a3c, 0x3f6c30, 0x6a8a3c], tcol: 0x80522a },
    { trees: byVar[2], foliage: birchFoliage, cards: birchCards, trunk: birchTrunk, fcol: [0x7a9038, 0x8f923a, 0x6a8636], tcol: 0xf2efe6 },
  ];
  const c = new THREE.Color();
  for (const d of defs) {
    if (d.trees.length === 0) continue;
    const fMat = swayToon(0xffffff, 0.035, { map: repeated(foliageTex(), 2, 2), vertexColors: true }, true);
    const foliage = new THREE.InstancedMesh(d.foliage, fMat, d.trees.length);
    const trunk = new THREE.InstancedMesh(d.trunk, toon(d.tcol, { map: barkTex() }), d.trees.length);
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
      const cMat = swayToon(0xffffff, 0.045, { map: leafCardTex(), alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true }, true);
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
    if (d.tcol === 0xf2efe6) {
      // Тёмные полоски берёзы
      const stripes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.06, 0.42), toon(0x2a2420), d.trees.length * 3);
      let k = 0;
      d.trees.forEach((t) => {
        for (let j = 0; j < 3; j++) {
          dummy.position.set(t.x, (t.y ?? 0) + (0.5 + j * 0.65) * t.scale, t.z);
          dummy.rotation.set(0, t.rot + j, 0);
          dummy.scale.set(t.scale * 0.95, t.scale, t.scale * 0.2);
          dummy.updateMatrix();
          stripes.setMatrixAt(k++, dummy.matrix);
        }
      });
      parent.add(stripes);
    }
  }
}

/** Пучок травы. */
export function grassTuft(): THREE.BufferGeometry {
  // Пучок тонких изогнутых травинок: тёмные у земли, светлые на концах
  const blades: THREE.BufferGeometry[] = [];
  const bladesN = [0, 7, 8, 10][DETAIL.level];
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

export const grassMat = () => swayToon(0xffffff, 0.25, { vertexColors: true, side: THREE.DoubleSide });

/** Земля: цвет — в вершинах, атрибут detail — трава (1) или песок и грунт (0). */
export function groundMat(): THREE.MeshStandardMaterial {
  // Трава и песок смешиваются по атрибуту detail
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: grassTex(), roughness: 0.95, metalness: 0, envMapIntensity: 0.6, normalMap: normalFor(grassTex(), 3), normalScale: new THREE.Vector2(0.7, 0.7) });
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

/** Кусты: три кома листвы, на high/ultra — листовые карточки по поверхности (рваный лиственный край вместо гладкого шара). */
export function plantBushes(parent: THREE.Object3D, list: Sprout[]): void {
  if (!list.length) return;
  const geo = mergeGeometries([
    new THREE.IcosahedronGeometry(0.6, 1).translate(0, 0.45, 0),
    new THREE.IcosahedronGeometry(0.45, 1).translate(0.5, 0.35, 0.1),
    new THREE.IcosahedronGeometry(0.42, 1).translate(-0.45, 0.32, -0.1),
  ])!;
  const n = list.length;
  const o = new THREE.Object3D();
  const c = new THREE.Color();
  const at = (f: Sprout) => {
    o.position.set(f.x, 0, f.z);
    o.rotation.set(0, f.rot, 0);
    o.scale.setScalar(f.scale);
    o.updateMatrix();
    return o.matrix;
  };
  const bushes = new THREE.InstancedMesh(geo, swayToon(0xffffff, 0.04, { map: repeated(foliageTex(), 1.5, 1.5) }), n);
  bushes.castShadow = true;
  list.forEach((f, i) => {
    bushes.setMatrixAt(i, at(f));
    bushes.setColorAt(i, c.set(f.color));
  });
  parent.add(bushes);
  const red = list.filter((f) => f.berries);
  if (red.length) {
    const berries = new THREE.InstancedMesh(
      mergeGeometries([
        new THREE.SphereGeometry(0.07, 6, 4).translate(0.3, 0.7, 0.4),
        new THREE.SphereGeometry(0.07, 6, 4).translate(-0.2, 0.8, 0.45),
        new THREE.SphereGeometry(0.07, 6, 4).translate(0.55, 0.45, 0.35),
      ])!,
      toon(0xe0303a),
      red.length,
    );
    red.forEach((f, i) => berries.setMatrixAt(i, at(f)));
    parent.add(berries);
  }
  if (DETAIL.level < 2) return;
  const bl: [number, number, number, number][] = [[0, 0.45, 0, 0.6], [0.5, 0.35, 0.1, 0.45], [-0.45, 0.32, -0.1, 0.42]];
  const cards = new THREE.InstancedMesh(
    leafCards(bl, DETAIL.level >= 3 ? 34 : 22, 0.5, 57),
    swayToon(0xffffff, 0.05, { map: leafCardTex(), alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true }),
    n,
  );
  list.forEach((f, i) => {
    cards.setMatrixAt(i, at(f));
    cards.setColorAt(i, c.set(f.color).multiplyScalar(1.15));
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
    grass.setColorAt(i, c.set(r.pick([0x557f3a, 0x648c44, 0x76994e, 0x4a7535])));
  });
  grass.receiveShadow = true;
  parent.add(grass);
}
