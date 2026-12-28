import * as THREE from 'three';
import { FOCUS, TIME } from './toon';
import type { Particles } from './particles';

export interface Stage {
  readonly name: string;
  readonly scene: THREE.Scene;
  readonly sun: THREE.DirectionalLight | null;
  update(dt: number, fx: Particles): void;
  /** Нужно ли перерисовать статичную карту теней при активации. */
  shadowsDirty: boolean;
  /** Сцена строится по частям: следующая часть; пусто — готова. */
  building?: Generator<void> | null;
}

/** Достроить сцену сразу (понадобилась раньше, чем её успели подготовить). */
export function finishStage(s: Stage) {
  while (s.building) if (s.building.next().done) s.building = null;
}

export function skyTexture(top: string, mid: string, bottom: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, top);
  gr.addColorStop(0.55, mid);
  gr.addColorStop(1, bottom);
  g.fillStyle = gr;
  g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Окружение для отражений и рассеянного света: процедурное небо
 * (верх, горизонт, низ и яркое пятно солнца), свёрнутое в PMREM один раз на сцену.
 */
export function makeEnvironment(renderer: THREE.WebGLRenderer, top: string, horizon: string, bottom: string, sun: string, sunAt: [number, number] = [0.3, 0.32]): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, top);
  gr.addColorStop(0.48, horizon);
  gr.addColorStop(0.52, horizon);
  gr.addColorStop(1, bottom);
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 128);
  const sg = g.createRadialGradient(sunAt[0] * 256, sunAt[1] * 128, 0, sunAt[0] * 256, sunAt[1] * 128, 34);
  sg.addColorStop(0, sun);
  sg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sg;
  g.fillRect(0, 0, 256, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromEquirectangular(tex).texture;
  pm.dispose();
  tex.dispose();
  return env;
}

export function makeSun(intensity: number, color: number, pos: [number, number, number], extent: number, mapSize: number): THREE.DirectionalLight {
  const sun = new THREE.DirectionalLight(color, intensity);
  sun.position.set(...pos);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mapSize, mapSize);
  const cam = sun.shadow.camera;
  cam.left = -extent;
  cam.right = extent;
  cam.top = extent;
  cam.bottom = -extent;
  cam.near = 1;
  cam.far = 160;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  sun.target.position.set(0, 0, 0);
  return sun;
}

