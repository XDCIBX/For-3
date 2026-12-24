import * as THREE from 'three';
import { G, toon } from './toon';

/**
 * Сборщик одинаковых деталей умений. Чаща духов, ледяная вспышка, шипы, осколки состоят из десятков и сотен
 * одинаковых камней, стеблей, кристаллов; каждая деталь отдельной командой — это +300…500 отрисовок на залп, и телефон
 * спотыкался, когда в дуэли все применяли всё сразу. Перед кадром детали с одной формой и одним материалом
 * складываются в InstancedMesh: команда одна, картинка та же. Анимация остаётся на самих деталях — здесь только
 * их готовые матрицы.
 */

/** Меньше стольких одинаковых — рисуются сами по себе. */
const MIN = 3;

/** Вид шейдера: собираем только то, что прогрето заранее (`batchSamples`), иначе он компилировался бы прямо в бою. */
const variant = (m: THREE.MeshStandardMaterial, g: THREE.BufferGeometry) =>
  `${m.map ? 1 : 0}${m.normalMap ? 1 : 0}${m.vertexColors ? g.attributes.color?.itemSize ?? 0 : 0}${m.transparent ? 1 : 0}${m.flatShading ? 1 : 0}|${m.side}|${m.alphaTest > 0 ? 1 : 0}`;
const READY = new Set(['00000|0|0', '00010|0|0', '00300|0|0', '00310|0|0']);

/** Образцы для прогрева шейдеров (engine.extras). */
export function batchSamples(): THREE.Object3D[] {
  const tinted = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  tinted.setAttribute('color', new THREE.BufferAttribute(new Float32Array(tinted.attributes.position.count * 3).fill(1), 3));
  const out: THREE.Object3D[] = [];
  for (const vertexColors of [false, true]) for (const transparent of [false, true]) {
    const m = new THREE.InstancedMesh(vertexColors ? tinted : G.box(0.1, 0.1, 0.1), toon(0x808080, { vertexColors, ...(transparent ? { transparent: true, opacity: 0.9 } : {}) }), 1);
    m.setMatrixAt(0, new THREE.Matrix4());
    out.push(m);
  }
  return out;
}

interface Bucket {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  order: number;
  shadow: boolean;
  list: THREE.Mesh[];
}

const EMPTY = new THREE.BufferGeometry();
const C = new THREE.Vector3();
const V = new THREE.Vector3();

export class FxBatch {
  readonly group = new THREE.Group();
  private pool: THREE.InstancedMesh[] = [];
  private buckets = new Map<string, Bucket>();
  /** Детали, которые сейчас рисует сборщик (сами они спрятаны слоем). */
  private taken = new Set<THREE.Mesh>();
  private next = new Set<THREE.Mesh>();

  constructor() {
    this.group.userData.noBake = true;
    this.group.matrixAutoUpdate = false;
  }

  private collect(o: THREE.Object3D) {
    if (!o.visible) return;
    const m = o as THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };
    if (m.isMesh && !m.isInstancedMesh && !m.isSkinnedMesh && !m.castShadow) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat.isMeshStandardMaterial && mat.visible && mat.onBeforeCompile === THREE.Material.prototype.onBeforeCompile && READY.has(variant(mat, m.geometry)) && m.matrixWorld.determinant() > 0) {
        const k = `${m.geometry.uuid}|${mat.uuid}|${m.renderOrder}|${m.receiveShadow ? 1 : 0}`;
        const b = this.buckets.get(k);
        if (b) b.list.push(m);
        else this.buckets.set(k, { geo: m.geometry, mat, order: m.renderOrder, shadow: m.receiveShadow, list: [m] });
      }
    }
    for (const c of o.children) this.collect(c);
  }

  /** Собрать детали этих объектов перед кадром. */
  run(roots: Iterable<THREE.Object3D>, camera: THREE.Camera) {
    this.buckets.clear();
    for (const r of roots) {
      if (!r.visible || !r.parent) continue;
      r.updateMatrixWorld();
      this.collect(r);
    }
    let n = 0;
    this.next.clear();
    for (const b of this.buckets.values()) {
      if (b.list.length < MIN) continue;
      let im = this.pool[n];
      if (!im || im.instanceMatrix.count < b.list.length) {
        if (im) {
          im.removeFromParent();
          im.dispose();
        }
        im = this.pool[n] = new THREE.InstancedMesh(EMPTY, b.mat, Math.max(32, Math.ceil(b.list.length / 32) * 32));
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.frustumCulled = false;
        im.matrixAutoUpdate = false;
        im.raycast = () => {};
        this.group.add(im);
      }
      n++;
      im.geometry = b.geo;
      im.material = b.mat;
      im.renderOrder = b.order;
      im.receiveShadow = b.shadow;
      im.count = b.list.length;
      im.visible = true;
      // Опорная точка — середина группы: по ней движок ставит её в очередь прозрачного
      C.set(0, 0, 0);
      for (const m of b.list) C.add(V.setFromMatrixPosition(m.matrixWorld));
      C.divideScalar(b.list.length);
      im.position.copy(C);
      im.updateMatrix();
      im.matrixWorldNeedsUpdate = true;
      // Прозрачное внутри группы — от дальнего к ближнему, как рисовалось по отдельности
      if (b.mat.transparent) {
        const e = camera.matrixWorldInverse.elements;
        const depth = (m: THREE.Mesh) => m.matrixWorld.elements[12] * e[2] + m.matrixWorld.elements[13] * e[6] + m.matrixWorld.elements[14] * e[10];
        b.list.sort((p, q) => depth(p) - depth(q));
      }
      const a = im.instanceMatrix.array as Float32Array;
      b.list.forEach((m, i) => {
        m.matrixWorld.toArray(a, i * 16);
        a[i * 16 + 12] -= C.x;
        a[i * 16 + 13] -= C.y;
        a[i * 16 + 14] -= C.z;
        this.next.add(m);
        m.layers.mask = 0;
      });
      im.instanceMatrix.clearUpdateRanges();
      im.instanceMatrix.addUpdateRange(0, b.list.length * 16);
      im.instanceMatrix.needsUpdate = true;
    }
    for (let i = n; i < this.pool.length; i++) {
      this.pool[i].visible = false;
      this.pool[i].geometry = EMPTY;
    }
    // Осталось мало одинаковых — деталь снова рисуется сама
    for (const m of this.taken) if (!this.next.has(m)) m.layers.mask = 1;
    [this.taken, this.next] = [this.next, this.taken];
  }
}
