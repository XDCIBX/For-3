import * as THREE from 'three';
import type { BuildingId } from '@game/shared';
import { G, glow, part, toon, haloGlow } from './toon';
import { ashlarTex, boardTex, clothTex, leatherTex, metalTex, plasterTex, shingleTex, thatchTex, woodTex } from './textures';
import { fine } from './details';
import { Flame } from './fire';
import { IRON, LIGHT_STONE, TIMBER, chimney, doorPart, gableGeo, gableRoof, halfTimber, quoins, shadeHex, wbox, wcyl, windowPart, coneRoofGeo, archRing } from './architecture';
import { DARK_WOOD, GOLD, type Anim } from './soldiers';

/**
 * Дома поселения. Растут с уровнем:
 * 1 — бревенчатая изба под соломой; 2 — сруб на каменном цоколе под дранкой, труба;
 * 3 — фахверк на высоком цоколе, ставни, цветы, навес над дверью и фонарь;
 * 4 — второй этаж с выносом, пристройка; 5 — золото, флаг, фонари.
 * Храм и банк — каменные с рустовкой; у храма портик и колокольня, у банка колонны и сундуки.
 */

const ROOF: Record<string, number> = { forge: 0x5e5450, armory: 0x9a3a2a, temple: 0x3a62a8, bank: 0x2f7a4a };
const LOG = 0xa8743f;
const PLASTER = 0xf0e4c8;
const SHUTTER: Record<string, number> = { forge: 0x4a5a3a, armory: 0x8a2a22, temple: 0x2a4a8a, bank: 0x2a6a40 };

/** Бревенчатые стены сруба: бревна внахлёст, концы торчат на углах. Низ — y0. */
function logWalls(g: THREE.Group, w: number, h: number, d: number, y0: number) {
  const wood = woodTex();
  const r = 0.11;
  const rows = Math.ceil(h / (r * 1.8));
  // Заполнение между брёвнами (паз)
  g.add(part(wbox(w - 0.12, h, d - 0.12, 1.5), 0x6a4426, { pos: [0, y0 + h / 2, 0], map: wood, outline: false }));
  for (let i = 0; i < rows; i++) {
    const y = y0 + r + i * r * 1.8;
    const odd = i % 2;
    const col = i % 3 === 0 ? 0x9a6a3a : LOG;
    for (const s of [-1, 1]) {
      // Верхние брёвна — только если помещаются под скат, иначе торчат сквозь кровлю
      const ya = y + (odd ? r * 0.9 : 0), yb = y + (odd ? 0 : r * 0.9);
      if (ya < y0 + h - 0.24) g.add(part(G.cyl(r, r * 1.05, w + 0.34, 8), col, { pos: [0, ya, s * (d / 2 - 0.02)], rot: [0, 0, Math.PI / 2], map: wood, outline: false }));
      else g.add(part(G.cyl(r, r * 1.05, w - 0.1, 8), col, { pos: [0, ya, s * (d / 2 - 0.02)], rot: [0, 0, Math.PI / 2], map: wood, outline: false }));
      if (yb < y0 + h - 0.16) g.add(part(G.cyl(r, r * 1.05, d + 0.34, 8), col, { pos: [s * (w / 2 - 0.02), yb, 0], rot: [Math.PI / 2, 0, 0], map: wood, outline: false }));
    }
  }
}

/** Стены с фахверком на всех четырёх сторонах; проёмы (x0, x1) на фасаде не перекрываем балками. */
function timberedBox(g: THREE.Group, w: number, h: number, d: number, y0: number, frontSkip: [number, number][], color = PLASTER) {
  g.add(part(wbox(w, h, d, 1.6), color, { pos: [0, y0 + h / 2, 0], map: plasterTex() }));
  const faces: [number, number, number, number, [number, number][]][] = [
    [0, d / 2, 0, w, frontSkip],
    [0, -d / 2, Math.PI, w, []],
    [w / 2, 0, Math.PI / 2, d, [[-0.4, 0.4]]],
    [-w / 2, 0, -Math.PI / 2, d, [[-0.4, 0.4]]],
  ];
  for (const [x, z, ry, len, skip] of faces) {
    const t = halfTimber(len, h, skip);
    t.position.set(x, y0, z);
    t.rotation.y = ry;
    g.add(t);
  }
}

/** Окно на стене дома: сторона (0 — фасад +z, 1 — справа +x, 2 — сзади, 3 — слева), смещение вдоль стены. */
function wallWindow(g: THREE.Group, side: number, along: number, y: number, w: number, d: number, win: THREE.Group) {
  const ry = [0, Math.PI / 2, Math.PI, -Math.PI / 2][side];
  const nx = [0, 1, 0, -1][side];
  const nz = [1, 0, -1, 0][side];
  const tx = [1, 0, -1, 0][side];
  const tz = [0, -1, 0, 1][side];
  const off = (side % 2 === 0 ? d : w) / 2;
  win.position.set(nx * off + tx * along, y, nz * off + tz * along);
  win.rotation.y = ry;
  g.add(win);
}

/**
 * Односкатный навес: высокий край — у стены дома (x = 0, y = 0), скат вниз к +x на drop за run.
 * Ставится под свес основной крыши, поэтому крыши не пересекаются.
 */
function shedRoof(run: number, drop: number, len: number, color: number, edge = TIMBER): THREE.Group {
  const g = new THREE.Group();
  const slant = Math.hypot(run, drop) + 0.12;
  const ang = Math.atan2(drop, run);
  g.add(part(wbox(slant, 0.09, len, 1.3), color, { pos: [run / 2 + 0.04, -drop / 2 + 0.02, 0], rot: [0, 0, -ang], map: shingleTex() }));
  g.add(part(G.box(0.06, 0.13, len + 0.04), edge, { pos: [run + 0.08, -drop - 0.02, 0], map: woodTex(), outline: false }));
  g.add(part(G.box(0.1, 0.1, len + 0.04), edge, { pos: [0.02, 0.04, 0], map: woodTex(), outline: false }));
  return g;
}

