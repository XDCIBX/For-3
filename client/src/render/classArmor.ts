import * as THREE from 'three';
import type { HeroClass, Rarity } from '@game/shared';
import { G, RARITY_HEX, part, toon } from './toon';
import { braidTex, brocadeTex, chainTex, clothTex, engraveTex, furTex, grainTex, hammerTex, leatherTex, metalTex, quiltTex, scaleTex } from './textures';
import { buildCoat, buildHarness, buildScale } from './armorSets';
import { block, lathe, plate, tube, type Pt } from './forge';
import { cape, fine, finest } from './details';
import { bladesOn, bowlAt, bowlGeo, bowlN, bowlRim, crestGeo, fanGeo, lameGeo, pipeAlong, rosetteGeo, type Blade, type Bowl } from './shoulders';
import { furRing } from './garments';
import { armhole, bodyOf, bump, leafEdge, mix, mul, ringLine, scallop, sheet, type AY, type Body, type V3 } from './bodywork';
import { coin, neckFur } from './trader';
import { bell, crescent } from './umbra';
import { still } from './alchemist';
import { pouch } from './attire';
import { add, gem, LEATHER, RANK, type ArmorLook, type Built, type GearPal, type Rig } from './equipment';

/**
 * Доспехи из лавки в стиле класса. Шаблон (латы, мантия, кожа) задаёт «вес» доспеха, редкость — богатство
 * отделки, а класс — палитру, силуэт наплечников, знак на груди и низ доспеха:
 *   воин — рыцарские латы с табардом и гербом; маг — серебристо-лиловые латы чародея со звездой;
 *   лучник — зелёная бронза с наплечниками-листьями; охотник — чернёная сталь с шипами и красной кромкой;
 *   призыватель — золочёные оплечья и длинная риза с солнцем; оборотень — ремни, пластины и шкуры поверх меха;
 *   гном — массивные латы с золотой плетёнкой, круглыми наплечниками и пластинчатым килтом.
 */

type R5 = Record<Rarity, number>;
type Pauldron = 'lames' | 'star' | 'leaf' | 'spike' | 'gilded' | 'fur' | 'round' | 'coins' | 'moon' | 'boiler';
type Emblem = 'crest' | 'star' | 'leaf' | 'raven' | 'sun' | 'claw' | 'rune' | 'scales' | 'moon' | 'flask';
type Skirt = 'tabard' | 'robe' | 'leaf' | 'rags' | 'sash' | 'loin' | 'kilt' | 'kaftan' | 'dags' | 'apron';

interface Style {
  steel: R5;
  trim: R5;
  cloth: R5;
  leather: R5;
  pauldron: Pauldron;
  emblem: Emblem;
  skirt: Skirt;
  /** Цвет свечения у эпических и выше (руны, трещины, камни). */
  glow: number;
}

const r5 = (common: number, rare: number, epic: number, legendary: number, relic: number): R5 => ({ common, rare, epic, legendary, relic });

export const STYLE: Record<HeroClass, Style> = {
  warrior: {
    steel: r5(0xa9b4bf, 0xbac3cc, 0x7c879e, 0xd6d8da, 0x3e3436),
    trim: r5(0x8a9098, 0xc9a24a, 0xe2b23e, 0xffcf4a, 0xff6a3a),
    cloth: r5(0x6a5440, 0x2f5c9a, 0x5a2f94, 0xa82030, 0x2a0a0e),
    leather: r5(0x8a5a33, 0x6a3a22, 0x433468, 0x7a2a1a, 0x5a161c),
    pauldron: 'lames',
    emblem: 'crest',
    skirt: 'tabard',
    glow: 0xff7a3a,
  },
  mage: {
    steel: r5(0xa8a4bc, 0xc4c8de, 0x8c84b4, 0xe8e4f4, 0x34408a),
    trim: r5(0x9a94a8, 0xd8b860, 0xe0c060, 0xffe08a, 0x7fe8ff),
    cloth: r5(0x7a6aa8, 0x3f5fc0, 0x6a3ec0, 0xf0eaf8, 0x1c2258),
    leather: r5(0x6a5a7a, 0x3a4a7a, 0x4a3468, 0xd8c8e8, 0x3a1430),
    pauldron: 'star',
    emblem: 'star',
    skirt: 'robe',
    glow: 0x7ee6ff,
  },
  archer: {
    steel: r5(0x8a9a88, 0x9ab0a0, 0x6a8a7a, 0xc8a86a, 0x3f6e52),
    trim: r5(0x7a6a4a, 0xb89a5a, 0xd8c06a, 0xffe08a, 0xffd27a),
    cloth: r5(0x5e7f66, 0x2f6a4a, 0x3a5a2a, 0xa8642a, 0x24401c),
    leather: r5(0x7a5a3a, 0x5a6a4a, 0x3a4a3a, 0xa86a2a, 0x4a1a14),
    pauldron: 'leaf',
    emblem: 'leaf',
    skirt: 'leaf',
    glow: 0x9aff7a,
  },
  hunter: {
    steel: r5(0x5a5f6c, 0x4a4f5e, 0x3a3848, 0x2c2c36, 0x1a1214),
    trim: r5(0x6a7690, 0x8a9cc0, 0xa8bce0, 0xe0c070, 0x5a92ff),
    cloth: r5(0x3c404c, 0x22305a, 0x2a2450, 0x1a2a5e, 0x0e1430),
    leather: r5(0x3a3a44, 0x2a2e3a, 0x221f34, 0x1e2440, 0x12131c),
    pauldron: 'spike',
    emblem: 'raven',
    skirt: 'rags',
    glow: 0x5a92ff,
  },
  summoner: {
    steel: r5(0xb09a6a, 0xc8aa5a, 0xd8b850, 0xffd860, 0x4e2c70),
    trim: r5(0xd8b048, 0xe0c060, 0xffe08a, 0xfff0b0, 0xffcc4a),
    cloth: r5(0x6a5486, 0x4a3a8a, 0x5a2a8a, 0x8a2a6a, 0x3a0a2a),
    leather: r5(0x8a6a4a, 0x6a4a6a, 0x4a3a5a, 0xc89a5a, 0x4a1a1a),
    pauldron: 'gilded',
    emblem: 'sun',
    skirt: 'sash',
    glow: 0xc08cff,
  },
  werewolf: {
    steel: r5(0x7a7e84, 0x8a9096, 0x5a5e68, 0xb8b8b0, 0x3a2a2a),
    trim: r5(0xd8cfb8, 0xd8b048, 0xe0c060, 0xffe08a, 0xff6a3a),
    cloth: r5(0x6a5a48, 0x5a4a3a, 0x3a3440, 0x8a6a4a, 0x4a1a14),
    leather: r5(0x5a4030, 0x4a3a2a, 0x2a2430, 0x7a4a2a, 0x3a1414),
    pauldron: 'fur',
    emblem: 'claw',
    skirt: 'loin',
    glow: 0xffa040,
  },
  dwarf: {
    steel: r5(0xa3adb5, 0xb0b8c0, 0x7c879e, 0xd6d8da, 0x8a5426),
    trim: r5(0xb8963a, 0xd8b048, 0xe0c060, 0xffe08a, 0xffd060),
    cloth: r5(0x6a4a2a, 0x2a5a6a, 0x5a2a2a, 0x2a4a8a, 0x2a0a0e),
    leather: r5(0x7a4a2a, 0x6a3a1a, 0x4a2a1a, 0x8a5a2a, 0x3a1010),
    pauldron: 'round',
    emblem: 'rune',
    skirt: 'kilt',
    glow: 0xffa040,
  },
  // Купец: бронза и золочёная сталь, винные, бирюзовые и изумрудные ткани, мех по вороту
  trader: {
    steel: r5(0xa88a5c, 0xb8b2a4, 0x8c93ac, 0xe6dcc0, 0x43303a),
    trim: r5(0xb08a48, 0xd8a840, 0xe8bc4a, 0xffd45a, 0xffb43a),
    cloth: r5(0x8a5a3a, 0x1f6a72, 0x7a2456, 0x1f6a46, 0x3a0c1c),
    leather: r5(0x8a5a30, 0x7a3a26, 0x3e3260, 0xa86a2c, 0x521420),
    pauldron: 'coins',
    emblem: 'scales',
    skirt: 'kaftan',
    glow: 0xffc84a,
  },
  // Тень: чернёная сталь с лунным кантом, сукно цвета ночных крыш и горчичные шнуры, мягкие зубцы вместо рюшей
  umbra: {
    steel: r5(0x7c818a, 0x6d7588, 0x4b4f68, 0x8f9cc4, 0x2e2026),
    trim: r5(0x9a8a62, 0xb9bfd6, 0xb9c4ff, 0xeef1ff, 0xff7a4a),
    cloth: r5(0x4a4660, 0x3a4668, 0x4a2f5c, 0x273056, 0x3a0d18),
    leather: r5(0x5f4630, 0x3f3a44, 0x2f2b42, 0x39406a, 0x2c1216),
    pauldron: 'moon',
    emblem: 'moon',
    skirt: 'dags',
    glow: 0xb9c4ff,
  },
  // Алхимик: медь и латунь перегонного куба, стекло с живой водой, сукно цвета зелий, фартук
  alchemist: {
    steel: r5(0xa87a56, 0xc07c4e, 0x6f8a8c, 0xe2d8c4, 0x3a2830),
    trim: r5(0x9a8050, 0xd8b060, 0xe4bc58, 0xffd670, 0xff9a4a),
    cloth: r5(0x5f6b52, 0x1f5f66, 0x513a7c, 0x1f7a62, 0x4a1024),
    leather: r5(0x7a5234, 0x6a4026, 0x3a4450, 0x8a5a2c, 0x451a1c),
    pauldron: 'boiler',
    emblem: 'flask',
    skirt: 'apron',
    glow: 0x6ff0c0,
  },
};

/** Склянка в петле: стекло, зелье с мягким свечением, пробка. */
function vialOn(c: number, rank: number): THREE.Group {
  const v = new THREE.Group();
  v.add(part(lathe('alvial', [[0, -0.05], [0.014, -0.047], [0.017, -0.036], [0.017, 0.02], [0.009, 0.034], [0.009, 0.044], [0.013, 0.048]], 12), 0xe8fff8, { ...BOTH, rough: 0.12, metal: 0.1 }));
  v.add(new THREE.Mesh(lathe('alvialw', [[0, -0.0515], [0.0155, -0.0485], [0.0186, -0.036], [0.0186, 0.006], [0, 0.007]], 12), toon(mul(c, 0.8), { emissive: c, emissiveIntensity: 0.25 + rank * 0.07, rough: 0.15 })));
  v.add(part(G.cyl(0.0105, 0.0085, 0.022, 8), 0xa8743e, { pos: [0, 0.054, 0], ...FRONT, rough: 0.9 }));
  return v;
}

/** Палитра шлема, капюшона и поножей класса в тон доспеху. */
export function gearPal(cls: HeroClass, r: Rarity): GearPal {
  const st = STYLE[cls];
  return { steel: st.steel[r], trim: st.trim[r], cloth: st.cloth[r], leather: st.leather[r], glow: st.glow };
}

type Mat = { metal?: number; rough?: number; map?: THREE.Texture };
const FRONT = { outline: false as const };
const BOTH = { outline: false as const, side: THREE.DoubleSide };

/** Перегонный куб алхимика поверх доспеха без плаща: медь, латунь и зелье — под стать вещи. */
export function stillOver(B: Body, r: Rarity, lift: number, put: (o: THREE.Object3D) => void) {
  const S = STYLE.alchemist;
  const i = RANK[r];
  still(B, put, { body: [0xb06a3c, 0xc27444, 0x6a8688, 0xdcd2be, 0x3e2a30][i], trim: S.trim[r], brew: [0x6ff0c0, 0x7cd4ff, 0xc98aff, 0xffd060, 0xff6a5a][i], lift, k: 0.86 });
}

/** Ставит деталь на точку поверхности тела лицом (+z) наружу; roll — поворот в своей плоскости. */
export function seat(o: THREE.Object3D, B: Body, a: number, y: number, off: number, roll = 0): THREE.Object3D {
  o.position.set(...B.P(a, y, off));
  // Свой поворот детали (тарелка-лэйт лежит плашмя) остаётся, поверх него — наклон поверхности
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), B.N(a, y));
  if (roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll));
  o.quaternion.premultiply(q);
  return o;
}

/** Пряжка-рамка с язычком. */
export function buckle(w: number, h: number, col: number, M: Mat): THREE.Group {
  const g = new THREE.Group();
  const f = Math.min(w, h) * 0.2;
  const [x, y] = [w / 2, h / 2];
  g.add(part(plate(`buckle${w}|${h}`, [[-x, -y], [x, -y], [x, y], [-x, y]], 0.014, 0.004, [[[-x + f, -y + f], [x - f, -y + f], [x - f, y - f], [-x + f, y - f]]]), col, { ...FRONT, ...M }));
  g.add(part(G.box(w * 0.78, h * 0.12, 0.01), col, { pos: [w * 0.08, 0, 0.006], ...FRONT, ...M }));
  return g;
}

// ============================================================ Наплечники

