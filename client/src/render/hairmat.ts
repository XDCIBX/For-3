import * as THREE from 'three';
import { CHAR_RIM } from './toon';
import { memo } from './pace';
import { textureAnisotropy } from './textures';

/**
 * Волосы настоящих голов: рисунок прядей и свет. Прядь — изогнутая карточка, на ней нарисованы десятки волосков с рваными
 * кончиками. Свет волоса — два блика вдоль него (белёсый от поверхности и глубже — цветом волоса) и мягкое рассеяние.
 * Тот же свет и рисунок берёт материал лица (realhead.ts) — для бровей, ресниц, короткой бороды и шерсти.
 */
const W = 512;
const H = 512;
/** Полосы рисунка: начало и ширина в точках. Прядь, редкие волоски, клочок меха, кудри, сплошные волосы (косы, брови). */
const AT = { lock: [0, 128], wisp: [128, 96], fur: [224, 112], curl: [336, 96], solid: [432, 80] } as const;
export type Tile = keyof typeof AT;
/** Полоса в долях ширины, с отступом от соседних. */
export const tileU = (t: Tile): [number, number] => [(AT[t][0] + 3) / W, (AT[t][0] + AT[t][1] - 3) / W];

/** Свой генератор: рисунок одинаков у всех. */
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Strand {
  /** Место поперёк полосы (точки) и вдоль (0…1) по ходу волоса. */
  at: (t: number) => [number, number];
  half: (t: number) => number;
  z: number;
  tone: number;
  id: number;
  steps: number;
}

const sm = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Слои рисунка: тон волоска, его номер, глубина и покрытие. */
type Layers = [Float32Array, Float32Array, Float32Array, Float32Array];

