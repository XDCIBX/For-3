import type { Stats } from '../types';

/**
 * Поселение героя: после покупок в таверне у каждого игрока есть минута, чтобы улучшить дома своего поселения.
 * Дома дают постоянные бонусы герою до конца игры (в том числе в дуэлях), укрепления пока только строятся —
 * их роль появится в следующих стадиях игры.
 */
export const BUILDINGS = ['forge', 'armory', 'temple', 'shrine', 'bank', 'walls', 'towers', 'trebuchet'] as const;
export type BuildingId = (typeof BUILDINGS)[number];
export type Town = Record<BuildingId, number>;

/** Сколько секунд длится стадия поселения. */
export const TOWN_TIME = 60;
export const TOWN_MAX = 5;

export interface BuildingDef {
  id: BuildingId;
  /** Укрепление (стены, башни, требушеты): строится, но пока ни на что не влияет. */
  fort: boolean;
  /** Цена перехода на уровень 1…5. */
  cost: readonly number[];
}

const ECON = [50, 90, 150, 230, 340] as const;
const FORT = [70, 120, 190, 280, 400] as const;

export const BUILDING_DEFS: Record<BuildingId, BuildingDef> = {
  forge: { id: 'forge', fort: false, cost: ECON },
  armory: { id: 'armory', fort: false, cost: ECON },
  temple: { id: 'temple', fort: false, cost: ECON },
  shrine: { id: 'shrine', fort: false, cost: ECON },
  bank: { id: 'bank', fort: false, cost: ECON },
  walls: { id: 'walls', fort: true, cost: FORT },
  towers: { id: 'towers', fort: true, cost: FORT },
  trebuchet: { id: 'trebuchet', fort: true, cost: FORT },
};

export function emptyTown(): Town {
  return { forge: 0, armory: 0, temple: 0, shrine: 0, bank: 0, walls: 0, towers: 0, trebuchet: 0 };
}

/** Цена следующего уровня или null, если дом уже на максимуме. */
export function upgradeCost(id: BuildingId, lvl: number): number | null {
  return lvl >= TOWN_MAX ? null : BUILDING_DEFS[id].cost[lvl];
}

/** Сила каждого дома на уровень (для подсказок и расчёта). */
export const TOWN_PER_LEVEL = {
  /** Кузница: урон и сила умений, +% за уровень. */
  forge: 0.05,
  /** Оружейная: броня, +% и +плоско за уровень. */
  armoryPct: 0.06,
  armoryFlat: 2,
  /** Храм: восстановление здоровья, +% и +плоско (ед./с) за уровень. */
  templePct: 0.12,
  templeFlat: 0.6,
  /** Алтарь возрождения: время возрождения, −% за уровень. */
  shrine: 0.1,
  /** Банк: всё золото за мобов и волны, +% за уровень. */
  bank: 0.06,
} as const;

/** Характеристики героя с бонусами поселения (вызывается после вещей). */
export function applyTown(s: Stats, town: Town | undefined): Stats {
  if (!town) return s;
  const k = TOWN_PER_LEVEL;
  if (town.forge) {
    s.damage *= 1 + k.forge * town.forge;
    s.skillPower *= 1 + k.forge * town.forge;
  }
  if (town.armory) s.armor = s.armor * (1 + k.armoryPct * town.armory) + k.armoryFlat * town.armory;
  if (town.temple) s.regen = s.regen * (1 + k.templePct * town.temple) + k.templeFlat * town.temple;
  return s;
}

/** Множитель времени возрождения (алтарь). */
export function respawnMult(town: Town | undefined): number {
  return 1 - TOWN_PER_LEVEL.shrine * (town?.shrine ?? 0);
}

/** Множитель золота (банк). */
export function goldMult(town: Town | undefined): number {
  return 1 + TOWN_PER_LEVEL.bank * (town?.bank ?? 0);
}