/** Клин под односкатной крышей: прямоугольный треугольник (высокий край у x = 0), вытянутый по z на len. */
function wedgeGeo(run: number, drop: number, len: number, tile = 2): THREE.BufferGeometry {
  const sh = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(run, 0), new THREE.Vector2(0, drop)]);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false });
  geo.translate(0, 0, -len / 2);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile);
  geo.computeVertexNormals();
  return geo;
}

export function buildHouse(g: THREE.Group, b: BuildingId, lvl: number, a: Anim, color: number) {
  const wood = woodTex();
  const ash = ashlarTex();
  const temple = b === 'temple';
  const bank = b === 'bank';
  const stoneHouse = temple || bank;
  const w = (temple ? 3.0 : 2.4) + lvl * 0.28;
  const d = (temple ? 2.8 : 2.1) + lvl * 0.2;
  const twoFloor = !stoneHouse && lvl >= 4;
  const timbered = !stoneHouse && lvl >= 3;
  const h1 = stoneHouse ? 1.6 + lvl * 0.24 : 1.4 + Math.min(lvl, 3) * 0.12;
  const h2 = twoFloor ? 1.2 : 0;
  const jet = twoFloor ? 0.16 : 0;
  const y1 = stoneHouse || lvl >= 3 ? 0.45 : lvl === 2 ? 0.28 : 0.04;
  const stoneCol = temple ? 0xe6dfd0 : bank ? 0xbcb4a8 : 0xa09688;
  const gold = lvl >= 5 && stoneHouse;
  const shutter = SHUTTER[b] ?? 0x4a5a3a;

  // Цоколь
  if (y1 > 0.1) g.add(part(wbox(w + 0.3, y1, d + 0.3, 2), 0x857b72, { pos: [0, y1 / 2, 0], map: ash }));
  if (y1 > 0.1) g.add(part(wbox(w + 0.38, 0.07, d + 0.38, 2), 0x9a9088, { pos: [0, y1 - 0.02, 0], map: ash, outline: false }));

  // Первый этаж
  const door = { w: temple ? 0.8 : 0.64, h: Math.min(temple ? 1.45 : 1.08, h1 - 0.22) };
  if (stoneHouse) {
    g.add(part(wbox(w, h1, d, 2), stoneCol, { pos: [0, y1 + h1 / 2, 0], map: ash }));
    if (lvl >= 2) for (const sx of [-1, 1]) for (const sz of [-1, 1]) quoins(g, sx * (w / 2 + 0.02), sz * (d / 2 + 0.02), y1, h1, sx, sz, shadeHex(stoneCol, 1.06));
  } else if (twoFloor) {
    // Нижний этаж двухэтажного дома — камень
    g.add(part(wbox(w, h1, d, 2), stoneCol, { pos: [0, y1 + h1 / 2, 0], map: ash }));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) quoins(g, sx * (w / 2 + 0.02), sz * (d / 2 + 0.02), y1, h1, sx, sz, 0xb8afa2);
  } else if (timbered) timberedBox(g, w, h1, d, y1, [[-door.w / 2 - 0.1, door.w / 2 + 0.1]]);
  else logWalls(g, w, h1, d, y1);
  // Пояс карниза у каменных — под скатом, не сквозь кровлю
  if (stoneHouse) g.add(part(wbox(w + 0.16, 0.14, d + 0.16, 2), shadeHex(stoneCol, 0.92), { pos: [0, y1 + h1 - 0.14, 0], map: ash, outline: false }));

  // Второй этаж с выносом
  let top = y1 + h1;
  const W = w + jet * 2;
  const D = d + jet * 2;
  if (twoFloor) {
    g.add(part(wbox(W + 0.1, 0.16, D + 0.1, 1.5), TIMBER, { pos: [0, top + 0.08, 0], map: wood, outline: false }));
    if (fine()) for (let i = 0; i < 7; i++) g.add(part(G.box(0.1, 0.1, 0.12), TIMBER, { pos: [-W / 2 + 0.2 + (i * (W - 0.4)) / 6, top - 0.03, d / 2 + 0.06], outline: false }));
    top += 0.16;
    timberedBox(g, W, h2, D, top, []);
    top += h2;
  }

  // Крыша
  const thatch = lvl === 1 && !stoneHouse;
  const rise = W * (thatch ? 0.5 : stoneHouse ? 0.32 : 0.42) + 0.2;
  const roofCol = thatch ? 0xc8a04a : ROOF[b] ?? 0x8a3a2a;
  const gableCol = stoneHouse ? stoneCol : timbered || twoFloor ? PLASTER : 0x9a6a3a;
  g.add(part(gableGeo(W, rise, D - 0.02, stoneHouse ? 2 : 1.6), gableCol, { pos: [0, top, 0], map: stoneHouse ? ash : timbered || twoFloor ? plasterTex() : wood, outline: false }));
  if ((timbered || twoFloor) && fine()) {
    // Балки во фронтонах
    for (const z of [D / 2 + 0.02, -D / 2 - 0.02]) {
      g.add(part(G.box(0.1, rise * 0.85, 0.06), TIMBER, { pos: [0, top + rise * 0.42, z], map: wood, outline: false }));
      g.add(part(G.box(W * 0.55, 0.1, 0.06), TIMBER, { pos: [0, top + rise * 0.4, z], map: wood, outline: false }));
    }
  }
  const roof = gableRoof(W, rise, D, {
    color: roofCol,
    map: thatch ? thatchTex() : shingleTex(),
    ov: thatch ? 0.38 : 0.3,
    thick: thatch ? 0.2 : 0.1,
    tile: thatch ? 1.6 : 1.3,
    edge: thatch ? undefined : gold ? GOLD : TIMBER,
    round: thatch,
  });
  roof.position.y = top;
  g.add(roof);
  const ridge = top + rise;

  // Дверь и ступени
  const dp = doorPart({ w: door.w, h: door.h, leaf: temple ? 0x6a3a1c : 0x5a3418, frame: TIMBER, stone: stoneHouse || twoFloor ? shadeHex(stoneCol, 0.9) : undefined, arch: temple || (bank && lvl >= 3), awning: timbered && !twoFloor ? roofCol : undefined, lamp: lvl >= 3 });
  dp.position.set(0, y1, d / 2 + 0.01);
  g.add(dp);
  const steps = Math.round(y1 / 0.15);
  for (let i = 0; i < steps; i++) {
    const sh = (y1 * (i + 1)) / steps;
    g.add(part(wbox(door.w + 0.6 + (steps - i) * 0.1, sh, 0.3, 1), 0x8f857c, { pos: [0, sh / 2, d / 2 + 0.15 + 0.15 + (steps - 1 - i) * 0.28], map: ash, outline: false }));
  }

  // Окна
  const lit = lvl >= 3 ? 1.0 : 0.6;
  const frame = stoneHouse ? 0x6a4a2a : TIMBER;
  const winW = temple ? 0.42 : lvl >= 3 ? 0.46 : 0.4;
  const winH = temple ? 0.8 : lvl >= 3 ? 0.56 : 0.44;
  const mk = (flowers: boolean) =>
    windowPart({ w: winW, h: winH, frame, shutter: stoneHouse ? undefined : shutter, lit, flowers: flowers && lvl >= 3, stone: stoneHouse || twoFloor ? shadeHex(stoneCol, 0.95) : undefined, arch: temple, glass: temple ? 0xb0ffc8 : undefined, glow: temple ? 0x3aff7a : undefined });
  const wy = y1 + h1 * (temple ? 0.52 : 0.58);
  const wx = Math.max(door.w / 2 + winW / 2 + 0.35, w * 0.3);
  const wallOff = !stoneHouse && !timbered && !twoFloor ? 0.1 : 0.01;
  for (const s of [-1, 1]) wallWindow(g, 0, s * wx, wy, w + wallOff * 2, d + wallOff * 2, mk(true));
  for (const side of [1, 2, 3]) wallWindow(g, side, side === 2 ? 0 : -0.1, wy, w + wallOff * 2, d + wallOff * 2, mk(false));
  if (twoFloor) {
    const uy = top - h2 * 0.5;
    for (const x of [-W * 0.28, 0, W * 0.28]) wallWindow(g, 0, x, uy, W + 0.02, D + 0.02, windowPart({ w: 0.42, h: 0.5, frame, shutter, lit, flowers: x !== 0 }));
    for (const side of [1, 3]) wallWindow(g, side, 0, uy, W + 0.02, D + 0.02, windowPart({ w: 0.42, h: 0.5, frame, shutter, lit }));
  }

  // Труба
  if (lvl >= 2 && b !== 'forge' && !temple) {
    const cx = W * 0.24;
    const ch = chimney(0.42, rise * 0.55 + 0.75, 0x8a7a6e);
    ch.position.set(cx, top + 0.1, -D * 0.2);
    g.add(ch);
    a.smoke.push(new THREE.Vector3(cx, top + rise * 0.55 + 1.0, -D * 0.2));
  }

  // Пристройка сбоку — под односкатной крышей, которая уходит под свес основной
  // (у кузницы справа навес горна — пристройка слева)
  if (lvl >= 4) {
    const ann = new THREE.Group();
    const aw = 1.4;
    const ad = d * 0.72;
    // У двухэтажного — под вынос второго этажа, у остальных — под свес крыши
    const hi = y1 + h1 - (twoFloor ? 0.12 : 0.3);
    const drop = 0.55;
    const ah = hi - drop - y1 - 0.05;
    const ax = w / 2 + aw / 2 - 0.02;
    const wallCol = stoneHouse ? stoneCol : PLASTER;
    if (stoneHouse) ann.add(part(wbox(aw, ah, ad, 2), stoneCol, { pos: [ax, y1 + ah / 2, -0.2], map: ash }));
    else {
      const box = new THREE.Group();
      timberedBox(box, aw, ah, ad, y1, []);
      box.position.set(ax, 0, -0.2);
      ann.add(box);
    }
    ann.add(part(wedgeGeo(aw, drop, ad, stoneHouse ? 2 : 1.6), wallCol, { pos: [w / 2 - 0.02, y1 + ah, -0.2], map: stoneHouse ? ash : plasterTex(), outline: false }));
    const ar = shedRoof(aw + 0.1, drop, ad + 0.3, roofCol, gold ? GOLD : TIMBER);
    ar.position.set(w / 2, hi + 0.06, -0.2);
    ann.add(ar);
    wallWindow(ann, 0, 0, y1 + ah * 0.55, aw, ad, windowPart({ w: 0.36, h: 0.42, frame, shutter: stoneHouse ? undefined : shutter, lit }));
    ann.children[ann.children.length - 1].position.x += ax;
    ann.children[ann.children.length - 1].position.z += -0.2;
    if (b === 'forge') ann.rotation.y = Math.PI;
    g.add(ann);
  }

  // Флаг на коньке
  if (lvl >= 5) {
    g.add(part(G.cyl(0.035, 0.045, 1.5, 6), DARK_WOOD, { pos: [0, ridge + 0.75, D / 2], map: wood }));
    g.add(part(G.sphere(0.07, 8, 6), GOLD, { pos: [0, ridge + 1.52, D / 2], metal: 0.9, outline: false }));
    const fl = new THREE.Group();
    fl.add(part(G.box(0.75, 0.45, 0.03), color, { pos: [0.39, 0, 0], map: clothTex() }));
    if (fine()) fl.add(part(G.box(0.75, 0.06, 0.035), GOLD, { pos: [0.39, -0.2, 0], metal: 0.8, outline: false }));
    fl.position.set(0, ridge + 1.25, D / 2);
    g.add(fl);
    a.flags.push(fl);
  }

  if (b === 'forge') forgeExtras(g, lvl, a, w, d, W, D, top, rise, y1, h1);
  else if (b === 'armory') armoryExtras(g, lvl, w, d, y1, h1);
  else if (temple) templeExtras(g, lvl, a, w, d, y1, h1, top, rise, stoneCol);
  else if (bank) bankExtras(g, lvl, a, w, d, y1, h1, stoneCol);
  // Мелочи у дома: бочка, ящики, поленница
  if (!stoneHouse) {
    g.add(barrel(-w / 2 - 0.35, d / 2 - 0.1));
    if (lvl >= 2) g.add(part(wbox(0.45, 0.4, 0.45, 0.8), 0xa0743e, { pos: [-w / 2 - 0.4, 0.2, d / 2 - 0.75], rot: [0, 0.3, 0], map: boardTex() }));
    if (lvl <= 2 && fine()) woodpile(g, w / 2 + 0.35, -d * 0.2);
  }
}