/** Наплечник стиля на плече (группа руки). col — основа, tr — кант, cl — ткань/эмаль. */
export function pauldron(kind: Pauldron, rig: Rig, arm: THREE.Group, s: number, out: Built, col: number, tr: number, cl: number, M: Mat, GT: Mat, rank: number, glowCol: number) {
  // Группа с наклоном купола: всё, что на ней, сидит на самой поверхности
  const g = new THREE.Group();
  g.position.set(s * 0.012, 0.03, 0);
  g.rotation.z = -s * 0.16;
  // Локти купца отставлены, руки всё время впереди живота: чаша держится плеча, а не крутится с рукой (HeroModel.settleBowls)
  if (kind === 'coins') {
    g.userData.anim = true;
    g.userData.bowl = s;
    g.position.y = 0.012;
  }
  add(arm, out, g);
  // Форма строится для правого плеча, левое — она же, повёрнутая на пол-оборота
  const P = new THREE.Group();
  if (s < 0) P.rotation.y = Math.PI;
  g.add(P);
  const put = (geo: THREE.BufferGeometry, c: number, m: Mat = M, both = false) => P.add(part(geo, c, { ...(both ? BOTH : FRONT), ...m }));
  /** Ставит деталь на чашу лицом наружу (ось y — вдоль нормали — у заклёпок, z — у блях). */
  const on = (b: Bowl, o: THREE.Object3D, a: number, t: number, lift = 0, axis: 'y' | 'z' = 'y', roll = 0) => {
    const n = bowlN(b, a, t);
    o.position.set(...bowlAt(b, a, t, lift));
    if (axis === 'y') o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    else {
      // «Верх» бляхи — к макушке чаши
      const up = new THREE.Vector3(...bowlAt(b, a, Math.max(0.02, t - 0.05))).sub(new THREE.Vector3(...bowlAt(b, a, t + 0.05)));
      up.addScaledVector(n, -up.dot(n)).normalize();
      const x = new THREE.Vector3().crossVectors(up, n);
      o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, n));
      if (roll) o.rotateZ(roll);
    }
    P.add(o);
    return o;
  };
  const stud = (r = 0.011) => part(G.halfSphere(r), tr, { ...FRONT, ...GT });
  /** Ламы под чашей: сталь и валик по мыску. */
  const lames = (rows: [number, number, number, number][], dip = 0.02, c = col, m: Mat = M) => {
    rows.forEach(([r, y, h, arc], i) => {
      put(lameGeo('plate', r, y, h, arc, dip), i % 2 ? mul(c, 0.9) : c, m, true);
      put(lameGeo('rim', r, y, h, arc, dip), tr, GT);
      if (fine()) for (const a of [-0.36, 0.36]) {
        const st = stud(0.008);
        const R = r * 0.985;
        st.position.set(Math.cos(a * arc) * R * 1.08, y - h * 0.4, Math.sin(a * arc) * R * 1.05);
        st.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a * arc), 0, Math.sin(a * arc)));
        P.add(st);
      }
    });
  };
  const BR: Mat = { ...GT, map: braidTex(), rough: 0.4 };
  switch (kind) {
    case 'lames': {
      // Рыцарский: чаша с ребром и мыском, золочёная кайма, три ламы вниз по руке; у старших — каннелюры и золочёное ребро
      const b: Bowl = { r: 0.152, sx: 1.14, sy: 0.88, sz: 1.16, out: 1.56, side: 1.5, neck: 1.0, point: 0.16, keel: 0.011, flutes: rank >= 2 ? 5 : 0, flute: 0.006, flare: 0.012 };
      const id = `kn${rank >= 2}`;
      put(bowlGeo(id, b, { rep: [4, 1.4], nu: 64, nv: 14 }), col, M, true);
      put(bowlRim(id, b, 0.0085), tr, GT);
      lames([[0.148, -0.01, 0.052, 3.3], [0.137, -0.054, 0.05, 3.0], [0.126, -0.096, 0.05, 2.7]]);
      if (rank >= 1) put(bowlGeo(`${id}bd`, b, { t0: 0.8, t1: 0.95, lift: 0.0025, a0: -1.9, a1: 1.9, nu: 44, nv: 2, rep: [16, 1] }), tr, BR);
      if (rank >= 3) put(bowlGeo(`${id}kl`, b, { t0: 0.1, t1: 0.8, a0: -0.17, a1: 0.17, lift: 0.0025, nu: 8, nv: 10, rep: [1, 4] }), tr, { ...GT, map: engraveTex() });
      for (const a of [-1.5, -1.05, -0.55, 0.55, 1.05, 1.5]) on(b, stud(0.0095), a, 0.73);
      // Розетка на макушке; у старших в сердцевине — эмаль цвета герба
      on(b, part(rosetteGeo(0.036), tr, { ...FRONT, ...GT }), 0, 0.3, 0.004, 'z');
      if (rank >= 2) on(b, part(G.sphere(0.0125, 10, 7), cl, { ...FRONT, rough: 0.2, metal: 0.3 }), 0, 0.3, 0.014);
      break;
    }
    case 'star': {
      // Чародей: гладкая травлёная чаша с фестонами, звезда с камнем и крыло-лепесток, отогнутое вверх
      const b: Bowl = { r: 0.146, sx: 1.12, sy: 0.84, sz: 1.12, out: 1.5, side: 1.42, neck: 1.0, point: 0.12, flare: 0.016 };
      put(bowlGeo('mg', b, { rep: [4, 1.4], nu: 56 }), col, rank >= 1 ? { ...M, map: engraveTex() } : M, true);
      put(bowlRim('mg', b, 0.0075), tr, GT);
      lames([[0.142, -0.006, 0.05, 3.1], [0.13, -0.048, 0.05, 2.7]], 0.03, rank >= 1 ? cl : col, rank >= 1 ? { metal: 0.25, rough: 0.4, map: rank >= 2 ? brocadeTex() : undefined } : M);
      // Восьмиконечная звезда лежит на чаше
      const star: Pt[] = Array.from({ length: 16 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2;
        const r = i % 2 ? 0.02 : i % 4 ? 0.04 : 0.066;
        return [Math.sin(a) * r, Math.cos(a) * r];
      });
      on(b, part(plate('pdstar', star, 0.012, 0.005), tr, { ...FRONT, ...GT }), 0, 0.62, 0.006, 'z');
      on(b, gem(rank >= 1 ? glowCol : 0x9aa0c8, 0.017, [0, 0, 0], out), 0, 0.62, 0.016, 'z');
      if (rank >= 1) {
        const o = { a0: -1.25, a1: 1.25, t: 0.36, h: 0.075 + rank * 0.008, lean: 1.1, sharp: 1.5 };
        put(crestGeo(`mg${rank}`, b, o, 'plate'), col, M, true);
        put(crestGeo(`mg${rank}`, b, o, 'rim', 0.0065), tr, GT);
      }
      if (rank >= 3) for (const a of [-0.95, 0.95]) on(b, gem(glowCol, 0.013, [0, 0, 0], out), a, 0.7, 0.008);
      break;
    }
    case 'leaf': {
      // Егерь: три яруса кованых листьев черепицей, у старших — золотой кант, жилки и ягода-камень
      const b: Bowl = { r: 0.136, sx: 1.12, sy: 0.86, sz: 1.12, out: 1.5, side: 1.42, neck: 1.0, flare: 0 };
      put(bowlGeo('lf', b, { rep: [3, 1], nu: 36, nv: 9 }), mul(col, 0.62), M, true);
      const row = (n: number, spread: number, t: number, l: number, w: number, lift: number, ph = 0): Blade[] =>
        Array.from({ length: n }, (_, i) => ({ a: ((i + ph - (n - 1) / 2) / Math.max(1, n - 1)) * spread, t, roll: 0, l: l * (1 - 0.12 * Math.abs((i + ph - (n - 1) / 2) / n)), w, up: 0.026, lift }));
      const tiers: [string, Blade[], number][] = [
        ['l0', row(6, 3.5, 0.62, 0.15, 0.092, 0.003), 0.74],
        ['l1', row(5, 2.8, 0.36, 0.14, 0.094, 0.011), 0.88],
        ['l2', row(3, 1.7, 0.1, 0.125, 0.092, 0.019), 1],
      ];
      for (const [nm, list, k] of tiers) {
        put(bladesOn(nm, b, 'leaf', list, 'body'), mul(col, k), { ...M, map: grainTex(), metal: rank >= 1 ? 0.6 : 0.25, rough: 0.38 }, true);
        if (rank >= 1) put(bladesOn(nm, b, 'leaf', list, 'rim'), tr, GT);
        put(bladesOn(nm, b, 'leaf', list, 'vein'), rank >= 1 ? tr : mul(col, 0.55), rank >= 1 ? GT : {});
      }
      if (rank >= 2) {
        on(b, gem(glowCol, 0.019, [0, 0, 0], out), 0, 0.06, 0.03);
        for (const a of [-0.5, 0.5]) on(b, part(G.sphere(0.012, 8, 6), tr, { ...FRONT, ...GT }), a, 0.13, 0.026);
      }
      break;
    }
    case 'spike': {
      // Вороний клинок: воронёная чаша с ребром, по ней — стальные перья в два ряда, сзади отогнуты три маховых пера-клинка
      const b: Bowl = { r: 0.15, sx: 1.12, sy: 0.86, sz: 1.14, out: 1.5, side: 1.45, neck: 1.0, point: 0.1, keel: 0.012, flare: 0.006 };
      put(bowlGeo('rv', b, { rep: [4, 1.4], nu: 56 }), col, M, true);
      put(bowlRim('rv', b, 0.0075), tr, GT);
      const row = (n: number, spread: number, t: number, l: number, w: number, lift: number): Blade[] =>
        Array.from({ length: n }, (_, i) => { const k = (i - (n - 1) / 2) / ((n - 1) / 2); return { a: (k * spread) / 2, t, roll: 0, l: l * (1 - 0.16 * Math.abs(k)), w, up: 0.02, lift }; });
      for (const [nm, list, k] of [['r0', row(9, 3.5, 0.72, 0.165, 0.074, 0.002), 0.85], ['r1', row(7, 2.9, 0.4, 0.14, 0.078, 0.009), 1.2]] as const) {
        put(bladesOn(nm, b, 'quill', list, 'body'), mix(mul(col, k * 1.2), tr, 0.1), { ...M, rough: 0.34 }, true);
        put(bladesOn(nm, b, 'quill', list, 'vein'), tr, GT);
      }
      // Маховые перья-клинки: из чаши вверх и наружу
      const n = rank >= 2 ? 3 : rank >= 1 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const k = i - (n - 1) / 2;
        const L = (0.15 + rank * 0.01) * (1 - 0.18 * Math.abs(k));
        const f = new THREE.Group();
        f.add(part(plate(`rvquill2${L.toFixed(3)}`, [[0, -0.02], [0.026, 0.0], [0.038, L * 0.35], [0.034, L * 0.66], [0.012, L], [-0.014, L * 0.86], [-0.026, L * 0.5], [-0.022, 0.0]], 0.012, 0.0055), rank >= 4 ? 0x1a1214 : mix(col, 0x8a94a8, 0.35), { ...FRONT, ...M, rough: 0.24 }));
        f.add(part(tube(`rvrach${L.toFixed(3)}`, [[0, 0, 0.004], [0.002, L * 0.5, 0.005], [0.01, L * 0.95, 0.002]], 0.0042, 0.0016, 5, 8), tr, { ...FRONT, ...GT }));
        const h = new THREE.Group();
        h.add(f);
        f.rotation.set(0, Math.PI / 2, 0);
        on(b, part(G.cyl(0.024, 0.03, 0.022, 12), tr, { ...FRONT, ...GT }), k * 0.8, 0.4, 0.006);
        on(b, h, k * 0.8, 0.4, 0.012);
        // Веером назад и вверх
        h.rotateX(k * 0.3);
        h.rotateZ(-0.28);
      }
      break;
    }
    case 'coins': {
      // Купец: маленькая чаша под узкое плечо, по ней — монеты черепицей, по краю — витой кант с подвесками
      const b: Bowl = { r: 0.132, sx: 1.08, sy: 0.84, sz: 1.1, out: 1.46, side: 1.4, neck: 1.0, flare: 0.01 };
      put(bowlGeo('tr', b, { rep: [3, 1.2], nu: 48, nv: 10 }), mix(cl, 0x140a08, 0.15), { map: rank >= 1 ? brocadeTex() : clothTex(), rough: 0.75 }, true);
      put(bowlRim('tr', b, 0.0095), tr, BR);
      const CR = 0.034;
      for (const [n, span, t, lift, k] of [[9, 3.5, 0.84, 0.004, 0.86], [7, 2.9, 0.56, 0.01, 1], [4, 1.7, 0.29, 0.016, 1.08]] as const) {
        if (rank < 1 && n === 4) continue;
        for (let i = 0; i < n; i++) {
          const a = ((i - (n - 1) / 2) / (n - 1)) * span;
          const c = coin(CR, mul(rank >= 1 ? tr : 0xb08a48, k), finest() && n < 9);
          // Черепицей: нижний край приподнят
          const h = new THREE.Group();
          c.rotation.x = -0.28;
          h.add(c);
          on(b, h, a, t, lift, 'z');
        }
      }
      on(b, part(rosetteGeo(0.03), tr, { ...FRONT, ...GT }), 0, 0.05, 0.012, 'z');
      if (rank >= 2) on(b, gem(glowCol, 0.016, [0, 0, 0], out), 0, 0.05, 0.022, 'z');
      // Подвески-монетки по краю
      if (rank >= 2) for (const a of [-1.2, -0.6, 0, 0.6, 1.2]) {
        const h = new THREE.Group();
        h.add(part(G.cyl(0.0022, 0.0022, 0.03, 4), tr, { pos: [0, -0.016, 0], ...FRONT, ...GT }));
        const c = coin(0.017, tr, false);
        c.position.y = -0.044;
        h.add(c);
        on(b, h, a, 1.02, 0.008, 'z');
      }
      break;
    }
    case 'moon': {
      // Тень: низкая чаша под детское плечо, на ней серп рогами вверх, из-под края — мягкие зубцы сукна
      const b: Bowl = { r: 0.128, sx: 1.08, sy: 0.8, sz: 1.1, out: 1.48, side: 1.4, neck: 1.0, flare: 0.008, point: 0.06 };
      const row = (n: number, spread: number, t: number, l: number, w: number, lift: number): Blade[] =>
        Array.from({ length: n }, (_, i) => { const q = (i - (n - 1) / 2) / ((n - 1) / 2); return { a: (q * spread) / 2, t, roll: 0, l: l * (1 - 0.14 * Math.abs(q)), w, up: 0.014, lift }; });
      const CMt: Mat = { map: rank >= 2 ? brocadeTex() : clothTex(), rough: 0.88, metal: 0 };
      for (const [nm, list, c] of [['m0', row(7, 3.5, 0.78, 0.155, 0.092, 0.001), mul(cl, 0.72)], ['m1', row(6, 3.1, 0.62, 0.13, 0.092, 0.006), cl]] as const) {
        put(bladesOn(nm, b, 'leaf', list, 'body'), c, CMt, true);
        put(bladesOn(nm, b, 'leaf', list, 'rim'), rank >= 1 ? tr : mix(cl, 0xffffff, 0.25), rank >= 1 ? GT : { rough: 0.8 });
      }
      put(bowlGeo('mn', b, { rep: [3, 1.2], nu: 52, nv: 11 }), col, M, true);
      put(bowlRim('mn', b, 0.0072), tr, GT);
      if (rank >= 1) put(bowlGeo('mnbd', b, { t0: 0.8, t1: 0.94, lift: 0.0025, a0: -1.9, a1: 1.9, nu: 40, nv: 2, rep: [14, 1] }), tr, BR);
      for (const a of [-1.3, -0.65, 0.65, 1.3]) on(b, stud(0.0085), a, 0.72);
      // Серп стоит на чаше: рога вверх и наружу
      const moon = new THREE.Group();
      moon.add(part(crescent(0.074 + rank * 0.006, 0.014, 0.005), rank >= 1 ? tr : mix(col, 0xffffff, 0.3), { ...FRONT, ...GT }));
      moon.rotation.z = Math.PI / 2;
      on(b, moon, 0, 0.44, 0.008, 'z');
      if (rank >= 2) on(b, gem(glowCol, 0.016, [0, 0, 0], out), 0, 0.4, 0.016, 'z');
      if (rank >= 3) for (const a of [-0.85, 0.85]) {
        const h = new THREE.Group();
        const c = bell(0.017, tr);
        c.position.y = -0.024;
        h.add(c);
        on(b, h, a, 1.0, 0.01, 'z');
      }
      break;
    }
    case 'boiler': {
      // Алхимик: клёпаная крышка куба, по краю латунный обруч; на макушке вентиль или стеклянный глазок с зельем
      const b: Bowl = { r: 0.136, sx: 1.1, sy: 0.84, sz: 1.1, out: 1.44, side: 1.38, neck: 1.0, flare: 0.012 };
      lames(rank >= 2 ? [[0.156, -0.02, 0.07, 2.5], [0.146, -0.07, 0.066, 2.3]] : [[0.152, -0.02, 0.07, 2.4]], 0.014);
      put(bowlGeo('al', b, { rep: [3, 1.2], nu: 52, nv: 11 }), col, M, true);
      put(bowlRim('al', b, 0.009), tr, GT);
      put(bowlGeo('albd', b, { t0: 0.74, t1: 0.94, lift: 0.0035, nu: 52, nv: 2, rep: [16, 1] }), tr, rank >= 2 ? BR : GT);
      const nst = fine() ? 11 : 7;
      for (let i = 0; i < nst; i++) on(b, stud(0.0095), ((i - (nst - 1) / 2) / (nst - 1)) * 3.5, 0.84, 0.004);
      // Шов куба: два гнутых ребра от макушки к краю
      for (const a of [-0.95, 0.95]) for (let i = 0; i < 4; i++) on(b, stud(0.007), a, 0.3 + i * 0.12, 0.001);
      if (rank < 1) on(b, part(rosetteGeo(0.032), tr, { ...FRONT, ...GT }), 0, 0.06, 0.004, 'z');
      else if (rank < 3) {
        // Вентиль: обод на четырёх спицах
        const w = new THREE.Group();
        w.add(part(G.cyl(0.012, 0.016, 0.03, 10), tr, { pos: [0, 0, 0.012], rot: [Math.PI / 2, 0, 0], ...FRONT, ...GT }));
        w.add(part(G.torus(0.042, 0.0075, Math.PI * 2, 7, 24), rank >= 2 ? cl : 0xb04030, { pos: [0, 0, 0.03], ...FRONT, metal: 0.4, rough: 0.4 }));
        for (const q of [0, Math.PI / 2]) w.add(part(G.cyl(0.0048, 0.0048, 0.084, 6), tr, { pos: [0, 0, 0.03], rot: [0, 0, q + 0.4], ...FRONT, ...GT }));
        on(b, w, 0, 0.3, 0.002, 'z');
      } else {
        // Глазок: за стеклом светится зелье
        const w = new THREE.Group();
        w.add(part(lathe('alporth', [[0.05, 0], [0.052, 0.012], [0.042, 0.018], [0.036, 0.012], [0.036, 0.004]], 22), tr, { ...BOTH, ...GT, rot: [Math.PI / 2, 0, 0] }));
        const o = new THREE.Mesh(G.halfSphere(0.037), toon(mul(glowCol, 0.6), { emissive: glowCol, emissiveIntensity: 0.85, rough: 0.1 }));
        o.rotation.x = Math.PI / 2;
        o.scale.set(1, 0.5, 1);
        o.position.z = 0.006;
        w.add(o);
        on(b, w, 0, 0.32, 0.002, 'z');
        for (const a of [-0.62, 0.62]) on(b, part(tube('alpipe', [[0, -0.03, 0.002], [0, -0.01, 0.018], [0, 0.02, 0.018], [0, 0.045, 0.002]], 0.0085, 0.0085, 7, 14), tr, { ...FRONT, ...GT }), a, 0.42, 0.002, 'z');
      }
      break;
    }
    case 'gilded': {
      // Призыватель: травлёная чаша с отогнутым венцом, из-под неё — перья в два ряда, на макушке — камень духа
      const b: Bowl = { r: 0.148, sx: 1.13, sy: 0.86, sz: 1.13, out: 1.42, side: 1.38, neck: 1.0, flare: 0.018 };
      const fe: Bowl = { ...b, r: 0.14, out: 1.7, side: 1.62 };
      const row = (n: number, spread: number, t: number, l: number, w: number, lift: number): Blade[] =>
        Array.from({ length: n }, (_, i) => { const k = (i - (n - 1) / 2) / ((n - 1) / 2); return { a: (k * spread) / 2, t, roll: 0, l: l * (1 - 0.14 * Math.abs(k)), w, up: 0.012, lift }; });
      for (const [nm, list, c] of [['g0', row(9, 3.6, 0.78, 0.18, 0.086, 0), mul(cl, 0.85)], ['g1', row(8, 3.3, 0.74, 0.125, 0.086, 0.008), mix(cl, glowCol, 0.42)]] as const) {
        put(bladesOn(nm, fe, 'quill', list, 'body'), c, { rough: 0.55, map: undefined }, true);
        put(bladesOn(nm, fe, 'quill', list, 'vein'), tr, GT);
      }
      put(bowlGeo('gd', b, { rep: [4, 1.4], nu: 52 }), col, rank >= 1 ? { ...M, map: engraveTex() } : M, true);
      put(bowlRim('gd', b, 0.009), tr, GT);
      put(bowlGeo('gdbd', b, { t0: 0.78, t1: 0.94, lift: 0.0025, nu: 52, nv: 2, rep: [22, 1] }), tr, BR);
      const o = { a0: -1.35, a1: 1.35, t: 0.46, h: 0.07 + rank * 0.006, lean: 0.8, sharp: 0.7 };
      put(crestGeo(`gd${rank}`, b, o, 'plate'), tr, { ...GT, map: engraveTex() }, true);
      put(crestGeo(`gd${rank}`, b, o, 'rim', 0.0075), tr, GT);
      on(b, part(rosetteGeo(0.044), tr, { ...FRONT, ...GT }), 0, 0.1, 0.002, 'z');
      on(b, gem(glowCol, 0.026, [0, 0, 0], out), 0, 0.1, 0.022);
      break;
    }
    case 'fur': {
      // Оборотень: на левом плече — пластина с клыками поверх шкуры, на правом — ремень с бляхой
      const lt = leatherTex();
      if (s > 0) {
        g.rotation.z = 0;
        const q = (rig.limb ?? 1) * 0.1;
        g.add(part(lathe(`wwarmbelt${q.toFixed(3)}`, [[q, -0.03], [q + 0.012, -0.024], [q + 0.012, 0.024], [q, 0.03]], 18), LEATHER, { pos: [-s * 0.012, -0.13, 0], ...FRONT, map: lt }));
        const bk = buckle(0.06, 0.055, tr, GT);
        bk.position.set(s * (q + 0.008), -0.13, 0);
        bk.rotation.y = (s * Math.PI) / 2;
        g.add(bk);
        break;
      }
      const furC = rank >= 3 ? 0xf0e8d8 : rank === 4 ? 0x5a1a14 : 0x7a6a58;
      const n = fine() ? 20 : 10;
      g.add(part(furRing('pdfur', 0.13, n, 0.17, 0.075, { flare: 0.75, seed: 4 }), mul(furC, 0.8), { pos: [0, 0.0, 0], ...FRONT, map: furTex() }));
      g.add(part(furRing('pdfur2', 0.11, n, 0.15, 0.07, { flare: 0.95, seed: 7 }), furC, { pos: [0, 0.055, 0], ...FRONT, map: furTex() }));
      // Кованая чаша с ребром и клёпаной каймой, клыки в оправах
      const b: Bowl = { r: 0.152, sx: 1.14, sy: 0.84, sz: 1.14, out: 1.5, side: 1.45, neck: 1.05, point: 0.1, keel: 0.012, flare: 0.012 };
      P.position.y = 0.03;
      put(bowlGeo('wf', b, { rep: [4, 1.4], nu: 56 }), col, M, true);
      put(bowlRim('wf', b, 0.0085), tr, GT);
      if (rank >= 2) put(bowlGeo('wfbd', b, { t0: 0.76, t1: 0.94, lift: 0.0025, a0: -1.9, a1: 1.9, nu: 44, nv: 2, rep: [16, 1] }), tr, BR);
      for (const a of [-1.5, -0.75, 0.75, 1.5]) on(b, stud(0.012), a, rank >= 2 ? 0.68 : 0.82);
      for (const [a, t] of [[0, 0.5], [0.85, 0.62], [-0.85, 0.62]] as const) {
        on(b, part(lathe('pdfangcup', [[0.041, -0.004], [0.036, 0.012], [0.031, 0.016], [0.03, 0.03], [0.026, 0.032]], 14), tr, { ...FRONT, ...GT }), a, t, 0);
        const f = part(tube('pdfang2', [[0, 0, 0], [0.004, 0.07, 0], [-0.03, 0.145, 0]], 0.027, 0.003, 9, 10), 0xf0e6cc, { ...FRONT, rough: 0.35 });
        on(b, f, a, t, 0.004);
      }
      g.add(part(lathe('wwarmbelt2', [[0.112, -0.022], [0.122, -0.016], [0.122, 0.016], [0.112, 0.022]], 18), LEATHER, { pos: [0, -0.11, 0], ...FRONT, map: lt }));
      break;
    }
    case 'round': {
      // Гном: тяжёлая кованая чаша, широкая плетёная кайма, толстые ламы и круглый умбон с камнем
      const b: Bowl = { r: 0.168, sx: 1.1, sy: 0.92, sz: 1.12, out: 1.55, side: 1.5, neck: 1.08, flare: 0.016 };
      put(bowlGeo('dw', b, { rep: [4, 1.4], nu: 52 }), col, M, true);
      put(bowlRim('dw', b, 0.011), tr, GT);
      put(bowlGeo('dwbd', b, { t0: 0.7, t1: 0.92, lift: 0.004, nu: 60, nv: 3, rep: [18, 1] }), tr, BR);
      for (const t of [0.69, 0.93]) put(pipeAlong(`dwbd${t}`, 60, (k) => bowlAt(b, k * Math.PI * 2, t, 0.004), 0.0055), tr, GT);
      lames([[0.164, -0.012, 0.058, 3.3], [0.15, -0.06, 0.056, 2.9]], 0.012);
      const boss = new THREE.Group();
      boss.add(part(lathe('dwpdboss2', [[0, 0.03], [0.022, 0.027], [0.032, 0.016], [0.044, 0.013], [0.05, 0.02], [0.06, 0.018], [0.068, 0]], 26), tr, { ...FRONT, ...GT }));
      for (let i = 0; i < 8; i++) boss.add(part(G.sphere(0.006, 6, 5), col, { pos: [Math.cos((i / 8) * 6.283) * 0.038, 0.017, Math.sin((i / 8) * 6.283) * 0.038], ...FRONT, ...M }));
      on(b, boss, 0, 0.36);
      for (let i = 0; i < 7; i++) on(b, stud(0.012), (i - 3) * 0.44, 0.6, 0);
      if (rank >= 2) on(b, gem(glowCol, 0.02, [0, 0, 0], out), 0, 0.36, 0.034);
      break;
    }
  }
}

// ============================================================ Знаки на груди

