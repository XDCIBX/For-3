import { MAX_PLAYERS, MAX_ROUNDS } from '../constants';
import { DIFFICULTIES, type Difficulty } from '../data/difficulty';
import { emptyEquip, makeItem, RARITY, TEMPLATE_BY_ID } from '../data/items';
import { PATHS, PERK_BY_ID, PERK_MAX, type PathId } from '../data/perks';
import { emptyTown, TOWN_MAX, type BuildingId, type Town } from '../data/town';
import { HERO_CLASSES, RARITIES, type Equip, type HeroClass, type Phase, type Rarity, type Stats } from '../types';
import type { Game, Player } from './game';

/**
 * Сохранение игры. Две части:
 *  — **контрольная точка** (`at`): конец волны, начало волны или сборы к осадам. Мобов в этот миг нет, поэтому она
 *    маленькая (1–3 КБ), собирается из понятных полей и переживает обновления игры. Ею продолжают и по сети;
 *  — **точное место** (`live`, только одиночная игра): всё, что было в бою, — мобы, снаряды, зоны, перезарядки.
 *    Годится лишь для той же версии игры (`LIVE_V`); другая — игра продолжится с контрольной точки.
 */
export const SAVE_V = 1;
/** Версия точного места. Изменились поля героя, моба, снаряда, зоны, помощника — поднять (тест напомнит). */
export const LIVE_V = 3;

export interface SaveItem {
  t: string;
  r: Rarity;
  s: Partial<Stats>;
  p: number;
}

export interface SaveHero {
  n: string;
  /** Бот. */
  b: boolean;
  c: HeroClass;
  g: number;
  /** Счёт: убийства, победы и поражения в дуэлях, урон. */
  k: number;
  w: number;
  l: number;
  d: number;
  eq: SaveItem[];
  /** Уровни домов (нулевые не пишем). */
  tw: Partial<Town>;
  pk: Record<string, number>;
  pt: PathId | null;
}

export interface Save {
  v: number;
  /** Игра, к которой относится сохранение: автосохранения одной игры сменяют друг друга. */
  id: string;
  /** Контрольная точка: волна пройдена, волна начинается, сборы к осадам. */
  at: 'done' | 'start' | 'prep';
  rd: number;
  /** Где была игра в миг сохранения (для списка сохранений). */
  ph: Phase;
  seed: number;
  rng: [number, number];
  df: Difficulty;
  H: SaveHero[];
  live?: { v: number; g: unknown };
}

const newId = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);

/** Фазы, в которых сохранять нечего. */
export const canSave = (ph: Phase) => ph !== 'lobby' && ph !== 'gameover';

// ------------------------------------------------------------------ контрольная точка

export function checkpoint(g: Game, at: Save['at']): Save {
  const hero = (p: Player): SaveHero => ({
    n: p.name,
    b: p.bot,
    c: p.cls,
    g: p.gold,
    k: p.kills,
    w: p.pvpWins,
    l: p.pvpLosses,
    d: Math.round(p.dmgDealt),
    eq: Object.values(p.equip).flatMap((i) => (i ? [{ t: i.tpl, r: i.rarity, s: { ...i.stats }, p: i.price }] : [])),
    tw: Object.fromEntries(Object.entries(p.town).filter(([, v]) => v > 0)),
    pk: { ...p.perks },
    pt: p.path,
  });
  return { v: SAVE_V, id: (g.gameId ||= newId()), at, rd: g.round, ph: g.phase, seed: g.seed, rng: g.rngState(), df: g.difficulty, H: [...g.players.values()].map(hero) };
}

const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const own = <T>(m: Record<string, T>, k: unknown): T | undefined => (typeof k === 'string' && Object.prototype.hasOwnProperty.call(m, k) ? m[k] : undefined);

/**
 * Проверка чужих данных: сохранение приходит на сервер от игрока, а в браузере могло испортиться. Всё собирается заново
 * из известных вещей, карточек и домов, числа — в пределах возможного. Не вышло — null. Точное место не проверяется.
 */
