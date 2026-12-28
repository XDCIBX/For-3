import * as THREE from 'three';

/**
 * Сборщик плоских картинок персонажей: полоски здоровья, круглые тени под ногами, мягкие ореолы. У каждого героя и
 * моба их до десятка, и каждая уходила на видеокарту своей командой: толпа из сорока мобов — это под двести лишних
 * отрисовок. Перед кадром картинки с одним рисунком и одним смешиванием складываются в общий буфер и рисуются разом.
 * Сами спрайты живут как раньше (их двигают, красят, прячут) — здесь только читаются готовые матрицы и цвета.
 */

/** Меньше стольких — рисуются сами. */
const MIN = 2;
/** Раз во столько кадров заново смотрим, какие картинки есть у персонажа. */
const RELOOK = 24;
const STRIDE = 12;

type Pic = THREE.Object3D & { material: THREE.SpriteMaterial | THREE.MeshBasicMaterial; center?: THREE.Vector2 };
interface Item {
  o: Pic;
  b: Bucket;
  z: number;
}
interface Bucket {
  flat: boolean;
  map: THREE.Texture;
  proto: THREE.SpriteMaterial | THREE.MeshBasicMaterial;
  order: number;
  sort: boolean;
  /** Собственная корзина одного персонажа — уходит вместе с ним. */
  own: string;
  list: Item[];
  mesh: THREE.Mesh | null;
  data: THREE.InstancedInterleavedBuffer | null;
}

const vertexShader = /* glsl */ `
attribute vec4 iA;
attribute vec4 iB;
attribute vec4 iC;
varying vec2 vPic;
varying vec4 vTint;
#include <common>
#include <fog_pars_vertex>
void main() {
  vPic = uv;
  vTint = iC;
  #ifdef PIC_FLAT
    vec4 mvPosition = viewMatrix * vec4(iA.xyz + vec3(iB.x, 0.0, iB.y) * position.x - vec3(iB.z, 0.0, iB.w) * position.y, 1.0);
  #else
    vec4 mvPosition = viewMatrix * vec4(iA.xyz, 1.0);
    vec2 p = (position.xy - (iB.zw - 0.5)) * iB.xy;
    float c = cos(iA.w), s = sin(iA.w);
    mvPosition.xy += vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  #endif
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const fragmentShader = /* glsl */ `
uniform sampler2D map;
varying vec2 vPic;
varying vec4 vTint;
#include <common>
#include <fog_pars_fragment>
void main() {
  gl_FragColor = vTint * texture2D(map, vPic);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

function material(b: Pick<Bucket, 'flat' | 'map' | 'proto'>): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    defines: b.flat ? { PIC_FLAT: '' } : {},
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), map: { value: b.map } },
    transparent: true,
    depthWrite: false,
    depthTest: b.proto.depthTest,
    blending: b.proto.blending,
    fog: true,
    toneMapped: b.proto.toneMapped,
  });
  m.userData.noAO = true;
  return m;
}

const QUAD = new THREE.PlaneGeometry(1, 1);
function build(b: Pick<Bucket, 'flat' | 'map' | 'proto' | 'order'>, cap: number): [THREE.Mesh, THREE.InstancedInterleavedBuffer] {
  const geo = new THREE.InstancedBufferGeometry();
  // Свои копии: освобождая форму, движок удаляет и её буферы, а общие оставили бы соседей без картинки
  geo.index = QUAD.index!.clone();
  geo.setAttribute('position', QUAD.attributes.position.clone());
  geo.setAttribute('uv', QUAD.attributes.uv.clone());
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  const data = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * STRIDE), STRIDE);
  data.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iA', new THREE.InterleavedBufferAttribute(data, 4, 0));
  geo.setAttribute('iB', new THREE.InterleavedBufferAttribute(data, 4, 4));
  geo.setAttribute('iC', new THREE.InterleavedBufferAttribute(data, 4, 8));
  const mesh = new THREE.Mesh(geo, material(b));
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false;
  mesh.renderOrder = b.order;
  mesh.userData.noAO = mesh.userData.noBake = true;
  mesh.raycast = () => {};
  return [mesh, data];
}

/** Образцы для прогрева шейдеров (engine.extras). */
export function flatSamples(): THREE.Object3D[] {
  const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  t.needsUpdate = true;
  const out: THREE.Object3D[] = [];
  for (const flat of [false, true]) for (const toneMapped of flat ? [true] : [true, false]) {
    const [m] = build({ flat, map: t, proto: new THREE.MeshBasicMaterial({ transparent: true, toneMapped }), order: 0 }, 1);
    (m.geometry as THREE.InstancedBufferGeometry).instanceCount = 1;
    out.push(m);
  }
  return out;
}

export class FlatBatch {
  readonly group = new THREE.Group();
  private roots = new Map<THREE.Object3D, { seen: number; look: number; items: Item[] }>();
  private buckets = new Map<string, Bucket>();
  private n = 0;

