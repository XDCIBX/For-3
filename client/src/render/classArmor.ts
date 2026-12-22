import * as THREE from 'three';
import type { HeroClass, Rarity } from '@game/shared';
import { G, RARITY_HEX, part, toon } from './toon';
import { torsoFrontZ } from './anatomy';
import { chainTex, clothTex, leatherTex, metalTex, quiltTex, scaleTex } from './textures';
import { buildCoat, buildHarness, buildScale } from './armorSets';
import { block, lathe, plate, tube } from './forge';
import { cape, fine, furPatch } from './details';
import { add, band, gem, halo, LEATHER, RANK, rivets, robeSkirt, shell, type ArmorLook, type Built, type GearPal, type Rig } from './equipment';

/**
 * Доспехи из лавки в стиле класса. Шаблон (латы, мантия, кожа) задаёт «вес» доспеха, редкость — богатство
 * отделки, а класс — палитру, силуэт наплечников, знак на груди и низ доспеха:
 *   воин — рыцарские латы с табардом и гербом; маг — серебристо-лиловые латы чародея со звездой;
 *   лучник — зелёная бронза с наплечниками-листьями; охотник — чернёная сталь с шипами и красной кромкой;
 *   призыватель — золочёные оплечья и длинная риза с солнцем; оборотень — ремни, пластины и шкуры поверх меха;
 *   гном — массивные латы с золотой плетёнкой, круглыми наплечниками и пластинчатым килтом.
 */

type R5 = Record<Rarity, number>;
type Pauldron = 'lames' | 'star' | 'leaf' | 'spike' | 'gilded' | 'fur' | 'round';
type Emblem = 'crest' | 'star' | 'leaf' | 'eye' | 'sun' | 'claw' | 'rune';
type Skirt = 'tabard' | 'robe' | 'leaf' | 'rags' | 'sash' | 'loin' | 'kilt';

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
    trim: r5(0x8a3a34, 0xb03a34, 0xc8402e, 0xe85a3a, 0x5dff8a),
    cloth: r5(0x3c404c, 0x4a1a24, 0x2a1a3a, 0x5a0e14, 0x1a0a10),
    leather: r5(0x3a3a44, 0x2a2a34, 0x2a1a2a, 0x3a1414, 0x14100e),
    pauldron: 'spike',
    emblem: 'eye',
    skirt: 'rags',
    glow: 0x5dff8a,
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
};

/** Палитра шлема, капюшона и поножей класса в тон доспеху. */
export function gearPal(cls: HeroClass, r: Rarity): GearPal {
  const st = STYLE[cls];
  return { steel: st.steel[r], trim: st.trim[r], cloth: st.cloth[r] };
}

type Mat = { metal?: number; rough?: number; map?: THREE.Texture };
type V3 = [number, number, number];

/** Точка на груди торса (с отступом наружу). */
function chest(x: number, y: number, off = 0.01, k = 1): V3 {
  return [x, y, torsoFrontZ(x, y, 1, 1.12, 0) * k + off];
}

// ============================================================ Наплечники

