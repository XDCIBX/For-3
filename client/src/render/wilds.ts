import * as THREE from 'three';
import { DIRE_COATS, WolfBody } from './canine';
import { Boar } from './boar';
import type { Creature, CreatureInput } from './dragons';

/** Звери открытого мира: лютый волк (тело — canine.ts) и вепрь (boar.ts). Склейка — в mobs.ts. */

/** Лютый волк: косматый зверь с оскалом, трёх мастей. */
class DireWolf implements Creature {
  readonly group = new THREE.Group();
  readonly mouth: THREE.Object3D;
  private wolf = new WolfBody(DIRE_COATS[Math.floor(Math.random() * 3)]);

  constructor() {
    this.group.add(this.wolf.group);
    this.mouth = this.wolf.mouth;
    this.group.scale.setScalar(1.12);
  }

  update(dt: number, s: CreatureInput) {
    this.wolf.update(dt, { moving: s.moving, v: s.v ?? 4, windup: s.windup, atk: s.atk });
  }

  die(_dt: number, d: number) {
    this.wolf.die(d);
  }
}

export function buildWild(kind: string): Creature | null {
  if (kind === 'direwolf') return new DireWolf();
  if (kind === 'boar') return new Boar();
  return null;
}

/** Что лепить заранее для вида: у волков — все масти. */
export const wildParts = (kind: string): (() => unknown)[] => (kind === 'direwolf' ? DIRE_COATS.map((c) => () => new WolfBody(c)) : kind === 'boar' ? [() => new Boar()] : []);
