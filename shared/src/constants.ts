export const TICK_RATE = 20;
export const DT = 1 / TICK_RATE;
export const MAX_PLAYERS = 3;
export const DEFAULT_PORT = 2567;

/** Радиус игровой зоны острова. */
export const WORLD_RADIUS = 33;
/** Радиус арены для ПвП. */
export const ARENA_RADIUS = 12.5;

export const PVP_EVERY = 5;
export const MAX_ROUNDS = 25;
/** С этой волны бой идёт в логове дракона. */
export const LAIR_ROUND = 21;
/** Финальная волна: дракон. */
export const DRAGON_ROUND = 25;

/** ПвП: каждая пятая волна до 20-й и предпоследняя (24-я) перед драконом. */
export function isPvpRound(r: number): boolean {
  return r === DRAGON_ROUND - 1 || (r % PVP_EVERY === 0 && r < LAIR_ROUND);
}
/** Волна с боссом острова: 4 — паучиха, 9 — некромант, 14 — рыцари-близнецы, 19 — тролли-вожди. */
export function isBossRound(r: number): boolean {
  return r < LAIR_ROUND && r % PVP_EVERY === PVP_EVERY - 1;
}
/** Раунды до следующего ПвП (0 — уже ПвП). */
export function roundsToPvp(r: number): number {
  for (let k = 0; k <= 10; k++) if (isPvpRound(r + k)) return k;
  return 99;
}
export const TAVERN_TIME = 45;
export const SHOP_SIZE = 8;
/** Спутник (реликвия) приходит девятым товаром сверх обычных восьми: с какой волны и с какой вероятностью. */
export const COMPANION_ROUND = 10;
export const COMPANION_CHANCE = 0.55;
/** Павший сам поднимется в центре нескоро (в волнах; прибавка за волну — в game.ts), товарищ поднимет за REVIVE_TIME. */
export const RESPAWN_TIME = 14;
/** То же в открытом мире и в осаде: там до товарища далеко или это соперник. */
export const RESPAWN_TIME_WORLD = 8;
/** Встать рядом с павшим (м) и продержаться столько секунд. */
export const REVIVE_R = 2.4;
export const REVIVE_TIME = 3;
export const DUEL_TIME = 45;
export const INTRO_TIME = 3;
export const CLEAR_TIME = 3;
export const DUEL_END_TIME = 3.5;

export const PLAYER_RADIUS = 0.55;

/** Возврат золота при замене предмета (доля цены). */
export const SELL_BACK = 0.4;

/** Уклонение, что складывается из героя и вещей, не бывает ниже и выше; с прибавкой от дыма и умений — не выше DODGE_TOP. */
export const DODGE_MIN = 0.01;
export const DODGE_MAX = 0.45;
export const DODGE_TOP = 0.6;
/** Деловая хватка купца: во сколько раз больше золота он берёт с мобов и какую долю цены выручает за старую вещь. */
export const TRADER_GOLD = 1.15;
export const TRADER_SELL = 0.55;
/** Доля лекаря: за врага, убитого товарищем под действием эликсира, алхимик получает столько от его золота. */
export const ELIXIR_GOLD = 0.3;
