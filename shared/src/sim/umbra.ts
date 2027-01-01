import { PLAYER_RADIUS } from '../constants';
import { STRUCTURES } from '../data/town';
import { resolveCollision } from '../world';
import type { Game, Player, Target, Zone } from './game';
import { alliesOf, around, dist, duelCard, has, kv, pathPower, pull, pv, r2 } from './perks';

/**
 * Тень: удар в спину, шаг сквозь тень, дым и невидимость, ножи на нитках, двойники, часы полуночи и ночной зверь.
 * Числа карточек — в data/perks.ts.
 */

/** Насколько сильнее удар в спину; «Полуночник» — ещё сверх того. */
const BACKSTAB = 0.35;
const BACKSTAB_PATH = 0.25;
/** Первый удар из невидимости: во сколько раз сильнее (в дуэли — скромнее). */
const AMBUSH = 1.8;
const AMBUSH_DUEL = 1.35;
/** Дым: сколько прибавляет к уклонению союзникам внутри. */
export const SMOKE_DODGE = 0.2;
/** Шаг сквозь тень: сколько длится. Клиент — render/umbrafx.ts. */
const SLIP = 0.15;
/** Удар шага и ножей: доля силы умений. */
const SLIP_HIT = 1.7;
const THREAD_HIT = 1.5;
/** Ножи на нитках: разлёт, миг на месте, возврат. Клиент — те же числа. */
export const THREAD_OUT = 0.35;
export const THREAD_HOLD = 0.3;
export const THREAD_BACK = 0.4;

/** Стоит ли герой у врага за спиной. */
export function behind(p: Player, t: Target): boolean {
  if (t.kind === 'n' && t.n.speed === 0) return false;
  const rot = t.kind === 'm' ? t.m.rot : t.kind === 'p' ? t.p.rot : t.n.rot;
  const dx = p.x - t.x;
  const dz = p.z - t.z;
  return (dx * Math.sin(rot) + dz * Math.cos(rot)) / (Math.hypot(dx, dz) || 1) < -0.2;
}

/** Во сколько раз сильнее этот удар Тени: в спину, по раненому. direct — удар клинком, а не ножом издалека. */
export function umbraHit(p: Player, t: Target, direct: boolean): number {
  const night = p.path === 'midnight';
  let k = direct && behind(p, t) ? 1 + BACKSTAB + (night ? BACKSTAB_PATH : 0) : 1;
  if (night) {
    const left = t.kind === 'm' ? t.m.hp / t.m.maxHp : t.kind === 'p' ? t.p.hp / t.p.stats.maxHp : 1;
    if (left < 1 / 3) k *= 1.25;
  }
  return k;
}

/** Прибавка первого удара из невидимости. */
export const ambush = (g: Game, p: Player): number => (g.phase === 'duel' ? AMBUSH_DUEL : AMBUSH) + kv(g, p, 'u_cloak') / 100;

/** Тень показалась: следующие мгновения её удар сильнее, а дым не спрячет её сразу снова. */
export function unveil(p: Player) {
  p.veilT = 0;
  p.bareT = 1.2;
  p.ambushT = 0.36;
  p.cloak = has(p, 'u_cloak');
}

/** Точка за спиной врага. */
function backOf(g: Game, p: Player, t: Target): { x: number; z: number } {
  const rot = t.kind === 'm' ? t.m.rot : t.kind === 'p' ? t.p.rot : t.n.rot;
  const r = t.rad + PLAYER_RADIUS + 0.35;
  const pos = { x: t.x - Math.sin(rot) * r, z: t.z - Math.cos(rot) * r };
  resolveCollision(pos, PLAYER_RADIUS, g.obstacles, g.bound);
  // За спиной стена — встаём с той стороны, откуда пришли
  if (Math.hypot(pos.x - t.x, pos.z - t.z) < t.rad + 0.2) {
    const d = dist(p, t) || 1;
    pos.x = t.x + ((p.x - t.x) / d) * r;
    pos.z = t.z + ((p.z - t.z) / d) * r;
    resolveCollision(pos, PLAYER_RADIUS, g.obstacles, g.bound);
  }
  return pos;
}