/** Наплечник стиля на плече (группа руки). col — основа, tr — кант, cl — ткань/эмаль. */
export function pauldron(kind: Pauldron, rig: Rig, arm: THREE.Group, s: number, out: Built, col: number, tr: number, cl: number, M: Mat, GT: Mat, rank: number, glowCol: number) {
  const A = (o: THREE.Object3D) => add(arm, out, o);
  const ph = s > 0 ? Math.PI / 2 : -Math.PI / 2;
  switch (kind) {
    case 'lames': {
      for (let i = 0; i < 3; i++) {
        const lc = i === 0 ? (rank >= 3 ? tr : cl) : col;
        A(part(G.halfSphere(0.17 - i * 0.012), lc, { pos: [s * 0.01, 0.04 - i * 0.065, 0], scale: [1.18, 0.62, 1.12], rot: [0, 0, s * 0.12], outline: false, ...(i === 0 && rank < 3 ? { metal: 0.45, rough: 0.3 } : i === 0 ? GT : M) }));
      }
      rivets(arm, out, tr, [[s * 0.02, 0.12, 0.13], [s * 0.02, 0.12, -0.13], [s * 0.16, 0.08, 0]], 0.014);
      break;
    }
    case 'star': {
      // Наплечник чародея: гладкий купол и два загнутых вверх «пера», камень в оправе
      A(part(G.halfSphere(0.15), col, { pos: [s * 0.01, 0.03, 0], scale: [1.15, 0.7, 1.1], rot: [0, 0, s * 0.1], outline: false, ...M }));
      A(part(G.torus(0.165, 0.012, Math.PI * 2, 4, 20), tr, { pos: [s * 0.01, 0.03, 0], rot: [Math.PI / 2, 0, 0], scale: [1.15, 1.1, 1], outline: false, ...GT }));
      for (const z of [-0.06, 0.06]) {
        const fin = part(plate('starfin', [[0, 0], [0.05, 0.01], [0.11, 0.1], [0.1, 0.24], [0.06, 0.14], [0, 0.05]], 0.016, 0.005), rank >= 2 ? tr : col, { outline: false, ...(rank >= 2 ? GT : M) });
        fin.position.set(s * 0.1, 0.06, z);
        fin.rotation.set(0, s > 0 ? 0 : Math.PI, s * -0.15);
        A(fin);
      }
      A(gem(rank >= 1 ? glowCol : 0x9aa0c8, 0.03, [s * 0.05, 0.13, 0], out));
      break;
    }
    case 'leaf': {
      // Наплечник из трёх листьев внахлёст с прожилкой
      A(part(G.halfSphere(0.13), col, { pos: [s * 0.01, 0.03, 0], scale: [1.1, 0.7, 1.05], outline: false, ...M }));
      const leaf: [number, number][] = [[0, 0.1], [0.06, 0.07], [0.085, -0.02], [0.06, -0.12], [0, -0.17], [-0.06, -0.12], [-0.085, -0.02], [-0.06, 0.07]];
      for (let i = 0; i < 3; i++) {
        const a = (i - 1) * 0.65;
        const g = new THREE.Group();
        g.add(part(plate('leafplate', leaf, 0.014, 0.005), i === 1 ? col : new THREE.Color(col).multiplyScalar(0.85).getHex(), { outline: false, ...M }));
        g.add(part(G.box(0.008, 0.24, 0.006), tr, { pos: [0, -0.03, 0.01], outline: false, ...GT }));
        g.position.set(s * (0.11 + Math.cos(a) * 0.02), 0.03 - Math.abs(i - 1) * 0.02, Math.sin(a) * 0.1);
        g.rotation.set(0, ph + a * s * -1, 0);
        g.rotateX(-0.5);
        A(g);
      }
      break;
    }
    case 'spike': {
      // Чернёный купол с кромкой и тремя изогнутыми шипами
      A(part(G.halfSphere(0.16), col, { pos: [s * 0.01, 0.03, 0], scale: [1.15, 0.8, 1.1], rot: [0, 0, s * 0.12], outline: false, ...M }));
      A(part(G.torus(0.178, 0.014, Math.PI * 2, 4, 22), tr, { pos: [s * 0.01, 0.03, 0], rot: [Math.PI / 2, 0, 0], scale: [1.15, 1.1, 1], outline: false, ...GT }));
      A(part(G.halfSphere(0.15), col, { pos: [s * 0.02, -0.04, 0], scale: [1.2, 0.55, 1.12], rot: [0, 0, s * 0.18], outline: false, ...M }));
      for (const z of [-0.08, 0, 0.08]) {
        const h = z === 0 ? 0.26 : 0.18;
        A(part(tube(`dhspike${h}`, [[0, 0, 0], [0.03, h * 0.5, 0], [0.09, h, 0]], 0.03, 0.004, 6, 8), rank >= 4 ? 0x1a1214 : 0xd8d2c8, { pos: [s * 0.1, 0.1, z], rot: [0, s > 0 ? 0 : Math.PI, 0], outline: false }));
      }
      break;
    }
    case 'gilded': {
      // Золочёное оплечье: высокий купол, поднятый край-«воротник», ткань-лама и камень духа
      A(part(G.halfSphere(0.17), col, { pos: [s * 0.01, 0.03, 0], scale: [1.2, 0.85, 1.15], outline: false, ...M }));
      A(part(lathe('gildflare', [[0.17, 0.0], [0.2, 0.07], [0.21, 0.13]], 14, ph - 1.3, 2.6), tr, { pos: [s * 0.01, 0.03, 0], scale: [1.18, 1, 1.12], side: THREE.DoubleSide, outline: false, ...GT }));
      A(part(lathe('gildlame', [[0.18, 0.0], [0.19, -0.07]], 14, ph - 1.4, 2.8), cl, { pos: [s * 0.01, 0.0, 0], scale: [1.18, 1, 1.12], side: THREE.DoubleSide, outline: false, map: clothTex() }));
      A(gem(glowCol, 0.034, [s * 0.04, 0.16, 0], out));
      break;
    }
    case 'fur': {
      // Только на левом плече: тяжёлая пластина с шипами и звериная шкура; на правом — ремень
      if (s > 0) {
        A(part(G.torus(0.09, 0.016, Math.PI * 2, 4, 14), LEATHER, { pos: [0, -0.1, 0], rot: [Math.PI / 2, 0, 0], outline: false, map: leatherTex() }));
        break;
      }
      A(part(G.halfSphere(0.18), col, { pos: [s * 0.01, 0.03, 0], scale: [1.18, 0.85, 1.12], rot: [0, 0, s * 0.15], outline: false, ...M }));
      for (const z of [-0.07, 0.07]) A(part(G.cone(0.035, 0.18, 6), tr, { pos: [s * 0.12, 0.15, z], rot: [0, 0, -s * 0.6], outline: false }));
      if (fine()) A(part(furPatch('wwPelt', 34, 0.17, 0.09, 0.03, { yMin: -0.2, yMax: 0.9, down: 1.5 }), rank >= 3 ? 0xf0e8d8 : 0x6a5a48, { pos: [s * 0.02, 0.02, 0], outline: false }));
      else for (let i = 0; i < 4; i++) A(part(G.ico(0.07, 1), 0x6a5a48, { pos: [s * 0.08, 0.06 - i * 0.03, -0.1 + i * 0.07], outline: false }));
      A(part(G.torus(0.1, 0.016, Math.PI * 2, 4, 14), LEATHER, { pos: [0, -0.14, 0], rot: [Math.PI / 2, 0, 0], outline: false, map: leatherTex() }));
      break;
    }
    case 'round': {
      // Массивный круглый наплечник гнома: две ламы, золотой кант и заклёпки
      A(part(G.halfSphere(0.19), col, { pos: [s * 0.015, 0.03, 0], scale: [1.12, 0.92, 1.08], outline: false, ...M }));
      A(part(G.torus(0.205, 0.02, Math.PI * 2, 5, 24), tr, { pos: [s * 0.015, 0.03, 0], rot: [Math.PI / 2, 0, 0], scale: [1.12, 1.08, 1], outline: false, ...GT }));
      A(part(G.halfSphere(0.18), col, { pos: [s * 0.03, -0.05, 0], scale: [1.18, 0.5, 1.1], outline: false, ...M }));
      for (let i = 0; i < 6; i++) {
        const a = ph - 1.0 + (i / 5) * 2.0;
        A(part(G.sphere(0.015, 6, 4), tr, { pos: [s * 0.015 + Math.sin(a) * 0.19, 0.06, Math.cos(a) * 0.18], outline: false, ...GT }));
      }
      break;
    }
  }
  void rig;
}

// ============================================================ Знаки на груди