export function cleanSave(raw: unknown): Save | null {
  const s = obj(raw);
  if (s.v !== SAVE_V || !Array.isArray(s.H) || !s.H.length || s.H.length > MAX_PLAYERS) return null;
  if (s.at !== 'done' && s.at !== 'start' && s.at !== 'prep') return null;
  const seen = new Set<string>();
  const H: SaveHero[] = [];
  for (const x of s.H) {
    const h = obj(x);
    const c = h.c as HeroClass;
    if (!HERO_CLASSES.includes(c) || seen.has(c)) return null;
    seen.add(c);
    const slots = new Set<string>();
    const eq: SaveItem[] = [];
    for (const y of Array.isArray(h.eq) ? h.eq.slice(0, 12) : []) {
      const i = obj(y);
      const tpl = own(TEMPLATE_BY_ID, i.t);
      if (!tpl || slots.has(tpl.slot) || (tpl.cls && tpl.cls !== c) || !RARITIES.includes(i.r as Rarity)) continue;
      slots.add(tpl.slot);
      const r = (tpl.only ?? i.r) as Rarity;
      const best = makeItem(tpl, r, MAX_ROUNDS + 1);
      const st: Partial<Stats> = {};
      for (const [k, top] of Object.entries(best.stats) as [keyof Stats, number][]) {
        // Тяжёлые латы убавляют уклонение: такое число — отрицательное
        const v = top < 0 ? num(own(obj(i.s), k), top, 0) : num(own(obj(i.s), k), 0, top * 1.13 + 0.01);
        if (v) st[k] = v;
      }
      eq.push({ t: tpl.id, r, s: st, p: Math.round(num(i.p, 0, best.price * 1.2)) });
    }
    const tw: Partial<Town> = {};
    const lv = obj(h.tw);
    for (const b of Object.keys(emptyTown()) as BuildingId[]) {
      const v = Math.floor(num(own(lv, b), 0, TOWN_MAX));
      if (v > 0) tw[b] = v;
    }
    const pk: Record<string, number> = {};
    for (const [id, v] of Object.entries(obj(h.pk))) {
      const def = own(PERK_BY_ID, id);
      if (def && (!def.cls || def.cls === c)) pk[id] = Math.floor(num(v, 1, PERK_MAX));
    }
    const path = own(PATHS, h.pt);
    H.push({
      n: String(h.n ?? '').replace(/[<>]/g, '').trim().slice(0, 14) || 'Герой',
      b: h.b === true,
      c,
      g: Math.floor(num(h.g, 0, 1e6)),
      k: Math.floor(num(h.k, 0, 1e6)),
      w: Math.floor(num(h.w, 0, 1e4)),
      l: Math.floor(num(h.l, 0, 1e4)),
      d: Math.floor(num(h.d, 0, 1e9)),
      eq,
      tw,
      pk,
      pt: path && path.cls === c ? (h.pt as PathId) : null,
    });
  }
  const rd = Math.floor(num(s.rd, 1, MAX_ROUNDS));
  const r = Array.isArray(s.rng) ? s.rng : [];
  const live = obj(s.live);
  return {
    v: SAVE_V,
    id: typeof s.id === 'string' && /^[a-z0-9]{4,24}$/.test(s.id) ? s.id : newId(),
    at: s.at === 'prep' && rd < MAX_ROUNDS ? 'start' : s.at,
    rd,
    ph: typeof s.ph === 'string' ? (s.ph.slice(0, 16) as Phase) : 'intro',
    seed: num(s.seed, -(2 ** 31), 2 ** 32) | 0,
    rng: [num(r[0], 0, 2 ** 32 - 1) >>> 0, num(r[1], 0, 2 ** 32 - 1) >>> 0],
    df: DIFFICULTIES.includes(s.df as Difficulty) ? (s.df as Difficulty) : 'easy',
    H,
    ...(live.v === LIVE_V && live.g ? { live: { v: LIVE_V, g: live.g } } : {}),
  };
}

