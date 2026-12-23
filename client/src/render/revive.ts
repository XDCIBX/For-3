import * as THREE from 'three';
import type { Particles } from './particles';
import { flatGeo, glowSprite, texMat } from './fxkit';
import { ringTex, runeTex, softTex } from './textures';

/** Знак над павшим: круг помощи на земле, душа-огонёк над телом и дуга подъёма, что замыкается за время помощи. */
export class ReviveView {
  readonly obj = new THREE.Group();
  private rune = new THREE.Mesh(flatGeo, texMat(runeTex(), 0xffc850, 0.6, false));
  private edge = new THREE.Mesh(flatGeo, texMat(ringTex(), 0xffd870, 0.7, false));
  private glow = new THREE.Mesh(flatGeo, texMat(softTex(), 0xffd060, 0.3));
  private soul = new THREE.Group();
  private core = glowSprite(0xffffff, 0.5, 0.95);
  private halo = glowSprite(0xffc850, 1.5, 0.6);
  private arcMat = new THREE.MeshBasicMaterial({ color: 0xffe28a, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide });
  private arc: THREE.Mesh;
  private wings: THREE.Mesh[] = [];
  private t = 0;
  private k = 0;
  private alpha = 0;
  constructor(readonly r: number) {
    this.rune.scale.setScalar(1.25);
    this.edge.scale.setScalar(r);
    this.glow.scale.setScalar(r);
    this.rune.position.y = 0.09;
    this.edge.position.y = 0.08;
    this.glow.position.y = 0.07;
    // Дуга подъёма: кольцо целиком, видимая часть — по числу треугольников
    const g = new THREE.RingGeometry(r * 0.84, r * 0.95, 72, 1, Math.PI / 2, -Math.PI * 2).rotateX(-Math.PI / 2);
    this.arc = new THREE.Mesh(g, this.arcMat);
    this.arc.position.y = 0.12;
    this.arc.renderOrder = 3;
    const wm = texMat(softTex(), 0xfff0c0, 0.8);
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(flatGeo, wm);
      w.scale.set(0.34, 1, 0.12);
      w.position.set(0.3 * s, 0, 0);
      w.rotation.set(0.9, 0, 0.5 * s);
      this.soul.add(w);
      this.wings.push(w);
    }
    this.soul.add(this.halo, this.core);
    this.obj.add(this.glow, this.edge, this.rune, this.arc, this.soul);
  }
  /** on — нужна помощь (идёт бой); k — доля подъёма. */
  update(dt: number, on: boolean, k: number, fx: Particles) {
    this.t += dt;
    this.alpha += ((on ? 1 : 0) - this.alpha) * Math.min(1, dt * 5);
    this.k += (k - this.k) * Math.min(1, dt * 14);
    this.obj.visible = this.alpha > 0.02;
    if (!this.obj.visible) return;
    const a = this.alpha;
    const busy = k > 0;
    const pulse = 0.5 + 0.5 * Math.sin(this.t * (busy ? 9 : 3));
    const o = (m: THREE.Mesh, v: number) => ((m.material as THREE.MeshBasicMaterial).opacity = v * a);
    o(this.rune, 0.5 + pulse * 0.25);
    o(this.edge, 0.45 + pulse * 0.4);
    o(this.glow, busy ? 0.45 : 0.18 + pulse * 0.1);
    this.rune.rotation.y = this.t * (busy ? 2.4 : 0.5);
    this.arc.geometry.setDrawRange(0, Math.round(this.k * 72) * 6);
    this.arcMat.opacity = 0.95 * a;
    this.soul.position.y = 1.5 + Math.sin(this.t * 2) * 0.12 + this.k * 0.5;
    this.wings.forEach((w, i) => (w.rotation.z = (i ? 1 : -1) * (0.5 + Math.sin(this.t * 7) * 0.4)));
    this.core.material.opacity = 0.95 * a;
    this.halo.material.opacity = (0.45 + pulse * 0.25) * a;
    this.halo.scale.setScalar(1.3 + pulse * 0.25 + this.k * 0.9);
    const { x, z } = this.obj.position;
    if (Math.random() < dt * (busy ? 45 : 7)) {
      const q = Math.random() * Math.PI * 2;
      const d = busy ? this.r * 0.9 : 0.5;
      fx.glow({ x: x + Math.cos(q) * d, y: 0.1, z: z + Math.sin(q) * d, vx: busy ? -Math.cos(q) * 1.8 : 0, vy: busy ? 1.7 : 0.9, vz: busy ? -Math.sin(q) * 1.8 : 0, life: 0.9, size: 0.17, color: Math.random() < 0.5 ? 0xffe08a : 0xffffff });
    }
  }
  dispose() {
    this.obj.removeFromParent();
    this.arc.geometry.dispose();
    for (const m of [this.rune, this.edge, this.glow, this.arc, ...this.wings]) (m.material as THREE.Material).dispose();
    this.core.material.dispose();
    this.halo.material.dispose();
  }
}
