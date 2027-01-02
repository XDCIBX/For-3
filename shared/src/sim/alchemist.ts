import { PLAYER_RADIUS } from '../constants';
import { STRUCTURES } from '../data/town';
import type { Game, Mob, Player, Proj, Target, Zone } from './game';
import { alliesOf, around, chain, dist, dot, giveGuard, has, heal, kv, pathPower, pull, pv, r2 } from './perks';

/**
 * Алхимик: плеск эликсира, фиал жизни, едкая склянка, панацея, источник и цепная реакция. Лечит сразу, а потом ещё
 * несколько секунд держит на товарищах эликсир — усиленное восстановление. Числа карточек — в data/perks.ts.
 */

/** Полёт склянки от руки до земли. Клиент — render/alchfx.ts. */
export const FLASK_AIR = 0.45;
/** Фиал: сразу и потом в секунду (доли здоровья), сколько секунд; ожог врагов — доля силы умений. */
const PHIAL = { heal: 0.18, rate: 0.02, t: 6, hit: 1.3 };
const PANACEA = { heal: 0.28, rate: 0.025, t: 6, raise: 0.35 };
/** Живая вода (каждый третий плеск): сколько лечит и докуда достаёт. */
const DROPS = { heal: 0.018, r: 2.8 };
/** Едкая склянка: взрыв, яд за весь срок, сколько держится разъеденность и насколько враг уязвимее. */
const VITRIOL = { hit: 1.7, dot: 0.9, t: 5, expose: 0.18 };
/** «Мастер гремучих смесей»: вылеченный союзник бьёт сильнее. */
export const BREW_MIGHT = 0.12;
const BREW_T = 5;
/** Источник: лечение раз в полсекунды, волна раз в полторы. */
const SPRING = { heal: 0.03, wave: 0.9 };
/** Цепная реакция: склянка за склянкой. Клиент — те же числа. */
export const REACTION_STEP = 0.42;
export const REACTION_N = 5;
const REACTION = { hit: 1.15, last: 2.4, heal: 0.12 };

/** Лечение рукой алхимика: part — сразу (доля здоровья), rate и t — эликсир: доля в секунду и сколько секунд. */
export function mend(g: Game, by: Player, q: Player, part: number, rate = 0, t = 0) {
  const k = by125(by) * siegeK(g);
  const over = part * k * (g.phase === 'duel' ? 0.4 : 1) - (1 - q.hp / q.stats.maxHp);
  heal(g, q, part * k);
  if (by.path === 'lifespring' && over > 0.005) giveGuard(q, over, 6);
  if (by.path === 'catalyst') q.brewT = Math.max(q.brewT, BREW_T);
  if (t <= 0) return;
  // Своё восстановление алхимик делит с теми, кого лечит
  const v = q.stats.maxHp * rate * k + (q === by ? 0 : by.stats.regen);
  q.elixirK = q.elixirT > 0 ? Math.max(q.elixirK, v) : v;
  q.elixirT = Math.max(q.elixirT, t);
  q.elixirBy = by.id;
}

/** Помощники союзников и свои отряды в осаде: эликсир лечит и их. */
function mendHelpers(g: Game, p: Player, x: number, z: number, r: number, part: number) {
  const alone = g.phase === 'duel' || g.phase === 'siege';
  const k = part * by125(p) * siegeK(g) * (g.phase === 'duel' ? 0.4 : 1);
  for (const n of g.minions.values()) {
    if ((alone && n.owner !== p.id) || (n.u && STRUCTURES.includes(n.u.kind)) || n.hp >= n.maxHp || Math.hypot(n.x - x, n.z - z) > r + n.radius) continue;
    n.hp = Math.min(n.maxHp, n.hp + n.maxHp * k);
  }
}
/** В осаде лекарь держит площадь почти один и лечит целое войско: в полную силу штурм удавался бы в 80–87 % случаев. */
const siegeK = (g: Game) => (g.phase === 'siege' ? 0.33 : 1);
const by125 = (p: Player) => (p.path === 'lifespring' ? 1.25 : 1);

/** Самый раненый союзник не дальше r (по доле здоровья); но не здоровее top. self — считать и самого алхимика. */
export function wounded(g: Game, p: Player, r: number, top = 0.985, self = false): Player | null {
  let best: Player | null = null;
  let bh = top;
  for (const q of alliesOf(g, p)) {
    if ((!self && q === p) || dist(q, p) > r) continue;
    const h = q.hp / q.stats.maxHp;
    if (h < bh) {
      bh = h;
      best = q;
    }
  }
  return best;
}

/** Бросок без прицела: фиал и источник летят к раненому товарищу, а не к ближайшему врагу. null — прицел обычный. */
export function kindAim(g: Game, p: Player, s: number, range: number): { x: number; z: number } | null {
  if (s === 1) return wounded(g, p, range + 1);
  if (s === 4 && p.path === 'lifespring') return wounded(g, p, range + 1, 0.9, true) ?? p;
  return null;
}

