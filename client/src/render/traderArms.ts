import * as THREE from 'three';
import type { Rarity } from '@game/shared';
import { G, glow, part, toon } from './toon';
import { RANK, gem, halo, type Built } from './equipment';
import { block, lathe, loft, plate, tube, wrap, type Pt } from './forge';
import { barkTex, braidTex, brocadeTex, clothTex, damaskTex, engraveTex, leatherTex, metalTex, woodTex } from './textures';
import { fine, finest } from './details';
import { linkChain, merge, coin, sackGeo } from './trader';
import { memo } from './pace';
import { DETAIL } from './detail';

/**
 * Оружие купца: кошель на шнуре, безмен, трость, боевые счёты и торговое клеймо. Ось +y — вдоль рукояти, хват в нуле.
 * С редкостью меняется сама вещь, а не только цвет: мешковина → кожа → бархат → парча с золотом → раскалённый клад.
 */

type V3 = [number, number, number];
const cache = new Map<string, THREE.BufferGeometry>();
const made = (key: string, f: () => THREE.BufferGeometry) => memo(cache, `${DETAIL.level}|${key}`, f);
const N = { outline: false as const };

export const TRADER_ARMS = ['purse', 'steelyard', 'cane', 'abacus', 'stamp'];

/** Палитра редкости. */
const PAL = {
  steel: [0x8d8f90, 0xc4ccd4, 0xa9b3c6, 0xe6e2d6, 0x5a2624],
  trim: [0x8a8f96, 0xd8a840, 0xe2b548, 0xffcf52, 0xd0622c],
  wood: [0x8a6238, 0x6e3f20, 0x3b2440, 0x7a2f1a, 0x2c1214],
  lac: [0x94703f, 0x23201f, 0x3a2358, 0x7c1626, 0x1f0d10],
  cloth: [0xa38a5f, 0x8a4f28, 0x5a2c86, 0xa81f34, 0x35090f],
};

