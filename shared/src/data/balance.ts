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
  paladin: 0.92, berserker: 0.27, frost: 0.51, pyro: 0.5, hawkeye: 0.58, tempest: 0.22, voidlord: 0.14, avenger: 0.19, wildcaller: 0.87, grove: 0.42, alpha: 0.46, bloodfang: 0.56, gunner: 1.03, mountain: 0.25, magnate: 0.9, fairmaster: 0.45,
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
  h_brand: 0.51, h_rift: 0.33, h_trail: 1, h_echo: 0.43, h_twin: 2, h_bounce: 0.73, h_soul: 0.34, h_flame: 0.4,
  s_fork: 0.44, s_mark: 0.34, s_burst: 0.33, s_pack: 0.12, s_lava: 1.05, s_titan: 1.51, s_choir: 0.54, s_spring: 0.24,
  b_bleed: 0.27, b_spin: 0.4, b_crater: 2, b_leap: 2, b_ghost: 0.19, b_terror: 0.21, b_feast: 1.11, b_moon: 0.12,
  d_shot: 0.38, d_burn: 0.59, d_cluster: 1.27, d_magnet: 0.85, d_twin: 0.3, d_rocket: 1.06, d_spikes: 0.99, d_lava: 1.3,
  t_mint: 1.03, t_hop: 1, t_barrel: 0.65, t_pie: 0.78, t_mimic: 1.52, t_bottom: 0.81, t_bunch: 1.2, t_gild: 0.88,
  g_echo: 0.74, g_guard: 0.39, p_might: 0.85, p_haste: 1.85,
};

/** Сила вещей героя (обычные вещи 5-й волны ≈ 1,6, реликвии 24-й ≈ 21): силу умений даёт каждая вещь. */
const gearLevel = (cls: HeroClass, st: Stats): number => Math.max(0, st.skillPower - CLASSES[cls].base.skillPower) / POWER_SUM;

/** Сила бойца: класс до выбора пути, затем путь. */
export const DUEL_POWER: Record<string, number> = {
  warrior: 1.04, mage: 1.04, archer: 0.84, hunter: 1.01, summoner: 0.98, werewolf: 1.01, dwarf: 1.1, trader: 1.27,
  paladin: 0.92, berserker: 0.95, frost: 1.05, pyro: 1.06, hawkeye: 0.78, tempest: 0.69, voidlord: 0.93, avenger: 1.05, wildcaller: 1.37, grove: 1.4, alpha: 0.89, bloodfang: 0.81, gunner: 1.13, mountain: 1.22, magnate: 1.14, fairmaster: 1.1,
};

/** Поправка пары: DUEL_PAIR[a][b] — во сколько раз сильнее a бьёт b (обратная — для b против a). */
export const DUEL_PAIR: Record<string, Record<string, number>> = {
  warrior: { mage: 0.96, archer: 0.96, hunter: 0.99, summoner: 0.77, werewolf: 0.93, dwarf: 0.99, trader: 0.89 },
  mage: { archer: 1.01, hunter: 0.96, summoner: 0.88, werewolf: 0.96, dwarf: 0.81, trader: 0.8 },
  archer: { hunter: 0.88, summoner: 1.01, werewolf: 0.94, dwarf: 0.87, trader: 0.81 },
  hunter: { summoner: 0.83, werewolf: 0.86, dwarf: 1.1, trader: 0.97 },
  summoner: { werewolf: 1.05, dwarf: 1.19, trader: 1.32 },
  werewolf: { dwarf: 1.19, trader: 1.15 },
  dwarf: { trader: 0.93 },
  paladin: { berserker: 1.05, frost: 1.04, pyro: 0.97, hawkeye: 1.03, tempest: 1.15, voidlord: 0.99, avenger: 0.97, wildcaller: 0.74, grove: 0.72, alpha: 0.96, bloodfang: 0.94, gunner: 0.92, mountain: 0.91, magnate: 0.94, fairmaster: 0.93 },
  berserker: { frost: 0.96, pyro: 0.92, hawkeye: 1.06, tempest: 1.14, voidlord: 1, avenger: 0.96, wildcaller: 0.74, grove: 0.73, alpha: 0.93, bloodfang: 0.87, gunner: 0.93, mountain: 0.93, magnate: 0.92, fairmaster: 0.89 },
  frost: { pyro: 0.99, hawkeye: 0.9, tempest: 0.93, voidlord: 0.85, avenger: 0.83, wildcaller: 0.93, grove: 0.92, alpha: 1.03, bloodfang: 0.96, gunner: 0.82, mountain: 0.84, magnate: 0.73, fairmaster: 0.83 },
  pyro: { hawkeye: 0.87, tempest: 0.97, voidlord: 0.93, avenger: 0.83, wildcaller: 0.96, grove: 0.92, alpha: 0.98, bloodfang: 0.94, gunner: 0.81, mountain: 0.82, magnate: 0.73, fairmaster: 0.94 },
  hawkeye: { tempest: 1, voidlord: 0.76, avenger: 0.8, wildcaller: 0.97, grove: 0.92, alpha: 0.89, bloodfang: 0.9, gunner: 1.01, mountain: 0.96, magnate: 0.98, fairmaster: 0.9 },
  tempest: { voidlord: 0.78, avenger: 0.85, wildcaller: 1.12, grove: 1.08, alpha: 0.92, bloodfang: 0.91, gunner: 0.92, mountain: 0.98, magnate: 0.84, fairmaster: 0.89 },
  voidlord: { avenger: 1.1, wildcaller: 0.73, grove: 0.77, alpha: 0.88, bloodfang: 0.8, gunner: 1, mountain: 1.04, magnate: 1.07, fairmaster: 1.01 },
  avenger: { wildcaller: 0.76, grove: 0.82, alpha: 0.83, bloodfang: 0.8, gunner: 0.97, mountain: 1.07, magnate: 0.98, fairmaster: 0.97 },
  wildcaller: { grove: 0.91, alpha: 1.13, bloodfang: 1.09, gunner: 0.91, mountain: 0.93, magnate: 1.16, fairmaster: 1.28 },
  grove: { alpha: 1.22, bloodfang: 1.07, gunner: 0.98, mountain: 0.95, magnate: 1.04, fairmaster: 1.33 },
  alpha: { bloodfang: 0.89, gunner: 1.21, mountain: 1.18, magnate: 1.24, fairmaster: 1.12 },
  bloodfang: { gunner: 1.01, mountain: 1.05, magnate: 1.01, fairmaster: 1.23 },
  gunner: { mountain: 0.99, magnate: 1, fairmaster: 0.96 },
  mountain: { magnate: 0.98, fairmaster: 0.91 },
  magnate: { fairmaster: 1.02 },
};