/** Снаряжение героя из сохранения: вещи собираются заново, характеристики — какими были. */
export function savedEquip(h: SaveHero): Equip {
  const eq = emptyEquip();
  for (const i of h.eq) {
    const tpl = TEMPLATE_BY_ID[i.t];
    if (tpl && RARITY[i.r]) eq[tpl.slot] = { ...makeItem(tpl, i.r, 1), stats: { ...i.s }, price: i.p };
  }
  return eq;
}

// ------------------------------------------------------------------ точное место

/** Что в игре меняется по ходу и нужно, чтобы продолжить с того же мига. Карта строится заново по зерну. */
const LIVE_KEYS = [
  'phase', 'round', 'timer', 'time', 'tick', 'players', 'mobs', 'projs', 'zones', 'minions', 'dots', 'shop', 'shopT', 'rerollAt', 'spawnQueue', 'spawnT',
  'mobsTotal', 'duels', 'duelIdx', 'camps', 'worldTime', 'siegeTime', 'sieges', 'siegeIdx', 'siegeCap', 'siegeTargets', 'reinforceT', 'startRound',
  'testEndgame', 'difficulty', 'nextId', 'pidCounter',
] as const;
/** Чего в снимке нет намеренно: пересчитывается каждый тик, строится заново или живёт один миг. */
export const LIVE_SKIP = [
  'seed', 'world', 'rng', 'perkRng', 'gameId', 'saved', 'point', 'paused', 'events', 'result', 'queue', 'dirty', 'minionStrike', 'basicAttack', 'tag', 'inCombo',
  'stealthy', 'unitTgtCount', 'siegeFront', 'plazaFoes', 'testPath',
];
export const liveKeys = (): readonly string[] => LIVE_KEYS;

/** В JSON без потерь: словари, множества и бесконечности — помеченными объектами. */
function enc(v: unknown, key = ''): unknown {
  if (typeof v === 'number') return Number.isFinite(v) ? v : { $: 'n', v: String(v) };
  if (v === null || typeof v !== 'object') return typeof v === 'function' ? undefined : v;
  if (v instanceof Map) return { $: 'm', v: [...v].map(([k, x]) => [k, enc(x)]) };
  if (v instanceof Set) return { $: 's', v: [...v] };
  if (Array.isArray(v)) return v.map((x) => enc(x, key));
  const out: Record<string, unknown> = {};
  // Корни древа держат ссылки на самих врагов — замах просто повторится
  for (const [k, x] of Object.entries(v)) if (x !== undefined && k !== 'aim' && k !== 'hitT') out[k] = enc(x, k);
  return out;
}

function dec(v: unknown): unknown {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(dec);
  const o = v as Record<string, unknown>;
  if (o.$ === 'n') return Number(o.v);
  if (o.$ === 'm') return new Map((o.v as [string | number, unknown][]).map(([k, x]) => [k, dec(x)]));
  if (o.$ === 's') return new Set(o.v as unknown[]);
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(o)) if (k !== '__proto__') out[k] = dec(x);
  return out;
}

export function packLive(g: Game): Save['live'] {
  const src = g as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = { rng: g.rngState() };
  for (const k of LIVE_KEYS) out[k] = enc(src[k]);
  return { v: LIVE_V, g: out };
}

/** Поля точного места, готовые к подстановке в игру; null — снимок от другой версии или испорчен. */
export function unpackLive(live: Save['live']): (Record<string, unknown> & { rng: [number, number] }) | null {
  if (!live || live.v !== LIVE_V) return null;
  const src = obj(live.g);
  const out: Record<string, unknown> = {};
  for (const k of LIVE_KEYS) {
    if (!(k in src)) return null;
    out[k] = dec(src[k]);
  }
  for (const k of ['players', 'mobs', 'projs', 'zones', 'minions', 'dots', 'siegeTargets']) if (!(out[k] instanceof Map)) return null;
  if (!(out.players as Map<string, Player>).size || !canSave(out.phase as Phase)) return null;
  const rng = src.rng;
  if (!Array.isArray(rng) || rng.length !== 2) return null;
  return Object.assign(out, { rng: rng as [number, number] });
}