/** Одна полоса рисунка: волоски ложатся друг на друга, ближний закрывает дальний. */
function strip(tile: Tile): Layers {
  const [, w] = AT[tile];
  const tone = new Float32Array(w * H).fill(0.6);
  const ident = new Float32Array(w * H).fill(0.5);
  const deep = new Float32Array(w * H).fill(0.3);
  const cover = new Float32Array(w * H);
  const zb = new Float32Array(w * H).fill(-1);
  const draw = (s: Strand, wrap = false) => {
    for (let k = 0; k <= s.steps; k++) {
      const t = k / s.steps;
      const [x, v] = s.at(t);
      const h = s.half(t);
      let j = Math.round(v * (H - 1));
      if (wrap) j = ((j % H) + H) % H;
      if (j < 0 || j >= H || h <= 0) continue;
      for (let i = Math.floor(x - h - 1); i <= Math.ceil(x + h + 1); i++) {
        const q = wrap ? (((i % w) + w) % w) : i;
        if (q < 2 * +!wrap || q >= w - 2 * +!wrap) continue;
        const d = Math.abs(i - x) / Math.max(0.6, h);
        const a = Math.max(0, Math.min(1, 2 * h, h + 0.5 - Math.abs(i - x)));
        if (a <= 0) continue;
        const o = j * w + q;
        // Ближний волосок закрывает дальний; на краю покрытие складывается
        const z = s.z - d * 0.04;
        if (a > 0.45 && z > zb[o]) {
          zb[o] = z;
          tone[o] = s.tone * (1 - 0.34 * Math.min(1, d) ** 2);
          ident[o] = s.id;
          deep[o] = Math.max(0, Math.min(1, s.z));
        }
        cover[o] = Math.max(cover[o], a);
      }
    }
  };
  /** Пучок волос: n штук, сходящихся к кончику в несколько клочков; под ними — тёмная гуща. */
  const tuft = (seed: number, n: number, clumps: number, w0: number, end: [number, number], gather: number, under: number) => {
    const r = rng(seed);
    const C = Array.from({ length: clumps }, (_, i) => ((i + 0.5 + (r() - 0.5) * 0.5) / clumps) * (w - 16) + 8);
    for (let i = 0; i < under + n; i++) {
      const low = i < under;
      const u = low ? (i + 0.5) / under : (i - under + 0.5 + (r() - 0.5) * 0.9) / n;
      const x = 7 + u * (w - 14);
      const c = C.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
      const side = Math.abs(u - 0.5) * 2;
      const s0 = (low ? 0.02 : 0) + 0.06 * r();
      const last = (low ? 0.5 + 0.2 * r() : end[0] + (end[1] - end[0]) * r()) * (1 - 0.22 * side ** 3) * (r() < 0.12 ? 0.8 : 1);
      const [f, ph, am] = [0.5 + r() * 1.1, r() * 6.28, 1 + r() * 3.2];
      const half = (low ? 3.4 : w0) * (0.7 + 0.6 * r());
      const g = gather * (0.6 + 0.6 * r());
      draw({
        at: (t) => [x + (c - x) * g * sm(0.25, 1, t) + am * (Math.sin(f * 6.28 * t + ph) - Math.sin(ph)) * sm(0, 0.35, t), s0 + t * (last - s0)],
        half: (t) => half * Math.min(1, (1 - t) * (low ? 2.2 : 4) + 0.12) * Math.min(1, 0.35 + t * 8),
        z: low ? 0.1 + 0.2 * r() : 0.35 + 0.6 * r(),
        tone: low ? 0.42 + 0.12 * r() : 0.62 + 0.38 * r(),
        id: r(),
        steps: Math.ceil(last * H * 1.3),
      });
    }
  };
  if (tile === 'lock') tuft(11, 64, 4, 1.25, [0.8, 0.995], 0.5, 22);
  else if (tile === 'wisp') tuft(23, 15, 3, 1.15, [0.66, 0.99], 0.55, 0);
  else if (tile === 'fur') {
    // Клочок меха: волоски толще у корня, сходятся к острому кончику, длинные — в середине
    const r = rng(37);
    for (let i = 0; i < 46; i++) {
      const u = 0.1 + 0.8 * ((i * 0.618) % 1);
      const side = (u - 0.5) * 2.5;
      const x = u * w;
      const back = i < 14;
      const to = w / 2 + (u - 0.5) * w * 0.16 + (r() - 0.5) * 26;
      const s0 = 0.14 * r();
      const last = (0.52 + 0.47 * r()) * (1 - 0.42 * side * side);
      const half = (back ? 3 : 1.7) + 1.1 * r();
      draw({ at: (t) => [x + (to - x) * 0.8 * t ** 1.5 + 3 * Math.sin(t * 5 + i) * t, s0 + t * (last - s0)], half: (t) => half * (1 - t) ** 0.7 * Math.min(1, 0.4 + t * 7), z: back ? 0.1 + 0.2 * r() : 0.35 + 0.6 * r(), tone: back ? 0.46 + 0.1 * r() : 0.62 + 0.38 * r(), id: r(), steps: Math.ceil(last * H * 1.3) });
    }
  } else if (tile === 'curl') {
    // Кудри: волосок идёт петлями
    const r = rng(53);
    for (let i = 0; i < 15; i++) {
      const x = 16 + ((i * 0.618) % 1) * (w - 32);
      const [n, ph, am, last] = [4.5 + r() * 2, r() * 6.28, 7 + r() * 6, 0.7 + 0.29 * r()];
      draw({ at: (t) => [x + am * Math.sin(n * 6.28 * t + ph), (t + 0.028 * Math.cos(n * 6.28 * t + ph)) * last], half: (t) => 1.9 * Math.min(1, (1 - t) * 5 + 0.2), z: 0.2 + 0.75 * r(), tone: 0.55 + 0.45 * r(), id: r(), steps: 1500 });
    }
  } else {
    // Сплошные волосы: повторяются вдоль и поперёк без шва
    const r = rng(71);
    for (let i = 0; i < 74; i++) {
      const [x, f, ph, am] = [(i / 74) * w + r() * 2, 1 + Math.floor(r() * 2), r() * 6.28, 0.8 + 1.8 * r()];
      const z = i < 26 ? 0.1 + 0.15 * r() : 0.35 + 0.6 * r();
      draw({ at: (t) => [x + am * Math.sin(f * 6.28 * t + ph), t], half: () => (i < 26 ? 2.6 : 1.3), z, tone: i < 26 ? 0.34 : 0.56 + 0.44 * r(), id: r(), steps: H * 2 }, true);
    }
    cover.fill(1);
  }
  return [tone, ident, deep, cover];
}

const tiles = Object.values(AT);
/** Доля закрытого места в полосе картинки lw × lh. */
function share(al: Float32Array, lw: number, lh: number, x0: number, w: number, k: number): number {
  const [a, b] = [Math.floor((x0 / W) * lw), Math.max(Math.floor((x0 / W) * lw) + 1, Math.ceil(((x0 + w) / W) * lw))];
  let n = 0;
  for (let j = 0; j < lh; j++) for (let i = a; i < b; i++) if (al[j * lw + i] * k > 0.5) n++;
  return n / ((b - a) * lh);
}

