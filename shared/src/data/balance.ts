import type { HeroClass, Stats } from '../types';
import { CLASSES } from './classes';
import { SKILL_POWER } from './items';
import type { PathId } from './perks';

/**
 * Равные дуэли. Классы и пути по-разному растут со снаряжением и по-разному удобны друг против друга, поэтому удар
 * героя по герою (и по его помощникам) умножается на две поправки: общую для бойца и для пары «кто — против кого».
 * Числа подобраны прогонами ботов (tools/sim/duel-tune.ts): подходящие комплекты одной редкости у обоих, все пять
 * редкостей, случайные карточки. На бой с мобами не влияют.
 */
export type Fighter = HeroClass | PathId;

/** Урон героя по герою в дуэли: бой должен длиться, а не решаться одной связкой умений. */
export const DUEL_DMG = 0.6;
/**
 * Стойкость в дуэли: насколько герой крепче или слабее обычного для вещей такой же силы — засчитывается лишь частью.
 * Иначе маг в латах непобедим, а в мантии беззащитен: сила умений у всех вещей одинакова, а здоровье и броня — нет.
 */
export const DUEL_EVEN = 0.7;
/** Обычные здоровье и броня вещей на единицу их силы. */
const HP_PER = 60;
const ARMOR_PER = 10;
const POWER_SUM = Object.entries(SKILL_POWER).reduce((s, [k, v]) => (k === 'companion' ? s : s + v), 0);
export function duelEven(cls: HeroClass, st: Stats): number {
  const base = CLASSES[cls].base;
  const lvl = gearLevel(cls, st);
  const tough = st.maxHp * (50 + st.armor);
  const usual = (base.maxHp + HP_PER * lvl) * (50 + base.armor + ARMOR_PER * lvl);
  return Math.pow(tough / usual, DUEL_EVEN);
}
/** После оглушения или заморозки соперник столько секунд держится на ногах: цепочкой контроля не убить. */
export const DUEL_STEADY = 2.5;

/**
 * Доля силы умения пути против героя. По толпе умения равны, а одного соперника «Резня» или вулкан накрывают целиком,
 * тогда как от стрелы или взгляда он уходит — поэтому у каждого своя доля.
 */
export const DUEL_PATH: Record<PathId, number> = {
  paladin: 0.92, berserker: 0.27, frost: 0.51, pyro: 0.5, hawkeye: 1.1, tempest: 0.22, voidlord: 0.34, avenger: 0.79, wildcaller: 0.87, grove: 0.28, alpha: 0.46, bloodfang: 0.56, gunner: 1.03, mountain: 0.25,
};

/** Сила вещей героя (обычные вещи 5-й волны ≈ 1,6, реликвии 24-й ≈ 21): силу умений даёт каждая вещь. */
const gearLevel = (cls: HeroClass, st: Stats): number => Math.max(0, st.skillPower - CLASSES[cls].base.skillPower) / POWER_SUM;

/** Сила бойца: класс до выбора пути, затем путь. */
export const DUEL_POWER: Record<string, number> = {
  warrior: 1.04, mage: 0.98, archer: 0.86, hunter: 1.02, summoner: 1, werewolf: 0.95, dwarf: 1.19,
  paladin: 1.07, berserker: 1.13, frost: 1, pyro: 1, hawkeye: 0.82, tempest: 0.71, voidlord: 1.11, avenger: 1.21, wildcaller: 1.13, grove: 1.15, alpha: 0.82, bloodfang: 0.71, gunner: 1.14, mountain: 1.2,
};