/** Бочка с обручами. */
function barrel(x: number, z: number, s = 1): THREE.Group {
  const g = new THREE.Group();
  g.add(part(wcyl(0.26 * s, 0.24 * s, 0.62 * s, 12, 1), 0x8a5a2b, { pos: [0, 0.31 * s, 0], map: woodTex(), outline: false }));
  g.add(part(G.cyl(0.29 * s, 0.29 * s, 0.1 * s, 12), 0x8a5a2b, { pos: [0, 0.31 * s, 0], map: woodTex(), outline: false }));
  for (const y of [0.08, 0.54]) g.add(part(G.torus(0.25 * s, 0.018 * s, Math.PI * 2, 4, 16), IRON, { pos: [0, y * s, 0], rot: [Math.PI / 2, 0, 0], metal: 0.7, outline: false }));
  g.position.set(x, 0, z);
  return g;
}

/** Поленница у стены. */
function woodpile(g: THREE.Group, x: number, z: number) {
  for (let r = 0; r < 3; r++)
    for (let i = 0; i < 5 - r; i++) g.add(part(G.cyl(0.08, 0.08, 0.6, 7), i % 2 ? 0x9a6a3a : 0x8a5a2b, { pos: [x + 0.05, 0.08 + r * 0.14, z - 0.32 + (i + r * 0.5) * 0.16], rot: [0, 0, Math.PI / 2], map: woodTex(), outline: false }));
}