/** Знак класса на точке груди (0, y): ложится по наклону поверхности. */
export function emblem(kind: Emblem, B: Body, T: THREE.Group, out: Built, y: number, k: number, col: number, accent: number, glowCol: number, GT: Mat, rank: number, off = 0.02) {
  const g = new THREE.Group();
  const P = (geo: THREE.BufferGeometry, c: number, pos: V3 = [0, 0, 0], o: Mat = GT) => g.add(part(geo, c, { pos, outline: false, ...o }));
  switch (kind) {
    case 'crest':
      P(plate('crestshieldb', [[-0.066, 0.054], [0.066, 0.054], [0.066, -0.012], [0, -0.09], [-0.066, -0.012]], 0.01, 0.004), col);
      P(plate('crestshield', [[-0.05, 0.04], [0.05, 0.04], [0.05, -0.01], [0, -0.07], [-0.05, -0.01]], 0.01, 0.003), accent, [0, 0, 0.005], { metal: 0.3, rough: 0.35 });
      P(plate('crestchev', [[-0.04, -0.01], [0, 0.025], [0.04, -0.01], [0.04, -0.03], [0, 0.005], [-0.04, -0.03]], 0.01, 0.002), col, [0, 0, 0.012]);
      break;
    case 'star': {
      const pts: [number, number][] = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const r = i % 2 ? 0.026 : i % 4 ? 0.05 : 0.08;
        pts.push([Math.sin(a) * r, Math.cos(a) * r]);
      }
      P(plate('embstar', pts, 0.012, 0.005), col);
      P(G.torus(0.052, 0.005, Math.PI * 2, 5, 24), col);
      break;
    }
    case 'leaf':
      P(plate('embleafb', [[0, 0.09], [0.045, 0.05], [0.058, -0.01], [0.034, -0.062], [0, -0.086], [-0.034, -0.062], [-0.058, -0.01], [-0.045, 0.05]], 0.008, 0.003), col);
      P(plate('embleaf', [[0, 0.075], [0.035, 0.04], [0.045, -0.01], [0.025, -0.05], [0, -0.07], [-0.025, -0.05], [-0.045, -0.01], [-0.035, 0.04]], 0.01, 0.004), accent, [0, 0, 0.004], { rough: 0.45 });
      P(G.box(0.006, 0.13, 0.006), col, [0, 0, 0.011]);
      for (const sd of [-1, 1]) for (const yy of [0.025, -0.015]) {
        P(G.box(0.004, 0.036, 0.005), col, [sd * 0.013, yy, 0.011]);
        g.children[g.children.length - 1].rotation.z = -sd * 0.8;
      }
      break;
    case 'raven':
      // Три пера веером над камнем
      for (const a of [-0.75, 0.75, -0.38, 0.38, 0]) {
        P(plate('embquill', [[0, -0.012], [0.013, 0.014], [0.021, 0.05], [0.013, 0.058], [0.016, 0.076], [0, 0.112], [-0.016, 0.086], [-0.021, 0.05], [-0.012, 0.014]], 0.01, 0.003), col, [0, -0.045, a ? 0.004 - Math.abs(a) * 0.006 : 0.008]);
        g.children[g.children.length - 1].rotation.z = a;
      }
      P(G.sphere(0.017, 10, 8), accent, [0, -0.052, 0.014], { rough: 0.3, metal: 0.2 });
      break;
    case 'sun': {
      P(lathe('embsun', [[0, 0.016], [0.03, 0.013], [0.045, 0.004], [0.047, 0]], 18), col, [0, 0, 0]);
      g.children[g.children.length - 1].rotation.x = Math.PI / 2;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const L = i % 2 ? 0.034 : 0.052;
        g.add(part(plate(`embray${i % 2}`, [[-0.011, 0], [0.011, 0], [0, L]], 0.008, 0.003), col, { pos: [Math.sin(a) * 0.05, Math.cos(a) * 0.05, 0], rot: [0, 0, -a], outline: false, ...GT }));
      }
      break;
    }
    case 'claw':
      for (let i = 0; i < 3; i++) P(plate('embclaw2', [[-0.01, 0.07], [0.008, 0.075], [0.012, -0.01], [0.0, -0.085], [-0.004, -0.02]], 0.014, 0.005), col, [(i - 1) * 0.04, 0, 0], { rough: 0.35 });
      g.children.forEach((c) => (c.rotation.z = 0.35));
      break;
    case 'rune':
      P(block(0.13, 0.13, 0.014, 0.008), col);
      P(block(0.096, 0.096, 0.016, 0.004), accent, [0, 0, 0.003], { metal: 0.2, rough: 0.4 });
      P(plate('embrune', [[-0.008, 0.03], [0.008, 0.03], [0.008, 0.0], [0.026, -0.025], [0.014, -0.032], [0, -0.012], [-0.014, -0.032], [-0.026, -0.025], [-0.008, 0.0]], 0.008, 0.002), col, [0, 0, 0.013]);
      for (const x of [-0.05, 0.05]) for (const yy of [-0.05, 0.05]) P(G.sphere(0.008, 6, 5), col, [x, yy, 0.008]);
      break;
  }
  if (kind === 'moon') {
    // Серп с подвешенной звёздочкой: рога обнимают её
    const m = part(crescent(0.082, 0.014, 0.005), col, { ...FRONT, ...GT });
    m.rotation.z = 0.5;
    g.add(m);
    P(crescent(0.094, 0.006, 0.002), accent, [-0.002, 0, -0.006], { rough: 0.5 });
    g.children[g.children.length - 1].rotation.z = 0.5;
    const st: [number, number][] = Array.from({ length: 8 }, (_, i) => { const q = (i / 8) * Math.PI * 2; const rr = i % 2 ? 0.01 : 0.028; return [Math.sin(q) * rr, Math.cos(q) * rr]; });
    P(plate('embmoonst', st, 0.01, 0.004), col, [0.024, 0.014, 0.004]);
  }
  if (kind === 'flask') {
    // Фиал в латунном ободе: за стеклом — живая вода, по краю заклёпки
    P(lathe('embflb', [[0, 0.006], [0.078, 0.006], [0.088, 0.003], [0.09, 0]], 32), accent, [0, 0, 0], { metal: 0.35, rough: 0.45 });
    g.children[g.children.length - 1].rotation.x = Math.PI / 2;
    P(G.torus(0.086, 0.0085, Math.PI * 2, 7, 40), col);
    for (let i = 0; i < 8; i++) P(G.sphere(0.0062, 6, 5), col, [Math.sin(i * 0.785 + 0.39) * 0.071, Math.cos(i * 0.785 + 0.39) * 0.071, 0.008]);
    P(plate('embflask', [[-0.013, 0.052], [0.013, 0.052], [0.013, 0.02], [0.038, -0.006], [0.042, -0.03], [0.026, -0.052], [-0.026, -0.052], [-0.042, -0.03], [-0.038, -0.006], [-0.013, 0.02]], 0.014, 0.005), col, [0, 0, 0.01]);
    const w = new THREE.Mesh(plate('embflaskw', [[0.03, -0.01], [0.034, -0.029], [0.021, -0.045], [-0.021, -0.045], [-0.034, -0.029], [-0.03, -0.01], [-0.012, -0.004], [0.01, -0.014]], 0.012, 0.003), toon(mul(glowCol, 0.75), { emissive: glowCol, emissiveIntensity: 0.55, rough: 0.2 }));
    w.position.z = 0.0155;
    g.add(w);
    P(plate('embflc', [[-0.019, 0.062], [0.019, 0.062], [0.019, 0.05], [-0.019, 0.05]], 0.018, 0.003), col, [0, 0, 0.011]);
  }
  if (kind === 'scales') {
    // Весы торгового дома: медаль с канатным ободом
    P(lathe('embscd', [[0, 0.008], [0.082, 0.008], [0.09, 0.004], [0.092, 0]], 32), accent, [0, 0, 0], { metal: 0.35, rough: 0.45 });
    g.children[g.children.length - 1].rotation.x = Math.PI / 2;
    P(G.torus(0.09, 0.0085, Math.PI * 2, 6, 40), col);
    P(G.box(0.01, 0.112, 0.01), col, [0, -0.002, 0.013]);
    P(G.box(0.05, 0.011, 0.012), col, [0, -0.058, 0.013]);
    P(plate('embscb', [[-0.064, 0.026], [-0.03, 0.04], [0, 0.036], [0.03, 0.04], [0.064, 0.026], [0.064, 0.019], [0.03, 0.031], [0, 0.026], [-0.03, 0.031], [-0.064, 0.019]], 0.01, 0.002), col, [0, 0, 0.013]);
    for (const sd of [-1, 1]) {
      for (const e of [-1, 1]) {
        P(G.box(0.003, 0.052, 0.004), col, [sd * 0.05 + e * 0.01, -0.002, 0.012]);
        g.children[g.children.length - 1].rotation.z = e * 0.36;
      }
      P(plate('embscp', [[-0.024, 0], [0.024, 0], [0.016, -0.013], [0, -0.017], [-0.016, -0.013]], 0.012, 0.002), col, [sd * 0.05, -0.027, 0.013]);
    }
    P(G.sphere(0.012, 8, 6), col, [0, 0.058, 0.014]);
  }
  if (rank >= 2 && kind !== 'flask') {
    const gm = new THREE.Mesh(G.ico(0.016, 0), toon(glowCol, { emissive: glowCol, emissiveIntensity: 0.9 }));
    gm.position.set(0, 0, 0.022);
    g.add(gm);
  }
  seat(g, B, 0, y, off);
  g.scale.setScalar(k);
  add(T, out, g);
}

// ============================================================ Низ доспеха

/** Полотнище, что висит от пояса (табард, фартук, повязка): перед — на пружине, шагает вместе с ногами. */
/** Мягкий подол: качается от шага и ложится на бёдра и голени (HeroModel.addCling). */
const drapes = <T extends THREE.Object3D>(o: T): T => {
  o.userData.hang = 'skirt';
  return o;
};

function panel(B: Body, out: Built, T: THREE.Group, name: string, a: number, half: number, y0: number, y1: number, flare: number, off: number, col: number, cm: Mat, tr: number, tm: Mat, o: { folds?: number; point?: number; hemH?: number } = {}) {
  const { folds = 6, point = 0, hemH = 0.05 } = o;
  const g = new THREE.Group();
  const low = (x: number) => y1 - point * (1 - Math.abs(x - a) / half);
  const len = y0 - y1;
  const base = { a0: a - half, a1: a + half, y0, y1: low, flare, folds, nu: 14 };
  g.add(part(B.tail(`${name}`, { ...base, off, amp: 0.01 }), col, { ...BOTH, ...cm }));
  if (hemH) g.add(part(B.tail(`${name}h`, { ...base, off: off + 0.004, amp: 0.01, v0: 1 - hemH / len, v1: 1.01, rep: [Math.max(2, Math.round((half * 0.6) / hemH)), 1] }), tr, { ...BOTH, ...tm }));
  for (const sd of [-1, 1]) {
    const e = 0.035;
    g.add(part(B.tail(`${name}e${sd}`, { ...base, a0: sd > 0 ? a + half - e : a - half - 0.004, a1: sd > 0 ? a + half + 0.004 : a - half + e, off: off + 0.003, amp: 0.01, nu: 2, v0: 0.02, v1: 1 }), tr, { ...BOTH, ...tm, map: undefined }));
  }
  g.userData.hang = Math.cos(a) >= 0 ? 'front' : 'back';
  add(T, out, g);
  return g;
}

export function skirt(kind: Skirt, B: Body, rig: Rig, out: Built, col: number, tr: number, cl: number, M: Mat, GT: Mat, rank: number, metalish: boolean, caped = false, lift = 0) {
  const T = rig.torso;
  const cm: Mat = { map: rank >= 2 ? brocadeTex() : clothTex(), rough: 0.85 };
  const braid: Mat = { map: braidTex(), metal: 0.5, rough: 0.45 };
  // Поверх набедренника ткань лежит с запасом
  const up = metalish ? 0.034 : lift;
  /** Стальная набедренная пластина в три ламы. */
  const tasset = (a: number, w = 0.17, h = 0.24) => {
    const tg = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const y = -i * h * 0.3;
      const x = (w / 2) * (1 - i * 0.07);
      tg.add(part(plate(`tas${w}${i}`, [[-x, 0], [x, 0], [x * 0.97, -h * 0.36], [0, -h * (i === 2 ? 0.46 : 0.4)], [-x * 0.97, -h * 0.36]], 0.018, 0.007), col, { pos: [0, y, -i * 0.008], ...FRONT, ...M }));
      tg.add(part(plate(`tasr${w}${i}`, [[-x * 0.97, -h * 0.33], [0, -h * (i === 2 ? 0.43 : 0.37)], [x * 0.97, -h * 0.33], [x * 0.97, -h * 0.37], [0, -h * (i === 2 ? 0.475 : 0.415)], [-x * 0.97, -h * 0.37]], 0.022, 0.003), tr, { pos: [0, y, -i * 0.008 + 0.002], ...FRONT, ...GT }));
    }
    for (const x of [-w * 0.34, w * 0.34]) tg.add(part(G.sphere(0.011, 6, 5), tr, { pos: [x, -0.022, 0.012], ...FRONT, ...GT }));
    const hold = new THREE.Group();
    hold.add(tg);
    tg.rotation.x = 0.1;
    hold.position.set(...B.P(a, 0.05, 0.05));
    hold.rotation.y = a;
    hold.userData.hang = 'side';
    add(T, out, hold);
  };
  switch (kind) {
    case 'tabard': {
      const f = panel(B, out, T, `tabf${up}`, 0, 0.55, 0.06, -0.34, 0.1, 0.045 + up, cl, cm, tr, braid, { point: 0.05 });
      if (!caped) panel(B, out, T, `tabb${up}`, Math.PI, 0.6, 0.06, -0.36, 0.1, 0.045 + up, cl, cm, tr, braid, { point: 0.05 });
      // Герб на передней поле
      const crest = new THREE.Group();
      crest.add(part(plate('crestshield', [[-0.05, 0.04], [0.05, 0.04], [0.05, -0.01], [0, -0.07], [-0.05, -0.01]], 0.01, 0.003), tr, { ...FRONT, ...GT }));
      crest.add(part(plate('crestchev', [[-0.04, -0.01], [0, 0.025], [0.04, -0.01], [0.04, -0.03], [0, 0.005], [-0.04, -0.03]], 0.01, 0.002), cl, { pos: [0, 0, 0.004], outline: false }));
      crest.position.set(0, -0.13, B.S(0, 0.06) + 0.045 + up + 0.053);
      crest.rotation.x = -0.24;
      f.add(crest);
      if (metalish) for (const a of [-1.0, 1.0]) tasset(a);
      break;
    }
    case 'robe':
      // У мага своя мантия: поверх неё — только набедренные ламы
      if (metalish) for (const a of [-1.15, 1.15]) tasset(a, 0.15, 0.2);
      break;
    case 'leaf': {
      const leaf: Pt[] = [[-0.05, 0], [0.05, 0], [0.062, -0.09], [0.036, -0.19], [0, -0.25], [-0.036, -0.19], [-0.062, -0.09]];
      const big = leaf.map(([x, y]) => [x * 1.14, y * 1.05 + 0.004] as Pt);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const tg = new THREE.Group();
        tg.add(part(plate('leaftasset3', leaf, 0.016, 0.006), i % 2 ? col : mul(col, 0.82), { ...FRONT, ...M }));
        if (rank >= 1) tg.add(part(plate('leaftassetr', big, 0.008, 0.003), tr, { pos: [0, 0, -0.006], ...FRONT, ...GT }));
        tg.add(part(G.box(0.007, 0.2, 0.007), tr, { pos: [0, -0.105, 0.009], ...FRONT, ...GT }));
        for (const sd of [-1, 1]) for (const y of [-0.06, -0.12]) tg.add(part(G.box(0.005, 0.05, 0.006), tr, { pos: [sd * 0.02, y, 0.009], rot: [0, 0, sd * 0.8], ...FRONT, ...GT }));
        tg.rotation.x = -0.18;
        const h = new THREE.Group();
        h.add(tg);
        h.position.set(...B.P(a, 0.07, 0.036 + (i % 2) * 0.012));
        h.rotation.y = a;
        h.userData.hang = Math.cos(a) > 0.3 ? 'front' : Math.cos(a) < -0.3 ? 'back' : 'side';
        add(T, out, h);
      }
      break;
    }
    case 'rags':
      // Рваные полы: неровный край языками, красная кромка
      for (const [a, h] of [[0, 0.46], [1.15, 0.36], [2.15, 0.44], [-2.15, 0.42], [-1.15, 0.38], [Math.PI, 0.5]] as const) {
        const g = new THREE.Group();
        const tongue = (x: number) => 0.07 - h * (0.72 + 0.28 * Math.pow(Math.abs(Math.sin((x - a) * 6.5 + h * 20)), 0.6));
        const o = { a0: a - 0.5, a1: a + 0.5, y0: 0.07, y1: tongue, flare: 0.1, folds: 7, amp: 0.012, nu: 20, off: 0.028 + (Math.abs(a) > 1 && Math.abs(a) < 2 ? 0.012 : 0) };
        const nm = `rag${a.toFixed(1)}`;
        g.add(part(B.tail(nm, o), cl, { ...BOTH, ...cm }));
        g.add(part(B.tail(`${nm}h`, { ...o, off: o.off + 0.004, v0: 0.93, v1: 1.01 }), tr, { ...BOTH, rough: 0.6 }));
        g.userData.hang = Math.abs(a) < 0.5 ? 'front' : Math.abs(a) > 2 ? 'back' : 'skirt';
        add(T, out, g);
      }
      if (metalish) for (const a of [-1.0, 1.0]) tasset(a, 0.15, 0.22);
      break;
    case 'sash':
      // Длинная пола до колен с тесьмой и две боковые, кисти по углам
      for (const [a, half, h] of [[0, 0.42, 0.52], [-1.25, 0.34, 0.4], [1.25, 0.34, 0.4], [Math.PI, 0.6, 0.5]] as const) {
        if (caped && a === Math.PI) continue;
        const g = panel(B, out, T, `sash${a.toFixed(1)}${up}`, a, half, 0.07, 0.07 - h, 0.1, 0.038 + up + (a === 0 ? 0.01 : 0), cl, cm, tr, braid, { point: a === 0 ? 0.06 : 0 });
        if (a === 0 && rank >= 1) {
          const d = part(plate('sashdia', [[0, 0.05], [0.03, 0], [0, -0.05], [-0.03, 0]], 0.012, 0.004), tr, { pos: [0, -0.2, B.S(0, 0.07) + 0.048 + up + 0.066], rot: [-0.18, 0, 0], ...FRONT, ...GT });
          g.add(d);
        }
      }
      break;
    case 'kaftan':
      // Полы кафтана расходятся от живота: две спереди, одна сзади; тесьма, монетки по углам
      for (const [a, half, h] of [[caped ? -1.3 : -1.14, caped ? 0.95 : 0.8, 0.5], [caped ? 1.3 : 1.14, caped ? 0.95 : 0.8, 0.5], [Math.PI, 1.25, 0.54]] as const) {
        if (caped && a === Math.PI) continue;
        const g = panel(B, out, T, `kaft${a.toFixed(1)}${up}`, a, half, 0.07, 0.07 - h, 0.13, 0.032 + up, cl, cm, tr, braid, { point: 0, folds: 7, hemH: 0.06 });
        g.userData.hang = a === Math.PI ? 'back' : 'skirt';
        if (a !== Math.PI && rank >= 1) for (let i = 0; i < 4; i++) {
          const c = coin(0.02, tr, false);
          const q = a - Math.sign(a) * (half - 0.07);
          c.position.set(...B.P(q, 0.07, 0.05 + up + 0.13 * ((0.08 + i * 0.11) / h)));
          c.position.y = 0.0 - i * 0.105;
          c.rotation.y = q;
          g.add(c);
        }
      }
      break;
    case 'apron': {
      // Фартук спереди, по бокам и сзади — полы сюртука с тесьмой; у фартука накладной карман с клапаном
      for (const [a, half, h] of [[1.75, 0.62, 0.42], [-1.75, 0.62, 0.42], [Math.PI, 0.8, 0.46]] as const) {
        if (caped && a === Math.PI) continue;
        const g = panel(B, out, T, `apc${a.toFixed(1)}${up}`, a, half, 0.07, 0.07 - h, 0.12, 0.028 + up + (a === Math.PI ? 0.006 : 0), cl, cm, tr, braid, { folds: 7, hemH: 0.045 });
        g.userData.hang = a === Math.PI ? 'back' : 'skirt';
      }
      const hide = metalish || rank === 1 ? mul(mix(rank === 1 ? 0x8a5a34 : col, 0x3a2214, rank === 1 ? 0.35 : 0.72), 0.95) : col;
      const g = panel(B, out, T, `apron${up}`, 0, 0.86, 0.08, -0.47, 0.1, 0.037 + up, hide, { map: rank >= 2 ? grainTex() : leatherTex(), rough: 0.7 }, rank >= 1 ? tr : mul(hide, 0.7), rank >= 1 ? braid : { map: leatherTex(), rough: 0.75 }, { folds: 3, hemH: 0.035 });
      const at = (y: number) => 0.045 + up + 0.1 * ((0.08 - y) / 0.55);
      for (const s of [-1, 1]) {
        const p = new THREE.Group();
        p.add(part(plate('appock', [[-0.052, 0.045], [0.052, 0.045], [0.049, -0.05], [0.03, -0.062], [-0.03, -0.062], [-0.049, -0.05]], 0.012, 0.005), mul(hide, 0.86), { ...FRONT, map: leatherTex(), rough: 0.75 }));
        p.add(part(plate('appockf', [[-0.056, 0.052], [0.056, 0.052], [0.054, 0.018], [0, 0.0], [-0.054, 0.018]], 0.012, 0.005), mul(hide, 0.74), { ...FRONT, map: leatherTex(), rough: 0.75, pos: [0, 0, 0.008] }));
        p.add(part(G.halfSphere(0.008), tr, { ...FRONT, ...GT, pos: [0, 0.016, 0.014], rot: [Math.PI / 2, 0, 0] }));
        p.position.set(...B.P(s * 0.42, -0.14, at(-0.14)));
        p.position.y = -0.14;
        p.rotation.set(-0.17, s * 0.42, 0, 'YXZ');
        g.add(p);
      }
      if (metalish) for (const a of [-1.2, 1.2]) tasset(a, 0.14, 0.2);
      break;
    }
    case 'dags':
      // Полы ночного пальто: зубцами, спереди распахнуты, задние длиннее; по краю — строчка или лунный кант
      for (const [a, half, h] of [[0.92, 0.5, 0.34], [-0.92, 0.5, 0.34], [1.85, 0.46, 0.42], [-1.85, 0.46, 0.42], [Math.PI, 0.62, 0.5]] as const) {
        if (caped && a === Math.PI) continue;
        const g = panel(B, out, T, `dag${a.toFixed(1)}${up}`, a, half, 0.07, 0.07 - h, 0.11, 0.034 + up + (Math.abs(a) > 1.5 && a !== Math.PI ? 0.008 : 0), Math.abs(a) > 1.5 && a !== Math.PI ? mul(cl, 0.82) : cl, cm, rank >= 1 ? tr : mix(cl, 0xffffff, 0.22), rank >= 1 ? braid : { rough: 0.8 }, { point: 0.1, folds: 3, hemH: 0.03 });
        g.userData.hang = a === Math.PI ? 'back' : 'skirt';
        if (rank >= 2 && a !== Math.PI) {
          const m = part(crescent(0.022, 0.006, 0.002), tr, { ...FRONT, ...GT });
          m.position.set(...B.P(a, 0.07, 0.04 + up + 0.08));
          m.position.y = 0.07 - h * 0.72;
          m.rotation.set(-0.2, a, 0.5, 'YXZ');
          g.add(m);
        }
      }
      if (metalish) for (const a of [-1.15, 1.15]) tasset(a, 0.13, 0.17);
      break;
    case 'loin':
      for (const back of caped ? [0] : [0, 1]) {
        const g = panel(B, out, T, `loin${back}`, back ? Math.PI : 0, 0.48, 0.07, -0.34, 0.08, 0.035, cl, { map: grainTex(), rough: 0.7 }, tr, { ...GT, metal: rank >= 1 ? 0.8 : 0 }, { point: 0.06, hemH: rank >= 1 ? 0.024 : 0, folds: 4 });
        if (!back) for (let i = 0; i < 5; i++) {
          const a = -0.32 + i * 0.16;
          const c = part(G.cone(0.016, 0.075, 6), 0xf0e6cc, { ...FRONT, rough: 0.35 });
          c.position.set(...B.P(a, 0.045, 0.056));
          c.rotation.set(Math.PI, 0, 0);
          g.add(c);
        }
      }
      break;
    case 'kilt':
      // Пластинчатый килт гнома: три пояса пластин внахлёст, у каждого кант и клёпки
      for (let i = 0; i < 3; i++) {
        const y0 = 0.09 - i * 0.085;
        const y1 = y0 - 0.115;
        const off = 0.03 + i * 0.012;
        const nm = `kilt${i}`;
        add(T, out, part(B.tail(nm, { a0: -Math.PI, a1: Math.PI, y0, y1, flare: 0.035, off, folds: 14, amp: metalish ? 0.006 : 0.012, nu: 56, rep: [8, 1] }), metalish ? (i % 2 ? mul(col, 0.88) : col) : cl, { ...BOTH, ...(metalish ? M : { map: grainTex() }) }));
        add(T, out, part(B.tail(`${nm}h`, { a0: -Math.PI, a1: Math.PI, y0, y1, flare: 0.035, off: off + 0.006, folds: 14, amp: metalish ? 0.006 : 0.012, nu: 56, v0: 0.84, v1: 1.02, rep: [16, 1] }), tr, { ...BOTH, ...(i === 2 ? { ...GT, map: braidTex() } : GT) }));
      }
      break;
  }
}

