import type { Difficulty } from './data/difficulty';
import type { BuildingId, Town } from './data/town';
import type { Equip, HeroClass, Item, MinionKind, MobKind, Phase, ProjKind, Stats, ZoneKind } from './types';

/** Сообщения клиент → сервер (внутри комнаты). */
export type GameMsg =
  | { t: 'pick'; cls: HeroClass }
  | { t: 'ready'; v: boolean }
  | { t: 'start' }
  | { t: 'addBot' }
  /** Хост выбирает сложность (только в лобби). */
  | { t: 'difficulty'; v: Difficulty }
  | { t: 'kick'; id: string }
  /** Хозяин меняет класс бота. */
  | { t: 'botcls'; id: string; cls: HeroClass }
  | { t: 'in'; mx: number; mz: number }
  | { t: 'cast'; s: number; dx: number; dz: number; d: number }
  | { t: 'buy'; id: string }
  /** Торговец открытого мира: новый товар сразу, за золото. */
  | { t: 'reroll' }
  /** Улучшить дом своего поселения (только в стадии поселения). */
  | { t: 'upgrade'; b: BuildingId }
  /** Подготовка к осаде: чей город штурмовать. */
  | { t: 'target'; id: string }
  /** Пауза: ставит и снимает только хост. */
  | { t: 'pause'; v: boolean };

/** Сообщения подключения. */
export type ConnectMsg =
  // z: 2 — клиент понимает сжатые разностные снимки (двоичные, см. server/src/index.ts → SnapshotPacker)
  | { t: 'create'; name: string; z?: 2 }
  | { t: 'join'; code: string; name: string; z?: 2 }
  | { t: 'rejoin'; code: string; token: string; z?: 2 }
  | { t: 'ping'; c: number };

export type C2S = GameMsg | ConnectMsg;

export interface PlayerSnap {
  id: string;
  n: string;
  c: HeroClass;
  x: number;
  z: number;
  r: number;
  hp: number;
  mhp: number;
  sh: number;
  shm: number;
  g: number;
  k: number;
  al: boolean;
  rs: number;
  cd: number[];
  cdm: number[];
  /** Флаги состояния: s — оглушён, f — заморожен, w — вихрь, i — неуязвим, c — боевой клич, h — ускорение, r — ярость, d — рывок, l — замедлен, x — зритель, m — демоническая форма, v — звериная форма оборотня. */
  st: string;
  sp: number;
  rdy: boolean;
  con: boolean;
  bot: boolean;
  host: boolean;
  pw: number;
  pl: number;
  dmg: number;
  eq?: Equip;
  stats?: Stats;
  /** Уровни домов поселения (в полных снимках). */
  town?: Town;
}

export interface MobSnap {
  id: number;
  k: MobKind;
  x: number;
  z: number;
  r: number;
  hp: number;
  mhp: number;
  /** Флаги: s — оглушён, f — заморожен, l — замедлен, w — замах, b — горит, p — появляется, t — замах для броска молота, h — молот в полёте. */
  st: string;
}

/** Призванный помощник. */
export interface MinionSnap {
  id: number;
  k: MinionKind;
  o: string;
  x: number;
  z: number;
  r: number;
  hp: number;
  mhp: number;
  /** Сколько секунд осталось жить. */
  l: number;
}

export interface ProjSnap {
  id: number;
  k: ProjKind;
  x: number;
  z: number;
  vx: number;
  vz: number;
}

export interface ZoneSnap {
  id: number;
  k: ZoneKind;
  x: number;
  z: number;
  r: number;
  t: number;
  dur: number;
  delay: number;
  /** Конус (дыхание дракона): направление и полуугол. */
  a?: number;
  arc?: number;
}

export type GameEvent =
  /** by — кто ударил (герой), b — обычной атакой: по ним клиент выбирает искры, звук и сторону отдачи. */
  | { e: 'dmg'; x: number; z: number; v: number; c: boolean; tp: 'm' | 'p' | 'n'; id: string | number; by?: string; b?: 1 }
  | { e: 'heal'; x: number; z: number; v: number }
  /** why — ключ перевода причины (why.round, why.duelWin…). */
  | { e: 'gold'; pid: string; v: number; x: number; z: number; why?: string }
  | { e: 'cast'; pid: string; s: number; r: number; x?: number; z?: number }
  | { e: 'fx'; k: string; x: number; z: number; r?: number; rot?: number; pid?: string; /** Моб, к которому относится эффект. */ id?: number }
  | { e: 'matk'; id: number }
  | { e: 'natk'; id: number }
  | { e: 'summon'; id: number; k: MinionKind; x: number; z: number }
  | { e: 'ndie'; id: number; x: number; z: number }
  | { e: 'mdie'; id: number; k: MobKind; by: string | null; x: number; z: number }
  | { e: 'pdie'; pid: string }
  | { e: 'respawn'; pid: string }
  /** Сообщение: k — ключ перевода, p — параметры (имена игроков, mob — вид моба). */
  | { e: 'msg'; k: string; p?: Record<string, string | number>; kind?: 'info' | 'good' | 'bad' | 'gold' }
  | { e: 'buy'; pid: string; name: string; tpl: string; rarity: string }
  | { e: 'upgrade'; pid: string; b: BuildingId; lvl: number }
  | { e: 'siege'; a: string; d: string; win: boolean }
  | { e: 'duel'; a: string; b: string; winner: string | null; win: number; lose: number }
  | { e: 'hit'; x: number; z: number; k: string };

export interface DuelInfo {
  a: string;
  b: string;
  idx: number;
  total: number;
}

export interface Snapshot {
  t: 's';
  tick: number;
  ph: Phase;
  rd: number;
  tmr: number;
  ml: number;
  mt: number;
  P: PlayerSnap[];
  M: MobSnap[];
  /** Призванные помощники. */
  S: MinionSnap[];
  R: ProjSnap[];
  Z: ZoneSnap[];
  E: GameEvent[];
  duel: DuelInfo | null;
  shop?: Item[];
  /** Открытый мир: секунд до нового товара у торговцев. */
  sr?: number;
  /** Победитель/итог в конце игры; после дракона — итоги осад. */
  result?: { win: boolean; round: number; sieges?: { a: string; d: string; win: boolean | null }[] };
  /** Осада: кто штурмует (a) чей город (d), захват площади 0…1, номер осады и сколько их; в подготовке — выбор целей. */
  sg?: { a: string; d: string; cap: number; i: number; n: number } | null;
  /** Подготовка к осаде: кто чей город выбрал. */
  tg?: Record<string, string>;
  full: boolean;
  /** Игра на паузе у хоста: всё замерло. */
  pz?: boolean;
  /** Сложность комнаты (в полных снимках). */
  df?: Difficulty;
}

export type S2C =
  | { t: 'welcome'; id: string; code: string; token: string; seed: number }
  | { t: 'err'; msg: string }
  | { t: 'pong'; c: number }
  | Snapshot;
