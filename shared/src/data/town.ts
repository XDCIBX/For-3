import type { Stats } from '../types';

/**
 * Поселение героя: после покупок в таверне у каждого игрока есть минута, чтобы улучшить своё поселение.
 * Дома дают постоянные бонусы герою до конца игры (в том числе в дуэлях). Укрепления (стены, башни лучников,
 * требушеты) защищают город в осаде после 25-й волны, армия (копейщики, лучники, рыцари, катапульты) идёт
 * на штурм чужого города.
 */
export const BUILDINGS = ['forge', 'armory', 'temple', 'shrine', 'bank', 'walls', 'towers', 'trebuchet', 'spearmen', 'bowmen', 'knights', 'catapults'] as const;
export type BuildingId = (typeof BUILDINGS)[number];
export type Town = Record<BuildingId, number>;

/** Сколько секунд длится стадия поселения. */
export const TOWN_TIME = 60;
export const TOWN_MAX = 5;

export type BuildingGroup = 'house' | 'fort' | 'army';

export interface BuildingDef {
  id: BuildingId;
  /** Дом (бонус герою), укрепление (защита города в осаде) или отряд (штурм чужого города). */
  group: BuildingGroup;
  /** Укрепление или армия — не даёт бонусов герою, работает в осаде. */
  fort: boolean;
  /** Цена перехода на уровень 1…5. */
  cost: readonly number[];
}

const ECON = [50, 90, 150, 230, 340] as const;
const FORT = [70, 120, 190, 280, 400] as const;
const ARMY = [60, 110, 170, 250, 360] as const;

export const BUILDING_DEFS: Record<BuildingId, BuildingDef> = {
  forge: { id: 'forge', group: 'house', fort: false, cost: ECON },
  armory: { id: 'armory', group: 'house', fort: false, cost: ECON },
  temple: { id: 'temple', group: 'house', fort: false, cost: ECON },
  shrine: { id: 'shrine', group: 'house', fort: false, cost: ECON },
  bank: { id: 'bank', group: 'house', fort: false, cost: ECON },
  walls: { id: 'walls', group: 'fort', fort: true, cost: FORT },
  towers: { id: 'towers', group: 'fort', fort: true, cost: FORT },
  trebuchet: { id: 'trebuchet', group: 'fort', fort: true, cost: FORT },
  spearmen: { id: 'spearmen', group: 'army', fort: true, cost: ARMY },
  bowmen: { id: 'bowmen', group: 'army', fort: true, cost: ARMY },
  knights: { id: 'knights', group: 'army', fort: true, cost: ARMY },
  catapults: { id: 'catapults', group: 'army', fort: true, cost: ARMY },
};

