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
  paladin: 0.92, berserker: 0.27, frost: 0.51, pyro: 0.5, hawkeye: 0.58, tempest: 0.22, voidlord: 0.14, avenger: 0.19, wildcaller: 0.87, grove: 0.42, alpha: 0.46, bloodfang: 0.56, gunner: 1.03, mountain: 0.25,
};

/**
 * Доля силы карточки против героя (1 — как по мобам). Один и тот же прибавок по толпе и по одному подвижному сопернику
 * стоит по-разному: лунная стрела всегда находит единственную цель, а вихрь собирать некого. Подобрано так, чтобы любая
 * карточка второй ступени склоняла бой равных примерно одинаково (tools/sim/cards.ts, TUNE=1).
 */
export const DUEL_CARD: Record<string, number> = {
  w_wave: 0.37, w_bleed: 0.51, w_crush: 1.98, w_rush: 2, w_vortex: 0.45, w_fire: 0.48, w_thunder: 0.33, w_bulwark: 0.39,
  m_chain: 2, m_rime: 0.88, m_split: 2, m_inferno: 2, m_shatter: 2, m_wave: 2, m_shower: 1.47, m_gravity: 0.97,
  a_pierce: 2, a_blast: 1.27, a_fan: 1.6, a_poison: 1.98, a_trap: 2, a_volley: 0.45, a_hunt: 0.89, a_storm: 0.75,
  h_brand: 0.51, h_rift: 0.33, h_trail: 1.08, h_echo: 0.43, h_twin: 2, h_bounce: 0.73, h_soul: 0.34, h_flame: 0.4,
  s_fork: 0.44, s_mark: 0.34, s_burst: 0.33, s_pack: 0.12, s_lava: 1.05, s_titan: 1.51, s_choir: 0.54, s_spring: 0.24,
  b_bleed: 0.27, b_spin: 0.4, b_crater: 2, b_leap: 2, b_ghost: 0.19, b_terror: 0.21, b_feast: 1.11, b_moon: 0.12,
  d_shot: 0.38, d_burn: 0.59, d_cluster: 1.27, d_magnet: 0.85, d_twin: 0.3, d_rocket: 1.06, d_spikes: 0.99, d_lava: 1.3,
  g_echo: 0.74, g_guard: 0.39, p_might: 0.85, p_haste: 1.85,
};

/** Сила вещей героя (обычные вещи 5-й волны ≈ 1,6, реликвии 24-й ≈ 21): силу умений даёт каждая вещь. */
const gearLevel = (cls: HeroClass, st: Stats): number => Math.max(0, st.skillPower - CLASSES[cls].base.skillPower) / POWER_SUM;

/** Сила бойца: класс до выбора пути, затем путь. */
export const DUEL_POWER: Record<string, number> = {
  warrior: 1.02, mage: 1.047, archer: 0.861, hunter: 1.02, summoner: 1.053, werewolf: 0.955, dwarf: 1.131,
  paladin: 0.979, berserker: 1.05, frost: 1.059, pyro: 1.081, hawkeye: 0.819, tempest: 0.714, voidlord: 0.999, avenger: 1.141, wildcaller: 1.351, grove: 1.351, alpha: 0.812, bloodfang: 0.716, gunner: 1.131, mountain: 1.218,
};

