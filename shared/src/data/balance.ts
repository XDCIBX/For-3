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
  const tough = (st.maxHp * (50 + st.armor)) / (1 - st.dodge);
  const usual = ((base.maxHp + HP_PER * lvl) * (50 + base.armor + ARMOR_PER * lvl)) / (1 - base.dodge);
  return Math.pow(tough / usual, DUEL_EVEN);
}
/** После оглушения или заморозки соперник столько секунд держится на ногах: цепочкой контроля не убить. */
export const DUEL_STEADY = 2.5;

/**
 * Доля силы умения пути против героя. По толпе умения равны, а одного соперника «Резня» или вулкан накрывают целиком,
 * тогда как от стрелы или взгляда он уходит — поэтому у каждого своя доля.
 */
export const DUEL_PATH: Record<PathId, number> = {
  paladin: 0.92, berserker: 0.27, frost: 0.51, pyro: 0.5, hawkeye: 0.58, tempest: 0.22, voidlord: 0.14, avenger: 0.19, wildcaller: 0.87, grove: 0.42, alpha: 0.46, bloodfang: 0.56, gunner: 1.03, mountain: 0.25, magnate: 0.9, fairmaster: 0.45, midnight: 0.34, puppeteer: 0.74, lifespring: 0.68, catalyst: 0.35,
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
  u_sleeve: 0.5, u_nerve: 1, u_gift: 0.75, u_cross: 1, u_soot: 1, u_cloak: 0.3, u_thread: 0.8, u_encore: 0.6,
  e_drops: 0.87, e_spray: 2, e_long: 1.02, e_second: 0.82, e_pool: 0.51, e_drain: 1.96, e_temper: 0.88, e_steam: 0.89,
  g_echo: 0.74, g_guard: 0.39, g_nimble: 1, p_might: 0.85, p_haste: 1.85,
};

/** Сила вещей героя (обычные вещи 5-й волны ≈ 1,6, реликвии 24-й ≈ 21): силу умений даёт каждая вещь. */
const gearLevel = (cls: HeroClass, st: Stats): number => Math.max(0, st.skillPower - CLASSES[cls].base.skillPower) / POWER_SUM;

/** Сила бойца: класс до выбора пути, затем путь. */
export const DUEL_POWER: Record<string, number> = {
  warrior: 1.03, mage: 1.05, archer: 0.83, hunter: 0.96, summoner: 0.97, werewolf: 1, dwarf: 1.09, trader: 1.25, umbra: 0.85, alchemist: 1.01,
  paladin: 0.87, berserker: 0.91, frost: 1.1, pyro: 1.13, hawkeye: 0.75, tempest: 0.69, voidlord: 0.88, avenger: 0.99, wildcaller: 1.48, grove: 1.58, alpha: 0.91, bloodfang: 0.82, gunner: 1.17, mountain: 1.24, magnate: 1.24, fairmaster: 1.15, midnight: 0.87, puppeteer: 0.68, lifespring: 1.06, catalyst: 1.14,
};

