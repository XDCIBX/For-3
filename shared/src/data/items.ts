import type { Equip, HeroClass, Item, Rarity, Slot, Stats } from '../types';
import { applyTown, type Town } from './town';
import { RARITIES, SLOTS } from '../types';
import { CLASSES, PERCENT_STATS } from './classes';
import type { Rng } from '../rng';
import { COMPANION_CHANCE, COMPANION_ROUND, MAX_ROUNDS, SELL_BACK, SHOP_SIZE } from '../constants';

export interface RarityDef {
  name: string;
  color: string;
  mult: number;
  priceMult: number;
}

export const RARITY: Record<Rarity, RarityDef> = {
  common: { name: 'Обычный', color: '#c9d3da', mult: 1, priceMult: 1 },
  rare: { name: 'Редкий', color: '#47a8ff', mult: 1.65, priceMult: 2.2 },
  epic: { name: 'Эпический', color: '#be6bff', mult: 2.5, priceMult: 4.4 },
  legendary: { name: 'Легендарный', color: '#ffb321', mult: 3.6, priceMult: 7.5 },
  relic: { name: 'Реликвия', color: '#ff3b3b', mult: 5, priceMult: 11.5 },
};

/**
 * Сила умений, которую даёт любой предмет: базовое значение по слоту,
 * растёт с редкостью и раундом так же, как сила атаки.
 */
export const SKILL_POWER: Record<Slot, number> = { weapon: 6, helmet: 4, armor: 5, boots: 3, amulet: 4, ring: 3, companion: 4 };

export interface ItemTemplate {
  id: string;
  slot: Slot;
  cls: HeroClass | null;
  /** Название для каждой редкости: обычный, редкий, эпический, легендарный, реликвия. */
  names: [string, string, string, string, string] | [string];
  stats: Partial<Stats>;
  /** Бывает только этой редкости (название тогда одно). */
  only?: Rarity;
  /** Множитель цены (спутник дороже обычной реликвии). */
  priceK?: number;
}

export const SLOT_NAMES: Record<Slot, string> = {
  weapon: 'Оружие',
  helmet: 'Голова',
  armor: 'Доспех',
  boots: 'Обувь',
  amulet: 'Амулет',
  ring: 'Кольцо',
  companion: 'Спутник',
};