/** Поправка пары: DUEL_PAIR[a][b] — во сколько раз сильнее a бьёт b (обратная — для b против a). */
export const DUEL_PAIR: Record<string, Record<string, number>> = {
  warrior: { mage: 0.97, archer: 0.97, hunter: 1.01, summoner: 0.84, werewolf: 0.95, dwarf: 1.03 },
  mage: { archer: 1.05, hunter: 0.95, summoner: 0.94, werewolf: 0.98, dwarf: 0.88 },
  archer: { hunter: 0.88, summoner: 1.01, werewolf: 0.95, dwarf: 0.87 },
  hunter: { summoner: 0.85, werewolf: 0.88, dwarf: 1.12 },
  summoner: { werewolf: 1.02, dwarf: 1.21 },
  werewolf: { dwarf: 1.21 },
  paladin: { berserker: 1.05, frost: 0.99, pyro: 0.92, hawkeye: 1.02, tempest: 1.12, voidlord: 1, avenger: 1, wildcaller: 0.74, grove: 0.74, alpha: 0.94, bloodfang: 0.93, gunner: 0.91, mountain: 0.9 },
  berserker: { frost: 0.92, pyro: 0.89, hawkeye: 1.03, tempest: 1.1, voidlord: 1.01, avenger: 0.98, wildcaller: 0.74, grove: 0.74, alpha: 0.89, bloodfang: 0.81, gunner: 0.9, mountain: 0.92 },
  frost: { pyro: 0.96, hawkeye: 0.91, tempest: 0.97, voidlord: 0.87, avenger: 0.84, wildcaller: 0.98, grove: 0.92, alpha: 1.04, bloodfang: 0.97, gunner: 0.85, mountain: 0.86 },
  pyro: { hawkeye: 0.89, tempest: 1, voidlord: 0.95, avenger: 0.82, wildcaller: 0.97, grove: 0.95, alpha: 0.98, bloodfang: 0.97, gunner: 0.84, mountain: 0.86 },
  hawkeye: { tempest: 0.99, voidlord: 0.76, avenger: 0.78, wildcaller: 0.97, grove: 0.9, alpha: 0.87, bloodfang: 0.91, gunner: 1.02, mountain: 1.02 },
  tempest: { voidlord: 0.78, avenger: 0.86, wildcaller: 1.11, grove: 1.08, alpha: 0.92, bloodfang: 0.94, gunner: 0.95, mountain: 1 },
  voidlord: { avenger: 1.1, wildcaller: 0.74, grove: 0.75, alpha: 0.86, bloodfang: 0.78, gunner: 1.03, mountain: 1.06 },
  avenger: { wildcaller: 0.74, grove: 0.83, alpha: 0.82, bloodfang: 0.79, gunner: 0.99, mountain: 1.07 },
  wildcaller: { grove: 0.9, alpha: 1.15, bloodfang: 1.1, gunner: 0.89, mountain: 0.91 },
  grove: { alpha: 1.22, bloodfang: 1.09, gunner: 0.96, mountain: 0.95 },
  alpha: { bloodfang: 0.88, gunner: 1.25, mountain: 1.2 },
  bloodfang: { gunner: 1.07, mountain: 1.1 },
  gunner: { mountain: 0.97 },
};

/** Одни классы растут с вещами быстрее других: степень от силы вещей, 0 — вровень со всеми. */
export const DUEL_GROW: Record<string, number> = {
  warrior: -0.02, mage: -0.02, archer: -0.2, hunter: -0.05, summoner: 0.25, werewolf: 0.01, dwarf: 0.06,
  paladin: 0.04, berserker: 0.04, frost: -0.03, pyro: -0.05, hawkeye: -0.15, tempest: -0.17, voidlord: -0.09, avenger: -0.08, wildcaller: 0.17, grove: 0.12, alpha: -0.07, bloodfang: 0.04, gunner: 0.12, mountain: 0.11,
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
  warrior: 1.102, mage: 1.394, archer: 1.218, hunter: 0.774, summoner: 1.06, werewolf: 0.76, dwarf: 1.024,
  paladin: 1.132, berserker: 1.051, frost: 1.571, pyro: 1.415, hawkeye: 1.155, tempest: 1.312, voidlord: 0.715, avenger: 0.755, wildcaller: 1.06, grove: 1.18, alpha: 0.731, bloodfang: 0.788, gunner: 0.985, mountain: 1.074,
};
/** Поправка роста с вещами (степень от силы вещей; 0 — вровень со всеми). */
export const WAVE_GROW: Record<string, number> = {
  warrior: 0.08, mage: 0.12, archer: -0.01, hunter: -0.08, summoner: 0.07, werewolf: -0.11, dwarf: -0.03,
};
export function wavePower(a: Fighter, cls: HeroClass, st: Stats): number {
  const lvl = Math.min(22, Math.max(1, gearLevel(cls, st))) / 5;
  return (WAVE_POWER[a] ?? 1) * Math.pow(lvl, WAVE_GROW[cls] ?? 0);
}
