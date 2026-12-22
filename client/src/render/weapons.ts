import * as THREE from 'three';
import type { Rarity } from '@game/shared';
import { G, RARITY_HEX, glow, part, toon } from './toon';
import { metalTex, woodTex } from './textures';
import { headShape } from './anatomy';
import { gemGeo, GOLD, LUX, METAL, RANK, WOOD, gem, halo, type Built } from './equipment';
import { blade, block, lathe, plate, tube, wrap, type Pt } from './forge';

type V3 = [number, number, number];

/**
 * Детализированное оружие. Локальная ось +y — вдоль клинка/древка, хват в начале
 * координат. С редкостью растёт отделка: обычное — простая сталь и дерево,
 * редкое — латунь и самоцвет, эпическое — гравировка с сиянием, легендарное —
 * золото и ореол, реликвия — алое пламя.
 */
export function buildWeapon(tpl: string, r: Rarity, out: Built): THREE.Group {
  const rank = RANK[r];
  const w = new THREE.Group();
  const glowCol = RARITY_HEX[r];
  // Сталь слегка окрашена редкостью; полированная, но не зеркальная
  const steelCol = [0xb8bec6, 0xc8d3de, 0xb2bccd, 0xe2e6ea, 0x6a2c2a][rank];
  // Заточенная кромка светлее полотна (у реликвий — раскалённая)
  const edgeCol = rank >= 4 ? 0xff9a6a : 0xf4f7fa;
  const darkSteel = rank >= 4 ? 0x3a1414 : 0x4a4e56;
  // Простой меч воина — с бронзовой гардой и навершием, прочее простое оружие — с железной отделкой
  const trim = rank >= 3 ? LUX[r] : rank >= 1 ? 0xd8b048 : tpl === 'sword' ? 0xa8783e : 0x7c8189;
  const leather = rank >= 4 ? 0x2a0a0e : rank >= 3 ? 0x6a1c1c : 0x4a2e1a;

  const S = (geo: THREE.BufferGeometry, pos: V3, rot?: V3, scale?: V3) => add(part(geo, steelCol, { pos, rot, scale, outline: false, metal: 0.45, rough: 0.38, map: metalTex() }));
  const D = (geo: THREE.BufferGeometry, pos: V3, rot?: V3, scale?: V3) => add(part(geo, darkSteel, { pos, rot, scale, outline: false, metal: 0.85, rough: 0.4 }));
  const T = (geo: THREE.BufferGeometry, pos: V3, rot?: V3, scale?: V3) => add(part(geo, trim, { pos, rot, scale, outline: false, metal: rank >= 1 ? 0.8 : 0.65, rough: rank >= 1 ? 0.3 : 0.42 }));
  const L = (geo: THREE.BufferGeometry, pos: V3, rot?: V3, scale?: V3, col = leather) => add(part(geo, col, { pos, rot, scale, outline: false, rough: 0.82 }));
  const Wd = (geo: THREE.BufferGeometry, pos: V3, rot?: V3, scale?: V3, col = WOOD) => add(part(geo, col, { pos, rot, scale, outline: false, map: woodTex(), rough: 0.8 }));
  const C = (geo: THREE.BufferGeometry, color: number, pos: V3, rot?: V3, scale?: V3, o: { metal?: number; rough?: number } = {}) => add(part(geo, color, { pos, rot, scale, outline: false, ...o }));
  /** Светящаяся деталь (руны, кромки): не склеивается, поэтому их немного. */
  const E = (geo: THREE.BufferGeometry, color: number, pos: V3, rot?: V3, scale?: V3, k = 1) => {
    const m = new THREE.Mesh(geo, toon(color, { emissive: color, emissiveIntensity: k }));
    m.position.set(...pos);
    if (rot) m.rotation.set(...rot);
    if (scale) m.scale.set(...scale);
    return add(m);
  };
  function add<T extends THREE.Object3D>(o: T): T {
    w.add(o);
    return o;
  }

  /** Рукоять: обтянута кожей, поверх — спиральная обмотка шнуром, по краям — металлические кольца. */
  const grip = (y0: number, y1: number, rad: number) => {
    L(lathe(`grip|${rad}|${y1 - y0}`, [[rad * 0.9, 0], [rad, (y1 - y0) * 0.15], [rad * 1.06, (y1 - y0) * 0.5], [rad, (y1 - y0) * 0.85], [rad * 0.9, y1 - y0]], 10), [0, y0, 0]);
    L(wrap(rad * 1.05, y0 + 0.01, y1 - 0.01, Math.max(3, Math.round((y1 - y0) / 0.045)), rad * 0.22), [0, 0, 0], undefined, undefined, rank >= 2 ? 0x2a1a10 : 0x3a2414);
    for (const y of [y0, y1]) T(G.cyl(rad * 1.18, rad * 1.18, 0.02, 12), [0, y, 0]);
  };
  /** Навершие: точёный «бублик» с самоцветом в оправе у редких. */
  const pommel = (y: number, rad: number) => {
    T(lathe(`pommel|${rad}`, [[0, -rad * 0.9], [rad * 0.55, -rad * 0.8], [rad, -rad * 0.2], [rad * 0.85, rad * 0.4], [rad * 0.4, rad * 0.75], [0, rad * 0.8]], 14), [0, y, 0]);
    T(G.torus(rad * 0.93, rad * 0.12, Math.PI * 2, 5, 16), [0, y - rad * 0.1, 0], [Math.PI / 2, 0, 0]);
    if (rank >= 1) {
      T(G.torus(rad * 0.42, rad * 0.1, Math.PI * 2, 6, 14), [0, y, rad * 0.62], [0, 0, 0]);
      add(gem(glowCol, rad * 0.36, [0, y, rad * 0.72], out));
    }
  };
  /** Руны вдоль клинка: эпические и выше светятся цветом редкости. */
  const runes = (y0: number, y1: number, n: number, z: number, size = 0.025) => {
    if (rank < 2) return;
    for (let i = 0; i < n; i++) {
      const y = y0 + ((y1 - y0) * (i + 0.5)) / n;
      E(G.box(size, size * 1.6, 0.006), glowCol, [0, y, z], [0, 0, i % 2 ? 0.5 : -0.5], undefined, 1.2);
      E(G.box(size, size * 1.6, 0.006), glowCol, [0, y, -z], [0, 0, i % 2 ? 0.5 : -0.5], undefined, 1.2);
    }
  };
  /** Дол: тёмная канавка вдоль клинка с обеих сторон. */
  const fuller = (y0: number, len: number, wd: number, thick: number) => {
    for (const z of [-1, 1]) C(G.box(wd, len, 0.004), rank >= 4 ? 0x2a0a0a : 0x5a6068, [0, y0 + len / 2, z * thick * 0.42], undefined, undefined, { metal: 0.8, rough: 0.5 });
  };

  /** Клинок с кромкой: тонкий широкий слой светлой стали (спуски) и более толстое узкое полотно. */
  const edged = (len: number, wd: number, thick: number, o: Parameters<typeof blade>[3], y: number) => {
    C(blade(len, wd, thick * 0.4, o), edgeCol, [0, y, 0], undefined, undefined, { metal: 0.55, rough: 0.16 });
    S(blade(Math.round(len * 0.96 * 1000) / 1000, Math.round(wd * 0.72 * 1000) / 1000, thick, o), [0, y, 0]);
  };

  switch (tpl) {
    case 'sword': {
      const len = 0.88 + rank * 0.07;
      const wd = 0.12 + rank * 0.008;
      grip(-0.11, 0.1, 0.038);
      pommel(-0.16, 0.06);
      // Гарда: изогнутые квиллоны с утолщёнными концами
      const gq: Pt[] = [[-0.2, 0.0], [-0.12, 0.02], [-0.05, 0.03], [0.05, 0.03], [0.12, 0.02], [0.2, 0.0], [0.22, 0.04], [0.19, 0.06], [0.1, 0.06], [0.05, 0.075], [-0.05, 0.075], [-0.1, 0.06], [-0.19, 0.06], [-0.22, 0.04]];
      T(plate('swordguard', gq, 0.06, 0.012), [0, 0.1, 0]);
      // Наконечники квиллонов, щиток-эскутчеон с лангетами по клинку
      for (const s of [-1, 1]) T(G.sphere(rank >= 1 ? 0.028 : 0.022, 10, 8), [s * 0.215, 0.135, 0]);
      T(block(0.08, 0.075, 0.075, 0.012), [0, 0.135, 0]);
      for (const z of [-1, 1]) T(plate('swordlanget', [[-0.018, 0], [0.018, 0], [0, 0.06]], 0.008, 0.002), [0, 0.165, z * 0.022]);
      // Рикассо и клинок с долом и светлой заточенной кромкой
      S(block(wd * 0.9, 0.07, 0.04, 0.006), [0, 0.21, 0]);
      edged(len, wd, 0.034, { taper: 0.82, tip: 0.17 }, 0.24);
      fuller(0.27, len * 0.66, 0.026, 0.034);
      runes(0.32, 0.24 + len * 0.6, 3 + rank, 0.0175);
      if (rank >= 1) add(gem(glowCol, 0.034, [0, 0.135, 0.04], out));
      if (rank >= 3) {
        // Пламенеющие «крылья» у основания клинка
        for (const s of [-1, 1]) T(plate('swordwing', [[0, 0], [0.09, 0.02], [0.13, 0.09], [0.06, 0.06], [0.02, 0.1]], 0.02, 0.006), [s * 0.04, 0.17, 0], [0, s < 0 ? Math.PI : 0, 0]);
        add(halo(glowCol, 0.128, [0, 0.24 + len * 0.45, 0], out, 0.14));
      }
      break;
    }
    case 'axe': {
      Wd(lathe('axehaft', [[0.036, -0.2], [0.044, -0.15], [0.042, 0.4], [0.038, 0.9], [0.034, 0.96]], 10), [0, 0, 0]);
      grip(-0.14, 0.12, 0.046);
      D(lathe('axecap', [[0, -0.27], [0.03, -0.27], [0.05, -0.22], [0.048, -0.18], [0.04, -0.17]], 10), [0, 0, 0]);
      // Лангеты — стальные полосы, держащие топорище
      for (const s of [-1, 1]) D(G.box(0.012, 0.32, 0.03), [s * 0.045, 0.6, 0]);
      // Бородовидное лезвие: выдавленный профиль с фаской
      const head: Pt[] = [[0.03, 0.64], [0.12, 0.62], [0.24, 0.52], [0.33, 0.48], [0.36, 0.62], [0.37, 0.78], [0.35, 0.92], [0.3, 0.95], [0.22, 0.86], [0.1, 0.8], [0.03, 0.8]];
      S(plate(`axehead`, head, 0.05, 0.016), [0, 0, 0]);
      // Светлая заточенная кромка по лезвию
      const axEdge = tube('axeedge', [[0.33, 0.49, 0], [0.358, 0.62, 0], [0.368, 0.78, 0], [0.348, 0.915, 0]], 0.014, 0.012, 6, 16, 0.45);
      C(axEdge, edgeCol, [0, 0, 0], undefined, undefined, { metal: 0.55, rough: 0.16 });
      if (rank >= 2) {
        // Двойная секира
        S(plate('axehead', head, 0.05, 0.016), [0, 0, 0], [0, Math.PI, 0]);
        C(axEdge, edgeCol, [0, 0, 0], [0, Math.PI, 0], undefined, { metal: 0.55, rough: 0.16 });
        for (const z of [-0.027, 0.027]) E(tube('axerune', [[0.12, 0.7, 0], [0.2, 0.66, 0], [0.27, 0.68, 0], [0.3, 0.76, 0]], 0.008, 0.008, 4, 12), glowCol, [0, 0, z], undefined, undefined, 1.2);
      } else if (rank >= 1) {
        // Клевец на обухе
        S(plate('axespike', [[-0.03, 0.66], [-0.2, 0.71], [-0.03, 0.78]], 0.04, 0.012), [0, 0, 0]);
      }
      // Обух-втулка с заклёпками
      D(block(0.11, 0.2, 0.08, 0.012), [0, 0.72, 0]);
      for (const y of [0.66, 0.78]) for (const z of [-1, 1]) T(G.sphere(0.014, 6, 4), [0.04, y, z * 0.042]);
      T(G.cone(0.035, 0.12, 6), [0, 0.88, 0]);
      if (rank >= 3) add(halo(glowCol, 0.176, [0.25, 0.72, 0], out, 0.14));
      break;
    }
    case 'hammer': {
      Wd(lathe('hamhaft', [[0.04, -0.2], [0.046, -0.1], [0.044, 0.5], [0.04, 0.72]], 10), [0, 0, 0]);
      grip(-0.12, 0.14, 0.048);
      T(lathe('hamcap', [[0, -0.27], [0.045, -0.26], [0.06, -0.22], [0.05, -0.19], [0.04, -0.19]], 10), [0, 0, 0]);
      // Боёк: брус с фаской, ударные площадки, бандажи и заклёпки
      D(block(0.4, 0.24, 0.24, 0.03), [0, 0.82, 0]);
      for (const s of [-1, 1]) {
        S(lathe('hamface', [[0, 0], [0.14, 0], [0.15, 0.02], [0.13, 0.07], [0, 0.075]], 16), [s * 0.2, 0.82, 0], [0, 0, -s * Math.PI / 2]);
        T(G.box(0.03, 0.26, 0.26), [s * 0.12, 0.82, 0]);
        for (const y of [-1, 1]) for (const z of [-1, 1]) T(G.sphere(0.013, 6, 4), [s * 0.12, 0.82 + y * 0.09, z * 0.132]);
      }
      if (rank >= 1) S(G.cone(0.055, 0.2, 8), [0, 1.03, 0]);
      if (rank >= 2) for (const z of [-1, 1]) E(G.torus(0.06, 0.008, Math.PI * 2, 4, 16), glowCol, [0, 0.82, z * 0.123], undefined, undefined, 1.3);
      if (rank >= 3) {
        for (const s of [-1, 1]) add(gem(0x7ae0ff, 0.05, [s * 0.29, 0.82, 0], out));
        add(halo(0x7ae0ff, 0.24, [0, 0.82, 0], out, 0.14));
      }
      break;
    }
    case 'staff': {
      // Узловатое древко из живого дерева
      const shaft: [number, number, number][] = rank === 0
        ? [[0, -0.22, 0], [0.025, 0.1, 0.01], [-0.02, 0.4, -0.015], [0.03, 0.7, 0.012], [-0.018, 1.0, -0.01], [0.012, 1.2, 0.006], [0, 1.28, 0]]
        : [[0, -0.2, 0], [0.01, 0.2, 0.005], [-0.008, 0.6, -0.006], [0.012, 1.0, 0.004], [0, 1.28, 0]];
      Wd(tube(rank === 0 ? 'staffgnarl' : 'staffshaft', shaft, 0.05, 0.034, 9, 30), [0, 0, 0]);
      // Свитые по древку корни-волокна
      if (rank === 0) for (const k of [0, 1]) Wd(tube(`staffvine${k}`, Array.from({ length: 9 }, (_, i) => { const y = 0.6 + i * 0.08; const a = i * 0.9 + k * Math.PI; return [Math.cos(a) * 0.045, y, Math.sin(a) * 0.045] as [number, number, number]; }), 0.016, 0.01, 5, 30), [0, 0, 0]);
      for (const y of [0.35, 0.8]) Wd(G.sphere(0.045, 8, 6), [0.01, y, 0], undefined, [1, 0.7, 1]);
      D(lathe('stafffoot', [[0, -0.32], [0.03, -0.3], [0.05, -0.22], [0.048, -0.18]], 10), [0, 0, 0]);
      if (rank > 0) for (let i = 0; i < 3; i++) T(G.torus(0.046, 0.012, Math.PI * 2, 5, 14), [0, 0.15 + i * 0.36, 0], [Math.PI / 2, 0, 0]);
      // Три ветви сплетаются в корону, держащую кристалл
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        Wd(tube(`staffbranch${i}`, [[c * 0.02, 1.22, s * 0.02], [c * 0.11, 1.34, s * 0.11], [c * 0.13, 1.48, s * 0.13], [c * 0.05, 1.6, s * 0.05]], 0.026, 0.01, 6, 16), [0, 0, 0]);
      }
      const cc = rank === 0 ? 0x7fd8ff : glowCol;
      // Простой посох держит голубой шар в узловатых ветвях, редкие и выше — гранёный кристалл
      const crystal = rank === 0
        ? new THREE.Mesh(G.sphere(0.12, 16, 12), toon(0xa8e8ff, { emissive: 0x4ab8f0, emissiveIntensity: 0.9, rough: 0.05, metal: 0.1 }))
        : new THREE.Mesh(gemGeo(0.1), toon(cc, { emissive: cc, emissiveIntensity: 1.1, rough: 0.1 }));
      crystal.position.y = 1.43;
      if (rank > 0) crystal.scale.set(0.75, 1.5, 0.75);
      out.glow.push(crystal);
      add(crystal);
      add(halo(cc, 0.192, [0, 1.43, 0], out, 0.14));
      // Подвески на шнурках
      for (const sx of [-1, 1]) {
        C(G.cyl(0.005, 0.005, 0.2, 3), 0x3a2414, [sx * 0.08, 1.17, 0]);
        T(G.cone(0.025, 0.06, 6), [sx * 0.08, 1.05, 0], [Math.PI, 0, 0]);
      }
      if (rank > 0) {
        const runeRing = new THREE.Mesh(G.torus(0.21, 0.012, Math.PI * 2, 4, 24), glow(glowCol, 0.7, false));
        runeRing.rotation.x = Math.PI / 2 - 0.3;
        runeRing.position.y = 1.43;
        runeRing.userData.anim = true;
        out.spin.push(runeRing);
        add(runeRing);
      }
      if (rank >= 2) {
        const orbit = new THREE.Group();
        orbit.userData.anim = true;
        const n = rank >= 3 ? 4 : 2;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          orbit.add(gem(glowCol, 0.035, [Math.cos(a) * 0.26, 0, Math.sin(a) * 0.26]));
        }
        orbit.position.y = 1.43;
        out.spin.push(orbit);
        add(orbit);
      }
      break;
    }
    case 'wand': {
      grip(-0.14, 0.12, 0.034);
      T(lathe('wandcap', [[0, -0.2], [0.03, -0.19], [0.04, -0.16], [0.036, -0.14]], 10), [0, 0, 0]);
      // Резная кость с кольцами и золотой филигранью
      C(lathe('wandbone', [[0.03, 0.12], [0.026, 0.25], [0.03, 0.3], [0.022, 0.42], [0.026, 0.48], [0.018, 0.6], [0.022, 0.64]], 10), 0xe8dcc0, [0, 0, 0], undefined, undefined, { rough: 0.5 });
      T(wrap(0.03, 0.14, 0.6, 3, 0.006), [0, 0, 0]);
      for (const y of [0.3, 0.48]) T(G.torus(0.031, 0.007, Math.PI * 2, 4, 12), [0, y, 0], [Math.PI / 2, 0, 0]);
      const sc = rank === 0 ? 0xffe14a : glowCol;
      const star = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const c = new THREE.Mesh(G.cone(0.032, 0.1, 4), toon(sc, { emissive: sc, emissiveIntensity: 0.9 }));
        c.position.set(Math.sin(a) * 0.05, Math.cos(a) * 0.05, 0);
        c.rotation.z = -a;
        star.add(c);
      }
      star.add(new THREE.Mesh(G.ico(0.035, 1), toon(0xffffff, { emissive: sc, emissiveIntensity: 1 })));
      star.position.y = 0.7;
      star.rotation.x = Math.PI / 2;
      star.userData.anim = true;
      star.userData.spinAxis = 'z';
      out.spin.push(star);
      add(star);
      add(halo(sc, 0.104, [0, 0.7, 0], out, 0.14));
      break;
    }
    case 'orb': {
      grip(-0.12, 0.14, 0.04);
      T(lathe('orbbase', [[0.04, 0.14], [0.06, 0.18], [0.05, 0.22], [0.035, 0.26]], 12), [0, 0, 0]);
      // Когти-держатели, обхватывающие сферу
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const c = Math.cos(a);
        const s = Math.sin(a);
        T(tube(`orbclaw${i}`, [[c * 0.03, 0.25, s * 0.03], [c * 0.14, 0.32, s * 0.14], [c * 0.16, 0.43, s * 0.16], [c * 0.09, 0.53, s * 0.09]], 0.018, 0.006, 6, 14), [0, 0, 0]);
      }
      const oc = rank === 0 ? 0x9ad8ff : glowCol;
      const orb = new THREE.Mesh(G.sphere(0.14, 20, 14), toon(oc, { emissive: oc, emissiveIntensity: 0.6, transparent: true, opacity: 0.8, rough: 0.05 }));
      orb.position.y = 0.42;
      out.glow.push(orb);
      add(orb);
      add(E(G.ico(0.06, 1), 0xffffff, [0, 0.42, 0], undefined, undefined, 1.4));
      add(halo(oc, 0.208, [0, 0.42, 0], out, 0.14));
      const rings = new THREE.Group();
      rings.userData.anim = true;
      for (let i = 0; i <= Math.min(2, rank); i++) {
        const ring = new THREE.Mesh(G.torus(0.21 + i * 0.04, 0.008, Math.PI * 2, 4, 32), toon(GOLD, { metal: 0.95, rough: 0.3 }));
        ring.rotation.set(Math.PI / 2 + i * 0.7, i * 0.9, 0);
        rings.add(ring);
      }
      rings.position.y = 0.42;
      out.spin.push(rings);
      add(rings);
      break;
    }
    case 'bow':
    case 'recurve': {
      const rec = tpl === 'recurve';
      const H = rec ? 0.5 : 0.6;
      const limbCol = rank === 0 ? WOOD : rank === 1 ? 0x6a4428 : rank >= 4 ? 0x5a1418 : 0x3a2a24;
      const lg = new THREE.Group();
      // Плечо лука: толстое у рукояти, тонкое к концам; у рогатого — загнутые концы
      const pts: [number, number, number][] = [];
      for (let i = 0; i <= 10; i++) {
        const y = -H + (i / 10) * 2 * H;
        const k = Math.abs(y) / H;
        let x = 0.12 * (1 - k * k);
        if (rec && k > 0.75) x -= (k - 0.75) * 0.5;
        pts.push([x, y, 0]);
      }
      const half = (s: number): [number, number, number][] => pts.filter((p) => p[1] * s >= -0.001).sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]));
      for (const s of [-1, 1]) {
        const m = part(tube(`bowlimb|${rec}|${s}`, half(s), 0.034, 0.013, 8, 20, 0.6), limbCol, { outline: false, map: rank <= 1 ? woodTex() : undefined, rough: rank <= 1 ? 0.75 : 0.4, metal: rank >= 2 ? 0.5 : 0 });
        lg.add(m);
        // Накладки-наконечники и тетивные выемки
        const tip = half(s)[half(s).length - 1];
        lg.add(part(G.cone(0.018, 0.07, 6), rank >= 1 ? trim : 0xe8dcc0, { pos: [tip[0], tip[1] + s * 0.02, 0], rot: [s > 0 ? 0 : Math.PI, 0, 0], outline: false, metal: rank >= 1 ? 0.9 : 0 }));
        if (rank >= 2) lg.add(part(plate('bowfin', [[0, 0], [0.09, 0.04], [0.02, 0.16]], 0.016, 0.005), steelCol, { pos: [0.08, s * H * 0.55, 0], rot: [s < 0 ? Math.PI : 0, 0, 0], outline: false, metal: 0.9, rough: 0.25 }));
      }
      const tipX = pts[0][0];
      const str = new THREE.Mesh(G.cyl(0.005, 0.005, H * 2 + 0.02, 4), rank >= 3 ? glow(rank >= 4 ? 0xff6a5a : 0xfff0a0, 1, false) : toon(0xf5f0e0));
      str.position.x = tipX;
      // Тетиву натягивает рука лучника (heroes.ts): не склеиваем и помечаем концы
      str.name = 'bowstring';
      str.userData.noBake = true;
      str.userData.tips = [tipX, H];
      lg.add(str);
      // Рукоять: кожа с обмоткой, полочка для стрелы, латунные кольца
      lg.add(part(G.cyl(0.042, 0.042, 0.22, 10), leather, { pos: [0.12, 0, 0], outline: false, rough: 0.85 }));
      const wr = part(wrap(0.044, -0.1, 0.1, 6, 0.008), 0x2a1a10, { pos: [0.12, 0, 0], outline: false });
      lg.add(wr);
      for (const y of [-0.11, 0.11]) lg.add(part(G.torus(0.044, 0.01, Math.PI * 2, 4, 12), trim, { pos: [0.12, y, 0], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.9 }));
      lg.add(part(G.box(0.04, 0.025, 0.03), 0xe8dcc0, { pos: [0.165, 0.12, 0], outline: false }));
      if (rank >= 1) lg.add(gem(glowCol, 0.03, [0.165, 0, 0], out));
      if (rank >= 3) lg.add(halo(glowCol, 0.144, [0.12, 0, 0], out, 0.14));
      lg.rotation.set(Math.PI / 2, Math.PI / 2, 0);
      add(lg);
      break;
    }
    case 'crossbow': {
      // Ложа в профиль [вперёд, вверх]: рука обхватывает узкую шейку в начале координат,
      // приклад уходит назад вдоль предплечья, цевьё — вперёд к дуге
      const stock: Pt[] = [[-0.44, 0.03], [-0.1, 0.035], [0.08, 0.04], [0.6, 0.04], [0.6, -0.03], [0.1, -0.045], [0.04, -0.035], [-0.1, -0.035], [-0.2, -0.07], [-0.41, -0.14], [-0.45, -0.12]];
      Wd(plate('xbowstock2', stock, 0.07, 0.014), [0, 0, 0], [0, -Math.PI / 2, 0]);
      // Затыльник приклада и направляющая с замком
      D(G.box(0.074, 0.15, 0.02), [0, -0.05, -0.44], [0.25, 0, 0]);
      D(G.box(0.03, 0.03, 0.56), [0, 0.05, 0.31]);
      T(G.box(0.05, 0.02, 0.06), [0, 0.06, 0.07]);
      // Дуга: сужающиеся плечи из стали у переднего конца ложи
      const prod: [number, number, number][] = [];
      for (let i = 0; i <= 8; i++) {
        const x = -0.36 + (i / 8) * 0.72;
        prod.push([x, 0, 0.6 - 0.12 * (x / 0.36) ** 2]);
      }
      S(tube('xbowprod', prod, 0.022, 0.022, 7, 20, 0.6), [0, 0.02, 0]);
      T(G.box(0.09, 0.07, 0.05), [0, 0.02, 0.59]);
      for (const s of [-1, 1]) T(G.sphere(0.02, 6, 4), [s * 0.36, 0.02, 0.48]);
      // Тетива взведена: от концов дуги к замку
      for (const s of [-1, 1]) C(tube(`xbowstr${s}`, [[s * 0.355, 0.05, 0.48], [0, 0.065, 0.08]], 0.004, 0.004, 3, 1), 0xf5f0e0, [0, 0, 0]);
      // Заряженный болт с оперением
      C(G.cyl(0.011, 0.011, 0.5, 5), 0xc9a36a, [0, 0.085, 0.34], [Math.PI / 2, 0, 0]);
      S(G.cone(0.025, 0.07, 4), [0, 0.085, 0.62], [Math.PI / 2, 0, 0]);
      for (const a of [0, Math.PI / 2]) C(G.box(0.002, 0.05, 0.08), rank >= 2 ? glowCol : 0xe94b3c, [0, 0.085, 0.14], [0, 0, a]);
      // Стремя впереди, длинный спусковой рычаг под шейкой — под пальцами
      D(G.torus(0.065, 0.012, Math.PI * 2, 4, 14), [0, 0.02, 0.68], [Math.PI / 2, 0, 0]);
      D(G.box(0.014, 0.012, 0.2), [0, -0.055, -0.04], [-0.2, 0, 0]);
      // У редких — ворот на прикладе, прицельная трубка и камень в ложе
      if (rank >= 1) for (const s of [-1, 1]) T(G.cyl(0.025, 0.025, 0.04, 10), [s * 0.06, -0.02, -0.3], [0, 0, Math.PI / 2]);
      if (rank >= 2) {
        D(G.cyl(0.018, 0.018, 0.14, 10), [0, 0.12, 0.3], [Math.PI / 2, 0, 0]);
        for (const z of [0.25, 0.35]) D(G.box(0.012, 0.03, 0.012), [0, 0.1, z]);
        add(gem(glowCol, 0.028, [0.036, -0.06, -0.3], out));
      }
      if (rank >= 3) add(halo(glowCol, 0.16, [0, 0, 0.3], out, 0.14));
      break;
    }
    case 'glaives': {
      // Боевая глефа охотника: рукоять посередине, длинный клинок вверх и серп-крюк вниз
      grip(-0.12, 0.12, 0.034);
      const ec = rank >= 1 ? glowCol : 0x5dff8a;
      const gl: Pt[] = [[-0.03, 0.12], [0.05, 0.13], [0.1, 0.3], [0.12, 0.55], [0.1, 0.78], [0.04, 0.98], [0.02, 0.78], [0.02, 0.5], [-0.02, 0.32], [-0.12, 0.26], [-0.26, 0.12], [-0.3, -0.06], [-0.22, -0.2], [-0.2, -0.04], [-0.12, 0.08]];
      S(plate('glaive', gl, 0.03, 0.01), [0, 0.02, 0]);
      // Кромки скверны светятся по обеим сторонам
      for (const z of [-0.016, 0.016]) {
        E(tube('glaiveedge', [[0.085, 0.32, 0], [0.105, 0.57, 0], [0.085, 0.8, 0], [0.035, 0.97, 0]], 0.009, 0.004, 4, 16), ec, [0, 0.02, z], undefined, undefined, 1.1);
        E(tube('glaivehook', [[-0.12, 0.25, 0], [-0.24, 0.13, 0], [-0.28, -0.04, 0], [-0.21, -0.16, 0]], 0.009, 0.004, 4, 16), ec, [0, 0.02, z], undefined, undefined, 1.1);
      }
      D(lathe('glaivebot', [[0, -0.32], [0.03, -0.24], [0.034, -0.14]], 8), [0, 0, 0]);
      T(G.box(0.16, 0.04, 0.06), [0, 0.13, 0]);
      if (rank >= 2) add(gem(glowCol, 0.04, [0, 0.13, 0.04], out));
      if (rank >= 3) add(halo(glowCol, 0.16, [0, 0.5, 0], out, 0.14));
      break;
    }
    case 'daggers': {
      const len = 0.42 + rank * 0.04;
      grip(-0.1, 0.08, 0.032);
      pommel(-0.14, 0.045);
      // Гарда, загнутая к клинку
      T(tube('dagguard', [[-0.11, 0.16, 0], [-0.07, 0.11, 0], [0, 0.1, 0], [0.07, 0.11, 0], [0.11, 0.16, 0]], 0.016, 0.016, 6, 14), [0, 0, 0]);
      edged(len, 0.085, 0.026, { taper: 0.65, tip: 0.12, leaf: 0.08 }, 0.12);
      fuller(0.15, len * 0.55, 0.016, 0.026);
      runes(0.18, 0.12 + len * 0.6, 2 + rank, 0.0135, 0.018);
      if (rank >= 3) add(halo(glowCol, 0.104, [0, 0.12 + len * 0.6, 0], out, 0.14));
      break;
    }
    case 'warblades': {
      grip(-0.11, 0.1, 0.036);
      pommel(-0.15, 0.05);
      T(plate('wbguard', [[-0.14, 0], [0.14, 0], [0.16, 0.04], [0.06, 0.06], [-0.06, 0.06], [-0.16, 0.04]], 0.06, 0.01), [0, 0.1, 0]);
      // Тесак-сабля: изогнутый клинок с зубцами на обухе
      edged(Math.round((0.85 + rank * 0.05) * 100) / 100, 0.13, 0.03, { taper: 0.95, curve: 0.18, tip: 0.2, leaf: 0.12 }, 0.16);
      for (let i = 0; i < 3; i++) {
        const y = 0.36 + i * 0.16;
        const x = -0.06 + 0.18 * ((y - 0.16) / 0.9) ** 2;
        S(plate('wbtooth', [[0, 0], [-0.06, 0.04], [0, 0.06]], 0.022, 0.006), [x - 0.005, y, 0]);
      }
      runes(0.3, 0.75, 2 + rank, 0.016);
      if (rank >= 2) add(gem(glowCol, 0.04, [0, 0.13, 0.04], out));
      if (rank >= 3) add(halo(glowCol, 0.16, [0.08, 0.6, 0], out, 0.14));
      break;
    }
    case 'tome': {
      const cover = [0x2a5a60, 0x2a3f7a, 0x4a2a7a, 0x8a6020, 0x5a0c14][rank];
      const rc = rank === 0 ? 0x7af0ff : glowCol;
      const book = new THREE.Group();
      const bp = (geo: THREE.BufferGeometry, col: number, pos: V3, o: { metal?: number; rough?: number; rot?: V3 } = {}) => book.add(part(geo, col, { pos, rot: o.rot, outline: false, metal: o.metal, rough: o.rough }));
      // Обложки с фаской, корешок с бинтами, блок страниц
      for (const z of [-0.06, 0.06]) bp(block(0.36, 0.46, 0.03, 0.008), cover, [0, 0, z], { rough: 0.7 });
      bp(G.box(0.33, 0.43, 0.09), 0xf0e6cc, [0.012, 0, 0], { rough: 0.9 });
      for (let i = 0; i < 6; i++) bp(G.box(0.004, 0.42, 0.088), 0xd8ccb0, [0.18, 0, 0], { rot: [0, 0, 0] });
      bp(G.cyl(0.065, 0.065, 0.46, 12), cover, [-0.18, 0, 0], { rough: 0.7 });
      for (const y of [-0.15, 0, 0.15]) bp(G.torus(0.066, 0.01, Math.PI * 2, 4, 14), trim, [-0.18, y, 0], { rot: [Math.PI / 2, 0, 0], metal: 0.9 });
      // Уголки, застёжка, тиснёный медальон
      for (const x of [-1, 1]) for (const y of [-1, 1]) bp(plate('tomecorner', [[0, 0], [0.07, 0], [0, 0.07]], 0.012, 0.003), trim, [x * 0.17 - (x > 0 ? 0 : 0), y * 0.22, 0.078], { rot: [0, 0, x > 0 ? (y > 0 ? Math.PI : Math.PI / 2) : y > 0 ? -Math.PI / 2 : 0], metal: 0.9, rough: 0.3 });
      bp(G.box(0.1, 0.06, 0.15), 0x3a2414, [0.17, 0, 0], { rough: 0.8 });
      bp(G.box(0.03, 0.07, 0.16), trim, [0.2, 0, 0], { metal: 0.9 });
      bp(G.torus(0.09, 0.012, Math.PI * 2, 6, 20), trim, [0, 0, 0.08], { metal: 0.9 });
      const rune = new THREE.Mesh(G.torus(0.06, 0.01, Math.PI * 2, 4, 16), toon(rc, { emissive: rc, emissiveIntensity: 1 }));
      rune.position.z = 0.082;
      book.add(rune);
      const eye = new THREE.Mesh(G.ico(0.035, 1), toon(rc, { emissive: rc, emissiveIntensity: 1.2 }));
      eye.position.z = 0.085;
      book.add(eye);
      out.glow.push(eye);
      book.add(halo(rc, 0.22, [0, 0, 0.1], out, rank >= 2 ? 0.3 : 0.18));
      book.position.set(0, 0.12, 0.08);
      book.rotation.set(-0.3, 0.3, 0);
      add(book);
      if (rank >= 1) {
        const orbit = new THREE.Group();
        orbit.userData.anim = true;
        for (let i = 0; i < 1 + rank; i++) {
          const a = (i / (1 + rank)) * Math.PI * 2;
          const pg = new THREE.Mesh(G.box(0.08, 0.1, 0.004), glow(rc, 0.7, false));
          pg.position.set(Math.cos(a) * 0.32, Math.sin(a * 2) * 0.05, Math.sin(a) * 0.32);
          pg.rotation.y = -a;
          orbit.add(pg);
        }
        orbit.position.set(0, 0.12, 0.08);
        out.spin.push(orbit);
        add(orbit);
      }
      break;
    }
    case 'totemstaff': {
      Wd(tube('totshaft', [[0, -0.25, 0], [0.012, 0.3, 0], [-0.01, 0.75, 0.006], [0, 1.05, 0]], 0.048, 0.04, 8, 20), [0, 0, 0]);
      grip(-0.05, 0.15, 0.05);
      const faces = [0xd9a441, 0x2ab8c8, 0xc9343a];
      // Резные лики тотема: глаза, клювы, раскраска
      for (let i = 0; i < 2; i++) {
        const y = 1.12 + i * 0.21;
        Wd(lathe(`totface${i}`, [[0.09, -0.1], [0.115, -0.07], [0.11, 0.07], [0.095, 0.1]], 10), [0, y, 0], undefined, undefined, i === 0 ? 0x8a5a2b : 0x6a4428);
        for (const x of [-0.04, 0.04]) {
          C(G.sphere(0.022, 8, 6), 0xf0e6cc, [x, y + 0.03, 0.1], undefined, [1, 0.8, 0.5]);
          C(G.sphere(0.011, 6, 4), 0x1a1210, [x, y + 0.03, 0.112]);
        }
        C(G.cone(0.025, 0.07, 4), faces[i], [0, y - 0.01, 0.12], [Math.PI / 2, 0, 0]);
        C(G.box(0.17, 0.018, 0.02), faces[(i + 1) % 3], [0, y - 0.065, 0.085], undefined, undefined, { rough: 0.6 });
      }
      // Рогатый череп на вершине
      C(headShape('skull'), 0xefe4cc, [0, 1.58, 0.02], undefined, [0.3, 0.3, 0.3], { rough: 0.6 });
      const ec = rank === 0 ? 0x7af0ff : glowCol;
      for (const x of [-0.042, 0.042]) {
        const e = E(G.sphere(0.022, 6, 4), ec, [x, 1.595, 0.12], undefined, undefined, 1.3);
        out.glow.push(e);
      }
      for (const s of [-1, 1]) C(tube(`tothorn${s}`, [[s * 0.1, 1.64, 0], [s * 0.2, 1.7, -0.02], [s * 0.25, 1.82, -0.05], [s * 0.22, 1.92, -0.04]], 0.03, 0.006, 6, 14), 0xe8dcc0, [0, 0, 0], undefined, undefined, { rough: 0.5 });
      // Перья с очином и опахалом на шнурках
      const fc = [0xe94b3c, 0xf4f0e8, 0x2ab8c8];
      for (let i = 0; i < 2 + rank; i++) {
        const a = (i / (2 + rank)) * Math.PI * 2;
        const x = Math.cos(a) * 0.13;
        const z = Math.sin(a) * 0.13;
        C(G.cyl(0.004, 0.004, 0.16, 3), 0x3a2414, [x, 0.99, z]);
        C(plate('feather', [[0, 0], [0.025, 0.04], [0.03, 0.12], [0.012, 0.2], [0, 0.22], [-0.012, 0.2], [-0.03, 0.12], [-0.025, 0.04]], 0.006, 0.002), fc[i % 3], [x, 0.7, z], [0, -a, 0.1]);
      }
      add(halo(ec, 0.192, [0, 1.58, 0], out, 0.14));
      if (rank >= 2) add(gem(glowCol, 0.045, [0, 1.12, 0.13], out));
      break;
    }
    case 'bell': {
      grip(-0.12, 0.2, 0.036);
      T(lathe('bellknob', [[0, -0.2], [0.04, -0.18], [0.05, -0.14], [0.038, -0.12]], 10), [0, 0, 0]);
      T(lathe('bellneck', [[0.036, 0.2], [0.05, 0.26], [0.03, 0.33], [0.05, 0.36]], 10), [0, 0, 0]);
      // Колокол настоящей формы: плечо, юбка, раструб с губой
      const bc = rank === 0 ? 0xc9a24a : rank >= 4 ? 0x8a2a1a : METAL[r];
      const bell = part(lathe('bellbody', [[0.0, 0.0], [0.07, 0.0], [0.09, -0.04], [0.1, -0.12], [0.13, -0.2], [0.2, -0.26], [0.21, -0.28], [0.19, -0.285], [0.17, -0.25]], 24), bc, { pos: [0, 0.66, 0], outline: false, metal: 0.9, rough: 0.3, side: THREE.DoubleSide });
      add(bell);
      for (const y of [0.56, 0.47]) T(G.torus(y > 0.5 ? 0.105 : 0.15, 0.008, Math.PI * 2, 4, 20), [0, y, 0], [Math.PI / 2, 0, 0]);
      const tc = rank === 0 ? 0x7af0ff : glowCol;
      const tongue = E(G.sphere(0.045, 10, 8), tc, [0, 0.42, 0], undefined, undefined, 1.2);
      out.glow.push(tongue);
      C(G.cyl(0.006, 0.006, 0.2, 3), 0x3a2a1a, [0, 0.53, 0]);
      for (const s of [-1, 1]) C(plate('ribbon', [[0, 0], [0.035, 0], [0.04, -0.3], [0.02, -0.26], [0, -0.32]], 0.004, 0.001), s < 0 ? 0xe94b3c : 0x2ab8c8, [s * 0.05, 0.36, 0.04], [0, 0, s * 0.2]);
      add(halo(tc, 0.192, [0, 0.5, 0], out, 0.14));
      if (rank >= 2) add(gem(glowCol, 0.035, [0, 0.58, 0.11], out));
      break;
    }
    case 'claws': {
      // Кожаный наруч со стёганым краем, ремнями на пряжках и заклёпками; выгнутый щиток на тыльной стороне
      // кисти, из него в стальных гнёздах растут три изогнутых когтя вдоль пальцев
      L(lathe('clawbrace2', [[0.098, -0.17], [0.108, -0.155], [0.112, -0.12], [0.116, -0.03], [0.11, 0.0], [0.1, 0.02]], 16), [0, 0, 0]);
      L(G.torus(0.104, 0.012, Math.PI * 2, 5, 18), [0, -0.165, 0], [Math.PI / 2, 0, 0], undefined, 0x2a1a10);
      for (const y of [-0.125, -0.06]) {
        L(G.torus(0.118, 0.011, Math.PI * 2, 4, 18), [0, y, 0], [Math.PI / 2, 0, 0], [1, 1, 0.7], 0x2a1a10);
        T(G.box(0.03, 0.03, 0.012), [0.112, y, 0.03], [0, 1.25, 0]);
        T(G.box(0.006, 0.026, 0.016), [0.118, y, 0.032], [0, 1.25, 0]);
      }
      for (let i = 0; i < 6; i++) {
        const a = -1.1 + i * 0.44;
        T(G.sphere(0.009, 5, 4), [Math.sin(a) * 0.117, -0.092, Math.cos(a) * 0.117]);
      }
      // Щиток: выгнутая пластина по тыльной стороне кисти с толщиной и гребнем посередине
      add(part(lathe('clawguard', [[0.086, -0.01], [0.1, -0.008], [0.106, 0.04], [0.1, 0.095], [0.086, 0.098], [0.092, 0.04]], 14, -0.95, 1.9), darkSteel, { outline: 0.006, metal: 0.85, rough: 0.35, map: metalTex() }));
      T(G.torus(0.104, 0.008, 1.9, 4, 14), [0, 0.0, 0], [Math.PI / 2, 0, Math.PI / 2 - 0.95], undefined);
      T(G.box(0.012, 0.1, 0.012), [0, 0.045, 0.106]);
      for (let i = -1; i <= 1; i++) {
        const len = 0.34 + rank * 0.04 - Math.abs(i) * 0.05;
        const cc = rank >= 2 ? steelCol : 0xe8e0d0;
        const x = i * 0.065;
        // Гнездо когтя: стальная муфта с ободком
        D(G.cyl(0.03, 0.036, 0.05, 8), [x, 0.085, 0.07], [0.1, 0, -i * 0.15]);
        T(G.torus(0.031, 0.006, Math.PI * 2, 4, 10), [x, 0.11, 0.072], [Math.PI / 2 + 0.1, 0, -i * 0.15]);
        add(part(tube(`claw|${len}`, [[0, 0, 0], [0, len * 0.5, len * 0.08], [0, len * 0.85, len * 0.28], [0, len, len * 0.45]], 0.03, 0.004, 6, 16, 0.55), cc, { pos: [x, 0.09, 0.07], rot: [0.1, 0, -i * 0.15], outline: false, metal: rank >= 2 ? 0.9 : 0, rough: rank >= 2 ? 0.25 : 0.45 }));
      }
      if (rank >= 2) add(gem(glowCol, 0.035, [0, 0.05, 0.1], out));
      if (rank >= 3) add(halo(glowCol, 0.144, [0, 0.25, 0.08], out, 0.14));
      break;
    }
    case 'knuckles': {
      // Кастет с отверстиями под пальцы и вбитыми клыками
      const holes: Pt[][] = [];
      for (let i = 0; i < 4; i++) {
        const cx = (i - 1.5) * 0.052;
        const h: Pt[] = [];
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          h.push([cx + Math.cos(a) * 0.019, 0.035 + Math.sin(a) * 0.019]);
        }
        holes.push(h);
      }
      T(plate('knuck', [[-0.12, 0.0], [0.12, 0.0], [0.125, 0.07], [0.09, 0.085], [-0.09, 0.085], [-0.125, 0.07]], 0.05, 0.01, holes), [0, 0, 0.03]);
      T(plate('knuckgrip', [[-0.08, -0.08], [0.08, -0.08], [0.1, 0], [-0.1, 0]], 0.04, 0.01), [0, 0, 0.0]);
      for (let i = 0; i < 4; i++) C(tube(`fang${i % 2}`, [[0, 0, 0], [0, 0.07 + (i % 2) * 0.03, 0.01], [0, 0.13 + (i % 2) * 0.04, 0.04]], 0.022, 0.003, 6, 10), 0xf4ecd8, [(i - 1.5) * 0.052, 0.08, 0.04], undefined, undefined, { rough: 0.4 });
      L(G.cyl(0.1, 0.1, 0.12, 12), [0, -0.12, 0]);
      if (rank >= 2) add(gem(glowCol, 0.035, [0, 0.04, 0.065], out));
      if (rank >= 3) add(halo(glowCol, 0.128, [0, 0.16, 0.04], out, 0.14));
      break;
    }
    case 'sickles': {
      grip(-0.11, 0.1, 0.03);
      D(lathe('sickfer', [[0.032, 0.1], [0.04, 0.13], [0.034, 0.17]], 10), [0, 0, 0]);
      // Серп-полумесяц: профиль с внутренней заточкой
      const sk: Pt[] = [];
      for (let i = 0; i <= 12; i++) {
        const a = -0.2 + (i / 12) * Math.PI * 1.05;
        sk.push([0.13 + Math.cos(a) * 0.22, 0.16 + Math.sin(a) * 0.26]);
      }
      for (let i = 12; i >= 0; i--) {
        const a = -0.2 + (i / 12) * Math.PI * 1.05;
        const rr = 0.17 - 0.05 * Math.sin((i / 12) * Math.PI);
        sk.push([0.13 + Math.cos(a) * rr, 0.16 + Math.sin(a) * (rr + 0.04)]);
      }
      S(plate('sickle', sk, 0.024, 0.008), [0, 0, 0]);
      if (rank >= 1) for (const z of [-0.012, 0.012]) E(tube('sickedge', sk.slice(14, 25).map(([x, y]) => [x, y, 0] as [number, number, number]), 0.006, 0.006, 4, 20), rank >= 2 ? glowCol : 0xffffff, [0, 0, z], undefined, undefined, rank >= 2 ? 1.1 : 0.3);
      if (rank >= 3) add(halo(glowCol, 0.16, [0.12, 0.32, 0], out, 0.14));
      break;
    }
    case 'blunderbuss':
    case 'handcannon':
    case 'runerifle': {
      // Огнестрел гнома: приклад назад (-y), ствол вперёд (+y)
      const cannon = tpl === 'handcannon';
      const rifle = tpl === 'runerifle';
      const len = rifle ? 0.95 : cannon ? 0.55 : 0.75;
      const brass = rank >= 2 ? GOLD : 0xc8a24a;
      const B = (geo: THREE.BufferGeometry, pos: V3, rot?: V3) => C(geo, brass, pos, rot, undefined, { metal: 0.95, rough: 0.3 });
      // Ложа и приклад: профиль с фаской
      const stock: Pt[] = [[-0.05, -0.42], [0.06, -0.4], [0.05, -0.05], [0.035, len * 0.7], [-0.03, len * 0.7], [-0.04, 0.0], [-0.09, -0.2], [-0.1, -0.38]];
      Wd(plate(`gunstock|${len}`, stock, 0.085, 0.014), [0, 0, -0.03], [0, -Math.PI / 2, 0]);
      B(block(0.09, 0.03, 0.12, 0.006), [0, -0.41, -0.04]);
      // Ствол: токарный профиль с утолщениями и дулом
      const br = cannon ? 0.085 : 0.048;
      const prof: Pt[] = rifle
        ? [[br * 1.25, 0], [br * 1.1, 0.06], [br, len * 0.5], [br * 0.95, len - 0.04], [br * 1.15, len - 0.02], [br * 1.1, len], [br * 0.55, len]]
        : cannon
          ? [[br * 1.3, 0], [br * 1.35, 0.08], [br * 1.1, 0.12], [br, len * 0.6], [br * 1.05, len - 0.08], [br * 1.35, len - 0.04], [br * 1.3, len], [br * 0.7, len]]
          : [[br * 1.2, 0], [br, 0.08], [br * 0.95, len * 0.6], [br * 1.3, len * 0.85], [br * 2.2, len], [br * 1.8, len], [br * 1.1, len * 0.9]];
      const barrel = part(lathe(`barrel|${tpl}`, prof, rifle ? 8 : 18), rank >= 1 ? steelCol : 0x6a6e76, { pos: [0, 0.02, 0.05], outline: false, metal: 0.9, rough: 0.35, side: THREE.DoubleSide });
      add(barrel);
      for (const f of rifle ? [0.25, 0.5, 0.75] : [0.3, 0.6]) B(G.torus(br * 1.08, 0.012, Math.PI * 2, 4, 16), [0, 0.02 + len * f, 0.05], [Math.PI / 2, 0, 0]);
      // Замок: курок, полка, спусковая скоба, шомпол
      D(block(0.03, 0.12, 0.07, 0.005), [0.045, 0.02, 0.01]);
      D(plate('hammer', [[0, 0], [0.02, 0], [0.03, 0.06], [0.05, 0.08], [0.03, 0.09], [0.005, 0.05]], 0.015, 0.004), [0.05, -0.02, 0.05], [0, Math.PI / 2, 0]);
      D(G.torus(0.035, 0.008, Math.PI * 1.3, 4, 12), [0, -0.06, -0.075], [0, Math.PI / 2, Math.PI * 0.85]);
      D(G.box(0.01, 0.05, 0.012), [0, -0.05, -0.06], [0.3, 0, 0]);
      C(G.cyl(0.008, 0.008, len * 0.8, 5), 0x8a6a4a, [0, len * 0.4, -0.01]);
      if (rifle) {
        for (let i = 0; i < 3; i++) {
          const rc = rank === 0 ? 0x7ae0ff : glowCol;
          const rr = E(G.box(0.05, 0.025, 0.012), rc, [0, len * (0.3 + i * 0.2), 0.05 + br + 0.005], undefined, undefined, 1);
          out.glow.push(rr);
        }
        D(G.cyl(0.022, 0.022, 0.2, 10), [0, len * 0.35, 0.05 + br + 0.03]);
        B(G.cyl(0.024, 0.024, 0.02, 10), [0, len * 0.35 + 0.1, 0.05 + br + 0.03]);
      }
      if (cannon) B(G.sphere(0.06, 10, 8), [0, -0.02, 0.05]);
      if (rank >= 2) add(gem(glowCol, 0.035, [0.05, -0.15, -0.03], out));
      if (rank >= 3) add(halo(glowCol, 0.16, [0, len * 0.9, 0.05], out, 0.14));
      break;
    }
    case 'spear': {
      // Копьё: ясеневое древко с подтоком, кожаная обмотка у хвата, перо с ребром жёсткости и крыльями
      Wd(lathe('spshaft', [[0.026, -0.78], [0.032, -0.6], [0.036, 0.0], [0.034, 0.6], [0.028, 0.98]], 10), [0, 0, 0], undefined, undefined, rank >= 4 ? 0x3a1618 : rank >= 3 ? 0x6a2a1c : WOOD);
      grip(-0.16, 0.16, 0.041);
      D(lathe('spbutt', [[0, -0.95], [0.018, -0.88], [0.034, -0.78], [0.032, -0.7]], 10), [0, 0, 0]);
      const hl = 0.34 + rank * 0.04;
      if (rank === 0) {
        // Обожжённый кол с кремнёвым наконечником на жилах
        C(plate('spflint', [[0, 0.3], [0.05, 0.17], [0.06, 0.06], [0.03, 0], [-0.035, 0.0], [-0.055, 0.08], [-0.045, 0.19]], 0.04, 0.014), 0x6a6c74, [0, 0.96, 0], undefined, undefined, { rough: 0.4 });
        L(wrap(0.036, 0.88, 1.0, 5, 0.011), [0, 0, 0], undefined, undefined, 0xb89a68);
      } else {
        D(lathe('spsock', [[0.03, 0.84], [0.042, 0.9], [0.038, 1.0], [0.046, 1.04], [0.03, 1.08]], 12), [0, 0, 0]);
        edged(hl, 0.15 + rank * 0.012, 0.036, { taper: 0.62, leaf: 0.55, tip: 0.18 }, 1.04);
        T(tube(`spridge${rank}`, [[0, 1.02, 0], [0, 1.04 + hl * 0.8, 0]], 0.02, 0.006, 6, 4), [0, 0, 0]);
        // Крылья-упоры
        for (const s of [-1, 1]) T(plate(`spwing${rank >= 3}`, rank >= 3 ? [[0, 0], [0.09, 0.03], [0.17, 0.16], [0.1, 0.1], [0.05, 0.11], [0, 0.07]] : [[0, 0], [0.09, 0.015], [0.11, 0.05], [0.05, 0.05], [0, 0.07]], 0.024, 0.008), [s * 0.02, 0.94, 0], [0, s < 0 ? Math.PI : 0, 0]);
        // Цветной хвост под пером
        const tc = rank === 1 ? 0x2f5c9a : rank === 2 ? 0x5a2f94 : rank === 3 ? 0xf4ecd8 : 0xc02a1a;
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; C(plate('sptassel', [[-0.02, 0], [0.02, 0], [0.026, -0.12], [0, -0.22], [-0.024, -0.12]], 0.008, 0.002), tc, [Math.cos(a) * 0.036, 0.9, Math.sin(a) * 0.036], [Math.sin(a) * 0.25, -a, -Math.cos(a) * 0.25], undefined, { rough: 0.85 }); }
        runes(1.12, 1.04 + hl * 0.62, 2 + Math.min(2, rank), 0.0195, 0.022);
        if (rank >= 1) add(gem(glowCol, 0.026, [0, 0.96, 0.046], out));
        if (rank >= 3) for (const y of [0.34, 0.62]) T(G.torus(0.04, 0.012, Math.PI * 2, 5, 14), [0, y, 0], [Math.PI / 2, 0, 0]);
      }
      break;
    }
    case 'flail': {
      // Кистень: рукоять, цепь и шипастый шар. Цепь с шаром — маятник (userData.swing, качает heroes.ts)
      Wd(lathe('flhaft', [[0.034, -0.2], [0.042, -0.1], [0.04, 0.3], [0.036, 0.52]], 10), [0, 0, 0], undefined, undefined, rank >= 4 ? 0x3a1618 : WOOD);
      grip(-0.14, 0.14, 0.044);
      T(lathe('flcap', [[0, -0.27], [0.036, -0.26], [0.052, -0.22], [0.044, -0.18]], 10), [0, 0, 0]);
      D(lathe('fltop', [[0.04, 0.44], [0.05, 0.48], [0.05, 0.56], [0.03, 0.6], [0, 0.61]], 10), [0, 0, 0]);
      T(G.torus(0.028, 0.01, Math.PI * 2, 5, 12), [0, 0.625, 0]);
      const sw = new THREE.Group();
      sw.userData.anim = true;
      sw.position.set(0, 0.64, 0);
      const cl = rank === 0 ? 3 : 5;
      for (let i = 0; i < cl; i++) sw.add(part(G.torus(0.024, 0.0085, Math.PI * 2, 5, 10), darkSteel, { pos: [0, -0.02 - i * 0.044, 0], rot: [0, i % 2 ? Math.PI / 2 : 0, 0], scale: [0.8, 1.25, 1], outline: false, metal: 0.85, rough: 0.35 }));
      const by = -0.03 - cl * 0.044;
      if (rank === 0) {
        // Било цепа: окованный деревянный брусок
        sw.add(part(lathe('flbar', [[0, -0.36], [0.04, -0.35], [0.052, -0.2], [0.045, 0], [0, 0.01]], 10), 0x7a5230, { pos: [0, by, 0], outline: false, map: woodTex() }));
        for (const y of [-0.06, -0.3]) sw.add(part(G.torus(0.05, 0.012, Math.PI * 2, 5, 14), darkSteel, { pos: [0, by + y, 0], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.8, rough: 0.4 }));
      } else {
        const R = 0.105 + rank * 0.008;
        const cy = by - R;
        sw.add(part(G.sphere(R, 16, 12), rank >= 4 ? 0x3a1414 : steelCol, { pos: [0, cy, 0], outline: false, metal: 0.75, rough: 0.35, map: metalTex() }));
        for (const ax of [0, Math.PI / 2]) sw.add(part(G.torus(R * 1.01, 0.013, Math.PI * 2, 5, 22), trim, { pos: [0, cy, 0], rot: [0, ax, 0], outline: false, metal: 0.85, rough: 0.3 }));
        // Шипы по вершинам икосаэдра
        const ph = (1 + Math.sqrt(5)) / 2;
        for (const [x, y, z] of [[0, 1, ph], [0, 1, -ph], [0, -1, ph], [0, -1, -ph], [1, ph, 0], [1, -ph, 0], [-1, ph, 0], [-1, -ph, 0], [ph, 0, 1], [ph, 0, -1], [-ph, 0, 1], [-ph, 0, -1]] as V3[]) {
          const n = new THREE.Vector3(x, y, z).normalize();
          const L0 = 0.07 + rank * 0.012;
          const m = part(G.cone(0.026, L0, 6), rank >= 4 ? 0xff7a3a : rank >= 3 ? trim : edgeCol, { outline: false, metal: 0.6, rough: 0.25 });
          m.position.copy(n).multiplyScalar(R + L0 * 0.42).add(new THREE.Vector3(0, cy, 0));
          m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
          sw.add(m);
        }
        if (rank >= 2) { const c = new THREE.Mesh(G.torus(R * 1.02, 0.007, Math.PI * 2, 4, 22), toon(glowCol, { emissive: glowCol, emissiveIntensity: 1.1 })); c.position.y = cy; c.rotation.x = Math.PI / 2; sw.add(c); }
      }
      add(sw);
      w.userData.swing = sw;
      w.userData.swingLen = 0.34;
      break;
    }
    case 'spellblade': {
      // Клинок чародея: витая гарда-полумесяц, у редких и выше клинок — парящие осколки кристалла
      grip(-0.13, 0.11, 0.032);
      pommel(-0.17, 0.048);
      T(tube('sbguard', [[-0.17, 0.26, 0], [-0.19, 0.17, 0], [-0.12, 0.11, 0], [0, 0.1, 0], [0.12, 0.11, 0], [0.19, 0.17, 0], [0.17, 0.26, 0]], 0.02, 0.008, 7, 30), [0, 0, 0]);
      T(block(0.07, 0.07, 0.06, 0.012), [0, 0.13, 0]);
      const cc = [0x8fc8ff, 0x2a9ae8, 0x7a3ae0, 0xf0a81c, 0xe0341c][rank];
      if (rank === 0) {
        edged(0.72, 0.085, 0.024, { taper: 0.7, tip: 0.14 }, 0.16);
        for (let i = 0; i < 3; i++) C(plate('sbrune', [[-0.014, 0], [0, 0.022], [0.014, 0], [0, -0.022]], 0.03, 0.002), 0x5a9ad0, [0, 0.32 + i * 0.13, 0]);
      } else {
        const n = 4 + Math.min(2, rank - 1);
        let y = 0.18;
        for (let i = 0; i < n; i++) {
          const h = i === n - 1 ? 0.32 : 0.15 + (i % 2) * 0.03;
          const hw = 0.062 * (1 - i / (n * 1.7)) + 0.012 * rank * 0.4;
          const sh = i === n - 1 ? [[-hw, 0.02], [0, -0.02], [hw, 0.02], [hw * 0.8, h * 0.5], [0, h], [-hw * 0.8, h * 0.5]] : [[-hw, 0.03], [0, -0.01], [hw, 0.045], [hw * 0.92, h], [0, h + 0.035], [-hw * 0.95, h - 0.012]];
          const m = part(plate(`sbshard${i}|${n}|${rank}`, sh as Pt[], 0.034, 0.014), cc, { pos: [0, y, 0], outline: false, metal: 0.2, rough: 0.08 });
          (m.material as THREE.MeshStandardMaterial) = toon(cc, { emissive: cc, emissiveIntensity: 0.28, rough: 0.1, metal: 0.35 }) as THREE.MeshStandardMaterial;
          add(m);
          y += h + 0.022;
        }
        C(G.cyl(0.006, 0.004, y - 0.3, 5), 0xffffff, [0, 0.16 + (y - 0.3) / 2, 0]);
        out.glow.push(w.children[w.children.length - 2]);
        if (rank >= 2) {
          const ob = new THREE.Group();
          ob.userData.anim = true;
          for (let i = 0; i < rank; i++) { const a = (i / rank) * Math.PI * 2; ob.add(part(G.ico(0.024, 0), trim, { pos: [Math.cos(a) * 0.15, (i - 1) * 0.06, Math.sin(a) * 0.15], outline: false, metal: 0.8, rough: 0.2 })); }
          ob.position.y = 0.5;
          out.spin.push(ob);
          add(ob);
        }
      }
      break;
    }
    case 'astrolabe': {
      // Астролябия: лимб с делениями, вращающиеся кольца-орбиты и планеты вокруг светящегося солнца
      grip(-0.14, 0.12, 0.036);
      T(lathe('asneck', [[0.034, 0.12], [0.055, 0.16], [0.03, 0.2], [0.04, 0.24]], 12), [0, 0, 0]);
      const R = 0.215 + rank * 0.012;
      const cy = 0.26 + R;
      T(G.torus(R, 0.024, Math.PI * 2, 8, 40), [0, cy, 0], undefined, [1, 1, 0.7]);
      C(G.torus(R * 0.9, 0.009, Math.PI * 2, 5, 40), 0x3a2a18, [0, cy, 0], undefined, undefined, { metal: 0.5, rough: 0.5 });
      for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; const big = i % 6 === 0; T(G.box(0.008, big ? 0.05 : 0.026, 0.02), [Math.sin(a) * R * 0.95, cy + Math.cos(a) * R * 0.95, 0.008], [0, 0, -a]); }
      for (const a of [0, Math.PI / 2, -Math.PI / 2]) T(plate('asfleur', [[0, 0.09], [0.022, 0.05], [0.05, 0.055], [0.026, 0.02], [0.03, 0], [-0.03, 0], [-0.026, 0.02], [-0.05, 0.055], [-0.022, 0.05]], 0.02, 0.006), [Math.sin(a) * R * 1.06, cy + Math.cos(a) * R * 1.06, 0], [0, 0, -a]);
      const sc = rank === 0 ? 0xffd070 : glowCol;
      const sun = E(G.ico(0.055 + rank * 0.004, 1), sc, [0, cy, 0], undefined, undefined, 1.1);
      out.glow.push(sun);
      for (let k = 0; k <= Math.min(2, rank); k++) {
        const o = new THREE.Group();
        o.userData.anim = true;
        const rr = R * (0.8 - k * 0.2);
        o.add(part(G.torus(rr, 0.009, Math.PI * 2, 5, 32), k % 2 ? 0xd8dee4 : trim, { rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.9, rough: 0.25 }));
        o.add(part(G.sphere(0.028 - k * 0.004, 10, 8), [0x5a9ad0, 0xc86a3a, 0x8a5ac8][k], { pos: [rr, 0, 0], outline: false, rough: 0.4 }));
        o.add(part(G.sphere(0.017, 8, 6), 0xf0e8d0, { pos: [-rr * 0.7, 0, rr * 0.7], outline: false, rough: 0.4 }));
        o.position.y = cy;
        o.rotation.set(0.5 + k * 0.9, 0, 0.3 - k * 0.7);
        out.spin.push(o);
        add(o);
      }
      // Стрелка-алидада
      T(plate('asalid', [[-0.012, -0.18], [0.012, -0.18], [0.014, 0.12], [0.03, 0.12], [0, 0.19], [-0.03, 0.12], [-0.014, 0.12]], 0.01, 0.003), [0, cy, 0.03], [0, 0, 0.7]);
      break;
    }
    case 'harpbow': {
      // Лук-арфа: глубокая рама с завитками на концах; внутри — ряд коротких струн
      const H = 0.6;
      const limbCol = [WOOD, 0x8a5a30, 0x4a5a8a, 0xf0e4c8, 0x5a1418][rank];
      const lg = new THREE.Group();
      const X = (k: number) => 0.13 + 0.05 * Math.sin(k * Math.PI) - 0.13 * k * k;
      for (const s of [-1, 1]) {
        const outer: V3[] = [];
        for (let i = 0; i <= 8; i++) { const k = i / 8; outer.push([X(k), s * k * H, 0]); }
        // Завиток на конце плеча
        const curl: V3[] = [];
        for (let i = 0; i <= 8; i++) { const a = (i / 8) * 4.4; const r = 0.085 - i * 0.0072; curl.push([0.085 + Math.cos(Math.PI + a) * r, s * (H - 0.004 + Math.sin(a) * r), 0]); }
        const LM = { outline: false as const, map: rank <= 1 ? woodTex() : undefined, rough: rank <= 1 ? 0.7 : 0.35, metal: rank >= 2 ? 0.45 : 0 };
        lg.add(part(tube(`hblimb${s}`, outer, 0.038, 0.02, 9, 24, 0.62), limbCol, LM));
        lg.add(part(tube(`hbcurl${s}`, curl, 0.02, 0.009, 7, 22, 0.7), limbCol, LM));
        // Внутренняя дуга-резонатор и струны арфы между дугами
        const inner: V3[] = [[0.12, s * 0.1, 0], [0.045, s * 0.2, 0], [0.012, s * 0.34, 0], [0.04, s * 0.5, 0]];
        lg.add(part(tube(`hbinner${s}`, inner, 0.016, 0.009, 6, 18), trim, { outline: false, metal: 0.85, rough: 0.3 }));
        const c = new THREE.CatmullRomCurve3(inner.map((v) => new THREE.Vector3(...v)));
        for (let i = 1; i <= 5; i++) {
          const p = c.getPointAt(i / 5.6);
          const k = Math.abs(p.y) / H;
          const len = X(k) - p.x;
          lg.add(part(G.cyl(0.003, 0.003, len, 3), rank >= 2 ? glowCol : 0xf0e6cc, { pos: [p.x + len / 2, p.y, 0], rot: [0, 0, Math.PI / 2], outline: false, metal: 0.4, rough: 0.2 }));
        }
        if (rank >= 2) for (let i = 0; i < 3; i++) lg.add(part(plate('hbleaf', [[0, 0], [0.03, 0.03], [0.026, 0.09], [0, 0.13], [-0.02, 0.07]], 0.012, 0.004), rank >= 4 ? 0xff7a3a : trim, { pos: [X(0.3 + i * 0.22) + 0.02, s * (0.3 + i * 0.22) * H, 0], rot: [0, 0, s > 0 ? -0.9 : -Math.PI + 0.9], outline: false, metal: 0.85, rough: 0.3 }));
      }
      const str = new THREE.Mesh(G.cyl(0.005, 0.005, H * 2 + 0.02, 4), rank >= 3 ? glow(rank >= 4 ? 0xff6a5a : 0xfff0a0, 1, false) : toon(0xf5f0e0));
      str.name = 'bowstring';
      str.userData.noBake = true;
      str.userData.tips = [0, H];
      lg.add(str);
      lg.add(part(G.cyl(0.042, 0.042, 0.22, 10), leather, { pos: [0.13, 0, 0], outline: false, rough: 0.85 }));
      lg.add(part(wrap(0.044, -0.1, 0.1, 6, 0.008), 0x2a1a10, { pos: [0.13, 0, 0], outline: false }));
      for (const y of [-0.11, 0.11]) lg.add(part(G.torus(0.044, 0.01, Math.PI * 2, 4, 12), trim, { pos: [0.13, y, 0], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.9 }));
      if (rank >= 1) lg.add(gem(glowCol, 0.032, [0.178, 0, 0], out));
      lg.rotation.set(Math.PI / 2, Math.PI / 2, 0);
      add(lg);
      break;
    }
    case 'repeater': {
      // Многозарядный арбалет: короткая ложа, две дуги одна над другой, короб с болтами и рычаг взвода
      Wd(plate('repstock', [[-0.38, 0.03], [-0.1, 0.04], [0.5, 0.045], [0.5, -0.05], [0.2, -0.06], [0.1, -0.05], [0.04, -0.035], [-0.1, -0.035], [-0.2, -0.08], [-0.36, -0.15], [-0.4, -0.12]], 0.085, 0.016), [0, 0, 0], [0, -Math.PI / 2, 0], undefined, rank >= 4 ? 0x3a1618 : WOOD);
      D(G.box(0.088, 0.16, 0.02), [0, -0.055, -0.385], [0.25, 0, 0]);
      for (const [y, z, w0] of [[0.02, 0.5, 0.32], [0.075, 0.44, 0.26]] as const) {
        const prod: V3[] = [];
        for (let i = 0; i <= 8; i++) { const x = -w0 + (i / 8) * 2 * w0; prod.push([x, 0, z - 0.13 * (x / w0) ** 2]); }
        S(tube(`repprod${w0}`, prod, 0.02, 0.02, 7, 20, 0.6), [0, y, 0]);
        for (const s of [-1, 1]) {
          T(G.sphere(0.02, 6, 4), [s * w0, y, z - 0.13]);
          C(tube(`repstr${s}${w0}`, [[s * w0, y + 0.02, z - 0.13], [0, y + 0.03, 0.1]], 0.004, 0.004, 3, 1), 0xf5f0e0, [0, 0, 0]);
        }
      }
      T(G.box(0.1, 0.12, 0.05), [0, 0.04, 0.485]);
      // Короб с болтами: видны ряды древков и наконечников
      const bx = rank >= 2 ? darkSteel : 0x5a3a22;
      C(block(0.1, 0.17, 0.3, 0.012), bx, [0, 0.175, 0.2], undefined, undefined, rank >= 2 ? { metal: 0.85, rough: 0.35 } : { rough: 0.7 });
      for (const y of [0.115, 0.235]) T(G.box(0.108, 0.018, 0.31), [0, y, 0.2]);
      for (let i = 0; i < 3; i++) S(G.cone(0.02, 0.07, 4), [0, 0.13 + i * 0.045, 0.375], [Math.PI / 2, 0, 0]);
      // Рычаг взвода сверху назад
      const lever = part(tube('replever', [[0, 0.24, 0.12], [0, 0.31, 0.0], [0, 0.29, -0.14], [0, 0.24, -0.2]], 0.016, 0.02, 6, 14), darkSteel, { outline: false, metal: 0.85, rough: 0.35 });
      add(lever);
      T(G.sphere(0.028, 8, 6), [0, 0.235, -0.21]);
      D(G.box(0.014, 0.012, 0.18), [0, -0.055, -0.04], [-0.2, 0, 0]);
      if (rank >= 1) for (const s of [-1, 1]) T(plate('repwing', [[0, 0], [0.12, 0.02], [0.2, 0.09], [0.08, 0.06], [0, 0.05]], 0.012, 0.004), [s * 0.05, 0.02, 0.3], [0, s > 0 ? -0.5 : Math.PI + 0.5, 0]);
      if (rank >= 2) { add(gem(glowCol, 0.032, [0.056, 0.175, 0.2], out)); add(gem(glowCol, 0.032, [-0.056, 0.175, 0.2], out)); }
      if (rank >= 3) for (const s of [-1, 1]) E(G.box(0.006, 0.012, 0.26), glowCol, [s * 0.054, 0.205, 0.2], undefined, undefined, 1.2);
      break;
    }
    case 'chakrams': {
      // Метательный круг: хват у нижней дуги, острая кромка, у эпических и выше — серпы-лепестки по краю
      const R = 0.24 + rank * 0.012;
      const cy = R * 0.94;
      const N = 36;
      const ringPts = (r: number): Pt[] => Array.from({ length: N }, (_, i) => { const a = (i / N) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r] as Pt; });
      if (rank === 0) {
        C(plate('chstone', ringPts(R), 0.05, 0.016, [ringPts(R * 0.62)]), 0x8d8a84, [0, cy, 0], undefined, undefined, { rough: 0.95 });
        L(wrap(0.034, -0.06, 0.06, 5, 0.012), [0, 0.03, 0], [0, 0, Math.PI / 2]);
      } else {
        C(plate(`chedge${rank}`, ringPts(R), 0.012, 0.005, [ringPts(R * 0.8)]), edgeCol, [0, cy, 0], undefined, undefined, { metal: 0.55, rough: 0.15 });
        S(plate(`chring${rank}`, ringPts(R * 0.93), 0.034, 0.012, [ringPts(R * 0.72)]), [0, cy, 0]);
        T(G.torus(R * 0.74, 0.011, Math.PI * 2, 5, 40), [0, cy, 0]);
        const n = rank >= 3 ? 8 : 6;
        if (rank >= 2) for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + 0.4;
          if (Math.sin(a) < -0.85) continue;
          S(plate('chfang', [[-0.045, -0.01], [0.05, -0.01], [0.07, 0.04], [0.11, 0.09], [0.03, 0.07], [-0.02, 0.035]], 0.02, 0.007), [Math.cos(a) * R * 0.93, cy + Math.sin(a) * R * 0.93, 0], [0, 0, a - Math.PI / 2]);
        }
        for (const z of [-0.019, 0.019]) E(G.torus(R * 0.83, 0.006, Math.PI * 2, 4, 40), rank >= 2 ? glowCol : 0x5dff8a, [0, cy, z], undefined, undefined, 1.1);
        // Перекладина-рукоять внизу кольца
        L(lathe('chgrip', [[0.026, -0.1], [0.033, -0.05], [0.033, 0.05], [0.026, 0.1]], 10), [0, 0.02, 0], [0, 0, Math.PI / 2]);
        L(wrap(0.034, -0.085, 0.085, 6, 0.008), [0, 0.02, 0], [0, 0, Math.PI / 2], undefined, 0x2a1a10);
        if (rank >= 3) {
          // Солнце-звезда в центре, вращается
          const st = new THREE.Group();
          st.userData.anim = true;
          st.userData.spinAxis = 'z';
          const star: Pt[] = Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; const r = i % 2 ? 0.045 : 0.12; return [Math.sin(a) * r, Math.cos(a) * r] as Pt; });
          st.add(part(plate('chstar', star, 0.014, 0.004), trim, { outline: false, metal: 0.9, rough: 0.25 }));
          st.position.y = cy + 0.03;
          out.spin.push(st);
          add(st);
          add(gem(glowCol, 0.036, [0, cy + 0.03, 0.014], out));
        }
      }
      break;
    }
    case 'katars': {
      // Катар: поперечный хват в кулаке, стойки вдоль предплечья, широкий клинок продолжает кисть
      L(G.cyl(0.024, 0.024, 0.13, 10), [0, 0.02, 0], [0, 0, Math.PI / 2]);
      for (const y of [-0.004, 0.044]) L(G.cyl(0.013, 0.013, 0.13, 8), [0, y, 0.0], [0, 0, Math.PI / 2], undefined, 0x2a1a10);
      for (const s of [-1, 1]) D(tube(`katbar${s}`, [[s * 0.075, -0.24, 0.01], [s * 0.078, -0.05, 0.0], [s * 0.076, 0.1, 0]], 0.014, 0.018, 6, 12, 0.6), [0, 0, 0]);
      T(plate('katguard', [[-0.12, 0.0], [0.12, 0.0], [0.15, 0.05], [0.08, 0.07], [-0.08, 0.07], [-0.15, 0.05]], 0.05, 0.012), [0, 0.08, 0]);
      const len = 0.44 + rank * 0.05;
      edged(len, 0.16 + rank * 0.008, 0.034, { taper: 0.42, tip: 0.13 }, 0.14);
      fuller(0.16, len * 0.5, 0.022, 0.034);
      if (rank >= 2) for (const s of [-1, 1]) {
        // Боковые лезвия расходятся трезубцем
        S(plate(`katside${rank >= 3}`, rank >= 3 ? [[0, 0], [0.05, 0.02], [0.15, 0.17], [0.13, 0.32], [0.075, 0.16], [0, 0.06]] : [[0, 0], [0.05, 0.02], [0.12, 0.13], [0.1, 0.22], [0.055, 0.12], [0, 0.05]], 0.022, 0.008), [s * 0.08, 0.12, 0], [0, s < 0 ? Math.PI : 0, 0]);
      }
      runes(0.2, 0.14 + len * 0.6, 2 + Math.min(2, rank), 0.0185, 0.022);
      if (rank >= 1) add(gem(rank === 1 ? 0x5dff8a : glowCol, 0.03, [0, 0.115, 0.03], out));
      break;
    }
    case 'lantern': {
      // Посох-крюк с фонарём душ: фонарь висит и качается (userData.swing)
      Wd(tube('lanshaft', [[0, -0.28, 0], [0.012, 0.2, 0.004], [-0.01, 0.7, -0.006], [0.0, 1.12, 0], [0.02, 1.36, 0], [0.1, 1.54, 0], [0.23, 1.56, 0], [0.3, 1.46, 0], [0.28, 1.37, 0]], 0.044, 0.016, 9, 40), [0, 0, 0], undefined, undefined, [WOOD, 0x5a3a26, 0x3a2a4a, 0xe8dcc0, 0x2a1216][rank]);
      grip(-0.05, 0.15, 0.048);
      D(lathe('lanfoot', [[0, -0.38], [0.026, -0.34], [0.046, -0.26], [0.044, -0.2]], 10), [0, 0, 0]);
      for (const y of [0.5, 1.0, 1.24]) T(G.torus(0.044 - (y - 0.5) * 0.012, 0.011, Math.PI * 2, 5, 14), [y > 1.1 ? 0.012 : -0.004, y, 0], [Math.PI / 2, 0, 0]);
      if (rank >= 1) for (const [x, y, r0] of [[0.05, 1.5, 0.7], [0.15, 1.58, 0.1], [0.02, 1.38, 1.2]] as const) T(plate('lanleaf', [[0, 0], [0.022, 0.03], [0.016, 0.08], [0, 0.11], [-0.016, 0.08], [-0.022, 0.03]], 0.01, 0.003), [x, y, 0], [0, 0, r0]);
      const lc = [0xffb850, 0x7af0ff, 0xb87aff, 0xffe08a, 0xff4a2a][rank];
      const sw = new THREE.Group();
      sw.userData.anim = true;
      sw.position.set(0.28, 1.36, 0);
      const fr = rank === 0 ? 0x3a3634 : rank >= 4 ? 0x2a1014 : trim;
      const FM = { outline: false as const, metal: 0.85, rough: 0.35 };
      for (let i = 0; i < 2; i++) sw.add(part(G.torus(0.02, 0.007, Math.PI * 2, 4, 10), fr, { pos: [0, -0.015 - i * 0.036, 0], rot: [0, i ? Math.PI / 2 : 0, 0], ...FM }));
      sw.add(part(lathe('lantop', [[0.13, -0.165], [0.125, -0.15], [0.06, -0.1], [0.03, -0.075], [0.012, -0.065]], 6), fr, { ...FM }));
      sw.add(part(lathe('lanbot', [[0.05, -0.43], [0.1, -0.41], [0.115, -0.385], [0.105, -0.37]], 6), fr, { ...FM }));
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; sw.add(part(G.cyl(0.008, 0.008, 0.22, 4), fr, { pos: [Math.cos(a) * 0.106, -0.27, Math.sin(a) * 0.106], ...FM })); }
      const fl = new THREE.Mesh(lathe('lanflame', [[0, -0.085], [0.05, -0.05], [0.062, -0.01], [0.04, 0.05], [0.012, 0.1], [0, 0.115]], 12), toon(lc, { emissive: lc, emissiveIntensity: 1.2 }));
      fl.position.y = -0.28;
      sw.add(fl);
      out.glow.push(fl);
      // Лик духа в пламени
      for (const s of [-1, 1]) sw.add(part(G.sphere(0.012, 6, 4), 0x1a1020, { pos: [s * 0.02, -0.265, 0.054], scale: [1, 1.5, 0.6], outline: false }));
      if (rank >= 2) sw.add(part(G.cone(0.03, 0.1, 6), fr, { pos: [0, -0.48, 0], rot: [Math.PI, 0, 0], ...FM }));
      add(sw);
      w.userData.swing = sw;
      w.userData.swingLen = 0.32;
      break;
    }
    case 'drum': {
      // Шаманский бубен: обечайка, натянутая кожа с росписью, перья и бубенцы. Колотушка — 'drumstick' в другой руке
      const R = 0.27 + rank * 0.012;
      const cy = 0.1;
      const g = new THREE.Group();
      const P = (geo: THREE.BufferGeometry, col: number, pos: V3, rot?: V3, o: { metal?: number; rough?: number; map?: THREE.Texture } = {}) => g.add(part(geo, col, { pos, rot, outline: false, ...o }));
      const skin = [0xe0cda4, 0xe8dcc0, 0xc8b8d8, 0xfff0d0, 0x8a2a22][rank];
      const paint = [0x7a4a2a, 0x2a6a9a, 0x6a2ab0, 0xc08a1a, 0x1a080a][rank];
      P(G.cyl(R, R, 0.1, 28), [0x9a7a54, 0x7a4a2a, 0x3a2a4a, 0x8a5a20, 0x2a1014][rank], [0, 0, 0], [Math.PI / 2, 0, 0], { map: woodTex(), rough: 0.7 });
      P(lathe(`drskin${rank}`, [[R * 1.01, -0.025], [R * 1.0, 0], [R * 0.9, 0.012], [0, 0.016]], 28), skin, [0, 0, 0.045], [Math.PI / 2, 0, 0], { rough: 0.85 });
      for (const z of [-0.05, 0.045]) P(G.torus(R * 1.015, 0.013, Math.PI * 2, 5, 34), rank >= 2 ? trim : 0x4a2e1a, [0, 0, z], undefined, rank >= 2 ? { metal: 0.85, rough: 0.3 } : {});
      // Роспись: солнце-спираль, зверь-звезда по кругу, точки
      P(G.torus(0.07, 0.009, Math.PI * 2, 4, 24), paint, [0, 0, 0.06]);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; P(plate('drray', [[-0.012, 0], [0.012, 0], [0, 0.06]], 0.006, 0.001), paint, [Math.sin(a) * 0.085, Math.cos(a) * 0.085, 0.06], [0, 0, -a]); }
      for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; P(G.sphere(0.01, 5, 4), i % 2 ? paint : 0xc84a2a, [Math.sin(a) * R * 0.82, Math.cos(a) * R * 0.82, 0.058]); }
      const rc = rank === 0 ? 0x7af0ff : glowCol;
      const core = new THREE.Mesh(G.sphere(0.03, 10, 8), toon(rc, { emissive: rc, emissiveIntensity: 1.1 }));
      core.position.z = 0.062;
      core.scale.z = 0.5;
      g.add(core);
      out.glow.push(core);
      // Перья и бубенцы по нижнему краю
      const fc = [0xe94b3c, 0xf4f0e8, 0x2ab8c8];
      for (let i = 0; i < 3 + Math.min(2, rank); i++) {
        const a = Math.PI + (i - (2 + Math.min(2, rank)) / 2) * 0.38;
        const [x, y] = [Math.sin(a) * R * 1.03, Math.cos(a) * R * 1.03];
        P(plate('feather', [[0, 0], [0.025, 0.04], [0.03, 0.12], [0.012, 0.2], [0, 0.22], [-0.012, 0.2], [-0.03, 0.12], [-0.025, 0.04]], 0.006, 0.002), rank >= 4 ? [0x1a0a0c, 0xc02a1a][i % 2] : fc[i % 3], [x, y - 0.02, 0.0], [0, 0, Math.PI - (a - Math.PI) * 0.6]);
        P(G.sphere(0.018, 8, 6), trim, [x * 0.98, y - 0.01, 0.05], undefined, { metal: 0.85, rough: 0.25 });
      }
      if (rank >= 3) for (const s of [-1, 1]) P(tube(`drhorn${s}`, [[s * R * 0.7, R * 0.75, 0], [s * R * 1.1, R * 1.05, 0], [s * R * 1.05, R * 1.55, 0.02]], 0.032, 0.005, 7, 14), rank >= 4 ? 0x1a0a0c : 0xe8dcc0, [0, 0, 0], undefined, { rough: 0.5 });
      g.position.set(0, cy, 0.03);
      add(g);
      // Крестовина-ручка с обратной стороны
      L(G.cyl(0.022, 0.022, R * 1.9, 8), [0, cy, -0.035], [0, 0, 0]);
      L(G.cyl(0.018, 0.018, R * 1.9, 8), [0, cy, -0.035], [0, 0, Math.PI / 2]);
      break;
    }
    case 'drumstick': {
      // Колотушка бубна: гнутая ручка и меховая голова
      Wd(tube('dsk', [[0, -0.12, 0], [0.01, 0.1, 0], [0, 0.3, 0.02]], 0.022, 0.018, 7, 12), [0, 0, 0]);
      L(wrap(0.024, -0.1, 0.04, 4, 0.007), [0, 0, 0]);
      C(G.sphere(0.062, 12, 9), rank >= 4 ? 0x8a1a1a : 0xd8c4a0, [0, 0.34, 0.02], undefined, [1, 1.25, 1], { rough: 0.95 });
      T(G.torus(0.034, 0.01, Math.PI * 2, 5, 12), [0, 0.275, 0.018], [Math.PI / 2, 0, 0]);
      break;
    }
    case 'gauntlets': {
      // Латная лапа: раструб до локтя, пластины на кисти, стальные пальцы с короткими когтями
      const st = rank === 0 ? 0x6a4a34 : rank >= 4 ? 0x4a1c1a : steelCol;
      const GM = rank === 0 ? { rough: 0.85 } : { metal: 0.8, rough: 0.32, map: metalTex() };
      const P = (geo: THREE.BufferGeometry, pos: V3, rot?: V3, scale?: V3) => add(part(geo, st, { pos, rot, scale, outline: false, side: THREE.DoubleSide, ...GM }));
      P(lathe('gacuff', [[0.128, -0.24], [0.118, -0.2], [0.1, -0.09], [0.104, -0.02], [0.112, 0.02]], 18), [0, 0, 0]);
      T(G.torus(0.128, 0.012, Math.PI * 2, 5, 22), [0, -0.238, 0], [Math.PI / 2, 0, 0]);
      for (const y of [-0.15, -0.06]) (rank === 0 ? L : T)(G.torus(0.106 + (y < -0.1 ? 0.008 : 0), 0.009, Math.PI * 2, 4, 20), [0, y, 0], [Math.PI / 2, 0, 0]);
      // Кулак-пластина и три ламы на тыльной стороне
      P(block(0.21, 0.13, 0.16, 0.03), [0, 0.07, 0.01]);
      for (let i = 0; i < 3; i++) P(lathe('galame', [[0.105, 0], [0.114, 0.022], [0.1, 0.05]], 12, -1.05, 2.1), [0, -0.01 + i * 0.045, 0.0], undefined, [1.05, 1, 1.05 - i * 0.05]);
      for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * 0.055;
        const cl = 0.13 + rank * 0.02 + (i === 1 || i === 2 ? 0.03 : 0);
        P(G.cyl(0.027, 0.03, 0.07, 8), [x, 0.15, 0.03], [0.25, 0, 0]);
        P(G.sphere(0.03, 8, 6), [x, 0.12, 0.05]);
        add(part(tube(`gaclaw${cl.toFixed(2)}`, [[0, 0, 0], [0, cl * 0.6, cl * 0.12], [0, cl, cl * 0.5]], 0.022, 0.003, 6, 12, 0.6), rank === 0 ? 0xe0d4b8 : edgeCol, { pos: [x, 0.18, 0.035], outline: false, metal: rank === 0 ? 0 : 0.6, rough: 0.25 }));
      }
      // Шипы на раструбе и эмаль
      if (rank >= 1) for (const a of [-0.6, 0, 0.6]) T(G.cone(0.02, 0.07 + rank * 0.012, 6), [Math.sin(a) * 0.12, -0.13, Math.cos(a) * 0.12], [Math.PI / 2 - 0.5, 0, 0].map((v, k) => (k === 1 ? 0 : k === 2 ? -Math.sin(a) * 0.9 : v)) as V3);
      if (rank >= 2) { add(gem(glowCol, 0.036, [0, 0.03, 0.118], out)); for (const s of [-1, 1]) E(tube(`gavein${s}`, [[s * 0.02, 0.0, 0.118], [s * 0.05, -0.05, 0.106], [s * 0.045, -0.13, 0.108], [s * 0.07, -0.2, 0.108]], 0.006, 0.004, 4, 12), glowCol, [0, 0, 0], undefined, undefined, 1); }
      break;
    }
    case 'boneclubs': {
      // Парные палицы: кость с суставом-навершием, обмотка; редкие — шипы, выше — резьба и бивни
      const bone = [0xd8ccb0, 0x8a6a48, 0xe0d4bc, 0xf4e2b0, 0x3a1a1c][rank];
      const BM = rank === 1 ? { map: woodTex(), rough: 0.75 } : { rough: 0.6 };
      const P = (geo: THREE.BufferGeometry, pos: V3, rot?: V3, scale?: V3) => add(part(geo, bone, { pos, rot, scale, outline: false, ...BM }));
      const H = 0.6 + rank * 0.03;
      P(lathe(`bcshaft${rank}`, [[0.03, -0.16], [0.036, 0.0], [0.036, H * 0.35], [0.05, H * 0.7], [0.085, H], [0.07, H + 0.08], [0, H + 0.1]], 12), [0, 0, 0]);
      if (rank === 0) for (const s of [-1, 1]) {
        P(G.sphere(0.058, 12, 9), [s * 0.066, H + 0.06, 0], undefined, [1, 0.9, 1]);
        P(G.sphere(0.034, 8, 6), [s * 0.03, -0.18, 0]);
      } else if (rank >= 2) {
        // Навершие — звериный череп мордой вперёд, с клыками
        P(G.sphere(0.115, 16, 12), [0, H + 0.1, -0.02], undefined, [0.95, 0.95, 1.1]);
        P(lathe('bcsnout', [[0.082, 0], [0.074, 0.06], [0.056, 0.12], [0.04, 0.15], [0, 0.155]], 12), [0, H + 0.075, 0.05], [Math.PI / 2, 0, 0], [1, 1, 0.8]);
        P(block(0.09, 0.035, 0.13, 0.012), [0, H - 0.005, 0.08], [0.16, 0, 0]);
        const eye = rank >= 4 ? 0xff5a2a : rank >= 3 ? 0xffc83a : 0xb87aff;
        for (const s of [-1, 1]) {
          C(G.sphere(0.034, 8, 6), 0x1a1214, [s * 0.056, H + 0.12, 0.072], undefined, [1, 0.85, 0.6]);
          E(G.sphere(0.014, 6, 5), eye, [s * 0.057, H + 0.12, 0.092], undefined, undefined, 1.2);
          C(G.cone(0.013, 0.06, 6), 0xfaf4e4, [s * 0.034, H + 0.012, 0.17], [Math.PI, 0, 0]);
          C(G.sphere(0.01, 5, 4), 0x1a1214, [s * 0.016, H + 0.095, 0.198]);
        }
      }
      grip(-0.12, 0.12, 0.04);
      const n = [0, 9, 6, 8, 9][rank];
      for (let i = 0; i < n; i++) {
        const a = i * 2.4;
        const y = H * 0.72 + ((i % 3) / 3) * 0.2;
        const m = part(G.cone(0.02 + rank * 0.002, 0.08 + rank * 0.015, 6), rank === 1 ? 0x9aa0a8 : rank >= 4 ? 0xff8a4a : rank === 3 ? trim : 0x5a5662, { outline: false, metal: rank === 2 ? 0.7 : 0.6, rough: 0.35 });
        const r = 0.085;
        m.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a), 0.25, Math.sin(a)).normalize());
        add(m);
      }
      if (rank >= 1) for (const y of [H * 0.6, H * 0.95]) T(G.torus(y > H * 0.8 ? 0.088 : 0.05, 0.013, Math.PI * 2, 5, 18), [0, y, 0], [Math.PI / 2, 0, 0]);
      if (rank === 0) L(wrap(0.045, H * 0.42, H * 0.6, 4, 0.01), [0, 0, 0], undefined, undefined, 0x8a6a42);
      runes(H * 0.3, H * 0.62, 3, 0.045, 0.02);
      if (rank >= 3) for (const s of [-1, 1]) add(part(tube(`bctusk${s}`, [[s * 0.08, H + 0.15, -0.03], [s * 0.18, H + 0.17, -0.04], [s * 0.23, H + 0.26, -0.01], [s * 0.19, H + 0.38, 0.05]], 0.036, 0.004, 7, 14), rank >= 4 ? 0x1a0a0c : 0xfaf2dc, { outline: false, rough: 0.35 }));
      break;
    }
    case 'multigun': {
      // Картечница: связка стволов, барабан с патронами, латунный котёл и рукоять-кривошип
      const brass = rank >= 2 ? GOLD : 0xc8a24a;
      const len = 0.62 + rank * 0.02;
      const n = rank === 0 ? 2 : rank === 1 ? 3 : rank === 2 ? 5 : 6;
      Wd(plate('mgstock', [[-0.07, -0.42], [0.07, -0.4], [0.06, -0.05], [0.045, 0.24], [-0.05, 0.24], [-0.05, 0.0], [-0.1, -0.2], [-0.12, -0.38]], 0.1, 0.016), [0, 0, -0.03], [0, -Math.PI / 2, 0]);
      C(block(0.105, 0.035, 0.13, 0.008), brass, [0, -0.41, -0.035], undefined, undefined, { metal: 0.9, rough: 0.3 });
      // Стволы на общем вале — своя группа: проворачиваются при выстреле
      const br = new THREE.Group();
      br.userData.anim = true;
      const rr = n === 2 ? 0.034 : 0.05;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + (n === 2 ? 0 : Math.PI / 2);
        br.add(part(lathe('mgbarrel', [[0.032, 0], [0.028, 0.05], [0.026, 0.5], [0.034, 0.56], [0.034, 0.6], [0.016, 0.6]], 12), rank >= 4 ? 0x4a2a2c : rank >= 3 ? 0xc89a4a : rank >= 1 ? steelCol : 0x6a6e76, { pos: [Math.cos(a) * rr, 0, Math.sin(a) * rr], scale: [1, len / 0.6, 1], outline: false, metal: 0.85, rough: 0.32, side: THREE.DoubleSide }));
        br.add(part(G.sphere(0.017, 8, 6), 0x0c0b0d, { pos: [Math.cos(a) * rr, len - 0.004, Math.sin(a) * rr], scale: [1, 0.4, 1], outline: false }));
      }
      for (const y of [0.16, len * 0.62, len - 0.05]) br.add(part(G.cyl(rr + 0.036, rr + 0.036, 0.024, 18), darkSteel, { pos: [0, y, 0], outline: false, metal: 0.85, rough: 0.35 }));
      br.position.set(0, 0.1, 0.055);
      add(br);
      w.userData.barrels = br;
      // Казённик, барабан магазина, курок
      D(lathe('mgbreech', [[0.05, -0.06], [0.1, -0.04], [0.112, 0.03], [0.108, 0.11], [0.09, 0.13]], 18), [0, 0, 0.055]);
      C(G.torus(0.112, 0.012, Math.PI * 2, 5, 22), brass, [0, 0.03, 0.055], [Math.PI / 2, 0, 0], undefined, { metal: 0.9, rough: 0.3 });
      if (rank >= 1) { C(G.cyl(0.085, 0.085, 0.1, 18), brass, [0, 0.04, 0.2], undefined, undefined, { metal: 0.9, rough: 0.32 }); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; C(G.sphere(0.014, 6, 4), 0x8a3a22, [Math.cos(a) * 0.06, 0.092, 0.2 + Math.sin(a) * 0.06], undefined, undefined, { metal: 0.6, rough: 0.35 }); } }
      D(G.torus(0.037, 0.009, Math.PI * 1.3, 4, 12), [0, -0.06, -0.075], [0, Math.PI / 2, Math.PI * 0.85]);
      // Кривошип сбоку
      D(tube('mgcrank', [[0.09, 0.02, 0.05], [0.15, 0.02, 0.05], [0.16, -0.06, 0.05]], 0.012, 0.012, 6, 10), [0, 0, 0]);
      C(G.sphere(0.026, 8, 6), brass, [0.17, -0.07, 0.05], undefined, undefined, { metal: 0.9, rough: 0.3 });
      if (rank >= 2) {
        // Паровой котёл с манометром и трубкой
        C(G.capsule(0.05, 0.13), brass, [-0.105, 0.0, 0.0], undefined, undefined, { metal: 0.9, rough: 0.28 });
        C(tube('mgpipe', [[-0.105, 0.11, 0.0], [-0.11, 0.2, 0.03], [-0.06, 0.27, 0.05]], 0.012, 0.012, 6, 12), 0xb8642a, [0, 0, 0], undefined, undefined, { metal: 0.85, rough: 0.3 });
        out.glow.push(E(G.sphere(0.02, 8, 6), glowCol, [-0.155, 0.01, 0.0], undefined, undefined, 1.2));
        add(gem(glowCol, 0.034, [0.055, -0.17, -0.03], out));
      }
      if (rank >= 4) for (const s of [-1, 1]) add(part(tube(`mgfang${s}`, [[s * 0.09, len + 0.0, 0.055], [s * 0.13, len + 0.08, 0.055], [s * 0.08, len + 0.17, 0.055]], 0.03, 0.004, 7, 12), 0xe8b08a, { outline: false, rough: 0.4 }));
      break;
    }
    case 'harpoon': {
      // Гарпунная пушка: труба, зазубренный гарпун в жерле, бухта троса и паровой клапан
      const brass = rank >= 2 ? GOLD : 0xc8a24a;
      Wd(plate('hpstock', [[-0.06, -0.44], [0.07, -0.42], [0.06, -0.05], [0.04, 0.34], [-0.045, 0.34], [-0.05, 0.0], [-0.1, -0.2], [-0.11, -0.4]], 0.09, 0.015), [0, 0, -0.03], [0, -Math.PI / 2, 0], undefined, rank >= 4 ? 0x3a1618 : WOOD);
      add(part(lathe('hptube', [[0.085, -0.06], [0.09, 0.0], [0.068, 0.05], [0.064, 0.42], [0.08, 0.46], [0.086, 0.52], [0.058, 0.53], [0.052, 0.4]], 18), rank >= 1 ? steelCol : 0x6a6e76, { pos: [0, 0.02, 0.055], outline: false, metal: 0.85, rough: 0.35, side: THREE.DoubleSide }));
      for (const y of [0.08, 0.26, 0.44]) C(G.torus(0.074, 0.013, Math.PI * 2, 5, 18), brass, [0, y, 0.055], [Math.PI / 2, 0, 0], undefined, { metal: 0.9, rough: 0.3 });
      // Сам гарпун: древко, острие с зубьями
      const hc = rank >= 4 ? 0xff8a5a : rank >= 3 ? trim : edgeCol;
      C(G.cyl(0.017, 0.017, 0.4, 8), 0x8a8e96, [0, 0.62, 0.055], undefined, undefined, { metal: 0.8, rough: 0.35 });
      C(plate(`hphead${rank >= 2}`, rank >= 2
        ? [[0, 0.34], [0.05, 0.2], [0.13, 0.06], [0.07, 0.08], [0.1, -0.03], [0.022, 0.03], [-0.022, 0.03], [-0.1, -0.03], [-0.07, 0.08], [-0.13, 0.06], [-0.05, 0.2]]
        : [[0, 0.28], [0.045, 0.15], [0.1, 0.02], [0.022, 0.07], [-0.022, 0.07], [-0.1, 0.02], [-0.045, 0.15]], 0.036, 0.013), hc, [0, 0.74, 0.055], undefined, undefined, { metal: 0.65, rough: 0.2 });
      // Бухта троса сбоку
      for (let i = 0; i < 4; i++) C(G.torus(0.075, 0.011, Math.PI * 2, 5, 20), i % 2 ? 0xc8a870 : 0xb08a54, [0.085 + i * 0.017, 0.02, 0.0], [0, Math.PI / 2, 0], undefined, { rough: 0.95 });
      D(G.cyl(0.035, 0.035, 0.1, 10), [0.11, 0.02, 0.0], [0, 0, Math.PI / 2]);
      C(tube('hprope', [[0.12, 0.09, 0.02], [0.14, 0.3, 0.06], [0.08, 0.5, 0.08], [0.02, 0.6, 0.07]], 0.01, 0.01, 5, 18), 0xc8a870, [0, 0, 0], undefined, undefined, { rough: 0.95 });
      D(G.torus(0.035, 0.009, Math.PI * 1.3, 4, 12), [0, -0.06, -0.075], [0, Math.PI / 2, Math.PI * 0.85]);
      if (rank >= 1) { C(G.sphere(0.05, 12, 9), brass, [-0.08, 0.0, 0.05], undefined, undefined, { metal: 0.9, rough: 0.3 }); C(G.cyl(0.032, 0.032, 0.012, 14), 0xf0e8d8, [-0.128, 0.0, 0.05], [0, 0, Math.PI / 2]); }
      if (rank >= 2) { add(gem(glowCol, 0.036, [0, 0.86, 0.078], out)); for (const z of [-1, 1]) E(tube('hprune', [[0, 0.8, 0], [0.03, 0.85, 0], [0, 0.92, 0], [0, 1.0, 0]], 0.006, 0.004, 4, 10), glowCol, [0, 0, 0.055 + z * 0.019], undefined, undefined, 1.1); }
      if (rank >= 3) for (const s of [-1, 1]) C(plate('hpfin', [[0, 0], [0.08, 0.04], [0.16, 0.2], [0.07, 0.15], [0, 0.18]], 0.016, 0.005), trim, [s * 0.07, 0.24, 0.055], [0, s < 0 ? Math.PI : 0, 0], undefined, { metal: 0.9, rough: 0.28 });
      break;
    }
  }
  // Метка кончика оружия — откуда сыплются искры
  const box = new THREE.Box3().setFromObject(w);
  const tip = new THREE.Object3D();
  tip.position.set((box.min.x + box.max.x) / 2, box.max.y * 0.92, (box.min.z + box.max.z) / 2);
  // У кистеня след тянется за шаром, а не за рукоятью
  if (tpl === 'flail') {
    tip.position.set(0, -0.36, 0);
    (w.userData.swing as THREE.Object3D).add(tip);
  } else w.add(tip);
  w.userData.tip = tip;
  return w;
}