/**
 * Разрыв в вещах: в дуэли удар того, кто одет лучше, слабеет, а его соперника — крепнет (степень от отношения сил вещей).
 * Без этого герой с вещами на четверть дороже выигрывал четыре дуэли из пяти, а в полтора раза дороже — девятнадцать из
 * двадцати: кто вырвался вперёд, тот побеждал одного и того же соперника всю игру. Теперь — около 60 % и 75 %.
 */
export const DUEL_GAP = 1.2;
export function duelGap(a: HeroClass, sa: Stats, b: HeroClass, sb: Stats): number {
  return Math.pow((4 + gearLevel(b, sb)) / (4 + gearLevel(a, sa)), DUEL_GAP);
}

/** Одни классы растут с вещами быстрее других: степень от силы вещей, 0 — вровень со всеми. */
export const DUEL_GROW: Record<string, number> = {
  warrior: -0.05, mage: -0.03, archer: -0.19, hunter: -0.07, summoner: 0.21, werewolf: 0.06, dwarf: 0.1, trader: 0.06,
  paladin: 0.01, berserker: -0.06, frost: 0.03, pyro: -0.01, hawkeye: -0.18, tempest: -0.16, voidlord: -0.22, avenger: -0.24, wildcaller: 0.22, grove: 0.23, alpha: 0.05, bloodfang: 0.08, gunner: 0.16, mountain: 0.12, magnate: 0.08, fairmaster: 0.07,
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
  warrior: 1.13, mage: 1.24, archer: 1.16, hunter: 0.8, summoner: 1.09, werewolf: 0.8, dwarf: 1.09, trader: 1.19,
  paladin: 1.15, berserker: 1.09, frost: 1.38, pyro: 1.28, hawkeye: 1.06, tempest: 1.28, voidlord: 0.74, avenger: 0.78, wildcaller: 1.08, grove: 1.23, alpha: 0.75, bloodfang: 0.87, gunner: 1.08, mountain: 1.1, magnate: 1.13, fairmaster: 1.26,
};
/** Поправка роста с вещами (степень от силы вещей; 0 — вровень со всеми). */
export const WAVE_GROW: Record<string, number> = {
  warrior: 0.11, mage: 0.07, archer: -0.01, hunter: -0.06, summoner: 0.09, werewolf: -0.14, dwarf: -0.02, trader: 0.04,
};
export function wavePower(a: Fighter, cls: HeroClass, st: Stats): number {
  const lvl = Math.min(22, Math.max(1, gearLevel(cls, st))) / 5;
  return (WAVE_POWER[a] ?? 1) * Math.pow(lvl, WAVE_GROW[cls] ?? 0);
}