// ============================================================ Общие детали

/** Ремень с пряжкой по фигуре. */
function belt(B: Body, T: THREE.Group, out: Built, y: number, w: number, off: number, col: number, tr: number, GT: Mat, size = 1) {
  add(T, out, part(B.skin(`belt${y}|${w}|${off}`, { top: y + w / 2, low: y - w / 2, off: (_a, _y, v) => (v < 0.01 || v > 0.99 ? off - 0.03 : off + 0.006 * Math.sin(v * Math.PI)), nv: 7, rep: [6, 0.34] }), col, { ...FRONT, map: leatherTex(), rough: 0.6 }));
  if (fine()) for (const [k, sd] of [['t', 1], ['b', -1]] as const) add(T, out, part(B.pipe(`belt${k}${y}|${w}|${off}`, ringLine(() => y + sd * (w / 2 - 0.004)), 0.005, off + 0.002, 48), mul(col, 0.7), FRONT));
  const bk = buckle(0.1 * size, (w + 0.022) * size, tr, GT);
  add(T, out, seat(bk, B, 0, y, off + 0.016));
}

/** Стальная рука: рукавная пластина, налокотник с крылом, наруч с раструбом и кантом. */
function armPlates(rig: Rig, arm: THREE.Group, fore: THREE.Group, s: number, out: Built, st: number, tr: number, M: Mat, GT: Mat, rank: number, upper: boolean) {
  const L = rig.foreLen;
  const k = Math.round((rig.limb ?? 1) * 50) / 50;
  const kc = +(1 + (k - 1) * 0.6).toFixed(3);
  const F = (o: THREE.Object3D) => add(fore, out, o);
  if (upper) {
    add(arm, out, part(lathe(`rere${k}`, [[0.076 * k, -0.3], [0.09 * k, -0.285], [0.093 * k, -0.2], [0.098 * k, -0.12]], 16), st, { ...FRONT, ...M }));
    // Налокотник: чашка с ребром, поперечная лама и раковина-веер снаружи
    F(part(G.sphere(0.078 * k, 16, 12), st, { pos: [0, 0.0, -0.022], scale: [1.05, 0.88, 1.12], ...FRONT, ...M }));
    F(part(G.torus(0.08 * k, 0.0085, Math.PI * 2, 6, 24), tr, { pos: [0, 0, -0.018], rot: [Math.PI / 2, 0, 0], scale: [1.06, 1.12, 1], ...FRONT, ...GT }));
    const fan = new THREE.Group();
    fan.add(part(fanGeo(0.066), st, { ...BOTH, ...M }));
    fan.add(part(pipeAlong('fanrim', 36, (q) => { const a = (q - 0.5) * 2.5; const rib = Math.abs(Math.cos(a * 3.6)); const R = 0.066 * (1 - 0.13 * (1 - rib)); return [Math.cos(a) * R, Math.sin(a) * R, 0.066 * (0.2 * Math.sin(Math.PI * 1) + 0.1 * rib)]; }, 0.004), tr, { ...FRONT, ...GT }));
    fan.add(part(rosetteGeo(0.02), tr, { pos: [0.004, 0, 0.012], ...FRONT, ...GT }));
    fan.position.set(s * 0.084 * k, 0, -0.006);
    // Лицом наружу, раскрыт вперёд, к сгибу локтя
    fan.rotation.y = (s * Math.PI) / 2;
    if (s > 0) fan.rotateZ(Math.PI);
    F(fan);
  }
  F(part(lathe(`vamb${k}`, [[0.056 * k, -0.86], [0.064 * k, -0.8], [0.062 * k, -0.7], [0.075 * k, -0.4], [0.082 * k, -0.24], [0.08 * k, -0.18]], 18), st, { scale: [1, L, 1], ...FRONT, ...M }));
  for (const [y, r] of [[0.19, 0.081], [0.72, 0.064]] as const) F(part(G.torus(r * k, 0.0075, Math.PI * 2, 5, 20), tr, { pos: [0, -L * y, 0], rot: [Math.PI / 2, 0, 0], ...FRONT, ...GT }));
  // Продольное ребро и раструб перчатки
  F(part(tube(`vambridge${k}${s}`, [[s * 0.08 * k, -0.22 * L, 0], [s * 0.075 * k, -0.45 * L, 0], [s * 0.062 * k, -0.7 * L, 0]], 0.009, 0.006, 5, 8), tr, { ...FRONT, ...GT }));
  F(part(lathe(`gcuff${k}`, [[0.058 * k, 0], [0.07 * k, -0.02], [0.086 * kc, -0.066], [0.091 * kc, -0.084], [0.085 * kc, -0.09]], 18), st, { pos: [0, -L * 0.76, 0], ...BOTH, ...M }));
  F(part(G.torus(0.089 * kc, 0.0075, Math.PI * 2, 5, 20), tr, { pos: [0, -L * 0.76 - 0.086, 0], rot: [Math.PI / 2, 0, 0], ...FRONT, ...GT }));
  // Травлёная золочёная накладка по наружной стороне и клёпки у раструба
  if (rank >= 2) F(part(lathe(`vambgilt${k}`, [[0.0655 * k, -0.68], [0.0785 * k, -0.4], [0.0845 * k, -0.25]], 8, (s * Math.PI) / 2 - 0.62, 1.24), tr, { scale: [1, L, 1], ...FRONT, ...GT, map: engraveTex() }));
  if (fine()) for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    F(part(G.sphere(0.0062, 6, 5), tr, { pos: [Math.sin(a) * 0.083 * kc, -L * 0.76 - 0.062, Math.cos(a) * 0.083 * kc], ...FRONT, ...GT }));
  }
}

/** Плащ за спиной: полотнище складками, тесьма по низу; подвешивается на цепочку пружин (userData.cape). */
export function buildCape(B: Body, T: THREE.Group, out: Built, col: number, tr: number, o: { half?: number; y1?: number | ((a: number) => number); off?: number; map?: THREE.Texture; hem?: boolean; flare?: number; name?: string } = {}) {
  const { half = 0.95, y1 = -0.46, off = 0.05, map = brocadeTex(), hem = true, flare = 0.17, name = 'cape' } = o;
  const b = { a0: Math.PI - half, a1: Math.PI + half, y0: 0.73, y1, flare, folds: 9, amp: 0.026, nu: 34, nv: 14 };
  const m = part(B.tail(name, { ...b, off, rep: [3, 3] }), col, { ...BOTH, map, rough: 0.85 });
  m.userData.cape = true;
  add(T, out, m);
  if (hem) {
    const h = part(B.tail(`${name}h`, { ...b, off: off + 0.005, v0: 0.94, v1: 1.004, nv: 2, rep: [16, 1] }), tr, { ...BOTH, map: braidTex(), metal: 0.5, rough: 0.45 });
    h.userData.cape = true;
    add(T, out, h);
  }
  // Застёжки-фибулы на ключицах
  for (const s of [-1, 1]) {
    const g = new THREE.Group();
    g.add(part(lathe('fibula', [[0.03, 0.006], [0.042, 0.01], [0.05, 0.008], [0.054, 0]], 22), tr, { rot: [Math.PI / 2, 0, 0], ...FRONT, metal: 0.95, rough: 0.26 }), part(rosetteGeo(0.036), tr, { pos: [0, 0, 0.004], ...FRONT, metal: 0.95, rough: 0.26 }));
    g.scale.setScalar(0.72);
    add(T, out, seat(g, B, s * 0.8, 0.69, Math.min(off, 0.05)));
  }
}

/** Стоячий ворот: под шлемом и капюшоном он ниже и уже (`HeroModel.setEquip`), иначе проходит сквозь них. */
export function highCollar<T extends THREE.Object3D>(o: T): T {
  o.userData.collar = true;
  return o;
}

/** Ворот-крыло вороньего клинка: сзади низкий, чтобы хвост волос лежал поверх, спереди два острых крыла к скулам. */
export function wingCollar(T: THREE.Group, out: Built, col: number, tr: number, cm: Mat, tm: Mat, h = 1) {
  const g0 = 0.5;
  const top = (a: number) => (0.085 + 0.095 * Math.pow(Math.max(0, Math.cos(a) * 0.5 + 0.5), 1.6)) * h;
  const at = (u: number, v: number, off = 0): V3 => {
    const a = g0 + (Math.PI * 2 - g0 * 2) * u;
    const R = 0.196 + off + 0.022 * v + 0.05 * v * v * (0.45 + 0.55 * Math.max(0, Math.cos(a)));
    return [Math.sin(a) * R * 1.06, 0.71 + top(a) * v, Math.cos(a) * R];
  };
  const nu = fine() ? 44 : 20;
  const A = (o: THREE.Object3D) => add(T, out, highCollar(o));
  A(part(sheet(`wingcol|${h}`, nu, 6, (u, v) => at(u, 1 - v), [4, 0.6]), col, { ...BOTH, ...cm }));
  A(part(sheet(`wingcolin|${h}`, nu, 6, (u, v) => at(1 - u, 1 - v, -0.006), [4, 0.6]), mul(col, 0.6), { ...FRONT, ...cm }));
  // Кант: вверх по переднему краю, вдоль верха и вниз
  A(part(pipeAlong(`wingcolr|${h}`, 80, (k) => (k < 0.15 ? at(0, k / 0.15) : k > 0.85 ? at(1, (1 - k) / 0.15) : at((k - 0.15) / 0.7, 1)), 0.0062), tr, { ...FRONT, ...tm }));
}

/** Меховой ворот: два яруса прядей вокруг шеи. */
export function furCollar(T: THREE.Group, out: Built, col: number, k = 1) {
  const n = fine() ? 24 : 12;
  for (const [y, r, l, c, sd] of [[0.73, 0.21, 0.17, mul(col, 0.82), 3], [0.79, 0.155, 0.15, col, 8]] as const)
    add(T, out, part(furRing(`collar${sd}`, r * k, n, l, 0.075, { flare: 0.95, zScale: 0.92, seed: sd, front: 0.55 }), c, { pos: [0, y, 0], ...FRONT, map: furTex() }));
}

// ============================================================ Латы