function forgeExtras(g: THREE.Group, lvl: number, a: Anim, w: number, d: number, W: number, D: number, top: number, rise: number, y1: number, h1: number) {
  const ash = ashlarTex();
  const wood = woodTex();
  // Большая труба горна
  const ch = chimney(0.62, rise * 0.7 + 1.0 + lvl * 0.15, 0x7a6e64);
  ch.position.set(-W * 0.26, top - 0.2, -D * 0.22);
  g.add(ch);
  a.smoke.push(new THREE.Vector3(-W * 0.26, top + rise * 0.7 + 1.0 + lvl * 0.15, -D * 0.22));
  // Навес кузни сбоку: столбы и односкатная крыша над горном и наковальней
  const sx = w / 2 + 0.85;
  const postH = y1 + h1 - 0.15 - 0.62 * ((sx + 0.7 - w / 2) / 1.75) - 0.06;
  for (const z of [d / 2 + 0.3, -d / 2 + 0.4]) g.add(part(G.cyl(0.07, 0.08, postH, 7), TIMBER, { pos: [sx + 0.7, postH / 2, z], map: wood, outline: false }));
  // Навес — односкатный, от стены под свесом основной крыши
  const leanHi = y1 + h1 - 0.15;
  const lean = shedRoof(1.75, 0.62, d + 0.3, 0x5e5450);
  lean.position.set(w / 2, leanHi, 0.1);
  g.add(lean);
  // Горн: каменный, с аркой и огнём
  const furnace = new THREE.Group();
  furnace.add(part(wbox(1.0, 0.95, 0.8, 1.2), 0x7a7068, { pos: [0, 0.48, 0], map: ash }));
  furnace.add(part(wbox(1.08, 0.1, 0.88, 1.2), 0x6a625a, { pos: [0, 0.98, 0], map: ash, outline: false }));
  const mouth = new THREE.Mesh(G.box(0.46, 0.3, 0.05), toon(0xff7a20, { emissive: 0xff5010, emissiveIntensity: 2.4 }));
  mouth.position.set(0, 0.42, 0.41);
  furnace.add(mouth);
  furnace.add(part(archRing(0.25, 0.05), 0x5a524a, { pos: [0, 0.55, 0.42], outline: false }));
  furnace.add(part(G.cyl(0.14, 0.2, 0.9, 8), 0x6a625a, { pos: [0, 1.45, -0.15], map: ash, outline: false }));
  furnace.position.set(sx, 0, -0.1);
  furnace.rotation.y = -Math.PI / 2 + 0.2;
  g.add(furnace);
  const fire = new Flame(0.32);
  fire.group.position.set(sx + 0.35, 0.45, -0.05);
  g.add(fire.group);
  a.flames.push(fire);
  a.sparks.push(new THREE.Vector3(sx + 0.4, 0.55, 0));
  // Меха
  if (fine()) {
    g.add(part(G.cone(0.28, 0.7, 4), 0x6a4024, { pos: [sx, 0.45, -0.75], rot: [Math.PI / 2, Math.PI / 4, 0], scale: [1, 1, 0.35], map: leatherTex(), outline: false }));
    g.add(part(G.cyl(0.03, 0.03, 0.5, 5), TIMBER, { pos: [sx, 0.55, -1.15], rot: [Math.PI / 2, 0, 0], outline: false }));
  }
  // Наковальня на колоде
  const anv = new THREE.Group();
  anv.add(part(wcyl(0.3, 0.36, 0.5, 10, 1), 0x6a4428, { pos: [0, 0.25, 0], map: wood, outline: false }));
  anv.add(part(G.box(0.24, 0.16, 0.2), 0x44444c, { pos: [0, 0.58, 0], metal: 0.85, map: metalTex(), outline: false }));
  anv.add(part(G.box(0.5, 0.12, 0.24), 0x4a4a52, { pos: [0, 0.72, 0], metal: 0.85, map: metalTex(), outline: false }));
  anv.add(part(G.cone(0.1, 0.32, 6), 0x4a4a52, { pos: [0.4, 0.73, 0], rot: [0, 0, -Math.PI / 2], scale: [1, 1, 0.8], metal: 0.85, outline: false }));
  anv.add(part(G.box(0.05, 0.05, 0.3), 0x5a3a22, { pos: [-0.1, 0.8, 0.05], rot: [0, 0.6, 0], outline: false }));
  anv.add(part(G.box(0.12, 0.08, 0.08), 0x3a3a40, { pos: [-0.1, 0.82, -0.08], metal: 0.8, outline: false }));
  anv.position.set(w / 2 + 0.5, 0, d / 2 + 0.85);
  g.add(anv);
  // Бочка для закалки и точильный круг
  g.add(barrel(-w / 2 - 0.5, d / 2 + 0.2, 1.1));
  g.add(part(G.cyl(0.3, 0.3, 0.02, 12), 0x3a5a7a, { pos: [-w / 2 - 0.5, 0.66, d / 2 + 0.2], outline: false }));
  if (lvl >= 2) {
    const gs = new THREE.Group();
    for (const s of [-1, 1]) gs.add(part(G.box(0.07, 0.6, 0.07), TIMBER, { pos: [s * 0.16, 0.3, 0], outline: false }));
    gs.add(part(G.cyl(0.26, 0.26, 0.1, 14), 0xb0a898, { pos: [0, 0.6, 0], rot: [0, 0, Math.PI / 2], map: ash, outline: false }));
    gs.add(part(G.box(0.4, 0.06, 0.6), TIMBER, { pos: [0, 0.3, 0.25], map: wood, outline: false }));
    gs.position.set(w / 2 + 1.4, 0, d / 2 + 0.3);
    g.add(gs);
  }
  // Готовое оружие у стены
  if (fine()) for (let i = 0; i < 3 + Math.min(lvl, 3); i++) g.add(part(G.box(0.06, 0.6, 0.02), 0xb8c0c8, { pos: [-w / 2 + 0.35 + i * 0.18, y1 + 0.34, d / 2 + 0.06], rot: [0, 0, 0.08], metal: 0.9, outline: false }));
  if (lvl >= 3) {
    const ch2 = chimney(0.42, rise * 0.5 + 0.8, 0x6a6058);
    ch2.position.set(W * 0.26, top, D * 0.2);
    g.add(ch2);
    a.smoke.push(new THREE.Vector3(W * 0.26, top + rise * 0.5 + 1.0, D * 0.2));
  }
}

