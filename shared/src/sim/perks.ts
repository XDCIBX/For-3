import { PLAYER_RADIUS } from '../constants';
import { PATHS, PHOENIX_BURN, PHOENIX_V, perkVal, roadAsh, type ComboId, type HitTag } from '../data/perks';
import { MOBS } from '../data/mobs';
import { DUEL_CARD, DUEL_PATH } from '../data/balance';
import type { HeroClass } from '../types';
import { resolveCollision } from '../world';
import type { Game, Mob, Player, Proj, Target, Zone } from './game';
import { alchPath, splashEnd, updateAlchZone } from './alchemist';
import { leaveDouble, umbraPath, updateUmbraZone } from './umbra';

/**
 * Карточки усилений, пути героев и связки: всё, что меняет умения сверх базовых (сами умения — Game.doCast).
 * Числа карточек — в data/perks.ts, здесь — что именно они делают.
 */

export const r2 = (v: number) => Math.round(v * 100) / 100;
export const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Характер умений: им замыкаются связки (см. combo). */
export const SKILL_TAGS: Record<HeroClass, HitTag[]> = {
  warrior: [null, 'heavy', 'wind', null, 'heavy'],
  mage: ['spark', 'fire', 'cold', 'heavy', null],
  archer: ['spark', 'wind', null, 'wind', 'spark'],
  hunter: ['feral', 'wind', 'wind', null, 'fire'],
  summoner: ['spark', 'feral', 'heavy', 'spark', 'feral'],
  werewolf: ['feral', 'heavy', null, null, 'feral'],
  dwarf: ['spark', 'heavy', 'spark', 'heavy', 'heavy'],
  trader: ['heavy', 'wind', 'spark', 'heavy', 'wind'],
  umbra: ['feral', 'feral', null, 'spark', null],
  alchemist: [null, null, 'heavy', null, null],
};

/** Число карточки героя (0 — не взята). */
export const pv = (p: Player, id: string, i = 0): number => perkVal(id, p.perks[id] ?? 0, i);
export const has = (p: Player, id: string): boolean => (p.perks[id] ?? 0) > 0;

/** Доля силы карточки в дуэли (вне дуэли — 1): см. DUEL_CARD. */
export const duelCard = (g: Game, id: string): number => (g.phase === 'duel' ? (DUEL_CARD[id] ?? 1) : 1);
/** Сила карточки сейчас: проценты урона, щита, лечения. Для штук и метров — pv. */
export const kv = (g: Game, p: Player, id: string, i = 0): number => pv(p, id, i) * duelCard(g, id);

/** Сила умения пути: карточка «Сила пути»; против героев умения путей слабее, у каждого пути по-своему (DUEL_PATH). */
export const pathPower = (g: Game, p: Player): number => (1 + kv(g, p, 'p_might') / 100) * (g.phase === 'duel' ? DUEL_PATH[p.path!] : g.phase === 'siege' ? 0.65 : 1);

/** Союзники героя (в дуэли и осаде — только он сам). */
export function alliesOf(g: Game, p: Player): Player[] {
  if (g.phase === 'duel' || g.phase === 'siege') return p.alive ? [p] : [];
  return g.active().filter((q) => q.alive && !q.spectator);
}

export function heal(g: Game, q: Player, part: number) {
  const v = q.stats.maxHp * part * (g.phase === 'duel' ? 0.4 : 1);
  if (q.hp >= q.stats.maxHp - 0.5) return;
  q.hp = Math.min(q.stats.maxHp, q.hp + v);
  if (v >= 3) g.events.push({ e: 'heal', x: r2(q.x), z: r2(q.z), v: Math.round(v) });
}

/** Щит от карточек: поверх щита мага, спадает через несколько секунд. */
export function giveGuard(p: Player, part: number, t: number) {
  const cap = p.stats.maxHp * 0.35;
  p.guard = Math.min(cap, Math.max(0, p.guard) + p.stats.maxHp * part);
  p.guardMax = Math.max(p.guard, p.guardMax);
  p.guardT = Math.max(p.guardT, t);
}

/** Сдвинуть цель к точке (воронка, магнит, разлом). Боссы почти не поддаются, кладки и ворота — никак. */
export function pull(g: Game, t: Target, x: number, z: number, step: number) {
  const dx = x - t.x;
  const dz = z - t.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.4 || (t.kind === 'p' && t.p.evOk && t.p.evAt === g.tick)) return;
  const o = t.kind === 'm' ? t.m : t.kind === 'p' ? t.p : t.n;
  if (t.kind === 'n' && (t.n.u || t.n.speed === 0)) return;
  if (t.kind === 'm' && MOBS[t.m.kind].still) return;
  const k = Math.min(d - 0.35, step * (t.kind === 'm' && MOBS[t.m.kind].boss ? 0.12 : t.kind === 'p' ? 0.45 : 1));
  const pos = { x: o.x + (dx / d) * k, z: o.z + (dz / d) * k };
  resolveCollision(pos, t.rad, g.obstacles, g.bound);
  o.x = pos.x;
  o.z = pos.z;
}

/** Сколько корень замахивается до удара (клиент: render/grove.ts, HIT). */
const LASH_WIND = 0.3;
/** За кем следит корень на экране: моб — по номеру, герой — по игроку. */
const preyId = (t: Target): { id?: number; to?: string } => (t.kind === 'm' ? { id: t.m.id } : t.kind === 'p' ? { to: t.p.id } : {});
/** Цель ещё в бою; заодно освежает, где она сейчас. */
function stands(g: Game, t: Target): boolean {
  const q = t.kind === 'm' ? t.m : t.kind === 'p' ? t.p : t.n;
  t.x = q.x;
  t.z = q.z;
  return t.kind === 'm' ? g.mobs.get(t.m.id) === t.m && t.m.hp > 0 : t.kind === 'p' ? t.p.alive : g.minions.get(t.n.id) === t.n;
}
export const around = (g: Game, p: Player, x: number, z: number, r: number): Target[] => g.targetsFor(p).filter((t) => Math.hypot(t.x - x, t.z - z) - t.rad < r);

