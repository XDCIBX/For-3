// «Человек» для замеров дуэлей: бот прицеливается и жмёт кнопки безошибочно, а живой игрок — нет, поэтому класс, равный
// в руках бота, может оказаться слабым или сильным в руках человека. Пользуется duel-lab.ts (поле pilot у бойца).
//   mash — новичок: бежит к сопернику, держит кнопку удара и жмёт умения, как только они готовы (с запозданием), без уворотов;
//   duel — опытный: ещё и отбегает, пока у соперника облик или клич, рывком уходит от ударов, умения бережёт до подходящего мига.
import type { Game, Player } from '../../shared/src/sim/game';
import { CLASSES } from '../../shared/src/data/classes';
import { PATHS } from '../../shared/src/data/perks';
import type { Rng } from '../../shared/src/rng';

export type Pilot = 'mash' | 'duel';
export interface Hands {
  k: Pilot;
  /** Сколько ещё палец тянется к каждой кнопке; −1 — умение ещё не готово. */
  lag: number[];
  rng: Rng;
  strafe: number;
  think: number;
}
export const newHands = (k: Pilot, rng: Rng): Hands => ({ k, lag: [0, -1, -1, -1, -1], rng, strafe: rng.next() < 0.5 ? 1 : -1, think: 0 });

const MELEE = new Set(['warrior', 'hunter', 'werewolf', 'trader', 'umbra']);

export function fly(g: Game, p: Player, h: Hands, dt: number) {
  if (g.phase !== 'duel' || !p.alive) return;
  const t = g.nearestTarget(p, 60);
  if (!t) return;
  const foe = [...g.players.values()].find((q) => q !== p && !q.spectator)!;
  const melee = MELEE.has(p.cls);
  const smart = h.k === 'duel';
  h.think -= dt;
  const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz) || 0.01;
  if (h.think <= 0) {
    // Рука меняет ход джойстика несколько раз в секунду, не чаще
    h.think = 0.12 + h.rng.next() * 0.13;
    if (h.rng.next() < 0.06) h.strafe *= -1;
    let mx = 0, mz = 0;
    // Опытный не лезет под чужой облик зверя, ворона и клич, пока сам без своего
    const hot = foe.beastT > 0 || foe.demonT > 0 || foe.whirlT > 0 || foe.stormT > 0;
    const mine = p.beastT > 0 || p.demonT > 0 || p.warcryT > 0;
    const flee = smart && ((melee && hot && !mine && p.hp > 0) || (!melee && d < 5));
    if (flee) {
      mx = -dx / d; mz = -dz / d;
      const r = Math.hypot(p.x, p.z);
      // У края арены бежит вдоль него
      if (r > g.bound - 3) { mx = (-p.z / r) * h.strafe - (p.x / r) * 0.5; mz = (p.x / r) * h.strafe - (p.z / r) * 0.5; }
    } else if (melee) {
      if (d > 1.5) { mx = dx / d; mz = dz / d; }
    } else {
      const want = p.cls === 'dwarf' ? 4.5 : 7;
      if (d > want + 1) { mx = dx / d; mz = dz / d; } else if (d < want - 2) { mx = -dx / d; mz = -dz / d; }
      mx += (-dz / d) * h.strafe * 0.7; mz += (dx / d) * h.strafe * 0.7;
      const r = Math.hypot(p.x, p.z);
      if (r > g.bound - 3) { mx -= (p.x / r) * 1.2; mz -= (p.z / r) * 1.2; }
    }
    const l = Math.max(1, Math.hypot(mx, mz));
    g.handle(p.id, { t: 'in', mx: mx / l, mz: mz / l } as never);
  }
  const sk = CLASSES[p.cls].skills;
  for (let s = 4; s >= 1; s--) {
    if (s === 4 && !p.path) continue;
    if (p.cds[s] > 0) { h.lag[s] = -1; continue; }
    if (h.lag[s] < 0) h.lag[s] = smart ? 0.1 + h.rng.next() * 0.25 : 0.2 + h.rng.next() * 0.9;
    if ((h.lag[s] -= dt) > 0) continue;
    h.lag[s] = 0;
    const def = s === 4 ? PATHS[p.path!].skill : sk[s];
    const reach = def.aim === 'self' ? Math.max(def.radius ?? 0, 1.5) : def.range;
    // Облики и клич жмут, сойдясь; остальное — когда соперник в пределах умения
    // Призывы сами добегают до соперника — их зовут издалека
    const far = p.cls === 'summoner' && (s === 1 || s === 2);
    const buff = def.aim === 'self' && (def.radius ?? 0) <= 1.5;
    if (far ? d > 12 : buff ? d > (smart ? 4 : 8) : d - t.rad > reach) continue;
    const escape = p.cls === 'archer' && s === 2;
    if (escape && d > 6) continue;
    // Прыжок и рывок опытный бережёт, чтобы догнать; новичок жмёт и вплотную
    if (smart && melee && s === 1 && d < 2.5) continue;
    const a = escape ? -1 : 0;
    g.handle(p.id, { t: 'cast', s, dx: a * (dx / d), dz: a * (dz / d), d: escape ? 5 : 0 } as never);
    return;
  }
  if (p.cds[0] <= 0 && d - t.rad < sk[0].range + 1) g.handle(p.id, { t: 'cast', s: 0, dx: 0, dz: 0, d: 0 } as never);
}