export const ITEM_TEMPLATES: ItemTemplate[] = [
  // --- Оружие воина ---
  { id: 'sword', slot: 'weapon', cls: 'warrior', names: ['Тренировочный меч', 'Стальной меч', 'Рунный клинок', 'Клинок Рассвета', 'Меч Багровой Зари'], stats: { damage: 11, crit: 0.03 } },
  { id: 'axe', slot: 'weapon', cls: 'warrior', names: ['Топор дровосека', 'Боевой топор', 'Секира Берсерка', 'Погибель Титанов', 'Секира Кровавой Луны'], stats: { damage: 14, lifesteal: 0.03 } },
  { id: 'hammer', slot: 'weapon', cls: 'warrior', names: ['Деревянная кувалда', 'Железный молот', 'Громовой молот', 'Молот Небес', 'Молот Падшего Бога'], stats: { damage: 9, maxHp: 30 } },
  // --- Оружие мага ---
  { id: 'staff', slot: 'weapon', cls: 'mage', names: ['Кривой посох', 'Посох мудреца', 'Посох Бури', 'Посох Архимага', 'Посох Первородного Огня'], stats: { damage: 13, cdr: 0.04 } },
  { id: 'wand', slot: 'weapon', cls: 'mage', names: ['Ивовая палочка', 'Жезл искр', 'Жезл Пламени', 'Скипетр Вечности', 'Жезл Алого Феникса'], stats: { damage: 9, attackSpeed: 0.08 } },
  { id: 'orb', slot: 'weapon', cls: 'mage', names: ['Стеклянный шар', 'Хрустальная сфера', 'Око Бездны', 'Сердце Звезды', 'Сердце Багрового Солнца'], stats: { damage: 11, maxHp: 20, crit: 0.02 } },
  // --- Оружие лучника ---
  { id: 'bow', slot: 'weapon', cls: 'archer', names: ['Охотничий лук', 'Длинный лук', 'Эльфийский лук', 'Лук Лунного Света', 'Лук Кровавой Охоты'], stats: { damage: 11, crit: 0.04 } },
  { id: 'crossbow', slot: 'weapon', cls: 'archer', names: ['Самострел', 'Тяжёлый арбалет', 'Арбалет Ассасина', 'Глаз Бури', 'Арбалет Судного Дня'], stats: { damage: 14, armor: 1 } },
  { id: 'recurve', slot: 'weapon', cls: 'archer', names: ['Короткий лук', 'Рогатый лук', 'Лук Ветров', 'Шёпот Леса', 'Лук Алого Заката'], stats: { damage: 9, attackSpeed: 0.1 } },
  // --- Оружие охотника на демонов (парное) ---
  { id: 'glaives', slot: 'weapon', cls: 'hunter', names: ['Учебные глефы', 'Стальные глефы', 'Глефы Скверны', 'Глефы Падшей Звезды', 'Глефы Изгнанника'], stats: { damage: 9, attackSpeed: 0.06 } },
  { id: 'daggers', slot: 'weapon', cls: 'hunter', names: ['Ржавые кинжалы', 'Парные стилеты', 'Клыки Ночи', 'Жала Бездны', 'Клыки Пожирателя'], stats: { damage: 9, crit: 0.04 } },
  { id: 'warblades', slot: 'weapon', cls: 'hunter', names: ['Тесаки охотника', 'Боевые клинки', 'Клинки Крови', 'Пожиратели Душ', 'Клинки Пылающей Бездны'], stats: { damage: 11, lifesteal: 0.03 } },
  // --- Оружие призывателя ---
  { id: 'tome', slot: 'weapon', cls: 'summoner', names: ['Потрёпанный гримуар', 'Книга духов', 'Гримуар Предков', 'Кодекс Вечности', 'Книга Мёртвых Королей'], stats: { damage: 11, cdr: 0.04 } },
  { id: 'totemstaff', slot: 'weapon', cls: 'summoner', names: ['Резной посох', 'Посох шамана', 'Тотем Грома', 'Древо Жизни', 'Тотем Первых Предков'], stats: { damage: 9, maxHp: 30 } },
  { id: 'bell', slot: 'weapon', cls: 'summoner', names: ['Медный колокольчик', 'Колокол зова', 'Колокол Предков', 'Глас Небес', 'Колокол Конца Времён'], stats: { damage: 9, attackSpeed: 0.08 } },
  // --- Голова ---
  { id: 'claws', slot: 'weapon', cls: 'werewolf', names: ['Костяные когти', 'Стальные когти', 'Когти Полнолуния', 'Когти Вожака Стаи', 'Когти Кровавой Луны'], stats: { damage: 11, crit: 0.03 } },
  { id: 'knuckles', slot: 'weapon', cls: 'werewolf', names: ['Клыкастые кастеты', 'Кастеты охотника', 'Пасть Зверя', 'Клыки Фенрира', 'Челюсти Пожирателя Лун'], stats: { damage: 9, lifesteal: 0.03 } },
  { id: 'sickles', slot: 'weapon', cls: 'werewolf', names: ['Ржавые серпы', 'Лунные серпы', 'Серпы Затмения', 'Серпы Серебряной Луны', 'Серпы Алой Луны'], stats: { damage: 9, attackSpeed: 0.06 } },

  { id: 'blunderbuss', slot: 'weapon', cls: 'dwarf', names: ['Старый мушкетон', 'Мушкетон рудокопа', 'Громобой', 'Мушкетон Подгорного Короля', 'Пасть Вулкана'], stats: { damage: 11, crit: 0.03 } },
  { id: 'handcannon', slot: 'weapon', cls: 'dwarf', names: ['Ручная пушка', 'Бронзовая пушка', 'Пушка Кузнеца', 'Драконья Пушка', 'Пушка Багрового Горна'], stats: { damage: 13, armor: 2 } },
  { id: 'runerifle', slot: 'weapon', cls: 'dwarf', names: ['Шахтёрское ружьё', 'Рунное ружьё', 'Ружьё Глубин', 'Ружьё Древних Рун', 'Ружьё Огненных Рун'], stats: { damage: 9, attackSpeed: 0.06 } },

  { id: 'helm', slot: 'helmet', cls: null, names: ['Кожаная шапка', 'Железный шлем', 'Шлем Стража', 'Корона Королей', 'Венец Багрового Короля'], stats: { maxHp: 25, armor: 3 } },
  { id: 'hood', slot: 'helmet', cls: null, names: ['Тряпичный капюшон', 'Капюшон следопыта', 'Капюшон Тени', 'Венец Мудрости', 'Капюшон Алой Тени'], stats: { crit: 0.03, cdr: 0.03 } },
  // --- Доспех ---
  { id: 'plate', slot: 'armor', cls: null, names: ['Стёганка', 'Кольчуга', 'Латы Паладина', 'Доспех Дракона', 'Латы Огненного Титана'], stats: { maxHp: 40, armor: 6 } },
  { id: 'robe', slot: 'armor', cls: null, names: ['Холщовая рубаха', 'Мантия ученика', 'Мантия Чародея', 'Одеяние Звездочёта', 'Мантия Кровавой Луны'], stats: { maxHp: 20, damage: 5, cdr: 0.03 } },
  { id: 'leather', slot: 'armor', cls: null, names: ['Кожанка', 'Куртка рейнджера', 'Доспех Ночи', 'Шкура Феникса', 'Шкура Багрового Дракона'], stats: { maxHp: 25, armor: 3, attackSpeed: 0.05 } },
  // --- Обувь ---
  { id: 'boots', slot: 'boots', cls: null, names: ['Лапти', 'Кожаные сапоги', 'Сапоги-скороходы', 'Крылатые сандалии', 'Поступь Пламени'], stats: { speed: 0.35, armor: 2 } },
  { id: 'greaves', slot: 'boots', cls: null, names: ['Деревянные башмаки', 'Железные поножи', 'Сабатоны Стража', 'Поступь Титана', 'Сабатоны Вулкана'], stats: { armor: 4, maxHp: 20, speed: 0.12 } },
  // --- Амулет ---
  { id: 'amulet', slot: 'amulet', cls: null, names: ['Медный амулет', 'Серебряный кулон', 'Амулет Ярости', 'Слеза Богини', 'Око Древних'], stats: { damage: 7, regen: 0.6 } },
  { id: 'talisman', slot: 'amulet', cls: null, names: ['Клык волка', 'Оберег', 'Талисман Жизни', 'Сердце Феникса', 'Кровь Феникса'], stats: { maxHp: 30, regen: 1.0 } },
  // --- Кольцо ---
  { id: 'ring', slot: 'ring', cls: null, names: ['Медное кольцо', 'Серебряное кольцо', 'Кольцо Силы', 'Кольцо Владычества', 'Кольцо Багрового Владыки'], stats: { damage: 5, crit: 0.03 } },
  { id: 'band', slot: 'ring', cls: null, names: ['Простое колечко', 'Кольцо вампира', 'Перстень Крови', 'Перстень Вечной Ночи', 'Перстень Вечной Крови'], stats: { lifesteal: 0.03, attackSpeed: 0.05 } },
  // --- Спутники: по одному на класс, только реликвия. Летают и бегают рядом с хозяином — в бою не участвуют ---
  { id: 'hound', slot: 'companion', cls: 'warrior', only: 'relic', priceK: 1.3, names: ['Верный Пёс Стража'], stats: { maxHp: 13, armor: 1.4, regen: 0.4 } },
  { id: 'livingbook', slot: 'companion', cls: 'mage', only: 'relic', priceK: 1.3, names: ['Ожившая Книга Заклинаний'], stats: { damage: 5, cdr: 0.02, crit: 0.015 } },
  { id: 'falcon', slot: 'companion', cls: 'archer', only: 'relic', priceK: 1.3, names: ['Сокол Алого Заката'], stats: { damage: 4, crit: 0.022, attackSpeed: 0.035 } },
  { id: 'abyssaura', slot: 'companion', cls: 'hunter', only: 'relic', priceK: 1.3, names: ['Аура Пылающей Бездны'], stats: { damage: 3.5, lifesteal: 0.018, maxHp: 9 } },
  { id: 'ancestors', slot: 'companion', cls: 'summoner', only: 'relic', priceK: 1.3, names: ['Духи Первых Предков'], stats: { maxHp: 18, damage: 3, cdr: 0.02 } },
  { id: 'bloodmoon', slot: 'companion', cls: 'werewolf', only: 'relic', priceK: 1.3, names: ['Малая Кровавая Луна'], stats: { damage: 4, attackSpeed: 0.035, lifesteal: 0.02 } },
  { id: 'copperbot', slot: 'companion', cls: 'dwarf', only: 'relic', priceK: 1.3, names: ['Медный Помощник Кузнеца'], stats: { damage: 3.8, armor: 2.4, attackSpeed: 0.03 } },
];

