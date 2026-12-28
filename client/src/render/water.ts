import * as THREE from 'three';
import { TIME } from './toon';
import { DETAIL } from './detail';

/**
 * Вода острова. Море — сетка колец вдоль настоящей береговой линии: у каждой вершины записано расстояние от
 * берега (d), поэтому шейдер знает глубину над пляжем без лишних вычислений. Волны рождаются на мелководье,
 * катятся к берегу и по-настоящему заливают песок (вершины поднимаются), у кромки остаётся кружевная пена.
 * Материал непрозрачный: дно (песок, рябь, водоросли, каустики) рисует сам шейдер — нет лишней сортировки и
 * второго слоя. Уровни: low — волны, глубина и пена простым узором; high/ultra — шумовая рябь, каустики, дно,
 * отражение облаков, пена у камней и островков.
 */

/** Ширина подводного откоса и его глубина — общие для земли (island.ts) и шейдера. */
export const SHELF_W = 4.2;
export const SHELF_H = 1.6;
export const WATER_Y = -0.45;
const START = 0.3;
const POW = 1.3;

/** Высота пляжа на расстоянии d от береговой линии (d < −0,3 — суша). */
export function shelfY(d: number): number {
  return d > -START ? -SHELF_H * Math.min(1, Math.pow((d + START) / SHELF_W, POW)) : 0;
}

/** Сетка моря: кольца на равном расстоянии от берега, чаще у кромки. */
export function seaGeometry(shore: (a: number) => number, big: boolean): THREE.BufferGeometry {
  const base = [-1, 0, 0.6, 1.2, 1.8, 2.4, 3.2, 4.2, 5.4, 7, 9, 12, 17, 25, 40, 70, 180];
  const sub = [1, 1, 2, 3][DETAIL.level];
  const rings: number[] = [];
  for (let i = 0; i < base.length - 1; i++) for (let k = 0; k < sub; k++) rings.push(base[i] + ((base[i + 1] - base[i]) * k) / sub);
  rings.push(base[base.length - 1]);
  const segs = Math.round([0, 110, 200, 280][DETAIL.level] * (big ? 1.6 : 1));
  const pos: number[] = [];
  const dist: number[] = [];
  const idx: number[] = [];
  for (const d of rings)
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const r = shore(a) + d;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      dist.push(d);
    }
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < segs; j++) {
      const a = i * segs + j;
      const b = i * segs + ((j + 1) % segs);
      idx.push(a, b, a + segs, b, b + segs, a + segs);
    }
  return finish(pos, dist, idx);
}

/** Пруд: диск, d — от берега к середине. */
export function pondGeometry(r: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const dist: number[] = [];
  const idx: number[] = [];
  const segs = 48;
  const rings = [1, 0.93, 0.82, 0.66, 0.45, 0.22, 0];
  for (const k of rings)
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      pos.push(Math.cos(a) * r * k, 0, Math.sin(a) * r * k);
      dist.push(r * (1 - k));
    }
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < segs; j++) {
      const a = i * segs + j;
      const b = i * segs + ((j + 1) % segs);
      idx.push(a, a + segs, b, b, a + segs, b + segs);
    }
  return finish(pos, dist, idx);
}

