import { GATE_POS, PLAZA, STRUCTURES, WALL_C, WALL_R } from '../data/town';
import { shotBlocked } from '../world';
import type { Game, Player, Target } from './game';

/** Что делать герою-боту в осаде: кого бить, где стоять и насколько далеко от этого места можно отойти. */
export interface SiegePlan {
  target: Target | null;
  /** Куда идти. */
  x: number;
  z: number;
  /** Ближе этого к точке — стоим и дерёмся. */
  hold: number;
  /** Рукопашному разрешено подойти к цели вплотную. */
  chase: boolean;
}

const inWalls = (x: number, z: number) => Math.hypot(x - WALL_C.x, z - WALL_C.z) < WALL_R;
const toPlaza = (o: { x: number; z: number }) => Math.hypot(o.x - PLAZA.x, o.z - PLAZA.z);
/** Стоит на площади — считается в захвате (как в Game.updateCapture). */
const onPlaza = (o: { x: number; z: number }) => toPlaza(o) < PLAZA.r + 0.6;
const isBuild = (t: Target) => t.kind === 'n' && !!t.n.u && STRUCTURES.includes(t.n.u.kind);

/**
 * Тактика героя-бота в осаде. Осаду решает площадь, а не разрушения: штурмующий бьёт ворота, потом идёт в проём и встаёт
 * на площадь, по дороге дерётся только с теми, кто мешает; башни и требушеты сами по себе не цель. Вперёд отряда не
 * лезет: пока свои отстали, а на площади толпа, ждёт их у проёма. Защитник держит двор за воротами, а как только на
 * площадь встал чужой — возвращается на неё: пока там есть защитник, город не взять.
 */
export function siegePlan(g: Game, p: Player, melee: boolean, reach: number): SiegePlan {
  const foes = g.siegeEnemies(p.id);
  const attacker = g.sieges[g.siegeIdx]?.a === p.id;
  const gate = [...g.minions.values()].find((n) => n.u?.kind === 'gate');
  const meIn = inWalls(p.x, p.z);
  const gap = (t: Target) => Math.hypot(t.x - p.x, t.z - p.z) - t.rad;
  // Сквозь целую стену не достать: рукопашным — по ту сторону, стрелкам — без открытой линии огня
  const open = (t: Target) => {
    if (gate && inWalls(t.x, t.z) !== meIn && (melee || gap(t) < 3)) return false;
    return !shotBlocked(p.x, p.z, t.x, t.z, 0.15, g.obstacles);
  };
  const pick = (max: number, score: (t: Target) => number) => {
    let best: Target | null = null;
    let bs = Infinity;
    for (const t of foes) {
      const d = gap(t);
      if (isBuild(t) || d > max) continue;
      const hp = t.kind === 'p' ? t.p.hp / t.p.stats.maxHp : t.kind === 'n' ? t.n.hp / t.n.maxHp : 1;
      const s = d + score(t) - (1 - hp) * 2;
      if (s < bs && open(t)) {
        bs = s;
        best = t;
      }
    }
    return best;
  };
  /** Через стену — только проёмом ворот. */
  const via = (x: number, z: number, hold: number, chase: boolean, target: Target | null): SiegePlan => {
    if (inWalls(x, z) !== meIn && Math.hypot(p.x - GATE_POS.x, p.z - GATE_POS.z) > 1.6) return { target, x: GATE_POS.x, z: GATE_POS.z + (meIn ? -0.4 : 0.4), hold: 0.5, chase: false };
    return { target, x, z, hold, chase };
  };

  if (attacker) {
    if (gate) {
      // Кто выскочил за ворота или стреляет в упор — сперва его, иначе — ворота
      const near = pick(melee ? 4.5 : reach, (t) => (inWalls(t.x, t.z) ? 3 : 0));
      const gt = foes.find((t) => t.kind === 'n' && t.n === gate) ?? null;
      return { target: near ?? gt, x: GATE_POS.x + (melee ? p.ai.strafe * 0.9 : p.ai.strafe * 2.5), z: GATE_POS.z + (melee ? 2.9 : Math.min(reach - 1, 6.5)), hold: 0.6, chase: !!near };
    }
    const here = toPlaza(p);
    const target = pick(melee ? 6 : reach, (t) => (onPlaza(t) ? -4 : Math.max(0, toPlaza(t) - PLAZA.r) * 0.6));
    // Отбились от своих и еле живы, а площадь держат чужие — отходим за проём, из-под башен: если вот-вот
    // подойдёт подкрепление: с ним и вернёмся. Когда флаг почти наш или время на исходе — стоим до конца
    const hp = p.hp / p.stats.maxHp;
    const beaten = g.timer > 30 && g.siegeCap < 0.6 && foes.some((t) => !isBuild(t) && onPlaza(t));
    if (beaten && g.reinforceT < 14 && (hp < 0.25 || (hp < 0.5 && !meIn))) {
      const t = pick(melee ? 3 : reach, () => 0);
      return via(GATE_POS.x + p.ai.strafe * 2, GATE_POS.z + 9, 1.5, false, t);
    }
    // В одиночку на площадь под башни не бежим: ждём отставших своих или подкрепление, если оно вот-вот выйдет из лагеря
    // (но не под конец осады и не когда площадь пуста)
    if (g.timer > 35 && !onPlaza(p) && g.siegeCap < 0.4) {
      let mine = 0, late = 0;
      for (const n of g.minions.values()) if (n.owner === p.id && n.u && n.speed > 0 && n.u.kind !== 'catapult') {
        mine++;
        if (toPlaza(n) > here + 3) late++;
      }
      const guard = foes.filter((t) => !isBuild(t) && toPlaza(t) < 9).length;
      const wait = mine >= 3 ? late > mine * 0.6 && guard >= 2 : guard >= 1 && g.reinforceT < 9 && !meIn;
      if (wait) return { target, x: GATE_POS.x + p.ai.strafe * 1.2, z: GATE_POS.z + (mine >= 3 ? (melee ? 3 : 5) : 12), hold: 1.2, chase: !!target && !inWalls(target.x, target.z) };
    }
    // Стоим на площади; рукопашный отходит только к тем, кто на ней или у самого края
    const foe = target && toPlaza(target) < PLAZA.r + 1.8 ? target : null;
    return via(PLAZA.x, PLAZA.z, melee ? 1.4 : 2.2, !!foe || (!!target && !onPlaza(p) && gap(target) < 2.5), target ?? (onPlaza(p) ? foes.find((t) => gap(t) < reach && open(t)) ?? null : null));
  }

  // Защитник
  const alarm = g.siegeCap > 0 || foes.some((t) => !isBuild(t) && onPlaza(t));
  if (gate && !alarm) {
    const target = pick(melee ? 6 : reach + 2, () => 0);
    return via(PLAZA.x, melee ? 6.2 : 4.6, 1.6, !!target && inWalls(target.x, target.z), target);
  }
  const target = pick(melee ? 9 : reach + 1, (t) => (onPlaza(t) ? -5 : Math.max(0, toPlaza(t) - PLAZA.r) * 0.5));
  return via(PLAZA.x, PLAZA.z + (alarm ? 0 : 1.2), alarm ? 1.6 : 2.4, !!target && inWalls(target.x, target.z) && toPlaza(target) < PLAZA.r + (alarm ? 2 : 3.5), target);
}