export function emblem(kind: Emblem, T: THREE.Group, out: Built, y: number, k: number, col: number, accent: number, glowCol: number, GT: Mat, rank: number, off = 0.02) {
  const g = new THREE.Group();
  const P = (geo: THREE.BufferGeometry, c: number, pos: V3 = [0, 0, 0], o: Mat = GT) => g.add(part(geo, c, { pos, outline: false, ...o }));
  switch (kind) {
    case 'crest':
      P(plate('crestshield', [[-0.05, 0.04], [0.05, 0.04], [0.05, -0.01], [0, -0.07], [-0.05, -0.01]], 0.008, 0.003), col);
      P(plate('crestchev', [[-0.04, -0.01], [0, 0.025], [0.04, -0.01], [0.04, -0.03], [0, 0.005], [-0.04, -0.03]], 0.01, 0.002), accent, [0, 0, 0.002], {});
      break;
    case 'star': {
      const pts: [number, number][] = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const r = i % 2 ? 0.026 : i % 4 ? 0.05 : 0.07;
        pts.push([Math.sin(a) * r, Math.cos(a) * r]);
      }
      P(plate('embstar', pts, 0.01, 0.003), col);
      break;
    }
    case 'leaf':
      P(plate('embleaf', [[0, 0.075], [0.035, 0.04], [0.045, -0.01], [0.025, -0.05], [0, -0.07], [-0.025, -0.05], [-0.045, -0.01], [-0.035, 0.04]], 0.01, 0.003), col);
      P(G.box(0.006, 0.12, 0.006), accent, [0, 0, 0.008], {});
      for (const sd of [-1, 1]) P(G.box(0.004, 0.035, 0.005), accent, [sd * 0.012, 0.01, 0.008], {});
      break;
    case 'eye':
      P(G.sphere(0.06, 14, 10), accent, [0, 0, 0], { rough: 0.5 });
      g.children[g.children.length - 1].scale.set(0.85, 1.2, 0.25);
      P(plate('embeye', [[-0.045, 0], [0, 0.024], [0.045, 0], [0, -0.024]], 0.008, 0.002), 0x14100e, [0, 0, 0.014], {});
      break;
    case 'sun': {
      P(lathe('embsun', [[0, 0.012], [0.035, 0.01], [0.045, 0]], 14), col, [0, 0, 0]);
      g.children[g.children.length - 1].rotation.x = Math.PI / 2;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const ray = part(G.cone(0.013, 0.045, 4), col, { pos: [Math.sin(a) * 0.065, Math.cos(a) * 0.065, 0], rot: [0, 0, -a], outline: false, ...GT });
        g.add(ray);
      }
      break;
    }
    case 'claw':
      for (let i = 0; i < 3; i++) P(plate('embclaw', [[-0.008, 0.06], [0.008, 0.06], [0.004, -0.06], [0, -0.07], [-0.004, -0.06]], 0.008, 0.002), col, [(i - 1) * 0.035, 0, 0], {});
      g.children.forEach((c) => (c.rotation.z = 0.35));
      break;
    case 'rune':
      P(block(0.1, 0.1, 0.014, 0.006), col);
      P(block(0.075, 0.075, 0.016, 0.004), accent, [0, 0, 0.002], {});
      P(plate('embrune', [[-0.008, 0.03], [0.008, 0.03], [0.008, 0.0], [0.026, -0.025], [0.014, -0.032], [0, -0.012], [-0.014, -0.032], [-0.026, -0.025], [-0.008, 0.0]], 0.006, 0.002), col, [0, 0, 0.01]);
      break;
  }
  if (rank >= 2) {
    const gm = new THREE.Mesh(G.ico(0.016, 0), toon(glowCol, { emissive: glowCol, emissiveIntensity: 0.9 }));
    gm.position.set(0, kind === 'crest' ? 0.0 : 0, 0.02);
    g.add(gm);
  }
  g.position.set(...chest(0, y, off));
  g.scale.setScalar(k);
  add(T, out, g);
}

// ============================================================ Низ доспеха