export function traderWeapon(tpl: string, r: Rarity, w: THREE.Group, out: Built, hue: number) {
  const k = RANK[r];
  const steel = PAL.steel[k], trim = PAL.trim[k], wood = PAL.wood[k], lac = PAL.lac[k], cloth = PAL.cloth[k];
  const GT = { ...N, metal: k ? 0.9 : 0.7, rough: k ? 0.27 : 0.42 };
  const ST = { ...N, metal: 0.72, rough: k ? 0.28 : 0.46, map: k >= 2 ? damaskTex() : metalTex() };
  const fire = 0xff7a2a;
  const light = k >= 4 ? fire : hue;
  const put = <T extends THREE.Object3D>(o: T, to: THREE.Object3D = w): T => (to.add(o), o);
  const P = (geo: THREE.BufferGeometry, col: number, pos: V3 = [0, 0, 0], o: Parameters<typeof part>[2] = {}, to?: THREE.Object3D) => put(part(geo, col, { ...N, pos, ...o }), to);
  const ringY = (R: number, t: number, y: number, col = trim, o = GT, to?: THREE.Object3D) => P(G.torus(R, t, Math.PI * 2, 6, 22), col, [0, y, 0], { rot: [Math.PI / 2, 0, 0], ...o }, to);
  /** Светится: руны, раскалённые швы. */
  const lit = (geo: THREE.BufferGeometry, pos: V3, o: { rot?: V3; scale?: V3; k?: number; col?: number } = {}, to?: THREE.Object3D) => {
    const m = new THREE.Mesh(geo, toon(o.col ?? light, { emissive: o.col ?? light, emissiveIntensity: o.k ?? 1.1, rough: 0.3 }));
    m.position.set(...pos);
    if (o.rot) m.rotation.set(...o.rot);
    if (o.scale) m.scale.set(...o.scale);
    return put(m, to);
  };
  /** Рукоять в коже со шнуром и муфтами по краям. */
  const grip = (y0: number, y1: number, R: number, col = [0x5a3a22, 0x5a2f1a, 0x2f1d3a, 0x6a1c1c, 0x1f0b0d][k]) => {
    const h = y1 - y0;
    P(lathe(`trgrip|${R}|${h.toFixed(3)}`, [[R * 0.92, 0], [R * 1.02, h * 0.2], [R * 1.08, h * 0.5], [R * 1.02, h * 0.8], [R * 0.92, h]], 14), col, [0, y0, 0], { map: leatherTex(), rough: 0.8 });
    P(wrap(R * 1.06, y0 + 0.012, y1 - 0.012, Math.max(3, Math.round(h / 0.04)), R * 0.2), k >= 1 ? trim : 0x3a2414, [0, 0, 0], k >= 1 ? GT : { rough: 0.85 });
    for (const y of [y0, y1]) ringY(R * 1.12, R * 0.24, y);
  };

  switch (tpl) {
    case 'purse': {
      // Кошель на плетёном ремне: рукоять-петля в кулаке, мешок — маятник (swing)
      const H = 0.2;
      P(lathe('trpHaft', [[0.02, -0.17], [0.034, -0.15], [0.036, 0], [0.034, 0.14], [0.03, 0.19]], 12), wood, [0, 0, 0], { map: woodTex(), rough: 0.7 });
      grip(-0.11, 0.11, 0.037);
      P(lathe('trpCap', [[0, -0.235], [0.026, -0.225], [0.044, -0.2], [0.042, -0.175], [0.03, -0.16]], 14), trim, [0, 0, 0], GT);
      P(lathe('trpTop', [[0.03, 0.16], [0.042, 0.175], [0.04, 0.2], [0.018, 0.215], [0, 0.216]], 14), trim, [0, 0, 0], GT);
      P(G.torus(0.024, 0.0085, Math.PI * 2, 6, 16), trim, [0, 0.232, 0], GT);
      const sw = new THREE.Group();
      sw.userData.anim = true;
      sw.position.set(0, H + 0.045, 0);
      const R = 0.142 + k * 0.007;
      const drop = 0.2;
      // Шнур (у дорогих — цепь)
      if (k < 2) P(tube(`trpCord${k}`, [[0, 0.01, 0], [0.006, -drop * 0.5, 0.004], [0, -drop, 0]], 0.0145, 0.0145, 7, 12), k ? 0x6a3c22 : 0xb89a66, [0, 0, 0], { map: braidTex(), rough: 0.85 }, sw);
      else P(made('trpChain', () => linkChain(new THREE.LineCurve3(new THREE.Vector3(0, 0.01, 0), new THREE.Vector3(0, -drop, 0)), 6, 0.016)), trim, [0, 0, 0], GT, sw);
      const bag = new THREE.Group();
      bag.position.y = -drop - R * 1.05;
      P(sackGeo(R), cloth, [0, 0, 0], { map: k >= 2 ? brocadeTex() : k ? leatherTex() : clothTex(), rough: k >= 2 ? 0.62 : 0.82, ...(k >= 3 ? { metal: 0.12 } : {}) }, bag);
      // Шнур по горлу с узлом и концами
      P(G.torus(R * 0.42, R * 0.085, Math.PI * 2, 7, 22), trim, [0, R * 1.01, 0], { rot: [Math.PI / 2, 0, 0], ...(k ? GT : { rough: 0.85 }), ...(k ? {} : { map: braidTex() }) }, bag);
      if (k === 0) {
        // Тощий: заплата крупными стежками
        const pt = P(sackPatch(R, 0.55, -0.16, 0.5, 0.42), 0x8c6a44, [0, 0, 0], { map: clothTex(), rough: 0.9 }, bag);
        pt.rotation.y = 0.5;
        if (fine()) P(sackStitch(R, 0.55, -0.16, 0.5, 0.42), 0xe2d2a8, [0, 0, 0], { rough: 0.9 }, bag).rotation.y = 0.5;
      } else {
        // Литая застёжка-монета спереди и сзади, у старших — золотой оклад по дну
        for (const s of [0, 1]) {
          const c = coin(R * 0.42, k >= 4 ? 0xff9a4a : 0xffc93c);
          c.position.set(0, -R * 0.16, 0);
          const h = new THREE.Group();
          c.position.z = R * 1.0;
          c.rotation.x = 0.16;
          h.rotation.y = s * Math.PI;
          h.add(c);
          bag.add(h);
        }
        if (k >= 2) {
          for (const a of [0.25, 0.75, 1.25, 1.75]) P(sackRib(R, a * Math.PI), trim, [0, 0, 0], GT, bag);
          P(lathe(`trpBase${R.toFixed(3)}`, [[0, -1.03 * R], [0.46 * R, -0.99 * R], [0.7 * R, -0.86 * R], [0.72 * R, -0.8 * R]], 24), trim, [0, 0, 0], { ...GT, map: engraveTex() }, bag);
          P(G.sphere(R * 0.12, 10, 8), trim, [0, -R * 1.06, 0], GT, bag);
        }
      }
      // Из горла сыплется золото
      if (k >= 1) {
        const n = k >= 3 ? 6 : 3;
        for (let i = 0; i < n; i++) {
          const c = coin(R * 0.25, k >= 4 ? 0xffa04a : 0xffd048, finest());
          const a = (i / n) * Math.PI * 2 + 0.4;
          c.position.set(Math.cos(a) * R * 0.3, R * (1.32 + 0.1 * (i % 2)), Math.sin(a) * R * 0.3);
          c.rotation.set(0.9 * Math.sin(a * 3), a + 0.7, 0.5);
          bag.add(c);
        }
      }
      if (k >= 2) {
        // Светящийся пояс знаков вокруг мешка; у реликвии — раскалённые трещины
        if (k < 4) lit(sackRunes(R, 9), [0, 0, 0], { k: 1.2 }, bag);
        else lit(sackCracks(R), [0, 0, 0], { k: 1.9, col: 0xff6a1e }, bag);
        bag.add(halo(light, R * 1.9, [0, 0, 0], out, k >= 3 ? 0.16 : 0.1));
      }
      sw.add(bag);
      put(sw);
      w.userData.swing = sw;
      w.userData.swingLen = drop + R;
      w.userData.tipAt = [0, -drop - R * 1.4, 0];
      break;
    }
    case 'steelyard': {
      // Безмен: четырёхгранное коромысло с насечками, на конце — тяжёлый литой шар, по штанге ходит гирька
      const L = 0.86;
      P(loft('trsBeam', [[-0.16, 0.014, 0.014, 0], [0.16, 0.019, 0.019, 0], [0.62, 0.022, 0.022, 0], [L - 0.05, 0.027, 0.027, 0]], 12, 6), steel, [0, 0, 0], ST);
      grip(-0.1, 0.13, 0.036);
      // Крюк на пятке
      P(tube('trsHook', [[0, -0.14, 0], [0, -0.21, 0], [0.035, -0.255, 0], [0.072, -0.225, 0], [0.06, -0.18, 0]], 0.0135, 0.006, 8, 20), steel, [0, 0, 0], ST);
      ringY(0.026, 0.01, -0.13);
      // Насечки меры: длинная через четыре короткие
      P(made('trsMarks', () => {
        const list: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 15; i++) {
          const g = new THREE.BoxGeometry(i % 5 ? 0.028 : 0.045, 0.0055, 0.052);
          g.translate(i % 5 ? 0.008 : 0, 0.2 + i * 0.03, 0);
          list.push(g);
        }
        return merge(list);
      }), trim, [0, 0, 0], GT);
      // Скоба-подвес посередине
      P(G.torus(0.035, 0.0095, Math.PI * 2, 6, 18), trim, [0, 0.27, 0.05], { rot: [0, Math.PI / 2, 0], ...GT });
      // Голова: шар в рёбрах и поясах
      const hr = 0.118 + k * 0.005;
      const hy = L + hr * 0.72;
      P(lathe('trsNeck', [[0.03, L - 0.12], [0.05, L - 0.1], [0.04, L - 0.07], [0.06, L - 0.04], [0.07, L]], 16), trim, [0, 0, 0], GT);
      P(G.sphere(hr, 26, 18), k ? steel : 0x77716a, [0, hy, 0], { ...ST, map: k ? metalTex() : undefined });
      if (k === 0) {
        // Ржавый: бурые пятна и сколотое ушко
        for (const [a, y, s] of [[0.6, 0.3, 0.05], [2.4, -0.2, 0.06], [4.1, 0.15, 0.045], [5.2, -0.45, 0.04]] as const) {
          const m = P(G.sphere(s, 10, 6), 0x8a4a26, [0, 0, 0], { rough: 0.95, scale: [1, 0.22, 1] });
          const d = new THREE.Vector3(Math.cos(a) * Math.cos(y), Math.sin(y), Math.sin(a) * Math.cos(y));
          m.position.set(d.x * hr * 0.97, hy + d.y * hr * 0.97, d.z * hr * 0.97);
          m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
        }
        ringY(hr * 1.01, 0.01, hy, 0x5e5a56);
      } else {
        // Лемехи-рёбра, пояс с чеканкой, навершие
        const n = k >= 3 ? 8 : 6;
        for (let i = 0; i < n; i++) P(made(`trsFlange${k}`, () => flange(hr)), i % 2 ? trim : steel, [0, hy, 0], { rot: [0, (i / n) * Math.PI * 2, 0], ...(i % 2 ? GT : ST) });
        P(lathe(`trsBelt${k}`, [[hr * 1.0, -0.022], [hr * 1.06, -0.018], [hr * 1.06, 0.018], [hr * 1.0, 0.022]], 30), trim, [0, hy, 0], { ...GT, map: engraveTex() });
        P(lathe(`trsFin${k}`, [[0.05, hr * 0.85], [0.055, hr * 0.96], [0.03, hr * 1.06], [0.036, hr * 1.16], [0.012, hr * 1.38], [0, hr * 1.42]], 16), trim, [0, hy, 0], GT);
      }
      if (k >= 2) {
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
          put(gem(light, 0.024, [Math.cos(a) * hr * 1.06, hy, Math.sin(a) * hr * 1.06], out));
        }
        put(halo(light, hr * 2, [0, hy, 0], out, 0.13));
      }
      if (k >= 4) lit(made('trsCrack', () => ballCracks(hr * 1.006)), [0, hy, 0], { k: 1.9, col: 0xff6a1e });
      // Гирька на цепочке — качается
      const sw = new THREE.Group();
      sw.userData.anim = true;
      sw.position.set(0, 0.52, 0);
      P(G.torus(0.033, 0.0085, Math.PI * 2, 6, 16), trim, [0, 0, 0], { rot: [Math.PI / 2, 0, 0], ...GT }, sw);
      P(made('trsChain', () => linkChain(new THREE.LineCurve3(new THREE.Vector3(0, -0.03, 0), new THREE.Vector3(0, -0.13, 0)), 4, 0.011)), trim, [0.03, 0, 0], GT, sw);
      P(weightGeo(0.048), k ? trim : 0x6a6560, [0.03, -0.18, 0], k ? GT : ST, sw);
      put(sw);
      w.userData.swing = sw;
      w.userData.swingLen = 0.18;
      break;
    }
    case 'cane': {
      // Трость: древко, окованный низ и навершие — у каждой редкости своё
      const L = 0.8;
      if (k === 0) {
        P(tube('trcStick', [[0, -0.34, 0], [0.012, -0.1, 0.006], [-0.008, 0.2, -0.008], [0.014, 0.46, 0.006], [-0.006, 0.66, -0.004], [0.02, L, 0]], 0.03, 0.04, 9, 34), wood, [0, 0, 0], { map: barkTex(), rough: 0.9 });
        // Сучки и корневище-набалдашник
        for (const [x, y, z, s] of [[0.03, 0.28, 0.01, 0.028], [-0.03, 0.56, 0.01, 0.03], [0.02, 0.68, -0.025, 0.026]]) P(G.sphere(s, 9, 7), 0x7a5430, [x, y, z], { map: barkTex(), rough: 0.9, scale: [1, 0.8, 1] });
        for (const [x, y, z, s] of [[0.02, L + 0.03, 0, 0.088], [0.075, L + 0.07, 0.02, 0.06], [-0.045, L + 0.075, -0.02, 0.064], [0.0, L + 0.1, 0.04, 0.058], [0.02, L + 0.0, -0.05, 0.052]]) P(G.sphere(s, 14, 10), 0x8f683d, [x, y, z], { map: barkTex(), rough: 0.88 });
        P(wrap(0.041, 0.7, 0.76, 5, 0.008), 0x3a2414, [0.006, 0, 0], { rough: 0.9 });
        P(lathe('trcFoot', [[0, -0.38], [0.026, -0.375], [0.032, -0.33], [0.032, -0.27]], 12), 0x6a6e74, [0, 0, 0], ST);
        break;
      }
      P(lathe('trcShaft', [[0.022, -0.34], [0.03, -0.1], [0.032, 0.4], [0.034, L - 0.08]], 14), lac, [0, 0, 0], { rough: 0.16, metal: 0.25, map: k >= 2 ? engraveTex() : undefined });
      grip(-0.09, 0.12, 0.036);
      P(lathe('trcFootB', [[0, -0.43], [0.012, -0.425], [0.02, -0.39], [0.032, -0.37], [0.034, -0.29], [0.026, -0.28]], 14), trim, [0, 0, 0], GT);
      for (const y of [0.24, 0.27, 0.56, 0.59]) ringY(0.034, 0.008, y);
      if (k >= 2) P(made('trcVine', () => vine(0.28, 0.55, 0.036)), trim, [0, 0, 0], GT);
      P(lathe('trcCollar', [[0.034, L - 0.13], [0.058, L - 0.115], [0.046, L - 0.09], [0.05, L - 0.05], [0.074, L - 0.025], [0.066, L], [0.04, L + 0.012]], 18), trim, [0, 0, 0], GT);
      const y = L + 0.1;
      if (k === 1) {
        // Латунный набалдашник-тюрбан
        P(made('trcTurban', () => turban(0.108)), trim, [0, y, 0], GT);
        P(G.sphere(0.022, 10, 8), steel, [0, y + 0.1, 0], ST);
      } else if (k === 2) {
        // Старшина: шар из аметиста в четырёх золотых лапах
        lit(G.sphere(0.084, 20, 14), [0, y, 0], { k: 0.35, col: 0x9a5cff });
        for (let i = 0; i < 4; i++) P(made('trcPaw', () => paw(0.088)), trim, [0, y, 0], { rot: [0, (i / 4) * Math.PI * 2, 0], ...GT });
        P(lathe('trcTop2', [[0.04, 0.066], [0.046, 0.08], [0.02, 0.1], [0.012, 0.125], [0, 0.13]], 14), trim, [0, y, 0], GT);
        put(halo(light, 0.18, [0, y, 0], out, 0.16));
      } else if (k === 3) {
        // Жезл Торгового Дома: золотые весы над шаром-глобусом
        P(G.sphere(0.08, 20, 14), 0x1f6a72, [0, y - 0.01, 0], { rough: 0.2, metal: 0.4 });
        for (const a of [0, Math.PI / 2]) P(G.torus(0.083, 0.009, Math.PI * 2, 6, 26), trim, [0, y - 0.01, 0], { rot: [0, a, 0], ...GT });
        ringY(0.084, 0.01, y - 0.01);
        P(G.cyl(0.011, 0.014, 0.2, 10), trim, [0, y + 0.16, 0], GT);
        P(tube('trcBeam', [[-0.16, 0.0, 0], [-0.08, 0.028, 0], [0, 0.036, 0], [0.08, 0.028, 0], [0.16, 0, 0]], 0.0095, 0.0095, 8, 20), trim, [0, y + 0.2, 0], GT);
        for (const s of [-1, 1]) {
          P(made('trcPan', () => scalePan()), trim, [s * 0.16, y + 0.2, 0], { ...GT, side: THREE.DoubleSide });
          put(gem(s > 0 ? 0xff5a7a : 0x5ae0c8, 0.02, [s * 0.16, y + 0.105, 0], out));
        }
        put(gem(0xffe08a, 0.03, [0, y + 0.285, 0], out));
        put(halo(0xffd45a, 0.24, [0, y + 0.1, 0], out, 0.15));
      } else {
        // Алый рубин в огненной короне
        const m = lit(rubyGeo(0.1), [0, y + 0.06, 0], { k: 1.25, col: 0xff2a3a });
        m.userData.anim = true;
        out.spin.push(m);
        for (let i = 0; i < 5; i++) P(made('trcPaw4', () => paw(0.118, 1.35)), trim, [0, y + 0.03, 0], { rot: [0, (i / 5) * Math.PI * 2, 0], ...GT });
        put(halo(0xff4a2a, 0.3, [0, y + 0.06, 0], out, 0.24));
        lit(made('trcVein', () => vine(0.3, 0.45, 0.0345, 0.004)), [0, 0, 0], { k: 1.8, col: 0xff6a1e });
      }
      break;
    }
    case 'abacus': {
      // Боевые счёты: рама на рукояти, костяшки ходят по спицам
      const W = 0.17, y0 = 0.2, H = 0.62;
      P(lathe('traHaft', [[0.024, -0.2], [0.034, -0.17], [0.036, 0.1], [0.042, 0.2]], 12), wood, [0, 0, 0], { map: woodTex(), rough: 0.65 });
      grip(-0.12, 0.12, 0.037);
      P(lathe('traCap', [[0, -0.255], [0.03, -0.245], [0.048, -0.215], [0.04, -0.185], [0.03, -0.17]], 14), trim, [0, 0, 0], GT);
      P(loft('traYoke', [[0.13, 0.04, 0.034, 0], [0.17, 0.06, 0.036, 0], [y0 - 0.005, W * 0.9, 0.036, 0]], 18, 4), wood, [0, 0, 0], { map: woodTex(), rough: 0.65 });
      // Рама
      const fr = k ? { map: woodTex(), rough: 0.5 } : { map: woodTex(), rough: 0.8 };
      for (const s of [-1, 1]) P(block(0.042, H + 0.03, 0.07, 0.012), wood, [s * W, y0 + H / 2, 0], fr);
      P(block(W * 2 + 0.06, 0.05, 0.076, 0.013), wood, [0, y0 + 0.012, 0], fr);
      P(block(W * 2 + 0.06, 0.056, 0.08, 0.014), wood, [0, y0 + H, 0], fr);
      // Оковка углов и навершие
      for (const s of [-1, 1]) for (const yy of [y0 + 0.012, y0 + H]) {
        P(block(0.07, 0.072, 0.09, 0.012), trim, [s * (W + 0.006), yy, 0], k ? { ...GT, map: engraveTex() } : GT);
        if (fine()) for (const z of [-1, 1]) P(G.sphere(0.0095, 7, 5), k ? steel : 0x5a5e64, [s * (W + 0.006), yy, z * 0.046], ST);
      }
      if (k >= 1) P(plate(`traCrest${k >= 3}`, k >= 3 ? [[-0.13, 0], [-0.12, 0.05], [-0.07, 0.035], [-0.045, 0.085], [0, 0.125], [0.045, 0.085], [0.07, 0.035], [0.12, 0.05], [0.13, 0]] : [[-0.09, 0], [-0.07, 0.035], [-0.03, 0.045], [0, 0.07], [0.03, 0.045], [0.07, 0.035], [0.09, 0]], 0.035, 0.008), trim, [0, y0 + H + 0.024, 0], GT);
      if (k >= 2) put(gem(light, 0.026, [0, y0 + H + 0.062, 0.022], out));
      // Спицы и костяшки: четвёртая и седьмая — тёмные, как на настоящих счётах
      const rows = 6;
      const beadC: [number, number][] = [[0xb58a52, 0x3a2a1c], [0xd89a3a, 0x2a2624], [0xb48aff, 0x3c2068], [0xffd35a, 0x9c1a2c], [0x4a1216, 0xff6a1e]];
      const [c0, c1] = beadC[k];
      const light0: THREE.BufferGeometry[] = [], dark0: THREE.BufferGeometry[] = [], hot: THREE.BufferGeometry[] = [];
      for (let i = 0; i < rows; i++) {
        const y = y0 + 0.085 + (i * (H - 0.15)) / (rows - 1);
        P(G.cyl(0.0065, 0.0065, W * 2, 6), k ? trim : 0x6a6e74, [0, y, 0], { rot: [0, 0, Math.PI / 2], ...GT });
        const n = 8;
        const left = [5, 3, 6, 2, 4, 7][i];
        for (let j = 0; j < n; j++) {
          const g = made('traBead', () => new THREE.LatheGeometry(([[0.008, -0.0165], [0.03, -0.0145], [0.0425, -0.005], [0.0425, 0.005], [0.03, 0.0145], [0.008, 0.0165]] as Pt[]).map(([a, b]) => new THREE.Vector2(a, b)), fine() ? 14 : 8)).clone();
          g.rotateZ(Math.PI / 2);
          const x = j < left ? -W + 0.04 + j * 0.0335 : W - 0.04 - (n - 1 - j) * 0.0335;
          g.translate(x, y, 0);
          (j === 3 || j === 4 ? (k >= 4 ? hot : dark0) : light0).push(g);
        }
      }
      const bm = k >= 2 ? { rough: 0.2, metal: k === 3 ? 0.85 : 0.2 } : { rough: 0.45, map: woodTex() };
      P(made('traBeads', () => merge(light0)), c0, [0, 0, 0], bm);
      if (dark0.length) P(made('traBeadsD', () => merge(dark0)), c1, [0, 0, 0], bm);
      if (hot.length) lit(made('traBeadsH', () => merge(hot)), [0, 0, 0], { k: 1.5, col: 0xff6a1e });
      if (k >= 2) put(halo(light, 0.34, [0, y0 + H / 2, 0], out, k >= 3 ? 0.15 : 0.1));
      w.userData.tipAt = [0, y0 + H, 0];
      break;
    }
    case 'stamp': {
      // Клеймо: точёная рукоять, тяжёлая подушка, на торце — выпуклый знак торгового дома
      const L = 0.66;
      P(lathe('trmHaft', [[0.03, -0.2], [0.036, -0.14], [0.036, 0.16], [0.03, 0.22], [0.046, 0.27], [0.034, 0.32], [0.032, 0.44], [0.05, 0.5], [0.04, 0.53], [0.05, L - 0.06]], 16), wood, [0, 0, 0], { map: woodTex(), rough: k ? 0.45 : 0.75 });
      grip(-0.11, 0.14, 0.039);
      P(lathe('trmPom', [[0, -0.3], [0.04, -0.29], [0.06, -0.25], [0.056, -0.215], [0.034, -0.195]], 18), k ? trim : wood, [0, 0, 0], k ? GT : { map: woodTex(), rough: 0.7 });
      for (const y of [0.27, 0.5]) ringY(0.047, 0.009, y);
      const R = 0.15 + k * 0.005;
      const hc = k ? steel : wood;
      const hm = k ? ST : { map: woodTex(), rough: 0.75 };
      // Тело штемпеля: колокол, пояс, подушка
      P(lathe(`trmBell${k}`, [[0.05, L - 0.08], [0.075, L - 0.05], [0.085, L], [R * 0.82, L + 0.05], [R, L + 0.085], [R * 1.04, L + 0.1], [R * 1.04, L + 0.17], [R * 0.98, L + 0.185], [R * 0.9, L + 0.187]], 34), hc, [0, 0, 0], hm);
      P(lathe(`trmBelt${k}`, [[R * 1.03, L + 0.108], [R * 1.085, L + 0.112], [R * 1.085, L + 0.158], [R * 1.03, L + 0.162]], 34), trim, [0, 0, 0], { ...GT, map: k ? engraveTex() : undefined });
      if (k) for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        P(made(`trmStay${k}`, () => stay(R, L)), trim, [0, 0, 0], { rot: [0, a, 0], ...GT });
      }
      // Торец: сургуч (у старших раскалён), поверх — обод и весы
      const fy = L + 0.19;
      const wax = [0x6a2a22, 0xa8232e, 0x7a2fb0, 0xc4182c, 0xff5a1e][k];
      if (k >= 2) lit(G.cyl(R * 0.9, R * 0.9, 0.012, 34), [0, fy, 0], { k: k >= 4 ? 1.5 : 0.4, col: wax });
      else P(G.cyl(R * 0.9, R * 0.9, 0.012, 34), wax, [0, fy, 0], { rough: 0.35 });
      ringY(R * 0.92, 0.014, fy + 0.006, k ? trim : 0x6a4a2c, k ? GT : { ...GT, metal: 0, rough: 0.7 });
      P(made(`trmSeal${k}`, () => seal(R * 0.78)), k ? trim : 0x8a6238, [0, fy + 0.012, 0], k ? GT : { rough: 0.7 });
      if (k >= 2) put(halo(light, R * 2, [0, fy, 0], out, k >= 3 ? 0.18 : 0.11));
      if (k >= 4) lit(made('trmVein', () => vine(-0.0, 0.0, 0.05, 0.005, L - 0.02, L + 0.08, 0.05)), [0, 0, 0], { k: 1.6, col: 0xff6a1e });
      w.userData.tipAt = [0, fy, 0];
      break;
    }
  }
  if (k >= 3 && fine()) {
    // Искры-монетки кружат у навершия легендарных вещей
    const at = tpl === 'purse' ? null : w.userData.tipAt ?? [0, 1.0, 0];
    if (at) {
      const o = new THREE.Group();
      o.userData.anim = true;
      o.position.set(at[0], at[1], at[2]);
      const m = new THREE.Mesh(made('trOrbit', () => merge([0, 1, 2].map((i) => { const g = new THREE.CylinderGeometry(0.02, 0.02, 0.006, 12); g.rotateX(Math.PI / 2); g.rotateY(i * 2.1); g.translate(Math.cos(i * 2.094) * 0.23, 0.03 * Math.sin(i * 2), Math.sin(i * 2.094) * 0.23); return g; }))), glow(k >= 4 ? 0xff8a3a : 0xffdc7a, 0.9, false));
      o.add(m);
      out.spin.push(o);
      put(o);
    }
  }
}