/** Спутник каждого класса. */
export const COMPANION_OF = Object.fromEntries(ITEM_TEMPLATES.filter((t) => t.slot === 'companion').map((t) => [t.cls, t])) as Record<HeroClass, ItemTemplate>;

export const TEMPLATE_BY_ID: Record<string, ItemTemplate> = Object.fromEntries(ITEM_TEMPLATES.map((t) => [t.id, t]));

let itemCounter = 0;

/** Вероятности редкостей в зависимости от раунда. */
export function rarityWeights(round: number): Record<Rarity, number> {
  const r = Math.max(1, round);
  // К концу игры обычные и редкие вещи уходят, уступая эпическим, легендарным и реликвиям
  return {
    common: Math.max(0, 70 - r * 6.5),
    rare: r <= 11 ? 25 + r * 2 : Math.max(2, 47 - (r - 11) * 6),
    epic: r < 3 ? 0 : r <= 14 ? 4 + r * 3 : Math.max(20, 46 - (r - 14) * 3),
    legendary: r >= 6 ? (r - 5) * 3.2 : 0,
    relic: r >= 10 ? (r - 9) * 2.8 : 0,
  };
}

function rollRarity(rng: Rng, round: number): Rarity {
  const w = rarityWeights(round);
  const total = RARITIES.reduce((s, k) => s + w[k], 0);
  let x = rng.next() * total;
  for (const k of RARITIES) {
    x -= w[k];
    if (x <= 0) return k;
  }
  return 'common';
}