/** Ближайшая к точке горящая точка дороги огня; null — дорога уже выгорела. */
export function onRoad(zn: { kind: string; x: number; z: number; a?: number; arc?: number; t: number }, x: number, z: number): { x: number; z: number } | null {
  const dx = Math.sin(zn.a ?? 0);
  const dz = Math.cos(zn.a ?? 0);
  const end = zn.arc ?? 0;
  const ash = zn.kind === 'firepath' ? roadAsh(zn.t) : 0;
  if (ash > end) return null;
  const k = Math.max(ash, Math.min(end, (x - zn.x) * dx + (z - zn.z) * dz));
  return { x: zn.x + dx * k, z: zn.z + dz * k };
}
/** Далеко ли точка от дороги огня. */
export function offRoad(zn: Parameters<typeof onRoad>[0], x: number, z: number): number {
  const q = onRoad(zn, x, z);
  return q ? Math.hypot(x - q.x, z - q.z) : Infinity;
}
/** Зоны-дороги: полоса от начала вдоль направления, а не круг. */
export const isRoad = (k: string) => k === 'duskfire' || k === 'firepath';

/** Удар по площади с эффектом: k — вид эффекта на клиенте. */
function blast(g: Game, p: Player, x: number, z: number, r: number, mult: number, k: string, fx?: { stun?: number; slow?: number; slowT?: number }, skip?: Target | null) {
  for (const t of around(g, p, x, z, r)) if (!skip || g.targetId(t) !== g.targetId(skip)) g.hit(p, t, mult, fx);
  g.events.push({ e: 'fx', k, x: r2(x), z: r2(z), r, pid: p.id });
}

/** Молния: бьёт цель и перескакивает на соседей. n — сколько перескоков. */
export function chain(g: Game, p: Player, from: { x: number; z: number }, first: Target | null, n: number, mult: number, reach = 6, seen = new Set<number | string>()) {
  let at = from;
  let t = first;
  for (let i = 0; i < n; i++) {
    if (!t) {
      let bd = reach;
      for (const q of g.targetsFor(p)) {
        if (seen.has(g.targetId(q))) continue;
        const d = dist(q, at) - q.rad;
        if (d < bd) {
          bd = d;
          t = q;
        }
      }
    }
    if (!t) return;
    seen.add(g.targetId(t));
    g.events.push({ e: 'fx', k: 'zap', fx: r2(at.x), fz: r2(at.z), x: r2(t.x), z: r2(t.z), pid: p.id });
    at = { x: t.x, z: t.z };
    g.hit(p, t, mult);
    t = null;
  }
}

/**
 * Кровь, яд, огонь: total — доля силы удара за весь срок, урон идёт раз в секунду. stack — раны от частых ударов
 * складываются: недополученное с прошлого раза прибавляется к новому (иначе быстрые удары лишь обновляли бы срок и
 * «ещё 50 % урона» превращались бы в 10 %).
 */
export function dot(g: Game, p: Player, t: Target, kind: 'burn' | 'bleed' | 'poison', dur: number, total: number, stack = false) {
  if (total <= 0 || g.missed(t, p.id)) return;
  if (kind === 'burn' && p.path === 'pyro') total *= 1.5;
  const id = g.targetId(t);
  const key = `${id}|${kind}|${p.id}`;
  const dmg = (g.rollDamage(p, total, false).v / dur) * 1;
  const old = g.dots.get(key);
  if (old) {
    old.dmg = stack ? dmg + (old.dmg * Math.max(0, old.t)) / dur : Math.max(old.dmg, dmg);
    old.t = dur;
  } else g.dots.set(key, { id, owner: p.id, kind, t: dur, tick: 1, dmg });
  if (t.kind === 'm') {
    if (kind === 'burn') {
      t.m.burnT = Math.max(t.m.burnT, dur);
      t.m.burnBy = p.id;
    } else {
      t.m[kind === 'bleed' ? 'bleedT' : 'poisonT'] = dur;
      t.m.bleedBy = p.id;
    }
  }
}

export function updateDots(g: Game, dt: number) {
  for (const [key, d] of g.dots) {
    d.t -= dt;
    d.tick -= dt;
    const p = g.players.get(d.owner);
    const t = p && g.targetsFor(p).find((q) => g.targetId(q) === d.id);
    if (!p || !t) {
      // Цель может ненадолго исчезнуть (паучиха под потолком) — яд дождётся, но не дольше своего срока
      if (d.t <= 0 || !p) g.dots.delete(key);
      continue;
    }
    if (d.tick <= 0) {
      d.tick += 1;
      g.hit(p, t, 0, undefined, { v: d.dmg, crit: false }, true);
    }
    if (d.t <= 0) g.dots.delete(key);
  }
}

// ------------------------------------------------------------------ связки

/** Какую связку замыкает этот удар: врага «подготовил» другой герой. Зовётся до самого удара. */
export function comboOf(g: Game, p: Player, m: Mob, tag: HitTag, freeze: boolean): ComboId | null {
  if (m.comboT > 0 || g.inCombo || g.phase === 'duel') return null;
  const other = (id: string | null) => !!id && id !== p.id;
  if (m.frozenT > 0 && other(m.frozenBy) && tag === 'heavy') return 'shatter';
  if (freeze && m.burnT > 0 && other(m.burnBy)) return 'steam';
  if (m.burnT > 0 && other(m.burnBy) && tag === 'wind') return 'wildfire';
  if (m.stunT > 0 && other(m.stunBy) && tag === 'spark') return 'arc';
  if (tag === 'feral' && ((m.slowT > 0 && m.slowAmt >= 0.35 && other(m.slowBy)) || ((m.bleedT > 0 || m.poisonT > 0) && other(m.bleedBy)))) return 'hunt';
  return null;
}

const COMBO_SETTER: Record<ComboId, 'frozenBy' | 'burnBy' | 'stunBy' | 'slowBy'> = { shatter: 'frozenBy', steam: 'burnBy', wildfire: 'burnBy', arc: 'stunBy', hunt: 'slowBy' };

export function fireCombo(g: Game, p: Player, m: Mob, k: ComboId) {
  const by = (k === 'hunt' && !m.slowBy ? m.bleedBy : m[COMBO_SETTER[k]]) ?? '';
  const q = g.players.get(by);
  // Связка общая: сильнее от «чувства связки» любого из двоих
  const pw = 1 + Math.max(pv(p, 'g_bond'), q ? pv(q, 'g_bond') : 0) / 100;
  m.comboT = 1.6;
  g.inCombo = true;
  const basic = g.basicAttack;
  g.basicAttack = false;
  g.events.push({ e: 'combo', k, a: p.id, b: by, x: r2(m.x), z: r2(m.z) });
  const at = { x: m.x, z: m.z };
  if (k === 'shatter') {
    m.frozenT = 0;
    for (const t of around(g, p, at.x, at.z, 2.8)) g.hit(p, t, (t.kind === 'm' && t.m === m ? 1.7 : 1.0) * pw, { slow: 0.3, slowT: 1.5 });
  } else if (k === 'steam') {
    for (const t of around(g, p, at.x, at.z, 3.4)) g.hit(p, t, 1.0 * pw, { slow: 0.45, slowT: 2.5 });
  } else if (k === 'wildfire') {
    for (const t of around(g, p, at.x, at.z, 3.4)) {
      g.hit(p, t, 0.7 * pw);
      if (t.kind === 'm' && t.m.hp > 0) dot(g, p, t, 'burn', 3, 0.5 * pw);
    }
  } else if (k === 'arc') chain(g, p, at, null, 5, 0.8 * pw, 6.5);
  else {
    const t = g.targetsFor(p).find((x) => x.kind === 'm' && x.m === m);
    if (t) g.hit(p, t, 1.3 * pw);
    heal(g, p, 0.05);
    if (q && q.alive) heal(g, q, 0.05);
  }
  g.inCombo = false;
  g.basicAttack = basic;
}

