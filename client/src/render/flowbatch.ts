import * as THREE from 'three';
import { FlowMat, SHAPE, flowPack, quadGeo } from './flow';

/**
 * Сборщик слоёв «живой» материи (flow.ts). Залп умений — это до сотни языков, клубов и колец, и каждый уходил своей
 * отрисовкой, хотя шейдер у всех один. Здесь слои выстраиваются от дальнего к ближнему, ровно как их рисовал бы
 * движок, и слой уходит в уже начатую пачку, только если ничего из стоящего между ними не перекрывает его на экране:
 * порядок и картинка прежние, команд в разы меньше.
 */

const PS = new THREE.Matrix4();
const FAR = new THREE.Sphere(new THREE.Vector3(), Infinity);
const FLOATS = 48;
const MIN = 2;

interface Layer {
  m: THREE.Mesh<THREE.BufferGeometry, FlowMat>;
  /** Чужая прозрачная деталь: в пачку не идёт, но место в очереди занимает. */
  alien: boolean;
  /** Середина формы в мире: по ней движок ставит прозрачное в очередь. */
  x: number;
  y: number;
  q: number;
  /** Глубина, по которой сортирует движок (d — от дальнего к ближнему, как у него), и круг на экране. */
  d: number;
  z: number;
  u: number;
  v: number;
  r: number;
}
/** Место в очереди: одиночка или начатая пачка. */
interface Slot {
  key: number;
  list: Layer[];
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}
interface Pack {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  data: THREE.InstancedInterleavedBuffer;
}

function buffer(geo: THREE.InstancedBufferGeometry, cap: number): THREE.InstancedInterleavedBuffer {
  const data = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * FLOATS), FLOATS);
  data.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iM', new THREE.InterleavedBufferAttribute(data, 16, 0));
  for (let i = 0; i < 8; i++) geo.setAttribute(`i${i}`, new THREE.InterleavedBufferAttribute(data, 4, 16 + i * 4));
  // three помнит вместимость прежнего буфера
  delete (geo as unknown as { _maxInstanceCount?: number })._maxInstanceCount;
  return data;
}

function build(base: THREE.BufferGeometry, offset: number, mask: THREE.Texture | null): Pack {
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = base.index;
  for (const k of ['position', 'normal', 'uv']) if (base.attributes[k]) geo.setAttribute(k, base.attributes[k]);
  geo.drawRange = base.drawRange;
  geo.boundingSphere = FAR;
  const data = buffer(geo, 16);
  const mesh = new THREE.Mesh(geo, flowPack(offset, mask));
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false;
  mesh.userData.noAO = mesh.userData.noBake = true;
  mesh.raycast = () => {};
  return { mesh, data };
}

/** Образец для прогрева шейдера (engine.extras). */
export function flowSample(): THREE.Object3D {
  const p = build(quadGeo, 0, null);
  p.mesh.geometry.instanceCount = 1;
  return p.mesh;
}

export class FlowBatch {
  readonly group = new THREE.Group();
  private list: Layer[] = [];
  /** Запас записей: каждый кадр новых объектов не заводим. */
  private spare: Layer[] = [];
  private taken: THREE.Object3D[] = [];
  /** Пачки по форме: в кадре одна форма может понадобиться несколько раз. */
  private packs = new Map<number, { all: Pack[]; used: number }>();

  constructor() {
    this.group.userData.noBake = true;
    this.group.matrixAutoUpdate = false;
  }

  begin() {
    for (const m of this.taken) m.layers.mask = 1;
    for (const l of this.list) this.spare.push(l);
    this.taken.length = this.list.length = this.count = 0;
    for (const p of this.packs.values()) p.used = 0;
  }

  private count = 0;

  add(m: THREE.Object3D, alien = false) {
    const l = this.spare.pop() ?? { m: null!, alien, x: 0, y: 0, q: 0, d: 0, z: 0, u: 0, v: 0, r: 0 };
    l.m = m as Layer['m'];
    l.alien = alien;
    if (!alien) this.count++;
    this.list.push(l);
  }