/** Слои уровня q: нулевой собран из полос, остальные — вдвое меньше прежнего; цвет берётся по покрытым точкам. */
function level(q: number): Layers {
  const [nw, nh] = [W >> q, H >> q];
  const N = [0.6, 0.5, 0.3, 0].map((v) => new Float32Array(nw * nh).fill(v)) as Layers;
  if (!q) {
    for (const t of Object.keys(AT) as Tile[]) {
      const [x0, w] = AT[t];
      memo(parts, t, () => strip(t)).forEach((a, c) => {
        for (let j = 0; j < H; j++) N[c].set(a.subarray(j * w, (j + 1) * w), j * W + x0);
      });
    }
    return N;
  }
  const [T, I, D, A] = memo(layers, q - 1, () => level(q - 1));
  const lw = nw * 2;
  for (let j = 0; j < nh; j++)
    for (let i = 0; i < nw; i++) {
      let [s, a, t, id, d] = [0, 0, 0, 0, 0];
      for (let c = 0; c < 4; c++) {
        const o = (j * 2 + (c >> 1)) * lw + i * 2 + (c & 1);
        const k = A[o] + 0.01;
        s += k;
        a += A[o];
        t += T[o] * k;
        id += I[o] * k;
        d += D[o] * k;
      }
      const o = j * nw + i;
      N[0][o] = t / s;
      N[1][o] = id / s;
      N[2][o] = d / s;
      N[3][o] = a / 4;
    }
  return N;
}

/** Картинка уровня q; у уменьшенных доля закрытого места та же, что у полной, — издали волосы не редеют. */
function picture(q: number): Uint8Array {
  const [lw, lh] = [W >> q, H >> q];
  const [T, I, D, A] = memo(layers, q, () => level(q));
  const gain = new Float32Array(lw).fill(1);
  if (q && lw > 16) {
    const full = memo(layers, 0, () => level(0))[3];
    for (const [x0, w] of tiles) {
      const want = share(full, W, H, x0, w, 1);
      let [lo, hi] = [0.5, 4];
      for (let s = 0; s < 9; s++) share(A, lw, lh, x0, w, (lo + hi) / 2) < want ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2);
      for (let i = Math.floor((x0 / W) * lw); i < Math.ceil(((x0 + w) / W) * lw); i++) gain[i] = (lo + hi) / 2;
    }
  }
  const out = new Uint8Array(lw * lh * 4);
  for (let i = 0; i < lw * lh; i++) {
    out[i * 4] = T[i] * 255;
    out[i * 4 + 1] = I[i] * 255;
    out[i * 4 + 2] = D[i] * 255;
    out[i * 4 + 3] = Math.min(1, A[i] * gain[i % lw]) * 255;
  }
  return out;
}

/** Запас на время сборки: рисунок строится порциями (pace.ts), готовому он не нужен. */
const parts = new Map<Tile, Layers>();
const layers = new Map<number, Layers>();
const pictures = new Map<number, Uint8Array>();

let tex: THREE.DataTexture | null = null;
/** Рисунок волос: красный — тон волоска, зелёный — его номер (сдвиг блика), синий — глубина, прозрачность — где он есть. */
export function hairMap(): THREE.DataTexture {
  if (tex) return tex;
  const levels = Array.from({ length: Math.log2(W) + 1 }, (_, q) => memo(pictures, q, () => picture(q)));
  for (const m of [parts, layers, pictures]) m.clear();
  tex = new THREE.DataTexture(levels[0] as Uint8Array<ArrayBuffer>, W, H, THREE.RGBAFormat);
  tex.mipmaps = levels.map((data, i) => ({ data: data as Uint8Array<ArrayBuffer>, width: Math.max(1, W >> i), height: Math.max(1, H >> i) })) as unknown as typeof tex.mipmaps;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = textureAnisotropy();
  tex.needsUpdate = true;
  return tex;
}

/** Свет волоса: сдвинутые вдоль него блики. T — ход волоса, N — поверхность причёски, id — номер волоска. */
export const HAIR_LIGHT = /* glsl */ `
  vec3 hairLight( const in vec3 T, const in vec3 N, const in vec3 L, const in vec3 V, const in float id, const in vec3 tint ) {
    vec3 Hv = normalize( L + V );
    float s = ( id - 0.5 ) * 0.22;
    float a = dot( normalize( T + N * ( 0.09 + s ) ), Hv );
    float b = dot( normalize( T + N * ( s * 1.4 - 0.16 ) ), Hv );
    float lit = smoothstep( -0.25, 0.45, dot( N, L ) );
    // На краю карточки сглаживание выносит цвет за её границу: корень из отрицательного — белая точка
    vec3 under = ( sqrt( max( tint, vec3( 0.0 ) ) ) * 0.55 + tint * 0.5 ) * mix( 0.45, 1.0, smoothstep( 0.0, 0.12, tint.g ) );
    return ( vec3( 0.105, 0.115, 0.13 ) * pow( max( 0.0, 1.0 - a * a ), 80.0 ) + under * 0.36 * pow( max( 0.0, 1.0 - b * b ), 9.0 ) * ( 0.35 + 0.9 * id ) ) * lit;
  }
  float hairWrap( const in vec3 N, const in vec3 L ) { float d = saturate( ( dot( N, L ) + 0.3 ) / 1.3 ); return d * ( 0.55 + 0.45 * d ); }`;

