import * as THREE from 'three';
import { DETAIL } from './detail';
import { normalFor, rockTex } from './textures';
import { TIME } from './toon';

/**
 * Сеть трещин как у остывшей лавы: ячейки Вороного — плиты корки, их границы — раскалённые швы.
 * vEdge(p) — разность двух ближайших расстояний (F2 − F1): у шва близко к нулю.
 */
export const VORO_GLSL = /* glsl */ `
  vec2 lvHash2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
  float lvHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float lvNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(lvHash(i), lvHash(i + vec2(1, 0)), u.x), mix(lvHash(i + vec2(0, 1)), lvHash(i + vec2(1, 1)), u.x), u.y);
  }
  float vEdge(vec2 x) {
    vec2 n = floor(x), f = fract(x);
    float d1 = 8.0, d2 = 8.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 r = g + lvHash2(n + g) * 0.85 + 0.075 - f;
      float d = length(r);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    return d2 - d1;
  }
`;

/**
 * Порода с раскалёнными швами для движущихся существ: рисунок трещин держится за тело (координаты модели), а не за мир. Жар — своя
 * величина у каждого: 1 — покой, 2–3 — вот-вот взорвётся. Программа шейдера одна на всех.
 */
export function magmaMaterial(heat: { value: number }, scale = 5): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: rockTex(), roughness: 0.82, metalness: 0.02, envMapIntensity: 0.35 });
  if (DETAIL.level > 1) {
    m.normalMap = normalFor(rockTex());
    m.normalScale.set(0.9, 0.9);
  }
  m.onBeforeCompile = (sh) => {
    sh.uniforms.time = TIME;
    sh.uniforms.uHeat = heat;
    sh.vertexShader = 'varying vec3 vLP;\nvarying vec3 vLN;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vLP = position;
      vLN = normal;`);
    sh.fragmentShader = 'uniform float time;\nuniform float uHeat;\nvarying vec3 vLP;\nvarying vec3 vLN;\n' + VORO_GLSL + sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      {
        vec3 w = pow(abs(normalize(vLN)), vec3(3.0)); w = w / (w.x + w.y + w.z);
        vec3 q = vLP * ${scale.toFixed(2)};
        // Швы чуть ломаные
        q += (lvNoise(vLP.xy * 21.0) - 0.5) * 0.22;
        float e = vEdge(q.zy + 1.7) * w.x + vEdge(q.xz + 7.3) * w.y + vEdge(q.xy + 3.1) * w.z;
        float flow = lvNoise(vLP.xy * 5.0 + vec2(0.0, -time * 0.9)) * 0.7 + 0.45;
        // Снизу и в глубине раскалённее, верх подёрнут пеплом
        float hot = clamp((0.62 - vLP.y * 0.9) * flow, 0.16, 1.4) * uHeat;
        float width = 0.035 + 0.045 * hot;
        float core = 1.0 - smoothstep(0.0, width, e);
        float halo = 1.0 - smoothstep(0.0, 0.14 + 0.16 * hot, e);
        diffuseColor.rgb *= 1.0 - halo * 0.5;
        totalEmissiveRadiance += (vec3(2.6, 0.82, 0.12) * core + vec3(0.42, 0.05, 0.006) * halo * halo) * hot;
      }`,
    );
  };
  m.customProgramCacheKey = () => `magma-${scale}`;
  return m;
}

/**
 * Лавовое озеро: по расплаву дрейфуют плиты тёмной корки, между ними — раскалённые швы; у берега корка ломается и тонет, поэтому кромка
 * светится сильнее; кое-где лопаются пузыри. `shoreD` — расстояние до берега (0 — у вала).
 */