  /** Где слой на экране; false — его не видно (за краем кадра или уже погас). */
  private locate(l: Layer, e: number[], tx: number, ty: number): boolean {
    const o = PS.elements;
    const m = l.m;
    if (!l.alien && m.material.uniforms.uOp.value < 0.004) return false;
    const g = m.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const s = g.boundingSphere!;
    const c = s.center;
    const w = m.matrixWorld.elements;
    l.x = w[0] * c.x + w[4] * c.y + w[8] * c.z + w[12];
    l.y = w[1] * c.x + w[5] * c.y + w[9] * c.z + w[13];
    l.q = w[2] * c.x + w[6] * c.y + w[10] * c.z + w[14];
    l.z = l.x * e[2] + l.y * e[6] + l.q * e[10] + e[14];
    l.d = o[2] * l.x + o[6] * l.y + o[10] * l.q + o[14];
    // Облака частиц живут своей жизнью: считаем, что они повсюду
    const all = l.alien && ((m as THREE.Object3D as THREE.Points).isPoints || !m.frustumCulled);
    const k = Math.max(w[0] * w[0] + w[1] * w[1] + w[2] * w[2], w[4] * w[4] + w[5] * w[5] + w[6] * w[6], w[8] * w[8] + w[9] * w[9] + w[10] * w[10]);
    const r = s.radius * Math.sqrt(k);
    const near = -l.z - r;
    if (all || !(near > 0.3)) {
      l.u = l.v = 0;
      l.r = Infinity;
      return all || -l.z + r > 0;
    }
    l.u = -(l.x * e[0] + l.y * e[4] + l.q * e[8] + e[12]) / l.z;
    l.v = -(l.x * e[1] + l.y * e[5] + l.q * e[9] + e[13]) / l.z;
    l.r = r / near;
    return Math.abs(l.u) - l.r < tx && Math.abs(l.v) - l.r < ty;
  }

  private key(m: Layer['m']): number {
    const u = m.material.uniforms;
    return m.geometry.id * 2097152 + (u.uShape.value === SHAPE.mark ? (u.uMask.value as THREE.Texture).id * 2 : 0) + (m.material.polygonOffsetFactor ? 1 : 0);
  }

  private pack(k: number, first: Layer['m']): Pack {
    let P = this.packs.get(k);
    if (!P) {
      this.packs.set(k, (P = { all: [], used: 0 }));
      // Форму эффекта освободили — её буферы пропали и у пачек
      const base = first.geometry;
      const gone = () => {
        base.removeEventListener('dispose', gone);
        for (const p of this.packs.get(k)?.all ?? []) {
          p.mesh.removeFromParent();
          p.mesh.geometry.dispose();
          p.mesh.material.dispose();
        }
        this.packs.delete(k);
      };
      base.addEventListener('dispose', gone);
    }
    if (P.used === P.all.length) {
      const u = first.material.uniforms;
      const p = build(first.geometry, first.material.polygonOffsetFactor, u.uShape.value === SHAPE.mark ? u.uMask.value : null);
      this.group.add(p.mesh);
      P.all.push(p);
    }
    return P.all[P.used++];
  }

  private hide(m: THREE.Object3D) {
    m.layers.mask = 0;
    this.taken.push(m);
  }

  private slots: Slot[] = [];

  /** Найти слою место: в начатой пачке, если между ней и концом очереди его ничто не перекрывает, иначе — новое в конце. */
  private place(l: Layer) {
    const key = l.alien ? 0 : this.key(l.m);
    if (key)
      for (let i = this.slots.length - 1; i >= 0; i--) {
        const s = this.slots[i];
        if (s.key === key) {
          s.list.push(l);
          s.u0 = Math.min(s.u0, l.u - l.r);
          s.u1 = Math.max(s.u1, l.u + l.r);
          s.v0 = Math.min(s.v0, l.v - l.r);
          s.v1 = Math.max(s.v1, l.v + l.r);
          return;
        }
        if (l.u + l.r > s.u0 && l.u - l.r < s.u1 && l.v + l.r > s.v0 && l.v - l.r < s.v1 && s.list.some((o) => !((o.u - l.u) ** 2 + (o.v - l.v) ** 2 > (o.r + l.r) ** 2))) break;
      }
    this.slots.push({ key, list: [l], u0: l.u - l.r, u1: l.u + l.r, v0: l.v - l.r, v1: l.v + l.r });
  }