// ============================================================ Формы

const sackR = (y: number) => {
  const K = [[-1, 0.02], [-0.96, 0.45], [-0.72, 0.82], [-0.3, 1], [0.08, 0.97], [0.48, 0.78], [0.82, 0.5], [1.02, 0.38]] as const;
  for (let i = 1; i < K.length; i++) if (y <= K[i][0]) return K[i - 1][1] + ((K[i][1] - K[i - 1][1]) * (y - K[i - 1][0])) / (K[i][0] - K[i - 1][0]);
  return 0.38;
};
/** Точка на мешке: угол, высота (−1…1) и отступ — та же мятая поверхность, что у sackGeo. */
function sackAt(R: number, a: number, y: number, off: number): V3 {
  const neck = Math.max(0, Math.min(1, (y - 0.05) / 0.8));
  const lump = (1 - neck) * 0.05 * (Math.sin(a * 5 + y * 7) * Math.sin(y * 9 + 1) + 0.6 * Math.sin(a * 9 - y * 5));
  const r = sackR(y) * R * (1 + neck * 0.13 * Math.cos(a * 9) + lump) + off;
  return [Math.sin(a) * r, y * R, Math.cos(a) * r];
}
function sackPatch(R: number, a: number, y: number, da: number, dy: number): THREE.BufferGeometry {
  return made(`patch|${R}`, () => grid(8, 7, (u, v) => sackAt(R, a + (u - 0.5) * da * 2 + (v - 0.5) * 0.12, y + (v - 0.5) * dy * 2, 0.005)));
}
function sackStitch(R: number, a: number, y: number, da: number, dy: number): THREE.BufferGeometry {
  return made(`stitch|${R}`, () => {
    const list: THREE.BufferGeometry[] = [];
    const q = new THREE.Quaternion(), m = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
    const add = (u: number, v: number, du: number, dv: number) => {
      const p = new THREE.Vector3(...sackAt(R, a + (u - du - 0.5) * da * 2 + (v - dv - 0.5) * 0.12, y + (v - dv - 0.5) * dy * 2, 0.008));
      const s = new THREE.Vector3(...sackAt(R, a + (u + du - 0.5) * da * 2 + (v + dv - 0.5) * 0.12, y + (v + dv - 0.5) * dy * 2, 0.008));
      const g = new THREE.CylinderGeometry(0.0032, 0.0032, p.distanceTo(s), 5);
      q.setFromUnitVectors(up, s.clone().sub(p).normalize());
      g.applyMatrix4(m.makeRotationFromQuaternion(q));
      g.translate((p.x + s.x) / 2, (p.y + s.y) / 2, (p.z + s.z) / 2);
      list.push(g);
    };
    for (let i = 0; i < 5; i++) for (const e of [0, 1]) {
      add((i + 0.5) / 5, e, 0, 0.1);
      add(e, (i + 0.5) / 5, 0.1, 0);
    }
    return merge(list);
  });
}
function sackRib(R: number, a: number): THREE.BufferGeometry {
  return tube(`rib|${R.toFixed(3)}|${a.toFixed(2)}`, Array.from({ length: 9 }, (_, i) => sackAt(R, a, -0.86 + i * 0.22, 0.002)), 0.0075, 0.0055, 6, 22);
}
/** Пояс знаков по мешку: ромбы и чёрточки. */
function sackRunes(R: number, n: number): THREE.BufferGeometry {
  return made(`runes|${R}|${n}`, () => {
    const list: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      const w = i % 2 ? 0.05 : 0.11, h = i % 2 ? 0.13 : 0.15;
      list.push(grid(2, 2, (u, v) => {
        const x = (u - 0.5) * 2, y = (v - 0.5) * 2;
        return sackAt(R, a + (x - y) * 0.5 * w, 0.42 + (x + y) * 0.5 * h, 0.006);
      }));
    }
    return merge(list);
  });
}
function sackCracks(R: number): THREE.BufferGeometry {
  return made(`cracks|${R}`, () => {
    const list: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 7; i++) {
      let a = (i / 7) * Math.PI * 2, y = -0.62;
      const pts: V3[] = [sackAt(R, a, y, 0.002)];
      for (let j = 0; j < 6; j++) {
        a += Math.sin(i * 7.3 + j * 3.1) * 0.24;
        y += 0.2;
        pts.push(sackAt(R, a, Math.min(0.8, y), 0.002));
      }
      list.push(tube(`crk${R}|${i}`, pts, 0.0085, 0.003, 5, 20).clone());
    }
    return merge(list);
  });
}
function ballCracks(R: number): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    let a = (i / 6) * Math.PI * 2, t = 0.5;
    const pts: V3[] = [];
    for (let j = 0; j < 7; j++) {
      pts.push([Math.sin(t) * Math.sin(a) * R, Math.cos(t) * R, Math.sin(t) * Math.cos(a) * R]);
      a += Math.sin(i * 5.1 + j * 2.7) * 0.3;
      t += 0.32;
    }
    list.push(tube(`bcrk${i}`, pts, 0.0075, 0.003, 5, 22).clone());
  }
  return merge(list);
}