function armoryExtras(g: THREE.Group, lvl: number, w: number, d: number, y1: number, h1: number) {
  const wood = woodTex();
  // Стойка с копьями и мечами
  const rack = new THREE.Group();
  for (const y of [0.3, 1.1]) rack.add(part(wbox(1.6, 0.08, 0.12, 1), TIMBER, { pos: [0, y, 0], map: wood, outline: false }));
  for (const x of [-0.75, 0.75]) rack.add(part(G.box(0.1, 1.3, 0.1), TIMBER, { pos: [x, 0.65, 0], outline: false }));
  for (let i = 0; i < 5; i++) {
    const x = -0.56 + i * 0.28;
    if (i % 2) {
      rack.add(part(G.cyl(0.02, 0.02, 1.6, 5), 0x8a6a3a, { pos: [x, 0.8, 0.07], outline: false }));
      rack.add(part(G.cone(0.04, 0.16, 5), 0xc8d0d8, { pos: [x, 1.66, 0.07], metal: 0.9, outline: false }));
    } else {
      rack.add(part(G.box(0.06, 0.8, 0.015), 0xc7ced6, { pos: [x, 0.78, 0.08], metal: 0.9, outline: false }));
      rack.add(part(G.box(0.2, 0.04, 0.04), GOLD, { pos: [x, 0.36, 0.08], metal: 0.8, outline: false }));
    }
  }
  rack.position.set(-w / 2 - 0.3, 0, d / 2 + 0.7);
  rack.rotation.y = 0.5;
  g.add(rack);
  // Щиты на фасаде
  const shields = Math.min(4, 1 + Math.floor(lvl / 1.5));
  for (let i = 0; i < shields; i++) {
    const x = -w * 0.4 + (i / Math.max(1, shields - 1)) * w * 0.8;
    if (Math.abs(x) < 0.55) continue;
    const y = y1 + h1 * 0.9;
    g.add(part(G.cyl(0.24, 0.24, 0.05, 16), i % 2 ? 0x2a5aa8 : 0xa83a2a, { pos: [x, y, d / 2 + 0.08], rot: [Math.PI / 2, 0, 0], map: wood, outline: false }));
    g.add(part(G.torus(0.235, 0.022, Math.PI * 2, 4, 18), IRON, { pos: [x, y, d / 2 + 0.1], metal: 0.7, outline: false }));
    g.add(part(G.sphere(0.06, 8, 6), GOLD, { pos: [x, y, d / 2 + 0.12], metal: 0.9, outline: false }));
  }
  // Манекен в доспехе
  const dummy = new THREE.Group();
  const steel = lvl >= 3;
  dummy.add(part(G.cyl(0.04, 0.05, 1.2, 6), TIMBER, { pos: [0, 0.6, 0], outline: false }));
  dummy.add(part(G.box(0.5, 0.04, 0.3), TIMBER, { pos: [0, 0.03, 0], outline: false }));
  dummy.add(part(G.capsule(0.24, 0.32), steel ? 0xa8b2bc : 0x9a7a52, { pos: [0, 1.32, 0], scale: [1, 1, 0.75], metal: steel ? 0.8 : 0, map: steel ? metalTex() : clothTex(), outline: false }));
  for (const s of [-1, 1]) dummy.add(part(G.sphere(0.12, 8, 6), steel ? 0xa8b2bc : 0x8a6a4a, { pos: [s * 0.28, 1.55, 0], scale: [1, 0.7, 1], metal: steel ? 0.8 : 0, outline: false }));
  dummy.add(part(G.sphere(0.16, 10, 8), steel ? 0xa8b2bc : 0xd8b880, { pos: [0, 1.88, 0], metal: steel ? 0.8 : 0, outline: false }));
  if (steel) dummy.add(part(G.box(0.2, 0.025, 0.02), 0x1a1a1a, { pos: [0, 1.9, 0.15], outline: false }));
  dummy.position.set(w / 2 + 0.75, 0, d / 2 + 0.55);
  dummy.rotation.y = -0.4;
  g.add(dummy);
  if (lvl >= 2) for (let i = 0; i < 2; i++) g.add(part(wbox(0.6, 0.4, 0.4, 0.8), 0x8a5a2b, { pos: [w / 2 + 0.45, 0.2 + i * 0.4, -d / 2 + 0.6], rot: [0, i * 0.3, 0], map: boardTex() }));
}