function finish(pos: number[], dist: number[], idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('shoreD', new THREE.Float32BufferAttribute(dist, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/** Камни и островки в воде: x, z, радиус у воды, 1 — островок (вокруг него мелко). */
export type WaterRock = [number, number, number, number];
const MAX_ROCKS = 20;

const WAVES = /* glsl */ `
  // Прибой: гребни идут из глубины к берегу; x — форма гребня (0…1), y — место за гребнем (0 — передний фронт)
  float beachOff(vec2 p) { return 0.34 * sin(p.x * 0.19 + 0.7) + 0.3 * sin(p.y * 0.23 + 2.1) + 0.2 * sin((p.x - p.y) * 0.41); }
  vec3 surf(vec2 p, float d) {
    float ph = d / 3.7 + beachOff(p) + time * 0.15 + 0.12;
    float f = fract(ph);
    float id = floor(ph);
    float shape = smoothstep(0.0, 0.12, f) * exp(-max(f - 0.12, 0.0) * 5.0);
    // Каждый гребень длиной с десяток метров: по краям сходит на нет
    float m = smoothstep(-0.55, 0.5, sin(p.x * 0.23 + id * 2.4) + sin(p.y * 0.27 + id * 1.7));
    float env = smoothstep(0.4, 2.2, d) * (1.0 - smoothstep(5.0, 10.0, d));
    return vec3(shape * m * env, f, m * env);
  }
  // Уровень воды у кромки дышит вместе с приходящими волнами
  float surge(vec2 p, float d) {
    return 0.14 * cos(6.28318 * (1.3 / 3.7 + beachOff(p) + time * 0.15 - 0.1)) * (1.0 - smoothstep(1.2, 4.5, d));
  }`;

export function waterMaterial(o: { deep: number; mid: number; shallow: number; sand: number; pond?: boolean; rocks?: WaterRock[] }): THREE.ShaderMaterial {
  const rocks = (o.rocks ?? []).slice(0, MAX_ROCKS);
  const q = DETAIL.level - 1;
  const mat = new THREE.ShaderMaterial({
    fog: true,
    defines: { Q: q, ...(o.pond ? { POND: 1 } : {}), ...(rocks.length && q > 0 ? { ROCKS: rocks.length } : {}) },
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      time: TIME,
      deep: { value: new THREE.Color(o.deep) },
      mid: { value: new THREE.Color(o.mid) },
      shallow: { value: new THREE.Color(o.shallow) },
      sand: { value: new THREE.Color(o.sand) },
      sky: { value: new THREE.Color(0xb8cad6) },
      rocks: { value: rocks.map((r) => new THREE.Vector4(...r)) },
    },
    vertexShader: /* glsl */ `
      uniform float time;
      attribute float shoreD;
      varying vec3 vW;
      varying float vD;
      #include <fog_pars_vertex>
      ${WAVES}
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vD = shoreD;
        #ifndef POND
          float near = 1.0 - smoothstep(9.0, 24.0, shoreD);
          w.y += surge(w.xz, shoreD) + surf(w.xz, shoreD).x * 0.17;
          w.y += near * smoothstep(0.5, 5.0, shoreD) * 0.05 * (sin(dot(w.xz, vec2(0.44, 0.33)) + time * 1.1) + sin(dot(w.xz, vec2(-0.45, 0.77)) + time * 1.5));
        #endif
        vW = w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform vec3 deep;
      uniform vec3 mid;
      uniform vec3 shallow;
      uniform vec3 sand;
      uniform vec3 sky;
      #ifdef ROCKS
        uniform vec4 rocks[ROCKS];
      #endif
      varying vec3 vW;
      varying float vD;
      #include <fog_pars_fragment>
      ${WAVES}
      float wh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      // Гладкий шум с производными: x — значение 0…1, yz — наклон
      vec3 nd(vec2 x) {
        vec2 i = floor(x), f = fract(x);
        vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
        float a = wh(i), b = wh(i + vec2(1, 0)), c = wh(i + vec2(0, 1)), d = wh(i + vec2(1, 1));
        float k = a - b - c + d;
        return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * (vec2(b - a, c - a) + k * u.yx));
      }
      vec2 wave(vec2 p, vec2 d, float f, float sp, float a) { return d * cos(dot(p, d) * f + time * sp) * a * f; }
      float ridge(float n) { return 1.0 - abs(2.0 * n - 1.0); }
      const mat2 R1 = mat2(0.8, 0.6, -0.6, 0.8);
      const mat2 R2 = mat2(0.36, 0.93, -0.93, 0.36);
      // Кружево пены: перемычки между пузырями — границы ячеек Вороного, чуть размытые течением
      float lace(vec2 p) {
        #if Q > 0
          vec2 q = R2 * p;
          q += nd(q * 1.3 + time * 0.09).yz * 0.15;
          vec2 x = q * 1.9;
          vec2 i = floor(x), f = fract(x);
          float f1 = 9.0, f2 = 9.0;
          for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) {
            vec2 c = vec2(a, b);
            float h1 = wh(i + c);
            vec2 o = c + 0.5 + 0.42 * vec2(sin(time * 0.5 + h1 * 40.0), cos(time * 0.43 + h1 * 57.0)) - f;
            float l = dot(o, o);
            if (l < f1) { f2 = f1; f1 = l; } else if (l < f2) f2 = l;
          }
          float e = sqrt(f2) - sqrt(f1);
          float small = ridge(nd(R1 * p * 3.4 - vec2(time * 0.13, time * 0.05)).x);
          return clamp(smoothstep(0.24, 0.02, e) * (0.45 + 0.75 * small) + smoothstep(0.7, 1.0, small) * smoothstep(0.5, 0.05, e) * 0.7, 0.0, 1.0);
        #else
          return smoothstep(0.55, 0.98, ridge(nd(R2 * p * 1.9 + vec2(time * 0.1, 0.0)).x)) * 0.7 + smoothstep(0.6, 1.0, ridge(nd(R1 * p * 3.1).x)) * 0.5;
        #endif
      }
      void main() {
        vec2 p = vW.xz;
        float d = vD;
        float rockF = 9.0;
        #ifdef ROCKS
          for (int i = 0; i < ROCKS; i++) {
            float rd = length(p - rocks[i].xy) - rocks[i].z;
            rockF = min(rockF, rd);
            if (rocks[i].w > 0.5) d = min(d, rd + 1.1);
          }
        #endif
        vec3 toCam = cameraPosition - vW;
        float dist = length(toCam);
        vec3 v = toCam / dist;
        // --- рябь: длинные волны и шум двух масштабов, бегущий навстречу; вдали сглаживается
        float calm = 1.0 / (1.0 + dist * dist * 0.0011);
        #ifdef POND
          vec2 g = wave(p, vec2(0.8, 0.6), 1.1, 0.7, 0.02) + wave(p, vec2(-0.5, 0.86), 1.7, 0.9, 0.012);
          float wind = 0.45;
        #else
          vec2 g = wave(p, vec2(0.8, 0.6), 0.55, 1.1, 0.13) + wave(p, vec2(-0.5, 0.86), 0.9, 1.5, 0.075) + wave(p, vec2(0.97, -0.24), 1.7, 2.3, 0.03);
          float wind = 1.0;
        #endif
        float gust = 0.6;
        #if Q > 0
          // Порывы ветра: пятна мелкой ряби чередуются с гладью
          gust = nd(R1 * p * 0.085 + vec2(time * 0.05, time * 0.03)).x;
          float rough = wind * mix(0.5, 1.25, smoothstep(0.25, 0.75, gust));
          g += nd(R1 * p * 1.05 + time * vec2(0.42, 0.3)).yz * R1 * 0.1 * rough;
          g += nd(R2 * p * 2.35 - time * vec2(0.5, -0.38)).yz * R2 * 0.07 * rough;
          g += nd(p * 5.2 + time * vec2(-0.7, 0.85)).yz * 0.035 * rough * calm;
        #else
          g += wave(p, vec2(-0.2, -0.98), 2.9, 3.1, 0.02) + wave(p, vec2(0.6, -0.8), 5.3, 4.2, 0.01);
        #endif
        #ifdef POND
          float bed = -1.7 * smoothstep(-0.2, 2.0, d);
          float h = -bed;
          float deepK = smoothstep(0.8, 3.2, d);
          vec3 sf = vec3(0.0);
        #else
          float bed = -${SHELF_H.toFixed(2)} * pow(clamp((d + ${START}) / ${SHELF_W.toFixed(2)}, 0.0, 1.0), ${POW});
          float h = max(vW.y - bed, 0.0);
          // За откосом дно уходит в синеву
          float deepK = smoothstep(4.0, 21.0, d + (gust - 0.5) * 5.0);
          h += smoothstep(3.6, 13.0, d) * 3.2;
          vec3 sf = surf(p, d);
          // Гребень наклоняет поверхность: передний склон темнее, за ним — светлая спина
          g += normalize(p) * (smoothstep(0.0, 0.1, sf.y) * smoothstep(0.24, 0.1, sf.y)) * sf.z * 0.35;
        #endif
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));

        // --- дно: песок с рябью, водоросли, каустики; луч зрения преломляется
        vec2 bp = p - v.xz / max(v.y, 0.25) * min(h, 1.6) * 0.45 - g * min(h, 1.2) * 0.5;
        vec3 bottom = sand;
        #if Q > 0
          float bn = nd(bp * 0.9).x;
          bottom *= 0.9 + 0.14 * bn + 0.07 * sin(dot(bp, normalize(p)) * 11.0 + bn * 5.0);
          float weed = smoothstep(0.52, 0.72, nd(R1 * bp * 0.33 + 11.0).x * 0.7 + nd(R2 * bp * 1.4).x * 0.3) * smoothstep(1.9, 3.2, d) * (1.0 - smoothstep(7.0, 13.0, d));
          bottom = mix(bottom, vec3(0.045, 0.085, 0.04), weed * 0.72);
          vec2 cw = bp + nd(R1 * bp * 0.8 + time * 0.12).yz * 0.22;
          float c1 = ridge(nd(R1 * cw * 1.15 + vec2(time * 0.33, time * 0.2)).x);
          float c2 = ridge(nd(R2 * cw * 1.5 - vec2(time * 0.27, -time * 0.31) + 4.7).x);
          float ca = pow(c1 * c2, 3.0);
          bottom *= 0.86 + ca * 1.5 * smoothstep(0.03, 0.4, h) * exp(-h * 0.5);
        #endif
        // Вода съедает сначала красный, потом зелёный
        vec3 tr = exp(-h * vec3(1.9, 0.62, 0.5));
        vec3 body = mix(mix(shallow, mid, smoothstep(0.35, 2.6, h)), deep, deepK);
        vec3 col = bottom * tr + body * (1.0 - tr);
        // Намокший песок у самой кромки темнее
        col *= mix(0.8, 1.0, smoothstep(0.0, 0.1, h));
        // Просвет в гребне волны: тонкая вода светится бирюзой
        #ifndef POND
          col += shallow * sf.x * 0.38 + vec3(0.02, 0.05, 0.05) * smoothstep(0.1, 0.42, length(g));
        #endif

        // --- отражение неба с облаками
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 rd = reflect(-v, n);
        vec3 skyC = mix(sky * 1.05, sky * vec3(0.6, 0.78, 1.05), clamp(rd.y * 1.1, 0.0, 1.0));
        #if Q > 0
          float cl = nd(R1 * p * 0.05 + rd.xz * 1.3 + time * 0.015).x * 0.7 + nd(R2 * p * 0.12 + rd.xz * 2.4).x * 0.3;
          skyC += vec3(0.3, 0.28, 0.25) * smoothstep(0.5, 0.78, cl);
        #endif
        float film = smoothstep(0.0, 0.12, h);
        col = mix(col, skyC, clamp(0.07 + fres * 1.15, 0.0, 0.85) * mix(0.45, 1.0, film));

        // --- солнце: мягкая дорожка и искры на ряби
        vec3 sunD = normalize(vec3(-0.45, 0.8, 0.38));
        vec3 hv = normalize(v + sunD);
        float nh = max(dot(n, hv), 0.0);
        col += vec3(1.0, 0.94, 0.82) * (pow(nh, 340.0) * 1.7 + pow(nh, 46.0) * 0.1) * film;
        vec2 cp = p * 3.0;
        vec2 cell = floor(cp);
        vec2 f = fract(cp) - 0.5 - (vec2(wh(cell + 1.3), wh(cell + 7.1)) - 0.5) * 0.6;
        float tt = time * 1.5 + wh(cell + 3.7) * 9.0;
        float on = step(0.965, wh(cell + floor(tt) * 3.1)) * sin(fract(tt) * 3.14159);
        // Искра-крестик
        float star = smoothstep(0.16, 0.0, length(f)) + 0.6 * smoothstep(0.03, 0.0, min(abs(f.x), abs(f.y))) * smoothstep(0.34, 0.0, length(f));
        col += vec3(1.0, 0.97, 0.9) * on * star * pow(nh, 9.0) * 1.7 * calm;

        // --- пена
        #ifndef POND
          float wob = nd(R1 * p * 0.8 + 3.0).x;
          #if Q > 0
            // Кромка неровная: тонкие язычки воды сохнут на песке
            if (h < 0.075 * nd(R2 * p * 2.1).x && d < 3.0) discard;
          #endif
          // Кружево местами рвётся: сетка одинаковой густоты смотрелась бы узором
          float lc = lace(p) * (0.25 + 0.75 * smoothstep(0.34, 0.62, nd(R2 * p * 0.42 + vec2(time * 0.05, 4.0)).x));
          // Кромка: плотная полоска у песка и кружево, тающее на откате
          float edge = 1.0 - smoothstep(0.03, 0.09 + 0.08 * wob, h);
          float wash = (1.0 - smoothstep(0.05, 0.42 + 0.3 * wob, h)) * lc;
          // Гребень: белая грива и кружевной шлейф за ней
          float mane = smoothstep(0.035, 0.1, sf.y) * smoothstep(0.24, 0.1, sf.y) * sf.z * (0.35 + 0.65 * smoothstep(0.25, 0.7, lc + wob * 0.5));
          mane *= 1.0 - smoothstep(3.8, 6.5, d) * 0.75;
          float tail = smoothstep(0.08, 0.16, sf.y) * smoothstep(0.75, 0.15, sf.y) * sf.z * lc * (1.0 - smoothstep(2.5, 6.0, d));
          float foam = max(max(edge * 0.95, wash * 0.85), max(mane * 0.95, tail * 0.75));
          #if Q > 0
            // Барашки в открытом море: рваный гребешок на верхушке длинной волны, там, где порыв. Координаты искривлены
            // двумя слоями шума — иначе в пятнах проступает его квадратная сетка
            vec2 cq = p + nd(R1 * p * 0.31 + vec2(0.0, time * 0.06)).yz * R1 * 1.5 + nd(R2 * p * 1.15 - time * 0.1).yz * R2 * 0.32;
            float cr = dot(cq, vec2(0.8, 0.6)) * 1.35 + time * 0.75;
            float crest = pow(0.5 + 0.5 * sin(cr), 26.0) + 0.3 * pow(0.5 + 0.5 * sin(cr - 0.55), 7.0);
            float bits = nd(R2 * cq * 2.9 + time * 0.2).x * 0.6 + nd(R1 * cq * 6.7).x * 0.4;
            float where = smoothstep(0.52, 0.8, nd(R1 * cq * vec2(0.33, 0.27) + vec2(time * 0.07, 5.0)).x) * smoothstep(0.42, 0.72, gust);
            float cap = crest * where * smoothstep(0.22, 0.74, bits + crest * 0.1);
            foam = max(foam, cap * 0.65 * smoothstep(8.0, 14.0, d) * calm);
            // Пена вокруг камней и островков
            float rf = rockF + 0.14 * sin(time * 1.2 + p.x) - wob * 0.2;
            foam = max(foam, (1.0 - smoothstep(0.02, 0.16, rf)) * 0.95);
            foam = max(foam, (1.0 - smoothstep(0.05, 0.75, rf)) * lc * 0.85);
          #endif
          col = mix(col, vec3(0.93, 0.97, 0.98) * (0.86 + 0.14 * n.y), clamp(foam, 0.0, 1.0));
        #endif
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  // В проход затенения углов («ультра») вода не идёт: у сетки нет нормалей, а у кромки шейдер отбрасывает точки
  mat.userData.noAO = true;
  return mat;
}
