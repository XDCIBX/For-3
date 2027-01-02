import * as THREE from 'three';
import type { HeroClass, PathId } from '@game/shared';
import { DETAIL } from './detail';
import type { Effects } from './effects';
import type { PalId } from './flow';
import { Tails, tickLooks } from './lookkit';
import type { PShape } from './particles';
import { powerFx } from './powerfx';
import { clockTex } from './sigils';
import { coinRain, confetti, firework } from './traderfx';

/**
 * Превращение: путь выбран. Под героем загорается печать, сила стягивается к нему лентами со всех сторон, а в миг BURST вырывается —
 * столп, волна и своя стихия у каждого пути. Поза и полёт — pathPoses.ts, рост облика — pathLook.ts (GATHER).
 */

const TAU = Math.PI * 2;
const R = Math.random;
const pick = <T>(a: readonly T[]): T => a[(R() * a.length) | 0];
/** Миг, когда сила вырывается, и миг касания земли, с. */
export const BURST = 0.95;
export const LAND = 2.43;

interface Look {
  pal: PalId;
  /** Тёмный край, тело, накал. */
  col: [number, number, number];
  shape: PShape;
  /** Что ещё происходит в миг вспышки: стихия пути. */
  burst: (E: Effects, x: number, z: number, follow: () => THREE.Vector3 | null) => void;
}

/** Осыпается сверху вокруг героя: перья, листья, снег. */
function fall(E: Effects, x: number, z: number, n: number, shape: PShape, colors: number[], add: boolean, size = 0.24) {
  for (let i = 0; i < n * (DETAIL.level === 1 ? 0.5 : 1); i++) {
    const a = R() * TAU;
    const d = 0.4 + R() * 2;
    const o = { shape, x: x + Math.sin(a) * d, y: 2.2 + R() * 1.6, z: z + Math.cos(a) * d, vx: (R() - 0.5) * 0.9, vy: -0.7 - R() * 0.5, vz: (R() - 0.5) * 0.9, life: 1.5 + R() * 0.9, size: size * (0.7 + R() * 0.6), color: pick(colors), spin: (R() - 0.5) * 4, alpha: 0.95 };
    if (add) E.fx.glow(o);
    else E.fx.puff(o);
  }
}
const fx = (E: Effects, k: string, x: number, z: number, r: number, follow: () => THREE.Vector3 | null, rot?: number) => powerFx(E, { k, x, z, r, rot }, { follow });

/** Клубы стихии венцом у земли: герой в середине остаётся на виду. */
function crown(E: Effects, x: number, z: number, pal: PalId) {
  const n = DETAIL.level === 1 ? 4 : 7;
  const a0 = R() * TAU;
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * TAU;
    E.later(0.02 + (i % 3) * 0.05, () => E.blast(x + Math.sin(a) * 1.75, 0.3, z + Math.cos(a) * 1.75, 0.62 + 0.2 * R(), pal, { n: 2, dur: 0.6, smoke: null, rise: 1 }));
  }
}