// ------------------------------------------------------------------ карточки: что происходит при умении

/** Сразу после умения. s — номер, d — направление, t — точка прицела. */
export function afterCast(g: Game, p: Player, s: number, dx: number, dz: number, tx: number, tz: number) {
  if (s === 0) p.nth++;
  else {
    if (has(p, 'g_guard')) giveGuard(p, kv(g, p, 'g_guard') / 100, 5);
    // Эхо: умение снова готово
    if (has(p, 'g_echo') && g.rng.next() < pv(p, 'g_echo') / 100) {
      p.cds[s] = Math.min(p.cds[s], 0.35);
      p.echoT = 3;
      g.events.push({ e: 'fx', k: 'echo', x: r2(p.x), z: r2(p.z), pid: p.id });
    }
  }
  const rot = Math.atan2(dx, dz);
  if (p.path === 'puppeteer' && s > 0) leaveDouble(g, p);
  switch (`${p.cls}:${s}`) {
    case 'warrior:0':
      if (has(p, 'w_wave') && p.nth % 3 === 0) {
        const pr = g.fireProj(p, 'steel', dx, dz, 17, 9, kv(g, p, 'w_wave') / 100, 1.0, 0);
        pr.pierce = 99;
      }
      break;
    case 'warrior:3': {
      if (has(p, 'w_bulwark')) for (const q of alliesOf(g, p)) if (dist(p, q) < 9) giveGuard(q, kv(g, p, 'w_bulwark') / 100, 6);
      if (has(p, 'w_thunder')) {
        const near = around(g, p, p.x, p.z, 9).sort((a, b) => dist(a, p) - dist(b, p)).slice(0, pv(p, 'w_thunder'));
        near.forEach((t, i) => {
          const id = g.targetId(t);
          g.after(0.18 + i * 0.09, () => {
            const q = g.targetsFor(p).find((x) => g.targetId(x) === id);
            if (!q) return;
            g.events.push({ e: 'fx', k: 'bolt', x: r2(q.x), z: r2(q.z), r: 1.2, pid: p.id });
            g.hit(p, q, 3 * duelCard(g, 'w_thunder'), { stun: 0.4 });
          });
        });
      }
      break;
    }
    case 'mage:2': {
      if (has(p, 'm_wave')) {
        const at = { x: p.x, z: p.z };
        g.after(0.75, () => {
          for (const t of around(g, p, at.x, at.z, 7)) g.hit(p, t, 0.9 * (kv(g, p, 'm_wave') / 100), { freeze: 1.2 });
          g.events.push({ e: 'fx', k: 'nova', x: r2(at.x), z: r2(at.z), r: 7, pid: p.id });
        });
      }
      if (has(p, 'm_shatter')) {
        // Оттаивание: осколки там, где стоял замёрзший
        for (const t of around(g, p, p.x, p.z, 5)) {
          const id = g.targetId(t);
          let last = { x: t.x, z: t.z };
          g.after(g.phase === 'duel' ? 0.9 : 2.1, () => {
            const q = g.targetsFor(p).find((x) => g.targetId(x) === id);
            if (q) last = { x: q.x, z: q.z };
            blast(g, p, last.x, last.z, 2.2, kv(g, p, 'm_shatter') / 100, 'icepop');
          });
        }
      }
      break;
    }
    case 'mage:3': {
      const duel = g.phase === 'duel';
      for (let i = 0; i < pv(p, 'm_shower'); i++) {
        const a = g.rng.range(0, Math.PI * 2);
        const r = g.rng.range(2.4, 5);
        const zn = g.addZone('minimeteor', p.id, tx + Math.cos(a) * r, tz + Math.sin(a) * r, 2, 0, (duel ? 1.1 : 1.4) + i * 0.22, 0.9 * duelCard(g, 'm_shower'));
        zn.tag = 'fire';
      }
      break;
    }
    case 'archer:2':
      if (has(p, 'a_trap')) g.addZone('trap', p.id, p.x, p.z, 1.3, 14, 0.3, kv(g, p, 'a_trap') / 100).tag = 'heavy';
      if (has(p, 'a_volley')) {
        const n = pv(p, 'a_volley');
        const near = around(g, p, p.x, p.z, 11).sort((a, b) => dist(a, p) - dist(b, p));
        for (let i = 0; i < n; i++) {
          g.after(0.05 + i * 0.05, () => {
            const t = near.length ? near[i % near.length] : null;
            const a = t ? Math.atan2(t.x - p.x, t.z - p.z) + (i >= near.length ? g.rng.range(-0.1, 0.1) : 0) : rot + (i - n / 2) * 0.5;
            g.fireProj(p, 'arrow', Math.sin(a), Math.cos(a), 26, 12, 0.85 * duelCard(g, 'a_volley'), 0.32, 0);
          });
        }
      }
      break;
    case 'hunter:0':
      if (has(p, 'h_rift') && p.nth % 4 === 0) {
        for (const off of [-0.16, 0.16]) {
          const pr = g.fireProj(p, 'dark', Math.sin(rot + off), Math.cos(rot + off), 16, 8.5, kv(g, p, 'h_rift') / 100, 0.7, 0);
          pr.pierce = 99;
        }
      }
      break;
    case 'hunter:1': {
      const from = { x: p.x, z: p.z };
      if (has(p, 'h_echo')) {
        g.events.push({ e: 'fx', k: 'shade', x: r2(from.x), z: r2(from.z), rot: r2(rot), pid: p.id });
        g.after(0.55, () => blast(g, p, from.x, from.z, 2.8, kv(g, p, 'h_echo') / 100, 'darkpop'));
      }
      break;
    }
    case 'hunter:2':
      for (let i = 0; i < pv(p, 'h_twin'); i++) {
        const off = (i % 2 ? -1 : 1) * 0.28 * (1 + Math.floor(i / 2));
        const pr = g.fireProj(p, 'glaive', Math.sin(rot + off), Math.cos(rot + off), 20, 11, (p.path === 'voidlord' ? 1.65 : 1.4) * duelCard(g, 'h_twin'), 0.45, 0);
        pr.bounces = 3;
        pr.keen = pv(p, 'h_bounce');
        pr.dmg *= 1 + kv(g, p, 'h_bounce', 1) / 100;
      }
      break;
    case 'werewolf:0':
      if (has(p, 'b_spin') && p.nth % 4 === 0) blast(g, p, p.x, p.z, 3.4, kv(g, p, 'b_spin') / 100, 'clawring');
      break;
    case 'werewolf:2': {
      for (let i = 0; i < pv(p, 'b_ghost'); i++) {
        const a = rot + Math.PI + (i - (pv(p, 'b_ghost') - 1) / 2) * 0.9;
        g.summon(p, 'wolf', p.x + Math.sin(a) * 1.8, p.z + Math.cos(a) * 1.8, 14);
      }
      if (has(p, 'b_terror')) for (const t of around(g, p, p.x, p.z, 6)) if (t.kind !== 'n') g.expose(t.kind === 'm' ? t.m : t.p, 6, kv(g, p, 'b_terror') / 100);
      if (p.path === 'alpha') for (const q of alliesOf(g, p)) if (dist(p, q) < 9) q.rageT = Math.max(q.rageT, 4);
      break;
    }
    case 'trader:0':
      // Каждый третий удар рассыпает монеты
      if (p.nth % 3 === 0) spillCoins(g, p, p, rot, 3 + pv(p, 't_mint'), 0.5 + 0.1 * pv(p, 't_mint'), COIN_HIT, 7.5);
      break;
    case 'trader:1': {
      const n = pv(p, 't_barrel');
      for (let i = 0; i < n; i++) {
        const a = rot + (i - (n - 1) / 2) * 0.34;
        const pr = g.fireProj(p, 'barrel', Math.sin(a), Math.cos(a), 11.5, 11, kv(g, p, 't_barrel', 1) / 100, 0.6, 0);
        pr.pierce = 99;
        pr.tag = 'heavy';
      }
      break;
    }
    case 'umbra:0':
      if (has(p, 'u_sleeve') && p.nth % 3 === 0) {
        const n = pv(p, 'u_sleeve');
        for (let i = 0; i < n; i++) {
          const a = rot + (i - (n - 1) / 2) * 0.24;
          g.fireProj(p, 'knife', Math.sin(a), Math.cos(a), 23, 9, 0.6 * duelCard(g, 'u_sleeve'), 0.35, 0);
        }
      }
      break;
    case 'trader:3':
      for (let i = 0; i < pv(p, 't_bunch'); i++) {
        const a = g.rng.range(0, Math.PI * 2);
        const r = g.rng.range(2.2, 4.8);
        g.addZone('weightlet', p.id, tx + Math.cos(a) * r, tz + Math.sin(a) * r, 1.9, 0, 1.15 + i * 0.16, 1.1 * duelCard(g, 't_bunch')).tag = 'heavy';
      }
      break;
    case 'dwarf:3': {
      const at = { x: p.x, z: p.z };
      if (has(p, 'd_spikes')) {
        g.after(0.35, () => {
          for (const t of around(g, p, at.x, at.z, 8)) if (dist(t, at) + t.rad > 4.6) g.hit(p, t, kv(g, p, 'd_spikes') / 100, { stun: g.phase === 'duel' ? 0.2 : 0.5 });
          g.events.push({ e: 'fx', k: 'spikering', x: r2(at.x), z: r2(at.z), r: 8, pid: p.id });
        });
      }
      if (has(p, 'd_lava')) g.addZone('lava', p.id, at.x, at.z, 4.6, 3.2, 0.15, kv(g, p, 'd_lava') / 100).tag = 'fire';
      break;
    }
  }
}

