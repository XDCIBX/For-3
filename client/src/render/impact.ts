import * as THREE from 'three';
import type { HeroClass, MobKind } from '@game/shared';

/**
 * Попадания по мобам: чем ударили (вид оружия) и по чему (материал тела). От этой пары зависят и искры
 * (`Effects.impact`), и звук (`sfx.impact`): меч по скелету звенит и сыплет костяной крошкой, молот по слизню
 * чавкает и разбрасывает кляксы. Вспышка тела — `HitFlash`, отдача — `Jolt`.
 */

/** Чем ударили: лезвие, тяжёлое, укол или стрела, когти, магия, пуля. */
export type HitKind = 'blade' | 'blunt' | 'pierce' | 'claw' | 'magic' | 'bullet';
/** По чему попали. */
export type BodyMat = 'flesh' | 'bone' | 'slime' | 'fire' | 'scale' | 'wood' | 'fur' | 'armor';

const BY_WEAPON: Record<string, HitKind> = {
  sword: 'blade', axe: 'blade', glaives: 'blade', daggers: 'blade', warblades: 'blade', sickles: 'blade', chakrams: 'blade',
  hammer: 'blunt', flail: 'blunt', gauntlets: 'blunt', knuckles: 'blunt', boneclubs: 'blunt',
  spear: 'pierce', bow: 'pierce', crossbow: 'pierce', recurve: 'pierce', harpbow: 'pierce', repeater: 'pierce', harpoon: 'pierce', katars: 'pierce',
  claws: 'claw',
  // Чародейский клинок стреляет зарядами
  spellblade: 'magic', staff: 'magic', wand: 'magic', orb: 'magic', astrolabe: 'magic', totemstaff: 'magic', tome: 'magic', bell: 'magic', lantern: 'magic', drum: 'magic',
  blunderbuss: 'bullet', handcannon: 'bullet', runerifle: 'bullet', multigun: 'bullet',
};
const BY_CLASS: Record<HeroClass, HitKind> = { warrior: 'blade', mage: 'magic', archer: 'pierce', hunter: 'blade', summoner: 'magic', werewolf: 'claw', dwarf: 'bullet' };

/** Чем бьёт герой: по оружию в руках, без него — по классу. */
export function hitKind(cls: HeroClass | undefined, weapon: string): HitKind {
  return BY_WEAPON[weapon] ?? (cls ? BY_CLASS[cls] : 'magic');
}

export const BODY: Record<MobKind, BodyMat> = {
  slime: 'slime', goblin: 'flesh', skeleton: 'bone', orc: 'armor', troll: 'flesh', ember: 'fire', drake: 'scale', spitter: 'scale', dragon: 'scale',
  direwolf: 'fur', bandit: 'flesh', boar: 'fur', ogre: 'flesh', treant: 'wood',
  spider: 'fur', spiderling: 'fur', egg: 'slime', necro: 'bone', dawn: 'armor', dusk: 'armor',
};

/** Насколько моба сносит ударом: лёгкие отлетают, великаны едва вздрагивают. */
export const PUSH: Record<MobKind, number> = {
  slime: 1.15, goblin: 1.1, skeleton: 1, orc: 0.55, troll: 0.16, ember: 1.1, drake: 0.8, spitter: 0.7, dragon: 0.05, direwolf: 0.8, bandit: 0.95, boar: 0.6, ogre: 0.18, treant: 0.12,
  spider: 0.12, spiderling: 1.2, egg: 0.1, necro: 0.2, dawn: 0.16, dusk: 0.16,
};

const LEVELS = [0.18, 0.42, 0.8];
const clones = new Map<string, THREE.MeshStandardMaterial>();
const WHITE = new THREE.Color(0xfff4e2);

/** Копия общего материала, подсвеченная изнутри: та же программа шейдера, меняется только свечение. */
function lit(m: THREE.MeshStandardMaterial, lv: number): THREE.MeshStandardMaterial {
  const key = `${m.uuid}|${lv}`;
  let c = clones.get(key);
  if (!c) {
    c = m.clone();
    c.onBeforeCompile = m.onBeforeCompile;
    c.customProgramCacheKey = m.customProgramCacheKey;
    c.emissive.copy(m.emissive).multiplyScalar(m.emissiveIntensity).lerp(WHITE, LEVELS[lv]);
    c.emissiveIntensity = 1;
    clones.set(key, c);
  }
  return c;
}