const LOOK: Record<PathId, Look> = {
  paladin: { pal: 'gold', col: [0xb86404, 0xffc43c, 0xfff6cc], shape: 'star', burst: (E, x, z) => fall(E, x, z, 26, 'feather', [0xffe9a0, 0xfff8de, 0xffc850], true, 0.3) },
  berserker: {
    pal: 'rage', col: [0x7a0a02, 0xff3a12, 0xffc060], shape: 'flame',
    burst: (E, x, z) => {
      E.cracks(x, z, 2.6, 0xff4a18, 1.8);
      crown(E, x, z, 'rage');
    },
  },
  frost: { pal: 'ice', col: [0x1268b8, 0x7fd8ff, 0xffffff], shape: 'snow', burst: (E, x, z) => E.nova(x, z, 3) },
  pyro: {
    pal: 'fire', col: [0xb02404, 0xff8218, 0xfff0a8], shape: 'flame',
    burst: (E, x, z) => {
      crown(E, x, z, 'fire');
      E.stain(x, z, 2.6, 'fire', 1.6, 0.8);
    },
  },
  hawkeye: { pal: 'wind', col: [0x5a7a08, 0xc8ee48, 0xfcffdc], shape: 'star', burst: (E, x, z) => fall(E, x, z, 16, 'feather', [0xeaff9a, 0xffffff, 0xb8e040], true, 0.26) },
  tempest: {
    pal: 'storm', col: [0x1a4ab0, 0x5ab4ff, 0xffffff], shape: 'zap',
    burst: (E, x, z, f) => {
      for (const [i, a] of [0.4, 2.5, 4.6].entries()) E.later(i * 0.13 + 0.01, () => fx(E, 'bolt', x + Math.sin(a) * 1.7, z + Math.cos(a) * 1.7, 1.2, f));
    },
  },
  voidlord: {
    pal: 'dusk', col: [0x2c0668, 0x8a34f0, 0xe6c2ff], shape: 'wisp',
    burst: (E, x, z) => {
      E.vortex(x, z, 3, 'dusk', 1.5, { spin: 5, arms: 3 });
      crown(E, x, z, 'dusk');
    },
  },
  avenger: { pal: 'raven', col: [0x0e2496, 0x3a7aff, 0xe0ebff], shape: 'feather', burst: (E, x, z) => (crown(E, x, z, 'raven'), fall(E, x, z, 22, 'feather', [0x24386e, 0x101a38, 0x3a62c8], false, 0.32)) },
  wildcaller: { pal: 'spirit', col: [0x06505c, 0x2ad8c0, 0xe4fff8], shape: 'wisp', burst: (E, x, z, f) => (crown(E, x, z, 'spirit'), fall(E, x, z, 20, 'wisp', [0x5af0dc, 0xd0fff4, 0x1a9a9a], true, 0.34), E.swirl(x, z, { r: 1.5, h: 2.6, dur: 1.1, rate: 60, colors: [0x5af0dc, 0xd0fff4], size: 0.24, follow: f })) },
  grove: {
    pal: 'nature', col: [0x2a6a10, 0x7ed034, 0xf4ffc0], shape: 'leaf',
    burst: (E, x, z) => {
      fall(E, x, z, 26, 'leaf', [0x6ac030, 0x9ade4a, 0x3e8a1e], false, 0.26);
      fall(E, x, z, 12, 'leaf', [0xff9ac8, 0xffc8e0], false, 0.2);
      E.stain(x, z, 2.8, 'nature', 2, 0.55);
    },
  },
  alpha: { pal: 'moon', col: [0x2a4aa0, 0x9cc4ff, 0xffffff], shape: 'star', burst: (E, x, z, f) => fx(E, 'moonray', x, z, 2.4, f) },
  bloodfang: {
    pal: 'blood', col: [0x5a0208, 0xe01428, 0xffa89c], shape: 'drop',
    burst: (E, x, z) => {
      crown(E, x, z, 'blood');
      E.fx.burst(x, 1.2, z, { n: 26, speed: 4.2, up: 4.5, life: 0.9, size: 0.2, colors: [0xff2a3a, 0xa0061a, 0xff7a70], gravity: 9, shape: 'drop' }, false);
      E.stain(x, z, 2.4, 'blood', 1.8, 0.7);
    },
  },
  gunner: {
    pal: 'amber', col: [0x9a4a04, 0xffa42a, 0xfff2c4], shape: 'spark',
    burst: (E, x, z) => {
      for (const [i, a] of [0.6, 2.7, 4.8].entries())
        E.later(0.04 + i * 0.12, () => {
          const [px, pz] = [x + Math.sin(a) * 1.8, z + Math.cos(a) * 1.8];
          E.fx.burst(px, 0.4, pz, { n: 22, speed: 2.6, up: 8, life: 1.1, size: 0.17, colors: [0xffffff, 0xffd060, 0xff8a20], gravity: 9, shape: 'spark' });
          E.star(px, 0.9, pz, 0xffd070, 2, 0.24);
        });
      E.fx.burst(x, 0.4, z, { n: 14, speed: 3.4, up: 1, life: 1.4, size: 0.9, grow: 1.2, colors: [0xeae4da, 0xc8c0b4], drag: 2.4, alpha: 0.5, shape: 'smoke' }, false);
    },
  },
  mountain: {
    pal: 'lava', col: [0x7a1604, 0xff6212, 0xffdc80], shape: 'chip',
    burst: (E, x, z) => {
      E.cracks(x, z, 3, 0xff6a18, 2);
      E.rockSpikes(x, z, 2.4, 11, 0x5a4a44);
      crown(E, x, z, 'lava');
      E.fx.burst(x, 0.5, z, { n: 20, speed: 4, up: 6, life: 0.9, size: 0.2, colors: [0x5a4a44, 0x3a302c, 0xff7a20], gravity: 12, shape: 'chip' }, false);
    },
  },
  magnate: {
    pal: 'coin', col: [0xa85a04, 0xffc02a, 0xfff4b8], shape: 'star',
    burst: (E, x, z) => {
      coinRain(E, x, z, 30, { r: 2.4, up: 7, dur: 1.3 });
      E.stain(x, z, 2.6, 'coin', 1.8, 0.6);
      crown(E, x, z, 'coin');
    },
  },
  fairmaster: {
    pal: 'party', col: [0x9a1458, 0xff6aa8, 0xffe9b0], shape: 'star',
    burst: (E, x, z) => {
      confetti(E, x, 2.2, z, 50, 4);
      for (const [i, a] of [0.5, 2.6, 4.7].entries()) E.later(0.05 + i * 0.16, () => firework(E, x + Math.sin(a) * 1.7, 2.5, z + Math.cos(a) * 1.7, i, 0.75));
    },
  },
  midnight: {
    pal: 'moon', col: [0x1a1c3a, 0x8a9ae0, 0xffffff], shape: 'star',
    burst: (E, x, z) => {
      E.decal(clockTex(), x, z, 2.9, 0xdfe6ff, 1.9, { additive: true, opacity: 1, spin: 0.5 });
      E.stain(x, z, 2.9, 'ink', 1.9, 0.85);
      crown(E, x, z, 'ink');
      // Двенадцать лунных лезвий расходятся от часов
      for (let i = 0; i < 12; i++) E.later(0.03 * i, () => E.jet(x + Math.sin((i / 12) * TAU) * 0.8, 0.6, z - Math.cos((i / 12) * TAU) * 0.8, Math.PI - (i / 12) * TAU, 1.9, 0.3, 'moon', 0.3, 0.9));
    },
  },
  lifespring: {
    pal: 'spring', col: [0x0a5f86, 0x54cdee, 0xf2fffb], shape: 'drop',
    burst: (E, x, z, follow) => {
      // Из-под ног бьёт вода, вокруг распускаются брызги
      fx(E, 'springwave', x, z, 3, follow);
      fx(E, 'phial', x, z, 2.6, follow);
      E.stain(x, z, 2.8, 'spring', 2, 0.6);
      E.fx.burst(x, 0.5, z, { n: 30, speed: 3.4, up: 8, life: 1.2, size: 0.18, colors: [0x66d8f4, 0xe8fdff, 0xa8f0e0], gravity: 10, shape: 'drop' });
    },
  },
  catalyst: {
    pal: 'acid', col: [0x6a7a04, 0xe0e83a, 0xffffd8], shape: 'spark',
    burst: (E, x, z, follow) => {
      // Пять реагентов срабатывают по кругу один за другим
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        E.later(0.02 + i * 0.09, () => fx(E, 'reaction', x + Math.sin(a) * 1.9, z + Math.cos(a) * 1.9, 1.25, follow, i === 4 ? 0 : i));
      }
      crown(E, x, z, 'acid');
    },
  },
  puppeteer: {
    pal: 'lantern', col: [0x4a1c04, 0xffa23c, 0xfff0c4], shape: 'flame',
    burst: (E, x, z, follow) => {
      E.vortex(x, z, 3, 'ink', 1.5, { spin: 6, op: 0.95 });
      crown(E, x, z, 'ink');
      // Лучи фонаря веером по земле: сцена театра теней зажглась
      for (let i = 0; i < 9; i++) E.later(0.025 * i, () => E.jet(x + Math.sin((i / 9) * TAU) * 0.7, 0.35, z - Math.cos((i / 9) * TAU) * 0.7, Math.PI - (i / 9) * TAU, 2.3, 0.42, 'lantern', 0.5, 0.8));
      for (const a of [0.5, 2.6, 4.7]) fx(E, 'catleap', x + Math.sin(a) * 1.9, z + Math.cos(a) * 1.9, 1, follow);
    },
  },
};