function buildPlate(B: Body, rig: Rig, r: Rarity, cls: HeroClass, out: Built, amulet = false): number {
  const rank = RANK[r];
  const S = STYLE[cls];
  const st = S.steel[r];
  const tr = S.trim[r];
  const cl = S.cloth[r];
  const T = rig.torso;
  const A = (o: THREE.Object3D) => add(T, out, o);
  const M: Mat = { metal: 0.8, rough: rank >= 3 ? 0.24 : 0.3, map: cls === 'dwarf' && rank < 3 ? hammerTex() : metalTex() };
  const EN: Mat = { ...M, map: engraveTex() };
  const GT: Mat = { metal: 0.95, rough: 0.26 };
  const pipe = (name: string, pts: AY[], w = 0.008, off = 0.036, n = 48, c = tr, m: Mat = GT) => A(part(B.pipe(name, pts, w, off, n), c, { ...FRONT, ...m }));
  /** Ламы живота: пояса внахлёст, нижний край по форме edge. */
  const waist = (n: number, y0: number, step: number, edge: (a: number) => number, c = st) => {
    for (let i = n - 1; i >= 0; i--) {
      const top = y0 - i * step + 0.02;
      const low = (a: number) => y0 - (i + 1) * step - edge(a);
      A(part(B.skin(`waist${i}`, { top, low, off: (_a, _y, v) => 0.02 + (n - 1 - i) * 0.0 + v * 0.014, nv: 3, rep: [4, 0.3] }), i % 2 ? mul(c, 0.92) : c, { ...FRONT, ...M }));
      pipe(`waistr${i}`, ringLine(low), 0.0055, 0.034);
    }
  };
  /** Набедренник: расходящиеся ламы ниже пояса. */
  const fauld = (n: number, step: number, edge: (a: number) => number, c = st) => {
    for (let i = 0; i < n; i++) {
      const y0 = 0.05 - i * step;
      const y1 = (a: number) => y0 - step - 0.02 - edge(a);
      A(part(B.tail(`fauld${i}`, { a0: -Math.PI, a1: Math.PI, y0, y1, flare: 0.028, off: 0.03 + i * 0.008, amp: 0, nu: 48, nv: 3, rep: [4, 0.4] }), i % 2 ? mul(c, 0.92) : c, { ...BOTH, ...M }));
      A(part(B.tail(`fauldr${i}`, { a0: -Math.PI, a1: Math.PI, y0, y1, flare: 0.028, off: 0.036 + i * 0.008, amp: 0, nu: 48, nv: 1, v0: 0.88, v1: 1.03 }), tr, { ...BOTH, ...GT }));
    }
  };
  // Ворот кирасы — валиком и кантом
  const collar = (c = st) => {
    A(part(lathe('gorget', [[0.215, 0.7], [0.205, 0.735], [0.175, 0.77], [0.165, 0.8], [0.176, 0.812], [0.186, 0.803]], 26), c, { scale: [1.12, 1, 1.02], ...BOTH, ...M }));
    A(part(G.torus(0.18, 0.009, Math.PI * 2, 6, 30), tr, { pos: [0, 0.811, 0], rot: [Math.PI / 2, 0, 0], scale: [1.12, 1.02, 1], ...FRONT, ...GT }));
  };
  const holes = (off = 0.04) => {
    for (const s of [-1, 1]) pipe(`arm${s}`, armhole(s), 0.009, off, 28);
  };
  const topOff = (y: number) => (y > 0.68 ? (0.75 - y) / 0.07 : 1);

  switch (cls) {
    case 'warrior': {
      // Готическая кираса: ребро по центру, веер каннелюр от талии, верх нависает над пластроном клином
      const edge = (a: number) => 0.37 - 0.085 * bump(a, 0.42) - 0.03 * bump(Math.abs(a) - Math.PI, 0.5);
      const flute = (a: number, y: number) => 0.006 * Math.pow(Math.abs(Math.cos(a * 7)), 6) * bump(y - 0.2, 0.12);
      A(part(B.skin('plack', { top: 0.42, low: 0.13, off: (a, y) => 0.021 + flute(a, y) + 0.012 * bump(a, 0.1), nu: 84, nv: 10, rep: [4, 1] }), mul(st, 0.92), { ...FRONT, ...M }));
      A(part(B.skin('breast', { top: 0.755, low: edge, off: (a, y, v) => 0.03 + topOff(y) * (0.02 * bump(a, 0.09 + v * 0.05) + 0.006 * Math.pow(Math.abs(Math.cos(a * 6)), 8) * bump(v - 0.75, 0.3)) + 0.006 * bump(v - 1, 0.1), nu: 84, nv: 14, rep: [4, 2] }), st, { ...FRONT, ...M }));
      pipe('edge', ringLine(edge, 64), 0.009, 0.04, 64);
      if (rank >= 2) {
        const over = (a: number, y: number) => 0.0345 + 0.02 * bump(a, 0.14) + 0.006 * Math.pow(Math.abs(Math.cos(a * 6)), 8) + 0.006 * bump(y - edge(a), 0.03);
        A(part(B.skin('frieze', { top: (a) => edge(a) + 0.055, low: (a) => edge(a) + 0.012, off: over, nu: 84, nv: 2, rep: [44, 1] }), tr, { ...FRONT, ...GT, map: braidTex(), rough: 0.4 }));
        pipe('friezer', ringLine((a) => edge(a) + 0.057, 84), 0.0045, 0.043, 84);
      }
      // Кант по груди: от пройм к ребру
      for (const s of [-1, 1]) pipe(`chest${s}`, [[s * 1.05, 0.66], [s * 0.72, 0.52], [s * 0.36, 0.44], [s * 0.06, 0.41]], 0.007, 0.042, 24);
      A(part(B.studs('ws', [[-0.95, 0.47], [0.95, 0.47], [-0.8, 0.4], [0.8, 0.4], [2.2, 0.46], [-2.2, 0.46], [2.45, 0.4], [-2.45, 0.4]], 0.013, 0.038), tr, { ...FRONT, ...GT }));
      fauld(3, 0.068, () => 0);
      break;
    }
    case 'mage': {
      // Лёгкая кираса чародея: верх расходится лучами звезды, под ней — парча мантии
      const edge = (a: number) => 0.4 - 0.13 * bump(a, 0.3) + 0.05 * bump(Math.abs(a) - 0.75, 0.25) - 0.09 * bump(Math.abs(a) - Math.PI, 0.4);
      A(part(B.skin('under', { top: 0.755, low: 0.03, off: 0.013, rep: [6, 2.4] }), cl, { ...FRONT, map: rank >= 2 ? brocadeTex() : clothTex(), rough: 0.85 }));
      A(part(B.skin('breast', { top: 0.755, low: edge, off: (a, y) => 0.026 + topOff(y) * 0.012 * bump(a, 0.1), nu: 72, nv: 12, rep: [4, 2] }), st, { ...FRONT, ...EN }));
      pipe('edge', ringLine(edge, 72), 0.009, 0.034, 72);
      pipe('edge2', ringLine((a) => edge(a) + 0.03, 72), 0.0045, 0.034, 72);
      for (const s of [-1, 1]) pipe(`ray${s}`, [[s * 0.95, 0.7], [s * 0.45, 0.56], [s * 0.04, 0.47]], 0.006, 0.038, 18);
      waist(2, 0.25, 0.055, (a) => 0.02 * bump(a, 0.3));
      break;
    }
    case 'archer': {
      // Листовая броня: три яруса листьев внахлёст с прожилками
      const N = [9, 9, 9];
      for (let i = 2; i >= 0; i--) {
        const top = [0.755, 0.54, 0.37][i];
        const base = [0.5, 0.33, 0.17][i];
        const ph = i % 2 ? 0.5 : 0;
        const low = (a: number) => base - 0.085 * leafEdge(a, N[i], ph);
        const vein = (a: number) => bump((((((a / (Math.PI * 2)) * N[i] + ph) % 1) + 1) % 1) - 0.5, 0.07);
        A(part(B.skin(`leaf${i}`, { top, low, off: (a, y, v) => 0.018 + (2 - i) * 0.008 + v * 0.012 + topOff(y) * v * 0.012 * vein(a), nu: 108, nv: 8, rep: [4, 1.2] }), [st, mul(st, 0.86), mul(st, 0.74)][i], { ...FRONT, ...M }));
        pipe(`leafr${i}`, ringLine(low, 108), 0.0065, 0.033 + (2 - i) * 0.008, 108);
        A(part(B.studs(`leafs${i}`, Array.from({ length: N[i] }, (_, j): AY => [((j - ph) / N[i]) * Math.PI * 2, base + 0.012]), 0.011, 0.028 + (2 - i) * 0.008), tr, { ...FRONT, ...GT }));
      }
      break;
    }
    case 'hunter': {
      // Чернёная грудина: рёбра-пластины от хребта к груди, между ними тёмная кожа с красной кромкой
      A(part(B.skin('under', { top: 0.755, low: 0.03, off: 0.014, rep: [6, 2.4] }), mul(cl, 0.7), { ...FRONT, map: grainTex(), rough: 0.6 }));
      A(part(B.skin('hbreast', { top: 0.755, low: (a) => 0.52 - 0.06 * bump(a, 0.25) + 0.03 * bump(Math.abs(a) - 0.9, 0.35), off: (a, y) => 0.03 + topOff(y) * 0.016 * bump(a, 0.09), nu: 72, nv: 8, rep: [4, 1] }), st, { ...FRONT, ...M }));
      pipe('hedge', ringLine((a) => 0.52 - 0.06 * bump(a, 0.25) + 0.03 * bump(Math.abs(a) - 0.9, 0.35), 64), 0.0075, 0.038, 64);
      for (let i = 0; i < 4; i++)
        for (const s of [-1, 1]) {
          const y = 0.465 - i * 0.083;
          const pts: AY[] = [[s * 0.1, y - 0.035], [s * 0.5, y - 0.012], [s * 1.1, y + 0.012], [s * 1.9, y + 0.018], [s * 2.6, y - 0.005], [s * 3.02, y - 0.03]];
          A(part(B.strap(`rib${i}${s}`, pts, 0.056 - i * 0.004, 0.036, 26, [0.4, 3]), st, { ...FRONT, ...M }));
          pipe(`ribr${i}${s}`, pts.map(([a, yy]): AY => [a, yy - 0.026 + i * 0.002]), 0.0045, 0.028, 26);
        }
      // Грудина — ряд ромбов
      for (let i = 0; i < 4; i++) A(seat(part(plate('sternum', [[0, 0.055], [0.034, 0], [0, -0.055], [-0.034, 0]], 0.03, 0.012), st, { ...FRONT, ...M }), B, 0, 0.44 - i * 0.083, 0.04));
      break;
    }
    case 'umbra': {
      // Черепица ночных крыш: ряды закруглённых пластин внахлёст, сверху — гладкий воротник-оплечье с косым краем
      A(part(B.skin('under', { top: 0.755, low: 0.03, off: 0.012, rep: [6, 2.4] }), mul(cl, 0.62), { ...FRONT, map: clothTex(), rough: 0.9 }));
      const n = fine() ? 15 : 11;
      const rows = 7;
      for (let i = 0; i < rows; i++) {
        const y0 = 0.62 - i * 0.082;
        const off = 0.021 + (i % 2) * 0.0015;
        const sc = (a: number) => y0 - 0.062 - 0.036 * Math.pow(Math.abs(Math.cos((a * n) / 2 + (i % 2) * (Math.PI / 2))), 0.6);
        A(part(B.skin(`tile${i}`, { top: y0 + 0.012, low: sc, off: (_a, _y, v) => off + 0.013 * v, nu: n * (fine() ? 8 : 5), nv: 3, rep: [n / 2, 0.5] }), mul(i % 2 ? mix(st, cl, 0.22) : st, 1.06 - i * 0.045), { ...FRONT, ...M }));
        if (rank >= 1) pipe(`tiler${i}`, ringLine(sc, n * 8), 0.0032, off + 0.0135, n * 8, i % 2 ? mul(tr, 0.8) : tr);
      }
      // Оплечье: косой запах слева направо, по краю кант, застёжка-серп
      const yoke = (a: number) => 0.555 - 0.075 * bump(a - 0.35, 0.4) - 0.03 * bump(Math.abs(a) - Math.PI, 0.6);
      A(part(B.skin('uyoke', { top: 0.755, low: yoke, off: (_a, y) => 0.038 + topOff(y) * 0.004, nu: 72, nv: 8, rep: [4, 1] }), st, { ...FRONT, ...M, ...(rank >= 2 ? { map: engraveTex() } : {}) }));
      pipe('uyoker', ringLine(yoke, 64), 0.0078, 0.043, 64);
      pipe('uyokel', [[-0.34, 0.75], [-0.12, 0.68], [0.12, 0.6], [0.33, 0.49]], 0.0065, 0.044, 28);
      for (const [a, y] of [[-0.2, 0.705], [0.02, 0.632], [0.22, 0.55]] as const) A(part(B.studs(`uystud${y}`, [[a, y]], 0.0125, 0.046), tr, { ...FRONT, ...GT }));
      // Боковые шнуры горчичного цвета
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) A(part(B.pipe(`ulace${s}${i}`, [[s * 1.42, 0.44 - i * 0.1], [s * 1.56, 0.4 - i * 0.1], [s * 1.7, 0.44 - i * 0.1], [s * 1.56, 0.48 - i * 0.1], [s * 1.42, 0.44 - i * 0.1]], 0.0052, 0.045, 20), [0xb5761f, 0xe0a72e, 0xc9a24a, 0xe0a72e, 0xa02a1a][rank], { ...FRONT, map: braidTex(), rough: 0.85 }));
      break;
    }
    case 'alchemist': {
      // Кираса-куб: клёпаные обечайки внахлёст, на груди круглый глазок с зельем, от него трубки к плечам и манометр
      const rows: [number, number, number][] = [[0.755, 0.5, 0.026], [0.52, 0.31, 0.031], [0.33, 0.05, 0.026]];
      rows.forEach(([y0, y1, o], i) => {
        const dip = (a: number) => (i < 2 ? 0.03 * bump(a, 0.7) : 0);
        A(part(B.skin(`alb${i}`, { top: y0, low: (a) => y1 - dip(a), off: (_a, y, v) => o + topOff(y) * 0.006 * Math.sin(v * Math.PI), nu: 72, nv: 8, rep: [5, 1] }), i === 1 ? mul(st, 0.9) : st, { ...FRONT, ...M }));
        if (i < 2) {
          A(part(B.skin(`alh${i}`, { top: (a) => y1 + 0.02 - dip(a), low: (a) => y1 - 0.016 - dip(a), off: o + 0.007, nu: 72, nv: 2, rep: [20, 1] }), tr, { ...FRONT, ...GT, map: rank >= 3 ? braidTex() : metalTex() }));
          const n = fine() ? 20 : 12;
          A(part(B.studs(`alhs${i}`, Array.from({ length: n }, (_, j): AY => { const a = ((j + 0.5) / n) * Math.PI * 2 - Math.PI; return [a, y1 + 0.002 - dip(a)]; }), 0.0092, o + 0.009), tr, { ...FRONT, ...GT }));
        }
      });
      pipe('alneck', ringLine(() => 0.735, 48), 0.009, 0.034, 48);
      // Глазок: латунный иллюминатор, за стеклом плещется живая вода
      const eye = new THREE.Group();
      const ER = 0.094;
      eye.add(part(lathe('aleye', [[ER + 0.02, -0.014], [ER + 0.022, 0.012], [ER + 0.008, 0.024], [ER - 0.004, 0.02], [ER - 0.006, 0.004]], 36), tr, { ...BOTH, ...GT, rot: [Math.PI / 2, 0, 0] }));
      const wv = new THREE.Mesh(G.halfSphere(ER - 0.003), toon(mul(S.glow, 0.5), { emissive: S.glow, emissiveIntensity: 0.5 + rank * 0.08, rough: 0.08 }));
      wv.rotation.x = Math.PI / 2;
      wv.scale.set(1, 0.34, 1);
      eye.add(wv);
      for (let i = 0; i < 6; i++) eye.add(part(G.halfSphere(0.0095), mul(tr, 0.85), { ...FRONT, ...GT, pos: [Math.sin(i * 1.047) * (ER + 0.011), Math.cos(i * 1.047) * (ER + 0.011), 0.018], rot: [Math.PI / 2, 0, 0] }));
      for (const q of rank >= 2 ? [0.52, 1.57, 2.62] : [1.57]) eye.add(part(tube('aleyeb', [[-ER, 0, 0.014], [-ER * 0.5, 0, 0.036], [0, 0, 0.042], [ER * 0.5, 0, 0.036], [ER, 0, 0.014]], 0.0058, 0.0058, 6, 16), tr, { ...FRONT, ...GT, rot: [0, 0, q] }));
      A(seat(eye, B, 0, amulet ? 0.27 : 0.415, 0.04));
      // Трубки от глазка за плечи
      for (const s of [-1, 1]) {
        const y = amulet ? 0.27 : 0.415;
        A(part(B.pipe(`altb${s}${amulet}`, [[s * 0.3, y + 0.03], [s * 0.56, y + 0.07], [s * 0.72, 0.56], [s * 0.74, 0.66], [s * 0.72, 0.74]], 0.0155, 0.046, 30), rank >= 2 ? tr : mul(tr, 0.9), { ...FRONT, ...GT }));
        for (const [a, yy] of [[s * 0.6, y + 0.085], [s * 0.74, 0.64]] as const) A(part(B.studs(`alnut${s}${yy.toFixed(2)}`, [[a, yy]], 0.021, 0.042), mul(tr, 0.8), { ...FRONT, ...GT }));
      }
      // Манометр на боку и кран — на другом
      const gauge = new THREE.Group();
      gauge.add(part(lathe('algauge', [[0.04, 0], [0.041, 0.014], [0.034, 0.018], [0.033, 0.012], [0, 0.012]], 24), tr, { ...FRONT, ...GT, rot: [Math.PI / 2, 0, 0] }));
      gauge.add(part(G.cyl(0.033, 0.033, 0.004, 22), 0xf4eedc, { pos: [0, 0, 0.0125], rot: [Math.PI / 2, 0, 0], ...FRONT, rough: 0.5 }));
      for (let i = 0; i < 7; i++) { const q = -2 + i * 0.67; gauge.add(part(G.box(0.003, 0.008, 0.002), i > 4 ? 0xc03020 : 0x2a2420, { pos: [Math.sin(q) * 0.026, Math.cos(q) * 0.026, 0.0155], rot: [0, 0, -q], ...FRONT })); }
      gauge.add(part(plate('alneedle', [[-0.003, -0.006], [0.003, -0.006], [0.0012, 0.024], [-0.0012, 0.024]], 0.003, 0.0008), 0xb02818, { pos: [0, 0, 0.0165], rot: [0, 0, -0.7], ...FRONT }));
      A(seat(gauge, B, -0.86, 0.2, 0.034));
      const tap = new THREE.Group();
      tap.add(part(tube('altap', [[0, 0, 0], [0, 0, 0.05], [0, -0.012, 0.064], [0, -0.034, 0.066]], 0.0115, 0.0125, 8, 14), tr, { ...FRONT, ...GT }));
      tap.add(part(G.cyl(0.005, 0.005, 0.03, 6), tr, { pos: [0, 0.016, 0.036], ...FRONT, ...GT }));
      tap.add(part(G.box(0.05, 0.01, 0.012), 0xb04030, { pos: [0, 0.032, 0.036], ...FRONT, rough: 0.5 }));
      A(seat(tap, B, 0.86, 0.22, 0.03));
      waist(2, 0.2, 0.05, () => 0);
      break;
    }
    case 'summoner': {
      // Золочёная кираса с лучами и широкое оплечье-усех: пояса эмали между золотыми кантами
      const ray = (a: number, y: number) => {
        const f = Math.atan2(y - 0.2, a * 0.3);
        return Math.abs(a) < 1.5 ? 0.007 * Math.pow(Math.abs(Math.cos(f * 7)), 4) * bump(a, 0.9) : 0;
      };
      A(part(B.skin('gold', { top: 0.7, low: 0.13, off: (a, y) => 0.022 + ray(a, y), nu: 96, nv: 18, rep: [4, 2] }), st, { ...FRONT, ...M }));
      const rows: [number, number, number, Mat][] = [[0.755, 0.695, tr, { ...GT, map: braidTex() }], [0.695, 0.645, cl, { metal: 0.35, rough: 0.35 }], [0.645, 0.595, mix(S.glow, cl, 0.3), { metal: 0.3, rough: 0.3 }], [0.595, 0.55, cl, { metal: 0.35, rough: 0.35 }]];
      rows.forEach(([y0, y1, c, m], i) => {
        const dip = (a: number) => 0.05 * bump(a, 0.55) * i * 0.6 + 0.03 * bump(Math.abs(a) - Math.PI, 0.6) * i * 0.6;
        A(part(B.skin(`usekh${i}`, { top: (a) => y0 - (i ? 0.05 * bump(a, 0.55) * (i - 1) * 0.6 + 0.03 * bump(Math.abs(a) - Math.PI, 0.6) * (i - 1) * 0.6 : 0), low: (a) => y1 - dip(a), off: 0.036, nv: 3, rep: [18, 1] }), c, { ...FRONT, ...m }));
        pipe(`usekhr${i}`, ringLine((a) => y1 - dip(a)), 0.0065, 0.039);
      });
      // Подвески по краю оплечья
      A(part(B.studs('usekhd', Array.from({ length: 25 }, (_, i): AY => { const a = (i - 12) * 0.26; return [a, 0.55 - 0.05 * bump(a, 0.55) * 1.8 - 0.03 * bump(Math.abs(a) - Math.PI, 0.6) * 1.8 - 0.022]; }), 0.013, 0.032), tr, { ...FRONT, ...GT }));
      waist(2, 0.24, 0.055, () => 0);
      fauld(2, 0.07, (a) => 0.022 * scallop(a, 16));
      break;
    }
    case 'dwarf': {
      // Бочка из кованых поясов: каждый обод отдельно, клёпки, пластина с руной на животе
      const rows: [number, number][] = [[0.755, 0.56], [0.575, 0.41], [0.425, 0.27], [0.285, 0.13]];
      rows.forEach(([y0, y1], i) => {
        A(part(B.skin(`brl${i}`, { top: y0, low: y1, off: (_a, y, v) => 0.024 + topOff(y) * 0.016 * Math.sin(v * Math.PI) ** 0.5, nu: 64, nv: 7, rep: [6, 1] }), i % 2 ? mul(st, 0.93) : st, { ...FRONT, ...M }));
        if (i < 3) {
          A(part(B.skin(`hoop${i}`, { top: y1 + 0.024, low: y1 - 0.012, off: (_a, _y, v) => 0.036 + 0.008 * Math.sin(v * Math.PI), nv: 3, rep: [20, 1] }), tr, { ...FRONT, ...GT, map: rank >= 2 ? braidTex() : metalTex() }));
          A(part(B.studs(`hoops${i}`, Array.from({ length: 14 }, (_, j): AY => [((j + 0.5) / 14) * Math.PI * 2, y1 + 0.052]), 0.012, 0.036), tr, { ...FRONT, ...GT }));
        }
      });
      // Боковые стяжки
      for (const s of [-1, 1]) A(part(B.strap(`tie${s}`, [[s * 1.55, 0.44], [s * 1.55, 0.14]], 0.05, 0.046, 12, [0.5, 1]), LEATHER, { ...FRONT, map: leatherTex() }));
      break;
    }
    case 'trader': {
      // Парадная кираса купца: по груди монетная чешуя, на животе — выпуклая чаша с лучами от весов в середине
      const top = (a: number) => 0.5 - 0.05 * bump(a, 0.5) - 0.035 * bump(Math.abs(a) - Math.PI, 0.6);
      const CY = 0.27;
      const ray = (a: number, y: number) => {
        const x = a * 0.42;
        const d = Math.hypot(x, y - CY);
        return 0.013 * Math.pow(Math.abs(Math.cos(Math.atan2(y - CY, x) * 8)), 3) * THREE.MathUtils.smoothstep(d, 0.09, 0.15) * (1 - THREE.MathUtils.smoothstep(d, 0.24, 0.38));
      };
      A(part(B.skin('tmail', { top: 0.755, low: 0.38, off: 0.018, nv: 8, rep: [5, 1.1] }), rank >= 3 ? tr : mix(st, tr, 0.55), { ...FRONT, map: scaleTex(), metal: 0.85, rough: 0.4 }));
      A(part(B.skin('tbelly', { top, low: 0.03, off: (a, y) => 0.03 + ray(a, y) + 0.008 * bump(y - top(a), 0.04), nu: fine() ? 168 : 72, nv: fine() ? 30 : 14, rep: [5, 2] }), st, { ...FRONT, ...M }));
      const fr = (a: number, y: number) => 0.0355 + 0.008 * bump(y - top(a), 0.04);
      A(part(B.skin('tfrieze', { top: (a) => top(a) - 0.012, low: (a) => top(a) - 0.058, off: fr, nu: 84, nv: 2, rep: [44, 1] }), tr, { ...FRONT, ...GT, map: braidTex(), rough: 0.4 }));
      pipe('tedge', ringLine(top, 72), 0.0095, 0.039, 72);
      pipe('tedge2', ringLine((a) => top(a) - 0.062, 72), 0.0045, 0.036, 72);
      // Пояс эмали с монетами под чашей живота
      A(part(B.skin('tenam', { top: 0.055, low: -0.02, off: (_a, _y, v) => 0.03 + 0.012 * Math.sin(v * Math.PI), nu: 72, nv: 4, rep: [16, 0.6] }), cl, { ...FRONT, metal: 0.35, rough: 0.35 }));
      pipe('tenamr', ringLine(() => -0.024, 64), 0.007, 0.032, 64);
      // Лямки с пряжками от ворота к чаше, сбоку — петли
      for (const s of [-1, 1]) {
        A(part(B.strap(`tstrap${s}`, [[s * 0.62, 0.72], [s * 0.56, 0.6], [s * 0.5, 0.47], [s * 0.48, 0.41]], 0.062, 0.05, 16, [0.5, 2]), LEATHER, { ...FRONT, map: leatherTex(), rough: 0.6 }));
        A(seat(buckle(0.062, 0.055, tr, GT), B, s * 0.545, 0.57, 0.058));
        A(part(B.studs(`tstud${s}`, [[s * 0.49, 0.425]], 0.019, 0.055), tr, { ...FRONT, ...GT }));
        for (const y of [0.36, 0.16]) {
          A(part(B.strap(`thinge${s}${y}`, [[s * 1.42, y], [s * 1.62, y], [s * 1.82, y]], 0.045, 0.036, 10, [0.5, 1]), LEATHER, { ...FRONT, map: leatherTex(), rough: 0.6 }));
          A(seat(buckle(0.046, 0.05, tr, GT), B, s * 1.62, y, 0.044));
        }
      }
      if (rank >= 3) A(part(B.studs('tgold', Array.from({ length: 16 }, (_, i): AY => { const a = ((i + 0.5) / 16) * Math.PI * 2 - Math.PI; return [a, 0.018]; }), 0.016, 0.042), tr, { ...FRONT, ...GT }));
      break;
    }
    case 'werewolf': {
      // Рваная нагрудная пластина на левой груди и лопатке, ремни по меху, ошейник с шипами
      const claw = (a: number) => 0.33 + 0.075 * Math.pow(Math.abs(Math.sin(a * 5.2 + 0.4)), 0.7);
      A(part(B.skin('wwpl', { a0: (v) => -1.2 + v * 0.25, a1: (v) => 0.42 - v * 0.2, top: 0.7, low: claw, off: (a, _y, v) => 0.03 + 0.014 * Math.sin(v * Math.PI) + 0.008 * bump(a + 0.4, 0.12), nu: 36, nv: 12, rep: [2, 2] }), st, { ...BOTH, ...M }));
      pipe('wwplr', ringLine(claw, 36, -0.95, 0.22), 0.009, 0.036, 36);
      pipe('wwplt', [[-0.95, 0.4], [-1.08, 0.55], [-1.2, 0.7], [-0.6, 0.7], [0, 0.7], [0.42, 0.7], [0.34, 0.55], [0.22, 0.42]], 0.009, 0.036, 48);
      A(part(B.skin('wwplb', { a0: (v) => 2.2 + v * 0.1, a1: (v) => 4.05 - v * 0.2, top: 0.68, low: (a) => claw(a) + 0.06, off: (_a, _y, v) => 0.05 + 0.012 * Math.sin(v * Math.PI), nu: 36, nv: 10, rep: [2, 2] }), st, { ...BOTH, ...M }));
      A(part(B.studs('wwpls', [[-1.05, 0.62], [-0.55, 0.64], [0.05, 0.64], [-0.8, 0.45], [0.1, 0.45], [2.45, 0.6], [3.14, 0.62], [3.8, 0.6]], 0.015, 0.04), tr, { ...FRONT, ...GT }));
      strapLoop(B, T, out, 'wwx1', [[0.42, 0.66], [0.9, 0.5], [1.5, 0.36], [2.2, 0.32], [3.14, 0.4], [4.1, 0.52], [4.8, 0.52], [5.2, 0.56]], 0.055, 0.034, LEATHER, tr, GT);
      strapLoop(B, T, out, 'wwx2', [[0.2, 0.42], [0.6, 0.3], [1.2, 0.2], [1.8, 0.17], [3.14, 0.2], [4.4, 0.22], [5.2, 0.34], [5.4, 0.42]], 0.055, 0.034, LEATHER, tr, GT);
      A(part(lathe('wwcol', [[0.2, -0.045], [0.215, -0.035], [0.215, 0.035], [0.2, 0.045]], 26), rank >= 2 ? st : LEATHER, { pos: [0, 0.79, 0.01], scale: [1.05, 1, 1], ...BOTH, ...(rank >= 2 ? M : { map: leatherTex() }) }));
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const c = part(G.cone(0.02, 0.075, 7), tr, { ...FRONT, ...GT });
        c.position.set(Math.sin(a) * 0.245, 0.79, Math.cos(a) * 0.235 + 0.01);
        c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.sin(a), 0, Math.cos(a)));
        A(c);
      }
      break;
    }
  }
  if (cls !== 'werewolf') {
    collar(cls === 'summoner' ? tr : st);
    if (cls === 'warrior' || cls === 'mage' || cls === 'dwarf' || cls === 'trader') holes(cls === 'mage' ? 0.032 : 0.036);
    if (cls === 'summoner') holes(0.026);
  }
  return cls === 'mage' ? 0.03 : 0.04;
}

/** Ремень по телу со своим кантом-строчкой, клёпками и пряжкой спереди. */
export function strapLoop(B: Body, T: THREE.Group, out: Built, name: string, pts: AY[], w: number, off: number | ((v: number) => number), col: number, tr: number, GT: Mat, studs = 10) {
  const at = typeof off === 'number' ? () => off : off;
  add(T, out, part(B.strap(`${name}u`, pts, w + 0.012, (v) => at(v) - 0.004, 40, [1, 6]), mul(col, 0.62), { ...FRONT, rough: 0.7 }));
  add(T, out, part(B.strap(name, pts, w, off, 40, [0.4, 6]), col, { ...FRONT, map: leatherTex(), rough: 0.62 }));
  if (!studs) return;
  const cv = new THREE.CatmullRomCurve3(pts.map(([a, y]) => new THREE.Vector3(a, y, 0)), false, 'centripetal');
  add(T, out, part(B.studs(`${name}s`, Array.from({ length: studs }, (_, i): AY => { const p = cv.getPoint((i + 0.5) / studs); return [p.x, p.y]; }), 0.0115, at(0.5) + 0.002), tr, { ...FRONT, ...GT }));
}

/** Стёганка простых лат: простёжка ромбами, шнуровка, утолщённые края. */
function buildGambeson(B: Body, rig: Rig, cls: HeroClass, out: Built, q: number) {
  const T = rig.torso;
  const A = (o: THREE.Object3D) => add(T, out, o);
  const QM: Mat = { map: quiltTex(), rough: 0.9 };
  A(part(B.skin('gamb', { top: 0.755, low: 0.08, off: (a, y) => 0.026 + 0.007 * Math.abs(Math.cos(a * 12)) * (y < 0.7 ? 1 : 0.3) - 0.014 * bump(a, 0.04), nu: 96, nv: 12, rep: [5, 2.4] }), q, { ...FRONT, ...QM }));
  A(part(lathe('gambcol', [[0.2, 0.7], [0.19, 0.76], [0.172, 0.815], [0.16, 0.82], [0.158, 0.77]], 26), mul(q, 0.8), { scale: [1.12, 1, 1.02], ...BOTH, ...QM }));
  for (let i = 0; i < 5; i++) {
    const y = 0.64 - i * 0.105;
    for (const s of [-1, 1]) A(part(B.pipe(`lace${i}${s}`, [[-0.13 * s, y - 0.05], [0, y - 0.015], [0.13 * s, y + 0.02]], 0.0055, 0.034, 8), 0xd8c8a0, FRONT));
  }
  A(part(B.studs('gambey', Array.from({ length: 12 }, (_, i): AY => [i % 2 ? 0.14 : -0.14, 0.66 - Math.floor(i / 2) * 0.105]), 0.009, 0.034), 0x6a6e74, { ...FRONT, metal: 0.7, rough: 0.4 }));
  for (const s of [-1, 1]) A(part(B.pipe(`gambarm${s}`, armhole(s), 0.012, 0.03, 26), mul(q, 0.72), FRONT));
}

