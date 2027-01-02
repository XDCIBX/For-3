import * as THREE from 'three';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';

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
