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
    m.normalMap = normalFor(rockTex(), 3);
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