/** Склянка летит из руки к точке: k — вид (1 — фиал, 2 — запасной, 3 — едкая, 11…15 — цепная реакция). */
const lob = (g: Game, p: Player, x: number, z: number, k: number) => g.events.push({ e: 'fx', k: 'flask', fx: r2(p.x), fz: r2(p.z), x: r2(x), z: r2(z), r: k, pid: p.id });

/** Базовые умения алхимика. */
export function alchSkill(g: Game, p: Player, s: number, dx: number, dz: number, tx: number, tz: number) {
  if (s === 0) {
    // Каждый третий плеск — живая вода
    const vita = p.nth % 3 === 2;
    const pr = g.fireProj(p, vita ? 'vitaglob' : 'glob', dx, dz, 17, 10.5, 0.8, 0.38, 0);
    pr.end = { r: 1.7, mult: 0.45, k: vita ? 'vitapop' : 'globpop' };
  } else if (s === 1) {
    lob(g, p, tx, tz, 1);
    g.addZone('phial', p.id, tx, tz, 3.6, 0, FLASK_AIR, 1);
    if (has(p, 'e_second')) {
      g.after(0.4, () => {
        if (!p.alive) return;
        // Сам находит самого раненого; все целы — летит следом за первым
        const q = wounded(g, p, 18, 0.985, true);
        const at = q ? { x: q.x, z: q.z } : { x: tx, z: tz };
        lob(g, p, at.x, at.z, 2);
        const zn = g.addZone('phial', p.id, at.x, at.z, 3.6, 0, FLASK_AIR, kv(g, p, 'e_second') / 100);
        zn.n = 2;
      });
    }
  } else if (s === 2) {
    lob(g, p, tx, tz, 3);
    g.addZone('vitriol', p.id, tx, tz, 3.2, 0, FLASK_AIR, VITRIOL.hit);
  } else if (s === 3) panacea(g, p);
}

/** Сколько длится эликсир и насколько он силён: карточка «Долгое действие». */
const longer = (g: Game, p: Player) => ({ t: pv(p, 'e_long'), k: 1 + kv(g, p, 'e_long', 1) / 100 });

function panacea(g: Game, p: Player) {
  const R = 9;
  const more = longer(g, p);
  for (const q of alliesOf(g, p)) {
    if (dist(p, q) > R + PLAYER_RADIUS) continue;
    // Стряхивает всё дурное
    q.stunT = q.frozenT = q.slowT = q.slowAmt = q.vulnT = q.vulnAmt = 0;
    for (const [key, d] of g.dots) if (d.id === q.id) g.dots.delete(key);
    mend(g, p, q, PANACEA.heal, PANACEA.rate * more.k, PANACEA.t + more.t);
    if (has(p, 'e_temper')) {
      q.temperT = 6;
      q.temperK = Math.min(0.6, kv(g, p, 'e_temper') / 100);
    }
  }
  mendHelpers(g, p, p.x, p.z, R, PANACEA.heal);
  if (g.phase === 'battle' || g.phase === 'world') {
    for (const q of g.players.values()) if (!q.alive && !q.spectator && (q.bot || q.connected) && dist(p, q) <= R + PLAYER_RADIUS) g.raise(q, p, PANACEA.raise * by125(p));
  }
  if (has(p, 'e_steam')) {
    for (const t of around(g, p, p.x, p.z, R - 2)) {
      g.hit(p, t, kv(g, p, 'e_steam') / 100, { slow: 0.35, slowT: 1.5 });
      shove(g, p, t, 2.6);
    }
  }
  g.events.push({ e: 'fx', k: 'panacea', x: r2(p.x), z: r2(p.z), r: R, pid: p.id });
}

/** Оттолкнуть врага от точки. */
function shove(g: Game, from: { x: number; z: number }, t: Target, step: number) {
  const d = dist(from, t) || 0.01;
  pull(g, t, t.x + ((t.x - from.x) / d) * 8, t.z + ((t.z - from.z) / d) * 8, step);
}