// ------------------------------------------------------------------ натяжение лука (герой-лучник и скелет-лучник)

/** Тетива, её половины при натяжении и стрела на полочке. */
export interface BowDraw {
  str: THREE.Mesh;
  halves: THREE.Mesh[];
  arrow: THREE.Group;
}

/** Половины тетивы и стрела для натяжения лука (видны только во время выстрела). Лук — из buildWeapon('bow'). */
export function makeBowDraw(weapon: THREE.Object3D): BowDraw | null {
  const str = weapon.getObjectByName('bowstring') as THREE.Mesh | undefined;
  if (!str || !str.parent) return null;
  const mat = str.material as THREE.Material;
  const halves = [0, 1].map(() => {
    const m = new THREE.Mesh(G.cyl(0.005, 0.005, 1, 4), mat);
    m.userData.noBake = true;
    m.visible = false;
    str.parent!.add(m);
    return m;
  });
  // Стрела: древко, наконечник, оперение; ось — вдоль y
  const arrow = new THREE.Group();
  arrow.add(part(G.cyl(0.009, 0.009, 1, 5), 0xc9a36a, { outline: false }));
  arrow.add(part(G.cone(0.02, 0.07, 4), 0xc6ccd4, { pos: [0, 0.53, 0], outline: false, metal: 0.8, rough: 0.3 }));
  for (const a of [0, Math.PI / 2]) arrow.add(part(G.box(0.002, 0.11, 0.035), 0xe94b3c, { pos: [0, -0.42, 0], rot: [0, a, 0], outline: false }));
  arrow.traverse((o) => (o.userData.noBake = true));
  arrow.visible = false;
  str.parent.add(arrow);
  return { str, halves, arrow };
}