/** Монета россыпи: доля силы атаки. */
const COIN_HIT = 0.34;
/** Кошель магната: полный — когда в нём примерно трёхволновой заработок. */
export const purseFill = (g: Game, p: Player): number => Math.min(1, p.gold / (60 + 30 * Math.min(25, g.round)));

/** Хозяин ярмарки рядом (или он сам): товарищей бережёт. */
export function fairShare(g: Game, t: Player): boolean {
  if (t.path === 'fairmaster') return true;
  if (g.phase === 'duel' || g.phase === 'siege') return false;
  for (const q of g.players.values()) if (q !== t && q.alive && q.path === 'fairmaster' && dist(q, t) < 8) return true;
  return false;
}

/** Россыпь монет купца: n штук веером от точки at. Бьют как обычная атака, если brought — ударом мошны. */
export function spillCoins(g: Game, p: Player, at: { x: number; z: number }, rot: number, n: number, arc: number, mult: number, reach: number) {
  const ring = arc > 6;
  for (let i = 0; i < n; i++) {
    const a = rot + (ring ? (i / n) * Math.PI * 2 : n > 1 ? (i / (n - 1) - 0.5) * arc : 0);
    const pr = g.fireProj(p, 'coin', Math.sin(a), Math.cos(a), 17 + (i % 2) * 1.5, reach, mult, 0.3, 0);
    pr.x = at.x + Math.sin(a) * 0.9;
    pr.z = at.z + Math.cos(a) * 0.9;
    if (has(p, 't_hop')) pr.keen = pv(p, 't_hop');
  }
}

/** Сундук-приманка лопается: взрыв, «Двойное дно» — ещё и монеты. */
export function chestPop(g: Game, p: Player, x: number, z: number) {
  const more = kv(g, p, 't_bottom') / 100;
  g.tagged('spark', () => {
    blast(g, p, x, z, 3.2, CHEST_POP * (1 + more), 'chestpop', { slow: 0.3, slowT: 1.5 });
    if (more) spillCoins(g, p, { x, z }, 0, pv(p, 't_bottom', 1), 7, 0.32 * duelCard(g, 't_bottom'), 7);
  });
}
/** Взрыв сундука и гиря: доля силы умений. */
export const CHEST_POP = 2.5;
export const WEIGHT_HIT = 3;

