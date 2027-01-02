import { isPvpRound } from '../constants';
import { ITEM_TEMPLATES, computeStats, emptyEquip, makeItem, sellValue } from '../data/items';
import { upgradeCost, type Town } from '../data/town';
import type { Equip, HeroClass, Item, Stats } from '../types';
import type { Game, Player } from './game';

/**
 * Покупки ботов в таверне. Бот примеряет вещь: считает, насколько сильнее он с ней станет, — и решает, что нужнее
 * именно его классу и именно сейчас. Редкость сама по себе ничего не значит: реликтовый капюшон с критом воину
 * не нужнее эпических лат.
 */

/**
 * Откуда у класса урон: обычная атака (b) и умения (s) — урон в секунду на единицу силы атаки и силы умений. Снято с
 * полных игр ботов. Призыватель почти всё бьёт умениями и помощниками, вороний клинок треть урона наносит клинками.
 */
const HITS: Record<HeroClass, readonly [b: number, s: number]> = {
  warrior: [2.3, 6],
  mage: [1.3, 6.2],
  archer: [1.3, 5.5],
  hunter: [2.4, 4.7],
  summoner: [0.8, 4.8],
  werewolf: [1.9, 4.5],
  dwarf: [1.6, 5.4],
  trader: [2.4, 4.4],
  umbra: [3, 4.4],
  alchemist: [1.7, 4.2],
};
/** Насколько классу важна живучесть (урон — 1): бойцы ближнего боя получают в 5–8 раз больше ударов, чем стрелки. Подобрано прогонами игр. */
const TOUGH: Record<HeroClass, number> = { warrior: 1.35, hunter: 1.35, werewolf: 1.35, dwarf: 0.75, summoner: 0.65, mage: 0.65, archer: 0.65, trader: 1.35, umbra: 1.2, alchemist: 0.75 };
/** За сколько секунд боя засчитывать восстановление и вампиризм: бойца бьют всё время, стрелка — изредка и сразу сильно. */
const HEAL_TIME: Record<HeroClass, number> = { warrior: 8, hunter: 8, werewolf: 8, dwarf: 4, summoner: 3, mage: 3, archer: 3, trader: 8, umbra: 7, alchemist: 5 };

/** Сила героя с такими характеристиками (логарифм: прибавка 0,05 — на 5 % сильнее); tough — вес живучести. */
export function heroPower(cls: HeroClass, st: Stats, tough = TOUGH[cls]): number {
  const [b, s] = HITS[cls];
  const crit = 1 + st.crit * (cls === 'archer' ? 1.2 : 1);
  const dps = (b * st.damage * st.attackSpeed + (s * st.skillPower) / (1 - st.cdr)) * crit;
  const hp = (st.maxHp + HEAL_TIME[cls] * (st.regen + st.lifesteal * dps)) * (1 + st.armor / 50) / (1 - st.dodge);
  return Math.log(dps) + tough * Math.log(hp) + 0.25 * Math.log(st.speed);
}

/** Вес живучести сейчас: погиб или еле уцелел в прошлой волне — нужнее броня и здоровье, не задели — урон. */
function toughNow(g: Game, p: Player): number {
  const low = p.ai.low ?? 0.5;
  const w = TOUGH[p.cls] * (low <= 0 ? 1.7 : low < 0.3 ? 1.35 : low > 0.75 ? 0.65 : 1);
  // Впереди дуэль: там лишняя стойкость засчитывается лишь отчасти (duelEven) — нужнее урон
  return isPvpRound(g.round + 1) ? w * 0.6 : w;
}

/** Обычный комплект героя к 10-й волне (проверки, старт с середины): оружие эпическое, остальное редкое; вещи — самые подходящие классу. */
export function midKit(cls: HeroClass, round: number): Equip {
  const eq = emptyEquip();
  for (const slot of ['weapon', 'armor', 'helmet', 'boots', 'amulet', 'ring'] as const) {
    let best = -Infinity;
    for (const tpl of ITEM_TEMPLATES) {
      // Глухой шлем прячет лицо — а смотрят здесь как раз на героя
      if (tpl.slot !== slot || tpl.id === 'greathelm' || (tpl.cls ? tpl.cls !== cls : slot === 'weapon')) continue;
      const it = makeItem(tpl, slot === 'weapon' ? 'epic' : 'rare', round);
      const power = heroPower(cls, computeStats(cls, { ...eq, [slot]: it }));
      if (power > best) [best, eq[slot]] = [power, it];
    }
  }
  return eq;
}

/** Что купить сейчас: лучшая на свои деньги пара-тройка вещей в разные места; берётся самая нужная. null — ничего не нужно. */
export function pickPurchase(g: Game, p: Player): Item | null {
  const tough = toughNow(g, p);
  const power = (eq: Player['equip'], town: Town = p.town) => heroPower(p.cls, computeStats(p.cls, eq, town), tough);
  const base = power(p.equip);
  // Золото пригодится и в поселении: вещь должна давать за свою цену не меньше половины того, что дал бы лучший дом
  let rate = 0;
  for (const b of ['forge', 'armory', 'temple'] as const) {
    const c = upgradeCost(b, p.town[b]);
    if (c) rate = Math.max(rate, (power(p.equip, { ...p.town, [b]: p.town[b] + 1 }) - base) / c);
  }
  // Между осадами домов уже не строят: копить не на что
  rate *= g.phase === 'siege_shop' ? 0 : 0.5;
  const goods = g.shop
    .filter((it) => !it.cls || it.cls === p.cls)
    .map((it) => {
      const old = p.equip[it.slot];
      return { it, cost: it.price - (old ? sellValue(old, p.cls) : 0), gain: power({ ...p.equip, [it.slot]: it }) - base };
    })
    .filter((o) => o.cost <= p.gold && o.gain > 0.01 && o.gain > Math.max(0, o.cost) * rate);
  // Товаров не больше десятка — перебираем все наборы «по вещи в место», что по карману
  let best = 0;
  let plan: typeof goods = [];
  const walk = (i: number, gold: number, gain: number, set: typeof goods) => {
    if (gain > best) {
      best = gain;
      plan = set;
    }
    for (let j = i; j < goods.length; j++) {
      const o = goods[j];
      if (o.cost <= gold && !set.some((q) => q.it.slot === o.it.slot)) walk(j + 1, gold - o.cost, gain + o.gain - Math.max(0, o.cost) * rate, [...set, o]);
    }
  };
  walk(0, p.gold, 0, []);
  // Лавка общая: самое нужное — первым, пока не купили другие
  return plan.sort((a, b) => b.gain - a.gain)[0]?.it ?? null;
}