/** Сетка по функции поверхности (лицом туда, куда смотрит обход u → v). */
function grid(nu: number, nv: number, f: (u: number, v: number) => V3): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    pos.push(...f(i / nu, j / nv));
    uv.push(i / nu, j / nv);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i;
    idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Ребро-лемех на шаре безмена. */
function flange(R: number): THREE.BufferGeometry {
  const n = 12;
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = -1.05 + (2.1 * i) / n;
    const r = R * (1.13 + 0.13 * Math.cos(t * 1.4));
    pts.push([Math.cos(t) * r, Math.sin(t) * r]);
  }
  for (let i = n; i >= 0; i--) {
    const t = -1.05 + (2.1 * i) / n;
    pts.push([Math.cos(t) * R * 0.9, Math.sin(t) * R * 0.9]);
  }
  return plate(`trFlange${R}`, pts, 0.017, 0.006).clone();
}

/** Гиря с ушком. */
export function weightGeo(R: number): THREE.BufferGeometry {
  return made(`weight|${R}`, () => {
    const b = new THREE.LatheGeometry(([[0, -1.05], [0.92, -1.05], [1, -0.97], [1, -0.8], [0.9, -0.72], [0.96, -0.3], [0.9, 0.25], [0.62, 0.56], [0.36, 0.66], [0.3, 0.8], [0, 0.82]] as Pt[]).map(([x, y]) => new THREE.Vector2(x * R, y * R)), fine() ? 22 : 12);
    const t = new THREE.TorusGeometry(R * 0.34, R * 0.11, 6, 16);
    t.translate(0, R * 1.06, 0);
    return merge([b, t]);
  });
}