export function lavaPoolMaterial(): THREE.ShaderMaterial {
  const fine = DETAIL.level > 1;
  return new THREE.ShaderMaterial({
    fog: true,
    defines: fine ? { FINE: '' } : {},
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), time: TIME },
    vertexShader: /* glsl */ `
      attribute float shoreD;
      varying vec2 vP;
      varying float vD;
      varying vec3 vE;
      #include <fog_pars_vertex>
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vP = position.xz;
        vD = shoreD;
        vE = cameraPosition - w.xyz;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float time;
      varying vec2 vP;
      varying float vD;
      varying vec3 vE;
      #include <fog_pars_fragment>
      ${VORO_GLSL}
      float lvFbm(vec2 p) { return lvNoise(p) * 0.55 + lvNoise(p * 2.1 + 3.7) * 0.3 + lvNoise(p * 4.3 + 8.1) * 0.15; }
      // Толщина корки: плиты с рваными краями, внутри — складки застывшей плёнки
      float skin(vec2 p) { return lvNoise(p * 3.1) * 0.6 + lvNoise(vec2(p.x * 2.2 + p.y * 7.0, p.y * 2.4 - p.x * 5.0) + lvNoise(p * 1.7) * 3.0) * 0.4; }
      void main() {
        // Течение: корка плывёт от одного берега к другому, у вала её мнёт
        vec2 drift = vec2(time * 0.055, time * 0.034);
        vec2 warp = vec2(lvFbm(vP * 0.8 + time * 0.02), lvFbm(vP * 0.8 + 5.3 - time * 0.017)) - 0.5;
        vec2 q = vP + drift + warp * 0.9;
        float shore = 1.0 - smoothstep(0.0, 0.75, vD + (lvNoise(vP * 2.3 + drift * 3.0) - 0.5) * 0.5);
        // Свежие места: там расплав выходит наверх и корка тонкая
        float fresh = smoothstep(0.52, 0.8, lvFbm(vP * 0.42 - drift * 0.6 + 2.0));
        #ifdef FINE
        float e = vEdge(q * 0.95);
        float e2 = vEdge(q * 2.6 + 4.1);
        #else
        float e = abs(lvNoise(q * 1.3) - 0.5) * 1.6;
        float e2 = 1.0;
        #endif
        float open = 0.05 + 0.1 * fresh + 0.3 * shore;
        float seam = 1.0 - smoothstep(open * 0.35, open, e);
        float thin = (1.0 - smoothstep(0.0, 0.09, e2)) * (0.25 + 0.75 * max(fresh, shore));
        float halo = 1.0 - smoothstep(0.0, open + 0.32, e);
        float sk = skin(q);
        #ifdef FINE
        // Рельеф плёнки ловит отсвет: складки видны и на тёмной корке
        vec2 g = vec2(skin(q + vec2(0.05, 0.0)) - sk, skin(q + vec2(0.0, 0.05)) - sk) / 0.05;
        vec3 n = normalize(vec3(-g.x * 0.5, 1.0, -g.y * 0.5));
        vec3 v = normalize(vE);
        float sheen = pow(max(dot(n, normalize(v + vec3(0.35, 0.8, -0.45))), 0.0), 22.0);
        #else
        float sheen = 0.0;
        #endif
        float breath = 0.86 + 0.14 * sin(time * 1.1 + lvNoise(vP * 0.9 + drift) * 9.0);
        vec3 crust = mix(vec3(0.02, 0.012, 0.011), vec3(0.085, 0.05, 0.042), sk) + vec3(0.11, 0.055, 0.035) * sheen;
        // Под тонкой коркой краснеет жар
        crust += vec3(0.75, 0.1, 0.012) * (halo * halo * 0.65 + fresh * 0.28 * (0.4 + sk) + shore * 0.5);
        vec3 melt = mix(vec3(1.35, 0.24, 0.02), vec3(2.5, 0.98, 0.14), clamp(seam * 0.75 + shore * 0.35 + (sk - 0.5) * 0.5, 0.0, 1.0));
        vec3 col = mix(crust, melt * breath, clamp(seam + thin * 0.7, 0.0, 1.0));
        #ifdef FINE
        // Пузыри: вздулись — лопнули — разошлись кольцом
        for (int i = 0; i < 3; i++) {
          float fi = float(i), k = time * 0.42 + fi * 0.37, id = floor(k), f = fract(k);
          vec2 c = (lvHash2(vec2(id, fi * 7.0 + 1.0)) - 0.5) * 4.6;
          float d = length(vP - c), r = 0.1 + 0.2 * lvHash(vec2(id, fi));
          float dome = (1.0 - smoothstep(0.0, r * min(f * 2.4, 1.0) + 0.01, d)) * (1.0 - smoothstep(0.42, 0.46, f));
          float hole = (1.0 - smoothstep(r * 0.7, r * 1.15, d)) * smoothstep(0.42, 0.46, f) * (1.0 - smoothstep(0.5, 0.95, f));
          float ring = (1.0 - smoothstep(0.0, 0.06, abs(d - r * (1.0 + (f - 0.44) * 2.2)))) * smoothstep(0.42, 0.5, f) * (1.0 - smoothstep(0.55, 0.95, f));
          col = mix(col, vec3(2.0, 0.55, 0.07) * (0.35 + 0.9 * dome), dome * 0.7);
          col = mix(col, vec3(3.2, 1.6, 0.4), hole);
          col += vec3(1.3, 0.4, 0.05) * ring;
        }
        #endif
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}
