/** Движения мобов: стойки, замахи и удары по ключевым позам, способы гибели. */
import * as THREE from 'three';

/**
 * Поза гуманоида. rx < 0 — рука вперёд и вверх, rz > 0 — в сторону; th — куда смотрит оружие относительно корпуса
 * (0 — вверх, π/2 — вперёд, π — вниз): кисть доворачивается сама. yaw > 0 отводит правое плечо назад.
 */
export interface MobPose {
  rx: number;
  rz: number;
  er: number;
  th: number;
  /** Доворот клинка вокруг своей оси: 0 — кромка вперёд, −π/2 — влево (по ходу удара справа). */
  ro: number;
  lx: number;
  lz: number;
  el: number;
  yaw: number;
  lean: number;
  roll: number;
  /** Выпад: левая нога вперёд. */
  stride: number;
  crouch: number;
  head: number;
  hy: number;
}
export const MOB_KEYS: (keyof MobPose)[] = ['rx', 'rz', 'er', 'th', 'ro', 'lx', 'lz', 'el', 'yaw', 'lean', 'roll', 'stride', 'crouch', 'head', 'hy'];

/** Удар: замах (держится, пока моб целится), касание, доводка. */
export interface MobAttack {
  wind: MobPose;
  hit: MobPose;
  end: MobPose;
}
const P = (o: Partial<MobPose>): MobPose => ({ rx: 0, rz: 0.12, er: 0.3, th: 0.8, ro: 0, lx: 0, lz: -0.12, el: 0.4, yaw: 0, lean: 0, roll: 0, stride: 0, crouch: 0.02, head: 0, hy: 0, ...o });

/** Рубка сверху одной рукой. */
const chop: MobAttack = {
  wind: P({ rx: -2.55, rz: 0.3, er: 1.15, th: -1.5, lx: -0.9, lz: -0.3, el: 0.9, yaw: 0.45, lean: -0.26, stride: -0.25, crouch: 0.1, head: 0.12, hy: -0.35 }),
  hit: P({ rx: -1.35, rz: 0, er: 0.08, th: 1.2, lx: 0.45, lz: -0.4, el: 0.8, yaw: -0.4, lean: 0.42, stride: 0.5, crouch: 0.14, head: -0.2, hy: 0.3 }),
  end: P({ rx: -0.8, rz: -0.25, er: 0.25, th: 1.55, lx: 0.5, lz: -0.45, el: 0.9, yaw: -0.6, lean: 0.5, stride: 0.5, crouch: 0.16, head: -0.25, hy: 0.45 }),
};
/** Широкий удар сбоку. */
const sweep: MobAttack = {
  wind: P({ rx: -1.15, rz: 1.35, er: 1.0, th: 0.2, ro: -1.2, lx: -0.9, lz: 0.2, el: 1.1, yaw: 0.95, lean: 0.02, roll: 0.08, stride: -0.35, crouch: 0.14, head: 0, hy: -0.75 }),
  hit: P({ rx: -1.4, rz: 0.25, er: 0.1, th: 1.6, ro: -1.45, lx: 0.2, lz: -0.7, el: 0.7, yaw: -0.25, lean: 0.24, roll: -0.05, stride: 0.4, crouch: 0.12, head: -0.1, hy: 0.2 }),
  end: P({ rx: -1.15, rz: -0.75, er: 0.7, th: 1.5, ro: -1.45, lx: 0.55, lz: -0.8, el: 0.8, yaw: -0.95, lean: 0.2, roll: -0.1, stride: 0.4, crouch: 0.1, head: -0.1, hy: 0.7 }),
};
/** Выпад остриём. */
const stab: MobAttack = {
  wind: P({ rx: 0.6, rz: 0.25, er: 1.85, th: 1.45, lx: -1.1, lz: 0.05, el: 0.7, yaw: 0.7, lean: 0.05, stride: -0.35, crouch: 0.16, head: 0, hy: -0.55 }),
  hit: P({ rx: -1.5, rz: -0.12, er: 0.04, th: 1.6, lx: 0.7, lz: -0.4, el: 0.9, yaw: -0.6, lean: 0.38, stride: 0.75, crouch: 0.16, head: -0.25, hy: 0.45 }),
  end: P({ rx: -1.25, rz: -0.1, er: 0.35, th: 1.6, lx: 0.5, lz: -0.35, el: 0.9, yaw: -0.4, lean: 0.3, stride: 0.6, crouch: 0.12, head: -0.2, hy: 0.3 }),
};
/** Удар обеими руками в землю. */
const smash: MobAttack = {
  wind: P({ rx: -2.75, rz: -0.12, er: 0.75, th: -0.9, lx: -2.7, lz: 0.2, el: 0.95, yaw: 0.12, lean: -0.36, stride: -0.12, crouch: 0.04, head: 0.25 }),
  hit: P({ rx: -1.25, rz: -0.2, er: 0.08, th: 1.2, lx: -1.25, lz: 0.32, el: 0.15, yaw: -0.05, lean: 0.62, stride: 0.35, crouch: 0.26, head: -0.45 }),
  end: P({ rx: -1.05, rz: -0.2, er: 0.12, th: 1.42, lx: -1.05, lz: 0.32, el: 0.2, yaw: -0.05, lean: 0.72, stride: 0.35, crouch: 0.3, head: -0.5 }),
};
/** Хлёсткий удар обеими руками крест-накрест (древень). */
const rake: MobAttack = {
  wind: P({ rx: -1.5, rz: 1.5, er: 0.6, lx: -1.5, lz: -1.5, el: 0.6, lean: -0.2, crouch: 0.02, head: 0.15 }),
  hit: P({ rx: -1.45, rz: 0.05, er: 0.15, lx: -1.45, lz: -0.05, el: 0.15, lean: 0.35, stride: 0.3, crouch: 0.12, head: -0.2 }),
  end: P({ rx: -1.2, rz: -0.6, er: 0.5, lx: -1.2, lz: 0.6, el: 0.5, lean: 0.4, stride: 0.3, crouch: 0.12, head: -0.2 }),
};