/** Сила стягивается к герою по спирали, а потом разлетается вверх. */
function ribbons(E: Effects, look: Look, own: boolean, at: () => THREE.Vector3 | null, x0: number, z0: number) {
  const n = !own || DETAIL.level === 1 ? 4 : 7;
  const t = new Tails(n, own ? 0.17 : 0.11, look.col[0], look.col[1], look.col[2], { torn: 0.9, add: 0.75 });
  t.mesh.renderOrder = 5;
  t.mesh.userData.release = () => t.dispose();
  const heads = Array.from({ length: n }, () => new THREE.Vector3());
  let s = 0;
  const place = (x: number, z: number) =>
    heads.forEach((h, i) => {
      const a0 = (i / n) * TAU;
      if (s < BURST) {
        // К груди: чем ближе, тем быстрее оборот
        const q = Math.min(1, s / BURST);
        const e = q * q * (3 - 2 * q);
        const r = (own ? 3.4 : 2.4) * (1 - e) + 0.22;
        const a = a0 + e * 5.2 + s;
        h.set(x + Math.sin(a) * r, 0.25 + (0.4 + 1.9 * ((i * 0.618) % 1)) * (1 - e) + 0.75 * e, z + Math.cos(a) * r);
      } else {
        // Вокруг взлетевшего героя вверх — и в небо
        const q = (s - BURST) / 1.35;
        const a = a0 + 6.15 + q * 7;
        const r = 0.3 + 1.15 * Math.sin(Math.min(1, q * 1.4) * Math.PI * 0.5) - q * 0.35;
        h.set(x + Math.sin(a) * r, 1 + q * q * 3.2 + Math.sin(a0 * 2) * 0.3 * q, z + Math.cos(a) * r);
      }
    });
  E.add(t.mesh, 2.3, (_k, dt) => {
    tickLooks();
    const p = at();
    // Частыми шагами: дуга остаётся гладкой и на медленном телефоне
    const m = Math.max(1, Math.ceil(dt / 0.017));
    for (let j = 0; j < m; j++) {
      s += dt / m;
      place(p?.x ?? x0, p?.z ?? z0);
      t.update(dt / m, heads);
    }
    t.op = Math.min(1, s * 5) * Math.min(1, Math.max(0, (2.2 - s) * 1.6));
  });
}