function templeExtras(g: THREE.Group, lvl: number, a: Anim, w: number, d: number, y1: number, h1: number, top: number, rise: number, stoneCol: number) {
  const ash = ashlarTex();
  // Портик: колонны с базами и капителями, фронтон над ними
  if (lvl >= 2) {
    // Портик ниже карниза: его крыша уходит под свес основной, а не прорезает её
    const ph = h1 - 0.35;
    const pz = d / 2 + 0.62;
    g.add(part(wbox(w + 0.2, 0.12, 1.3, 2), 0x9a9088, { pos: [0, y1 - 0.06, d / 2 + 0.6], map: ash, outline: false }));
    for (const x of [-w * 0.38, -w * 0.14, w * 0.14, w * 0.38]) {
      if (Math.abs(x) < 0.5) continue;
      g.add(part(wcyl(0.12, 0.14, ph - 0.2, 12, 1), 0xf2ecdc, { pos: [x, y1 + 0.1 + (ph - 0.2) / 2, pz], map: ash, outline: false }));
      g.add(part(G.box(0.34, 0.1, 0.34), 0xe8e0d0, { pos: [x, y1 + 0.05, pz], outline: false }));
      g.add(part(G.box(0.34, 0.1, 0.34), 0xe8e0d0, { pos: [x, y1 + ph - 0.05, pz], outline: false }));
    }
    // Антаблемент с плоским карнизом — под свесом основной крыши (своей крыши у портика нет)
    g.add(part(wbox(w + 0.1, 0.18, 0.9, 2), 0xe8e0d0, { pos: [0, y1 + ph + 0.09, d / 2 + 0.42], map: ash, outline: false }));
    g.add(part(wbox(w + 0.24, 0.08, 1.02, 2), 0xd8d0c0, { pos: [0, y1 + ph + 0.22, d / 2 + 0.45], map: ash, outline: false }));
    if (lvl >= 5) g.add(part(G.box(w + 0.26, 0.04, 0.04), GOLD, { pos: [0, y1 + ph + 0.27, d / 2 + 0.96], metal: 0.9, outline: false }));
    // Солнце-знак во фронтоне основной крыши
    g.add(part(G.cyl(0.16, 0.16, 0.04, 14), GOLD, { pos: [0, top + rise * 0.36, d / 2 + 0.04], rot: [Math.PI / 2, 0, 0], metal: 0.9, outline: false }));
  }
  // Колокольня с арками и шпилем
  const th = 1.5 + lvl * 0.4;
  const tz = -d / 4;
  const tw = 1.0;
  const tb = top + rise * 0.3;
  g.add(part(wbox(tw, th, tw, 2), stoneCol, { pos: [0, tb + th / 2 - 0.4, tz], map: ash }));
  quoins(g, tw / 2, tz + tw / 2, tb - 0.4, th, 1, 1, 0xf0e8d8);
  const belfry = tb + th - 0.4;
  // Звонница: четыре столба и проёмы
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(part(wbox(0.18, 0.8, 0.18, 1), stoneCol, { pos: [sx * (tw / 2 - 0.09), belfry + 0.4, tz + sz * (tw / 2 - 0.09)], map: ash, outline: false }));
  for (let i = 0; i < 4; i++) {
    const ry = (i * Math.PI) / 2;
    g.add(part(archRing(0.32, 0.06), stoneCol, { pos: [Math.sin(ry) * (tw / 2), belfry + 0.6, tz + Math.cos(ry) * (tw / 2)], rot: [0, ry, 0], outline: false }));
  }
  g.add(part(wbox(tw + 0.16, 0.14, tw + 0.16, 2), 0xd8d0c0, { pos: [0, belfry + 0.95, tz], map: ash, outline: false }));
  const bell = part(G.cone(0.22, 0.32, 12), GOLD, { pos: [0, belfry + 0.45, tz], metal: 0.9, outline: false });
  g.add(bell);
  a.spin.push(bell);
  const spireBase = belfry + 1.02;
  if (lvl >= 5) {
    g.add(part(G.halfSphere(0.62), GOLD, { pos: [0, spireBase, tz], metal: 0.9, rough: 0.3 }));
  } else g.add(part(coneRoofGeo(0.78, 1.3 + lvl * 0.15, 0.15), ROOF.temple, { pos: [0, spireBase, tz], map: shingleTex(), outline: false }));
  const sy = spireBase + (lvl >= 5 ? 0.85 : 1.5 + lvl * 0.15);
  g.add(part(G.cyl(0.03, 0.03, 0.7, 5), GOLD, { pos: [0, sy, tz], metal: 0.9, outline: false }));
  g.add(part(G.box(0.4, 0.06, 0.06), GOLD, { pos: [0, sy + 0.15, tz], metal: 0.9, outline: false }));
  // Клумбы с цветами у входа
  for (const s of [-1, 1]) {
    g.add(part(wbox(0.9, 0.22, 0.5, 1), 0x9a9088, { pos: [s * (w / 2 + 0.3), 0.11, d / 2 + 0.7], map: ash, outline: false }));
    g.add(part(G.box(0.8, 0.04, 0.42), 0x4a3424, { pos: [s * (w / 2 + 0.3), 0.22, d / 2 + 0.7], outline: false }));
    const n = fine() ? 8 : 4;
    for (let i = 0; i < n; i++) {
      const x = s * (w / 2 + 0.3) - 0.32 + (i % 4) * 0.21;
      const z = d / 2 + 0.6 + Math.floor(i / 4) * 0.2;
      g.add(part(G.sphere(0.07, 6, 5), 0x4a8a3a, { pos: [x, 0.28, z], outline: false }));
      g.add(part(G.sphere(0.05, 6, 4), [0xff6a8a, 0xffd54a, 0xffffff, 0xb07aff][i % 4], { pos: [x + 0.02, 0.34, z + 0.02], outline: false }));
    }
  }
}