/** Плеск разбился: живая вода лечит, «Веер брызг» — капли в соседей. */
export function splashEnd(g: Game, p: Player, pr: Proj) {
  if (pr.kind === 'vitaglob') {
    const r = DROPS.r * (has(p, 'e_drops') ? 2 : 1);
    const part = DROPS.heal * (1 + kv(g, p, 'e_drops') / 100);
    for (const q of alliesOf(g, p)) if (q === p || dist(q, pr) < r + PLAYER_RADIUS) mend(g, p, q, part);
    mendHelpers(g, p, pr.x, pr.z, r, part);
  }
  if (has(p, 'e_spray') && pr.hit.size) {
    const near = g.targetsFor(p).filter((t) => !pr.hit.has(g.targetId(t)) && dist(t, pr) - t.rad < 6).sort((a, b) => dist(a, pr) - dist(b, pr)).slice(0, pv(p, 'e_spray'));
    for (const t of near) {
      const d = dist(t, pr) || 0.01;
      const c = g.fireProj(p, 'drop', (t.x - pr.x) / d, (t.z - pr.z) / d, 15, d + 0.6, kv(g, p, 'e_spray', 1) / 100, 0.35, 0);
      c.x = pr.x;
      c.z = pr.z;
      for (const id of pr.hit) c.hit.add(id);
    }
  }
}

/** Разъеденный едкой склянкой погиб: «Круговорот жизни» отдаёт каплю самому раненому. */
export function drained(g: Game, m: Mob) {
  const p = m.acidT > 0 && m.acidBy ? g.players.get(m.acidBy) : undefined;
  if (!p || !p.alive || !has(p, 'e_drain')) return;
  const q = wounded(g, p, 40, 0.995, true);
  if (!q) return;
  g.events.push({ e: 'fx', k: 'lifedrop', fx: r2(m.x), fz: r2(m.z), x: r2(q.x), z: r2(q.z), to: q.id, pid: p.id });
  mend(g, p, q, kv(g, p, 'e_drain') / 100);
}

/** Разъедает: яд, вязнет, получает больше урона. */
function corrode(g: Game, p: Player, t: Target, total: number, expose: number, dur: number) {
  dot(g, p, t, 'poison', dur, total);
  if (t.kind === 'n' || g.missed(t, p.id)) return;
  g.expose(t.kind === 'm' ? t.m : t.p, dur, expose);
  if (t.kind === 'm') {
    t.m.acidT = Math.max(t.m.acidT, dur);
    t.m.acidBy = p.id;
  }
}

/** Умения путей алхимика. */
export function alchPath(g: Game, p: Player, tx: number, tz: number, R: number) {
  if (p.path === 'lifespring') g.addZone('spring', p.id, tx, tz, R, 6, 0.5, SPRING.wave * pathPower(g, p));
  else {
    lob(g, p, tx, tz, 11);
    const zn = g.addZone('reaction', p.id, tx, tz, R, REACTION_STEP * REACTION_N + 0.3, FLASK_AIR, REACTION.hit * pathPower(g, p));
    zn.a = p.rot;
  }
}

/** Где стоит i-я склянка цепной реакции: четыре — по кругу, пятая, самая большая, — в середине. Клиент — тот же расчёт. */
export function reactionSpot(zn: { x: number; z: number; r: number; a?: number }, i: number): { x: number; z: number } {
  if (i === REACTION_N - 1) return { x: zn.x, z: zn.z };
  const a = (zn.a ?? 0) + (i / (REACTION_N - 1)) * Math.PI * 2;
  return { x: zn.x + Math.sin(a) * zn.r * 0.5, z: zn.z + Math.cos(a) * zn.r * 0.5 };
}