/** Край волос: вблизи — точно по волоску; издали, где волосок тоньше точки экрана, — насколько он её закрывает (иначе край рябит). */
export const HAIR_EDGE = /* glsl */ `mix( smoothstep( 0.42, 0.42 + max( 0.02, fwidth( AA ) ), AA ), min( 1.0, AA * 1.25 ), hairFar )`;

export interface HairUniforms {
  /** Наклон висящих волос (x — вперёд-назад, y — вбок), радианы; z, w — то же для бороды. */
  sway: { value: THREE.Vector4 };
}

/** Материал длинных волос: свой у каждого героя (у него свой наклон), программа одна. */
export function hairMat(): THREE.MeshStandardMaterial & { userData: { sway: THREE.Vector4 } } {
  const m = new THREE.MeshStandardMaterial({ map: hairMap(), roughness: 0.62, metalness: 0, envMapIntensity: 0.55, side: THREE.DoubleSide, alphaTest: 0.42 });
  m.alphaToCoverage = true;
  m.shadowSide = THREE.DoubleSide;
  const sway = new THREE.Vector4();
  m.userData.sway = sway;
  m.userData.noAO = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.rimK = CHAR_RIM;
    sh.uniforms.sway = { value: sway };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 tang;\nattribute vec4 tint;\nuniform vec4 sway;\nvarying vec3 vTang;\nvarying vec3 vTint;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvTang = mat3( modelViewMatrix ) * tang.xyz;\nvTint = tint.rgb * tint.rgb;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // Висящие волосы отходят от головы на пружине: больше нуля — грива, меньше — борода
        float hang = abs( tang.w ) * 2.0;
        vec2 tilt = tang.w < 0.0 ? sway.zw : sway.xy;
        transformed += vec3( tilt.y * hang, -0.5 * dot( tilt, tilt ) * hang, -tilt.x * hang );`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float rimK;\nvarying vec3 vTang;\nvarying vec3 vTint;\nvec3 hairT;\nfloat hairId;')
      .replace(
        '#include <map_fragment>',
        `vec4 hairC = texture2D( map, vMapUv );
        hairId = hairC.g;
        // Тон волоска и тень между волосками
        diffuseColor.rgb = max( vTint, vec3( 0.0 ) ) * hairC.r * mix( 0.62, 1.12, hairC.b );
        diffuseColor.a = hairC.a;`,
      )
      .replace('#include <alphatest_fragment>', `float AA = diffuseColor.a;\nvec2 hairPx = fwidth( vMapUv ) * vec2( 512.0, 128.0 );\nfloat hairFar = smoothstep( 1.0, 2.4, max( hairPx.x, hairPx.y ) );\ndiffuseColor.a = ${HAIR_EDGE};\nif ( diffuseColor.a < 0.02 ) discard;`)
      .replace('#include <normal_fragment_begin>', '#undef DOUBLE_SIDED\n#include <normal_fragment_begin>\nhairT = normalize( vTang );')
      .replace('#include <emissivemap_fragment>', HAIR_RIM)
      .replace('#include <lights_physical_pars_fragment>', hairBrdf('true'));
  };
  m.customProgramCacheKey = () => 'real-hair';
  return m as never;
}

/** Край волос на просвет. */
export const HAIR_RIM = /* glsl */ `
  float rimF = 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) );
  totalEmissiveRadiance += ( diffuseColor.rgb * 1.1 + vec3( 0.02, 0.022, 0.026 ) ) * pow( rimF, 3.0 ) * rimK;`;

/** Прямой свет волоса вместо обычного — там, где условие `when` верно; otherwise — что делать с остальным. */
export function hairBrdf(when: string, otherwise = ''): string {
  return THREE.ShaderChunk.lights_physical_pars_fragment
    .replace('void RE_Direct_Physical(', `${HAIR_LIGHT}\nvoid RE_Direct_Physical(`)
    .replace(
      'reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );',
      `if ( ${when} ) {
        vec3 inHair = directLight.color * RECIPROCAL_PI;
        reflectedLight.directSpecular += inHair * hairLight( hairT, geometryNormal, directLight.direction, geometryViewDir, hairId, material.diffuseColor );
        reflectedLight.directDiffuse += inHair * hairWrap( geometryNormal, directLight.direction ) * material.diffuseColor;
        return;
      }
      reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );`,
    )
    .replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );', otherwise || 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );');
}

let depth: THREE.MeshDepthMaterial | null = null;
/** Тень волос: общий материал — свой у каждого героя собирал бы шейдер заново. */
export const hairDepth = () => (depth ??= new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: hairMap(), alphaTest: 0.5, side: THREE.DoubleSide }));