  end(camera: THREE.Camera) {
    if (this.count < MIN) {
      for (const P of this.packs.values()) for (const p of P.all) p.mesh.visible = false;
      return;
    }
    const e = camera.matrixWorldInverse.elements;
    const pr = camera.projectionMatrix.elements;
    PS.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    // Сдвиг кадра (камера боя смотрит чуть мимо середины) — запасом
    const tx = (1 + Math.abs(pr[8])) / pr[0];
    const ty = (1 + Math.abs(pr[9])) / pr[5];
    let n = 0;
    for (const l of this.list) {
      if (this.locate(l, e, tx, ty)) this.list[n++] = l;
      else {
        if (!l.alien) this.hide(l.m);
        this.spare.push(l);
      }
    }
    this.list.length = n;
    const L = this.list;
    // Как у движка: сперва порядок слоя, затем от дальнего к ближнему
    L.sort((p, q) => p.m.renderOrder - q.m.renderOrder || q.d - p.d || p.m.id - q.m.id);
    const slots = this.slots;
    for (let i = 0; i < L.length; ) {
      const order = L[i].m.renderOrder;
      slots.length = 0;
      for (; i < L.length && L[i].m.renderOrder === order; i++) this.place(L[i]);
      // Слои одного удара часто стоят в одной точке, и очередь между ними решал номер детали. У пачки номер свой,
      // поэтому в такой точке сдвигаем пачки на волосок: каждую — на её место
      for (let a = 0; a < slots.length; ) {
        let b = a + 1;
        while (b < slots.length && slots[b].list[0].d === slots[a].list[0].d) b++;
        let base = a;
        let mixed = false;
        for (let k = a; k < b; k++) {
          if (!slots[k].key) base = k;
          else if (slots[k].list.length >= MIN) mixed = true;
        }
        if (mixed)
          for (let k = a; k < b; k++) {
            const s = slots[k];
            if (s.key && (s.list.length >= MIN || k !== base)) this.fill(this.pack(s.key, s.list[0].m), s.list, (k - base) * 1e-4, e);
          }
        a = b;
      }
    }
    for (const P of this.packs.values()) for (let i = P.used; i < P.all.length; i++) P.all[i].mesh.visible = false;
  }

  private fill(p: Pack, list: Layer[], shift: number, e: number[]) {
    const n = list.length;
    if (p.data.count < n) p.data = buffer(p.mesh.geometry, Math.ceil(n / 16) * 32);
    const a = p.data.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const m = list[i].m;
      const u = m.material.uniforms;
      let j = i * FLOATS;
      const w = m.matrixWorld.elements;
      for (let q = 0; q < 16; q++) a[j + q] = w[q];
      j += 16;
      a[j] = u.uSeed.value;
      a[j + 1] = u.uA.value;
      a[j + 2] = u.uB.value;
      a[j + 3] = u.uErode.value;
      a[j + 4] = u.uSoft.value;
      a[j + 5] = u.uAdd.value;
      a[j + 6] = u.uOp.value;
      a[j + 7] = u.uWarp.value;
      a[j + 8] = u.uTurn.value;
      a[j + 9] = u.uShape.value;
      a[j + 10] = u.uBias.value;
      a[j + 11] = u.uHeat.value;
      a[j + 12] = u.uRep.value.x;
      a[j + 13] = u.uRep.value.y;
      a[j + 14] = u.uFlow.value.x;
      a[j + 15] = u.uFlow.value.y;
      u.uChan.value.toArray(a, j + 16);
      u.uDark.value.toArray(a, j + 20);
      a[j + 23] = u.uSpin.value;
      u.uMid.value.toArray(a, j + 24);
      a[j + 27] = u.uBill.value;
      u.uHot.value.toArray(a, j + 28);
      this.hide(m);
    }
    p.data.clearUpdateRanges();
    p.data.addUpdateRange(0, n * FLOATS);
    p.data.needsUpdate = true;
    p.mesh.geometry.instanceCount = n;
    p.mesh.renderOrder = list[0].m.renderOrder;
    // Место в очереди прозрачного — у самого дальнего слоя пачки
    p.mesh.matrixWorld.setPosition(list[0].x + e[2] * shift, list[0].y + e[6] * shift, list[0].q + e[10] * shift);
    p.mesh.visible = true;
  }
}