// ============================================================ Сам доспех

/** amulet — на герое амулет: знак на груди мельче и ниже, чтобы медальон не налезал на него. */
export function buildClassArmor(rig: Rig, tpl: string, r: Rarity, cls: HeroClass, out: Built, amulet = false): ArmorLook {
  if (tpl === 'scale') return buildScale(rig, r, cls, out, amulet);
  if (tpl === 'coat') return buildCoat(rig, r, cls, out, amulet);
  if (tpl === 'harness') return buildHarness(rig, r, cls, out, amulet);
  const rank = RANK[r];
  const S = STYLE[cls];
  const st = S.steel[r];
  const tr = S.trim[r];
  const cl = S.cloth[r];
  const lc = S.leather[r];
  const T = rig.torso;
  const A = (o: THREE.Object3D) => add(T, out, o);
  const wolf = cls === 'werewolf';
  const B = bodyOf(rig, cls, wolf ? 0.012 : 0);
  const M: Mat = { metal: 0.8, rough: rank >= 3 ? 0.24 : 0.3, map: cls === 'dwarf' && rank < 3 ? hammerTex() : metalTex() };
  const GT: Mat = { metal: 0.95, rough: 0.26 };
  const braid: Mat = { map: braidTex(), metal: rank >= 1 ? 0.5 : 0, rough: 0.5 };
  const embY = amulet ? 0.29 : 0.5;
  const embK = amulet ? 0.72 : 1;
  const arms = [
    [rig.armL, rig.foreL, -1],
    [rig.armR, rig.foreR, 1],
  ] as const;

  if (tpl === 'plate') {
    if (rank === 0) {
      const q = cl;
      const GQ: Mat = { metal: 0.6, rough: 0.4 };
      if (!wolf) buildGambeson(B, rig, cls, out, q);
      else strapLoop(B, T, out, 'gw1', [[-0.9, 0.7], [-0.3, 0.55], [0.4, 0.4], [1.2, 0.27], [2.2, 0.3], [3.1, 0.45], [4.2, 0.62], [5.1, 0.7]], 0.075, 0.03, LEATHER, tr, GQ);
      for (const [arm, , s] of arms) pauldron(S.pauldron, rig, arm, s, out, q, tr, mul(cl, 0.8), { map: quiltTex(), rough: 0.9 }, GQ, 0, S.glow);
      belt(B, T, out, 0.11, 0.075, wolf ? 0.022 : 0.04, LEATHER, tr, GQ);
      if (S.skirt !== 'robe') skirt(S.skirt, B, rig, out, q, tr, mul(cl, 0.8), { map: quiltTex() }, GQ, 0, false);
      if (cls === 'alchemist') stillOver(B, r, 0.04, A);
      if (wolf) return { torso: q, sleeve: q, metal: false, keep: true };
      return { torso: q, sleeve: q, metal: false, sleeveMap: quiltTex() };
    }
    if (rank === 1) {
      // Кольчуга (у гнома и охотника — чешуя) с оплечьем, поясом и низом в стиле класса
      const own = cls === 'dwarf' || cls === 'hunter';
      const c = own ? st : 0xa8b0b8;
      const mail = own ? scaleTex() : chainTex();
      const MM = { map: mail, metal: 0.85, rough: 0.45 };
      if (!wolf) {
        A(part(B.skin('mail', { top: 0.755, low: 0.08, off: 0.02, rep: [5, 2.2] }), c, { ...FRONT, ...MM }));
        if (cls !== 'mage') {
          A(drapes(part(B.tail('mailskirt', { a0: -Math.PI, a1: Math.PI, y0: 0.1, y1: (a) => -0.2 - 0.022 * leafEdge(a, 14), flare: 0.07, off: 0.022, folds: 8, amp: 0.012, nu: 84, rep: [5, 1.1] }), c, { ...BOTH, ...MM })));
        }
        // Оплечье: стальной ворот и нагрудная пластина класса поверх кольчуги
        const low = (a: number) => 0.55 - 0.09 * bump(a, 0.42) - 0.06 * bump(Math.abs(a) - Math.PI, 0.5) + 0.05 * bump(Math.abs(a) - Math.PI / 2, 0.45);
        A(part(B.skin('mantle', { top: 0.755, low, off: (a, _y, v) => 0.03 + 0.008 * bump(a, 0.09) * v, nv: 7, rep: [4, 1] }), st, { ...FRONT, ...M }));
        A(part(B.pipe('mantler', ringLine(low), 0.0085, 0.036, 56), tr, { ...FRONT, ...GT }));
        A(part(B.studs('mantles', Array.from({ length: 16 }, (_, i): AY => { const a = ((i + 0.5) / 16) * Math.PI * 2 - Math.PI; return [a, low(a) + 0.035]; }), 0.011, 0.032), tr, { ...FRONT, ...GT }));
        A(part(lathe('gorget', [[0.215, 0.7], [0.205, 0.735], [0.175, 0.77], [0.165, 0.8], [0.176, 0.812], [0.186, 0.803]], 26), st, { scale: [1.12, 1, 1.02], ...BOTH, ...M }));
        A(part(G.torus(0.18, 0.009, Math.PI * 2, 6, 30), tr, { pos: [0, 0.811, 0], rot: [Math.PI / 2, 0, 0], scale: [1.12, 1.02, 1], ...FRONT, ...GT }));
      } else {
        // Оборотень: кольчужная пелерина на плечах и груди, рваный край
        const low = (a: number) => 0.47 - 0.06 * leafEdge(a, 11);
        A(part(B.skin('wwmail', { top: 0.74, low, off: (_a, _y, v) => 0.03 + v * 0.03, nu: 88, nv: 8, rep: [5, 1.3] }), c, { ...BOTH, ...MM }));
        A(part(B.pipe('wwmailr', ringLine(low, 88), 0.007, 0.062, 88), tr, { ...FRONT, ...GT }));
        strapLoop(B, T, out, 'wwm', [[-1.2, 0.42], [-0.6, 0.3], [0, 0.24], [0.6, 0.3], [1.2, 0.42], [2.2, 0.46], [3.14, 0.42], [4.1, 0.46], [5.08, 0.42]], 0.05, 0.034, LEATHER, tr, GT);
      }
      belt(B, T, out, 0.11, 0.08, wolf ? 0.022 : 0.042, LEATHER, tr, GT);
      skirt(S.skirt, B, rig, out, st, tr, cl, M, GT, 1, false, false, cls === 'trader' ? 0.05 : cls === 'alchemist' ? 0.04 : 0);
      if (cls === 'alchemist') stillOver(B, r, 0.036, A);
      for (const [arm, fore, s] of arms) {
        pauldron(S.pauldron, rig, arm, s, out, st, tr, cl, M, GT, 1, S.glow);
        if (!wolf) armPlates(rig, arm, fore, s, out, st, tr, M, GT, 1, false);
      }
      emblem(S.emblem, B, T, out, embY + (amulet ? 0 : 0.09), embK * 0.85, tr, cl, S.glow, GT, 1, 0.042);
      if (wolf) return { torso: c, sleeve: c, metal: true, keep: true };
      return { torso: c, sleeve: cls === 'mage' ? cl : c, metal: cls !== 'mage', sleeveMap: cls === 'mage' ? clothTex() : mail };
    }
    // Латы: у каждого класса своя кираса, наплечники, знак и низ
    const bodyOff = buildPlate(B, rig, r, cls, out, amulet);
    belt(B, T, out, 0.085, 0.085, wolf ? 0.022 : 0.042, LEATHER, tr, GT);
    skirt(S.skirt, B, rig, out, st, tr, cl, M, GT, rank, true, rank >= 3 && cls !== 'dwarf');
    const y = cls === 'dwarf' ? (amulet ? 0.24 : 0.34) : cls === 'summoner' ? (amulet ? 0.27 : 0.36) : cls === 'werewolf' ? 0.52 : cls === 'mage' ? embY : cls === 'hunter' ? (amulet ? 0.3 : 0.6) : cls === 'trader' ? 0.27 : cls === 'umbra' ? (amulet ? 0.2 : 0.36) : embY;
    if (!wolf && cls !== 'alchemist' && !(cls === 'mage' && amulet)) emblem(S.emblem, B, T, out, y, cls === 'trader' ? 0.86 + rank * 0.05 : embK * (0.95 + rank * 0.1), tr, cl, S.glow, GT, rank, bodyOff + 0.012);
    for (const [arm, fore, s] of arms) {
      pauldron(S.pauldron, rig, arm, s, out, st, tr, cl, M, GT, rank, S.glow);
      armPlates(rig, arm, fore, s, out, st, tr, M, GT, rank, !wolf);
      if (cls === 'hunter') for (let i = 0; i < 3; i++) add(fore, out, part(G.cone(0.016, 0.075, 6), tr, { pos: [0, -0.1 - i * 0.06, -0.09], rot: [-1.9, 0, 0], ...FRONT, ...GT }));
    }
    if (cls === 'alchemist' && rank < 3) stillOver(B, r, bodyOff, A);
    if (rank >= 3) {
      if (cls === 'dwarf') {
        // Гном без плаща: рунные камни на поясе
        for (const a of [-1.0, -0.6, 0.6, 1.0]) {
          const rs = new THREE.Mesh(G.box(0.045, 0.045, 0.02), toon(S.glow, { emissive: S.glow, emissiveIntensity: 0.8 }));
          A(seat(rs, B, a, 0.085, 0.056));
        }
      } else {
        const col = rank >= 4 ? 0x4a0a10 : wolf ? 0x8a7a64 : cl;
        buildCape(B, T, out, col, tr, { map: wolf ? furTex() : brocadeTex(), hem: !wolf && cls !== 'hunter', y1: cls === 'hunter' || wolf ? (a) => -0.42 - 0.1 * Math.abs(Math.sin(a * 8.3)) - 0.05 * Math.abs(Math.sin(a * 19)) : cls === 'mage' ? -0.34 : -0.48, flare: cls === 'mage' ? 0.3 : 0.17, off: wolf ? 0.1 : 0.055, name: cls === 'hunter' || wolf ? 'capeR' : 'cape' });
        if (cls === 'warrior') furCollar(T, out, rank >= 4 ? 0x3a1a1a : 0xf0e6d4, 1.26);
      }
    }
    if (rank >= 4 && !wolf) {
      const m = new THREE.Mesh(B.pipe('crack', [[-0.5, 0.62], [-0.32, 0.55], [-0.38, 0.47], [-0.16, 0.4], [-0.22, 0.32], [0.05, 0.26], [0.0, 0.2]], 0.006, bodyOff + 0.004, 30), toon(mul(S.glow, 0.3), { emissive: S.glow, emissiveIntensity: 1.1 }));
      A(m);
    }
    if (wolf) return { torso: st, sleeve: st, metal: true, keep: true };
    return { torso: st, sleeve: cls === 'mage' ? cl : st, metal: cls !== 'mage', sleeveMap: cls === 'mage' ? clothTex() : undefined };
  }

  if (tpl === 'robe') return buildRobe();
  return buildLeather();

  // ---------------------------------------------------------- Мантия
  function buildRobe(): ArmorLook {
    const cloth = rank >= 2 ? brocadeTex() : clothTex();
    const col = cl;
    const trimC = rank >= 1 ? tr : mul(col, 0.6);
    const inner = cls === 'hunter' ? mul(0x2a3a6a, rank >= 3 ? 0.9 : 0.7) : rank >= 3 ? 0xf0e6d0 : mix(mul(col, 0.55), tr, 0.12);
    const long = cls === 'mage' || cls === 'summoner';
    const CM: Mat = { map: cloth, rough: 0.88 };
    if (!wolf) {
      // Верх мантии: спереди настоящий вырез до пояса, в нём — рубаха в мелкую сборку
      const gap = (y: number) => (long ? 0 : 0.6 * Math.pow(Math.min(1, Math.max(0, (y - 0.33) / 0.42)), 0.85));
      const yv = (v: number) => 0.755 - v * 0.725;
      const drape = (a: number, y: number) => 0.0035 * Math.sin(a * 11 + y * 9) * bump(y - 0.36, 0.22) * (Math.abs(a) > 0.75 ? 1 : 0.2);
      A(part(B.skin(`rtop${long}`, { a0: (v) => -Math.PI * 2 + gap(yv(v)), a1: (v) => -gap(yv(v)), top: 0.755, low: 0.03, off: (a, y) => 0.017 + drape(a > Math.PI ? a - Math.PI * 2 : a, y), nu: 84, nv: 22, rep: [6, 2.4] }), col, { ...BOTH, map: cloth, rough: 0.88 }));
      if (!long) {
        A(part(B.skin('vneck', { a0: -0.8, a1: 0.8, top: 0.754, low: 0.28, off: (a, y) => 0.009 + 0.004 * Math.abs(Math.cos(a * 15)) * bump(y - 0.72, 0.16), nu: 48, nv: 12, rep: [2, 2] }), inner, { ...FRONT, map: clothTex(), rough: 0.9 }));
        A(part(B.strap('lapL', [[-0.7, 0.745], [-0.4, 0.55], [0.0, 0.345], [0.42, 0.14]], 0.066, 0.026, 28, [1, 8]), trimC, { ...FRONT, ...braid }));
        A(part(B.strap('lapR', [[0.7, 0.745], [0.4, 0.55], [0.0, 0.345], [-0.42, 0.14]], 0.066, 0.034, 28, [1, 8]), trimC, { ...FRONT, ...braid }));
        if (cls !== 'warrior') A(part(B.strap('lapB', ringLine((a) => 0.745 - 0.02 * bump(Math.abs(a) - Math.PI, 0.4), 16, 0.7, Math.PI * 2 - 0.7), 0.06, 0.024, 30, [1, 14]), trimC, { ...FRONT, ...braid }));
      } else for (const s of [-1, 1]) A(part(B.strap(`stole${s}`, [[s * 0.66, 0.735], [s * 0.42, 0.55], [s * 0.3, 0.3], [s * 0.27, 0.1]], 0.085, 0.028, 24, [1, 6]), trimC, { ...FRONT, ...braid }));
      for (const s of [-1, 1]) A(part(B.pipe(`rarm${s}`, armhole(s), 0.007, 0.02, 26), mul(col, 0.72), FRONT));
    }
    // Подол: складки, тесьма, подкладка видна изнутри
    if (!wolf && cls !== 'mage') {
      const gap = cls === 'hunter' ? 0.42 : cls === 'summoner' ? 0 : 0.34;
      const lo = cls === 'summoner' ? -0.66 : cls === 'hunter' ? -0.52 : -0.36;
      const flare = cls === 'summoner' ? 0.27 : cls === 'hunter' ? 0.16 : 0.13;
      const rag = cls === 'hunter' ? (a: number) => lo - 0.05 * Math.abs(Math.sin(a * 7.3)) : lo;
      const o = { a0: gap, a1: Math.PI * 2 - gap, y0: 0.12, y1: rag, flare, off: 0.022, folds: 11, amp: 0.03, nu: 88 };
      A(drapes(part(B.tail('rsk', { ...o, rep: [5, 3] }), col, { ...BOTH, ...CM })));
      A(drapes(part(B.tail('rskh', { ...o, off: 0.027, v0: long ? 0.9 : 0.86, v1: 1.005, rep: [30, 1] }), trimC, { ...BOTH, ...braid })));
      if (gap) {
        for (const s of [-1, 1]) A(drapes(part(B.tail(`rske${s}`, { ...o, a0: s > 0 ? gap - 0.01 : Math.PI * 2 - gap - 0.07, a1: s > 0 ? gap + 0.07 : Math.PI * 2 - gap + 0.01, off: 0.026, nu: 3, rep: [1, 6] }), trimC, { ...BOTH, rough: 0.55, metal: rank >= 1 ? 0.5 : 0 })));
        // Нижняя рубаха в разрезе
        const g = new THREE.Group();
        g.add(part(B.tail('rsin', { a0: -gap - 0.1, a1: gap + 0.1, y0: 0.1, y1: lo + 0.1, flare: flare * 0.55, off: 0.012, folds: 9, amp: 0.012, nu: 14 }), inner, { ...BOTH, map: clothTex(), rough: 0.9 }));
        g.userData.hang = 'front';
        A(g);
      } else {
        // Стола призывателя: две полосы от пояса до подола с бахромой
        for (const s of [-1, 1]) {
          A(drapes(part(B.tail(`stl${s}`, { ...o, a0: s > 0 ? 0.12 : -0.42, a1: s > 0 ? 0.42 : -0.12, off: 0.034, nu: 8, v1: 0.86, rep: [1, 5] }), tr, { ...BOTH, ...braid })));
          A(drapes(part(B.tail(`stlf${s}`, { ...o, a0: s > 0 ? 0.13 : -0.41, a1: s > 0 ? 0.41 : -0.13, off: 0.036, nu: 18, folds: 60, amp: 0.012, v0: 0.86, v1: 0.93 }), mul(tr, 0.85), { ...BOTH, ...GT })));
        }
      }
    }
    // Подкладка ворота закрывает шею
    if (!wolf) A(part(lathe('neckline', [[0.21, 0.735], [0.185, 0.765], [0.15, 0.8], [0.13, 0.81]], 24), long || cls === 'warrior' ? mul(col, 0.7) : inner, { scale: [1.1, 1, 1.02], ...BOTH, map: clothTex(), rough: 0.9 }));
    // Ворот и плечи
    if (cls === 'mage' || cls === 'warrior') {
      const low = (a: number) => 0.5 - 0.045 * bump(a, 0.4) - 0.07 * bump(Math.abs(a) - Math.PI, 0.6);
      // Пелерина обтекает плечи и дальше падает отвесно: у конуса плечи торчали бы сквозь ткань
      const capelet = (nm: string, v0: number, v1: number, off: number, rep: [number, number]) =>
        B.sheet(nm, 84, v1 - v0 > 0.5 ? 14 : 3, (u, w) => {
          const a = 0.16 + (Math.PI * 2 - 0.32) * u;
          const v = v0 + (v1 - v0) * w;
          const side = Math.pow(Math.abs(Math.sin(a)), 2.4);
          const R0 = 0.19;
          const R1 = Math.max(B.S(a, 0.6), B.S(a, 0.52)) + 0.035 + side * 0.11;
          const q = Math.min(1, v / 0.62);
          const yb = 0.6 - side * 0.03;
          const lo = low(a) - side * 0.05;
          const fall = Math.max(0, (v - 0.62) / 0.38);
          const f = (Math.cos(a * 11) * 0.7 + Math.cos(a * 23 + 1) * 0.3) * 0.013 * v * v;
          const R = R0 + (R1 - R0) * Math.sin((q * Math.PI) / 2) + 0.022 * fall + f + off;
          const y = 0.772 - (0.772 - yb) * (1 - Math.cos((q * Math.PI) / 2)) - (yb - lo) * fall;
          return [Math.sin(a) * R, y + off * 0.6, Math.cos(a) * R];
        }, rep);
      A(part(capelet('cplt', 0, 1, 0.012, [5, 1.4]), mul(col, 0.92), { ...BOTH, ...CM }));
      A(part(capelet('cplth', 0.86, 1.01, 0.017, [36, 1]), trimC, { ...BOTH, ...braid }));
      A(part(lathe('cpltcol', [[0.19, 0.725], [0.182, 0.79], [0.196, 0.85], [0.2, 0.846]], 24, 0.35, Math.PI * 2 - 0.7), mul(col, 0.8), { scale: [1.1, 1, 1.02], ...BOTH, ...CM }));
      A(seat(gem(rank >= 1 ? S.glow : 0x9aa0a8, 0.026, [0, 0, 0], out), B, 0, 0.7, 0.045));
    }
    if (cls === 'archer') {
      buildCape(B, T, out, mul(col, 0.8), trimC, { half: 1.15, y1: -0.45, off: 0.045, map: cloth, hem: rank >= 1, name: 'rcape' });
      // Сложенный капюшон валиком вокруг шеи
      A(part(tube('hoodroll3', [[-0.12, 0.6, 0.16], [-0.07, 0.65, 0.23], [0.03, 0.685, 0.225], [0.155, 0.735, 0.15], [0.22, 0.765, 0.02], [0.185, 0.775, -0.14], [0, 0.76, -0.245], [-0.185, 0.775, -0.14], [-0.22, 0.765, 0.02], [-0.155, 0.735, 0.14], [-0.03, 0.68, 0.19], [0.05, 0.64, 0.14]], 0.052, 0.05, 10, 48), mul(col, 0.86), { ...FRONT, map: cloth, rough: 0.9 }));
    }
    if (cls === 'hunter') {
      wingCollar(T, out, col, trimC, CM, GT);
    }
    if (cls === 'summoner') {
      // Широкое оплечье: золото, эмаль и перья
      A(part(B.skin('sumy', { top: 0.755, low: (a) => 0.6 - 0.05 * bump(a, 0.5), off: 0.036, nv: 5, rep: [18, 1] }), trimC, { ...FRONT, ...braid }));
      A(part(B.pipe('sumyr', ringLine((a) => 0.6 - 0.05 * bump(a, 0.5)), 0.009, 0.038, 56), trimC, { ...FRONT, ...GT }));
      for (let i = 0; i < 15; i++) {
        const a = (i - 7) * 0.36 + 0.0;
        const f = new THREE.Group();
        f.add(part(plate('sumfeather2', [[0, 0.03], [0.026, 0.0], [0.03, -0.09], [0, -0.16], [-0.03, -0.09], [-0.026, 0.0]], 0.008, 0.003), [mix(cl, S.glow, 0.5), mul(cl, 1.25), mix(cl, 0xffffff, 0.55)][Math.abs(i - 7) % 3], { ...FRONT, rough: 0.6 }));
        f.add(part(G.box(0.004, 0.15, 0.006), trimC, { pos: [0, -0.07, 0.005], ...FRONT }));
        f.rotation.x = -0.3;
        const h = new THREE.Group();
        h.add(f);
        h.position.set(...B.P(a, 0.6 - 0.05 * bump(a, 0.5), 0.042 + (i % 2) * 0.008));
        h.rotation.y = a;
        A(h);
      }
    }
    if (cls === 'trader' && rank >= 1) A(neckFur(rank));
    if (cls === 'alchemist') {
      // Мантия перегонщицы: оплечье с вышитыми склянками, перевязь с фиалами, куб за спиной
      stillOver(B, r, 0.03, A);
      const low = (a: number) => 0.6 - 0.05 * bump(Math.abs(a) - Math.PI / 2, 0.5) - 0.05 * bump(Math.abs(a) - Math.PI, 0.5);
      for (const s of [-1, 1]) {
        const a0 = s > 0 ? 0.62 : -Math.PI, a1 = s > 0 ? Math.PI : -0.62;
        A(part(B.skin(`alcol${s}`, { a0, a1, top: 0.755, low, off: (_a, _y, v) => 0.034 + 0.006 * v, nu: 40, nv: 6, rep: [2, 0.6] }), mul(col, 0.72), { ...BOTH, ...CM }));
        A(part(B.pipe(`alcolr${s}`, ringLine(low, 36, a0, a1), 0.0075, 0.043, 40), trimC, { ...FRONT, ...(rank >= 1 ? GT : {}) }));
      }
      const pts: AY[] = [[1.0, 0.68], [0.7, 0.58], [0.36, 0.47], [-0.1, 0.34], [-0.72, 0.22], [-1.5, 0.17], [-2.3, 0.25], [-3.14, 0.42], [-4.1, 0.58], [-5.28, 0.68]];
      strapLoop(B, T, out, 'alrb', pts, 0.055, 0.046, LEATHER, tr, GT, 0);
      const cv = new THREE.CatmullRomCurve3(pts.map(([a, y]) => new THREE.Vector3(a, y, 0)), false, 'centripetal');
      for (let i = 0; i < 4; i++) {
        const q = cv.getPoint(0.1 + i * 0.075);
        A(seat(vialOn([0xff6a5a, 0xffc040, 0x6ff0c0, 0x7ab8ff][i], rank), B, q.x, q.y, 0.064, 0.7));
      }
    }
    if (cls === 'dwarf') furCollar(T, out, rank >= 3 ? 0xf4ecd8 : rank >= 4 ? 0x5a1a14 : 0x9a7a54, 1.42);
    if (wolf) {
      // Оборотень: запа́х с тесьмой, шкура через плечо по телу, ожерелье из клыков
      A(drapes(part(B.tail('wwk', { a0: 0.12, a1: Math.PI * 2 + 0.4, y0: 0.12, y1: (a) => -0.26 - 0.1 * Math.max(0, Math.sin((a - 0.1) / 2)), flare: 0.08, off: 0.02, folds: 8, amp: 0.02, nu: 72, rep: [5, 2] }), col, { ...BOTH, ...CM })));
      A(drapes(part(B.tail('wwkh', { a0: 0.12, a1: Math.PI * 2 + 0.4, y0: 0.12, y1: (a) => -0.26 - 0.1 * Math.max(0, Math.sin((a - 0.1) / 2)), flare: 0.08, off: 0.025, folds: 8, amp: 0.02, nu: 72, v0: 0.86, v1: 1.01, rep: [26, 1] }), trimC, { ...BOTH, ...braid })));
      const pc = rank >= 4 ? 0x5a1a14 : rank === 3 ? 0xe8dcc4 : 0x8a7a64;
      const path: AY[] = [[-0.75, 0.73], [-0.35, 0.56], [0.15, 0.4], [0.75, 0.24], [1.4, 0.16], [2.2, 0.24], [3.0, 0.42], [3.8, 0.6], [4.6, 0.72], [5.5, 0.73]];
      A(part(B.strap('pelt', path, 0.17, 0.05, 44, [1, 6]), pc, { ...FRONT, map: furTex(), rough: 0.95 }));
      const cv = new THREE.CatmullRomCurve3(path.map(([a, y]) => new THREE.Vector3(a, y, 0)), false, 'centripetal');
      const n = fine() ? 40 : 14;
      for (const sd of [-1, 1]) {
        // Клочья по краям шкуры
        const g = new THREE.Group();
        for (let i = 0; i < n; i++) {
          const p = cv.getPoint((i + 0.5) / n);
          const q = cv.getPoint(Math.min(1, (i + 0.8) / n));
          const dir = Math.atan2(q.y - p.y, (q.x - p.x) * 0.3);
          const h = part(tube(`pelttuft${i % 3}`, [[0, 0.02, 0.004], [0.004, -0.03, 0.01], [0.012 * ((i % 3) - 1), -0.066 - (i % 3) * 0.012, -0.004]], 0.03, 0.004, 6, 6, 0.32), i % 2 ? pc : mul(pc, 0.8), { ...FRONT, map: furTex(), rough: 0.95 });
          seat(h, B, p.x - Math.sin(dir) * sd * 0.27, p.y + Math.cos(dir) * sd * 0.07, 0.04, dir + (sd > 0 ? Math.PI : 0));
          g.add(h);
        }
        A(g);
      }
      for (let i = 0; i < 9; i++) {
        const a = (i - 4) * 0.2;
        const c = part(G.cone(0.017, 0.075 - Math.abs(i - 4) * 0.006, 7), 0xf2ead8, { ...FRONT, rough: 0.35 });
        c.position.set(...B.P(a, 0.6 + Math.abs(a) * 0.09, 0.058));
        c.rotation.set(Math.PI, 0, a * 0.25);
        A(c);
      }
      A(part(B.pipe('wwneck', Array.from({ length: 9 }, (_, i): AY => { const a = (i - 4) * 0.22; return [a, 0.64 + Math.abs(a) * 0.1]; }), 0.007, 0.05, 20), 0x3a2414, FRONT));
    }
    // Расширяющиеся рукава (кроме оборотня и гнома): раструб с тесьмой и подкладкой
    if (!wolf && cls !== 'dwarf')
      for (const fore of [rig.foreL, rig.foreR]) {
        const L = rig.foreLen;
        const g = new THREE.Group();
        g.position.set(0, -L * 0.3, 0);
        const k = rig.limb ?? 1;
        const rx = 0.066 * k;
        if (cls === 'warrior' && fore === rig.foreL && !rig.dummy) {
          // Рука со щитом: раструб прошёл бы сквозь щит — рукав узкий, с манжетой
          g.add(part(lathe(`rslt${k}`, [[rx, 0], [rx + 0.012, -0.05], [rx + 0.012, -0.14], [rx + 0.004, -0.165]], 20), col, { ...BOTH, ...CM }));
          g.add(part(lathe(`rslth${k}`, [[rx + 0.016, -0.115], [rx + 0.02, -0.125], [rx + 0.018, -0.168], [rx + 0.012, -0.172]], 20), trimC, { ...BOTH, rough: 0.5, metal: rank >= 1 ? 0.6 : 0 }));
          add(fore, out, g);
          continue;
        }
        g.add(part(lathe(`rsl${k}`, [[rx, 0], [rx + 0.028, -0.1], [rx + 0.075, -0.2], [rx + 0.1, -0.265]], 20), col, { scale: [0.92, 1, 1.05], ...BOTH, ...CM }));
        g.add(part(lathe(`rslh${k}`, [[rx + 0.082, -0.205], [rx + 0.106, -0.265], [rx + 0.106, -0.27]], 20), trimC, { scale: [0.92, 1, 1.05], ...BOTH, rough: 0.5, metal: rank >= 1 ? 0.6 : 0 }));
        add(fore, out, g);
        add(fore, out, part(G.torus(rx + 0.004, 0.009, Math.PI * 2, 5, 18), trimC, { pos: [0, -L * 0.3, 0], rot: [Math.PI / 2, 0, 0], ...FRONT, ...GT }));
      }
    else if (cls === 'dwarf') for (const [, fore, s] of arms) armPlates(rig, rig.armL, fore, s, out, rank >= 1 ? tr : LEATHER, mul(trimC, 0.8), rank >= 1 ? { ...GT, map: engraveTex() } : { map: leatherTex() }, GT, 0, false);
    // Пояс
    if (cls === 'dwarf') {
      belt(B, T, out, 0.12, 0.11, 0.036, LEATHER, tr, GT, 1.15);
      for (const a of [-1.5, -1.05, -0.62, 0.62, 1.05, 1.5]) A(seat(part(block(0.055, 0.06, 0.016, 0.006), tr, { ...FRONT, ...GT }), B, a, 0.12, 0.046));
    } else if (!wolf) {
      const sash = rank >= 1 ? mix(tr, cl, 0.18) : 0x7a4a2a;
      A(part(B.skin('sash', { top: 0.185, low: 0.075, off: (a, _y, v) => 0.036 + 0.012 * Math.sin(v * Math.PI) + 0.005 * Math.sin(v * 16 + a * 2), nv: 10, rep: [6, 1] }), sash, { ...FRONT, map: clothTex(), rough: 0.7 }));
      // Узел и два конца с кистями
      const g = new THREE.Group();
      g.add(part(G.sphere(0.034, 12, 9), sash, { pos: [0, 0, 0], scale: [1.15, 1.25, 0.8], ...FRONT, map: clothTex(), rough: 0.7 }));
      for (const [x, l] of [[-0.02, 0.27], [0.032, 0.33]] as const) {
        const e = new THREE.Group();
        e.add(part(cape(0.06, l, { wrap: 0.004, folds: 2, amp: 0.006, flare: 0.35, lift: 0 }), sash, { ...FRONT, map: clothTex(), rough: 0.7, rot: [0, Math.PI, 0] }));
        e.add(part(G.cone(0.026, 0.07, 10), mul(sash, 0.85), { pos: [0, -l - 0.03, 0], ...FRONT }));
        e.add(part(G.sphere(0.014, 8, 6), trimC, { pos: [0, -l, 0], ...FRONT, ...GT }));
        e.position.set(x, -0.02, 0);
        e.rotation.z = x * 3.2;
        g.add(e);
      }
      g.position.set(...B.P(long ? 0 : 0.32, 0.12, long ? 0.085 : 0.07));
      // Подол мага — широкий конус со складками: концы кушака ложатся поверх него, а не внутрь
      if (cls === 'mage') g.position.z = Math.max(g.position.z, 0.335);
      g.rotation.set(cls === 'mage' ? -0.4 : long ? -0.34 : -0.26, long ? 0 : 0.3, 0);
      g.userData.hang = 'front';
      A(g);
    } else belt(B, T, out, 0.12, 0.085, 0.03, LEATHER, tr, GT);
    // Знак на груди, руны по подолу у старших
    if (!wolf && !(cls === 'mage' && amulet)) emblem(S.emblem, B, T, out, cls === 'mage' || cls === 'warrior' ? (amulet ? 0.27 : 0.4) : amulet ? 0.28 : cls === 'summoner' ? 0.44 : 0.47, embK * (0.85 + rank * 0.07), rank >= 1 ? tr : trimC, cl, S.glow, rank >= 1 ? GT : {}, rank, 0.04);
    if (wolf) return { torso: col, sleeve: col, metal: false, keep: true };
    return { torso: col, sleeve: col, metal: false, sleeveMap: cloth };
  }

  // ---------------------------------------------------------- Кожаный доспех
  function buildLeather(): ArmorLook {
    const lt = leatherTex();
    const gr = grainTex();
    const LM: Mat = { map: rank >= 4 ? scaleTex() : gr, rough: rank >= 4 ? 0.45 : 0.62, metal: rank >= 4 ? 0.3 : 0 };
    const dk = mul(lc, 0.66);
    const lt2 = mix(lc, 0xffffff, 0.12);
    const stitch = (name: string, pts: AY[], off = 0.032) => {
      // Шов: валик в тон и светлые стежки рядом
      A(part(B.pipe(name, pts, 0.0065, off - 0.004, 28), dk, FRONT));
      if (!fine()) return;
      const cv = new THREE.CatmullRomCurve3(pts.map(([a, y]) => new THREE.Vector3(a, y, 0)), false, 'centripetal');
      const g = new THREE.Group();
      for (let i = 0; i < 16; i++) {
        const p = cv.getPoint((i + 0.5) / 16);
        const q = cv.getPoint((i + 0.7) / 16);
        const d = Math.atan2(q.y - p.y, (q.x - p.x) * 0.3);
        g.add(seat(part(G.box(0.02, 0.0045, 0.004), 0xd8c08a, FRONT), B, p.x - Math.sin(d) * 0.05, p.y + Math.cos(d) * 0.014, off, d));
      }
      A(g);
    };
    if (!wolf) {
      const cloth = cls === 'mage';
      A(part(B.skin('jerkin', { top: 0.755, low: 0.07, off: (a, y) => 0.02 + 0.005 * bump(y - 0.24, 0.05) * Math.abs(Math.sin(a * 6)), nu: 72, nv: 14, rep: [4, 2] }), cloth ? cl : lc, { ...FRONT, ...(cloth ? { map: clothTex(), rough: 0.9 } : LM) }));
      A(drapes(part(B.tail('jskirt', { a0: 0.1, a1: Math.PI * 2 - 0.1, y0: 0.1, y1: cls === 'hunter' ? -0.42 : -0.17, flare: cls === 'hunter' ? 0.14 : 0.06, off: 0.024, folds: 8, amp: 0.014, nu: 60, rep: [4, 1] }), cls === 'mage' ? cl : lc, { ...BOTH, map: cls === 'mage' ? clothTex() : gr, rough: 0.7 })));
      A(drapes(part(B.tail('jskirth', { a0: 0.1, a1: Math.PI * 2 - 0.1, y0: 0.1, y1: cls === 'hunter' ? -0.42 : -0.17, flare: cls === 'hunter' ? 0.14 : 0.06, off: 0.029, folds: 8, amp: 0.014, nu: 60, v0: cls === 'hunter' ? 0.94 : 0.87, v1: 1.01 }), rank >= 1 ? tr : dk, { ...BOTH, ...(rank >= 1 ? GT : { map: lt }) })));
      // Кокетка на плечах и боковые швы
      const yoke = (a: number) => 0.6 - 0.05 * bump(a, 0.35) - 0.07 * bump(Math.abs(a) - Math.PI, 0.45) + 0.03 * bump(Math.abs(a) - Math.PI / 2, 0.4);
      A(part(B.skin('yoke', { top: 0.755, low: yoke, off: 0.031, nv: 6, rep: [4, 0.7] }), dk, { ...FRONT, map: gr, rough: 0.6 }));
      A(part(B.pipe('yoker', ringLine(yoke), 0.0065, 0.032, 56), rank >= 1 ? tr : mul(lc, 0.5), { ...FRONT, ...(rank >= 1 ? GT : {}) }));
      for (const s of [-1, 1]) {
        stitch(`side${s}`, [[s * 1.35, 0.5], [s * 1.3, 0.3], [s * 1.35, 0.14]]);
        stitch(`back${s}`, [[s * 2.5, 0.53], [s * 2.62, 0.34], [s * 2.55, 0.14]]);
        A(part(B.pipe(`jarm${s}`, armhole(s), 0.01, 0.028, 26), dk, FRONT));
      }
      if (cls !== 'hunter') A(part(lathe('jcol', [[0.2, 0.705], [0.19, 0.77], [0.2, 0.815], [0.206, 0.81]], 24, 0.42, Math.PI * 2 - 0.84), dk, { scale: [1.12, 1, 1.02], ...BOTH, map: gr }));
    }
    belt(B, T, out, 0.115, 0.08, wolf ? 0.022 : 0.04, LEATHER, tr, GT);
    const clasp = (y: number, half = 0.42) => {
      A(part(B.strap(`clasp${y}|${half}`, [[-half, y], [0, y - 0.004], [half, y]], 0.044, 0.036, 14, [0.4, 1]), LEATHER, { ...FRONT, map: lt, rough: 0.6 }));
      A(seat(buckle(0.05, 0.058, tr, GT), B, 0, y - 0.004, 0.046));
      A(part(B.studs(`clasps${y}|${half}`, [[-half + 0.05, y], [half - 0.05, y]], 0.011, 0.037), tr, { ...FRONT, ...GT }));
    };
    switch (cls) {
      case 'warrior': {
        // Бригантина: ряды пластин под сукном — клёпки по три, кромки рядов
        const pts: AY[] = [];
        for (let row = 0; row < 5; row++) for (let i = 0; i < 18; i++) pts.push([((i + (row % 2) * 0.5) / 18) * Math.PI * 2, 0.525 - row * 0.078]);
        A(part(B.studs('brig', pts, 0.0125, 0.03), tr, { ...FRONT, ...GT }));
        for (let row = 0; row < 4; row++) A(part(B.pipe(`brigr${row}`, ringLine(() => 0.486 - row * 0.078), 0.005, 0.02, 48), dk, FRONT));
        clasp(0.56, 0.36);
        skirt('tabard', B, rig, out, lc, tr, cl, LM, GT, rank, false, false, wolf ? 0 : 0.036);
        break;
      }
      case 'mage': {
        // Корсет: кожа до груди, косточки, шнуровка крест-накрест
        const top = (a: number) => 0.5 + 0.05 * bump(Math.abs(a) - 0.5, 0.28) - 0.03 * bump(a, 0.2);
        A(part(B.skin('corset', { top, low: 0.08, off: (a) => 0.034 - 0.01 * bump(a, 0.09), nu: 72, nv: 10, rep: [4, 1.6] }), lc, { ...FRONT, ...LM }));
        A(part(B.pipe('corsetr', ringLine(top, 64), 0.008, 0.036, 64), tr, { ...FRONT, ...GT }));
        for (const a of [-1.1, -0.65, 0.65, 1.1, 1.9, 2.5, 3.14, -2.5, -1.9]) A(part(B.pipe(`bone${a}`, [[a * 1.03, top(a) - 0.02], [a, 0.28], [a * 0.98, 0.15]], 0.006, 0.034, 12), dk, FRONT));
        for (let i = 0; i < 6; i++) for (const s of [-1, 1]) A(part(B.pipe(`cl${i}${s}`, [[-0.16 * s, 0.43 - i * 0.052], [0.16 * s, 0.47 - i * 0.052]], 0.005, 0.038, 6), 0xe8dcc0, FRONT));
        A(part(B.studs('cey', Array.from({ length: 14 }, (_, i): AY => [i % 2 ? 0.17 : -0.17, 0.47 - Math.floor(i / 2) * 0.052]), 0.009, 0.034), tr, { ...FRONT, ...GT }));
        break;
      }
      case 'archer': {
        // Тиснёные листья на груди и стёжка ремнями
        for (const s of [-1, 1]) for (let i = 0; i < 2; i++) {
          const g = new THREE.Group();
          g.add(part(plate('jleaf', [[0, 0.075], [0.032, 0.035], [0.036, -0.015], [0, -0.075], [-0.036, -0.015], [-0.032, 0.035]], 0.008, 0.003), lt2, { ...FRONT, map: gr }));
          g.add(part(G.box(0.005, 0.13, 0.006), dk, { pos: [0, 0, 0.004], ...FRONT }));
          A(seat(g, B, s * (0.62 + i * 0.36), 0.45 - i * 0.09, 0.026, -s * 0.5));
        }
        for (const y of [0.55, 0.42, 0.29]) clasp(y, 0.3);
        skirt('leaf', B, rig, out, lc, tr, cl, LM, GT, rank, false, false, wolf ? 0 : 0.036);
        break;
      }
      case 'hunter':
        wingCollar(T, out, lc, tr, { map: gr, rough: 0.6 }, GT);
        strapLoop(B, T, out, 'hx1', [[-0.95, 0.7], [-0.45, 0.55], [0.1, 0.4], [0.75, 0.24], [1.5, 0.18], [2.4, 0.32], [3.14, 0.47], [4.0, 0.62], [5.2, 0.7]], 0.055, 0.038, 0x1c1a20, tr, GT);
        strapLoop(B, T, out, 'hx2', [[0.95, 0.7], [0.45, 0.55], [-0.1, 0.4], [-0.75, 0.24], [-1.5, 0.18], [-2.4, 0.32], [-3.14, 0.47], [-4.0, 0.62], [-5.2, 0.7]], 0.055, 0.042, 0x1c1a20, tr, GT);
        // Склянки с зельями на ремне
        for (let i = 0; i < 3; i++) {
          const v = new THREE.Group();
          v.add(part(G.cyl(0.016, 0.016, 0.055, 10), [0x9a7aff, 0x5a92ff, 0x7ac8ff][i], { ...FRONT, rough: 0.12 }));
          v.add(part(G.cyl(0.01, 0.012, 0.018, 8), 0xa87a4a, { pos: [0, 0.035, 0], ...FRONT }));
          v.add(part(G.torus(0.0165, 0.004, Math.PI * 2, 4, 12), 0x3a2414, { rot: [Math.PI / 2, 0, 0], ...FRONT }));
          A(seat(v, B, 0.42 + i * 0.17, 0.325 - i * 0.04, 0.058, -0.55));
        }
        break;
      case 'summoner': {
        // Сыромятная куртка: бахрома по кокетке и подолу, бусы в три ряда, костяные застёжки
        const fr = (nm: string, n: number, yf: (a: number) => number, l: number, off: number) => {
          const g = new THREE.Group();
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2;
            const f = part(plate('fringe', [[-0.009, 0], [0.009, 0], [0.006, -l], [-0.006, -l]], 0.005, 0.0015), i % 2 ? lc : lt2, FRONT);
            f.position.set(...B.P(a, yf(a), off));
            f.rotation.set(-0.12 - (i % 3) * 0.03, a, Math.sin(i * 7) * 0.09, 'YXZ');
            g.add(f);
          }
          void nm;
          A(g);
        };
        fr('y', fine() ? 44 : 20, (a) => 0.59 - 0.05 * bump(a, 0.35) - 0.07 * bump(Math.abs(a > Math.PI ? a - Math.PI * 2 : a) - Math.PI, 0.45), 0.095, 0.035);
        fr('s', fine() ? 40 : 18, () => -0.15, 0.12, 0.07);
        for (let k = 0; k < 3; k++) {
          const m = 11 + k * 2;
          A(part(B.studs(`bead${k}`, Array.from({ length: m }, (_, i): AY => { const a = ((i / (m - 1)) * 2 - 1) * (0.55 + k * 0.09); return [a, 0.6 - k * 0.055 + Math.abs(a) * 0.17 - 0.03]; }), 0.0155, 0.036), [tr, 0xf0e6d0, S.glow][k], { ...FRONT, rough: 0.35 }));
        }
        skirt('sash', B, rig, out, lc, tr, cl, LM, GT, rank, false, false, 0.058);
        break;
      }
      case 'umbra': {
        // Куртка ночного лазутчика: косой запах на деревянных пуговицах-палочках, перевязь метательных ножей, вторая — через спину
        stitch('uwrap', [[-0.5, 0.72], [-0.18, 0.6], [0.16, 0.44], [0.4, 0.28], [0.5, 0.14]], 0.033);
        A(part(B.pipe('uwrape', [[-0.5, 0.72], [-0.18, 0.6], [0.16, 0.44], [0.4, 0.28], [0.5, 0.14]], 0.0085, 0.034, 32), rank >= 1 ? tr : dk, { ...FRONT, ...(rank >= 1 ? GT : {}) }));
        for (const [a, y] of [[-0.28, 0.645], [0.02, 0.52], [0.24, 0.39], [0.4, 0.25]] as const) {
          const t = new THREE.Group();
          t.add(part(G.cyl(0.0085, 0.0085, 0.05, 8), rank >= 2 ? tr : 0xd8cfb4, { ...FRONT, rot: [0, 0, 0.5], ...(rank >= 2 ? GT : { rough: 0.5 }) }));
          for (const s of [-1, 1]) t.add(part(tube(`utog${s}`, [[0, 0, 0], [s * 0.03, 0.008, 0], [s * 0.052, 0.0, 0], [s * 0.03, -0.008, 0], [0, 0, 0]], 0.0038, 0.0038, 5, 16), 0xc9a24a, { ...FRONT, rough: 0.9 }));
          A(seat(t, B, a, y, 0.043, -0.5));
        }
        const band: AY[] = [[1.0, 0.7], [0.72, 0.58], [0.4, 0.5], [-0.1, 0.36], [-0.72, 0.24], [-1.5, 0.19], [-2.3, 0.27], [-3.14, 0.44], [-4.1, 0.6], [-5.28, 0.7]];
        strapLoop(B, T, out, 'ubd', band, 0.062, 0.04, LEATHER, tr, GT, 0);
        const cv = new THREE.CatmullRomCurve3(band.map(([a, y]) => new THREE.Vector3(a, y, 0)), false, 'centripetal');
        for (let i = 0; i < 4; i++) {
          const p = cv.getPoint(0.14 + i * 0.062);
          const kn = new THREE.Group();
          kn.add(part(plate('ubdk', [[0, -0.085], [0.014, -0.045], [0.011, 0.005], [-0.011, 0.005], [-0.014, -0.045]], 0.008, 0.003), st, { ...FRONT, ...M, rough: 0.24 }));
          kn.add(part(G.cyl(0.0075, 0.009, 0.045, 7), 0x3a2a1e, { pos: [0, 0.027, 0], ...FRONT, rough: 0.8 }));
          kn.add(part(G.torus(0.0105, 0.0034, Math.PI * 2, 5, 12), tr, { pos: [0, 0.059, 0], ...FRONT, ...GT }));
          kn.add(part(G.box(0.03, 0.03, 0.014), LEATHER, { pos: [0, -0.018, 0.002], ...FRONT, map: lt }));
          A(seat(kn, B, p.x, p.y, 0.054, 0.55));
        }
        // Мешочек с хлопушками и моток нити на поясе
        A(seat(pouch(0.1, 0.11, 0.06, mul(lc, 0.85), tr), B, 1.35, 0.05, 0.07));
        skirt('dags', B, rig, out, lc, tr, rank >= 1 ? cl : mul(lc, 0.9), LM, GT, rank, false, false, 0.03);
        break;
      }
      case 'alchemist': {
        // Куртка перегонщицы: нагрудник фартука на ремнях, в петлях — склянки всех цветов, перевязь с фиалами и мерная ложка
        const bib = (a: number) => 0.56 - 0.02 * bump(Math.abs(a) - 0.55, 0.16);
        A(part(B.skin('albib', { a0: -0.72, a1: 0.72, top: bib, low: 0.1, off: 0.03, nu: 30, nv: 12, rep: [1.4, 1.6] }), rank >= 1 ? mix(lc, cl, 0.1) : mul(lc, 0.9), { ...BOTH, ...LM }));
        A(part(B.pipe('albibr', [...[0.1, 0.2, 0.3, 0.4, 0.49].map((y): AY => [-0.72, y]), ...ringLine((a) => bib(a) - 0.003, 22, -0.69, 0.69), ...[0.49, 0.4, 0.3, 0.2, 0.1].map((y): AY => [0.72, y])], 0.0065, 0.033, 90), rank >= 1 ? tr : dk, { ...FRONT, ...(rank >= 1 ? GT : {}) }));
        for (const s of [-1, 1]) {
          A(part(B.strap(`albs${s}`, [[s * 0.55, 0.53], [s * 0.6, 0.64], [s * 0.62, 0.75]], 0.05, 0.036, 14, [0.5, 1.4]), LEATHER, { ...FRONT, map: lt }));
          A(seat(buckle(0.05, 0.05, tr, GT), B, s * 0.56, 0.565, 0.046));
        }
        // Петли со склянками поперёк груди
        A(part(B.strap('alloop', [[-0.62, 0.3], [-0.3, 0.288], [0, 0.284], [0.3, 0.288], [0.62, 0.3]], 0.034, 0.05, 26, [0.5, 3]), LEATHER, { ...FRONT, map: lt }));
        const COL = [0xff6a5a, 0xffc040, 0x6ff0c0, 0x7ab8ff, 0xc08aff];
        for (let i = 0; i < 5; i++) {
          A(seat(vialOn(COL[i], rank), B, (i - 2) * 0.235, 0.284, 0.058));
        }
        stillOver(B, r, 0.03, A);
        // Мешочек трав, свёрток и ложка на поясе
        A(seat(pouch(0.11, 0.11, 0.06, mul(lc, 0.85), tr), B, 1.3, 0.05, 0.07));
        const sp = new THREE.Group();
        sp.add(part(tube('alspoon', [[0, 0.03, 0], [0.002, -0.05, 0.004], [0, -0.12, 0]], 0.0055, 0.0045, 6, 12), tr, { ...FRONT, ...GT }));
        sp.add(part(G.sphere(0.02, 12, 9), tr, { pos: [0, -0.138, 0], scale: [1, 1.25, 0.45], ...FRONT, ...GT }));
        sp.userData.hang = 'side';
        A(seat(sp, B, -1.2, 0.05, 0.062));
        skirt('apron', B, rig, out, lc, tr, rank >= 1 ? cl : mul(cl, 0.9), LM, GT, rank, false, false, 0.026);
        break;
      }
      case 'trader': {
        // Дорожная куртка купца: застёжки-монеты на петлях, перевязь с монетами через живот, кошели на поясе, меховой ворот
        for (const y of [0.44, 0.17]) {
          for (const s of [-1, 1]) A(part(B.pipe(`frog${y}${s}`, [[0, y], [s * 0.14, y + 0.014], [s * 0.26, y + 0.004], [s * 0.3, y - 0.01], [s * 0.26, y - 0.016], [s * 0.14, y - 0.01], [0, y]], 0.006, 0.027, 26), tr, { ...FRONT, ...GT }));
          A(seat(coin(0.026, tr, finest()), B, 0, y, 0.034));
        }
        const pts: AY[] = [[-1.05, 0.7], [-0.72, 0.55], [-0.45, 0.42], [0.02, 0.29], [0.75, 0.19], [1.6, 0.17], [2.4, 0.3], [3.14, 0.46], [4.0, 0.62], [5.2, 0.7]];
        strapLoop(B, T, out, 'trb', pts, 0.07, 0.036, LEATHER, tr, GT, 0);
        const cv = new THREE.CatmullRomCurve3(pts.map(([a, y]) => new THREE.Vector3(a, y, 0)), false, 'centripetal');
        for (let i = 0; i < 9; i++) {
          const p = cv.getPoint(0.05 + i * 0.055);
          if (Math.abs(p.x) < 0.2) continue;
          A(seat(coin(0.021, rank >= 1 ? tr : 0xb08a48, finest()), B, p.x, p.y, 0.043));
        }
        for (const [a, c, k] of [[0.62, mix(cl, 0x2a1408, 0.2), 1], [0.98, mul(lc, 0.8), 0.82]] as const) {
          const g = new THREE.Group();
          g.add(part(lathe('trpouch', [[0, -0.1], [0.04, -0.094], [0.062, -0.06], [0.056, -0.022], [0.026, 0.004], [0.022, 0.014], [0.036, 0.036], [0.03, 0.034]], 18), c, { ...BOTH, map: gr, rough: 0.75 }));
          g.add(part(G.torus(0.025, 0.006, Math.PI * 2, 6, 16), tr, { pos: [0, 0.01, 0], rot: [Math.PI / 2, 0, 0], ...FRONT, ...GT }));
          const m = coin(0.019, tr, false);
          m.position.set(0, -0.05, 0.061);
          g.add(m);
          g.scale.setScalar(k);
          const h = new THREE.Group();
          h.add(g);
          h.userData.hang = 'side';
          A(seat(h, B, a, 0.035, 0.085));
        }
        if (rank >= 1) A(neckFur(rank));
        skirt('kaftan', B, rig, out, lc, tr, cl, LM, GT, rank, false, false, 0.036);
        break;
      }
      case 'werewolf': {
        // Портупея по меху: два ремня крест-накрест вокруг тела, кольцо, наспинная шкура
        strapLoop(B, T, out, 'ww1', [[-0.9, 0.72], [-0.45, 0.58], [0, 0.44], [0.6, 0.3], [1.3, 0.2], [2.2, 0.27], [3.14, 0.44], [4.0, 0.6], [5.1, 0.72]], 0.066, 0.03, lc, tr, GT);
        strapLoop(B, T, out, 'ww2', [[0.9, 0.72], [0.45, 0.58], [0, 0.44], [-0.6, 0.3], [-1.3, 0.2], [-2.2, 0.27], [-3.14, 0.44], [-4.0, 0.6], [-5.1, 0.72]], 0.066, 0.035, lc, tr, GT);
        A(seat(part(G.torus(0.062, 0.014, Math.PI * 2, 8, 24), tr, { ...FRONT, ...GT }), B, 0, 0.44, 0.052));
        A(seat(part(lathe('wwring', [[0, 0.02], [0.03, 0.016], [0.05, 0.004], [0.052, 0]], 18), st, { ...FRONT, ...M, rot: [Math.PI / 2, 0, 0] }), B, 0, 0.44, 0.046));
        skirt('loin', B, rig, out, lc, tr, cl, LM, GT, rank, false, false, wolf ? 0 : 0.036);
        break;
      }
      case 'dwarf': {
        // Фартук кузнеца по животу: нагрудник на лямках, карман с молотком и клещами, прожжённый край
        // Кожа фартука — своя, тёплая и плотная; кант и заклёпки — в отделку доспеха: иначе это пустой светлый лист
        const ap0 = [0x8a5226, 0x7c4420, 0x5e2e18, 0x96561e, 0x4a1410][rank];
        const ap1 = mul(ap0, 0.55);
        const edge = rank >= 1 ? tr : ap1;
        const EM: Mat = rank >= 1 ? GT : { map: lt };
        const half = (y: number) => (y > 0.2 ? 0.62 + (0.6 - y) * 0.9 : 1.0);
        A(part(B.skin('apron', { a0: (v) => -half(0.6 - v * 0.55), a1: (v) => half(0.6 - v * 0.55), top: 0.6, low: 0.05, off: 0.052, nu: 26, nv: 12, rep: [2, 2] }), ap0, { ...BOTH, map: gr, rough: 0.7 }));
        for (const s of [-1, 1]) {
          A(part(B.pipe(`apre${s}`, Array.from({ length: 9 }, (_, i): AY => { const y = 0.6 - (i / 8) * 0.55; return [s * half(y), y]; }), 0.012, 0.051, 24), edge, { ...FRONT, ...EM }));
          A(part(B.pipe(`aprs2${s}`, Array.from({ length: 9 }, (_, i): AY => { const y = 0.585 - (i / 8) * 0.53; return [s * (half(y) - 0.13), y]; }), 0.0055, 0.053, 24), ap1, FRONT));
          A(part(B.studs(`aprn${s}`, Array.from({ length: 7 }, (_, i): AY => { const y = 0.55 - i * 0.075; return [s * (half(y) - 0.065), y]; }), 0.011, 0.056), tr, { ...FRONT, ...GT }));
          A(part(B.strap(`aprs${s}`, [[s * 0.56, 0.58], [s * 0.7, 0.72], [s * 1.6, 0.755], [s * 2.6, 0.7], [Math.PI * s, 0.5]], 0.05, 0.042, 24, [0.5, 3]), LEATHER, { ...FRONT, map: lt }));
          A(part(B.studs(`aprr${s}`, [[s * 0.54, 0.57]], 0.02, 0.056), tr, { ...FRONT, ...GT }));
        }
        A(part(B.pipe('aprt', [[-0.62, 0.6], [0, 0.6], [0.62, 0.6]], 0.012, 0.051, 16), edge, { ...FRONT, ...EM }));
        // Накладка на животе: полоса толстой кожи на заклёпках, над ней — шов
        A(part(B.skin('aprband', { a0: -0.86, a1: 0.86, top: 0.185, low: 0.07, off: 0.06, nu: 22, nv: 4, rep: [1.6, 0.4] }), ap1, { ...BOTH, map: gr, rough: 0.6 }));
        A(part(B.pipe('aprbt', [[-0.86, 0.185], [-0.4, 0.185], [0, 0.185], [0.4, 0.185], [0.86, 0.185]], 0.006, 0.062, 20), edge, { ...FRONT, ...EM }));
        const g = new THREE.Group();
        const ap = { a0: -1.0, a1: 1.0, y0: 0.06, y1: (a: number) => -0.32 + 0.05 * Math.abs(a), flare: 0.09, off: 0.078, folds: 5, amp: 0.008, nu: 24 };
        g.add(part(B.tail('aprl', { ...ap, rep: [2, 1.4] }), ap0, { ...BOTH, map: gr, rough: 0.7 }));
        g.add(part(B.tail('aprlh', { ...ap, off: 0.081, v0: 0.9, v1: 1.01 }), edge, { ...BOTH, ...EM }));
        g.userData.hang = 'front';
        A(g);
        // Карман с инструментом
        A(part(B.skin('pocket', { a0: 0.12, a1: 0.7, top: 0.33, low: 0.2, off: (_a, _y, v) => 0.062 + 0.014 * Math.sin(v * Math.PI * 0.8), nu: 10, nv: 5, rep: [1, 0.6] }), mul(ap0, 0.72), { ...FRONT, map: gr }));
        A(part(B.pipe('pockr', [[0.12, 0.2], [0.12, 0.33], [0.4, 0.33], [0.7, 0.33], [0.7, 0.2], [0.4, 0.195], [0.12, 0.2]], 0.006, 0.062, 36), dk, FRONT));
        const hm = new THREE.Group();
        hm.add(part(G.cyl(0.011, 0.012, 0.16, 8), 0x8a5a2b, FRONT));
        hm.add(part(block(0.1, 0.045, 0.045, 0.008), 0x8a8f98, { pos: [0, 0.08, 0], ...FRONT, metal: 0.8, rough: 0.35 }));
        A(seat(hm, B, 0.3, 0.36, 0.07, 0.12));
        const tg = new THREE.Group();
        for (const s of [-1, 1]) tg.add(part(tube(`tongs${s}`, [[s * 0.018, -0.06, 0], [s * 0.012, 0.02, 0], [-s * 0.014, 0.05, 0], [-s * 0.004, 0.1, 0]], 0.007, 0.006, 5, 10), 0x5a5e66, { ...FRONT, metal: 0.8, rough: 0.4 }));
        A(seat(tg, B, 0.55, 0.36, 0.068, -0.1));
        break;
      }
    }
    if (!wolf) for (const s of [-1, 1]) {
      // Подсумки на поясе
      const pouch = new THREE.Group();
      pouch.add(part(block(0.105, 0.11, 0.06, 0.014), LEATHER, { ...FRONT, map: gr }));
      pouch.add(part(plate('pouchflap', [[-0.056, 0.058], [0.056, 0.058], [0.056, 0.01], [0.03, -0.018], [0, -0.026], [-0.03, -0.018], [-0.056, 0.01]], 0.014, 0.005), 0x3a2414, { pos: [0, 0, 0.03], ...FRONT, map: gr }));
      pouch.add(part(G.sphere(0.011, 8, 6), tr, { pos: [0, -0.008, 0.042], ...FRONT, ...GT }));
      A(seat(pouch, B, s * 1.28, 0.045, 0.075));
    }
    for (const [arm, fore, s] of arms) {
      pauldron(S.pauldron, rig, arm, s, out, lc, tr, cl, LM, GT, rank, S.glow);
      // Наруч на шнуровке
      const L = rig.foreLen;
      const k = Math.round((rig.limb ?? 1) * 50) / 50;
      add(fore, out, part(lathe(`lbr${k}`, [[0.06 * k, -0.86], [0.066 * k, -0.82], [0.078 * k, -0.34], [0.084 * k, -0.26], [0.08 * k, -0.24]], 18), cls === 'hunter' ? 0x1c1a20 : LEATHER, { scale: [1, L, 1], ...FRONT, map: gr, rough: 0.6 }));
      for (const [y, rr] of [[0.27, 0.083], [0.82, 0.067]] as const) add(fore, out, part(G.torus(rr * k, 0.007, Math.PI * 2, 5, 18), tr, { pos: [0, -L * y, 0], rot: [Math.PI / 2, 0, 0], ...FRONT, ...GT }));
      if (fine()) for (let i = 0; i < 4; i++) for (const d of [-1, 1]) add(fore, out, part(G.box(0.038, 0.005, 0.005), 0xd8c8a0, { pos: [-s * 0.074 * k * (1 - i * 0.03), -L * (0.36 + i * 0.12), 0], rot: [d * 0.7, Math.PI / 2, 0], ...FRONT }));
      add(fore, out, part(plate('lbrpl', [[0, 0.055], [0.03, 0.03], [0.026, -0.04], [0, -0.065], [-0.026, -0.04], [-0.03, 0.03]], 0.012, 0.005), rank >= 1 ? tr : dk, { pos: [s * 0.078 * k, -L * 0.52, 0], rot: [0, s * Math.PI / 2, 0], ...FRONT, ...(rank >= 1 ? { ...GT, map: engraveTex() } : {}) }));
    }
    if (rank >= 1 && (cls === 'archer' || cls === 'dwarf' || cls === 'warrior')) furCollar(T, out, rank >= 4 ? 0x5a1a14 : rank >= 3 ? 0xffe8c8 : rank >= 2 ? 0x5a4e6a : 0xd8cbb4, cls === 'dwarf' ? 1.42 : 1.26);
    if (!wolf && cls !== 'archer') emblem(S.emblem, B, T, out, cls === 'trader' ? 0.3 : cls === 'dwarf' ? 0.47 : cls === 'hunter' ? (amulet ? 0.2 : 0.6) : amulet ? 0.27 : cls === 'summoner' ? 0.4 : 0.47, embK * 0.8, tr, cl, S.glow, GT, rank, cls === 'trader' ? 0.054 : cls === 'dwarf' ? 0.068 : cls === 'hunter' ? 0.05 : 0.046);
    if (rank >= 3) {
      // Огненные перья на плече у лучника и призывателя, у прочих — сияние
      if (cls === 'archer' || cls === 'summoner')
        for (let i = 0; i < 7; i++) {
          // Веер огненных перьев за плечом: длинные сзади, у каждого стержень
          const f = new THREE.Group();
          const c = [0xe8481a, 0xff7a20, 0xffb030][i % 3];
          f.add(part(plate('phx2', [[0, 0], [0.02, 0.03], [0.032, 0.13], [0.022, 0.22], [0, 0.29], [-0.022, 0.22], [-0.032, 0.13], [-0.02, 0.03]], 0.007, 0.0025), c, { ...FRONT, rough: 0.5 }));
          f.add(part(plate('phxtip', [[0, 0.15], [0.014, 0.21], [0, 0.275], [-0.014, 0.21]], 0.01, 0.002), 0xffe070, { ...FRONT, rough: 0.4 }));
          f.add(part(G.box(0.004, 0.24, 0.011), 0xfff0b0, { pos: [0, 0.12, 0], ...FRONT }));
          f.position.set(-0.05 - (i % 2) * 0.012, 0.075, -0.03 - i * 0.012);
          f.rotation.set(-0.25 - i * 0.09, 0.55, 1.25 - i * 0.2, 'ZXY');
          f.scale.setScalar(1.05 - Math.abs(i - 3) * 0.07);
          add(rig.armL, out, f);
        }
    }
    if (rank >= 2 && !amulet && cls === 'archer') A(seat(gem(RARITY_HEX[r], 0.03, [0, 0, 0], out), B, 0, 0.64, 0.05));
    if (wolf) return { torso: lc, sleeve: lc, metal: false, keep: true };
    return { torso: cls === 'mage' ? cl : lc, sleeve: cls === 'mage' ? cl : lc, metal: false, sleeveMap: cls === 'mage' ? clothTex() : gr };
  }
}