/** Белая вспышка всего тела: на мгновение подменяет материалы частей. */
export class HitFlash {
  private meshes: { m: THREE.Mesh; base: THREE.MeshStandardMaterial }[] | null = null;
  private k = 0;
  private lv = -1;
  constructor(private root: THREE.Object3D) {}

  hit(power = 1) {
    this.k = Math.max(this.k, Math.min(1.25, power));
  }

  update(dt: number) {
    if (this.k <= 0 && this.lv < 0) return;
    this.k = Math.max(0, this.k - dt * 7.5);
    const lv = this.k > 0.72 ? 2 : this.k > 0.38 ? 1 : this.k > 0 ? 0 : -1;
    if (lv === this.lv) return;
    this.lv = lv;
    if (!this.meshes) {
      this.meshes = [];
      this.root.traverse((o) => {
        const m = o as THREE.Mesh;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (m.isMesh && mat && !Array.isArray(mat) && mat.isMeshStandardMaterial) this.meshes!.push({ m, base: mat });
      });
    }
    for (const e of this.meshes) e.m.material = lv < 0 ? e.base : lit(e.base, lv);
  }

  reset() {
    this.k = 0;
    this.update(1);
  }
}

/** Отдача: тело отбрасывает от удара и пружиной возвращает на место (только вид, положение моба не меняется). */
export class Jolt {
  readonly group = new THREE.Group();
  private x = 0;
  private z = 0;
  private vx = 0;
  private vz = 0;
  private twist = 0;
  private vt = 0;
  private squash = 0;
  /** Замирание на месте в миг удара, с. */
  stop = 0;

  /** dx, dz — направление удара в мире, heading — куда повёрнут моб, k — сила. */
  hit(dx: number, dz: number, heading: number, k: number, stop: number) {
    const [s, c] = [Math.sin(heading), Math.cos(heading)];
    const [lx, lz] = [dx * c - dz * s, dx * s + dz * c];
    const lim = 7;
    this.vx = THREE.MathUtils.clamp(this.vx + lx * 5.2 * k, -lim, lim);
    this.vz = THREE.MathUtils.clamp(this.vz + lz * 5.2 * k, -lim, lim);
    this.vt = THREE.MathUtils.clamp(this.vt + (Math.random() - 0.5) * 7 * k, -5, 5);
    this.squash = Math.min(1, Math.max(this.squash, 0.35 + k * 0.6));
    this.stop = Math.max(this.stop, stop);
  }

  update(dt: number) {
    if (this.stop > 0) this.stop -= dt;
    if (!this.x && !this.z && !this.vx && !this.vz && !this.squash) return;
    // Пружина мелкими шагами: на низком FPS не расходится
    for (let left = Math.min(dt, 0.1); left > 0; left -= 0.008) {
      const h = Math.min(0.008, left);
      const K = 150;
      const D = 15;
      this.vx += (-K * this.x - D * this.vx) * h;
      this.vz += (-K * this.z - D * this.vz) * h;
      this.vt += (-K * this.twist - D * this.vt) * h;
      this.x += this.vx * h;
      this.z += this.vz * h;
      this.twist += this.vt * h;
    }
    this.squash = Math.max(0, this.squash - dt * 6);
    if (Math.abs(this.x) + Math.abs(this.z) + Math.abs(this.twist) < 0.002 && Math.abs(this.vx) + Math.abs(this.vz) + Math.abs(this.vt) < 0.03 && this.squash === 0) this.x = this.z = this.twist = this.vx = this.vz = this.vt = 0;
    const g = this.group;
    g.position.set(this.x, 0, this.z);
    // Верх тела запрокидывает в сторону удара сильнее ног
    g.rotation.set(this.z * 1.25, this.twist, -this.x * 1.25);
    const q = Math.sin(this.squash * Math.PI) * 0.14;
    g.scale.set(1 + q, 1 - q, 1 + q);
  }

  reset() {
    this.x = this.z = this.vx = this.vz = this.twist = this.vt = this.squash = this.stop = 0;
    this.group.position.set(0, 0, 0);
    this.group.rotation.set(0, 0, 0);
    this.group.scale.setScalar(1);
  }
}
