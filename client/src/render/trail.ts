import * as THREE from 'three';
import { DETAIL } from './detail';

/**
 * След клинка: лента между остриём и серединой лезвия за последние доли секунды, гаснет к хвосту. Живёт в
 * мировых координатах (родитель двигается — след остаётся на месте), точки между кадрами сглаживаются сплайном.
 */
const MAX = 12;
const SUB = 4;
const LIFE = 0.13;

export class BladeTrail {
  readonly mesh: THREE.Mesh;
  private pts: { t: THREE.Vector3; b: THREE.Vector3; age: number }[] = [];
  private pos: THREE.BufferAttribute;
  private col: THREE.BufferAttribute;
  private color = new THREE.Color(0xffffff);

  constructor() {
    const n = (MAX * SUB + 1) * 2;
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('color', this.col);
    const idx: number[] = [];
    for (let i = 0; i < MAX * SUB; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(idx);
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
    this.mesh.userData.noBake = true;
    this.mesh.userData.noAO = true;
    this.mesh.castShadow = false;
    // Лента в мировых координатах: матрицу родителя не наследует
    this.mesh.matrixAutoUpdate = false;
    this.mesh.matrixWorldAutoUpdate = false;
  }

  setColor(hex: number) {
    this.color.set(hex);
  }

  push(tip: THREE.Vector3, base: THREE.Vector3) {
    const last = this.pts[0];
    // Телепорт (возрождение, смена сцены) — след начинается заново
    if (last && last.t.distanceToSquared(tip) > 9) this.pts.length = 0;
    this.pts.unshift({ t: tip.clone(), b: base.clone(), age: 0 });
    if (this.pts.length > MAX) this.pts.length = MAX;
  }

  update(dt: number) {
    for (const p of this.pts) p.age += dt;
    while (this.pts.length && this.pts[this.pts.length - 1].age > LIFE + 0.05) this.pts.pop();
    const n = this.pts.length;
    this.mesh.visible = n >= 2 && DETAIL.level >= 1;
    if (!this.mesh.visible) return;
    const P = this.pts;
    const cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    let v = 0;
    const at = (i: number) => P[Math.min(n - 1, Math.max(0, i))];
    for (let i = 0; i < n - 1; i++) {
      const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      for (let s = 0; s < SUB + (i === n - 2 ? 1 : 0); s++) {
        const t = s / SUB;
        const age = p1.age + (p2.age - p1.age) * t;
        const a = Math.max(0, 1 - age / LIFE);
        for (const k of ['t', 'b'] as const) {
          this.pos.setXYZ(v, cr(p0[k].x, p1[k].x, p2[k].x, p3[k].x, t), cr(p0[k].y, p1[k].y, p2[k].y, p3[k].y, t), cr(p0[k].z, p1[k].z, p2[k].z, p3[k].z, t));
          // У острия ярче и белее, к рукояти и к хвосту сходит на нет
          const w = k === 't' ? a * 0.55 : 0;
          const al = k === 't' ? a * a * 0.75 : a * 0.05;
          this.col.setXYZW(v, this.color.r + (1 - this.color.r) * w, this.color.g + (1 - this.color.g) * w, this.color.b + (1 - this.color.b) * w, al);
          v++;
        }
      }
    }
    this.mesh.geometry.setDrawRange(0, Math.max(0, v / 2 - 1) * 6);
    this.pos.needsUpdate = true;
    this.col.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