/** Шаг сквозь тень к врагу у точки (или просто в неё): left — сколько ещё врагов навестить следом. */
export function blink(g: Game, p: Player, tx: number, tz: number, reach: number, mult: number, left: number, seen = new Set<number | string>()): boolean {
  let best: Target | null = null;
  let bd = reach;
  for (const t of g.targetsFor(p)) {
    if (seen.has(g.targetId(t)) || (t.kind === 'n' && t.n.u && STRUCTURES.includes(t.n.u.kind)) || (t.kind === 'p' && t.p.veilT > 0)) continue;
    const d = Math.hypot(t.x - tx, t.z - tz) - t.rad;
    if (d < bd) {
      bd = d;
      best = t;
    }
  }
  if (!best && seen.size) return false;
  const at = best ? backOf(g, p, best) : { x: tx, z: tz };
  p.dash = { vx: (at.x - p.x) / SLIP, vz: (at.z - p.z) / SLIP, t: SLIP - 0.001, hit: seen, kind: 'slip', left, mult, ...(best ? { to: g.targetId(best) } : {}) };
  p.invulnT = Math.max(p.invulnT, SLIP + 0.15);
  g.events.push({ e: 'fx', k: 'slip', fx: r2(p.x), fz: r2(p.z), x: r2(at.x), z: r2(at.z), pid: p.id });
  return true;
}

/** Тень вынырнула: удар сзади, затем — к следующему врагу, если есть карточка. */
export function slipLand(g: Game, p: Player, dash: NonNullable<Player['dash']>, pos: { x: number; z: number }) {
  resolveCollision(pos, PLAYER_RADIUS, g.obstacles, g.bound);
  p.x = pos.x;
  p.z = pos.z;
  const t = dash.to === undefined ? undefined : g.targetsFor(p).find((q) => g.targetId(q) === dash.to);
  if (t && dist(t, pos) - t.rad < 5) {
    const at = backOf(g, p, t);
    p.x = at.x;
    p.z = at.z;
    p.rot = Math.atan2(t.x - p.x, t.z - p.z);
    p.faceT = 0.4;
    dash.hit.add(dash.to!);
    g.sneak(() => g.hit(p, t, dash.mult ?? SLIP_HIT, { slow: 0.35, slowT: 1.5 }));
    // Клинки достают и тех, кто стоит вплотную
    g.tagged('feral', () => {
      for (const q of around(g, p, t.x, t.z, 1.9)) if (g.targetId(q) !== dash.to) g.hit(p, q, (dash.mult ?? SLIP_HIT) * 0.5, { slow: 0.35, slowT: 1.5 });
    });
  }
  g.events.push({ e: 'fx', k: 'slipout', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), pid: p.id, ...(t ? { r: 1 } : {}) });
  if (t && dash.left) blink(g, p, p.x, p.z, 7.5, (pv(p, 'u_cross', 1) / 100) * SLIP_HIT * duelCard(g, 'u_cross'), dash.left - 1, dash.hit);
}

/** Базовые умения Тени (сами уколы — в Game.useSkill). */
export function umbraSkill(g: Game, p: Player, s: number, tx: number, tz: number) {
  const duel = g.phase === 'duel';
  if (s === 1) {
    if (has(p, 'u_gift')) g.addZone('gift', p.id, p.x, p.z, 2.7, 0, 0.6, kv(g, p, 'u_gift') / 100).tag = 'heavy';
    blink(g, p, tx, tz, 3.2, SLIP_HIT, pv(p, 'u_cross'));
  } else if (s === 2) {
    for (const t of around(g, p, p.x, p.z, 3.6)) g.hit(p, t, 0.8, { slow: 0.4, slowT: 2 });
    g.addZone('smoke', p.id, p.x, p.z, 3.6, 4, 0, 0);
    p.veilT = duel ? 1.6 : 3;
    p.bareT = 0;
    g.events.push({ e: 'fx', k: 'smoke', x: r2(p.x), z: r2(p.z), r: 3.6, pid: p.id });
  } else if (s === 3) {
    throwKnives(g, p, 1);
    if (has(p, 'u_encore')) g.after(THREAD_OUT + THREAD_HOLD + THREAD_BACK + 0.15, () => p.alive && throwKnives(g, p, kv(g, p, 'u_encore') / 100));
  }
}