/** Поправка пары: DUEL_PAIR[a][b] — во сколько раз сильнее a бьёт b (обратная — для b против a). */
export const DUEL_PAIR: Record<string, Record<string, number>> = {
  warrior: { mage: 0.99, archer: 1.01, hunter: 1.02, summoner: 0.8, werewolf: 0.96, dwarf: 0.98, trader: 0.9, umbra: 1.16, alchemist: 0.8 },
  mage: { archer: 1.03, hunter: 1.02, summoner: 0.88, werewolf: 0.96, dwarf: 0.79, trader: 0.77, umbra: 1.24, alchemist: 0.98 },
  archer: { hunter: 0.86, summoner: 1, werewolf: 0.91, dwarf: 0.84, trader: 0.78, umbra: 1.06, alchemist: 0.96 },
  hunter: { summoner: 0.85, werewolf: 0.86, dwarf: 1.03, trader: 0.93, umbra: 1.11, alchemist: 0.89 },
  summoner: { werewolf: 1.06, dwarf: 1.14, trader: 1.24, umbra: 1.25, alchemist: 0.96 },
  werewolf: { dwarf: 1.13, trader: 1.11, umbra: 1.17, alchemist: 0.84 },
  dwarf: { trader: 0.94, umbra: 1.08, alchemist: 1.09 },
  trader: { umbra: 1.2, alchemist: 1.08 },
  umbra: { alchemist: 0.8 },
  paladin: { berserker: 1.01, frost: 1.06, pyro: 0.97, hawkeye: 1.08, tempest: 1.17, voidlord: 1.02, avenger: 0.98, wildcaller: 0.75, grove: 0.76, alpha: 1.03, bloodfang: 0.99, gunner: 0.93, mountain: 0.95, magnate: 0.98, fairmaster: 0.98, midnight: 1.4, puppeteer: 1.14, lifespring: 0.83, catalyst: 0.92 },
  berserker: { frost: 1.01, pyro: 0.98, hawkeye: 1.1, tempest: 1.19, voidlord: 0.99, avenger: 0.98, wildcaller: 0.8, grove: 0.77, alpha: 0.97, bloodfang: 0.91, gunner: 0.93, mountain: 0.97, magnate: 0.93, fairmaster: 0.92, midnight: 1.3, puppeteer: 1.12, lifespring: 0.7, catalyst: 0.7 },
  frost: { pyro: 0.97, hawkeye: 0.91, tempest: 0.92, voidlord: 0.8, avenger: 0.84, wildcaller: 0.96, grove: 0.94, alpha: 1.01, bloodfang: 1, gunner: 0.83, mountain: 0.83, magnate: 0.71, fairmaster: 0.84, midnight: 1.29, puppeteer: 1.11, lifespring: 0.95, catalyst: 1.01 },
  pyro: { hawkeye: 0.9, tempest: 0.98, voidlord: 0.93, avenger: 0.82, wildcaller: 0.96, grove: 0.96, alpha: 0.94, bloodfang: 0.95, gunner: 0.79, mountain: 0.82, magnate: 0.7, fairmaster: 0.92, midnight: 1.31, puppeteer: 1.15, lifespring: 0.96, catalyst: 1.07 },
  hawkeye: { tempest: 1.03, voidlord: 0.71, avenger: 0.77, wildcaller: 1.02, grove: 0.99, alpha: 0.88, bloodfang: 0.93, gunner: 0.95, mountain: 0.92, magnate: 0.96, fairmaster: 0.88, midnight: 0.98, puppeteer: 1.08, lifespring: 1, catalyst: 1.08 },
  tempest: { voidlord: 0.75, avenger: 0.82, wildcaller: 1.14, grove: 1.12, alpha: 0.92, bloodfang: 0.92, gunner: 0.9, mountain: 0.94, magnate: 0.83, fairmaster: 0.88, midnight: 0.99, puppeteer: 1.04, lifespring: 1.02, catalyst: 1.03 },
  voidlord: { avenger: 1.09, wildcaller: 0.77, grove: 0.87, alpha: 0.92, bloodfang: 0.85, gunner: 0.95, mountain: 0.98, magnate: 1.06, fairmaster: 1, midnight: 1.22, puppeteer: 1.12, lifespring: 0.93, catalyst: 0.97 },
  avenger: { wildcaller: 0.82, grove: 0.92, alpha: 0.9, bloodfang: 0.82, gunner: 0.94, mountain: 1.04, magnate: 0.94, fairmaster: 0.95, midnight: 1.16, puppeteer: 1.08, lifespring: 0.96, catalyst: 1.05 },
  wildcaller: { grove: 0.91, alpha: 1.13, bloodfang: 1.08, gunner: 0.9, mountain: 0.92, magnate: 1.09, fairmaster: 1.28, midnight: 1.29, puppeteer: 1.27, lifespring: 0.85, catalyst: 0.94 },
  grove: { alpha: 1.17, bloodfang: 1.07, gunner: 0.91, mountain: 0.93, magnate: 0.99, fairmaster: 1.25, midnight: 1.3, puppeteer: 1.23, lifespring: 0.82, catalyst: 0.93 },
  alpha: { bloodfang: 0.87, gunner: 1.16, mountain: 1.14, magnate: 1.22, fairmaster: 1.13, midnight: 1.3, puppeteer: 1.16, lifespring: 0.82, catalyst: 0.81 },
  bloodfang: { gunner: 0.99, mountain: 0.99, magnate: 1.01, fairmaster: 1.18, midnight: 1.37, puppeteer: 0.96, lifespring: 0.87, catalyst: 0.86 },
  gunner: { mountain: 0.97, magnate: 1.03, fairmaster: 0.96, midnight: 1.2, puppeteer: 1.17, lifespring: 1.07, catalyst: 1.1 },
  mountain: { magnate: 1.01, fairmaster: 0.92, midnight: 1.07, puppeteer: 1.09, lifespring: 1.08, catalyst: 1.15 },
  magnate: { fairmaster: 1.02, midnight: 1.37, puppeteer: 1.27, lifespring: 1.16, catalyst: 1.22 },
  fairmaster: { midnight: 1.27, puppeteer: 1.2, lifespring: 1, catalyst: 1.06 },
  midnight: { puppeteer: 0.9, lifespring: 0.8, catalyst: 0.72 },
  puppeteer: { lifespring: 0.88, catalyst: 0.81 },
  lifespring: { catalyst: 1.07 },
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
  warrior: -0.04, mage: -0.05, archer: -0.2, hunter: -0.05, summoner: 0.22, werewolf: 0.01, dwarf: 0.09, trader: 0.07, umbra: -0.1, alchemist: 0.09,
  paladin: -0.01, berserker: -0.03, frost: -0.01, pyro: -0.04, hawkeye: -0.23, tempest: -0.25, voidlord: -0.14, avenger: -0.14, wildcaller: 0.14, grove: 0.15, alpha: -0.01, bloodfang: 0.13, gunner: 0.12, mountain: 0.14, magnate: 0.11, fairmaster: 0.08, midnight: 0.01, puppeteer: 0.05, lifespring: 0.12, catalyst: 0.12,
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
  warrior: 1.13, mage: 1.24, archer: 1.16, hunter: 0.8, summoner: 1.09, werewolf: 0.8, dwarf: 1.09, trader: 1.19, umbra: 0.79,
  paladin: 1.15, berserker: 1.09, frost: 1.38, pyro: 1.28, hawkeye: 1.06, tempest: 1.28, voidlord: 0.74, avenger: 0.78, wildcaller: 1.08, grove: 1.23, alpha: 0.75, bloodfang: 0.87, gunner: 1.08, mountain: 1.1, magnate: 1.13, fairmaster: 1.26, midnight: 0.77, puppeteer: 0.8,
  alchemist: 1.4, lifespring: 1.4, catalyst: 1.35,
};
/** Поправка роста с вещами (степень от силы вещей; 0 — вровень со всеми). */
export const WAVE_GROW: Record<string, number> = {
  warrior: 0.11, mage: 0.07, archer: -0.01, hunter: -0.06, summoner: 0.09, werewolf: -0.14, dwarf: -0.02, trader: 0.04, umbra: -0.02,
  alchemist: 0,
};
export function wavePower(a: Fighter, cls: HeroClass, st: Stats): number {
  const lvl = Math.min(22, Math.max(1, gearLevel(cls, st))) / 5;
  return (WAVE_POWER[a] ?? 1) * Math.pow(lvl, WAVE_GROW[cls] ?? 0);
}