export function makeItem(tpl: ItemTemplate, rarity: Rarity, round: number, rng?: Rng): Item {
  if (tpl.only) rarity = tpl.only;
  const rd = RARITY[rarity];
  const ri = RARITIES.indexOf(rarity);
  const roundScale = 1 + 0.14 * (round - 1);
  const stats: Partial<Stats> = {};
  for (const [k, base] of Object.entries(tpl.stats) as [keyof Stats, number][]) {
    const jitter = rng ? rng.range(0.9, 1.12) : 1;
    let v: number;
    if (PERCENT_STATS.includes(k)) {
      v = base * rd.mult * (1 + 0.04 * (round - 1)) * jitter;
      v = Math.round(v * 100) / 100;
    } else if (k === 'speed' || k === 'regen') {
      v = base * rd.mult * (1 + 0.05 * (round - 1)) * jitter;
      v = Math.round(v * 10) / 10;
    } else {
      v = Math.round(base * rd.mult * roundScale * jitter);
    }
    if (v > 0) stats[k] = v;
  }
  stats.skillPower = Math.max(1, Math.round(SKILL_POWER[tpl.slot] * rd.mult * roundScale * (rng ? rng.range(0.9, 1.12) : 1)));
  const price = Math.round((28 * rd.priceMult * (tpl.priceK ?? 1) * (1 + 0.22 * (round - 1))) / 5) * 5;
  return {
    id: `it${Date.now().toString(36)}${(itemCounter++).toString(36)}`,
    tpl: tpl.id,
    name: tpl.names[ri] ?? tpl.names[0],
    slot: tpl.slot,
    rarity,
    cls: tpl.cls,
    stats,
    price,
  };
}