function throwKnives(g: Game, p: Player, k: number) {
  const zn = g.addZone('threads', p.id, p.x, p.z, 7, THREAD_OUT + THREAD_HOLD + THREAD_BACK, 0, k);
  zn.tag = 'spark';
  g.events.push({ e: 'fx', k: 'threads', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), r: 7, pid: p.id });
}

/** «Кукловод теней»: умение оставляет двойника (их не больше двух). */
export function leaveDouble(g: Game, p: Player) {
  const mine = [...g.minions.values()].filter((n) => n.owner === p.id && n.kind === 'double');
  while (mine.length > 1) g.minions.delete(mine.shift()!.id);
  const a = p.rot + Math.PI / 2;
  g.summon(p, 'double', p.x + Math.sin(a) * 1.1, p.z + Math.cos(a) * 1.1);
}

/** Умения путей Тени. */
export function umbraPath(g: Game, p: Player, tx: number, tz: number) {
  const pw = pathPower(g, p);
  if (p.path === 'midnight') g.addZone('midnight', p.id, tx, tz, 5.5, 3.4, 0.5, 0.75 * pw);
  else g.addZone('nightcat', p.id, tx, tz, 3.2, 2.9, 0.45, 2.3 * pw).tag = 'heavy';
}

/** Зоны Тени. true — вид зоны наш и уже обработан. */
export function updateUmbraZone(g: Game, zn: Zone, dt: number): boolean {
  const p = zn.owner ? g.players.get(zn.owner) : undefined;
  const duel = g.phase === 'duel';
  const every = (step: number, f: (n: number) => void) => {
    zn.tickT -= dt;
    if (zn.tickT <= 0) {
      zn.tickT += step;
      f((zn.n = (zn.n ?? 0) + 1));
    }
  };
  switch (zn.kind) {
    case 'smoke':
      if (p && p.alive) {
        for (const q of alliesOf(g, p)) if (dist(q, zn) < zn.r) q.mistT = 0.3;
        if (dist(p, zn) < zn.r && p.bareT <= 0) p.veilT = Math.max(p.veilT, 0.3);
        every(0.25, (n) => {
          for (const t of around(g, p, zn.x, zn.z, zn.r)) {
            g.slow(p, t, 0.35, 0.5);
            if (has(p, 'u_soot') && n % 2 === 0) g.hit(p, t, kv(g, p, 'u_soot') / 100);
          }
        });
      }
      if (zn.t >= zn.dur) g.zones.delete(zn.id);
      return true;
    case 'gift':
      if (p) {
        for (const t of around(g, p, zn.x, zn.z, zn.r)) g.hit(p, t, zn.dmg, { slow: 0.4, slowT: 1.5 });
        g.events.push({ e: 'fx', k: 'giftpop', x: r2(zn.x), z: r2(zn.z), r: zn.r, pid: p.id });
      }
      g.zones.delete(zn.id);
      return true;
    case 'threads': {
      if (!p || !p.alive || zn.t >= zn.dur) {
        g.zones.delete(zn.id);
        return true;
      }
      zn.x = p.x;
      zn.z = p.z;
      const back = zn.t - THREAD_OUT - THREAD_HOLD;
      // Каждого — по разу на разлёте и на возврате
      if (back >= 0 && !zn.fired) {
        zn.fired = true;
        zn.seen = undefined;
      }
      const seen = (zn.seen ??= new Set());
      const front = back < 0 ? zn.r * Math.sqrt(Math.min(1, zn.t / THREAD_OUT)) : zn.r * (1 - (back / THREAD_BACK) ** 2);
      for (const t of g.targetsFor(p)) {
        const id = g.targetId(t);
        const d = dist(t, p);
        if (seen.has(id) || d - t.rad > zn.r + 0.3 || (back < 0 ? d - t.rad > front : d + t.rad < front - 0.5)) continue;
        seen.add(id);
        if (back < 0) g.hit(p, t, THREAD_HIT * zn.dmg);
        else {
          g.hit(p, t, THREAD_HIT * zn.dmg * (1 + kv(g, p, 'u_thread') / 100), { slow: 0.3, slowT: 1 });
          pull(g, t, p.x, p.z, has(p, 'u_thread') ? 3.6 : 1.8);
        }
      }
      return true;
    }
    case 'midnight':
      every(0.2, (n) => {
        if (!p || n > 12) return;
        // Клинок часа падает на врага под ним; никого — на свою цифру
        const near = around(g, p, zn.x, zn.z, zn.r);
        const a = (n / 12) * Math.PI * 2;
        const t = near.length ? near[g.rng.int(0, near.length - 1)] : null;
        const at = t ? { x: t.x, z: t.z } : { x: zn.x + Math.sin(a) * zn.r * 0.82, z: zn.z - Math.cos(a) * zn.r * 0.82 };
        g.events.push({ e: 'fx', k: 'hourblade', fx: r2(zn.x), fz: r2(zn.z), x: r2(at.x), z: r2(at.z), r: n, pid: p.id });
        g.after(0.16, () => around(g, p, at.x, at.z, 1.5).forEach((q) => g.hit(p, q, zn.dmg)));
      });
      if (zn.t >= zn.dur) {
        if (p) {
          g.tagged('heavy', () => around(g, p, zn.x, zn.z, zn.r).forEach((t) => g.hit(p, t, zn.dmg * 4.4, { stun: duel ? 0.4 : 1 })));
          g.events.push({ e: 'fx', k: 'midnight', x: r2(zn.x), z: r2(zn.z), r: zn.r, pid: p.id });
        }
        g.zones.delete(zn.id);
      }
      return true;
    case 'nightcat':
      every(0.75, (n) => {
        if (!p || n > 3) return;
        // Прыгает туда, где гуще
        const all = around(g, p, zn.x, zn.z, 9);
        let best: Target | null = null;
        let bs = -Infinity;
        for (const t of all) {
          const s = all.filter((q) => Math.hypot(q.x - t.x, q.z - t.z) - q.rad < 2.8).length * 2 + (t.kind === 'n' ? 0 : 1) - dist(t, zn) * 0.15;
          if (s > bs) {
            bs = s;
            best = t;
          }
        }
        const a = g.rng.range(0, Math.PI * 2);
        const at = best ? { x: best.x, z: best.z } : { x: zn.x + Math.cos(a) * 2.5, z: zn.z + Math.sin(a) * 2.5 };
        g.events.push({ e: 'fx', k: 'catleap', fx: r2(zn.x), fz: r2(zn.z), x: r2(at.x), z: r2(at.z), r: n, pid: p.id });
        zn.x = at.x;
        zn.z = at.z;
        g.after(0.38, () => {
          g.tagged('heavy', () => around(g, p, at.x, at.z, zn.r).forEach((t) => g.hit(p, t, zn.dmg * (n === 3 ? 1.5 : 1), { slow: 0.4, slowT: 1.5, ...(n === 3 ? { stun: duel ? 0.4 : 0.9 } : {}) })));
          g.events.push({ e: 'fx', k: 'catland', x: r2(at.x), z: r2(at.z), r: zn.r, rot: n, pid: p.id });
        });
      });
      if (zn.t >= zn.dur) g.zones.delete(zn.id);
      return true;
  }
  return false;
}