export function emptyTown(): Town {
  return { forge: 0, armory: 0, temple: 0, shrine: 0, bank: 0, walls: 0, towers: 0, trebuchet: 0, spearmen: 0, bowmen: 0, knights: 0, catapults: 0 };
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

// ------------------------------------------------------------------ раскладка города (одна для сцены и для осады)

/** Где стоит каждый дом поселения (x, z) и куда смотрит фасад. Центр площади — PLAZA. */
export const TOWN_SPOTS: Record<'forge' | 'armory' | 'temple' | 'shrine' | 'bank', { x: number; z: number; rot: number }> = {
  forge: { x: -8.3, z: -0.9, rot: 0.75 },
  armory: { x: -6.0, z: -7.2, rot: 0.4 },
  temple: { x: 0, z: -9, rot: 0 },
  shrine: { x: 6.0, z: -7.2, rot: -0.4 },
  bank: { x: 8.3, z: -0.9, rot: -0.75 },
};
/** Масштаб моделей домов (клиент) — под него подобраны их препятствия (HOUSE_FOOT). */
export const HOUSE_SCALE = 0.86;
/**
 * Твёрдый след дома в его собственных координатах (фасад — +z, после поворота TOWN_SPOTS.rot): x0, x1, z0, z1.
 * Снят с моделей 5-го уровня (с пристройкой, навесом и крыльцом) — сквозь дом не пройти ни на каком уровне.
 * Алтарь круглый — радиус SHRINE_R.
 */
export const HOUSE_FOOT: Record<'forge' | 'armory' | 'temple' | 'bank', readonly [number, number, number, number]> = {
  forge: [-2.85, 3.05, -1.45, 2.1],
  armory: [-2.35, 2.85, -1.45, 2.1],
  temple: [-2.4, 2.9, -1.8, 2.5],
  bank: [-1.9, 2.65, -1.45, 2.2],
};
export const SHRINE_R = 2.3;
/** Мелочи двора, сквозь которые не пройти: колодец, лавки, телега, деревья (x, z, r). */
export const YARD_PROPS: readonly (readonly [number, number, number])[] = [
  [1.9, -0.4, 0.85],
  [-4.6, -2.0, 0.95],
  [4.6, -2.0, 0.95],
  [1.8, -4.6, 0.8],
  [-9.6, -4.9, 0.5],
  [9.6, -4.9, 0.5],
];
/** Торговец открытого мира — за левой рыночной лавкой у площади (x, z, поворот лавки) и радиус торговли. */
export const MERCHANT = { x: -4.6, z: -2.0, ry: 1.0, r: 3.0 };
/** Где стоит сам торговец: сбоку от прилавка, не под навесом (сверху его видно), — там же его круг столкновений. */
export const MERCHANT_NPC = {
  x: MERCHANT.x + 1.2 * Math.cos(MERCHANT.ry) + 0.5 * Math.sin(MERCHANT.ry),
  z: MERCHANT.z - 1.2 * Math.sin(MERCHANT.ry) + 0.5 * Math.cos(MERCHANT.ry),
};
/** Открытый мир: товар у торговцев обновляется в начале и за столько секунд до осад. */
export const WORLD_SHOP_LAST = 30;
/** Новый товар у торговца сразу, не дожидаясь срока, — за золото. */
export const SHOP_REROLL_COST = 1000;
/** Золото за осаду: победителю (взял город или отстоял свой) и проигравшему. */
export const SIEGE_GOLD = { win: 1500, lose: 750 };
/** Площадь с флагом — её захватывают штурмующие. */
export const PLAZA = { x: 0, z: 1.2, r: 3.6 };
/** Кольцо стен: центр, радиус и разрыв ворот спереди (углы от оси x, ворота смотрят на +z). */
export const WALL_C = { x: 0, z: -3 };
export const WALL_R = 13;
export const GATE_ARC: readonly [number, number] = [Math.PI * 0.44, Math.PI * 0.56];
/** Ворота — середина разрыва стены. */
export const GATE_POS = { x: WALL_C.x, z: WALL_C.z + WALL_R };
/** Места башен лучников в порядке постройки (угол на кольце стен). */
export const TOWER_ANGLES = [Math.PI * 1.15, Math.PI * 1.85, Math.PI * 1.5, Math.PI * 0.06, Math.PI * 0.94];
/** Места требушетов внутри стен. */
export const TREB_SPOTS: readonly { x: number; z: number }[] = [{ x: -6.2, z: -12.0 }, { x: 6.2, z: -12.0 }, { x: -2.9, z: -13.5 }];

/** Сколько требушетов на уровне. */
export const trebCount = (l: number) => (l >= 5 ? 3 : l >= 3 ? 2 : l >= 1 ? 1 : 0);

// ------------------------------------------------------------------ армия и укрепления в осаде

/** Отряды и сооружения осады. tower, gate, treb — сооружения защитника, остальное — войска. */
export type UnitKind = 'spearman' | 'bowman' | 'knight' | 'catapult' | 'tower' | 'gate' | 'treb';

export interface UnitDef {
  hp: number;
  armor: number;
  speed: number;
  radius: number;
  dmg: number;
  /** Дальность атаки (ближний бой — около 1,5). */
  range: number;
  /** Ближе не стреляет (катапульта, требушет). */
  minRange?: number;
  cd: number;
  /** Радиус взрыва камня. */
  aoe?: number;
  /** Множитель урона по сооружениям (ворота, башни, требушеты). */
  vsBuild?: number;
  /** Множитель урона по рыцарям (копейщики). */
  vsKnight?: number;
}

/**
 * Характеристики под силу героев после 25-й волны: рыцаря герой валит за несколько ударов, а отряд из десятка
 * солдат способен его задержать. Подобраны прогонами ботов (`tools/sim/siege.ts`).
 */
export const UNITS: Record<UnitKind, UnitDef> = {
  spearman: { hp: 1100, armor: 35, speed: 3.6, radius: 0.5, dmg: 70, range: 1.5, cd: 1.0, vsKnight: 2.2 },
  bowman: { hp: 650, armor: 12, speed: 3.4, radius: 0.45, dmg: 55, range: 10, cd: 1.4 },
  knight: { hp: 2400, armor: 55, speed: 4.2, radius: 0.6, dmg: 130, range: 1.7, cd: 1.2 },
  catapult: { hp: 1600, armor: 30, speed: 1.7, radius: 1.0, dmg: 260, range: 17, minRange: 5, cd: 4.5, aoe: 2.6, vsBuild: 2.5 },
  tower: { hp: 3000, armor: 70, speed: 0, radius: 1.3, dmg: 70, range: 13, cd: 1.0 },
  gate: { hp: 12000, armor: 90, speed: 0, radius: 2.4, dmg: 0, range: 0, cd: 99 },
  treb: { hp: 2600, armor: 45, speed: 0, radius: 1.2, dmg: 210, range: 26, minRange: 7, cd: 5.5, aoe: 3 },
};
export const STRUCTURES: readonly UnitKind[] = ['tower', 'gate', 'treb'];

/** Состав войска по уровням казарм поселения. */
export function armyOf(town: Town | undefined): { kind: UnitKind; n: number }[] {
  const t = town ?? emptyTown();
  return [
    { kind: 'knight', n: t.knights },
    { kind: 'spearman', n: t.spearmen * 2 },
    { kind: 'bowman', n: t.bowmen * 2 },
    { kind: 'catapult', n: t.catapults >= 5 ? 3 : t.catapults >= 3 ? 2 : t.catapults >= 1 ? 1 : 0 },
  ];
}

/** Прочность ворот и башен растёт с уровнем стен. */
export const wallMult = (walls: number) => 1 + 0.3 * Math.max(0, walls - 1);