const _bv1 = new THREE.Vector3();
const _bv2 = new THREE.Vector3();
const _bv3 = new THREE.Vector3();
const _bv4 = new THREE.Vector3();
const _bup = new THREE.Vector3(0, 1, 0);

/** Отрезок-цилиндр (высота 1 вдоль y) от точки a до b. */
function stretch(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  const d = _bv4.copy(b).sub(a);
  const l = d.length();
  m.position.copy(a).addScaledVector(d, 0.5);
  m.scale.set(1, Math.max(0.001, l), 1);
  m.quaternion.setFromUnitVectors(_bup, d.multiplyScalar(1 / Math.max(1e-6, l)));
}

/** Натянуть тетиву к руке (hand — группа кисти, тянущей тетиву), стрелу — от руки через рукоять лука. */
export function poseBowDraw(bd: BowDraw, drawn: boolean, root: THREE.Object3D, hand: THREE.Object3D) {
  bd.str.visible = !drawn;
  bd.arrow.visible = drawn;
  for (const h of bd.halves) h.visible = drawn;
  if (!drawn) return;
  const lg = bd.str.parent!;
  root.updateMatrixWorld(true);
  // Точка натяжения — рука, переведённая в систему лука
  const p = hand.getWorldPosition(_bv1);
  lg.worldToLocal(p);
  const [tx, H] = bd.str.userData.tips as [number, number];
  const grip = _bv2.set(0.12, 0, 0);
  // Не даём тетиве уйти вбок от плоскости лука
  p.z *= 0.3;
  if (p.x > tx - 0.05) p.x = tx - 0.05;
  bd.halves.forEach((m, i) => stretch(m, _bv3.set(tx, i ? -H : H, 0), p));
  // Стрела лежит на полочке у рукояти и упирается хвостом в тетиву
  const dir = _bv4.copy(grip).sub(p);
  const len = dir.length() + 0.18;
  dir.normalize();
  bd.arrow.position.copy(p).addScaledVector(dir, len / 2 - 0.02);
  bd.arrow.quaternion.setFromUnitVectors(_bup, dir);
  bd.arrow.children[0].scale.y = len;
  bd.arrow.children[1].position.y = len / 2 + 0.03;
  for (const f of bd.arrow.children.slice(2)) f.position.y = -len / 2 + 0.07;
}