/** Приземление рывка или прыжка: карточки «Сокрушитель», «Неудержимый», «Вторая добыча», «Горящий след». */
export function dashEnd(g: Game, p: Player, kind: string, hits: number, pos: { x: number; z: number }) {
  if (kind === 'belly') {
    if (has(p, 't_pie')) {
      heal(g, p, (pv(p, 't_pie') / 100) * duelCard(g, 't_pie'));
      p.rageT = Math.max(p.rageT, 3 * Math.min(1, duelCard(g, 't_pie')));
      g.events.push({ e: 'fx', k: 'pie', x: r2(pos.x), z: r2(pos.z), pid: p.id });
    }
    return;
  }
  if (kind === 'charge') {
    if (has(p, 'w_crush')) {
      g.tagged('heavy', () => blast(g, p, pos.x, pos.z, 3, kv(g, p, 'w_crush') / 100, 'crush', { stun: g.phase === 'duel' ? 0.3 : 0.7 }));
    }
    if (hits > 0) p.cds[1] = Math.max(0, p.cds[1] - p.cdMax[1] * Math.min(0.9, kv(g, p, 'w_rush') / 100));
  } else if (kind === 'pounce' && hits > 0) p.cds[1] = Math.max(0, p.cds[1] - p.cdMax[1] * Math.min(0.9, kv(g, p, 'b_leap') / 100));
}

/** Убийство: облик ворона и зверя длится дольше и лечит. */
export function onKill(g: Game, p: Player) {
  if (p.demonT > 0 && has(p, 'h_soul')) {
    p.demonT = Math.min(13, p.demonT + 0.7);
    heal(g, p, 0.03);
  }
  if (p.beastT > 0 && has(p, 'b_feast')) {
    p.beastT = Math.min(14, p.beastT + 0.7);
    heal(g, p, 0.03);
  }
}

// ------------------------------------------------------------------ каждый тик: ауры, буря, резня

export function perkTick(g: Game, p: Player, dt: number) {
  if (p.guardT > 0) {
    p.guardT -= dt;
    if (p.guardT <= 0 || p.guard <= 0) p.guard = p.guardMax = p.guardT = 0;
  }
  p.auraT -= dt;
  if (p.auraT <= 0) {
    p.auraT = 0.5;
    if (p.demonT > 0 && has(p, 'h_flame')) g.tagged('fire', () => around(g, p, p.x, p.z, 3.4).forEach((t) => {
      g.hit(p, t, kv(g, p, 'h_flame') / 100);
      g.kindle(p, t, 0.7);
    }));
    if (p.beastT > 0 && has(p, 'b_moon')) {
      const near = around(g, p, p.x, p.z, 8);
      if (near.length) {
        const t = near[g.rng.int(0, near.length - 1)];
        g.events.push({ e: 'fx', k: 'moonray', x: r2(t.x), z: r2(t.z), r: 1.1, pid: p.id });
        g.hit(p, t, kv(g, p, 'b_moon') / 100);
      }
    }
  }
  // Берсерк: пылающие топоры вокруг
  if (p.stormT > 0) {
    p.stormT -= dt;
    p.stormTick -= dt;
    if (p.stormTick <= 0) {
      p.stormTick = 0.3;
      const pw = pathPower(g, p);
      g.tagged('wind', () => around(g, p, p.x, p.z, 3.8).forEach((t) => g.hit(p, t, 0.42 * pw)));
    }
  }
  // Кровавый клык: резня
  const k = p.massacre;
  if (k) {
    k.t -= dt;
    p.invulnT = Math.max(p.invulnT, 0.35);
    if (k.t <= 0) {
      k.t = 0.16;
      let best: Target | null = null;
      let bd = 8.5;
      for (const t of g.targetsFor(p)) {
        const id = g.targetId(t);
        const d = dist(t, p) - t.rad + (k.seen.has(id) ? 5 : 0) + (id === k.last ? 2.5 : 0);
        if (d < bd) {
          bd = d;
          best = t;
        }
      }
      if (!best || k.n <= 0) p.massacre = null;
      else {
        k.n--;
        k.last = g.targetId(best);
        k.seen.add(k.last);
        const a = g.rng.range(0, Math.PI * 2);
        const from = { x: p.x, z: p.z };
        const pos = { x: best.x + Math.cos(a) * (best.rad + 0.8), z: best.z + Math.sin(a) * (best.rad + 0.8) };
        resolveCollision(pos, PLAYER_RADIUS, g.obstacles, g.bound);
        p.x = pos.x;
        p.z = pos.z;
        p.rot = Math.atan2(best.x - p.x, best.z - p.z);
        p.faceT = 0.3;
        g.events.push({ e: 'fx', k: 'massacre', fx: r2(from.x), fz: r2(from.z), x: r2(best.x), z: r2(best.z), rot: r2(p.rot), pid: p.id });
        const t = best;
        // Когти достают и соседей
        g.tagged('feral', () => {
          g.hit(p, t, 1.3 * pathPower(g, p));
          for (const q of around(g, p, t.x, t.z, 2.4)) if (g.targetId(q) !== k.last) g.hit(p, q, 0.8 * pathPower(g, p));
        });
      }
    }
  }
}

// ------------------------------------------------------------------ умения путей