/** Зоны алхимика. true — вид зоны наш и уже обработан. */
export function updateAlchZone(g: Game, zn: Zone, dt: number): boolean {
  const p = zn.owner ? g.players.get(zn.owner) : undefined;
  const duel = g.phase === 'duel';
  // Отсчёт — с того мига, как склянка долетела
  const every = (step: number, f: (n: number) => void) => {
    if (zn.t < zn.delay) return;
    zn.tickT -= dt;
    if (zn.tickT <= 0) {
      zn.tickT += step;
      f((zn.n = (zn.n ?? 0) + 1));
    }
  };
  switch (zn.kind) {
    case 'phial': {
      g.zones.delete(zn.id);
      if (!p) return true;
      const more = longer(g, p);
      for (const q of alliesOf(g, p)) if (dist(q, zn) < zn.r + PLAYER_RADIUS || (q === p && zn.n !== 2)) mend(g, p, q, PHIAL.heal * zn.dmg, PHIAL.rate * zn.dmg * more.k, PHIAL.t + more.t);
      mendHelpers(g, p, zn.x, zn.z, zn.r, PHIAL.heal * zn.dmg);
      for (const t of around(g, p, zn.x, zn.z, zn.r)) g.hit(p, t, PHIAL.hit * zn.dmg);
      g.events.push({ e: 'fx', k: 'phial', x: r2(zn.x), z: r2(zn.z), r: zn.r, pid: p.id });
      return true;
    }
    case 'vitriol':
      g.zones.delete(zn.id);
      if (!p) return true;
      for (const t of around(g, p, zn.x, zn.z, zn.r)) if (g.hit(p, t, zn.dmg, { slow: 0.35, slowT: 2.5 })) corrode(g, p, t, VITRIOL.dot, VITRIOL.expose, VITRIOL.t);
      if (has(p, 'e_pool')) g.addZone('acid', p.id, zn.x, zn.z, zn.r, 4, 0.05, kv(g, p, 'e_pool') / 100);
      g.events.push({ e: 'fx', k: 'vitriol', x: r2(zn.x), z: r2(zn.z), r: zn.r, pid: p.id });
      return true;
    case 'acid':
      every(0.5, () => {
        if (p) for (const t of around(g, p, zn.x, zn.z, zn.r)) g.hit(p, t, zn.dmg, { slow: 0.25, slowT: 0.7 });
      });
      if (zn.t >= zn.dur + zn.delay) g.zones.delete(zn.id);
      return true;
    case 'spring': {
      const live = zn.t - zn.delay;
      if (p) {
        // Пока бьёт источник, рядом с ним не погибнуть; в дуэли — только первые две секунды
        if (!duel || live < 2) for (const q of alliesOf(g, p)) if (dist(q, zn) < zn.r + PLAYER_RADIUS) q.undyingT = 0.15;
        every(0.5, (n) => {
          if (n > 12) return;
          const part = SPRING.heal * (1 + kv(g, p, 'p_might') / 100);
          for (const q of alliesOf(g, p)) if (dist(q, zn) < zn.r + PLAYER_RADIUS) mend(g, p, q, part);
          mendHelpers(g, p, zn.x, zn.z, zn.r, part);
          if (n % 3 === 1) {
            for (const t of around(g, p, zn.x, zn.z, zn.r)) {
              g.hit(p, t, zn.dmg, { slow: 0.35, slowT: 1.2 });
              shove(g, zn, t, 2.2);
            }
            g.events.push({ e: 'fx', k: 'springwave', x: r2(zn.x), z: r2(zn.z), r: zn.r, pid: p.id });
          }
        });
      }
      if (live >= zn.dur) g.zones.delete(zn.id);
      return true;
    }
    case 'reaction':
      if (p && !zn.fired) {
        every(REACTION_STEP, (n) => {
          const i = n - 1;
          const at = reactionSpot(zn, i);
          const last = i === REACTION_N - 1;
          const r = last ? zn.r : zn.r * 0.62;
          const near = around(g, p, at.x, at.z, r);
          if (i === 0) g.tagged('fire', () => near.forEach((t) => g.hit(p, t, zn.dmg) && dot(g, p, t, 'burn', 4, 0.9)));
          else if (i === 1) g.tagged('cold', () => near.forEach((t) => g.hit(p, t, zn.dmg, { freeze: 1.4 })));
          else if (i === 2) {
            g.tagged('spark', () => {
              near.forEach((t) => g.hit(p, t, zn.dmg, { stun: duel ? 0.2 : 0.4 }));
              chain(g, p, at, null, 5, zn.dmg * 0.6, 7, new Set(near.map((t) => g.targetId(t))));
            });
          } else if (i === 3) near.forEach((t) => g.hit(p, t, zn.dmg, { slow: 0.4, slowT: 2 }) && corrode(g, p, t, 0.9, VITRIOL.expose, VITRIOL.t));
          else {
            zn.fired = true;
            g.tagged('heavy', () => near.forEach((t) => {
              g.hit(p, t, zn.dmg * (REACTION.last / REACTION.hit), { stun: duel ? 0.3 : 0.7 });
              shove(g, zn, t, 2.4);
            }));
            for (const q of alliesOf(g, p)) if (dist(q, zn) < zn.r + 5) mend(g, p, q, REACTION.heal * (1 + kv(g, p, 'p_might') / 100));
            mendHelpers(g, p, zn.x, zn.z, zn.r + 5, REACTION.heal);
          }
          g.events.push({ e: 'fx', k: 'reaction', fx: r2(zn.x), fz: r2(zn.z), x: r2(at.x), z: r2(at.z), r, rot: i, pid: p.id });
        });
      }
      if (!p || zn.fired || zn.t > zn.dur + zn.delay + 1) g.zones.delete(zn.id);
      return true;
  }
  return false;
}

/** Каждый тик: эликсир восстанавливает, закалка и смесь выветриваются. */
export function elixirTick(g: Game, p: Player, dt: number) {
  p.brewT = Math.max(0, p.brewT - dt);
  p.temperT = Math.max(0, p.temperT - dt);
  p.undyingT = Math.max(0, p.undyingT - dt);
  if (p.elixirT <= 0) return;
  if (p.alive) p.hp = Math.min(p.stats.maxHp, p.hp + p.elixirK * (g.phase === 'duel' ? 0.4 : 1) * dt);
  p.elixirT = Math.max(0, p.elixirT - dt);
}