function bankExtras(g: THREE.Group, lvl: number, a: Anim, w: number, d: number, y1: number, h1: number, stoneCol: number) {
  const wood = woodTex();
  const ash = ashlarTex();
  // Вывеска-монета на кронштейне
  const coin = new THREE.Group();
  coin.add(part(G.cyl(0.36, 0.36, 0.08, 20), GOLD, { rot: [Math.PI / 2, 0, 0], metal: 0.95, rough: 0.25 }));
  coin.add(part(G.torus(0.33, 0.025, Math.PI * 2, 4, 20), 0xc89a20, { pos: [0, 0, 0.045], metal: 0.9, outline: false }));
  coin.add(part(G.box(0.1, 0.34, 0.03), 0xc89a20, { pos: [0, 0, 0.05], metal: 0.9, outline: false }));
  coin.position.set(w / 2 + 0.35, y1 + h1 * 0.8, d / 2 + 0.2);
  g.add(coin);
  a.spin.push(coin);
  g.add(part(G.box(0.7, 0.05, 0.05), IRON, { pos: [w / 2 + 0.1, y1 + h1 * 0.8 + 0.42, d / 2 + 0.2], metal: 0.7, outline: false }));
  // Колонны по фасаду
  if (lvl >= 3) for (const x of [-w * 0.42, w * 0.42]) {
    g.add(part(wcyl(0.13, 0.15, h1, 12, 1), 0xece4d4, { pos: [x, y1 + h1 / 2, d / 2 + 0.2], map: ash, outline: false }));
    g.add(part(G.box(0.36, 0.1, 0.36), 0xe0d8c8, { pos: [x, y1 + h1 - 0.03, d / 2 + 0.2], outline: false }));
    g.add(part(G.box(0.36, 0.1, 0.36), 0xe0d8c8, { pos: [x, y1 + 0.05, d / 2 + 0.2], outline: false }));
  }
  // Сундуки, окованные железом
  const chests = Math.min(3, 1 + Math.floor(lvl / 2));
  for (let i = 0; i < chests; i++) {
    const c = new THREE.Group();
    c.add(part(wbox(0.6, 0.36, 0.4, 0.8), 0x7a4a26, { pos: [0, 0.18, 0], map: wood }));
    c.add(part(G.cyl(0.2, 0.2, 0.6, 10), 0x7a4a26, { pos: [0, 0.36, 0], rot: [0, 0, Math.PI / 2], scale: [1, 1, 1], map: wood }));
    for (const x of [-0.22, 0.22]) c.add(part(G.box(0.05, 0.4, 0.42), IRON, { pos: [x, 0.2, 0], metal: 0.7, outline: false }));
    c.add(part(G.box(0.08, 0.1, 0.03), GOLD, { pos: [0, 0.3, 0.21], metal: 0.9, outline: false }));
    if (lvl >= 3 && i === 0) for (let k = 0; k < 5; k++) c.add(part(G.cyl(0.05, 0.05, 0.02, 8), GOLD, { pos: [-0.15 + k * 0.08, 0.5 + (k % 2) * 0.02, 0], rot: [0.4 * k, 0, 0.3], metal: 0.95, outline: false }));
    c.position.set(w / 2 + 0.6, 0, d / 2 - 0.3 - i * 0.7);
    c.rotation.y = -0.3 + i * 0.2;
    g.add(c);
  }
  for (let i = 0; i < lvl * 2; i++) g.add(part(G.cyl(0.11, 0.11, 0.03, 10), GOLD, { pos: [-w / 2 - 0.4 + (i % 3) * 0.18, 0.02 + Math.floor(i / 3) * 0.035, d / 2 + 0.5 + (i % 2) * 0.1], metal: 0.95, outline: false }));
  // Фонари по сторонам двери
  for (const s of [-1, 1]) {
    g.add(part(G.cyl(0.05, 0.06, 1.6, 6), IRON, { pos: [s * 0.75, 0.8, d / 2 + 0.75], metal: 0.6, outline: false }));
    const l = new THREE.Mesh(G.box(0.16, 0.22, 0.16), toon(0xffd890, { emissive: 0xffa030, emissiveIntensity: 1.6 }));
    l.position.set(s * 0.75, 1.7, d / 2 + 0.75);
    g.add(l);
    g.add(part(G.cone(0.14, 0.14, 4), IRON, { pos: [s * 0.75, 1.88, d / 2 + 0.75], rot: [0, Math.PI / 4, 0], metal: 0.6, outline: false }));
  }
  void stoneCol;
  a.sparks.push(new THREE.Vector3(w / 2 + 0.35, y1 + h1 * 0.8, d / 2 + 0.3));
}