export function castPath(g: Game, p: Player, dx: number, dz: number, tx: number, tz: number) {
  const pw = pathPower(g, p);
  const duel = g.phase === 'duel';
  const sk = PATHS[p.path!].skill;
  const R = sk.radius ?? 0;
  switch (p.path) {
    case 'midnight':
    case 'puppeteer':
      umbraPath(g, p, tx, tz);
      break;
    case 'lifespring':
    case 'catalyst':
      alchPath(g, p, tx, tz, R);
      break;
    case 'paladin':
      g.addZone('judge', p.id, tx, tz, R, 0, 0.8, 3.0 * pw);
      break;
    case 'berserker':
      p.stormT = 6;
      p.stormTick = 0.15;
      g.events.push({ e: 'fx', k: 'bloodstorm', x: r2(p.x), z: r2(p.z), r: R, pid: p.id });
      break;
    case 'frost':
      g.addZone('blizzard', p.id, tx, tz, R, 5, 0.4, 0.42 * pw).tag = 'cold';
      break;
    case 'pyro': {
      const pr = g.fireProj(p, 'phoenix', dx, dz, PHOENIX_V, sk.range, 2.7 * pw, 1.8, 0);
      pr.pierce = 99;
      pr.end = { r: 4, mult: 1.6 * pw, k: 'phoenixend' };
      const road = g.addZone('firepath', p.id, pr.x, pr.z, 1.7, sk.range / PHOENIX_V + PHOENIX_BURN, 0.1, 0.2);
      road.tag = 'fire';
      road.a = Math.atan2(dx, dz);
      road.arc = 0;
      pr.road = road.id;
      g.events.push({ e: 'fx', k: 'phoenix', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), pid: p.id });
      break;
    }
    case 'hawkeye':
      p.drawT = 0.6;
      g.events.push({ e: 'fx', k: 'draw', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), r: sk.range, pid: p.id });
      g.after(0.6, () => {
        if (!p.alive) return;
        const pr = g.fireProj(p, 'dawnarrow', dx, dz, 62, sk.range, 8 * pw, 1.1, 0);
        pr.pierce = 99;
        pr.ghost = true;
        g.events.push({ e: 'fx', k: 'dawnshot', x: r2(p.x), z: r2(p.z), rot: r2(Math.atan2(dx, dz)), r: sk.range, pid: p.id });
      });
      break;
    case 'tempest':
      g.addZone('storm', p.id, tx, tz, R, 5, 0.6, 0.85 * pw).tag = 'spark';
      break;
    case 'voidlord':
      g.addZone('rift', p.id, tx, tz, R, 2.6, 0.35, 0.75 * pw);
      break;
    case 'avenger': {
      const zn = g.addZone('beam', p.id, p.x, p.z, sk.range, 2.2, 0.3, 1.7 * pw);
      zn.a = p.rot;
      zn.arc = 0.3;
      zn.tag = 'fire';
      p.beamT = 2.2;
      break;
    }
    case 'wildcaller':
      for (let i = -3; i <= 3; i++) {
        const pr = g.fireProj(p, 'hunt', dx, dz, 15 + (i % 2 ? 1.2 : 0), sk.range, 1.35 * pw, 0.8, 0);
        const back = 1.2 + Math.abs(i) * 0.55;
        pr.x = p.x + dz * i * 1.25 - dx * back;
        pr.z = p.z - dx * i * 1.25 - dz * back;
        pr.pierce = 99;
        pr.ghost = true;
        pr.life += back / 15;
      }
      g.events.push({ e: 'fx', k: 'wildhunt', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), pid: p.id });
      break;
    case 'grove':
      g.addZone('grove', p.id, tx, tz, R, 7, 0.5, 0.5 * pw);
      break;
    case 'alpha':
      g.addZone('moon', p.id, p.x, p.z, R, 6, 0.6, 0.75 * pw);
      break;
    case 'bloodfang':
      p.massacre = { n: 8, t: 0.12, last: null, seen: new Set() };
      p.invulnT = Math.max(p.invulnT, 0.5);
      g.events.push({ e: 'fx', k: 'bloodmark', x: r2(p.x), z: r2(p.z), r: R, pid: p.id });
      break;
    case 'gunner':
      for (let i = 0; i < 12; i++) {
        const a = i * 2.4;
        const r = R * Math.sqrt((i + 0.5) / 12) * g.rng.range(0.85, 1.05);
        g.addZone('rocketfall', p.id, tx + Math.cos(a) * r, tz + Math.sin(a) * r, 2.1, 0, 0.75 + i * 0.13 + (duel ? 0 : 0), 1.05 * pw).tag = 'heavy';
      }
      g.events.push({ e: 'fx', k: 'barrage', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), pid: p.id });
      break;
    case 'mountain':
      g.addZone('volcano', p.id, tx, tz, R, 6, 0.5, 1.6 * pw).tag = 'heavy';
      break;
    case 'magnate': {
      // Вал идёт строем: одна широкая волна, каждого бьёт раз и тащит перед собой
      const pr = g.fireProj(p, 'goldwave', dx, dz, 12, sk.range, 3.8 * pw, R, 0);
      pr.pierce = 99;
      pr.ghost = true;
      pr.end = { r: 4.2, mult: 1.8 * pw, k: 'goldcrash' };
      g.events.push({ e: 'fx', k: 'goldrush', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), pid: p.id });
      break;
    }
    case 'fairmaster':
      g.addZone('fair', p.id, tx, tz, R, 6, 0.6, 1.05 * pw).tag = 'fire';
      break;
  }
}

