import * as THREE from 'three';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Мягкое затенение углов и контактов (GTAO) для «ультра»: тень под ногами, в складках, у основания стен и
 * камней. В проход нормалей не попадают частицы, прозрачные и полупрозрачные детали, качающиеся на ветру
 * растения (`material.userData.noAO`) и всё, что помечено `userData.noAO`, — иначе вокруг них были бы ореолы.
 */
export class SceneAO extends GTAOPass {
  constructor(scene: THREE.Scene, camera: THREE.Camera, w: number, h: number) {
    super(scene, camera, w, h);
    this.blendIntensity = 0.9;
    this.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.6, thickness: 1.5, scale: 1.15, samples: 12, distanceFallOff: 0.8 });
    this.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
  }
}

const hiddenCache: THREE.Object3D[] = [];
function skip(o: THREE.Object3D): boolean {
  const any = o as THREE.Object3D & { isPoints?: boolean; isLine?: boolean; isSprite?: boolean; material?: THREE.Material | THREE.Material[] };
  if (any.isPoints || any.isLine || any.isSprite || o.userData.noAO) return true;
  const m = Array.isArray(any.material) ? any.material[0] : any.material;
  if (!m) return false;
  return m.transparent || m.alphaTest > 0 || !!m.userData.noAO || m.blending === THREE.AdditiveBlending || !m.depthWrite;
}
const proto = SceneAO.prototype as unknown as { _overrideVisibility: () => void; _restoreVisibility: () => void; scene: THREE.Scene };
proto._overrideVisibility = function (this: { scene: THREE.Scene }) {
  this.scene.traverseVisible((o) => {
    if (o !== this.scene && skip(o)) hiddenCache.push(o);
  });
  for (const o of hiddenCache) o.visible = false;
};
proto._restoreVisibility = function () {
  for (const o of hiddenCache) o.visible = true;
  hiddenCache.length = 0;
};

/**
 * «Тилт-шифт» (только ультра): кадр резкий в середине и мягко размыт к верхнему и нижнему краю — сцена
 * сверху читается как живая миниатюра. Два прохода размытия (по x и по y), сила растёт от полосы фокуса.
 */
export function tiltShiftPass(dir: 'h' | 'v'): ShaderPass {
  return new ShaderPass({
    name: 'TiltShift',
    uniforms: { tDiffuse: { value: null }, texel: { value: new THREE.Vector2(1 / 1920, 1 / 1080) }, dir: { value: dir === 'h' ? new THREE.Vector2(1, 0) : new THREE.Vector2(0, 1) }, amount: { value: 1.3 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec2 texel, dir;
      uniform float amount;
      varying vec2 vUv;
      void main() {
        // Полоса фокуса чуть ниже середины (герой обычно там); к краям — до amount пикселей на шаг
        float d = abs(vUv.y - 0.47);
        float k = smoothstep(0.3, 0.56, d) * amount;
        if (k < 0.01) { gl_FragColor = texture2D(tDiffuse, vUv); return; }
        vec2 st = dir * texel * k;
        vec4 s = texture2D(tDiffuse, vUv) * 0.1633;
        s += (texture2D(tDiffuse, vUv + st) + texture2D(tDiffuse, vUv - st)) * 0.1531;
        s += (texture2D(tDiffuse, vUv + st * 2.0) + texture2D(tDiffuse, vUv - st * 2.0)) * 0.12245;
        s += (texture2D(tDiffuse, vUv + st * 3.0) + texture2D(tDiffuse, vUv - st * 3.0)) * 0.0918;
        s += (texture2D(tDiffuse, vUv + st * 4.0) + texture2D(tDiffuse, vUv - st * 4.0)) * 0.051;
        gl_FragColor = s;
      }`,
  });
}