/** Алтарь возрождения: ступенчатый круг, стоячие камни с рунами, кристалл и кольца рун. */
export function buildShrine(g: THREE.Group, lvl: number, a: Anim) {
  const ash = ashlarTex();
  g.add(part(wcyl(1.7 + lvl * 0.12, 1.9 + lvl * 0.12, 0.3, 28, 2), 0x8a8078, { pos: [0, 0.15, 0], map: ash }));
  g.add(part(wcyl(1.2, 1.3, 0.22, 24, 2), 0xa89e94, { pos: [0, 0.41, 0], map: ash }));
  g.add(part(wcyl(0.7, 0.8, 0.18, 20, 2), 0xb8aea4, { pos: [0, 0.6, 0], map: ash }));
  g.add(new THREE.Mesh(new THREE.RingGeometry(0.85, 1.05, 40).rotateX(-Math.PI / 2), glow(0xb08aff, 0.7)).translateY(0.53));
  const stones = 3 + lvl;
  for (let i = 0; i < stones; i++) {
    const ang = (i / stones) * Math.PI * 2 + 0.3;
    const r = 1.9 + lvl * 0.15;
    const hgt = 1.2 + lvl * 0.18 + (i % 2) * 0.3;
    const st = new THREE.Group();
    st.add(part(wbox(0.42, hgt, 0.3, 1.2), 0x9a948c, { pos: [0, hgt / 2, 0], map: ash }));
    st.add(part(G.cone(0.26, 0.3, 4), 0x9a948c, { pos: [0, hgt + 0.13, 0], rot: [0, Math.PI / 4, 0], scale: [1, 1, 0.7], map: ash, outline: false }));
    const rune = new THREE.Mesh(G.box(0.16, 0.22, 0.02), toon(0xc8a0ff, { emissive: 0x9a6aff, emissiveIntensity: 1.6 }));
    rune.position.set(0, hgt * 0.62, 0.16);
    st.add(rune);
    if (fine()) st.add(part(G.sphere(0.16, 6, 5), 0x5a7a3a, { pos: [0.12, 0.08, 0.1], scale: [1, 0.5, 1], outline: false }));
    st.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
    st.rotation.set(0, -ang - Math.PI / 2, ((i % 3) - 1) * 0.05);
    g.add(st);
    if (lvl >= 4 && i % 2 === 0) {
      const ang2 = ((i + 1) / stones) * Math.PI * 2 + 0.3;
      const mx = (Math.cos(ang) + Math.cos(ang2)) / 2;
      const mz = (Math.sin(ang) + Math.sin(ang2)) / 2;
      const len = 2 * r * Math.sin(Math.PI / stones) + 0.5;
      g.add(part(wbox(len, 0.24, 0.34, 1.2), 0x8a847c, { pos: [mx * r, hgt + 0.1, mz * r], rot: [0, -Math.atan2(mz, mx) - Math.PI / 2, 0], map: ash }));
    }
  }
  // Кристалл и кольца рун над алтарём
  const crystal = new THREE.Group();
  const cr = 0.35 + lvl * 0.08;
  const cm = toon(0xd8c0ff, { emissive: 0x8a5aff, emissiveIntensity: 1.8 });
  crystal.add(new THREE.Mesh(G.cone(cr, cr * 2.6, 6), cm).translateY(cr * 1.3));
  const lower = new THREE.Mesh(G.cone(cr, cr * 1.4, 6), cm);
  lower.rotation.x = Math.PI;
  lower.position.y = -cr * 0.7;
  crystal.add(lower);
  for (let i = 0; i < 3; i++) {
    const sm = new THREE.Mesh(G.cone(cr * 0.35, cr * 1.1, 5), cm);
    sm.position.set(Math.cos(i * 2.1) * cr * 0.9, -cr * 0.1, Math.sin(i * 2.1) * cr * 0.9);
    sm.rotation.set(Math.sin(i * 2.1) * 0.5, 0, -Math.cos(i * 2.1) * 0.5);
    crystal.add(sm);
  }
  crystal.add(new THREE.Mesh(G.sphere(cr * 2.5, 20, 14), haloGlow(0xa070ff, 0.18)).translateY(cr * 0.4));
  crystal.position.y = 1.6 + lvl * 0.12;
  g.add(crystal);
  a.bob.push(crystal);
  a.spin.push(crystal);
  for (let i = 0; i < Math.min(3, Math.ceil(lvl / 2)); i++) {
    const ring = new THREE.Mesh(G.torus(0.9 + i * 0.35, 0.025, Math.PI * 1.6, 4, 32), glow(0xc8a0ff, 0.6));
    ring.position.y = 1.6 + lvl * 0.12;
    ring.rotation.set(Math.PI / 2 + i * 0.5, i, 0);
    g.add(ring);
    a.spin.push(ring);
  }
  a.sparks.push(new THREE.Vector3(0, 1.6 + lvl * 0.12, 0));
  void LIGHT_STONE;
}