/** Зоны путей и карточек. true — вид зоны наш и уже обработан. */
export function updatePerkZone(g: Game, zn: Zone, dt: number): boolean {
  if (updateUmbraZone(g, zn, dt) || updateAlchZone(g, zn, dt)) return true;
  const p = zn.owner ? g.players.get(zn.owner) : undefined;
  const inside = () => (p ? around(g, p, zn.x, zn.z, zn.r) : []);
  const once = (f: () => void) => {
    if (!zn.fired) {
      zn.fired = true;
      f();
    }
  };
  /** Раз в step секунд. */
  const every = (step: number, f: () => void) => {
    zn.tickT -= dt;
    if (zn.tickT <= 0) {
      zn.tickT += step;
      f();
    }
  };
  const end = () => {
    if (zn.t >= zn.dur) g.zones.delete(zn.id);
  };
  const duel = g.phase === 'duel';
  switch (zn.kind) {
    case 'judge':
      once(() => {
        if (!p) return;
        g.tagged('heavy', () => inside().forEach((t) => g.hit(p, t, zn.dmg, { stun: duel ? 0.5 : 1.2 })));
        for (const q of alliesOf(g, p)) if (dist(q, zn) < zn.r + 2) heal(g, q, 0.22 * pathPower(g, p));
        g.events.push({ e: 'fx', k: 'judge', x: r2(zn.x), z: r2(zn.z), r: zn.r, pid: p.id });
        g.addZone('holy', p.id, zn.x, zn.z, zn.r + 0.6, 5, 0.2, 0.2 * pathPower(g, p));
      });
      if (zn.t > zn.delay + 0.15) g.zones.delete(zn.id);
      return true;
    case 'holy':
      every(0.5, () => {
        if (!p) return;
        inside().forEach((t) => g.hit(p, t, zn.dmg));
        for (const q of alliesOf(g, p)) if (dist(q, zn) < zn.r) heal(g, q, 0.02 * pathPower(g, p));
      });
      end();
      return true;
    case 'blizzard':
      every(0.5, () => {
        if (!p) return;
        zn.n = (zn.n ?? 0) + 1;
        // Четвёртый порыв вмораживает
        const freeze = zn.n === 4 || zn.n === 9;
        g.tagged(freeze ? 'cold' : null, () => inside().forEach((t) => g.hit(p, t, zn.dmg, { slow: 0.5, slowT: 0.8, ...(freeze ? { freeze: 1.5 } : {}) })));
        if (freeze) g.events.push({ e: 'fx', k: 'nova', x: r2(zn.x), z: r2(zn.z), r: zn.r, pid: p.id });
      });
      end();
      return true;
    case 'storm':
      every(0.33, () => {
        if (!p) return;
        const near = inside();
        const a = g.rng.range(0, Math.PI * 2);
        const r = g.rng.range(0.5, zn.r);
        const t = near.length ? near[g.rng.int(0, near.length - 1)] : null;
        const at = t ? { x: t.x, z: t.z } : { x: zn.x + Math.cos(a) * r, z: zn.z + Math.sin(a) * r };
        g.events.push({ e: 'fx', k: 'bolt', x: r2(at.x), z: r2(at.z), r: 1.4, pid: p.id });
        if (t) {
          g.tagged('spark', () => {
            g.hit(p, t, zn.dmg);
            chain(g, p, at, null, 2, zn.dmg * 0.5, 4, new Set([g.targetId(t)]));
          });
        }
      });
      end();
      return true;
    case 'rift': {
      if (p) for (const t of inside()) pull(g, t, zn.x, zn.z, 5.2 * dt);
      every(0.3, () => p && inside().forEach((t) => g.hit(p, t, zn.dmg, { slow: 0.4, slowT: 0.5 })));
      if (zn.t >= zn.dur + zn.delay) {
        if (p) g.tagged('heavy', () => blast(g, p, zn.x, zn.z, zn.r * 0.8, zn.dmg * 7.5, 'riftend', { stun: duel ? 0.4 : 0.8 }));
        g.zones.delete(zn.id);
      }
      return true;
    }
    case 'beam':
      if (!p || !p.alive || p.stunT > 0 || p.frozenT > 0) {
        if (p) p.beamT = 0;
        g.zones.delete(zn.id);
        return true;
      }
      zn.x = p.x;
      zn.z = p.z;
      zn.a = p.rot;
      every(0.2, () => {
        for (const t of inside()) {
          const d = dist(t, zn);
          let da = Math.atan2(t.x - zn.x, t.z - zn.z) - p.rot;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          if (d > 1.4 && Math.abs(da) > (zn.arc ?? 0.3) + t.rad / d) continue;
          g.hit(p, t, zn.dmg);
          g.kindle(p, t, 0.8);
        }
      });
      if (zn.t >= zn.dur) {
        p.beamT = 0;
        g.zones.delete(zn.id);
      }
      return true;
    case 'grove':
      once(() => {
        if (!p) return;
        const hold = duel ? 0.6 : 1.6;
        const caught = inside();
        g.tagged('heavy', () => caught.forEach((t) => g.hit(p, t, zn.dmg * 1.9, { stun: hold, slow: 0.4, slowT: 3 })));
        g.events.push({ e: 'fx', k: 'grove', x: r2(zn.x), z: r2(zn.z), r: zn.r, pid: p.id });
        // Корни обвивают тех, кого держат (рисуем не больше восьми ближних)
        caught.sort((a, b) => dist(a, zn) - dist(b, zn));
        for (const t of caught.slice(0, 8)) g.events.push({ e: 'fx', k: 'rootgrip', x: r2(t.x), z: r2(t.z), r: r2(t.rad), rot: hold, pid: p.id, ...preyId(t) });
      });
      every(0.7, () => {
        if (!p) return;
        for (const q of alliesOf(g, p)) if (dist(q, zn) < zn.r + 0.5) heal(g, q, 0.035 * pathPower(g, p));
        // Сначала замах — корень вырывается из земли, — потом удар
        zn.aim = inside().sort((a, b) => dist(a, zn) - dist(b, zn)).slice(0, 4);
        zn.hitT = LASH_WIND;
        for (const t of zn.aim) g.events.push({ e: 'fx', k: 'lash', fx: r2(zn.x), fz: r2(zn.z), x: r2(t.x), z: r2(t.z), r: r2(t.rad), pid: p.id, ...preyId(t) });
      });
      if (zn.aim && (zn.hitT = (zn.hitT ?? 0) - dt) <= 0) {
        for (const t of zn.aim) if (p && stands(g, t)) g.hit(p, t, zn.dmg, { slow: 0.4, slowT: 0.9 });
        zn.aim = undefined;
      }
      if (!zn.aim) end();
      return true;
    case 'moon':
      if (!p || !p.alive) {
        g.zones.delete(zn.id);
        return true;
      }
      zn.x = p.x;
      zn.z = p.z;
      every(0.42, () => {
        const near = inside();
        if (near.length) {
          const t = near[g.rng.int(0, near.length - 1)];
          g.events.push({ e: 'fx', k: 'moonray', x: r2(t.x), z: r2(t.z), r: 1.6, pid: p.id });
          for (const q of around(g, p, t.x, t.z, 2.2)) g.hit(p, q, zn.dmg);
        }
        for (const q of alliesOf(g, p)) if (dist(q, zn) < zn.r) heal(g, q, 0.012 * pathPower(g, p));
      });
      end();
      return true;
    case 'volcano':
      once(() => {
        if (!p) return;
        inside().forEach((t) => g.hit(p, t, zn.dmg, { stun: duel ? 0.5 : 0.9 }));
        g.events.push({ e: 'fx', k: 'volcano', x: r2(zn.x), z: r2(zn.z), r: zn.r, pid: p.id });
      });
      every(0.45, () => {
        if (!p) return;
        const near = around(g, p, zn.x, zn.z, 9);
        const t = near.length ? near[g.rng.int(0, near.length - 1)] : null;
        const a = g.rng.range(0, Math.PI * 2);
        const x = t ? t.x : zn.x + Math.cos(a) * 5;
        const z = t ? t.z : zn.z + Math.sin(a) * 5;
        const b = g.addZone('lavaball', p.id, x, z, 2, 0, 0.7, zn.dmg * 0.5);
        b.tag = 'fire';
        g.events.push({ e: 'fx', k: 'lavalob', fx: r2(zn.x), fz: r2(zn.z), x: r2(x), z: r2(z), pid: p.id });
      });
      end();
      return true;
    case 'fair':
      // Шатёр встал: под его пологом отряд лечится и бьёт сильнее, а фейерверки летят во врагов
      once(() => p && g.events.push({ e: 'fx', k: 'fair', x: r2(zn.x), z: r2(zn.z), r: zn.r, pid: p.id }));
      every(0.38, () => {
        if (!p) return;
        for (const q of alliesOf(g, p)) if (dist(q, zn) < zn.r + 0.5) {
          heal(g, q, 0.011 * pathPower(g, p));
          q.rageT = Math.max(q.rageT, 0.6);
        }
        const near = around(g, p, zn.x, zn.z, 10);
        const t = near.length ? near[g.rng.int(0, near.length - 1)] : null;
        const a = g.rng.range(0, Math.PI * 2);
        const r = g.rng.range(3, 7);
        const at = t ? { x: t.x, z: t.z } : { x: zn.x + Math.cos(a) * r, z: zn.z + Math.sin(a) * r };
        zn.n = (zn.n ?? 0) + 1;
        g.events.push({ e: 'fx', k: 'firework', fx: r2(zn.x), fz: r2(zn.z), x: r2(at.x), z: r2(at.z), r: zn.n % 5, pid: p.id });
        g.after(0.3, () => g.tagged('fire', () => around(g, p, at.x, at.z, 2).forEach((q) => g.hit(p, q, zn.dmg))));
      });
      end();
      return true;
    case 'weight':
    case 'weightlet': {
      const big = zn.kind === 'weight';
      if (p) {
        const hitAll = around(g, p, zn.x, zn.z, zn.r);
        for (const t of hitAll) {
          // Как и метеор, гиря не критует: одним ударом толпу не снести
          g.hit(p, t, 0, big ? { stun: duel ? 0.6 : 1.1 } : { stun: duel ? 0.15 : 0.4 }, g.rollDamage(p, zn.dmg, false));
          if (big && has(p, 't_gild') && t.kind !== 'n') {
            g.expose(t.kind === 'm' ? t.m : t.p, 6, kv(g, p, 't_gild') / 100);
            g.events.push({ e: 'fx', k: 'gild', x: r2(t.x), z: r2(t.z), r: r2(t.rad), pid: p.id, ...preyId(t) });
          }
        }
        g.events.push({ e: 'fx', k: big ? 'weight' : 'weightlet', x: r2(zn.x), z: r2(zn.z), r: zn.r, pid: p.id });
      }
      g.zones.delete(zn.id);
      return true;
    }
    case 'lavaball':
    case 'rocketfall':
    case 'minimeteor':
      if (p) {
        const r = zn.r * (zn.kind === 'rocketfall' && p.path === 'gunner' ? 1.2 : 1);
        blast(g, p, zn.x, zn.z, r, zn.dmg, zn.kind === 'rocketfall' ? 'rocketpop' : 'lavapop');
        if (zn.kind !== 'rocketfall') for (const t of around(g, p, zn.x, zn.z, r)) dot(g, p, t, 'burn', 2, 0.25);
      }
      g.zones.delete(zn.id);
      return true;
    case 'lava':
      every(0.5, () => p && inside().forEach((t) => {
        g.hit(p, t, zn.dmg);
        g.kindle(p, t, 0.7);
      }));
      end();
      return true;
    case 'duskfire':
    case 'firepath':
      every(0.5, () => p && g.targetsFor(p).forEach((t) => {
        if (offRoad(zn, t.x, t.z) - t.rad >= zn.r) return;
        g.hit(p, t, zn.dmg);
        g.kindle(p, t, 0.7);
      }));
      end();
      return true;
    case 'trap':
      if (p && !zn.fired && inside().length) {
        zn.fired = true;
        for (const t of around(g, p, zn.x, zn.z, 2.6)) g.hit(p, t, zn.dmg, { stun: duel ? 0.6 : 1.4 });
        g.events.push({ e: 'fx', k: 'trapsnap', x: r2(zn.x), z: r2(zn.z), r: 2.6, pid: p.id });
        g.zones.delete(zn.id);
      }
      end();
      return true;
  }
  return false;
}