/** Поправка пары: DUEL_PAIR[a][b] — во сколько раз сильнее a бьёт b (обратная — для b против a). */
export const DUEL_PAIR: Record<string, Record<string, number>> = {
  warrior: { mage: 0.94, archer: 0.98, hunter: 1.03, summoner: 0.94, werewolf: 1.02, dwarf: 1.04 },
  mage: { archer: 1.02, hunter: 1.01, summoner: 1.01, werewolf: 1.15, dwarf: 0.86 },
  archer: { hunter: 0.91, summoner: 1.08, werewolf: 1.06, dwarf: 0.91 },
  hunter: { summoner: 0.91, werewolf: 0.98, dwarf: 1.12 },
  summoner: { werewolf: 0.95, dwarf: 1.04 },
  werewolf: { dwarf: 1.13 },
  paladin: { berserker: 1.05, frost: 0.94, pyro: 0.88, hawkeye: 0.94, tempest: 1, voidlord: 1.01, avenger: 1.06, wildcaller: 0.98, grove: 0.99, alpha: 1.03, bloodfang: 0.99, gunner: 0.97, mountain: 0.98 },
  berserker: { frost: 0.9, pyro: 0.89, hawkeye: 0.95, tempest: 0.96, voidlord: 1, avenger: 1.02, wildcaller: 0.96, grove: 1.02, alpha: 0.99, bloodfang: 0.9, gunner: 0.94, mountain: 1 },
  frost: { pyro: 0.98, hawkeye: 0.86, tempest: 0.97, voidlord: 0.91, avenger: 0.91, wildcaller: 1.02, grove: 1.02, alpha: 1.2, bloodfang: 1.21, gunner: 0.86, mountain: 0.92 },
  pyro: { hawkeye: 0.85, tempest: 0.99, voidlord: 0.99, avenger: 0.88, wildcaller: 1.04, grove: 1.01, alpha: 1.17, bloodfang: 1.24, gunner: 0.86, mountain: 0.89 },
  hawkeye: { tempest: 1.02, voidlord: 0.79, avenger: 0.75, wildcaller: 1, grove: 0.97, alpha: 1, bloodfang: 1.08, gunner: 1.02, mountain: 1.02 },
  tempest: { voidlord: 0.78, avenger: 0.86, wildcaller: 1.13, grove: 1.12, alpha: 1.05, bloodfang: 1.07, gunner: 0.95, mountain: 1.01 },
  voidlord: { avenger: 1.09, wildcaller: 0.74, grove: 0.82, alpha: 0.97, bloodfang: 0.88, gunner: 1.13, mountain: 1.14 },
  avenger: { wildcaller: 0.78, grove: 0.96, alpha: 0.92, bloodfang: 0.96, gunner: 1.09, mountain: 1.16 },
  wildcaller: { grove: 0.94, alpha: 0.96, bloodfang: 0.95, gunner: 0.91, mountain: 0.93 },
  grove: { alpha: 0.96, bloodfang: 0.93, gunner: 0.9, mountain: 0.91 },
  alpha: { bloodfang: 0.9, gunner: 1.22, mountain: 1.2 },
  bloodfang: { gunner: 1.03, mountain: 1.05 },
  gunner: { mountain: 1.02 },
};

/** Одни классы растут с вещами быстрее других: степень от силы вещей, 0 — вровень со всеми. */
export const DUEL_GROW: Record<string, number> = {
  warrior: 0.06, mage: -0.01, archer: -0.16, hunter: 0, summoner: 0.11, werewolf: -0.03, dwarf: 0.04,
  paladin: 0.16, berserker: 0.13, frost: -0.02, pyro: -0.03, hawkeye: -0.13, tempest: -0.11, voidlord: -0.05, avenger: -0.06, wildcaller: 0.06, grove: -0.03, alpha: -0.04, bloodfang: 0.08, gunner: 0.04, mountain: 0.02,
};
/** Сила вещей, для которой подобрана DUEL_POWER: до пути и с путём. */
const MID = { early: 3, late: 10 };

export function duelPower(a: Fighter, cls: HeroClass, st: Stats, b: Fighter | null): number {
  const pair = b ? (DUEL_PAIR[a]?.[b] ?? 1 / (DUEL_PAIR[b]?.[a] ?? 1)) : 1;
  const lvl = Math.min(22, Math.max(1, gearLevel(cls, st))) / (a === cls ? MID.early : MID.late);
  return (DUEL_POWER[a] ?? 1) * Math.pow(lvl, DUEL_GROW[a] ?? 0) * pair;
}

/**
 * Волны: сила удара по мобам — чтобы золото и убийства делились между героями поровну. Без поправки призыватель,
 * оборотень и охотник забирали к 20-й волне вдвое больше мага и лучника: золото достаётся добившему, и перевес
 * копился. Подобрано tools/sim/pve-tune.ts — по полным играм и по отрядам в полном эпике и легендарных вещах.
 */
export const WAVE_POWER: Record<string, number> = {
  warrior: 1.13, mage: 1.1, archer: 1.07, hunter: 0.9, summoner: 0.84, werewolf: 0.9, dwarf: 1.24,
  paladin: 1.16, berserker: 1.1, frost: 1.12, pyro: 1.04, hawkeye: 1.03, tempest: 1.11, voidlord: 0.87, avenger: 0.88, wildcaller: 0.82, grove: 0.87, alpha: 0.87, bloodfang: 0.95, gunner: 1.21, mountain: 1.29,
};
/** Поправка роста с вещами (степень от силы вещей; 0 — вровень со всеми). */
export const WAVE_GROW: Record<string, number> = {
  warrior: 0.09, mage: 0.05, archer: 0, hunter: -0.02, summoner: -0.06, werewolf: -0.03, dwarf: -0.02,
};
export function wavePower(a: Fighter, cls: HeroClass, st: Stats): number {
  const lvl = Math.min(22, Math.max(1, gearLevel(cls, st))) / 5;
  return (WAVE_POWER[a] ?? 1) * Math.pow(lvl, WAVE_GROW[cls] ?? 0);
}