/** Шейдер вихря портала. */
export function portalMaterial(c1: number, c2: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { time: TIME, c1: { value: new THREE.Color(c1) }, c2: { value: new THREE.Color(c2) } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform vec3 c1;
      uniform vec3 c2;
      varying vec2 vUv;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float clouds(vec2 p) { return vnoise(p) * 0.55 + vnoise(p * 2.1 + 7.3) * 0.3 + vnoise(p * 4.3 + 1.7) * 0.15; }
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float a = atan(p.y, p.x);
        // Воронка: чем ближе к середине, тем туже закручено; два слоя с разной скоростью дают глубину
        float t1 = a + 2.4 / (r + 0.42) - time * 0.55, t2 = a + 3.6 / (r + 0.5) - time * 0.95;
        float n1 = clouds(vec2(cos(t1), sin(t1)) * (1.4 + r * 1.9) + time * 0.12);
        float n2 = clouds(vec2(cos(t2), sin(t2)) * (2.2 + r * 3.2) - time * 0.2 + 9.0);
        float arms = pow(0.5 + 0.5 * sin(t1 * 3.0 + n2 * 3.4), 2.0);
        float body = smoothstep(0.25, 0.85, n1 * 0.7 + arms * 0.5);
        vec3 col = mix(c1 * 0.12, c1 * 0.95, body);
        col = mix(col, c2 * 1.1, smoothstep(0.5, 0.95, n2 * 0.75 + arms * 0.4) * 0.85);
        // Яркие нити вихря и свет из глубины
        col += (c2 + 0.35) * pow(max(0.0, 1.0 - abs(n2 - 0.52) * 9.0), 3.0) * (0.25 + 0.5 * arms) * 0.8;
        col += mix(c2, vec3(1.0), 0.65) * exp(-r * r * 13.0) * (1.05 + 0.15 * sin(time * 2.1));
        // Кромка тлеет у самого камня
        float rim = smoothstep(0.7, 0.97, r + (n2 - 0.5) * 0.16);
        col += c2 * rim * rim * 0.9;
        gl_FragColor = vec4(col, smoothstep(1.0, 0.965, r));
        #include <colorspace_fragment>
      }`,
    transparent: true,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
  });
}

export function canvasLabel(text: string, opts: { font?: string; color?: string; bg?: string; w?: number; h?: number; stroke?: string } = {}): THREE.CanvasTexture {
  const w = opts.w ?? 512;
  const h = opts.h ?? 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  if (opts.bg) {
    g.fillStyle = opts.bg;
    g.fillRect(0, 0, w, h);
  }
  let px = Math.round(h * 0.55);
  const font = () => opts.font ?? `900 ${px}px Rubik, sans-serif`;
  g.font = font();
  // Длинный перевод или имя — мельче, а не за край
  const room = w - h * 0.16;
  const tw = g.measureText(text).width;
  if (!opts.font && tw > room) {
    px = Math.max(12, Math.floor((px * room) / tw));
    g.font = font();
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (opts.stroke) {
    g.lineWidth = h * 0.08;
    g.strokeStyle = opts.stroke;
    g.lineJoin = 'round';
    g.strokeText(text, w / 2, h / 2 + 2);
  }
  g.fillStyle = opts.color ?? '#fff';
  g.fillText(text, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Парящие частицы вокруг героя: пыльца в лучах солнца на острове, искры и пепел в логове. Всё движение — в
 * шейдере (никакой работы процессора): точки зациклены в коробке вокруг фокуса камеры, плавно гаснут у её краёв.
 */
export function motes(o: { count: number; color: number; color2?: number; size: number; area: number; height: number; rise: number; drift: number; additive?: boolean; flicker?: number }): THREE.Points {
  const n = o.count;
  const seed = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  const m = new THREE.ShaderMaterial({
    uniforms: {
      time: TIME,
      focus: FOCUS,
      c1: { value: new THREE.Color(o.color) },
      c2: { value: new THREE.Color(o.color2 ?? o.color) },
      size: { value: o.size },
      area: { value: o.area },
      height: { value: o.height },
      rise: { value: o.rise },
      drift: { value: o.drift },
      flicker: { value: o.flicker ?? 0.5 },
      pxScale: MOTE_PX,
    },
    vertexShader: /* glsl */ `
      attribute vec4 seed;
      uniform float time, area, height, rise, drift, size, pxScale;
      uniform vec3 focus;
      varying float vA;
      varying float vMix;
      void main() {
        float sp = 0.6 + seed.w * 0.8;
        vec3 p;
        p.x = seed.x * area + sin(time * 0.37 * sp + seed.y * 30.0) * drift + time * drift * 0.15;
        p.z = seed.y * area + cos(time * 0.31 * sp + seed.x * 25.0) * drift;
        p.y = seed.z * height + time * rise * sp;
        // Зацикливаем вокруг фокуса камеры
        vec3 base = focus - vec3(area * 0.5, 0.0, area * 0.5);
        p.xz = base.xz + mod(p.xz - base.xz, area);
        p.y = mod(p.y, height);
        float edge = min(min(p.x - base.x, base.x + area - p.x), min(p.z - base.z, base.z + area - p.z)) / (area * 0.18);
        vA = clamp(edge, 0.0, 1.0) * smoothstep(0.0, height * 0.15, p.y) * (1.0 - smoothstep(height * 0.7, height, p.y));
        vMix = seed.w;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = size * (0.6 + seed.x * 0.8) * projectionMatrix[1][1] * pxScale / max(0.5, -mv.z);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 c1, c2;
      uniform float time, flicker;
      varying float vA;
      varying float vMix;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d) * 2.0;
        if (r > 1.0) discard;
        float k = pow(1.0 - r, 1.8);
        float tw = 1.0 - flicker + flicker * (0.5 + 0.5 * sin(time * (3.0 + vMix * 5.0) + vMix * 40.0));
        gl_FragColor = vec4(mix(c1, c2, vMix), k * vA * tw);
      }`,
    transparent: true,
    depthWrite: false,
    blending: o.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  pts.userData.noAO = true;
  return pts;
}
/** Половина высоты кадра в пикселях — размер точек в мировых единицах (движок обновляет при смене размера). */
export const MOTE_PX = { value: 540 };