export const MOB_ATTACKS: Record<string, MobAttack[]> = {
  goblin: [chop, stab, sweep],
  bandit: [sweep, stab, chop],
  orc: [chop, sweep],
  troll: [smash, sweep, chop],
  ogre: [smash, sweep],
  treant: [smash, rake],
};

/** Способ гибели. */
export type DieKind = 'drop' | 'knees' | 'spin' | 'fly' | 'crumble' | 'timber';
export function pickDeath(kind: string, strong: boolean): DieKind {
  if (kind === 'skeleton') return 'crumble';
  if (kind === 'treant') return 'timber';
  const r = Math.random();
  if (kind === 'troll' || kind === 'ogre') return r < 0.7 ? 'knees' : 'drop';
  if (kind === 'orc') return strong && r < 0.5 ? 'fly' : r < 0.5 ? 'knees' : r < 0.75 ? 'spin' : 'drop';
  if (strong) return r < 0.75 ? 'fly' : 'spin';
  return r < 0.3 ? 'fly' : r < 0.55 ? 'spin' : r < 0.8 ? 'knees' : 'drop';
}

/** Обломок, летящий по дуге с одним отскоком. Координаты — в осях тела. */
export interface Chunk {
  o: THREE.Object3D;
  p: THREE.Vector3;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  /** Поворот, в котором обломок лежит (к нему сходится вращение). */
  lie: THREE.Euler;
  floor: number;
  /** Задержка перед падением: скелет рассыпается сверху вниз. */
  wait: number;
}
const G = 13;
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
/** Положение обломка в момент d: пишет в pos и quat. */
export function chunkAt(c: Chunk, d: number, pos: THREE.Vector3, quat: THREE.Quaternion) {
  const t = Math.max(0, d - c.wait);
  const h0 = c.p.y - c.floor;
  const t1 = (c.v.y + Math.sqrt(Math.max(0, c.v.y * c.v.y + 2 * G * h0))) / G;
  const vb = Math.abs(c.v.y - G * t1) * 0.32;
  const t2 = (2 * vb) / G;
  let y: number;
  let run: number;
  if (t < t1) {
    y = c.p.y + c.v.y * t - (G / 2) * t * t;
    run = t;
  } else {
    const b = Math.min(t - t1, t2);
    y = c.floor + vb * b - (G / 2) * b * b;
    const roll = t - t1;
    run = t1 + 0.35 * (1 - Math.exp(-roll * 4));
  }
  pos.set(c.p.x + c.v.x * run, y, c.p.z + c.v.z * run);
  const k = Math.min(1, t / Math.max(0.05, t1 + t2));
  const s = Math.min(t, t1);
  quat.setFromEuler(_e.set(c.spin.x * s, c.spin.y * s, c.spin.z * s));
  _q.setFromEuler(c.lie);
  quat.slerp(_q, k * k);
}