/** Снаряд героя попал: карточки, привязанные к выстрелу. */
export function projHit(g: Game, p: Player, pr: Proj, t: Target) {
  if (pr.fromMinion) return;
  const id = g.targetId(t);
  if (pr.kind === 'bolt') {
    if (has(p, 'm_rime') || p.path === 'frost') g.slow(p, t, 0.28, 1.6);
    if (has(p, 'm_chain')) chain(g, p, t, null, pv(p, 'm_chain'), 0.57 * duelCard(g, 'm_chain'), 5.5, new Set([id]));
  } else if (pr.kind === 'spirit') {
    if (has(p, 's_mark') && t.kind !== 'n') {
      const o = t.kind === 'm' ? t.m : t.p;
      o.markBy = p.id;
      o.markT = 6;
    }
    if (has(p, 's_fork') && !pr.child) {
      const near = g.targetsFor(p).filter((q) => g.targetId(q) !== id && dist(q, t) < 8).sort((a, b) => dist(a, t) - dist(b, t));
      const base = Math.atan2(pr.vx, pr.vz);
      for (let i = 0; i < 2; i++) {
        const q = near[i];
        const a = q ? Math.atan2(q.x - t.x, q.z - t.z) : base + (i ? 0.7 : -0.7);
        const c = g.fireProj(p, 'spirit', Math.sin(a), Math.cos(a), 15, 8, kv(g, p, 's_fork') / 100, 0.4, 0);
        c.x = t.x + Math.sin(a) * 0.4;
        c.z = t.z + Math.cos(a) * 0.4;
        c.hit.add(id);
        c.child = true;
      }
    }
  } else if (pr.kind === 'arrow') {
    if (pr.poison) {
      dot(g, p, t, 'poison', 4, pr.poison, true);
      g.slow(p, t, 0.3, 2);
    }
  } else if (pr.kind === 'pellet') {
    if (has(p, 'd_burn')) dot(g, p, t, 'burn', 3, (kv(g, p, 'd_burn') / 100) * 0.6, true);
  } else if (pr.kind === 'goldwave') {
    // Вал подхватывает и несёт врагов вперёд
    const l = Math.hypot(pr.vx, pr.vz) || 1;
    g.slow(p, t, 0.45, 1.5);
    pull(g, t, t.x + (pr.vx / l) * 6, t.z + (pr.vz / l) * 6, 3.2);
  } else if (pr.kind === 'barrel') g.slow(p, t, 0.3, 1);
  else if (pr.kind === 'phoenix') dot(g, p, t, 'burn', 3, 0.6);
}

/** Снаряд кончился: разрывная стрела, феникс, ракета турели. */
export function projEnd(g: Game, p: Player, pr: Proj) {
  if (pr.end) {
    g.basicAttack = !!pr.basic;
    g.tagged(pr.tag ?? null, () => blast(g, p, pr.x, pr.z, pr.end!.r, pr.end!.mult, pr.end!.k));
    if (pr.kind === 'glob' || pr.kind === 'vitaglob') splashEnd(g, p, pr);
    g.basicAttack = false;
  }
}