/** Завиток по древку. */
function vine(y0: number, y1: number, r: number, th = 0.0055, a0 = y0, a1 = y1, r1 = r): THREE.BufferGeometry {
  const pts = Array.from({ length: 30 }, (_, i) => {
    const q = i / 29;
    const a = q * Math.PI * 5;
    const rr = r + (r1 - r) * q;
    return [Math.cos(a) * rr, a0 + (a1 - a0) * q, Math.sin(a) * rr] as V3;
  });
  return tube(`trVine|${a0}|${a1}|${r}|${th}`, pts, th, th, 5, 60).clone();
}

/** Витой латунный набалдашник. */
function turban(R: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(R, fine() ? 48 : 24, fine() ? 22 : 12);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.atan2(z, x);
    const k = 1 + 0.085 * Math.abs(Math.cos((a * 8 + (y / R) * 2.6) / 2)) * Math.sqrt(Math.max(0, 1 - (y / R) ** 2));
    p.setXYZ(i, x * k, y * 0.92, z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Лапа, держащая шар: от основания вверх по кривизне. */
function paw(R: number, k = 1): THREE.BufferGeometry {
  return tube(`trPaw|${R}|${k}`, [[0.03, -R * 1.02, 0], [R * 0.72, -R * 0.78, 0], [R * 1.06, -R * 0.1, 0], [R * 0.84, R * 0.55 * k, 0], [R * 0.62, R * 0.86 * k, 0]], 0.015, 0.007, 8, 22).clone();
}

/** Чаша весов на трёх нитях, подвес в нуле. */
export function scalePan(): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  const R = 0.052;
  list.push(new THREE.LatheGeometry(([[0, -0.022], [0.55, -0.018], [0.88, -0.006], [1, 0.002], [0.94, 0.002], [0.8, -0.005], [0, -0.016]] as Pt[]).map(([x, y]) => new THREE.Vector2(x * R, y)), 20));
  for (const g of list) g.translate(0, -0.1, 0);
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const b = new THREE.Vector3(Math.cos(a) * R * 0.97, -0.1, Math.sin(a) * R * 0.97);
    const g = new THREE.CylinderGeometry(0.003, 0.003, b.length(), 5);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, b.clone().normalize()));
    g.translate(b.x / 2, b.y / 2, b.z / 2);
    list.push(g);
  }
  return merge(list);
}