export function rollItem(rng: Rng, round: number, filter: (t: ItemTemplate) => boolean): Item {
  const pool = ITEM_TEMPLATES.filter(filter);
  return makeItem(rng.pick(pool), rollRarity(rng, round), round, rng);
}

/**
 * Ассортимент таверны: по оружию для каждого класса в игре + случайные вещи. С COMPANION_ROUND изредка сверх того —
 * спутник-реликвия для одного из классов; lacking — классы игроков, у кого спутника ещё нет (им — в первую очередь).
 */
export function generateShop(rng: Rng, round: number, classes: HeroClass[], lacking: HeroClass[] = classes): Item[] {
  const items: Item[] = [];
  const uniq = [...new Set(classes)];
  for (const c of uniq) items.push(rollItem(rng, round, (t) => t.slot === 'weapon' && t.cls === c));
  const nonWeapon = SLOTS.filter((s) => s !== 'weapon' && s !== 'companion');
  // хотя бы по одному предмету в разные слоты
  const slotOrder = rng.shuffle([...nonWeapon]);
  let i = 0;
  while (items.length < SHOP_SIZE) {
    const slot = i < slotOrder.length ? slotOrder[i] : rng.chance(0.25) ? 'weapon' : rng.pick(nonWeapon);
    const cls = uniq.length ? rng.pick(uniq) : null;
    items.push(rollItem(rng, round, (t) => t.slot === slot && (t.slot !== 'weapon' || t.cls === cls)));
    i++;
  }
  const want = lacking.length ? lacking : classes;
  // У торговца открытого мира (после 25-й волны) спутник есть всегда; у всех уже есть — новый приходит вдвое реже
  const chance = (round > MAX_ROUNDS ? 1 : COMPANION_CHANCE) * (lacking.length ? 1 : 0.5);
  if (round >= COMPANION_ROUND && want.length && rng.chance(chance)) {
    items.unshift(makeItem(COMPANION_OF[rng.pick(want)], 'relic', round, rng));
  }
  return items;
}

export function emptyEquip(): Equip {
  return { weapon: null, helmet: null, armor: null, boots: null, amulet: null, ring: null, companion: null };
}

export function computeStats(cls: HeroClass, equip: Equip, town?: Town): Stats {
  const s: Stats = { ...CLASSES[cls].base };
  for (const slot of SLOTS) {
    const it = equip[slot];
    if (!it) continue;
    for (const [k, v] of Object.entries(it.stats) as [keyof Stats, number][]) s[k] += v;
  }
  // Дома поселения (кузница, оружейная, храм) — поверх вещей
  applyTown(s, town);
  s.crit = Math.min(0.75, s.crit);
  s.cdr = Math.min(0.5, s.cdr);
  s.lifesteal = Math.min(0.35, s.lifesteal);
  s.attackSpeed = Math.min(3, s.attackSpeed);
  s.speed = Math.min(9, s.speed);
  return s;
}

/** Цена возврата при замене. */
export function sellValue(it: Item): number {
  return Math.floor(it.price * SELL_BACK);
}

export function itemScore(it: Item | null): number {
  if (!it) return 0;
  return RARITY[it.rarity].mult * 10 + it.price / 50;
}