  constructor() {
    this.group.userData.noBake = this.group.userData.batch = true;
    this.group.matrixAutoUpdate = false;
  }

  private find(root: THREE.Object3D): Item[] {
    const items: Item[] = [];
    root.traverse((x) => {
      const o = x as Pic;
      const sp = (o as unknown as THREE.Sprite).isSprite;
      const mat = o.material as THREE.SpriteMaterial;
      if (!(sp ? mat.map && mat.sizeAttenuation : o.name === 'blob') || mat.alphaTest > 0 || mat.depthWrite) return;
      // Обычное смешивание зависит от порядка: картинки разных персонажей не смешиваем в одну очередь
      const own = sp && mat.blending === THREE.NormalBlending && mat.depthTest && o.renderOrder === 0;
      const k = `${sp ? 's' : 'f'}|${mat.map!.uuid}|${mat.blending}|${mat.depthTest ? 1 : 0}|${mat.toneMapped ? 1 : 0}|${o.renderOrder}|${own ? root.uuid : ''}`;
      let b = this.buckets.get(k);
      if (!b) this.buckets.set(k, (b = { flat: !sp, map: mat.map!, proto: mat, order: o.renderOrder, sort: mat.blending === THREE.NormalBlending, own: own ? k : '', list: [], mesh: null, data: null }));
      items.push({ o, b, z: 0 });
    });
    return items;
  }

  /** Собрать картинки персонажей. Матрицы мира уже посчитаны. */
  run(roots: Iterable<THREE.Object3D>, camera: THREE.Camera) {
    this.n++;
    for (const b of this.buckets.values()) b.list.length = 0;
    const e = camera.matrixWorldInverse.elements;
    for (const root of roots) {
      let r = this.roots.get(root);
      if (!r || r.look <= this.n) {
        if (r) for (const i of r.items) i.o.layers.mask = 1;
        this.roots.set(root, (r = { seen: 0, look: this.n + RELOOK + (root.id % 8), items: this.find(root) }));
      }
      r.seen = this.n;
      if (!root.visible) continue;
      for (const i of r.items) {
        let p: THREE.Object3D | null = i.o;
        while (p && p !== root && p.visible) p = p.parent;
        if (p !== root) continue;
        const w = i.o.matrixWorld.elements;
        i.z = w[12] * e[2] + w[13] * e[6] + w[14] * e[10];
        i.b.list.push(i);
      }
    }
    for (const [root, r] of this.roots)
      if (r.seen !== this.n) {
        for (const i of r.items) {
          i.o.layers.mask = 1;
          if (i.b.own) this.drop(i.b);
        }
        this.roots.delete(root);
      }
    for (const b of this.buckets.values()) {
      const L = b.list;
      if (L.length < MIN) {
        if (L.length) L[0].o.layers.mask = 1;
        if (b.mesh) b.mesh.visible = false;
        continue;
      }
      if (b.sort) L.sort((p, q) => p.z - q.z);
      if (!b.data || b.data.count < L.length) {
        if (b.mesh) this.free(b.mesh);
        [b.mesh, b.data] = build(b, Math.ceil(L.length / 16) * 16);
        this.group.add(b.mesh);
      }
      const a = b.data.array as Float32Array;
      let cx = 0, cy = 0, cz = 0;
      for (let n = 0; n < L.length; n++) {
        const { o } = L[n];
        const w = o.matrixWorld.elements, m = o.material, j = n * STRIDE;
        cx += a[j] = w[12];
        cy += a[j + 1] = w[13];
        cz += a[j + 2] = w[14];
        if (b.flat) {
          a[j + 3] = 0;
          a[j + 4] = w[0];
          a[j + 5] = w[2];
          a[j + 6] = w[8];
          a[j + 7] = w[10];
        } else {
          a[j + 3] = (m as THREE.SpriteMaterial).rotation;
          a[j + 4] = Math.hypot(w[0], w[1], w[2]);
          a[j + 5] = Math.hypot(w[4], w[5], w[6]);
          a[j + 6] = o.center!.x;
          a[j + 7] = o.center!.y;
        }
        a[j + 8] = m.color.r;
        a[j + 9] = m.color.g;
        a[j + 10] = m.color.b;
        a[j + 11] = m.visible ? m.opacity : 0;
        o.layers.mask = 0;
      }
      b.data.clearUpdateRanges();
      b.data.addUpdateRange(0, L.length * STRIDE);
      b.data.needsUpdate = true;
      const mesh = b.mesh!;
      (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = L.length;
      // Место в очереди прозрачного — середина собранного
      mesh.matrixWorld.setPosition(cx / L.length, cy / L.length, cz / L.length);
      mesh.visible = true;
    }
  }

  private free(m: THREE.Mesh) {
    m.removeFromParent();
    m.geometry.dispose();
    (m.material as THREE.Material).dispose();
  }

  private drop(b: Bucket) {
    if (b.mesh) this.free(b.mesh);
    b.mesh = b.data = null;
    b.list.length = 0;
    this.buckets.delete(b.own);
  }
}