/** Гранёный рубин: таблица, рундист, павильон. */
function rubyGeo(R: number): THREE.BufferGeometry {
  return made(`ruby|${R}`, () => {
    const g = new THREE.LatheGeometry(([[0, -1.25], [0.92, 0.05], [1, 0.16], [0.94, 0.26], [0.56, 0.62], [0, 0.63]] as Pt[]).map(([x, y]) => new THREE.Vector2(x * R, y * R)), 8).toNonIndexed();
    g.computeVertexNormals();
    return g;
  });
}

/** Стойка от шейки к подушке клейма. */
function stay(R: number, L: number): THREE.BufferGeometry {
  return tube(`trStay|${R}`, [[0.05, L - 0.12, 0], [0.11, L - 0.06, 0], [R * 0.86, L + 0.02, 0], [R * 1.07, L + 0.1, 0]], 0.0115, 0.0135, 7, 18).clone();
}

/** Рельеф клейма на торце: весы и зубчатый круг. */
function seal(R: number): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  const bar = (x0: number, z0: number, x1: number, z1: number, w: number) => {
    const g = new THREE.BoxGeometry(Math.hypot(x1 - x0, z1 - z0) * R + w * R * 0.6, 0.02, w * R);
    g.rotateY(-Math.atan2(z1 - z0, x1 - x0));
    g.translate(((x0 + x1) / 2) * R, 0, ((z0 + z1) / 2) * R);
    list.push(g);
  };
  bar(0, -0.62, 0, 0.6, 0.11);
  bar(-0.26, 0.62, 0.26, 0.62, 0.13);
  bar(-0.56, -0.36, 0.56, -0.36, 0.1);
  for (const s of [-1, 1]) {
    bar(s * 0.56, -0.36, s * 0.74, 0.1, 0.06);
    bar(s * 0.56, -0.36, s * 0.38, 0.1, 0.06);
    const p = new THREE.CylinderGeometry(0.24 * R, 0.24 * R, 0.02, 14, 1, false, -Math.PI / 2, Math.PI);
    p.translate(s * 0.56 * R, 0, 0.12 * R);
    list.push(p);
  }
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const g = new THREE.SphereGeometry(0.05 * R, 6, 5);
    g.translate(Math.cos(a) * R * 0.97, 0, Math.sin(a) * R * 0.97);
    list.push(g);
  }
  return merge(list);
}