/** Всё превращение разом; own — свой герой (вспышка кадра и дрожь камеры). */
export function riteFx(E: Effects, cls: HeroClass, path: PathId, follow: () => THREE.Vector3 | null, own: boolean, onBurst?: () => void) {
  const p = follow();
  if (!p) return;
  const { x, z } = p;
  const L = LOOK[path];
  const [deep, main, hot] = L.col;
  E.sigil(cls, x, z, 2.3, main, 2.9, { spin: 1.3, op: 0.75 });
  E.vortex(x, z, 3, L.pal, BURST + 0.15, { spin: 4, arms: 4, op: 0.85 });
  ribbons(E, L, own, follow, x, z);
  // Искры тянутся к груди всё гуще, свет нарастает
  let acc = 0;
  let glow = 0;
  E.add(new THREE.Object3D(), BURST, (k, dt) => {
    acc += dt * (24 + 90 * k) * E.fx.density;
    while (acc >= 1) {
      acc -= 1;
      const a = R() * TAU;
      const r = 1.6 + R() * 1.6;
      const y = 0.1 + R() * 2.6;
      const life = 0.32 + R() * 0.2;
      E.fx.glow({ x: x + Math.sin(a) * r, y, z: z + Math.cos(a) * r, vx: (-Math.sin(a) * r + Math.cos(a) * r * 0.7) / life, vy: (0.95 - y) / life, vz: (-Math.cos(a) * r - Math.sin(a) * r * 0.7) / life, life, size: 0.13 + R() * 0.1, color: pick([deep, main, hot]), shape: R() < 0.35 ? L.shape : 'soft' });
    }
    if ((glow -= dt) <= 0) {
      glow = 0.14;
      E.light(x, 1, z, main, 8 + 34 * k * k, 7, 0.32);
    }
  });
  E.later(BURST, () => {
    onBurst?.();
    if (own) {
      E.flashScreen(0.2);
      E.rattle(0.5, x, z);
    }
    E.ring(x, z, own ? 4.2 : 2.6, L.pal, 0.75);
    E.swirl(x, z, { r: 1.3, h: 3, dur: 1.2, rate: own ? 70 : 35, colors: [main, hot], size: 0.18, arms: 3, follow });
    // Чужое превращение рядом скромнее: главный на сцене — свой герой
    E.pillar(x, z, own ? 1.25 : 0.8, own ? 7 : 4.5, L.pal, own ? 0.72 : 0.6, hot, own ? 0.55 : 0.45);
    E.fx.burst(x, 1.2, z, { n: own ? 34 : 14, speed: 6, up: 3.4, life: 0.75, size: 0.2, colors: [hot, main, deep], drag: 2.2, shape: L.shape === 'drop' || L.shape === 'chip' ? 'spark' : L.shape });
    if (!own) return;
    E.light(x, 1.8, z, main, 80, 13, 1.1);
    E.star(x, 1.6, z, hot, 3.6, 0.26);
    E.wall(x, z, 3.6, 1.5, L.pal, 0.6);
    E.ring(x, z, 2.5, L.pal, 0.6, 1.4, 0.3, 0.6);
    L.burst(E, x, z, follow);
  });
  E.later(LAND, () => {
    E.thud(x, z, 0.9);
    E.ring(x, z, 2.2, L.pal, 0.5);
    E.sigil(cls, x, z, 1.5, main, 0.9, { spin: -1, op: 0.5 });
  });
}