export function skirt(kind: Skirt, rig: Rig, out: Built, col: number, tr: number, cl: number, M: Mat, GT: Mat, rank: number, metalish: boolean) {
  const T = rig.torso;
  const A = (o: THREE.Object3D) => add(T, out, o);
  switch (kind) {
    case 'tabard':
      for (const back of [0, 1]) {
        const ph = back ? Math.PI : 0;
        A(part(lathe('tabardrim', [[0.302, 0.005], [0.333, -0.12], [0.374, -0.28], [0.39, -0.315]], 12, ph - 0.62, 1.24), tr, { pos: [0, 0.03, 0], scale: [1, 1, 0.86], outline: false, side: THREE.DoubleSide, ...GT }));
        A(part(lathe('tabard', [[0.3, 0], [0.33, -0.12], [0.37, -0.27], [0.385, -0.3]], 12, ph - 0.56, 1.12), cl, { pos: [0, 0.03, 0], scale: [1.005, 1, 0.87], outline: false, map: clothTex(), rough: 0.85, side: THREE.DoubleSide }));
      }
      {
        // Герб на передней поле: щит с шевроном
        const crest = new THREE.Group();
        crest.add(part(plate('crestshield', [[-0.05, 0.04], [0.05, 0.04], [0.05, -0.01], [0, -0.07], [-0.05, -0.01]], 0.008, 0.003), tr, { outline: false, ...GT }));
        crest.add(part(plate('crestchev', [[-0.04, -0.01], [0, 0.025], [0.04, -0.01], [0.04, -0.03], [0, 0.005], [-0.04, -0.03]], 0.01, 0.002), cl, { pos: [0, 0, 0.002], outline: false }));
        crest.position.set(0, -0.08, 0.3);
        crest.rotation.x = -0.22;
        A(crest);
      }
      if (metalish)
        for (const a of [-0.95, 0.95]) {
          const tg = new THREE.Group();
          tg.add(part(plate('tasset', [[-0.08, 0], [0.08, 0], [0.07, -0.2], [-0.07, -0.2]], 0.03, 0.008), col, { outline: false, ...M }));
          tg.add(part(G.box(0.16, 0.02, 0.035), tr, { pos: [0, -0.005, 0], outline: false, ...GT }));
          tg.add(part(G.box(0.15, 0.012, 0.034), tr, { pos: [0, -0.19, 0], outline: false, ...GT }));
          tg.position.set(Math.sin(a) * 0.3, 0.02, Math.cos(a) * 0.24);
          tg.rotation.set(0.12, a, 0);
          A(tg);
        }
      break;
    case 'robe':
      // У мага своя мантия: поверх неё — только набедренные ламы
      for (const [y, k] of [[0.08, 1.17], [0.0, 1.22]] as const) band(rig, out, metalish ? col : cl, y, 0.27 * k, 0.21 * k, 0.022, metalish ? M : { map: clothTex() });
      break;
    case 'leaf': {
      const leaf: [number, number][] = [[-0.05, 0], [0.05, 0], [0.055, -0.1], [0.03, -0.2], [0, -0.24], [-0.03, -0.2], [-0.055, -0.1]];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const tg = new THREE.Group();
        tg.add(part(plate('leaftasset', leaf, 0.016, 0.005), i % 2 ? col : new THREE.Color(col).multiplyScalar(0.85).getHex(), { outline: false, ...M }));
        tg.add(part(G.box(0.006, 0.2, 0.006), tr, { pos: [0, -0.1, 0.01], outline: false, ...GT }));
        tg.position.set(Math.sin(a) * 0.3, 0.06, Math.cos(a) * 0.25);
        tg.rotation.set(0.18, a, 0);
        A(tg);
      }
      break;
    }
    case 'rags':
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const h = i % 2 ? 0.34 : 0.42;
        if (fine()) {
          A(part(cape(0.16, h, { wrap: -0.02, folds: 1, amp: 0.015, flare: 0.2, lift: -0.04 }), cl, { pos: [Math.sin(a) * 0.3, 0.08, Math.cos(a) * 0.26], rot: [-0.12, a + Math.PI, 0], outline: false, map: clothTex() }));
          A(part(cape(0.16, h, { wrap: -0.02, folds: 1, amp: 0.015, flare: 0.2, lift: -0.04, v0: 0.9, v1: 1 }), tr, { pos: [Math.sin(a) * 0.302, 0.08, Math.cos(a) * 0.262], rot: [-0.12, a + Math.PI, 0], outline: false }));
        } else A(part(G.box(0.16, h, 0.03), cl, { pos: [Math.sin(a) * 0.3, 0.08 - h / 2, Math.cos(a) * 0.26], rot: [0.12, a, 0], outline: false }));
        if (metalish) A(part(G.cone(0.02, 0.07, 5), col, { pos: [Math.sin(a) * 0.36, 0.08 - h - 0.02, Math.cos(a) * 0.31], rot: [Math.PI, 0, 0], outline: false, ...M }));
      }
      break;
    case 'sash': {
      // Длинная передняя пола до колен с золотой каймой и две боковые
      for (const [a, w, h] of [[0, 0.24, 0.5], [-1.2, 0.18, 0.4], [1.2, 0.18, 0.4]] as const) {
        const g = new THREE.Group();
        g.add(part(G.box(w, h, 0.016), cl, { pos: [0, -h / 2, 0], outline: false, map: clothTex() }));
        g.add(part(G.box(w + 0.02, 0.02, 0.02), tr, { pos: [0, -h, 0.002], outline: false, ...GT }));
        for (const sx of [-1, 1]) g.add(part(G.box(0.014, h, 0.018), tr, { pos: [sx * w / 2, -h / 2, 0.002], outline: false, ...GT }));
        if (rank >= 1) g.add(part(G.box(0.05, 0.05, 0.02), tr, { pos: [0, -h * 0.55, 0.008], rot: [0, 0, Math.PI / 4], outline: false, ...GT }));
        g.position.set(Math.sin(a) * 0.29, 0.08, Math.cos(a) * 0.25);
        g.rotation.set(0.1, a, 0);
        A(g);
      }
      break;
    }
    case 'loin':
      for (const back of [0, 1]) {
        const g = new THREE.Group();
        if (fine()) g.add(part(cape(0.26, 0.36, { wrap: 0.04, folds: 2, amp: 0.02, flare: 0.25, lift: -0.02 }), cl, { outline: false, map: leatherTex(), side: THREE.DoubleSide }));
        else g.add(part(G.box(0.26, 0.34, 0.03), cl, { pos: [0, -0.17, 0], outline: false }));
        g.position.set(0, 0.08, back ? -0.24 : 0.27);
        g.rotation.set(back ? 0.1 : -0.1, back ? 0 : Math.PI, 0);
        A(g);
      }
      for (let i = 0; i < 5; i++) A(part(G.cone(0.018, 0.07, 5), tr, { pos: [-0.1 + i * 0.05, 0.03, 0.3], rot: [Math.PI, 0, 0], outline: false }));
      break;
    case 'kilt':
      // Пластинчатый килт гнома: три расходящихся кольца, золотой кант снизу
      for (let i = 0; i < 3; i++) {
        const y0 = 0.08 - i * 0.09;
        A(part(lathe(`dwkilt${i}`, [[0.285 + i * 0.022, y0], [0.31 + i * 0.026, y0 - 0.1]], 22), metalish ? col : cl, { scale: [1.02, 1, 0.84], outline: false, side: THREE.DoubleSide, ...(metalish ? M : { map: leatherTex() }) }));
      }
      A(part(G.torus(1, 0.012, Math.PI * 2, 4, 32), tr, { pos: [0, -0.2, 0], rot: [Math.PI / 2, 0, 0], scale: [0.37 * 1.02, 0.37 * 0.84, 1], outline: false, ...GT }));
      break;
  }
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
  const M: Mat = { metal: 0.78, rough: rank >= 3 ? 0.24 : 0.3, map: metalTex() };
  const GT: Mat = { metal: 0.95, rough: 0.26 };
  const wolf = cls === 'werewolf';
  const embY = amulet ? 0.3 : 0.47;
  const embK = amulet ? 0.8 : 1;
  const arms = [
    [rig.armL, rig.foreL, -1],
    [rig.armR, rig.foreR, 1],
  ] as const;

  if (tpl === 'plate') {
    if (rank === 0) {
      // Стёганка в цвет класса, с наплечниками стиля из простёганной ткани
      const q = cl;
      if (!wolf) shell(rig, out, q, { s: [1.07, 1.0, 1.09], map: quiltTex(), rough: 0.9 });
      band(rig, out, new THREE.Color(q).multiplyScalar(0.75).getHex(), 0.74, 0.17, 0.15, 0.035, { map: quiltTex() });
      for (let i = 0; i < 4; i++) A(part(G.box(0.08, 0.008, 0.012), 0x3a2a1a, { pos: chest(0, 0.6 - i * 0.09, 0.02), rot: [0, 0, i % 2 ? 0.4 : -0.4], outline: false }));
      for (const [arm, , s] of arms) pauldron(S.pauldron, rig, arm, s, out, q, tr, cl, { map: quiltTex(), rough: 0.9 }, { metal: 0.6, rough: 0.4 }, 0, S.glow);
      band(rig, out, LEATHER, 0.12, 0.29, 0.22, 0.03, { map: leatherTex() });
      if (S.skirt !== 'robe') skirt(S.skirt, rig, out, q, tr, new THREE.Color(cl).multiplyScalar(0.8).getHex(), { map: quiltTex() }, { metal: 0.6, rough: 0.4 }, 0, false);
      if (wolf) return { torso: q, sleeve: q, metal: false, keep: true };
      return { torso: q, sleeve: q, metal: false, sleeveMap: quiltTex() };
    }
    if (rank === 1) {
      // Кольчуга (у гнома и охотника — чешуя) с поясом и низом в стиле класса
      const c = cls === 'dwarf' || cls === 'hunter' ? st : 0xa8b0b8;
      const mail = cls === 'dwarf' || cls === 'hunter' ? scaleTex() : chainTex();
      const MM = { map: mail, metal: 0.85, rough: 0.45 };
      if (!wolf) {
        shell(rig, out, c, { s: [1.06, 1.0, 1.08], ...MM });
        A(part(G.cyl(0.29, 0.33, 0.24, 20), c, { pos: [0, -0.1, 0], scale: [1, 1, 0.78], outline: false, ...MM }));
        band(rig, out, c, 0.74, 0.2, 0.17, 0.05, MM);
      } else {
        // Оборотень: кольчужная накидка только на плечи и грудь
        A(part(lathe('wwmail', [[0.16, 0.8], [0.26, 0.72], [0.34, 0.6], [0.36, 0.52]], 20), c, { scale: [1.02, 1, 0.85], outline: false, side: THREE.DoubleSide, ...MM }));
      }
      band(rig, out, LEATHER, 0.12, 0.3, 0.23, 0.035, { map: leatherTex() });
      A(part(block(0.08, 0.07, 0.025, 0.006), tr, { pos: [0, 0.12, 0.245], outline: false, ...GT }));
      skirt(S.skirt, rig, out, st, tr, cl, M, GT, 1, false);
      for (const [arm, , s] of arms) pauldron(S.pauldron, rig, arm, s, out, st, tr, cl, M, GT, 1, S.glow);
      emblem(S.emblem, T, out, embY, embK * 0.8, tr, cl, S.glow, GT, 1, 0.03);
      if (wolf) return { torso: c, sleeve: c, metal: true, keep: true };
      return { torso: c, sleeve: cls === 'mage' ? cl : c, metal: cls !== 'mage', sleeveMap: cls === 'mage' ? clothTex() : mail };
    }
    // Латы: сталь класса, отделка класса, наплечники, знак и низ — по стилю
    if (!wolf) {
      shell(rig, out, st, { s: [1.08, 1.02, 1.12], ...M });
      A(part(G.cyl(0.29, 0.34, 0.22, 20), rank === 3 ? st : 0xa8b0b8, { pos: [0, -0.09, 0], scale: [1, 1, 0.8], outline: false, map: rank === 3 ? scaleTex() : chainTex(), metal: 0.85, rough: 0.4 }));
      A(part(G.box(0.03, 0.42, 0.03), st, { pos: chest(0, 0.42, 0.035, 1.12), rot: [-0.08, 0, Math.PI / 4], outline: false, ...M }));
      band(rig, out, tr, 0.66, 0.29, 0.25, 0.016, GT);
      for (const [y, k] of [[0.27, 1.13], [0.19, 1.15], [0.11, 1.17]] as const) band(rig, out, st, y, 0.27 * k, 0.21 * k, 0.022, M);
      band(rig, out, tr, 0.075, 0.27 * 1.19, 0.21 * 1.19, 0.012, GT);
      band(rig, out, st, 0.76, 0.17, 0.15, 0.045, M);
      band(rig, out, st, 0.71, 0.21, 0.18, 0.04, M);
      band(rig, out, tr, 0.735, 0.205, 0.178, 0.012, GT);
      rivets(T, out, tr, [[-0.19, 0.55, 0.27], [0.19, 0.55, 0.27], [-0.21, 0.32, 0.25], [0.21, 0.32, 0.25]]);
    } else {
      // Оборотень: нагрудная пластина на ремнях крест-накрест и стальной ошейник — мех остаётся виден
      A(part(lathe('wwbreast', [[0.0, 0.62], [0.12, 0.6], [0.2, 0.52], [0.22, 0.4], [0.18, 0.3]], 14, -1.1, 2.2), st, { pos: [0, 0, 0.12], scale: [1, 1, 0.7], outline: false, side: THREE.DoubleSide, ...M }));
      for (const a of [-0.6, 0.6]) A(part(G.box(0.06, 0.8, 0.03), LEATHER, { pos: [0, 0.4, 0.27], rot: [0, 0, a], outline: false, map: leatherTex() }));
      A(part(G.torus(0.2, 0.04, Math.PI * 2, 6, 22), st, { pos: [0, 0.76, 0], rot: [Math.PI / 2, 0, 0], scale: [1.05, 0.92, 1], outline: false, ...M }));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        A(part(G.cone(0.022, 0.08, 5), tr, { pos: [Math.sin(a) * 0.23, 0.76, Math.cos(a) * 0.2], rot: [Math.PI / 2, 0, -a], outline: false }));
      }
    }
    // Пояс с пряжкой
    band(rig, out, LEATHER, 0.04, 0.3, 0.235, 0.028, { map: leatherTex() });
    A(part(block(0.07, 0.06, 0.02, 0.006), tr, { pos: [0, 0.04, 0.245], outline: false, ...GT }));
    skirt(S.skirt, rig, out, st, tr, cl, M, GT, rank, true);
    emblem(S.emblem, T, out, embY, embK * (1 + rank * 0.1), tr, cl, S.glow, GT, rank, 0.04);
    for (const [arm, fore, s] of arms) {
      pauldron(S.pauldron, rig, arm, s, out, st, tr, cl, M, GT, rank, S.glow);
      if (!wolf) {
        add(arm, out, part(G.cyl(0.092, 0.08, 0.16, 14), st, { pos: [0, -0.2, 0], outline: false, ...M }));
        add(arm, out, part(G.torus(0.088, 0.008, Math.PI * 2, 4, 16), tr, { pos: [0, -0.125, 0], rot: [Math.PI / 2, 0, 0], outline: false, ...GT }));
        add(fore, out, part(G.sphere(0.07, 12, 8), st, { pos: [0, 0.0, -0.025], scale: [1, 0.9, 1.15], outline: false, ...M }));
        add(fore, out, part(plate('couter', [[0, 0], [0.05, 0.045], [0.075, 0], [0.05, -0.045]], 0.012, 0.004), st, { pos: [s * 0.06, 0, -0.02], rot: [0, s * Math.PI / 2, 0], outline: false, ...M }));
      }
      add(fore, out, part(G.cyl(0.072, 0.06, rig.foreLen * 0.6, 14), st, { pos: [0, -rig.foreLen * 0.55, 0], outline: false, ...M }));
      add(fore, out, part(G.torus(0.074, 0.01, Math.PI * 2, 4, 16), tr, { pos: [0, -rig.foreLen * 0.27, 0], rot: [Math.PI / 2, 0, 0], outline: false, ...GT }));
      add(fore, out, part(lathe('gcuff', [[0.058, 0], [0.066, -0.03], [0.082, -0.08], [0.088, -0.095], [0.084, -0.1]], 14), st, { pos: [0, -rig.foreLen * 0.8, 0], outline: false, side: THREE.DoubleSide, ...M }));
      add(fore, out, part(G.torus(0.086, 0.008, Math.PI * 2, 4, 16), tr, { pos: [0, -rig.foreLen * 0.8 - 0.097, 0], rot: [Math.PI / 2, 0, 0], outline: false, ...GT }));
      if (cls === 'hunter') for (let i = 0; i < 3; i++) add(fore, out, part(G.cone(0.018, 0.08, 5), tr, { pos: [0, -0.1 - i * 0.06, -0.075], rot: [-1.9, 0, 0], outline: false, ...GT }));
    }
    if (rank >= 3) {
      // Плащ: у воина — цвета табарда, у мага — звёздный, у охотника — рваный, у оборотня — шкура, гном — без плаща
      if (cls !== 'dwarf') {
        const capeCol = rank >= 4 ? 0x4a0a10 : wolf ? 0x8a7a64 : cl;
        // userData.cape — герой подвешивает плащ на цепочку костей, и он развевается на бегу
        const capeM = part(lathe(cls === 'hunter' ? 'platecapeR' : 'platecape', [[0.25, 0.74], [0.33, 0.58], [0.4, 0.2], [0.46, -0.2], [0.5, cls === 'hunter' ? -0.3 : -0.4]], 14, Math.PI - 0.72, 1.44), capeCol, { scale: [1, 1, 0.92], outline: false, map: wolf ? leatherTex() : clothTex(), rough: 0.85, side: THREE.DoubleSide });
        capeM.userData.cape = true;
        A(capeM);
        for (const x of [-0.2, 0.2]) A(part(lathe('capeclasp', [[0, -0.01], [0.04, -0.01], [0.045, 0], [0.035, 0.012], [0, 0.015]], 12), tr, { pos: [x, 0.7, 0.14], rot: [Math.PI / 2 - 0.5, 0, 0], outline: false, ...GT }));
      } else {
        // Гном: золотые наручные пластины и рунные камни по поясу
        for (let i = 0; i < 5; i++) {
          const a = (i - 2) * 0.45;
          const rs = new THREE.Mesh(G.box(0.05, 0.05, 0.02), toon(S.glow, { emissive: S.glow, emissiveIntensity: 0.8 }));
          rs.position.set(Math.sin(a) * 0.3, 0.04, Math.cos(a) * 0.24);
          rs.rotation.y = a;
          A(rs);
        }
      }
      if (!amulet) A(halo(S.glow, 0.16, chest(0, embY, 0.06), out, 0.2));
    }
    if (rank >= 4) {
      for (const [x, y, a] of [[-0.12, 0.45, 0.6], [0.1, 0.38, -0.5], [0.02, 0.24, 0.2]] as const) {
        const c = A(new THREE.Mesh(G.box(0.12, 0.012, 0.01), toon(S.glow, { emissive: S.glow, emissiveIntensity: 1.6 })));
        c.position.set(...chest(x, y, 0.03, 1.12));
        c.rotation.z = a;
      }
    }
    if (wolf) return { torso: st, sleeve: st, metal: true, keep: true };
    return { torso: st, sleeve: cls === 'mage' ? cl : st, metal: cls !== 'mage', sleeveMap: cls === 'mage' ? clothTex() : undefined };
  }

  if (tpl === 'robe') {
    const cloth = clothTex();
    const col = cl;
    const trimC = rank >= 1 ? tr : new THREE.Color(col).multiplyScalar(0.6).getHex();
    const TM: Mat = rank >= 1 ? GT : {};
    const long = cls === 'mage' || cls === 'summoner';
    if (cls !== 'mage' && !wolf) {
      if (long) {
        A(part(robeSkirt(), col, { pos: [0, 0.14, 0], outline: false, map: cloth, rough: 0.92 }));
        A(part(G.torus(1, 0.02, Math.PI * 2, 4, 40), trimC, { pos: [0, -0.63, 0], rot: [Math.PI / 2, 0, 0], scale: [0.56, 0.5, 1], outline: false, ...TM }));
      } else {
        // Полы до колен с разрезом спереди (у охотника — длинный рваный плащ-сюртук)
        const gap = cls === 'hunter' ? 0.42 : 0.3;
        const lo = cls === 'hunter' ? -0.5 : -0.36;
        A(part(lathe(`robeknee${cls === 'hunter' ? 'h' : ''}`, [[0.28, 0.1], [0.3, -0.02], [0.34, (lo - 0.02) / 2], [0.4, lo]], 22, gap, Math.PI * 2 - gap * 2), col, { scale: [1.02, 1, 0.86], outline: false, map: cloth, side: THREE.DoubleSide }));
        A(part(lathe(`robekneehem${cls === 'hunter' ? 'h' : ''}`, [[0.397, lo + 0.03], [0.402, lo]], 22, gap, Math.PI * 2 - gap * 2), trimC, { scale: [1.025, 1, 0.865], outline: false, side: THREE.DoubleSide, ...TM }));
      }
    }
    if (!wolf) shell(rig, out, col, { s: [1.05, 1.0, 1.08], map: cloth, rough: 0.9 });
    // Ворот: у мага — пелерина, у лучника — капюшон-плащ за спиной, у охотника — высокий ворот,
    // у призывателя — золотое оплечье, у гнома — меховой воротник, у воина — стёганый ворот
    if (cls === 'mage' || cls === 'warrior') A(part(lathe('capelet', [[0.18, 0.78], [0.3, 0.7], [0.42, 0.56], [0.45, 0.5]], 22), col, { scale: [1, 1, 0.82], outline: false, map: cloth, side: THREE.DoubleSide }));
    if (cls === 'archer') {
      const acl = part(lathe('archcloak', [[0.22, 0.76], [0.34, 0.6], [0.42, 0.2], [0.46, -0.2], [0.5, -0.42]], 14, Math.PI - 0.85, 1.7), new THREE.Color(col).multiplyScalar(0.8).getHex(), { scale: [1, 1, 0.92], outline: false, map: cloth, side: THREE.DoubleSide });
      acl.userData.cape = true;
      A(acl);
      A(part(G.sphere(0.23, 14, 10), new THREE.Color(col).multiplyScalar(0.8).getHex(), { pos: [0, 0.74, -0.2], scale: [1.1, 0.7, 0.8], outline: false, map: cloth }));
    }
    if (cls === 'hunter') A(part(lathe('hcollar', [[0.18, 0.74], [0.22, 0.84], [0.27, 0.96]], 18, Math.PI - 1.9, 3.8), col, { outline: false, map: cloth, side: THREE.DoubleSide }));
    if (cls === 'summoner') {
      A(part(lathe('sumCollar2', [[0.13, 0.82], [0.17, 0.79], [0.25, 0.72], [0.31, 0.66], [0.33, 0.64]], 22), tr, { scale: [1.05, 1, 0.9], outline: false, side: THREE.DoubleSide, ...GT }));
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) A(part(plate('sumfeather', [[0, 0], [0.025, 0.05], [0.02, 0.2], [0, 0.24], [-0.02, 0.2], [-0.025, 0.05]], 0.008, 0.002), [0xf2ece0, S.glow, tr][i], { pos: [s * (0.3 + i * 0.03), 0.66, -0.12 + i * 0.03], rot: [0.5, 0, s * (0.9 + i * 0.25)], outline: false }));
    }
    if (cls === 'dwarf') for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      A(part(G.ico(0.085, 1), rank >= 3 ? 0xf4ecd8 : 0x8a6a4a, { pos: [Math.sin(a) * 0.22, 0.73, Math.cos(a) * 0.19], scale: [1, 0.8, 1], outline: false, rough: 0.95 }));
    }
    if (wolf) {
      // Оборотень: набедренный запа́х с бахромой и шкура через плечо, ожерелье из клыков
      A(part(lathe('wwkilt', [[0.27, 0.1], [0.3, -0.05], [0.34, -0.24]], 20), col, { scale: [1.02, 1, 0.86], outline: false, map: cloth, side: THREE.DoubleSide }));
      A(part(G.torus(1, 0.014, Math.PI * 2, 4, 30), trimC, { pos: [0, -0.23, 0], rot: [Math.PI / 2, 0, 0], scale: [0.34 * 1.02, 0.34 * 0.86, 1], outline: false, ...TM }));
      A(part(lathe('wwpelt', [[0.18, 0.78], [0.3, 0.68], [0.36, 0.5], [0.34, 0.3]], 14, -0.4, 2.2), 0x8a7a64, { outline: false, map: leatherTex(), side: THREE.DoubleSide }));
      for (let i = 0; i < 7; i++) {
        const a = -0.9 + i * 0.3;
        A(part(G.cone(0.02, 0.08, 5), 0xf2ead8, { pos: [Math.sin(a) * 0.22, 0.58 - Math.cos(a * 1.3) * 0.04, Math.cos(a) * 0.2 + 0.05], rot: [Math.PI, 0, a * 0.3], outline: false }));
      }
    }
    // Расширяющиеся рукава (кроме оборотня и гнома)
    if (!wolf && cls !== 'dwarf')
      for (const fore of [rig.foreL, rig.foreR]) {
        add(fore, out, part(lathe('robesleeve', [[0.075, 0], [0.1, -0.1], [0.14, -0.2], [0.16, -0.24]], 14), col, { pos: [0, -rig.foreLen * 0.35, 0], outline: false, map: cloth, side: THREE.DoubleSide }));
        add(fore, out, part(G.torus(0.158, 0.014, Math.PI * 2, 4, 18), trimC, { pos: [0, -rig.foreLen * 0.35 - 0.24, 0], rot: [Math.PI / 2, 0, 0], outline: false, ...TM }));
      }
    // Кушак: у гнома — широкий кожаный пояс с рунами, у остальных — ткань с кистями
    if (cls === 'dwarf') {
      band(rig, out, LEATHER, 0.12, 0.3, 0.23, 0.05, { map: leatherTex() });
      for (let i = 0; i < 5; i++) {
        const a = (i - 2) * 0.4;
        A(part(block(0.05, 0.05, 0.016, 0.005), tr, { pos: [Math.sin(a) * 0.31, 0.12, Math.cos(a) * 0.245], rot: [0, a, 0], outline: false, ...GT }));
      }
    } else if (!wolf) {
      const sash = rank >= 1 ? tr : 0x7a4a2a;
      band(rig, out, sash, 0.13, 0.29, 0.23, 0.04, { metal: rank >= 1 ? 0.6 : 0, rough: 0.5 });
      for (const x of [0.08, 0.15]) {
        A(part(G.box(0.05, 0.28, 0.015), sash, { pos: [x, -0.03, 0.26], rot: [0.1, 0, x * 0.8], outline: false }));
        A(part(G.cone(0.03, 0.08, 6), sash, { pos: [x + 0.02, -0.2, 0.27], outline: false }));
      }
    } else band(rig, out, LEATHER, 0.12, 0.3, 0.23, 0.035, { map: leatherTex() });
    // Знак на груди (у воина — герб, у прочих — свой), вышитые руны по подолу у эпических
    if (!wolf) emblem(S.emblem, T, out, embY, embK * (0.9 + rank * 0.08), rank >= 1 ? tr : trimC, cl, S.glow, TM, rank, 0.03);
    else emblem('claw', T, out, 0.42, 1, 0xf2ead8, cl, S.glow, {}, rank, 0.07);
    if (rank >= 2 && long) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        A(new THREE.Mesh(G.box(0.045, 0.045, 0.006), toon(S.glow, { emissive: S.glow, emissiveIntensity: 0.9 }))).position.set(Math.sin(a) * 0.53, -0.52, Math.cos(a) * 0.47);
      }
    }
    if (rank >= 3) {
      for (let i = 0; i < 5; i++) {
        const a = -0.9 + i * 0.45;
        A(part(G.cone(0.045, 0.22, 5), tr, { pos: [Math.sin(a) * 0.3, 0.84, -Math.cos(a) * 0.12 - 0.06], rot: [-0.4, a, 0], outline: false, metal: 0.9 }));
      }
      if (!amulet) A(halo(S.glow, 0.16, chest(0, embY, 0.05), out, 0.2));
    }
    if (wolf) return { torso: col, sleeve: col, metal: false, keep: true };
    return { torso: col, sleeve: col, metal: false, sleeveMap: cloth };
  }

  // Кожаный доспех: куртка в цвет класса, наплечники стиля, ремни и детали по классу
  const lt = leatherTex();
  const LM: Mat = { map: rank >= 4 ? scaleTex() : lt, rough: rank >= 4 ? 0.5 : 0.75, metal: rank >= 4 ? 0.3 : 0 };
  if (!wolf) {
    shell(rig, out, lc, { s: [1.06, 1.0, 1.09], ...LM });
    A(part(G.cyl(0.29, 0.31, 0.16, 20), lc, { pos: [0, -0.05, 0], scale: [1, 1, 0.8], outline: false, map: lt }));
  }
  band(rig, out, LEATHER, 0.12, 0.3, 0.23, 0.035, { map: lt });
  A(part(block(0.07, 0.06, 0.02, 0.006), tr, { pos: [0, 0.12, 0.245], outline: false, ...GT }));
  switch (cls) {
    case 'warrior':
      // Бригантина: ряды заклёпок по груди, кожаные наплечники-ламы
      for (let row = 0; row < 4; row++)
        for (let i = -2; i <= 2; i++) {
          const x = i * 0.08 + (row % 2) * 0.04;
          A(part(G.sphere(0.012, 5, 4), tr, { pos: chest(x, 0.62 - row * 0.1, 0.03, 1.09), outline: false, ...GT }));
        }
      break;
    case 'mage':
      // Корсет-жилет со шнуровкой спереди
      for (let i = 0; i < 5; i++) {
        const y = 0.6 - i * 0.08;
        A(part(G.box(0.1, 0.008, 0.01), 0x2a1a10, { pos: chest(0, y, 0.03, 1.09), rot: [0, 0, i % 2 ? 0.45 : -0.45], outline: false }));
        for (const x of [-0.05, 0.05]) A(part(G.torus(0.01, 0.004, Math.PI * 2, 3, 8), tr, { pos: chest(x, y, 0.03, 1.09), outline: false, ...GT }));
      }
      break;
    case 'archer':
      A(part(G.box(0.055, 0.74, 0.03), LEATHER, { pos: chest(-0.02, 0.4, 0.04, 1.09), rot: [0, 0, -0.75], outline: false, map: lt }));
      for (let i = 0; i < 4; i++) A(part(G.cyl(0.012, 0.012, 0.09, 5), 0xc9a36a, { pos: chest(-0.2 + i * 0.1, 0.24 + i * 0.1, 0.06, 1.09), rot: [0, 0, -0.75 + Math.PI / 2], outline: false }));
      break;
    case 'hunter':
      for (const a of [-0.55, 0.55]) A(part(G.box(0.06, 0.66, 0.03), 0x1c1a20, { pos: chest(0, 0.4, 0.035, 1.09), rot: [0, 0, a], outline: false, map: lt }));
      A(part(lathe('hcollar', [[0.18, 0.74], [0.22, 0.84], [0.27, 0.96]], 18, Math.PI - 1.9, 3.8), lc, { outline: false, map: lt, side: THREE.DoubleSide }));
      rivets(T, out, 0xc8ced6, [[-0.18, 0.55, 0.3], [0.18, 0.55, 0.3], [-0.2, 0.3, 0.28], [0.2, 0.3, 0.28]], 0.02);
      break;
    case 'summoner':
      // Бахрома по низу куртки и бусы
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        A(part(G.box(0.02, 0.1, 0.008), new THREE.Color(lc).multiplyScalar(0.8).getHex(), { pos: [Math.sin(a) * 0.3, -0.17, Math.cos(a) * 0.245], rot: [0.1, a, 0], outline: false }));
      }
      for (let i = 0; i < 7; i++) {
        const a = -0.9 + i * 0.3;
        A(part(G.sphere(0.02, 6, 4), i % 2 ? tr : S.glow, { pos: [Math.sin(a) * 0.23, 0.6 - Math.cos(a * 1.3) * 0.05, Math.cos(a) * 0.2 + 0.07], outline: false }));
      }
      break;
    case 'werewolf':
      // Ремни-портупея поверх меха, наручи и кожаный килт
      for (const a of [-0.6, 0.6]) A(part(G.box(0.06, 0.8, 0.035), lc, { pos: [0, 0.4, 0.27], rot: [0, 0, a], outline: false, map: lt }));
      A(part(G.torus(0.05, 0.014, Math.PI * 2, 4, 12), tr, { pos: [0, 0.42, 0.29], outline: false, ...GT }));
      skirt('loin', rig, out, lc, tr, lc, LM, GT, rank, false);
      break;
    case 'dwarf': {
      // Кожаный фартук кузнеца с карманом и молоточком
      A(part(G.box(0.46, 0.66, 0.04), lc, { pos: [0, 0.2, 0.28], outline: false, map: lt }));
      A(part(G.box(0.2, 0.12, 0.03), new THREE.Color(lc).multiplyScalar(0.8).getHex(), { pos: [0.08, 0.08, 0.31], outline: false, map: lt }));
      A(part(G.cyl(0.012, 0.012, 0.16, 5), 0x8a8a92, { pos: [0.13, 0.18, 0.325], outline: false }));
      A(part(G.box(0.06, 0.03, 0.025), 0x8a8a92, { pos: [0.13, 0.27, 0.325], outline: false }));
      for (const x of [-0.18, 0.18]) A(part(G.sphere(0.02, 6, 4), tr, { pos: [x, 0.5, 0.31], outline: false, ...GT }));
      break;
    }
  }
  if (cls !== 'werewolf') {
    for (const s of [-1, 1]) {
      const pouch = new THREE.Group();
      pouch.add(part(G.box(0.11, 0.12, 0.07), LEATHER, { outline: false, map: lt }));
      pouch.add(part(G.box(0.115, 0.05, 0.075), 0x3a2414, { pos: [0, 0.045, 0.005], outline: false, map: lt }));
      pouch.add(part(G.sphere(0.012, 6, 4), tr, { pos: [0, 0.03, 0.045], outline: false, ...GT }));
      pouch.position.set(s * 0.26, 0.04, 0.14);
      pouch.rotation.y = s * 0.7;
      A(pouch);
    }
  }
  for (const [arm, fore, s] of arms) {
    pauldron(S.pauldron, rig, arm, s, out, lc, tr, cl, LM, GT, rank, S.glow);
    add(fore, out, part(G.cyl(0.068, 0.058, rig.foreLen * 0.55, 12), cls === 'hunter' ? 0x1c1a20 : LEATHER, { pos: [0, -rig.foreLen * 0.6, 0], outline: false, map: lt }));
    for (const k of [0.45, 0.72]) add(fore, out, part(G.torus(0.068, 0.008, Math.PI * 2, 4, 12), tr, { pos: [0, -rig.foreLen * k, 0], rot: [Math.PI / 2, 0, 0], outline: false, ...GT }));
  }
  if (rank >= 1 && (cls === 'archer' || cls === 'dwarf' || cls === 'warrior')) {
    const fur = rank >= 3 ? 0xffe8c8 : rank >= 2 ? 0x3a3048 : 0xd8cbb4;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      A(part(G.ico(0.09, 1), fur, { pos: [Math.sin(a) * 0.22, 0.73, Math.cos(a) * 0.19], scale: [1, 0.8, 1], outline: false, rough: 0.95 }));
    }
  }
  if (cls !== 'werewolf') emblem(S.emblem, T, out, embY, embK * 0.85, tr, cl, S.glow, GT, rank, 0.035);
  if (rank >= 3) {
    // Перья на плече у лучника и призывателя, у прочих — сияние
    if (cls === 'archer' || cls === 'summoner')
      for (let i = 0; i < 5; i++) add(rig.armL, out, part(plate('phx', [[0, 0], [0.03, 0.06], [0.025, 0.24], [0, 0.3], [-0.025, 0.24], [-0.03, 0.06]], 0.008, 0.002), [0xff6a2a, 0xffb030, 0xffe060, 0xff6a2a, 0xffb030][i], { pos: [-0.05, 0.1, -0.14 + i * 0.07], rot: [0.3 - i * 0.15, 0, 0.9], outline: false }));
    if (!amulet) A(halo(S.glow, 0.16, chest(0, embY, 0.05), out, 0.2));
  }
  if (rank >= 2 && !amulet) A(gem(RARITY_HEX[r], 0.035, chest(0, embY - 0.11, 0.05), out));
  if (wolf) return { torso: lc, sleeve: lc, metal: false, keep: true };
  return { torso: lc, sleeve: cls === 'mage' ? cl : lc, metal: false, sleeveMap: cls === 'mage' ? clothTex() : lt };
}
