import {
  ARENA_RADIUS,
  CLEAR_TIME,
  DUEL_END_TIME,
  DUEL_TIME,
  DRAGON_ROUND,
  INTRO_TIME,
  LAIR_ROUND,
  MAX_PLAYERS,
  MAX_ROUNDS,
  PLAYER_RADIUS,
  RESPAWN_TIME,
  RESPAWN_TIME_WORLD,
  REVIVE_R,
  REVIVE_TIME,
  TAVERN_TIME,
  TRADER_GOLD,
  ELIXIR_GOLD,
  isPvpRound,
  DODGE_TOP,
} from '../constants';
import { CLASSES } from '../data/classes';
import { ITEM_TEMPLATES, computeStats, emptyEquip, generateShop, makeItem, sellValue } from '../data/items';
import { BUILDINGS, GATE_POS, MERCHANT, PLAZA, STRUCTURES, TOWER_ANGLES, TOWN_TIME, TREB_SPOTS, UNITS, WALL_C, WALL_R, SHOP_REROLL_COST, SIEGE_GOLD, WORLD_SHOP_LAST, armyOf, emptyTown, goldMult, respawnMult, trebCount, upgradeCost, wallMult, type BuildingId, type Town, type UnitKind } from '../data/town';
import { MOBS, mobScale, roundComposition } from '../data/mobs';
import { PATHS, PATH_ROUND, PATH_SHOW, PERK_MAX, PERK_TIME, TWIN_GAP, pathsOf, rollPerks, type HitTag, type PathId } from '../data/perks';
import { DIFFICULTIES, DIFFICULTY, type Difficulty } from '../data/difficulty';
import type { GameEvent, GameMsg, MinionSnap, MobSnap, PlayerSnap, Snapshot } from '../protocol';
import { Rng } from '../rng';
import type { Equip, HeroClass, Item, MinionKind, MobKind, Phase, ProjKind, Stats, ZoneKind } from '../types';
import { HERO_CLASSES } from '../types';
import { ARENA_OBSTACLES, SIEGE_CAMP, cityMerchant, cityPlaza, generateOpenWorld, generateSiegeMap, generateWorld, hitsSolid, obstaclesNear, resolveCollision, shotBlocked, worldFor, worldForPhase, type Camp, type Obstacle, type WorldData } from '../world';
import { navigate, newNav, type Nav } from '../path';
import { updateBot } from './bot';
import { midKit } from './botShop';
import { canSave, checkpoint, packLive, savedEquip, unpackLive, type Save } from './save';
import { DUEL_DMG, DUEL_STEADY, duelEven, duelGap, duelPower, wavePower } from '../data/balance';
import { BOSS, BOSS_KINDS, burnWeb, isActor, ritualBroken, twinFalls, updateBoss, updateBossZone, updateDown, updateEgg } from './bosses';
import { nextSiege, siegeOut, siegePlaces, siegeWinner, type SiegePair, type SiegeResult } from './siegeCup';
import { SKILL_TAGS, WEIGHT_HIT, afterCast, castPath, chestPop, comboOf, dashEnd, dot, duelCard, fairShare, fireCombo, has, kv, onKill, perkTick, projEnd, projHit, pull, heal, purseFill, pv, updateDots, updatePerkZone } from './perks';
import { BREW_MIGHT, alchSkill, drained, elixirTick, kindAim } from './alchemist';
import { SMOKE_DODGE, ambush, behind, slipLand, umbraHit, umbraSkill, unveil } from './umbra';

export interface Player {
  id: string;
  name: string;
  cls: HeroClass;
  bot: boolean;
  host: boolean;
  connected: boolean;
  token: string;
  ready: boolean;
  x: number;
  z: number;
  rot: number;
  hp: number;
  shield: number;
  alive: boolean;
  respawn: number;
  spectator: boolean;
  gold: number;
  kills: number;
  pvpWins: number;
  pvpLosses: number;
  dmgDealt: number;
  equip: Equip;
  /** Уровни домов поселения игрока. */
  town: Town;
  stats: Stats;
  input: { mx: number; mz: number };
  cds: number[];
  cdMax: number[];
  stunT: number;
  frozenT: number;
  /** Соперник в дуэли только что был оглушён или заморожен: повторно — не сразу. */
  steadyT: number;
  /** Соперник в дуэли помечен («Метка вожака») или уязвим («Ужас»). */
  markT: number;
  markBy: string | null;
  vulnT: number;
  vulnAmt: number;
  slowT: number;
  slowAmt: number;
  invulnT: number;
  warcryT: number;
  rageT: number;
  hasteT: number;
  /** Стенд карточек (tools/sim/cards.ts): бот всегда пользуется рывком для удара — иначе карточка рывка мерила бы его привычки. */
  habits?: boolean;
  /** Эхо умений: весь урон выше, с. */
  echoT: number;
  whirlT: number;
  whirlTick: number;
  /** Облик ворона. */
  demonT: number;
  /** Звериная форма оборотня. */
  beastT: number;
  faceT: number;
  lastHurt: number;
  /** Уклонение: бросок этого тика против этого врага — один на весь удар, с холодом, ядом и оглушением. */
  evBy: string | null;
  evAt: number;
  evOk: boolean;
  /** После уворота: «Лёгкий шаг» — быстрее бежит, Тень — следующий удар критический. В дыму Тени (mistT) уворот чаще. */
  nimT: number;
  riposteT: number;
  mistT: number;
  /** Тень: невидима; только что показалась (дым не прячет); удар из невидимости сильнее (ambushT), а с карточкой и лечит (cloak). */
  veilT: number;
  bareT: number;
  ambushT: number;
  cloak: boolean;
  /** Эликсир алхимика: сколько ещё восстанавливает, здоровья в секунду и чей. */
  elixirT: number;
  elixirK: number;
  elixirBy: string | null;
  /** Алхимик: бодрящая смесь (бьёт сильнее), закалка (получает меньше урона) и на какую долю, у источника не погибнуть. */
  brewT: number;
  temperT: number;
  temperK: number;
  undyingT: number;
  dash: { vx: number; vz: number; t: number; hit: Set<number | string>; kind: 'charge' | 'roll' | 'shadow' | 'pounce' | 'belly' | 'slip'; /** Дорога огня за рывком: номер зоны. */ trail?: number; /** Шаг сквозь тень: к кому, сколько ещё врагов навестить и сила удара. */ to?: number | string; left?: number; mult?: number } | null;
  /** Карточки по ступеням, путь, предложенные после волны и взятое. */
  perks: Record<string, number>;
  path: PathId | null;
  offer: string[];
  picked: string;
  /** Щит от карточек: сколько осталось, сколько было, срок. */
  guard: number;
  guardMax: number;
  guardT: number;
  /** Счётчик обычных ударов (карточки «каждый третий удар»). */
  nth: number;
  auraT: number;
  /** Умения путей: кровавая буря, синее пламя, натянутый лук, резня. */
  stormT: number;
  stormTick: number;
  beamT: number;
  drawT: number;
  massacre: { n: number; t: number; last: number | string | null; seen: Set<number | string> } | null;
  /** Подъём павшего товарищами: 0…1. */
  rv: number;
  /** Внутреннее состояние ИИ ботов. */
  ai: { think: number; tavernT: number; strafe: number; aimErr: number; /** Меньшая доля здоровья за волну (0 — погибал). */ low?: number; nav?: Nav; goal?: { x: number; z: number } | null; /** Где соперник был, пока не исчез в дыму. */ seen?: { x: number; z: number } };
}

export interface Mob {
  id: number;
  kind: MobKind;
  x: number;
  z: number;
  rot: number;
  hp: number;
  maxHp: number;
  dmg: number;
  speed: number;
  radius: number;
  gold: number;
  target: string | null;
  retarget: number;
  atkCd: number;
  windup: number;
  spawnT: number;
  stunT: number;
  frozenT: number;
  slowT: number;
  slowAmt: number;
  tauntT: number;
  tauntBy: string | null;
  burnT: number;
  slamCd: number;
  /** Бросок молота (босс): перезарядка, замах (-1 — нет), снаряд в полёте (0 — молот в руке). */
  throwCd: number;
  throwT: number;
  throwDx: number;
  throwDz: number;
  throwDist: number;
  hammer: number;
  lastHit: string | null;
  /** Лагерь открытого мира: моб держится рядом и возвращается, потеряв героя. */
  home?: { x: number; z: number };
  /** Кто его ударил: за ними моб гонится до конца, забыв про поводок (пока герой жив). */
  foes?: string[];
  /** Обход препятствий, когда моб упёрся (см. path.ts). */
  nav?: Nav;
  /** Дракон: текущее умение и перезарядки умений. */
  skill: { k: 'breath' | 'lob' | 'sweep' | 'roar'; t: number; fired?: boolean } | null;
  dcd: { breath: number; lob: number; sweep: number; roar: number; step: number };
  /** Босс волны 4, 9 или 14: текущее умение (t — сколько длится) и перезарядки. */
  act: { k: string; t: number; fired?: boolean; x: number; z: number; tx: number; tz: number; n: number; hit?: Set<string> } | null;
  bcd: Record<string, number>;
  /** Босс недосягаем: паучиха под потолком, рыцарь в прыжке. */
  away: boolean;
  /** Рыцарь-близнец на колене: столько секунд до того, как брат его поднимет. */
  downT: number;
  /** Кладка: до вылупления. */
  hatchT: number;
  /** Поднят некромантом. */
  risen: boolean;
  /** Боссы: до следующего оцепенения. */
  ccT: number;
  bleedT: number;
  poisonT: number;
  vulnT: number;
  vulnAmt: number;
  markT: number;
  markBy: string | null;
  /** Кто заморозил, поджёг, оглушил, замедлил, ранил — для связок. */
  frozenBy: string | null;
  burnBy: string | null;
  stunBy: string | null;
  slowBy: string | null;
  bleedBy: string | null;
  /** Разъеден едкой склянкой алхимика: сколько ещё и чьей. */
  acidT: number;
  acidBy: string | null;
  comboT: number;
}

export interface Proj {
  id: number;
  kind: ProjKind;
  owner: string | null;
  team: 'p' | 'm';
  x: number;
  z: number;
  vx: number;
  vz: number;
  life: number;
  dmg: number;
  crit: boolean;
  r: number;
  explodeR: number;
  hit: Set<number | string>;
  /** Сколько раз снаряд ещё отскочит к новой цели (летящий полумесяц). */
  bounces?: number;
  /** Выпущен помощником (тотемом). */
  fromMinion?: boolean;
  /** Стрела отряда или башни: урон без силы героя и без вампиризма. */
  unit?: boolean;
  /** Молот босса: летит к цели и возвращается к хозяину. */
  boomerang?: { mob: number; back: boolean; t: number };
  /** Пробивает ещё столько врагов; сквозь препятствия. */
  pierce?: number;
  ghost?: boolean;
  tag?: HitTag;
  /** Обычная атака: сила взрыва — от силы атаки. */
  basic?: boolean;
  /** Взрыв, когда снаряд кончился. */
  end?: { r: number; mult: number; k: string };
  /** «Голодная сталь»: сколько ещё отскоков сверх обычных — к новым врагам или обратно к тем же. */
  keen?: number;
  /** Полумесяц пролетел цель и разворачивается: через сколько секунд. */
  turn?: number;
  /** Возвращается к прежним врагам — уже вполсилы. */
  back?: boolean;
  /** Осколок другого снаряда: сам уже не делится. */
  child?: boolean;
  poison?: number;
  /** Череп некроманта: кого преследует. */
  seek?: string;
  /** Феникс: дорога огня, что тянется за ним (зона firepath). */
  road?: number;
}

/** Множитель золота с мобов и боссов. */
const GOLD_DROP = 0.75 * 1.25 * 1.35;

/** Радиус круга тотема и урон его волны духов (каждые 0,5 с, доля урона призывателя). */
const TOTEM_R = 5.5;
const TOTEM_PULSE = 0.14;
const TOTEM_PULSE_DUEL = 0.1;
/** Золото у каждого героя при проверке эндгейма (кнопка меню). */
export const TEST_ENDGAME_GOLD = 20000;
/** Золото у каждого при проверке путей: столько обычно остаётся к концу 10-й волны. */
export const TEST_PATH_GOLD = 250;
/** Сколько длится открытый мир при проверке эндгейма, с. */
export const TEST_WORLD_TIME = 120;
/** Доля силы умений, с которой бьют помощники (волки, голем, тотем, турель): на волнах и в дуэлях. */
const MINION_POWER = 0.9;
const MINION_POWER_DUEL = 1.3;
/** Выстрел турели гнома (доля урона гнома). */
const TURRET_SHOT = 1.2;
/** С какого расстояния мобы бегут к сундуку купца. */
const CHEST_LURE = 8;

/** Призванный помощник (волк, голем, тотем). */
export interface Minion {
  id: number;
  kind: MinionKind;
  owner: string;
  x: number;
  z: number;
  rot: number;
  hp: number;
  maxHp: number;
  armor: number;
  speed: number;
  radius: number;
  life: number;
  atkCd: number;
  pulse: number;
  retarget: number;
  target: number | string | null;
  /** Голем с карточками: до жара и до удара о землю. */
  lavaT?: number;
  quakeT?: number;
  /** Отряд или сооружение осады (армия поселения). */
  u?: { kind: UnitKind; side: 'a' | 'd'; home: { x: number; z: number } };
  nav?: Nav;
}

export interface Zone {
  id: number;
  kind: ZoneKind;
  owner: string | null;
  x: number;
  z: number;
  r: number;
  t: number;
  dur: number;
  delay: number;
  tickT: number;
  fired: boolean;
  dmg: number;
  /** Конус: направление и полуугол (дыхание дракона). Дорога огня (duskfire, firepath): направление и длина. */
  a?: number;
  arc?: number;
  /** Характер урона (связки), счётчик порывов, кто лежит в могиле. */
  tag?: HitTag;
  n?: number;
  mob?: MobKind;
  /** Корни древа: на кого замахнулись и сколько до удара. */
  aim?: Target[];
  hitT?: number;
  /** Ножи на нитках: кого уже задели на разлёте (на возврате счёт заново). */
  seen?: Set<number | string>;
}

/** Кровь, яд, огонь на цели: урон раз в секунду. */
export interface Dot {
  id: number | string;
  owner: string;
  kind: 'burn' | 'bleed' | 'poison';
  t: number;
  tick: number;
  dmg: number;
}

export type Target =
  | { kind: 'm'; m: Mob; x: number; z: number; rad: number }
  | { kind: 'p'; p: Player; x: number; z: number; rad: number }
  | { kind: 'n'; n: Minion; x: number; z: number; rad: number };

/** Кого атакует моб: героя или призванного помощника. */
export interface Victim {
  id: string;
  x: number;
  z: number;
  p?: Player;
  n?: Minion;
}

/** В какой момент волны выходит босс: паучиха — в середине, некромант — раньше (ему нужны павшие), близнецы, тролли. */
const BOSS_AT = [0.55, 0.4, 0.5, 0.55];

/** Первое применение умений боссов, с. */
const BOSS_CD: Partial<Record<MobKind, Record<string, number>>> = {
  spider: { web: 2.5, eggs: 6, leap: 10 },
  necro: { raise: 6, skulls: 2.5, bones: 5, blink: 3 },
  dawn: { charge: 3, vault: 9 },
  dusk: { waves: 4, vault: 9 },
};

const BOT_NAMES = ['Борис', 'Глаша', 'Тихон', 'Варя', 'Фрол', 'Злата', 'Ерёма', 'Луша'];

const r2 = (v: number) => Math.round(v * 100) / 100;
const NO_OBSTACLES: Obstacle[] = [];

/** Дракон: длительности умений (с), радиусы и множители урона от его базового урона. */
const DRAGON = {
  breath: { windup: 0.9, channel: 1.9, range: 10.5, arc: 0.62, tick: 0.25, dmg: 0.3, cd: 9 },
  lob: { windup: 0.55, flight: 1.15, r: 2.4, dmg: 1.25, fireR: 1.9, fireDur: 5, fireDmg: 0.18, cd: 6 },
  sweep: { windup: 1.0, r: 6.6, dmg: 1.5, cd: 7.5 },
  roar: { dur: 1.4, cd: 24 },
};

function randToken(): string {
  return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

export function isCombatPhase(ph: Phase) {
  return ph === 'battle' || ph === 'duel' || ph === 'world' || ph === 'siege';
}
export function canMovePhase(ph: Phase) {
  return ph === 'intro' || ph === 'battle' || ph === 'clear' || ph === 'duel' || ph === 'world' || ph === 'siege';
}
/** Поле осады: сама осада и лавка торговца после неё. */
export function isSiegePhase(ph: Phase) {
  return ph === 'siege_intro' || ph === 'siege' || ph === 'siege_end' || ph === 'siege_shop';
}

/** Моб лагеря замечает героя на этом расстоянии и не уходит от лагеря дальше поводка. */
const WORLD_AGGRO = 13;
const WORLD_LEASH = 24;
/** Золото с мобов открытого мира (от обычного за моба такой силы) — чтобы на всё сразу не хватало. */
const WORLD_GOLD = 0.6;
/** Подкрепления штурмующих: павшие отряды возвращаются из лагеря раз в столько секунд. */
export const REINFORCE_T = 45;
/** Урон героя по сооружениям осады. */
const HERO_VS_BUILD = 0.5;
/** Длительность открытого мира и одной осады, с. */
export const WORLD_TIME = 5 * 60;
export const SIEGE_TIME = 150;
export const SIEGE_INTRO = 4;
export const SIEGE_END = 4.5;

/** Лагерь открытого мира: кто в нём живёт и когда заселится снова. */
interface CampState extends Camp {
  ids: number[];
  respawnT: number;
}
export function isArenaPhase(ph: Phase) {
  return ph === 'duel_intro' || ph === 'duel' || ph === 'duel_end';
}

export class Game {
  readonly seed: number;
  /** Карта текущей волны: остров, с 21-й — логово дракона. */
  world: WorldData;
  readonly rng: Rng;
  /** Карточки тянутся из своей колоды: товар лавки и волны от них не зависят. */
  private perkRng: Rng;
  phase: Phase = 'lobby';
  round = 0;
  timer = 0;
  time = 0;
  tick = 0;
  /** Пауза хоста: симуляция стоит, снимки продолжают уходить. */
  paused = false;
  players = new Map<string, Player>();
  mobs = new Map<number, Mob>();
  projs = new Map<number, Proj>();
  zones = new Map<number, Zone>();
  minions = new Map<number, Minion>();
  events: GameEvent[] = [];
  shop: Item[] = [];
  /** Открытый мир: секунд до нового товара у торговцев. */
  shopT = 0;
  private rerollAt = -9;
  spawnQueue: MobKind[] = [];
  spawnT = 0;
  mobsTotal = 0;
  duels: [string, string][] = [];
  duelIdx = 0;
  /** sieges — сыгранные осады, places — места в них (от первого). */
  result: { win: boolean; round: number; sieges?: SiegeResult[]; places?: string[] } | null = null;
  /** Открытый мир: лагеря. Можно укоротить для тестов. */
  camps: CampState[] = [];
  worldTime = WORLD_TIME;
  siegeTime = SIEGE_TIME;
  /** Турнир осад (siegeCup.ts): сыгранные и нынешняя. */
  sieges: SiegeResult[] = [];
  siegeIdx = 0;
  /** Захват площади осаждаемого города: 0…1. */
  siegeCap = 0;
  /** Выбор цели осады в стадии подготовки. */
  siegeTargets = new Map<string, string>();
  /** До подкрепления штурмующим, с. */
  reinforceT = 0;
  /** С какого раунда начинать (для тренировки/отладки в одиночной игре). */
  startRound = 1;
  /** Проверка эндгейма (временная кнопка меню, только одиночная игра): старт сразу с открытого мира. */
  testEndgame = false;
  /** Проверка путей (временная кнопка меню, только одиночная игра): из лобби — сразу к выбору пути, как после 10-й волны. */
  testPath = false;
  /** Сложность комнаты (выбирает хост в лобби). */
  difficulty: Difficulty = 'easy';
  private nextId = 1;
  private pidCounter = 1;
  /** Удар наносит помощник (в ПвП их урон по героям снижен). */
  private minionStrike = false;
  /** Осада: сколько отрядов хозяина бьёт цель («хозяин|цель») и «фронт» штурма — пересчитывается каждый тик. */
  private unitTgtCount = new Map<string, number>();
  private siegeFront = new Map<string, number>();
  private plazaFoes = new Set<string>();
  /** Идёт обычная атака (умение 0) — её урон от силы атаки, а не от силы умений. */
  basicAttack = false;
  /** Тень бьёт клинком в упор не обычной атакой (шаг сквозь тень). */
  private stealthy = false;
  /** Характер текущего удара и «идёт связка» (связки друг друга не замыкают). */
  private tag: HitTag = null;
  inCombo = false;
  /** Кровь, яд и огонь на целях. */
  dots = new Map<string, Dot>();
  /** Отложенные удары карточек и умений: с концом боя пропадают. */
  private queue: { t: number; f: () => void }[] = [];
  /** Следующий снимок — полный (снаряжение, характеристики, лавка). */
  dirty = true;
  /** Метка игры: сохранения одной игры сменяют друг друга (save.ts). */
  gameId = '';
  /** Лобби сохранённой игры: герои ждут своих игроков; по «Начать» игра продолжится. */
  saved: Save | null = null;
  /** Последняя контрольная точка: конец волны, начало волны или сборы к осадам. */
  point: Save | null = null;

  constructor(seed = (Math.random() * 2 ** 31) | 0) {
    this.seed = seed;
    this.world = generateWorld(seed);
    this.rng = new Rng(seed ^ 0x5bd1e995);
    this.perkRng = new Rng(seed ^ 0x2c1b3c6d);
  }

  // ------------------------------------------------------------------ лобби

  /** want — каким героем сохранённой игры продолжать. */
  addPlayer(name: string, bot = false, want?: HeroClass): Player | string {
    if (this.phase !== 'lobby') return 'err.started';
    if (this.players.size >= MAX_PLAYERS) return 'err.full';
    const taken = new Set([...this.players.values()].map((p) => p.cls));
    // Продолжаем сохранённую игру — новому игроку достаётся один из её героев: свой (по имени), другой живой, затем бот
    const seats = this.saved?.H.filter((h) => !taken.has(h.c));
    if (seats && !seats.length) return 'err.full';
    const seat = seats && (bot ? (seats.find((h) => h.b) ?? seats[0]) : (seats.find((h) => h.c === want) ?? seats.find((h) => !h.b && h.n === name) ?? seats.find((h) => !h.b) ?? seats[0]));
    const cls = seat?.c ?? HERO_CLASSES.find((c) => !taken.has(c)) ?? 'warrior';
    if (bot && seat?.b) name = seat.n;
    const id = `p${this.pidCounter++}`;
    const clean = (name || 'Герой').replace(/[<>]/g, '').trim().slice(0, 14) || 'Герой';
    const p: Player = {
      id,
      name: clean,
      cls,
      bot,
      host: !bot && ![...this.players.values()].some((q) => q.host && q.connected),
      connected: true,
      token: randToken(),
      ready: bot,
      x: 0,
      z: 0,
      rot: 0,
      hp: 1,
      shield: 0,
      alive: true,
      respawn: 0,
      spectator: false,
      gold: 0,
      kills: 0,
      pvpWins: 0,
      pvpLosses: 0,
      dmgDealt: 0,
      equip: emptyEquip(),
      town: emptyTown(),
      stats: computeStats(cls, emptyEquip()),
      input: { mx: 0, mz: 0 },
      cds: [0, 0, 0, 0, 0],
      cdMax: [1, 1, 1, 1, 1],
      stunT: 0,
      frozenT: 0,
      steadyT: 0,
      markT: 0,
      markBy: null,
      vulnT: 0,
      vulnAmt: 0,
      slowT: 0,
      slowAmt: 0,
      invulnT: 0,
      warcryT: 0,
      rageT: 0,
      hasteT: 0,
      echoT: 0,
      whirlT: 0,
      whirlTick: 0,
      demonT: 0,
      beastT: 0,
      faceT: 0,
      lastHurt: 99,
      evBy: null,
      evAt: -1,
      evOk: false,
      nimT: 0,
      riposteT: 0,
      mistT: 0,
      veilT: 0,
      bareT: 0,
      ambushT: 0,
      cloak: false,
      elixirT: 0,
      elixirK: 0,
      elixirBy: null,
      brewT: 0,
      temperT: 0,
      temperK: 0,
      undyingT: 0,
      dash: null,
      perks: {},
      path: null,
      offer: [],
      picked: '',
      guard: 0,
      guardMax: 0,
      guardT: 0,
      nth: 0,
      auraT: 0,
      stormT: 0,
      stormTick: 0,
      beamT: 0,
      drawT: 0,
      massacre: null,
      rv: 0,
      ai: { think: 0, tavernT: 2 + Math.random() * 4, strafe: Math.random() < 0.5 ? 1 : -1, aimErr: 0 },
    };
    p.hp = p.stats.maxHp;
    this.players.set(id, p);
    this.dirty = true;
    return p;
  }

  addBot(): Player | string {
    const used = new Set([...this.players.values()].map((p) => p.name));
    const name = 'Бот ' + (this.rng.shuffle([...BOT_NAMES]).find((n) => !used.has('Бот ' + n)) ?? 'Бот');
    return this.addPlayer(name, true);
  }

  removePlayer(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase === 'lobby') {
      this.players.delete(id);
      if (p.host) {
        const next = [...this.players.values()].find((q) => !q.bot && q.connected);
        if (next) next.host = true;
      }
    } else {
      p.connected = false;
      p.input = { mx: 0, mz: 0 };
      this.msg('m.disconnected', { name: p.name }, 'bad');
      if (p.host) {
        p.host = false;
        const next = [...this.players.values()].find((q) => !q.bot && q.connected);
        if (next) next.host = true;
        // Хост ушёл — игра не должна остаться замороженной навсегда
        if (this.paused) {
          this.paused = false;
          this.msg('m.pauseHostLeft', null, 'info');
        }
      }
    }
    this.dirty = true;
  }

  reconnect(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    p.connected = true;
    if (![...this.players.values()].some((q) => q.host && q.connected)) p.host = true;
    this.msg('m.returned', { name: p.name }, 'good');
    this.dirty = true;
  }

  humansConnected(): number {
    let n = 0;
    for (const p of this.players.values()) if (!p.bot && p.connected) n++;
    return n;
  }

  /** Игроки, участвующие в игре (подключены или боты). */
  active(): Player[] {
    return [...this.players.values()].filter((p) => p.bot || p.connected);
  }

  handle(pid: string, msg: GameMsg) {
    const p = this.players.get(pid);
    if (!p || !msg || typeof msg !== 'object') return;
    switch (msg.t) {
      case 'pick': {
        if (this.phase !== 'lobby' || !HERO_CLASSES.includes(msg.cls)) return;
        const q = [...this.players.values()].find((o) => o.id !== pid && o.cls === msg.cls);
        if (this.saved) {
          // В сохранённой игре герои свои; с ботом можно поменяться
          if (!this.saved.H.some((h) => h.c === msg.cls) || (q && !q.bot)) return;
          if (q) this.setClass(q, p.cls);
        } else if (q) return;
        this.setClass(p, msg.cls);
        break;
      }
      case 'ready':
        if (this.phase === 'lobby' || this.phase === 'tavern' || this.phase === 'town' || this.phase === 'siege_prep' || this.phase === 'siege_shop') {
          p.ready = !!msg.v;
          this.dirty = true;
        }
        break;
      case 'start':
        if (this.phase === 'lobby' && p.host && [...this.players.values()].every((q) => q.ready)) this.startGame();
        break;
      case 'addBot':
        if (this.phase === 'lobby' && p.host) this.addBot();
        break;
      case 'difficulty':
        if (this.phase === 'lobby' && !this.saved && p.host && DIFFICULTIES.includes(msg.v)) {
          this.difficulty = msg.v;
          this.dirty = true;
        }
        break;
      case 'botcls': {
        const q = this.players.get(String(msg.id));
        if (this.phase !== 'lobby' || !p.host || !q || !q.bot || !HERO_CLASSES.includes(msg.cls)) return;
        if ([...this.players.values()].some((o) => o.id !== q.id && o.cls === msg.cls)) return;
        if (this.saved && !this.saved.H.some((h) => h.c === msg.cls)) return;
        this.setClass(q, msg.cls);
        break;
      }
      case 'kick': {
        const q = this.players.get(String(msg.id));
        if (this.phase === 'lobby' && p.host && q && q.bot) this.removePlayer(q.id);
        break;
      }
      case 'in': {
        let mx = Number(msg.mx) || 0;
        let mz = Number(msg.mz) || 0;
        const l = Math.hypot(mx, mz);
        if (l > 1) {
          mx /= l;
          mz /= l;
        }
        p.input = { mx, mz };
        break;
      }
      case 'pause': {
        if (!p.host || this.phase === 'lobby' || this.phase === 'gameover') return;
        const v = !!msg.v;
        if (v === this.paused) return;
        this.paused = v;
        this.msg(v ? 'm.paused' : 'm.unpaused', { name: p.name }, 'info');
        this.dirty = true;
        break;
      }
      case 'cast':
        if (this.paused) return;
        this.castSkill(p, Number(msg.s) | 0, Number(msg.dx) || 0, Number(msg.dz) || 0, Number(msg.d) || 0);
        break;
      case 'buy':
        this.buy(p, String(msg.id));
        break;
      case 'reroll':
        this.reroll(p);
        break;
      case 'upgrade':
        this.upgrade(p, msg.b);
        break;
      case 'perk':
        this.takePerk(p, String(msg.id));
        break;
      case 'target': {
        const q = this.players.get(String(msg.id));
        if (this.phase === 'siege_prep' && q && q.id !== p.id) {
          this.siegeTargets.set(p.id, q.id);
          this.dirty = true;
        }
        break;
      }
    }
  }

  // ------------------------------------------------------------------ фазы

  private setClass(p: Player, cls: HeroClass) {
    p.cls = cls;
    p.stats = computeStats(cls, p.equip, p.town);
    p.hp = p.stats.maxHp;
    this.dirty = true;
  }

  private setPhase(ph: Phase, timer: number) {
    this.phase = ph;
    this.timer = timer;
    this.dirty = true;
  }

  startGame() {
    if (this.players.size === 0) return;
    this.paused = false;
    if (this.saved) return this.resume(this.saved);
    this.round = Math.max(1, Math.min(MAX_ROUNDS, this.startRound));
    for (const p of this.players.values()) {
      p.gold = 0;
      p.ready = false;
      p.town = emptyTown();
      p.stats = computeStats(p.cls, p.equip, p.town);
      p.hp = p.stats.maxHp;
      p.perks = {};
      p.path = null;
      // Старт не с первой волны (тренировка, проверки): карточки и путь за пропущенные волны
      this.grantPerks(p, (this.testEndgame ? MAX_ROUNDS : this.testPath ? PATH_ROUND : this.round) - 1);
    }
    if (this.testPath) return this.startPathTest();
    if (this.testEndgame) {
      this.startEndgameTest();
      return;
    }
    this.beginRound();
  }

  // ------------------------------------------------------------------ сохранение (save.ts)

  rngState(): [number, number] {
    return [this.rng.state, this.perkRng.state];
  }

  /** Сохранение прямо сейчас: контрольная точка и точное место. null — сохранять нечего. */
  save(): Save | null {
    if (!this.point || !canSave(this.phase)) return null;
    return { ...this.point, rd: this.round, ph: this.phase, live: packLive(this) };
  }

  /** Встать на точное место сохранения. false — оно от другой версии игры: продолжаем с контрольной точки. */
  restore(s: Save): boolean {
    const g = unpackLive(s.live);
    if (!g) return false;
    const { rng, ...rest } = g;
    Object.assign(this, rest);
    [this.rng.state, this.perkRng.state] = rng;
    this.gameId = s.id;
    this.point = { ...s, live: undefined };
    const sg = this.sieges[this.siegeIdx];
    this.world = worldForPhase(this.seed, this.round, this.phase, sg && this.players.get(sg.d)?.town);
    for (const p of this.players.values()) {
      if (p.bot) continue;
      p.input = { mx: 0, mz: 0 };
      p.connected = false;
    }
    // Посреди боя — на паузе: игрок осмотрится и продолжит сам. В таверне и поселении дадим время вспомнить, что хотел
    if (this.phase !== 'siege_shop' && (canMovePhase(this.phase) || isSiegePhase(this.phase) || isArenaPhase(this.phase))) this.paused = true;
    else if (this.timer > 0) this.timer = Math.max(this.timer, 15);
    this.dirty = true;
    return true;
  }

  /** Лобби сохранённой игры: по «Начать» продолжится с контрольной точки. */
  load(s: Save) {
    this.saved = s;
    this.difficulty = s.df;
    this.dirty = true;
  }

  /** Продолжить с контрольной точки: герои — какими были, пустые места занимают боты. */
  private resume(s: Save) {
    for (let i = this.players.size; i < s.H.length; i++) if (typeof this.addBot() === 'string') break;
    this.saved = null;
    this.gameId = s.id;
    this.round = s.rd;
    [this.rng.state, this.perkRng.state] = s.rng;
    for (const p of this.players.values()) {
      const h = s.H.find((q) => q.c === p.cls);
      p.ready = false;
      if (!h) continue;
      p.gold = h.g;
      p.kills = h.k;
      p.pvpWins = h.w;
      p.pvpLosses = h.l;
      p.dmgDealt = h.d;
      p.equip = savedEquip(h);
      p.town = { ...emptyTown(), ...h.tw };
      p.perks = { ...h.pk };
      p.path = h.pt;
      p.stats = computeStats(p.cls, p.equip, p.town);
      p.hp = p.stats.maxHp;
    }
    if (s.at === 'start') return this.beginRound();
    this.world = worldFor(this.seed, this.round);
    this.point = { ...s, live: undefined };
    this.placeAtCamp();
    if (s.at === 'prep') this.enterSiegePrep();
    else if (this.round >= MAX_ROUNDS) this.enterTavern();
    else this.enterPerks();
  }

  /** Как после победы над драконом: 25-я волна позади, снаряжение конца игры, 20 000 золота у каждого; сначала поселение. */
  private startEndgameTest() {
    this.round = MAX_ROUNDS;
    for (const p of this.players.values()) {
      p.gold = TEST_ENDGAME_GOLD;
      for (const slot of Object.keys(p.equip) as (keyof Equip)[]) {
        const tpl = ITEM_TEMPLATES.find((t) => t.slot === slot && (t.cls === p.cls || (t.cls === null && slot !== 'weapon')));
        if (tpl) p.equip[slot] = makeItem(tpl, 'legendary', MAX_ROUNDS);
      }
      p.stats = computeStats(p.cls, p.equip, p.town);
      p.hp = p.stats.maxHp;
    }
    this.difficulty = 'easy';
    this.point = checkpoint(this, 'done');
    // Открытый мир в проверке короче: 2 минуты вместо 5
    this.worldTime = TEST_WORLD_TIME;
    // Сначала минута в своём поселении (улучшения на 20 000), затем — открытый мир
    this.enterTown();
  }

  /** Как после 10-й волны: вещи, дома и золото — обычные для неё; каждый выбирает путь, дальше игра идёт своим чередом. */
  private startPathTest() {
    this.round = PATH_ROUND;
    this.world = worldFor(this.seed, this.round);
    for (const p of this.players.values()) {
      p.gold = TEST_PATH_GOLD;
      p.equip = midKit(p.cls, PATH_ROUND - 2);
      p.town = { ...emptyTown(), forge: 1, armory: 1, temple: 1 };
      p.stats = computeStats(p.cls, p.equip, p.town);
      p.hp = p.stats.maxHp;
    }
    this.point = checkpoint(this, 'done');
    this.placeAtCamp();
    this.enterPerks();
  }

  isPvpRound(r = this.round) {
    return isPvpRound(r);
  }

  private resetHero(p: Player, x: number, z: number, rot: number) {
    p.x = x;
    p.z = z;
    p.rot = rot;
    p.alive = true;
    p.respawn = 0;
    p.spectator = false;
    p.stats = computeStats(p.cls, p.equip, p.town);
    p.hp = p.stats.maxHp;
    p.shield = p.cls === 'mage' ? this.shieldMax(p) : 0;
    p.cds = [0, 0, 0, 0, 0];
    this.clearStatus(p);
    p.lastHurt = 99;
  }

  /** Снять временные состояния героя: вихрь, рывок, формы, оглушения, баффы. */
  private clearStatus(p: Player) {
    p.stunT = p.frozenT = p.steadyT = p.markT = p.vulnT = p.vulnAmt = p.slowT = p.invulnT = p.warcryT = p.rageT = p.hasteT = p.echoT = p.whirlT = p.demonT = p.beastT = 0;
    p.slowAmt = 0;
    p.guard = p.guardMax = p.guardT = p.stormT = p.beamT = p.drawT = p.rv = 0;
    p.nimT = p.riposteT = p.mistT = p.veilT = p.bareT = p.ambushT = 0;
    p.cloak = false;
    p.elixirT = p.elixirK = p.brewT = p.temperT = p.temperK = p.undyingT = 0;
    p.massacre = null;
    p.dash = null;
    p.input = { mx: 0, mz: 0 };
  }

  /** Убрать с поля всё: мобов, снаряды, зоны, помощников, отложенные удары. */
  private wipeField(mobs = true) {
    if (mobs) this.mobs.clear();
    this.projs.clear();
    this.zones.clear();
    this.minions.clear();
    this.dots.clear();
    this.queue = [];
  }

  private placeAtCamp() {
    const ps = this.active();
    ps.forEach((p, i) => {
      const a = (i / Math.max(1, ps.length)) * Math.PI * 2 + Math.PI / 2;
      this.resetHero(p, Math.cos(a) * 2.6, Math.sin(a) * 2.6 + 1.5, a + Math.PI / 2);
    });
  }

  beginRound() {
    this.wipeField();
    for (const p of this.players.values()) p.ready = false;
    const kind = this.round >= LAIR_ROUND ? 'lair' : 'island';
    if ((this.world.kind ?? 'island') !== kind) this.world = worldFor(this.seed, this.round);
    this.placeAtCamp();
    this.setPhase('intro', INTRO_TIME);
    this.point = checkpoint(this, 'start');
  }

  private startBattle() {
    const players = this.active().length;
    for (const p of this.players.values()) p.ai.low = 1;
    this.spawnQueue = roundComposition(this.round, players, this.rng);
    if (this.round >= DRAGON_ROUND) {
      // Финал: дракон просыпается в гнезде
      this.spawnQueue = [];
      const r = this.world.ruins;
      this.spawnMob('dragon', r.x, r.z + 1);
      this.mobsTotal = 1;
      this.setPhase('battle', -1);
      return;
    }
    // Боссы — во второй половине волны
    const bosses = this.spawnQueue.filter((k) => MOBS[k].boss);
    this.spawnQueue = this.rng.shuffle(this.spawnQueue.filter((k) => !MOBS[k].boss));
    this.spawnQueue.splice(Math.floor(this.spawnQueue.length * (bosses.length ? BOSS_AT[Math.floor(this.round / 5)] ?? 0.55 : 0)), 0, ...bosses);
    this.mobsTotal = this.spawnQueue.length;
    this.spawnT = 0.4;
    this.setPhase('battle', -1);
  }

  private finishRound() {
    const base = 15 + 5 * this.round;
    for (const p of this.active()) {
      // Банк поселения добавляет процент ко всему добытому золоту
      const bonus = Math.round(base * goldMult(p.town));
      p.gold += bonus;
      this.events.push({ e: 'gold', pid: p.id, v: bonus, x: p.x, z: p.z, why: 'why.round' });
    }
    this.msg(this.isPvpRound() ? 'm.pvpDone' : 'm.roundDone', null, 'good');
    this.setPhase('clear', CLEAR_TIME);
    this.point = checkpoint(this, 'done');
  }

  private enterTavern() {
    if (this.round >= MAX_ROUNDS) {
      // Дракон повержен — героев переносит в открытый мир с их городами
      this.enterWorld();
      return;
    }
    this.wipeField();
    this.shop = this.rollShop();
    for (const p of this.players.values()) {
      p.ready = false;
      p.alive = true;
      p.spectator = false;
      // В таверне время героев стоит: снимаем всё, что «застыло» бы до следующей волны (вихрь, рывок, формы, оглушения)
      this.clearStatus(p);
      p.stats = computeStats(p.cls, p.equip, p.town);
      p.hp = p.stats.maxHp;
      p.ai.tavernT = 2 + Math.random() * 5;
    }
    this.setPhase('tavern', TAVERN_TIME);
  }

  /** После таверны — минута в своём поселении: улучшение домов и укреплений. */
  private enterTown() {
    this.shop = [];
    for (const p of this.players.values()) {
      p.ready = false;
      p.ai.tavernT = 1.5 + Math.random() * 4;
    }
    this.setPhase('town', TOWN_TIME);
  }

  private endGame(win: boolean) {
    const places = siegePlaces(this.sieges, this.active().map((p) => p.id), [...this.players.keys()]);
    this.result = { win, round: this.round, ...(this.sieges.length ? { sieges: this.sieges, places } : {}) };
    for (const p of this.players.values()) this.clearStatus(p);
    this.wipeField();
    this.setPhase('gameover', -1);
    this.msg(win ? 'm.victory' : 'm.allDead', null, win ? 'good' : 'bad');
  }

  private setupDuels() {
    const ps = this.active().map((p) => p.id);
    this.duels = [];
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) this.duels.push([ps[i], ps[j]]);
    if (this.duels.length === 3) this.duels = [this.duels[0], this.duels[2], this.duels[1]];
    this.duelIdx = 0;
  }

  private startDuelIntro() {
    const [a, b] = this.duels[this.duelIdx];
    this.wipeField();
    for (const p of this.players.values()) {
      if (p.id === a) this.resetHero(p, -6.5, 0, Math.PI / 2);
      else if (p.id === b) this.resetHero(p, 6.5, 0, -Math.PI / 2);
      else {
        this.resetHero(p, 0, -ARENA_RADIUS - 3, 0);
        p.spectator = true;
      }
    }
    const pa = this.players.get(a)!;
    const pb = this.players.get(b)!;
    this.msg('m.duel', { a: pa.name, b: pb.name }, 'info');
    this.setPhase('duel_intro', INTRO_TIME);
  }

  pvpReward() {
    return { win: 40 + 10 * this.round, lose: 20 + 5 * this.round };
  }

  private endDuel(winnerId: string | null) {
    if (this.phase !== 'duel') return;
    const [a, b] = this.duels[this.duelIdx];
    const { win, lose } = this.pvpReward();
    let lost = 0;
    if (winnerId) {
      const w = this.players.get(winnerId)!;
      const l = this.players.get(winnerId === a ? b : a)!;
      lost = Math.min(l.gold, lose);
      w.gold += win;
      l.gold -= lost;
      w.pvpWins++;
      l.pvpLosses++;
      this.events.push({ e: 'gold', pid: w.id, v: win, x: w.x, z: w.z, why: 'why.duelWin' });
      if (lost > 0) this.events.push({ e: 'gold', pid: l.id, v: -lost, x: l.x, z: l.z, why: 'why.duelLose' });
      this.msg('m.duelWin', { name: w.name, n: win }, 'gold');
    } else {
      this.msg('m.draw', null, 'info');
    }
    this.events.push({ e: 'duel', a, b, winner: winnerId, win, lose: lost });
    this.wipeField(false);
    this.setPhase('duel_end', DUEL_END_TIME);
  }

  // ------------------------------------------------------------------ после дракона: открытый мир

  /** Дракон повержен: героев переносит на большую карту с их городами; 5 минут на охоту за золотом. */
  private enterWorld() {
    this.world = generateOpenWorld(this.seed);
    this.wipeField();
    // Торговцы в городах: товар как в таверне, сейчас и ещё раз перед самыми осадами
    this.shop = this.rollShop();
    this.shopT = Math.max(0, this.worldTime - WORLD_SHOP_LAST);
    this.camps = (this.world.camps ?? []).map((c) => ({ ...c, ids: [], respawnT: 0 }));
    const ps = this.active();
    ps.forEach((p, i) => {
      const a = (i / Math.max(1, ps.length)) * Math.PI * 2;
      this.resetHero(p, Math.cos(a) * 3, Math.sin(a) * 3, a);
      p.ready = false;
    });
    this.msg('m.world', null, 'good');
    this.setPhase('world', this.worldTime);
  }

  /** Товар лавки: спутники — в первую очередь тем, у кого их ещё нет. */
  private rollShop() {
    // После осады товар — только для тех двоих, кому открыта лавка
    const ps = isSiegePhase(this.phase) ? this.besiegers() : this.active();
    return generateShop(this.rng, this.round + 1, ps.map((p) => p.cls), ps.filter((p) => !p.equip.companion).map((p) => p.cls));
  }

  /** Новый товар у торговцев сразу, за золото (лавка общая — обновится у всех). */
  private reroll(p: Player) {
    // Двое нажали разом (или палец дважды) — платит только первый
    if (!this.atMerchant(p) || p.gold < SHOP_REROLL_COST || this.time - this.rerollAt < 1) return;
    this.rerollAt = this.time;
    p.gold -= SHOP_REROLL_COST;
    this.shop = this.rollShop();
    this.msg('m.reroll', { name: p.name }, 'good');
    this.dirty = true;
  }

  /** Герой у торговца — можно покупать: в открытом мире — у лавки любого города, после осады — оба её участника. */
  atMerchant(p: Player): boolean {
    if (this.phase === 'siege_shop') return this.besiegers().includes(p);
    if (!p.alive || p.spectator || this.phase !== 'world') return false;
    for (let i = 0; i < (this.world.cities?.length ?? 0); i++) {
      const m = cityMerchant(this.world, i);
      if (m && Math.hypot(p.x - m.x, p.z - m.z) <= MERCHANT.r + 0.6) return true;
    }
    return false;
  }

  /** Лагеря: зачищенный лагерь через время заселяется снова (стая — 35 с, логово босса — 90 с). */
  private updateCamps(dt: number) {
    for (const c of this.camps) {
      c.ids = c.ids.filter((id) => this.mobs.has(id));
      if (c.ids.length > 0) continue;
      c.respawnT -= dt;
      if (c.respawnT > 0) continue;
      c.respawnT = c.boss ? 90 : 35;
      c.pack.forEach((k, i) => {
        const a = (i / c.pack.length) * Math.PI * 2;
        const r = c.boss ? 0 : 1.8;
        const m = this.spawnMob(k, c.x + Math.cos(a) * r, c.z + Math.sin(a) * r);
        m.home = { x: c.x, z: c.z };
        m.gold *= WORLD_GOLD;
        c.ids.push(m.id);
      });
      if (c.boss) this.msg('m.bossCamp', { mob: c.pack[0] }, 'bad');
    }
  }

  /** Где воскресает герой: в мире — в центре, в осаде — в лагере штурмующих или на площади своего города. */
  private respawnPoint(p: Player): { x: number; z: number; rot: number } {
    if (this.phase === 'siege') {
      const s = this.sieges[this.siegeIdx];
      if (s && p.id === s.a) return { x: SIEGE_CAMP.x, z: SIEGE_CAMP.z, rot: Math.PI };
      if (s && p.id === s.d) return { x: PLAZA.x, z: PLAZA.z, rot: 0 };
    }
    return { x: 0, z: 1, rot: 0 };
  }

  // ------------------------------------------------------------------ осада

  /** Время вышло: последние улучшения поселения и выбор, чей город штурмовать. */
  private enterSiegePrep() {
    this.shop = [];
    this.wipeField();
    this.siegeTargets.clear();
    for (const p of this.players.values()) {
      p.ready = false;
      p.ai.tavernT = 1.5 + Math.random() * 4;
      this.clearStatus(p);
    }
    this.msg('m.siegePrep', null, 'info');
    this.setPhase('siege_prep', TOWN_TIME);
    this.point = checkpoint(this, 'prep');
  }

  /**
   * Турнир осад (siegeCup.ts). Начинает тот, кто выбрал чужой город: выбрали несколько — жребий, но человек раньше бота;
   * не выбрал никто — жребий среди всех.
   */
  private startSieges() {
    const act = this.active();
    this.sieges = [];
    this.siegeIdx = 0;
    if (act.length < 2) {
      this.endGame(true);
      return;
    }
    const goal = (p: Player) => act.find((q) => q !== p && q.id === this.siegeTargets.get(p.id));
    const eager = act.filter(goal);
    const people = eager.filter((p) => !p.bot);
    const a = this.rng.pick(people.length ? people : eager.length ? eager : act);
    const d = goal(a) ?? act[(act.indexOf(a) + 1) % act.length];
    this.sieges.push({ a: a.id, d: d.id, k: 'first', win: null });
    this.startSiegeIntro();
  }

  /** Кто в нынешней осаде: штурмующий и защитник. */
  private besiegers(): Player[] {
    const s = this.sieges[this.siegeIdx];
    return s ? [s.a, s.d].flatMap((id) => this.players.get(id) ?? []) : [];
  }

  private upcoming(): SiegePair | null {
    return nextSiege(this.sieges, this.active().map((p) => p.id));
  }

  /** После осады к её участникам приходит торговец с новым товаром. */
  private enterSiegeShop() {
    // Бойцы уходят с поля, стены и башни стоят
    for (const n of [...this.minions.values()]) if (n.speed > 0) this.minions.delete(n.id);
    this.shop = this.rollShop();
    const two = this.besiegers();
    for (const p of this.players.values()) {
      p.ready = false;
      p.alive = true;
      p.respawn = 0;
      p.spectator = !two.includes(p);
      this.clearStatus(p);
      p.stats = computeStats(p.cls, p.equip, p.town);
      p.hp = p.stats.maxHp;
      p.ai.tavernT = 2 + Math.random() * 4;
    }
    this.setPhase('siege_shop', TAVERN_TIME);
  }

  /** Лавка закрыта — следующая осада турнира; сыграны все — итоги. */
  private nextRoundOfSieges() {
    this.shop = [];
    const n = this.upcoming();
    if (!n) return this.finishCup();
    this.sieges.push({ ...n, win: null });
    this.siegeIdx = this.sieges.length - 1;
    this.startSiegeIntro();
  }

  private finishCup() {
    this.endGame(true);
    const best = this.players.get(this.result?.places?.[0] ?? '');
    if (best) this.msg('m.siegeChampion', { name: best.name }, 'gold');
  }

  private startSiegeIntro() {
    const s = this.sieges[this.siegeIdx];
    const [att, def] = this.besiegers();
    const t = def.town;
    this.world = generateSiegeMap(this.seed, t.walls, t.towers, t.trebuchet);
    this.wipeField();
    this.siegeCap = 0;
    for (const p of this.players.values()) {
      if (p.id === s.a) this.resetHero(p, SIEGE_CAMP.x, SIEGE_CAMP.z - 2, Math.PI);
      else if (p.id === s.d) this.resetHero(p, PLAZA.x, PLAZA.z - 1, 0);
      else {
        this.resetHero(p, 0, SIEGE_CAMP.z + 4, Math.PI);
        p.spectator = true;
      }
    }
    // Сооружения защитника: ворота, башни лучников на стене, требушеты во дворе
    const wm = wallMult(t.walls);
    if (t.walls > 0) this.spawnUnit(def, 'gate', 'd', GATE_POS.x, GATE_POS.z, wm);
    for (let i = 0; i < Math.min(t.towers, TOWER_ANGLES.length); i++) this.spawnUnit(def, 'tower', 'd', WALL_C.x + Math.cos(TOWER_ANGLES[i]) * WALL_R, WALL_C.z + Math.sin(TOWER_ANGLES[i]) * WALL_R, wm);
    for (let i = 0; i < trebCount(t.trebuchet); i++) this.spawnUnit(def, 'treb', 'd', TREB_SPOTS[i].x, TREB_SPOTS[i].z, 1);
    // Войска: защитники — кольцом у площади, штурмующие — строем перед воротами
    const place = (p: Player, side: 'a' | 'd') => {
      let k = 0;
      for (const { kind, n } of armyOf(p.town)) {
        for (let i = 0; i < n; i++, k++) {
          if (side === 'd') {
            const a = k * 2.4;
            const r = kind === 'catapult' ? 8.5 : 5 + (k % 3) * 1.2;
            this.spawnUnit(p, kind, side, PLAZA.x + Math.cos(a) * r, PLAZA.z - 2 + Math.sin(a) * r * 0.7, 1);
          } else {
            const row = kind === 'knight' ? 0 : kind === 'spearman' ? 1 : kind === 'bowman' ? 2 : 3;
            const col = i - (n - 1) / 2;
            // Катапульты шире пехоты: стоят свободнее, чтобы не задевать друг друга колёсами
            const gap = kind === 'catapult' ? 3.2 : 1.6;
            this.spawnUnit(p, kind, side, SIEGE_CAMP.x + col * gap, SIEGE_CAMP.z - 5 + row * 2 + (kind === 'catapult' ? 0.5 : 0), 1);
          }
        }
      }
    };
    place(def, 'd');
    place(att, 'a');
    this.reinforceT = REINFORCE_T;
    this.msg('m.siege', { a: att.name, d: def.name }, 'info');
    this.setPhase('siege_intro', SIEGE_INTRO);
  }

  private spawnUnit(owner: Player, kind: UnitKind, side: 'a' | 'd', x: number, z: number, hpMult: number): Minion {
    const d = UNITS[kind];
    const hp = Math.round(d.hp * hpMult);
    const n: Minion = {
      id: this.nextId++,
      kind,
      owner: owner.id,
      x,
      z,
      rot: side === 'a' ? Math.PI : 0,
      hp,
      maxHp: hp,
      armor: d.armor,
      speed: d.speed,
      radius: d.radius,
      life: 9999,
      atkCd: 0.5 + this.rng.range(0, d.cd),
      pulse: 0,
      retarget: 0,
      target: null,
      u: { kind, side, home: { x, z } },
    };
    this.minions.set(n.id, n);
    return n;
  }

  /** Враги стороны осады: герой и все отряды и сооружения противника (живы ли сами хозяева — неважно). */
  siegeEnemies(pid: string): Target[] {
    const out: Target[] = [];
    const s = this.sieges[this.siegeIdx];
    if (!s || this.phase !== 'siege') return out;
    const enemy = pid === s.a ? s.d : pid === s.d ? s.a : null;
    if (!enemy) return out;
    const o = this.players.get(enemy);
    if (o && o.alive && !o.spectator) out.push({ kind: 'p', p: o, x: o.x, z: o.z, rad: PLAYER_RADIUS });
    for (const n of this.minions.values()) if (n.owner === enemy && n.kind !== 'totem') out.push({ kind: 'n', n, x: n.x, z: n.z, rad: n.radius });
    return out;
  }

  /** Удар отряда, башни или камня: урон без силы героя, броня цели учитывается. */
  private unitStrike(t: Target, v: number) {
    if (t.kind === 'p') this.damagePlayer(t.p, v, false, null);
    else if (t.kind === 'n') this.damageMinion(t.n, v, false);
    else this.damageMob(t.m, v, false, null);
  }

  /**
   * Поведение отряда или сооружения в осаде. Цели выбираются с оценкой: катапульты — по укреплениям, копейщики —
   * по рыцарям, рыцари — по стрелкам и катапультам, добивают раненых, на одну цель лезут не толпой. Стрелки бьют
   * только по открытой линии огня и отходят от рукопашных. Штурмующие идут строем: передние ждут отставших,
   * стрелки держатся за пехотой. Через стену не ломятся: пока ворота целы — цели по ту сторону стены не для
   * рукопашных; ворота пали — путь к цели лежит через проём. Рыцарь с разгона бьёт сильнее.
   */
  private updateUnit(n: Minion, dt: number) {
    const u = n.u!;
    const def = UNITS[u.kind];
    n.atkCd -= dt;
    n.retarget -= dt;
    if (this.phase !== 'siege') return;
    const enemies = this.siegeEnemies(n.owner);
    const build = (t: Target) => t.kind === 'n' && !!t.n.u && STRUCTURES.includes(t.n.u.kind);
    const gap = (t: Target) => Math.hypot(t.x - n.x, t.z - n.z) - t.rad - n.radius;
    const ranged = def.range > 3;
    const gateUp = [...this.minions.values()].some((m) => m.u?.kind === 'gate');
    const inside = (x: number, z: number) => Math.hypot(x - WALL_C.x, z - WALL_C.z) < WALL_R;
    const meIn = inside(n.x, n.z);
    const tc = this.unitTgtCount;
    // Осаду решает площадь: после пролома штурмующие рвутся на неё, защитники — сбросить с неё чужих
    const plaza = (x: number, z: number) => Math.hypot(x - PLAZA.x, z - PLAZA.z) - PLAZA.r;
    const alarm = this.siegeCap > 0 || this.plazaFoes.has(n.owner);
    const storm = u.side === 'a' && !gateUp;
    const held = storm && plaza(n.x, n.z) < 0.6;
    let tgt: Target | undefined = n.target !== null ? enemies.find((t) => this.targetId(t) === n.target) : undefined;
    if (!tgt || n.retarget <= 0) {
      n.retarget = 0.35 + (n.id % 5) * 0.03;
      tgt = undefined;
      let bs = Infinity;
      const aggro = n.speed === 0 ? def.range : u.kind === 'catapult' ? def.range + 2 : u.side === 'd' ? 12 : ranged ? def.range + 1 : 10;
      for (const t of enemies) {
        const g = gap(t);
        if (g > aggro) continue;
        if (def.minRange && g < def.minRange) continue;
        const isB = build(t);
        // По укреплениям бьют катапульты; рукопашные — по воротам и по башне, если стоят вплотную; стрелки —
        // только по воротам, когда живых целей нет
        if (isB && u.kind !== 'catapult' && n.speed > 0) {
          const bk = t.kind === 'n' ? t.n.u?.kind : undefined;
          if (bk !== 'gate' && (ranged || g > 1.5)) continue;
        }
        // Через целые ворота и стену рукопашным не дотянуться
        if (n.speed > 0 && !isB && gateUp && !ranged && inside(t.x, t.z) !== meIn) continue;
        // Стрелок — только по открытой линии огня (укрепления сами стоят на стене)
        if (ranged && !isB && u.kind !== 'catapult' && shotBlocked(n.x, n.z, t.x, t.z, 0.15, this.obstacles)) continue;
        let sc = g;
        if (!isB && u.kind !== 'catapult' && n.speed > 0) {
          const pd = plaza(t.x, t.z);
          // Встали на площадь — за врагами с неё не бегаем: бьём тех, кто на ней или вплотную
          if (held && !ranged && pd > 1.6 && g > def.range + 0.4) continue;
          if (storm) sc += pd < 0.6 ? -4 : Math.min(8, Math.max(0, pd)) * 0.6;
          else if (u.side === 'd' && alarm) sc += pd < 0.8 ? -6 : 2;
        }
        const tk = t.kind === 'n' ? t.n.u?.kind : t.kind === 'p' ? 'hero' : undefined;
        if (u.kind === 'catapult') sc += isB ? -8 : 6;
        else if (isB) sc += tk === 'gate' ? (ranged ? 7 : 1.5) : ranged ? 6 : 4;
        if (u.kind === 'spearman' && tk === 'knight') sc -= 2.5;
        if (u.kind === 'knight' && (tk === 'bowman' || tk === 'catapult')) sc -= 2.5;
        if (u.kind === 'bowman' && (tk === 'bowman' || tk === 'hero')) sc -= 1.5;
        // Добить раненого
        if (t.kind === 'n' && !isB) sc -= (1 - t.n.hp / t.n.maxHp) * 2.5;
        else if (t.kind === 'p') sc -= (1 - t.p.hp / t.p.stats.maxHp) * 2.5;
        // На одну цель не толпой: рукопашных вокруг одной цели — не больше трёх
        const busy = (tc.get(n.owner + '|' + this.targetId(t)) ?? 0) - (n.target === this.targetId(t) ? 1 : 0);
        if (!ranged && !isB) sc += Math.max(0, busy - 2) * 1.6;
        else if (!ranged && tk === 'gate') sc += busy * 0.15;
        if (sc < bs) {
          bs = sc;
          tgt = t;
        }
      }
      n.target = tgt ? this.targetId(tgt) : null;
    }
    if (n.speed === 0) {
      // Башня или требушет: стреляет по ближайшему в досягаемости
      if (tgt && n.atkCd <= 0) this.unitAttack(n, tgt, def);
      return;
    }
    // Путь через стену — только через проём ворот (пока они целы, к цели по ту сторону не пройти)
    const route = (gx: number, gz: number): { x: number; z: number } => {
      if (inside(gx, gz) === meIn || Math.hypot(n.x - GATE_POS.x, n.z - GATE_POS.z) < 2.2) return { x: gx, z: gz };
      return { x: GATE_POS.x, z: GATE_POS.z + (meIn ? -0.5 : 0.5) };
    };
    let goal: { x: number; z: number } | null = null;
    let pace = 1;
    if (tgt) {
      const g = gap(tgt);
      n.rot = Math.atan2(tgt.x - n.x, tgt.z - n.z);
      // Стрелок отходит от рукопашного врага, если тот вплотную
      let threat: Target | undefined;
      if (ranged) for (const e of enemies) if (!build(e) && (e.kind === 'p' || (e.kind === 'n' && e.n.u && UNITS[e.n.u.kind].range < 3)) && gap(e) < 2.2) threat = e;
      if (threat && u.kind === 'bowman') {
        const dx = n.x - threat.x;
        const dz = n.z - threat.z;
        const l = Math.hypot(dx, dz) || 1;
        goal = { x: n.x + (dx / l) * 3, z: n.z + (dz / l) * 3 };
        if (n.atkCd <= 0 && g <= def.range) this.unitAttack(n, tgt, def);
      } else if (u.side === 'd' && Math.hypot(n.x - u.home.x, n.z - u.home.z) > 14 && g > def.range && !alarm) goal = u.home;
      else if (g > def.range * (ranged ? 0.92 : 1)) {
        // К воротам и башне рукопашные встают вдоль, а не все в одну точку
        if (build(tgt) && !ranged) goal = route(tgt.x + ((n.id % 5) - 2) * 0.8, tgt.z + Math.sign(n.z - tgt.z || 1) * tgt.rad * 0.5);
        else goal = route(tgt.x, tgt.z);
        // Рыцарь разгоняется, пока скачет к цели
        if (u.kind === 'knight') {
          n.pulse = Math.min(8, n.pulse + n.speed * dt);
          if (n.pulse > 2.5) pace = 1.25;
        }
      } else {
        if (n.atkCd <= 0) this.unitAttack(n, tgt, def);
        // Катапульта после пролома стреляет на ходу: её место тоже на площади
        if (storm && u.kind === 'catapult' && !held) goal = route(PLAZA.x, PLAZA.z);
      }
    } else if (u.side === 'a') {
      // Штурм: к воротам, а за ними — на площадь; катапульты встают на расстоянии выстрела
      const gate = [...this.minions.values()].find((m) => m.owner !== n.owner && m.u?.kind === 'gate');
      if (gate) goal = u.kind === 'catapult' && Math.hypot(gate.x - n.x, gate.z - n.z) < def.range - 1 ? null : { x: gate.x + ((n.id % 5) - 2) * 0.9, z: gate.z + 1.5 };
      else if (u.kind === 'catapult') goal = held ? null : route(PLAZA.x, PLAZA.z);
      else {
        // На площади каждый на своём месте по кругу, а не все в одной точке
        const a = n.id * 2.4;
        const r = held ? 1.1 + (n.id % 3) * 0.75 : 0.8;
        goal = route(PLAZA.x + Math.cos(a) * r, PLAZA.z + Math.sin(a) * r);
      }
      // Строй: передние ждут отставших, стрелки и катапульты держатся позади пехоты
      const f = this.siegeFront.get(n.owner);
      if (goal && f && !held) {
        const prog = this.assaultLeft(n, gate);
        const want = u.kind === 'bowman' ? f + (storm ? 3 : 5) : u.kind === 'catapult' ? f + 7 : f - 1;
        if (prog < want - 1.5) pace = prog < want - 3.5 ? 0 : 0.35;
      }
      if (u.kind !== 'knight') n.pulse = 0;
    } else {
      // Защитники: ворота трещат или пали — рукопашные встают за проёмом, стрелки держат площадь
      const gate = [...this.minions.values()].find((m) => m.owner === n.owner && m.u?.kind === 'gate');
      const breach = !gate || gate.hp < gate.maxHp * 0.5;
      const slot = (n.id % 5) - 2;
      const pa = n.id * 2.4;
      const post = alarm && u.kind !== 'catapult' ? { x: PLAZA.x + Math.cos(pa) * 1.8, z: PLAZA.z + Math.sin(pa) * 1.8 } : breach && !ranged && u.kind !== 'catapult' ? { x: GATE_POS.x + slot * 1.3, z: GATE_POS.z - 3.2 - Math.abs(slot) * 0.4 } : u.home;
      if (Math.hypot(n.x - post.x, n.z - post.z) > 1.2) goal = post;
      n.pulse = 0;
    }
    if (goal && pace > 0) {
      let mx = goal.x - n.x;
      let mz = goal.z - n.z;
      const l0 = Math.hypot(mx, mz);
      if (l0 > 0.05) {
        mx /= l0;
        mz /= l0;
        if (!tgt || !ranged) n.rot = Math.atan2(mx, mz);
        // Обход препятствий, как у мобов
        for (const o of obstaclesNear(this.obstacles, n.x, n.z)) {
          if (o.kind === 'gate' && tgt === undefined) continue;
          const ox = o.x - n.x;
          const oz = o.z - n.z;
          const along = ox * mx + oz * mz;
          if (along <= 0 || along > 2.2 + o.r) continue;
          const lat = ox * mz - oz * mx;
          const clear = o.r + n.radius + 0.25;
          if (Math.abs(lat) < clear) {
            const side = lat > 0 ? -1 : 1;
            const w = (1 - Math.abs(lat) / clear) * 1.4;
            mx += mz * side * w;
            mz += -mx * side * w;
          }
        }
        const l = Math.hypot(mx, mz) || 1;
        const st = Math.min(l0, n.speed * pace * dt);
        n.x += (mx / l) * st;
        n.z += (mz / l) * st;
      }
    }
    // Не стоим друг в друге
    for (const m of this.minions.values()) {
      if (m === n || !m.u || m.speed === 0) continue;
      const dx = n.x - m.x;
      const dz = n.z - m.z;
      const min = n.radius + m.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        n.x += (dx / d) * (min - d) * 0.5;
        n.z += (dz / d) * (min - d) * 0.5;
      }
    }
    const pos = { x: n.x, z: n.z };
    resolveCollision(pos, n.radius, this.obstacles, this.bound);
    n.x = pos.x;
    n.z = pos.z;
  }

  /** Сколько штурмующему отряду идти до цели штурма: до ворот, пока они целы, иначе через проём до площади. */
  private assaultLeft(n: Minion, gate: Minion | undefined): number {
    if (gate) return Math.hypot(gate.x - n.x, gate.z + 1.5 - n.z);
    if (Math.hypot(n.x - WALL_C.x, n.z - WALL_C.z) < WALL_R) return Math.hypot(PLAZA.x - n.x, PLAZA.z - n.z);
    return Math.hypot(GATE_POS.x - n.x, GATE_POS.z - n.z) + Math.hypot(PLAZA.x - GATE_POS.x, PLAZA.z - GATE_POS.z);
  }

  /** Перед ходом отрядов: сколько своих бьёт каждую цель и где «фронт» штурма (среднее расстояние пехоты до цели). */
  private prepUnits() {
    this.unitTgtCount.clear();
    // Чьи враги сейчас стоят на площади (хозяину и его отрядам пора их сбросить)
    this.plazaFoes.clear();
    const sg = this.sieges[this.siegeIdx];
    const on = (o: { x: number; z: number }) => Math.hypot(o.x - PLAZA.x, o.z - PLAZA.z) < PLAZA.r + 0.6;
    if (sg) {
      const a = this.players.get(sg.a);
      if (a?.alive && on(a)) this.plazaFoes.add(sg.d);
      else for (const m of this.minions.values()) if (m.owner === sg.a && m.u && m.speed > 0 && on(m)) {
        this.plazaFoes.add(sg.d);
        break;
      }
    }
    this.siegeFront.clear();
    const acc = new Map<string, [number, number]>();
    for (const m of this.minions.values()) {
      if (!m.u || m.speed === 0) continue;
      if (m.target !== null) {
        const key = m.owner + '|' + m.target;
        this.unitTgtCount.set(key, (this.unitTgtCount.get(key) ?? 0) + 1);
      }
      if (m.u.side !== 'a' || m.u.kind === 'bowman' || m.u.kind === 'catapult') continue;
      const gate = [...this.minions.values()].find((g) => g.owner !== m.owner && g.u?.kind === 'gate');
      const a = acc.get(m.owner) ?? [0, 0];
      a[0] += this.assaultLeft(m, gate);
      a[1]++;
      acc.set(m.owner, a);
    }
    for (const [o, [sum, k]] of acc) this.siegeFront.set(o, sum / k);
  }

  private unitAttack(n: Minion, t: Target, def: (typeof UNITS)[UnitKind]) {
    n.atkCd = def.cd * this.rng.range(0.9, 1.1);
    n.rot = Math.atan2(t.x - n.x, t.z - n.z);
    this.events.push({ e: 'natk', id: n.id });
    let v = def.dmg * this.rng.range(0.9, 1.1);
    if (def.vsKnight && t.kind === 'n' && t.n.u?.kind === 'knight') v *= def.vsKnight;
    // Рыцарь с разгона: первый удар сильнее
    if (n.u?.kind === 'knight' && n.pulse > 3) {
      v *= 1.6;
      this.events.push({ e: 'fx', k: 'lance', x: r2(t.x), z: r2(t.z), rot: r2(n.rot) });
    }
    if (n.u?.kind === 'knight') n.pulse = 0;
    if (def.aoe) {
      // Камень летит по дуге: место падения видно заранее
      const d = Math.hypot(t.x - n.x, t.z - n.z);
      const zn = this.addZone('boulder', n.owner, t.x + this.rng.range(-0.8, 0.8), t.z + this.rng.range(-0.8, 0.8), def.aoe, 0, 0.6 + d / 14, v);
      zn.a = def.vsBuild ?? 1;
      return;
    }
    if (def.range > 3) {
      const dx = t.x - n.x;
      const dz = t.z - n.z;
      const l = Math.hypot(dx, dz) || 1;
      const sp = 24;
      const pr: Proj = { id: this.nextId++, kind: 'arrow', owner: n.owner, team: 'p', x: n.x + (dx / l) * (n.radius + 0.3), z: n.z + (dz / l) * (n.radius + 0.3), vx: (dx / l) * sp, vz: (dz / l) * sp, life: (def.range + 3) / sp, dmg: v, crit: false, r: 0.3, explodeR: 0, hit: new Set(), unit: true };
      this.projs.set(pr.id, pr);
      return;
    }
    this.unitStrike(t, v);
  }

  /** Павшие отряды штурмующих возвращаются из лагеря перед воротами. */
  private reinforce() {
    this.reinforceT = REINFORCE_T;
    const s = this.sieges[this.siegeIdx];
    const att = s && this.players.get(s.a);
    if (!att) return;
    let k = 0;
    for (const { kind, n } of armyOf(att.town)) {
      const alive = [...this.minions.values()].filter((m) => m.owner === att.id && m.u?.kind === kind).length;
      // Возвращается половина павших
      for (let i = alive; i < alive + Math.ceil((n - alive) / 2); i++, k++) this.spawnUnit(att, kind, 'a', SIEGE_CAMP.x + ((k % 7) - 3) * 1.5, SIEGE_CAMP.z + 2 + Math.floor(k / 7) * 1.6, 1);
    }
    if (k > 0) this.msg('m.reinforce', { name: att.name, n: k }, 'info');
  }

  /** Площадь: штурмующие стоят на ней без защитников — флаг переходит к ним; защитники отбивают обратно. */
  private updateCapture(dt: number) {
    const s = this.sieges[this.siegeIdx];
    if (!s) return;
    const inside = (x: number, z: number) => Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.r + 0.6;
    let att = 0;
    let def = 0;
    for (const p of this.players.values()) {
      if (!p.alive || p.spectator || !inside(p.x, p.z)) continue;
      if (p.id === s.a) att += 2;
      else if (p.id === s.d) def++;
    }
    for (const n of this.minions.values()) {
      if (!n.u || n.speed === 0 || !inside(n.x, n.z)) continue;
      if (n.owner === s.a) att++;
      else if (n.owner === s.d) def++;
    }
    if (att > 0 && def === 0) this.siegeCap = Math.min(1, this.siegeCap + dt * (0.04 + 0.015 * Math.min(att, 8)));
    else if (def > 0 && att === 0) this.siegeCap = Math.max(0, this.siegeCap - dt * 0.12);
    if (this.siegeCap >= 1) this.endSiege(true);
  }

  private endSiege(win: boolean) {
    const s = this.sieges[this.siegeIdx];
    if (!s || this.phase !== 'siege') return;
    s.win = win;
    const a = this.players.get(s.a);
    const d = this.players.get(s.d);
    this.msg(win ? 'm.siegeWin' : 'm.siegeHeld', { a: a?.name ?? '', d: d?.name ?? '' }, win ? 'good' : 'info');
    this.events.push({ e: 'siege', a: s.a, d: s.d, k: s.k, win });
    // Победителю осады — 1500, проигравшему — 750 (банк поселения тут ни при чём)
    for (const p of this.besiegers()) {
      const good = p.id === siegeWinner(s);
      const v = good ? SIEGE_GOLD.win : SIEGE_GOLD.lose;
      p.gold += v;
      this.events.push({ e: 'gold', pid: p.id, v, x: p.x, z: p.z, why: good ? 'why.siegeWin' : 'why.siegeLose' });
    }
    this.projs.clear();
    this.zones.clear();
    this.setPhase('siege_end', SIEGE_END);
  }

  // ------------------------------------------------------------------ таверна

  buy(p: Player, id: string) {
    if (this.phase !== 'tavern' && !this.atMerchant(p)) return;
    const idx = this.shop.findIndex((i) => i.id === id);
    if (idx < 0) return;
    const it = this.shop[idx];
    if (it.cls && it.cls !== p.cls) return;
    const old = p.equip[it.slot];
    const refund = old ? sellValue(old, p.cls) : 0;
    if (p.gold + refund < it.price) return;
    p.gold += refund - it.price;
    p.equip[it.slot] = it;
    this.shop.splice(idx, 1);
    const oldMax = p.stats.maxHp;
    p.stats = computeStats(p.cls, p.equip, p.town);
    // У торговца в мире покупка не лечит — только прибавка к запасу здоровья
    p.hp = this.phase === 'world' ? Math.max(1, Math.min(p.stats.maxHp, p.hp + p.stats.maxHp - oldMax)) : p.stats.maxHp;
    this.events.push({ e: 'buy', pid: p.id, name: it.name, tpl: it.tpl, rarity: it.rarity });
    this.dirty = true;
  }

  // ------------------------------------------------------------------ поселение

  upgrade(p: Player, b: BuildingId) {
    if (!BUILDINGS.includes(b)) return;
    if (this.phase !== 'town' && this.phase !== 'siege_prep' && !(this.phase === 'world' && this.atOwnPlaza(p))) return;
    const lvl = p.town[b];
    const cost = upgradeCost(b, lvl);
    if (cost === null || p.gold < cost) return;
    p.gold -= cost;
    p.town[b] = lvl + 1;
    const oldMax = p.stats.maxHp;
    p.stats = computeStats(p.cls, p.equip, p.town);
    // В открытом мире улучшение не лечит — только прибавка к запасу здоровья
    p.hp = this.phase === 'world' ? Math.min(p.stats.maxHp, p.hp + Math.max(0, p.stats.maxHp - oldMax)) : p.stats.maxHp;
    this.events.push({ e: 'upgrade', pid: p.id, b, lvl: lvl + 1 });
    this.dirty = true;
  }

  /** Открытый мир: герой стоит на площади своего города — там можно улучшать поселение. */
  atOwnPlaza(p: Player): boolean {
    if (!p.alive || p.spectator) return false;
    const c = cityPlaza(this.world, [...this.players.values()].indexOf(p));
    return !!c && Math.hypot(p.x - c.x, p.z - c.z) <= PLAZA.r + 0.6;
  }

  // ------------------------------------------------------------------ главный цикл

  get obstacles(): readonly Obstacle[] {
    return isArenaPhase(this.phase) ? ARENA_OBSTACLES : this.world.obstacles;
  }
  get bound(): number {
    return isArenaPhase(this.phase) ? ARENA_RADIUS : this.world.radius;
  }

  update(dt: number) {
    this.tick++;
    // На паузе ничего не движется: таймеры, мобы, снаряды, боты и перезарядки стоят
    if (this.paused) return;
    this.time += dt;
    if (this.timer > 0) this.timer = Math.max(0, this.timer - dt);

    for (const p of this.players.values()) if (p.bot) updateBot(this, p, dt);

    switch (this.phase) {
      case 'intro':
        if (this.timer <= 0) {
          if (this.isPvpRound()) {
            this.setupDuels();
            if (this.duels.length === 0) {
              this.msg('m.noPvp', null, 'info');
              this.finishRound();
            } else this.startDuelIntro();
          } else this.startBattle();
        }
        break;
      case 'battle':
        this.updateSpawner(dt);
        if (this.spawnQueue.length === 0 && this.mobs.size === 0) this.finishRound();
        break;
      case 'clear':
        if (this.timer <= 0) {
          if (this.round >= MAX_ROUNDS) this.enterTavern();
          else this.enterPerks();
        }
        break;
      case 'perk':
        if (this.timer <= 0) {
          // Не успел выбрать — берём за него первую и даём её показать
          const idle = this.active().filter((p) => !p.picked && p.offer.length);
          if (idle.length) {
            for (const p of idle) this.takePerk(p, p.offer[0]);
            this.timer = Math.max(this.timer, this.pickRest());
            break;
          }
          for (const p of this.players.values()) {
            if (!p.picked && p.offer.length) this.applyPerk(p, p.offer[0]);
            p.offer = [];
            p.picked = '';
          }
          this.enterTavern();
        }
        break;
      case 'tavern': {
        const act = this.active();
        if (this.timer <= 0 || (act.length > 0 && act.every((p) => p.ready))) this.enterTown();
        break;
      }
      case 'town': {
        const act = this.active();
        // Проверка эндгейма: ботов с 20 000 золота не ждём — хватит «Готов» от людей
        const wait = this.testEndgame && act.some((p) => !p.bot) ? act.filter((p) => !p.bot) : act;
        if (this.timer <= 0 || (wait.length > 0 && wait.every((p) => p.ready))) {
          // Проверка эндгейма: после поселения — сразу открытый мир
          if (this.round >= MAX_ROUNDS) this.enterWorld();
          else {
            this.round++;
            this.beginRound();
          }
        }
        break;
      }
      case 'world':
        this.updateCamps(dt);
        // Последнее обновление лавки — перед самыми осадами
        if (this.shopT > 0 && (this.shopT -= dt) <= 0) {
          this.shopT = 0;
          this.shop = this.rollShop();
          this.dirty = true;
          this.msg('m.restock', null, 'good');
        }
        if (this.timer <= 0) this.enterSiegePrep();
        break;
      case 'siege_prep': {
        const act = this.active();
        if (this.timer <= 0 || (act.length > 0 && act.every((p) => p.ready))) this.startSieges();
        break;
      }
      case 'siege_intro':
        if (this.timer <= 0) this.setPhase('siege', this.siegeTime);
        break;
      case 'siege':
        this.updateCapture(dt);
        this.reinforceT -= dt;
        if (this.reinforceT <= 0) this.reinforce();
        if (this.phase === 'siege' && this.timer <= 0) this.endSiege(false);
        break;
      case 'siege_end':
        if (this.timer <= 0) {
          if (this.upcoming()) this.enterSiegeShop();
          else this.finishCup();
        }
        break;
      case 'siege_shop': {
        // Ждём обоих участников; выбывшего — нет: ему дальше не играть
        const out = siegeOut(this.sieges, this.active().map((p) => p.id));
        const wait = this.besiegers().filter((p) => (p.bot || p.connected) && p.id !== out);
        if (this.timer <= 0 || wait.every((p) => p.ready)) this.nextRoundOfSieges();
        break;
      }
      case 'duel_intro':
        if (this.timer <= 0) this.setPhase('duel', DUEL_TIME);
        break;
      case 'duel': {
        const [a, b] = this.duels[this.duelIdx];
        const pa = this.players.get(a)!;
        const pb = this.players.get(b)!;
        if (!pa.connected && !pa.bot) this.endDuel(b);
        else if (!pb.connected && !pb.bot) this.endDuel(a);
        else if (this.timer <= 0) {
          const fa = pa.hp / pa.stats.maxHp;
          const fb = pb.hp / pb.stats.maxHp;
          this.endDuel(Math.abs(fa - fb) < 0.01 ? null : fa > fb ? a : b);
        }
        break;
      }
      case 'duel_end':
        if (this.timer <= 0) {
          this.duelIdx++;
          if (this.duelIdx < this.duels.length) this.startDuelIntro();
          else {
            this.placeAtCamp();
            this.finishRound();
          }
        }
        break;
    }

    if (canMovePhase(this.phase) || isCombatPhase(this.phase)) {
      // Отложенные удары: новые, поставленные по ходу, ждут своего срока
      if (this.queue.length) {
        const due = this.queue.filter((q) => (q.t -= dt) <= 0);
        if (due.length) {
          this.queue = this.queue.filter((q) => q.t > 0);
          for (const q of due) q.f();
        }
      }
      updateDots(this, dt);
      this.updatePlayers(dt);
      this.updateMinions(dt);
      this.updateMobs(dt);
      this.updateProjectiles(dt);
      this.updateZones(dt);
    }

    if (this.phase === 'battle') {
      const act = this.active();
      if (act.length > 0 && act.every((p) => !p.alive)) this.endGame(false);
    }
  }

  // ------------------------------------------------------------------ спавн

  private updateSpawner(dt: number) {
    this.spawnT -= dt;
    if (this.spawnT > 0 || this.spawnQueue.length === 0) return;
    const maxAlive = 10 + this.round * 2 + this.active().length * 2;
    if (this.mobs.size >= maxAlive) {
      this.spawnT = 0.5;
      return;
    }
    const sp = this.rng.pick(this.world.spawns);
    const n = Math.min(this.spawnQueue.length, this.rng.int(2, 3 + Math.floor(this.round / 4)));
    for (let i = 0; i < n && this.spawnQueue.length; i++) {
      const kind = this.spawnQueue.shift()!;
      this.spawnMob(kind, sp.x + this.rng.range(-1.6, 1.6), sp.z + this.rng.range(-1.6, 1.6));
      // Босс выходит один (близнецы — вдвоём)
      if (MOBS[kind].boss && this.spawnQueue[0] !== 'dusk') break;
    }
    this.spawnT = Math.max(0.8, 2.6 - this.round * 0.08);
  }

  spawnMob(kind: MobKind, x: number, z: number): Mob {
    const def = MOBS[kind];
    const sc = mobScale(this.round);
    const share = def.diff ?? 1;
    const full = DIFFICULTY[this.difficulty];
    const df = { hp: 1 + (full.hp - 1) * share, dmg: 1 + (full.dmg - 1) * share };
    const pf = 0.6 + 0.4 * (this.active().length / 3);
    const hp = Math.round(def.hp * sc.hp * df.hp * (def.boss ? pf : 1));
    const m: Mob = {
      id: this.nextId++,
      kind,
      x,
      z,
      rot: Math.atan2(-x, -z),
      hp,
      maxHp: hp,
      dmg: def.dmg * sc.dmg * df.dmg,
      speed: def.speed * this.rng.range(0.92, 1.08),
      radius: def.radius,
      // Добыча с мобов и боссов: 75% от исходной, затем +25% и +35% (≈127%); округляем при выдаче
      gold: def.gold * sc.gold * GOLD_DROP,
      target: null,
      retarget: 0,
      atkCd: 0.5,
      windup: -1,
      spawnT: 0.9,
      stunT: 0,
      frozenT: 0,
      slowT: 0,
      slowAmt: 0,
      tauntT: 0,
      tauntBy: null,
      burnT: 0,
      slamCd: 4,
      throwCd: 3 + this.rng.next() * 4,
      throwT: -1,
      throwDx: 0,
      throwDz: 1,
      throwDist: 0,
      hammer: 0,
      lastHit: null,
      skill: null,
      dcd: { breath: 5, lob: 3, sweep: 4, roar: 18, step: 0 },
      act: null,
      bcd: BOSS_CD[kind] ? { ...BOSS_CD[kind] } : {},
      away: false,
      downT: 0,
      hatchT: BOSS.eggs.hatch,
      risen: false,
      ccT: 0,
      bleedT: 0,
      poisonT: 0,
      vulnT: 0,
      vulnAmt: 0,
      markT: 0,
      markBy: null,
      frozenBy: null,
      burnBy: null,
      stunBy: null,
      slowBy: null,
      bleedBy: null,
      acidT: 0,
      acidBy: null,
      comboT: 0,
    };
    this.mobs.set(m.id, m);
    if (kind !== 'egg' && kind !== 'spiderling') this.events.push({ e: 'fx', k: def.boss ? 'bossspawn' : 'spawn', x, z });
    if (kind === 'dragon') {
      this.msg('m.dragonAwake', null, 'bad');
      this.events.push({ e: 'fx', k: 'droar', x: r2(x), z: r2(z), id: m.id });
    } else if (def.boss && kind !== 'dusk') this.msg(kind === 'dawn' ? 'm.twinsAppear' : 'm.bossAppears', { mob: kind }, 'bad');
    return m;
  }

  // ------------------------------------------------------------------ события

  /** Сообщение всем: ключ перевода и параметры, текст собирает клиент на своём языке. */
  msg(k: string, p: Record<string, string | number> | null = null, kind: 'info' | 'good' | 'bad' | 'gold' = 'info') {
    this.events.push(p ? { e: 'msg', k, p, kind } : { e: 'msg', k, kind });
  }

  // ------------------------------------------------------------------ цели и урон

  targetsFor(p: Player): Target[] {
    const out: Target[] = [];
    if (this.phase === 'battle' || this.phase === 'clear' || this.phase === 'intro' || this.phase === 'world') {
      for (const m of this.mobs.values()) if (m.spawnT <= 0 && !m.away && m.downT <= 0) out.push({ kind: 'm', m, x: m.x, z: m.z, rad: m.radius });
    } else if (this.phase === 'siege') {
      return this.siegeEnemies(p.id);
    } else if (this.phase === 'duel') {
      const [a, b] = this.duels[this.duelIdx];
      const o = this.players.get(p.id === a ? b : p.id === b ? a : '');
      if (o && o.alive) {
        out.push({ kind: 'p', p: o, x: o.x, z: o.z, rad: PLAYER_RADIUS });
        // Помощники соперника тоже враги (кроме тотема)
        for (const n of this.minions.values()) if (n.owner === o.id && n.kind !== 'totem') out.push({ kind: 'n', n, x: n.x, z: n.z, rad: n.radius });
      }
    }
    return out;
  }

  targetId(t: Target): number | string {
    return t.kind === 'm' ? t.m.id : t.kind === 'p' ? t.p.id : `n${t.n.id}`;
  }

  nearestTarget(p: Player, maxDist: number): Target | null {
    let best: Target | null = null;
    let bd = maxDist;
    for (const t of this.targetsFor(p)) {
      // Невидимого не найти
      if (t.kind === 'p' && t.p.veilT > 0) continue;
      // В дуэли автоприцел предпочитает героя, а не его помощников
      const d = Math.hypot(t.x - p.x, t.z - p.z) - t.rad - (t.kind === 'p' ? 2.5 : 0);
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
    return best;
  }

  rollDamage(p: Player, mult: number, canCrit = true): { v: number; crit: boolean } {
    // Обычная атака считается от силы атаки, всё остальное (умения, зоны, рывки, помощники) — от силы умений
    let v = (this.basicAttack ? p.stats.damage : p.stats.skillPower * (this.minionStrike ? (this.phase === 'duel' ? MINION_POWER_DUEL : MINION_POWER) : 1)) * mult * this.rng.range(0.9, 1.1);
    if (p.warcryT > 0) v *= this.phase === 'duel' ? 1.12 : 1.3;
    else if (p.rageT > 0) v *= 1.25;
    if (p.demonT > 0) v *= 1.1 + kv(this, p, 'h_soul', 1) / 100;
    if (p.echoT > 0) v *= 1 + kv(this, p, 'g_echo', 1) / 100;
    if (p.beastT > 0) v *= this.phase === 'duel' ? 1.2 : 1.25;
    // Зов крови оборотня
    if (p.cls === 'werewolf' && p.hp < p.stats.maxHp * 0.4) v *= 1.15;
    // Берсерк злее с каждой раной; вожак духов ведёт стаю
    if (p.path === 'berserker') v *= 1 + 0.3 * (1 - Math.max(0, p.hp) / p.stats.maxHp);
    // Магнат бьёт тем больнее, чем полнее кошель
    if (p.path === 'magnate') v *= 1 + 0.15 * purseFill(this, p);
    if (this.minionStrike && p.path === 'wildcaller') v *= 1.15;
    if (p.brewT > 0) v *= 1 + BREW_MIGHT;
    if (p.ambushT > 0 && !this.minionStrike) v *= ambush(this, p);
    let crit = canCrit && this.rng.next() < p.stats.crit;
    // Тень отвечает на промах врага критическим ударом
    if (canCrit && p.riposteT > 0 && !this.minionStrike) {
      crit = true;
      p.riposteT = 0;
    }
    if (crit) v *= p.cls === 'archer' ? 2.2 : 2;
    return { v, crit };
  }

  /** Во сколько раз слабее или сильнее герой бьёт другого героя и его помощников: дуэли выровнены (data/balance.ts). */
  private versus(p: Player, o: Player | undefined, minion = false): number {
    const even = minion && o && this.phase === 'duel' ? duelEven(o.cls, o.stats) : 1;
    const gap = o && this.phase === 'duel' ? duelGap(p.cls, p.stats, o.cls, o.stats) : 1;
    return even * gap * (this.phase === 'duel' ? DUEL_DMG : 0.75) * duelPower(p.path ?? p.cls, p.cls, p.stats, o ? (o.path ?? o.cls) : null);
  }

  /** Вероятность увернуться сейчас: герой и вещи, карточка «Лёгкий шаг», дым Тени. */
  dodgeOf(p: Player): number {
    return Math.min(DODGE_TOP, p.stats.dodge + kv(this, p, 'g_nimble') / 100 + (p.mistT > 0 ? SMOKE_DODGE : 0));
  }

  /**
   * Увернулся ли герой от удара. Бросок один на весь удар: тот же враг в тот же тик второй раз не бросает — всё, что он
   * принёс (урон, холод, оглушение, яд), либо попадает, либо проходит мимо целиком. Скованный увернуться не может.
   */
  evades(o: Player, by: string | null): boolean {
    if (by && o.evBy === by && o.evAt === this.tick) return o.evOk;
    const ok = o.alive && o.stunT <= 0 && o.frozenT <= 0 && this.rng.next() < this.dodgeOf(o);
    if (by) {
      o.evBy = by;
      o.evAt = this.tick;
      o.evOk = ok;
    }
    if (ok) {
      this.events.push({ e: 'dodge', id: o.id, x: r2(o.x), z: r2(o.z), ...(by ? { by } : {}) });
      if (has(o, 'g_nimble')) o.nimT = 2;
      if (o.cls === 'umbra') o.riposteT = 4;
    }
    return ok;
  }

  /** Герой только что увернулся от удара этого врага: замедление, яд и прочее при ударе тоже проходят мимо. */
  missed(t: Target, by: string): boolean {
    return t.kind === 'p' && t.p.evOk && t.p.evBy === by && t.p.evAt === this.tick;
  }

  /** Удар Тени клинком в упор: за спиной врага он сильнее. */
  sneak(f: () => void) {
    this.stealthy = true;
    try {
      this.tagged('feral', f);
    } finally {
      this.stealthy = false;
    }
  }

  /** false — соперник увернулся или неуязвим: ни урона, ни замедления, ни оглушения. sure — рана уже нанесена (кровь, яд, огонь на теле). */
  hit(p: Player, t: Target, mult: number, fx?: { stun?: number; freeze?: number; slow?: number; slowT?: number }, pre?: { v: number; crit: boolean }, sure = false): boolean {
    if (t.kind === 'p' && !sure && (t.p.invulnT > 0 || this.evades(t.p, p.id))) return false;
    const roll = pre ?? this.rollDamage(p, mult);
    const crit = roll.crit;
    let v = roll.v;
    let dealt: number;
    const direct = p.cls === 'umbra' && (this.basicAttack || this.stealthy) && !this.minionStrike;
    if (p.cls === 'umbra') v *= umbraHit(p, t, direct);
    const nerve = direct && has(p, 'u_nerve') && t.kind !== 'n' && behind(p, t);
    if (t.kind === 'm') {
      const m = t.m;
      const combo = comboOf(this, p, m, this.tag, !!fx?.freeze);
      v *= wavePower(p.path ?? p.cls, p.cls, p.stats);
      if (m.vulnT > 0) v *= 1 + m.vulnAmt;
      if (m.frozenT > 0 && p.cls === 'mage') v *= 1 + (p.path === 'frost' ? 0.15 : 0);
      if (p.cls === 'mage' && this.tag === 'spark' && (m.frozenT > 0 || m.slowT > 0)) v *= 1 + kv(this, p, 'm_rime') / 100;
      if (this.minionStrike && m.markT > 0 && m.markBy === p.id) v *= 1 + kv(this, p, 's_mark') / 100;
      // Боссов с характером не удержать: короткое оцепенение и передышка
      const def = MOBS[m.kind];
      const hold = def.hold;
      if ((fx?.stun || fx?.freeze) && !(hold && m.ccT > 0)) {
        if (hold) m.ccT = 3.5;
        if (fx.stun && !def.still) {
          m.stunT = Math.max(m.stunT, Math.min(fx.stun, hold ?? 99));
          m.stunBy = p.id;
        }
        if (fx.freeze) {
          m.frozenT = Math.max(m.frozenT, Math.min(fx.freeze, hold ?? 99));
          m.frozenBy = p.id;
        }
        // Некромант сбит посреди ритуала
        if (m.kind === 'necro' && m.act?.k === 'raise' && !m.act.fired) ritualBroken(this, m);
      }
      if (fx?.slow) this.slow(p, t, fx.slow, fx.slowT ?? 1);
      dealt = this.damageMob(m, v, crit, p.id);
      if (combo) fireCombo(this, p, m, combo);
    } else if (t.kind === 'n') {
      // Стены, ворота и башни герою не по зубам — их ломают катапульты
      const build = t.n.u && STRUCTURES.includes(t.n.u.kind) ? HERO_VS_BUILD : 1;
      dealt = this.damageMinion(t.n, v * build * (t.n.u ? 0.75 : this.versus(p, this.players.get(t.n.owner), true)), crit, p.id);
    } else {
      const o = t.p;
      if (o.vulnT > 0) v *= 1 + o.vulnAmt;
      if (this.minionStrike && o.markT > 0 && o.markBy === p.id) v *= 1 + kv(this, p, 's_mark') / 100;
      if (p.cls === 'mage' && this.tag === 'spark' && (o.frozenT > 0 || o.slowT > 0)) v *= 1 + kv(this, p, 'm_rime') / 100;
      // В ПвП контроль слабее и не складывается в цепочку: после него соперник какое-то время держится на ногах
      const firm = o.steadyT > 0;
      if (fx?.stun && !firm) {
        o.stunT = Math.max(o.stunT, fx.stun * 0.6);
        o.steadyT = o.stunT + DUEL_STEADY;
      }
      if (fx?.freeze) {
        if (!firm) {
          o.frozenT = Math.max(o.frozenT, fx.freeze * 0.4);
          o.steadyT = o.frozenT + DUEL_STEADY;
        }
        o.slowT = Math.max(o.slowT, 2);
        o.slowAmt = Math.max(o.slowAmt, 0.4);
      }
      if (fx?.slow) {
        o.slowT = Math.max(o.slowT, fx.slowT ?? 1);
        o.slowAmt = Math.max(o.slowAmt, fx.slow);
      }
      dealt = this.damagePlayer(o, v * this.versus(p, o), crit, p.id, true);
    }
    p.dmgDealt += dealt;
    const ls = (p.stats.lifesteal + (p.demonT > 0 ? 0.15 : 0) + (p.stormT > 0 ? 0.12 : 0) + (p.path === 'avenger' ? 0.05 : p.path === 'bloodfang' ? 0.06 : 0)) * (this.phase === 'duel' ? 0.5 : 1);
    if (ls > 0 && dealt > 0 && p.alive) {
      const h = dealt * ls;
      p.hp = Math.min(p.stats.maxHp, p.hp + h);
    }
    if (nerve) this.expose(t.kind === 'm' ? t.m : (t as { p: Player }).p, 3, kv(this, p, 'u_nerve') / 100);
    if (p.cloak && dealt > 0 && p.ambushT > 0 && !this.minionStrike) {
      p.cloak = false;
      heal(this, p, pv(p, 'u_cloak', 1) / 100);
    }
    return true;
  }

  /** Замедлить: сильнее прежнего — запоминаем, кто (для связок). */
  slow(p: Player, t: Target, amt: number, dur: number) {
    const o = t.kind === 'm' ? t.m : t.kind === 'p' ? t.p : null;
    if (!o || this.missed(t, p.id)) return;
    if (t.kind === 'm' && amt >= o.slowAmt) t.m.slowBy = p.id;
    o.slowT = Math.max(o.slowT, dur);
    o.slowAmt = Math.max(o.slowAmt, amt);
  }

  /** Поджечь (только вид и связки — урон наносит сама зона). */
  kindle(p: Player, t: Target, dur: number) {
    if (t.kind !== 'm') return;
    t.m.burnT = Math.max(t.m.burnT, dur);
    t.m.burnBy = p.id;
  }

  /** Уязвимость: враг получает больше урона. */
  expose(m: Mob | Player, dur: number, amt: number) {
    m.vulnT = Math.max(m.vulnT, dur);
    m.vulnAmt = Math.max(m.vulnAmt, amt);
  }

  /** Отложенный удар: пропадает вместе с боем. */
  after(t: number, f: () => void) {
    this.queue.push({ t, f });
  }

  /** Выполнить удары с заданным характером. */
  tagged(tag: HitTag, f: () => void) {
    const old = this.tag;
    this.tag = tag;
    try {
      f();
    } finally {
      this.tag = old;
    }
  }

  /** Чей удар и обычная ли это атака: по этому клиент выбирает звук и миг показа. */
  private struck(pid: string | null): { by?: string; b?: 1 } {
    return pid ? (this.basicAttack ? { by: pid, b: 1 } : { by: pid }) : {};
  }

  damageMob(m: Mob, v: number, crit: boolean, pid: string | null): number {
    if (m.spawnT > 0 || m.hp <= 0 || m.away || m.downT > 0) return 0;
    const dealt = Math.max(1, Math.round(v));
    m.hp -= dealt;
    if (pid) {
      m.lastHit = pid;
      // Моб лагеря запоминает обидчика: за ним он побежит и дальше поводка
      if (m.home && !m.foes?.includes(pid)) (m.foes ??= []).push(pid);
    }
    this.events.push({ e: 'dmg', x: r2(m.x), z: r2(m.z), v: dealt, c: crit, tp: 'm', id: m.id, ...this.struck(pid) });
    if (m.hp <= 0) this.killMob(m, pid);
    return dealt;
  }

  private killMob(m: Mob, pid: string | null) {
    if ((m.kind === 'dawn' || m.kind === 'dusk') && twinFalls(this, m)) return;
    this.finishMob(m, pid);
  }

  /** Моб убит окончательно: золото, событие, могила для некроманта. */
  finishMob(m: Mob, pid: string | null) {
    this.mobs.delete(m.id);
    if (this.phase === 'battle' && !m.risen && !MOBS[m.kind].boss && !MOBS[m.kind].still && (this.spawnQueue.includes('necro') || [...this.mobs.values()].some((q) => q.kind === 'necro'))) {
      const graves = [...this.zones.values()].filter((z) => z.kind === 'grave');
      if (graves.length >= 14) this.zones.delete(graves[0].id);
      this.addZone('grave', null, m.x, m.z, 0.8, 40, 0, 0).mob = m.kind;
    }
    const killerId = pid ?? m.lastHit;
    this.events.push({ e: 'mdie', id: m.id, k: m.kind, by: killerId, x: r2(m.x), z: r2(m.z) });
    const killer = killerId ? this.players.get(killerId) : undefined;
    if (killer) {
      const g = Math.max(1, Math.round(m.gold * this.rng.range(0.9, 1.15) * goldMult(killer.town) * (killer.cls === 'trader' ? TRADER_GOLD : 1)));
      killer.gold += g;
      killer.kills++;
      onKill(this, killer);
      this.events.push({ e: 'gold', pid: killer.id, v: g, x: r2(m.x), z: r2(m.z) });
      // Доля лекаря: убил под действием эликсира — алхимику тоже перепадёт
      const healer = killer.elixirT > 0 && killer.elixirBy !== killer.id && killer.elixirBy ? this.players.get(killer.elixirBy) : undefined;
      if (healer) {
        const h = Math.max(1, Math.round(m.gold * ELIXIR_GOLD * goldMult(healer.town)));
        healer.gold += h;
        this.events.push({ e: 'gold', pid: healer.id, v: h, x: r2(healer.x), z: r2(healer.z) });
      }
    }
    drained(this, m);
  }

  /** Урон герою. 0 — не задело: неуязвим или увернулся (тогда не цепляют и оглушение с замедлением). sure — бросок уже был. */
  damagePlayer(t: Player, v: number, crit: boolean, src: string | null, sure = false): number {
    if (!t.alive || t.invulnT > 0 || t.spectator || !canMovePhase(this.phase)) return 0;
    if (!sure && this.evades(t, src)) return 0;
    if (t.warcryT > 0) v *= this.phase === 'duel' ? 0.85 : 0.6;
    if (t.demonT > 0) v *= 0.9;
    if (t.beastT > 0) v *= this.phase === 'duel' ? 0.87 : 0.85;
    // Каменная кровь гнома
    if (t.cls === 'dwarf') v *= 0.88;
    if (t.path === 'paladin') v *= 0.9;
    else if (t.path === 'mountain') v *= 0.92;
    // Хозяин ярмарки бережёт и себя, и товарищей рядом
    if (fairShare(this, t)) v *= 0.93;
    if (t.temperT > 0) v *= 1 - t.temperK;
    if (t.cls === 'summoner') {
      // Связь душ: треть урона забирает на себя ближайший помощник
      let link: Minion | null = null;
      let bd = 12;
      for (const n of this.minions.values()) {
        if (n.owner !== t.id || n.kind === 'totem') continue;
        const d = Math.hypot(n.x - t.x, n.z - t.z);
        if (d < bd) {
          bd = d;
          link = n;
        }
      }
      if (link) {
        this.damageMinion(link, v * 0.35, false);
        v *= 0.65;
      }
    }
    v *= 50 / (50 + t.stats.armor);
    if (this.phase === 'duel') v *= duelEven(t.cls, t.stats);
    let dmg = Math.max(1, Math.round(v));
    const total = dmg;
    if (t.guard > 0) {
      const a = Math.min(t.guard, dmg);
      t.guard -= a;
      dmg -= a;
    }
    if (t.shield > 0) {
      const a = Math.min(t.shield, dmg);
      t.shield -= a;
      dmg -= a;
    }
    t.hp -= dmg;
    // У источника алхимика не погибнуть
    if (t.hp < 1 && t.undyingT > 0) t.hp = 1;
    t.lastHurt = 0;
    this.events.push({ e: 'dmg', x: r2(t.x), z: r2(t.z), v: total, c: crit, tp: 'p', id: t.id, ...this.struck(src) });
    if (t.hp <= 0) this.playerDie(t, src);
    return total;
  }

  /** Урон помощнику. */
  damageMinion(n: Minion, v: number, crit: boolean, pid: string | null = null): number {
    if (n.hp <= 0 || !this.minions.has(n.id)) return 0;
    const dealt = Math.max(1, Math.round((v * 50) / (50 + n.armor)));
    n.hp -= dealt;
    this.events.push({ e: 'dmg', x: r2(n.x), z: r2(n.z), v: dealt, c: crit, tp: 'n', id: n.id, ...this.struck(pid) });
    if (n.hp <= 0) this.killMinion(n, true);
    return dealt;
  }

  private killMinion(n: Minion, slain: boolean) {
    this.minions.delete(n.id);
    this.events.push({ e: 'ndie', id: n.id, x: r2(n.x), z: r2(n.z) });
    if (n.u) {
      // Ворота пали — путь к площади открыт
      if (n.u.kind === 'gate') {
        this.world = { ...this.world, obstacles: this.world.obstacles.filter((o) => o.kind !== 'gate') };
        this.msg('m.gateDown', { name: this.players.get(n.owner)?.name ?? '' }, 'bad');
        this.events.push({ e: 'fx', k: 'gatefall', x: r2(n.x), z: r2(n.z), r: 4 });
      } else if (n.u.kind === 'tower' || n.u.kind === 'treb') this.events.push({ e: 'fx', k: 'collapse', x: r2(n.x), z: r2(n.z), r: 3 });
      return;
    }
    const o = this.players.get(n.owner);
    // Сундук-приманка лопается — и сломанный, и сам по себе
    if (n.kind === 'chest' && o && isCombatPhase(this.phase)) chestPop(this, o, n.x, n.z);
    // Взрывная стая: волк уходит со взрывом
    if (n.kind === 'wolf' && o && has(o, 's_burst') && isCombatPhase(this.phase)) {
      this.minionStrike = true;
      this.tagged('feral', () => {
        for (const t of this.targetsFor(o)) if (Math.hypot(t.x - n.x, t.z - n.z) - t.rad < 2.8) this.hit(o, t, kv(this, o, 's_burst') / 100);
      });
      this.minionStrike = false;
      this.events.push({ e: 'fx', k: 'wolfburst', x: r2(n.x), z: r2(n.z), r: 2.8, pid: o.id });
    }
    // Пассивка призывателя: гибель помощника лечит хозяина
    if (slain && o && o.alive && o.cls === 'summoner') o.hp = Math.min(o.stats.maxHp, o.hp + o.stats.maxHp * 0.1);
  }

  private playerDie(p: Player, killer: string | null) {
    p.hp = 0;
    p.alive = false;
    p.dash = null;
    p.whirlT = 0;
    p.demonT = 0;
    p.beastT = 0;
    p.veilT = p.ambushT = p.mistT = p.riposteT = p.nimT = 0;
    p.elixirT = p.elixirK = p.brewT = p.temperT = p.temperK = p.undyingT = 0;
    p.stormT = p.beamT = p.drawT = p.guard = p.guardMax = p.guardT = p.rv = 0;
    p.massacre = null;
    p.input = { mx: 0, mz: 0 };
    this.events.push({ e: 'pdie', pid: p.id });
    for (const n of [...this.minions.values()]) if (n.owner === p.id && !n.u) this.killMinion(n, false);
    if (this.phase === 'duel') {
      const [a, b] = this.duels[this.duelIdx];
      this.endDuel(p.id === a ? b : a);
      return;
    }
    // Алтарь возрождения поселения сокращает ожидание
    p.respawn = ((this.phase === 'battle' ? RESPAWN_TIME : RESPAWN_TIME_WORLD) + this.round * 0.3) * respawnMult(p.town);
    const k = killer ? this.players.get(killer) : null;
    this.msg(k ? 'm.killedBy' : 'm.fell', k ? { name: p.name, killer: k.name } : { name: p.name }, 'bad');
  }

  // ------------------------------------------------------------------ умения

  castSkill(p: Player, s: number, dx: number, dz: number, dist: number) {
    this.basicAttack = s === 0;
    this.tag = SKILL_TAGS[p.cls][s] ?? null;
    // Молот и кистень воина — тяжёлые: ими раскалывают замороженных
    if (p.cls === 'warrior' && s === 0 && (p.equip.weapon?.tpl === 'hammer' || p.equip.weapon?.tpl === 'flail')) this.tag = 'heavy';
    try {
      this.doCast(p, s, dx, dz, dist);
    } finally {
      this.basicAttack = false;
      this.tag = null;
    }
  }

  private doCast(p: Player, s: number, dx: number, dz: number, dist: number) {
    if (s < 0 || s > 4 || (s === 4 && !p.path)) return;
    if (!isCombatPhase(this.phase) && !(this.phase === 'clear' || this.phase === 'intro')) return;
    if (!p.alive || p.spectator || p.stunT > 0 || p.frozenT > 0 || p.dash || p.massacre || p.drawT > 0) return;
    if (p.cds[s] > 0.05) return;
    const def = s === 4 ? PATHS[p.path!].skill : CLASSES[p.cls].skills[s];
    let dl = Math.hypot(dx, dz);
    let tx: number;
    let tz: number;
    const kind = dl < 0.01 && p.cls === 'alchemist' ? kindAim(this, p, s, def.range) : null;
    if (kind) {
      // Лечебную склянку без прицела — раненому товарищу
      dx = kind.x - p.x;
      dz = kind.z - p.z;
      dl = Math.hypot(dx, dz);
      if (dl < 0.05) {
        dx = Math.sin(p.rot);
        dz = Math.cos(p.rot);
        dl = 1;
      }
      tx = kind.x;
      tz = kind.z;
    } else if (dl < 0.01) {
      // Автоприцел по ближайшему врагу
      const t = this.nearestTarget(p, Math.max(def.range, 5) + 3);
      if (t && def.aim !== 'self') {
        dx = t.x - p.x;
        dz = t.z - p.z;
        dl = Math.hypot(dx, dz) || 1;
        tx = t.x;
        tz = t.z;
      } else {
        dx = Math.sin(p.rot);
        dz = Math.cos(p.rot);
        dl = 1;
        tx = p.x + dx * Math.min(6, def.range);
        tz = p.z + dz * Math.min(6, def.range);
      }
    } else {
      const d = Math.max(0, Math.min(def.range, dist));
      tx = p.x + (dx / dl) * d;
      tz = p.z + (dz / dl) * d;
    }
    dx /= dl;
    dz /= dl;
    if (def.aim !== 'self') {
      p.rot = Math.atan2(dx, dz);
      p.faceT = 0.45;
    }

    const duel = this.phase === 'duel';
    const atkSpd = p.stats.attackSpeed * (p.hasteT > 0 ? (duel ? 1.5 : 1.6) : 1) * (p.demonT > 0 ? (duel ? 1.25 : 1.4) : 1) * (p.beastT > 0 ? 1.2 : 1) * (p.stormT > 0 ? 1.25 : 1) * (p.path === 'tempest' ? 1.1 : 1);
    p.cdMax[s] = s === 0 ? def.cd / atkSpd : def.cd * (1 - p.stats.cdr);
    // Лучник в дуэли стреляет реже и слабее ускоряется кувырком: иначе он расстреливает
    // соперника на бегу почти без пауз
    if (duel && p.cls === 'archer' && s === 0) p.cdMax[s] *= 1.1;
    if (s === 4) p.cdMax[s] *= 1 - Math.min(0.6, kv(this, p, 'p_haste') / 100);
    p.cds[s] = p.cdMax[s];
    this.events.push({ e: 'cast', pid: p.id, s, r: r2(p.rot), x: r2(tx), z: r2(tz) });
    if (p.veilT > 0 && s !== 2) unveil(p);

    this.useSkill(p, s, dx, dz, tx, tz, def, duel);
    if (s === 4) castPath(this, p, dx, dz, tx, tz);
    afterCast(this, p, s, dx, dz, tx, tz);
  }

  /** Базовые умения классов. */
  private useSkill(p: Player, s: number, dx: number, dz: number, tx: number, tz: number, def: { range: number }, duel: boolean) {
    const id = `${p.cls}:${s}`;
    switch (id) {
      // ---------------- Воин
      case 'warrior:0': {
        const reach = def.range;
        for (const t of this.targetsFor(p)) {
          const ox = t.x - p.x;
          const oz = t.z - p.z;
          const d = Math.hypot(ox, oz);
          if (d - t.rad > reach) continue;
          if (d > 0.8 && (ox * dx + oz * dz) / d < Math.cos((65 * Math.PI) / 180)) continue;
          this.hit(p, t, 1.1);
          dot(this, p, t, 'bleed', 3, (kv(this, p, 'w_bleed') / 100) * 1.1, true);
        }
        this.events.push({ e: 'fx', k: 'slash', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), pid: p.id });
        break;
      }
      case 'warrior:1':
        p.dash = { vx: dx * 26, vz: dz * 26, t: 0.27, hit: new Set(), kind: 'charge' };
        this.events.push({ e: 'fx', k: 'charge', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), pid: p.id });
        break;
      case 'warrior:2':
        p.whirlT = 2.0;
        p.whirlTick = 0;
        this.events.push({ e: 'fx', k: 'whirl', x: r2(p.x), z: r2(p.z), pid: p.id });
        break;
      case 'warrior:3': {
        // В дуэли клич короче: защищать некого
        p.warcryT = this.phase === 'duel' ? 4 : 6;
        for (const q of this.active()) {
          if (q.id !== p.id && q.alive && Math.hypot(q.x - p.x, q.z - p.z) < 9) {
            if (this.phase !== 'duel') q.rageT = 6;
          }
        }
        for (const m of this.mobs.values()) {
          if (Math.hypot(m.x - p.x, m.z - p.z) < 10) {
            m.tauntT = 4;
            m.tauntBy = p.id;
            m.target = p.id;
          }
        }
        for (const t of this.targetsFor(p)) if (t.kind === 'p' && Math.hypot(t.x - p.x, t.z - p.z) < 9) this.hit(p, t, 0.3, { slow: 0.35, slowT: 2 });
        this.events.push({ e: 'fx', k: 'warcry', x: r2(p.x), z: r2(p.z), r: 9, pid: p.id });
        break;
      }
      // ---------------- Маг
      case 'mage:0':
        this.fireProj(p, 'bolt', dx, dz, 18, def.range, 0.95, 0.4, 0);
        break;
      case 'mage:1':
        this.fireProj(p, 'fireball', dx, dz, 14, def.range, 0, 0.5, 2.8);
        break;
      case 'mage:2':
        for (const t of this.targetsFor(p)) {
          if (Math.hypot(t.x - p.x, t.z - p.z) - t.rad < 5) this.hit(p, t, 0.9, { freeze: 2.2 });
        }
        this.events.push({ e: 'fx', k: 'nova', x: r2(p.x), z: r2(p.z), r: 5, pid: p.id });
        break;
      case 'mage:3':
        if (has(p, 'm_gravity')) this.events.push({ e: 'fx', k: 'gravity', x: r2(tx), z: r2(tz), r: pv(p, 'm_gravity'), pid: p.id });
        this.addZone('meteor', p.id, tx, tz, 3.5, 0, this.phase === 'duel' ? 0.7 : 1.0, this.phase === 'duel' ? 3.2 : 2.8);
        break;
      // ---------------- Лучник
      case 'archer:0': {
        const blast = has(p, 'a_blast') && (p.nth + 1) % 4 === 0;
        const pr = this.fireProj(p, blast ? 'blastarrow' : 'arrow', dx, dz, 27, def.range, 0.9, 0.32, 0);
        if (blast) pr.end = { r: 2.2, mult: kv(this, p, 'a_blast') / 100, k: 'arrowpop' };
        pr.pierce = pv(p, 'a_pierce');
        break;
      }
      case 'archer:1': {
        const base = Math.atan2(dx, dz);
        const n = 5 + pv(p, 'a_fan');
        const step = Math.min(0.2, 1.25 / (n - 1));
        for (let i = 0; i < n; i++) {
          const a = base + (i - (n - 1) / 2) * step;
          this.fireProj(p, 'arrow', Math.sin(a), Math.cos(a), 25, def.range, 0.75, 0.32, 0).poison = kv(this, p, 'a_poison') / 100;
        }
        break;
      }
      case 'archer:2':
        p.dash = { vx: dx * 22, vz: dz * 22, t: 0.22, hit: new Set(), kind: 'roll' };
        p.invulnT = Math.max(p.invulnT, 0.4);
        p.hasteT = 3;
        p.cds[0] = 0;
        this.events.push({ e: 'fx', k: 'roll', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), pid: p.id });
        break;
      case 'archer:3':
        this.addZone('rain', p.id, tx, tz, 3.5, 3 + pv(p, 'a_hunt'), 0.25, 0.4);
        break;
      // ---------------- Вороний клинок
      case 'hunter:0': {
        for (const t of this.targetsFor(p)) {
          const ox = t.x - p.x;
          const oz = t.z - p.z;
          const d = Math.hypot(ox, oz);
          if (d - t.rad > def.range) continue;
          if (d > 0.8 && (ox * dx + oz * dz) / d < Math.cos((60 * Math.PI) / 180)) continue;
          // Два клинка — два удара, у каждого свой шанс крита
          this.hit(p, t, 0.52);
          if (t.kind !== 'm' || t.m.hp > 0) this.hit(p, t, 0.52);
        }
        if (has(p, 'h_brand') && (p.nth + 1) % 3 === 0) {
          const t = this.nearestTarget(p, def.range + 0.4);
          if (t) {
            for (const q of this.targetsFor(p)) if (Math.hypot(q.x - t.x, q.z - t.z) - q.rad < 2.4) this.hit(p, q, kv(this, p, 'h_brand') / 100);
            this.events.push({ e: 'fx', k: 'brand', x: r2(t.x), z: r2(t.z), r: 2.4, pid: p.id });
          }
        }
        this.events.push({ e: 'fx', k: 'twin', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), pid: p.id });
        break;
      }
      case 'hunter:1':
        p.dash = { vx: dx * 30, vz: dz * 30, t: 0.22, hit: new Set(), kind: 'shadow' };
        p.invulnT = Math.max(p.invulnT, 0.3);
        this.events.push({ e: 'fx', k: 'shadow', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), pid: p.id });
        break;
      case 'hunter:2': {
        const pr = this.fireProj(p, 'glaive', dx, dz, 20, def.range, p.path === 'voidlord' ? 1.65 : 1.4, 0.45, 0);
        pr.bounces = 3;
        pr.keen = pv(p, 'h_bounce');
        pr.dmg *= 1 + kv(this, p, 'h_bounce', 1) / 100;
        break;
      }
      case 'hunter:3':
        p.demonT = 7 + kv(this, p, 'h_soul');
        this.events.push({ e: 'fx', k: 'demon', x: r2(p.x), z: r2(p.z), r: 3, pid: p.id });
        break;
      // ---------------- Призыватель
      case 'summoner:0':
        this.fireProj(p, 'spirit', dx, dz, 17, def.range, 0.95, 0.4, 0);
        // Помощники переключаются на цель в направлении выстрела
        {
          const t = this.nearestTarget(p, def.range);
          if (t) for (const n of this.minions.values()) if (n.owner === p.id && n.kind !== 'totem') n.target = this.targetId(t);
        }
        break;
      case 'summoner:1': {
        for (const n of [...this.minions.values()]) if (n.owner === p.id && n.kind === 'wolf') this.killMinion(n, false);
        const n = 2 + pv(p, 's_pack');
        for (let i = 0; i < n; i++) {
          const side = (i - (n - 1) / 2) * 1.6;
          const back = Math.abs(side) * 0.35;
          this.summon(p, 'wolf', p.x + Math.cos(p.rot) * side - Math.sin(p.rot) * back, p.z - Math.sin(p.rot) * side - Math.cos(p.rot) * back);
        }
        break;
      }
      case 'summoner:2': {
        for (const n of [...this.minions.values()]) if (n.owner === p.id && n.kind === 'golem') this.killMinion(n, false);
        this.summon(p, 'golem', p.x + dx * 1.6, p.z + dz * 1.6);
        break;
      }
      case 'summoner:3': {
        for (const n of [...this.minions.values()]) if (n.owner === p.id && n.kind === 'totem') this.killMinion(n, false);
        this.summon(p, 'totem', tx, tz);
        break;
      }
      // ---------------- Оборотень
      case 'werewolf:0': {
        for (const t of this.targetsFor(p)) {
          const ox = t.x - p.x;
          const oz = t.z - p.z;
          const d = Math.hypot(ox, oz);
          if (d - t.rad > def.range) continue;
          if (d > 0.8 && (ox * dx + oz * dz) / d < Math.cos((70 * Math.PI) / 180)) continue;
          this.hit(p, t, 1.1);
          dot(this, p, t, 'bleed', 3, (kv(this, p, 'b_bleed') / 100) * 1.1, true);
        }
        this.events.push({ e: 'fx', k: 'rend', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), pid: p.id });
        break;
      }
      case 'werewolf:1': {
        // Прыжок занимает 0,4 с, скорость — чтобы долететь до точки
        const d = Math.max(2, Math.hypot(tx - p.x, tz - p.z));
        p.dash = { vx: (dx * d) / 0.4, vz: (dz * d) / 0.4, t: 0.4, hit: new Set(), kind: 'pounce' };
        this.events.push({ e: 'fx', k: 'pounce', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), pid: p.id });
        break;
      }
      case 'werewolf:2': {
        for (const t of this.targetsFor(p)) {
          // В дуэли вой только замедляет — без оцепенения
          if (Math.hypot(t.x - p.x, t.z - p.z) - t.rad < 6) this.hit(p, t, 0.8, { stun: duel ? 0 : 0.9, slow: 0.45, slowT: 2.5 });
        }
        this.events.push({ e: 'fx', k: 'howl', x: r2(p.x), z: r2(p.z), r: 6, pid: p.id });
        break;
      }
      case 'werewolf:3':
        p.beastT = 8 + kv(this, p, 'b_feast');
        this.events.push({ e: 'fx', k: 'beast', x: r2(p.x), z: r2(p.z), r: 3, pid: p.id });
        break;
      // ---------------- Гном
      case 'dwarf:0': {
        const base = Math.atan2(dx, dz);
        // «Крупная картечь»: лишние дробины мельче и летят между обычными
        const more = pv(p, 'd_shot');
        for (let i = 0; i < 3 + more; i++) {
          const extra = i >= 3;
          const off = extra ? (more === 1 ? 0 : (i - 3 - (more - 1) / 2) * 0.22) : (i - 1) * 0.22;
          this.fireProj(p, 'pellet', Math.sin(base + off), Math.cos(base + off), extra ? 21 : 24, def.range, 0.6 * (extra ? 0.45 * duelCard(this, 'd_shot') : 1), 0.32, 0);
        }
        this.events.push({ e: 'fx', k: 'blast', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), pid: p.id });
        break;
      }
      case 'dwarf:1':
        if (has(p, 'd_magnet')) this.events.push({ e: 'fx', k: 'magnet', x: r2(tx), z: r2(tz), r: pv(p, 'd_magnet'), pid: p.id });
        this.addZone('bomb', p.id, tx, tz, p.path === 'gunner' ? 3.6 : 3, 0, 0.8, 2.4);
        break;
      case 'dwarf:2': {
        for (const n of [...this.minions.values()]) if (n.owner === p.id && n.kind === 'turret') this.killMinion(n, false);
        // «Вторая турель»: обе сразу, бок о бок — поперёк взгляда, чтобы не заслоняли друг друга
        if (has(p, 'd_twin')) for (const side of [-1, 1]) this.summon(p, 'turret', tx + dz * side * TWIN_GAP, tz - dx * side * TWIN_GAP);
        else this.summon(p, 'turret', tx, tz);
        break;
      }
      case 'dwarf:3': {
        for (const t of this.targetsFor(p)) if (Math.hypot(t.x - p.x, t.z - p.z) - t.rad < 5) this.hit(p, t, p.path === 'mountain' ? 2.5 : 2.0, { stun: duel ? 0.6 : 1.0 });
        this.events.push({ e: 'fx', k: 'quake', x: r2(p.x), z: r2(p.z), r: 5, pid: p.id });
        break;
      }
      // ---------------- Купец
      case 'trader:0': {
        for (const t of this.targetsFor(p)) {
          const ox = t.x - p.x;
          const oz = t.z - p.z;
          const d = Math.hypot(ox, oz);
          if (d - t.rad > def.range) continue;
          if (d > 0.8 && (ox * dx + oz * dz) / d < Math.cos((62 * Math.PI) / 180)) continue;
          this.hit(p, t, 1.05);
        }
        this.events.push({ e: 'fx', k: 'purse', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), pid: p.id, ...((p.nth + 1) % 3 === 0 ? { r: 1 } : {}) });
        break;
      }
      case 'trader:1':
        p.dash = { vx: dx * 21, vz: dz * 21, t: 0.31, hit: new Set(), kind: 'belly' };
        this.events.push({ e: 'fx', k: 'belly', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), pid: p.id });
        break;
      case 'trader:2':
        for (const n of [...this.minions.values()]) if (n.owner === p.id && n.kind === 'chest') this.killMinion(n, false);
        this.summon(p, 'chest', tx, tz);
        break;
      case 'trader:3':
        this.addZone('weight', p.id, tx, tz, 3.4, 0, duel ? 0.75 : 0.95, WEIGHT_HIT);
        break;
      // ---------------- Тень (umbra.ts)
      case 'umbra:0': {
        for (const t of this.targetsFor(p)) {
          const ox = t.x - p.x;
          const oz = t.z - p.z;
          const d = Math.hypot(ox, oz);
          if (d - t.rad > def.range) continue;
          if (d > 0.8 && (ox * dx + oz * dz) / d < Math.cos((52 * Math.PI) / 180)) continue;
          this.hit(p, t, 0.9);
        }
        this.events.push({ e: 'fx', k: 'stab', x: r2(p.x), z: r2(p.z), rot: r2(p.rot), pid: p.id });
        break;
      }
      case 'umbra:1':
      case 'umbra:2':
      case 'umbra:3':
        umbraSkill(this, p, s, tx, tz);
        break;
      // ---------------- Алхимик (alchemist.ts)
      case 'alchemist:0':
      case 'alchemist:1':
      case 'alchemist:2':
      case 'alchemist:3':
        alchSkill(this, p, s, dx, dz, tx, tz);
        break;
    }
  }

  /**
   * Неподвижный помощник не должен появиться внутри врага: иначе снаряды
   * врага стартуют уже за ним и пролетают мимо. Отодвигаем к хозяину.
   */
  private clearOfEnemies(owner: Player, pos: { x: number; z: number }, r: number) {
    for (let iter = 0; iter < 12; iter++) {
      let blocked = false;
      for (const t of this.targetsFor(owner)) {
        if (t.kind === 'n') continue;
        if (Math.hypot(t.x - pos.x, t.z - pos.z) < t.rad + r + 0.35) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return;
      const dx = owner.x - pos.x;
      const dz = owner.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.5) {
        // Уже у самого хозяина — ставим перед ним с противоположной от врага стороны
        pos.x = owner.x - Math.sin(owner.rot) * (PLAYER_RADIUS + r + 0.2);
        pos.z = owner.z - Math.cos(owner.rot) * (PLAYER_RADIUS + r + 0.2);
        resolveCollision(pos, r, this.obstacles, this.bound);
        return;
      }
      const step = Math.min(0.6, d);
      pos.x += (dx / d) * step;
      pos.z += (dz / d) * step;
      resolveCollision(pos, r, this.obstacles, this.bound);
    }
  }

  /** Характеристики помощников растут вместе со снаряжением призывателя. */
  summon(p: Player, kind: 'wolf' | 'golem' | 'totem' | 'turret' | 'chest' | 'double', x: number, z: number, life?: number): Minion {
    const st = p.stats;
    // В дуэли помощники хрупче, чтобы бой шёл между героями
    const hpm = this.phase === 'duel' ? 0.75 : 1;
    // Здоровье помощников растёт со здоровьем хозяина, но не выше 2,5 базового — иначе на реликвиях их не пробить
    const mhp = Math.min(st.maxHp, CLASSES[p.cls].base.maxHp * 2.5);
    const spec = {
      wolf: { hp: mhp * 0.32 * hpm, armor: st.armor, speed: 6.2, radius: 0.45, life: 14 },
      golem: { hp: mhp * (this.phase === 'duel' ? 0.9 : 1.1) * hpm, armor: st.armor + 12, speed: 3.6, radius: 0.85, life: 16 },
      totem: { hp: 9999, armor: 999, speed: 0, radius: 0.5, life: 8 },
      turret: { hp: mhp * 0.55 * hpm, armor: st.armor + 6, speed: 0, radius: 0.6, life: 12 },
      chest: { hp: mhp * 0.6 * hpm, armor: st.armor + 6, speed: 0, radius: 0.6, life: 4.5 },
      double: { hp: mhp * 0.25 * hpm, armor: st.armor, speed: 7, radius: 0.4, life: 4 },
    }[kind];
    const pos = { x, z };
    resolveCollision(pos, spec.radius, this.obstacles, this.bound);
    if (kind === 'turret' || kind === 'totem' || kind === 'chest') this.clearOfEnemies(p, pos, spec.radius);
    const n: Minion = {
      id: this.nextId++,
      kind,
      owner: p.id,
      x: pos.x,
      z: pos.z,
      rot: p.rot,
      hp: spec.hp,
      maxHp: spec.hp,
      armor: spec.armor,
      speed: spec.speed,
      radius: spec.radius,
      life: life ?? spec.life,
      atkCd: 0.4,
      pulse: 0,
      retarget: 0,
      target: null,
    };
    this.minions.set(n.id, n);
    this.events.push({ e: 'summon', id: n.id, k: kind, x: r2(n.x), z: r2(n.z) });
    return n;
  }

  /** Поведение помощников: волки и голем преследуют врагов, тотем стреляет и лечит. */
  private updateMinions(dt: number) {
    const obs = this.obstacles;
    const bound = this.bound;
    if (this.phase === 'siege') this.prepUnits();
    for (const n of [...this.minions.values()]) {
      if (n.u) {
        if (this.minions.has(n.id)) this.updateUnit(n, dt);
        continue;
      }
      const owner = this.players.get(n.owner);
      n.life -= dt;
      if (!owner || n.life <= 0) {
        this.killMinion(n, false);
        continue;
      }
      n.atkCd -= dt;
      n.pulse -= dt;
      n.retarget -= dt;
      const enemies = this.targetsFor(owner);
      if (n.kind === 'turret') {
        if (n.atkCd <= 0) {
          let best: Target | null = null;
          let bd = 11;
          for (const t of enemies) {
            const d = Math.hypot(t.x - n.x, t.z - n.z) - t.rad;
            if (d < bd) {
              bd = d;
              best = t;
            }
          }
          if (best) {
            n.atkCd = 0.6 / (1 + pv(owner, 'd_twin') / 100);
            const twin = has(owner, 'd_twin') ? duelCard(this, 'd_twin') : 1;
            const ddx = best.x - n.x;
            const ddz = best.z - n.z;
            const l = Math.hypot(ddx, ddz) || 1;
            this.minionStrike = true;
            const pr = this.fireProj(owner, 'pellet', ddx / l, ddz / l, 22, 11, TURRET_SHOT * twin, 0.3, 0);
            this.minionStrike = false;
            pr.fromMinion = true;
            pr.tag = 'spark';
            pr.x = n.x + (ddx / l) * 0.6;
            pr.z = n.z + (ddz / l) * 0.6;
            // Ракетница: раз в три секунды — ракета
            if (has(owner, 'd_rocket') && n.pulse <= 0) {
              n.pulse = 3;
              const rk = this.fireProj(owner, 'rocket', ddx / l, ddz / l, 15, 12, 0.3, 0.35, 0);
              rk.fromMinion = true;
              rk.tag = 'heavy';
              rk.x = pr.x;
              rk.z = pr.z;
              rk.end = { r: owner.path === 'gunner' ? 2.8 : 2.3, mult: (kv(this, owner, 'd_rocket') / 100) * twin, k: 'rocketpop' };
            }
            n.rot = Math.atan2(ddx, ddz);
            this.events.push({ e: 'natk', id: n.id });
          }
        }
        continue;
      }
      if (n.kind === 'chest') {
        // Блеск золота: мобы бросаются к сундуку, у соперника в дуэли разбегаются глаза
        if (n.pulse <= 0) {
          n.pulse = 0.5;
          for (const m of this.mobs.values()) {
            if (Math.hypot(m.x - n.x, m.z - n.z) < CHEST_LURE) {
              m.tauntT = 0.9;
              m.tauntBy = `n${n.id}`;
            }
          }
          if (this.phase === 'duel') for (const t of enemies) if (Math.hypot(t.x - n.x, t.z - n.z) - t.rad < 4) this.slow(owner, t, 0.3, 0.7);
        }
        // Зубастый сундук
        if (has(owner, 't_mimic') && n.atkCd <= 0) {
          const near = enemies.filter((t) => Math.hypot(t.x - n.x, t.z - n.z) - t.rad < 2.4);
          if (near.length) {
            n.atkCd = 0.5;
            n.rot = Math.atan2(near[0].x - n.x, near[0].z - n.z);
            this.minionStrike = true;
            this.tagged('feral', () => near.forEach((t) => this.hit(owner, t, kv(this, owner, 't_mimic') / 100, { slow: 0.25, slowT: 0.7 })));
            this.minionStrike = false;
            this.events.push({ e: 'natk', id: n.id });
          }
        }
        continue;
      }
      if (n.kind === 'totem') {
        // Лечение союзников рядом
        for (const q of this.players.values()) {
          if (!q.alive || q.spectator) continue;
          if ((this.phase === 'duel' || this.phase === 'siege') && q.id !== owner.id) continue;
          if (Math.hypot(q.x - n.x, q.z - n.z) < 5.5) q.hp = Math.min(q.stats.maxHp, q.hp + q.stats.maxHp * (this.phase === 'duel' ? 0.012 : 0.025) * (1 + kv(this, owner, 's_spring') / 100) * dt);
        }
        if (has(owner, 's_spring')) for (const t of enemies) if (Math.hypot(t.x - n.x, t.z - n.z) - t.rad < TOTEM_R) this.slow(owner, t, 0.35, 0.3);
        // Волна духов: каждые полсекунды ранит всех врагов в круге тотема
        if (n.pulse <= 0) {
          n.pulse = 0.5;
          let any = false;
          this.minionStrike = true;
          for (const t of enemies) {
            if (Math.hypot(t.x - n.x, t.z - n.z) - t.rad < TOTEM_R) {
              this.hit(owner, t, this.phase === 'duel' ? TOTEM_PULSE_DUEL : TOTEM_PULSE);
              any = true;
            }
          }
          this.minionStrike = false;
          if (any) this.events.push({ e: 'fx', k: 'tpulse', x: r2(n.x), z: r2(n.z), r: TOTEM_R, id: n.id });
        }
        if (n.atkCd <= 0) {
          let best: Target | null = null;
          let bd = 9;
          for (const t of enemies) {
            const d = Math.hypot(t.x - n.x, t.z - n.z) - t.rad;
            if (d < bd) {
              bd = d;
              best = t;
            }
          }
          if (best) {
            n.atkCd = 0.8;
            const ddx = best.x - n.x;
            const ddz = best.z - n.z;
            this.minionStrike = true;
            const cnt = Math.max(1, pv(owner, 's_choir'));
            for (let i = 0; i < cnt; i++) {
              const a = Math.atan2(ddx, ddz) + (i - (cnt - 1) / 2) * 0.3;
              const pr = this.fireProj(owner, 'spirit', Math.sin(a), Math.cos(a), 16, 10, 0.45 * (cnt > 1 ? duelCard(this, 's_choir') : 1), 0.35, 0);
              pr.fromMinion = true;
              pr.tag = 'spark';
              pr.x = n.x + Math.sin(a) * 0.5;
              pr.z = n.z + Math.cos(a) * 0.5;
            }
            this.minionStrike = false;
            n.rot = Math.atan2(ddx, ddz);
            this.events.push({ e: 'natk', id: n.id });
          }
        }
        continue;
      }
      // Выбор цели
      let tgt: Target | undefined = n.target !== null ? enemies.find((t) => this.targetId(t) === n.target) : undefined;
      if (!tgt || n.retarget <= 0) {
        n.retarget = 0.5;
        let bd = 11;
        for (const t of enemies) {
          const d = Math.hypot(t.x - n.x, t.z - n.z) - t.rad;
          if (d < bd) {
            bd = d;
            tgt = t;
          }
        }
        if (n.target !== null && !enemies.some((t) => this.targetId(t) === n.target)) n.target = null;
        if (tgt && n.target === null) n.target = this.targetId(tgt);
      }
      // Голем провоцирует мобов вокруг
      if (n.kind === 'golem') this.golemPerks(n, owner, enemies, dt);
      if (n.kind === 'golem' && n.pulse <= 0) {
        n.pulse = 2;
        for (const m of this.mobs.values()) {
          if (Math.hypot(m.x - n.x, m.z - n.z) < 6.5) {
            m.tauntT = 2.2;
            m.tauntBy = `n${n.id}`;
          }
        }
      }
      const pos = { x: n.x, z: n.z };
      if (tgt) {
        const ddx = tgt.x - n.x;
        const ddz = tgt.z - n.z;
        const d = Math.hypot(ddx, ddz) || 0.01;
        n.rot = Math.atan2(ddx, ddz);
        const reach = n.radius + tgt.rad + (n.kind === 'golem' ? 0.7 : 0.45);
        if (d > reach) this.minionStep(n, pos, tgt.x, tgt.z, dt);
        else if (n.atkCd <= 0) {
          this.events.push({ e: 'natk', id: n.id });
          this.minionStrike = true;
          if (n.kind === 'double') {
            n.atkCd = 0.5;
            const v = tgt;
            this.tagged('feral', () => this.hit(owner, v, 0.5));
          } else if (n.kind === 'wolf') {
            n.atkCd = 0.75;
            const v = tgt;
            // Большая стая кусает числом; призрачные волки оборотня — своя карточка
            const bite = 0.85 * (owner.cls === 'werewolf' ? 2.2 * duelCard(this, 'b_ghost') : has(owner, 's_pack') ? (1 - pv(owner, 's_pack', 1) / 100) * duelCard(this, 's_pack') : 1);
            this.tagged('feral', () => this.hit(owner, v, bite, { slow: 0.2, slowT: 0.6 }));
          } else {
            n.atkCd = 1.5;
            this.tagged('heavy', () => {
              for (const t of enemies) if (Math.hypot(t.x - n.x, t.z - n.z) - t.rad < 2.2) this.hit(owner, t, 0.9, { slow: 0.3, slowT: 1 });
            });
            this.events.push({ e: 'fx', k: 'gslam', x: r2(n.x), z: r2(n.z), r: 2.2 });
          }
          this.minionStrike = false;
        }
      } else {
        // Следуем за хозяином
        const ddx = owner.x - n.x;
        const ddz = owner.z - n.z;
        const d = Math.hypot(ddx, ddz);
        if (d > 2.5) this.minionStep(n, pos, owner.x, owner.z, dt);
      }
      resolveCollision(pos, n.radius * (n.nav?.tight ?? 1), obs, bound);
      n.x = pos.x;
      n.z = pos.z;
    }
  }

  /** Лавовый голем жжёт рядом, «Гнев камня» — раз в 4 с сотрясает землю. */
  private golemPerks(n: Minion, owner: Player, enemies: Target[], dt: number) {
    n.lavaT = (n.lavaT ?? 0.5) - dt;
    n.quakeT = (n.quakeT ?? 2) - dt;
    this.minionStrike = true;
    if (has(owner, 's_lava') && n.lavaT <= 0) {
      n.lavaT = 0.5;
      for (const t of enemies) {
        if (Math.hypot(t.x - n.x, t.z - n.z) - t.rad < 2.8) {
          this.hit(owner, t, kv(this, owner, 's_lava') / 100);
          this.kindle(owner, t, 0.7);
        }
      }
    }
    if (has(owner, 's_titan') && n.quakeT <= 0 && enemies.some((t) => Math.hypot(t.x - n.x, t.z - n.z) - t.rad < 3.4)) {
      n.quakeT = 4;
      this.tagged('heavy', () => {
        for (const t of enemies) if (Math.hypot(t.x - n.x, t.z - n.z) - t.rad < 4) this.hit(owner, t, kv(this, owner, 's_titan') / 100, { stun: this.phase === 'duel' ? 0.3 : 0.7 });
      });
      this.events.push({ e: 'natk', id: n.id });
      this.events.push({ e: 'fx', k: 'titan', x: r2(n.x), z: r2(n.z), r: 4, id: n.id });
    }
    this.minionStrike = false;
  }

  /** Шаг помощника к точке; упёрся в препятствие — обходит. */
  private minionStep(n: Minion, pos: { x: number; z: number }, gx: number, gz: number, dt: number) {
    const way = navigate((n.nav ??= newNav()), n.x, n.z, n.radius, n.speed, gx, gz, this.obstacles, this.bound, dt) ?? { x: gx, z: gz };
    const dx = way.x - n.x;
    const dz = way.z - n.z;
    const d = Math.hypot(dx, dz) || 0.01;
    pos.x += (dx / d) * n.speed * dt;
    pos.z += (dz / d) * n.speed * dt;
    n.rot = Math.atan2(dx, dz);
  }

  fireProj(p: Player, kind: ProjKind, dx: number, dz: number, speed: number, range: number, mult: number, r: number, explodeR: number): Proj {
    const roll = mult > 0 ? this.rollDamage(p, mult) : { v: 0, crit: false };
    const pr: Proj = {
      id: this.nextId++,
      kind,
      owner: p.id,
      team: 'p',
      x: p.x + dx * 0.6,
      z: p.z + dz * 0.6,
      vx: dx * speed,
      vz: dz * speed,
      life: range / speed,
      dmg: roll.v,
      crit: roll.crit,
      r,
      explodeR,
      hit: new Set(),
      tag: this.tag,
      basic: this.basicAttack,
    };
    this.projs.set(pr.id, pr);
    return pr;
  }

  addZone(kind: ZoneKind, owner: string | null, x: number, z: number, r: number, dur: number, delay: number, dmg: number): Zone {
    const zn: Zone = { id: this.nextId++, kind, owner, x, z, r, t: 0, dur, delay, tickT: 0, fired: false, dmg, tag: this.tag };
    this.zones.set(zn.id, zn);
    return zn;
  }

  // ------------------------------------------------------------------ игроки

  /** Магический щит мага; в дуэлях он прочнее. */
  shieldMax(p: Player): number {
    return p.stats.maxHp * (this.phase.startsWith('duel') ? 0.45 : 0.3);
  }

  effectiveSpeed(p: Player): number {
    if (!p.alive || p.spectator || !canMovePhase(this.phase)) return 0;
    if (p.stunT > 0 || p.frozenT > 0 || p.massacre) return 0;
    let s = p.stats.speed;
    if (p.slowT > 0) s *= 1 - p.slowAmt;
    if (p.whirlT > 0) s *= 0.75;
    if (p.demonT > 0) s *= 1.25;
    if (p.nimT > 0) s *= 1.25;
    if (p.veilT > 0) s *= 1.15;
    if (p.beamT > 0) s *= 0.4;
    if (p.drawT > 0) s *= 0.15;
    return s;
  }

  private updatePlayers(dt: number) {
    const obs = this.obstacles;
    const bound = this.bound;
    for (const p of this.players.values()) {
      if (!p.bot && !p.connected) {
        p.input = { mx: 0, mz: 0 };
      }
      for (let i = 0; i < 5; i++) p.cds[i] = Math.max(0, p.cds[i] - dt);
      p.stunT = Math.max(0, p.stunT - dt);
      p.frozenT = Math.max(0, p.frozenT - dt);
      p.steadyT = Math.max(0, p.steadyT - dt);
      p.markT = Math.max(0, p.markT - dt);
      if (p.vulnT > 0 && (p.vulnT -= dt) <= 0) p.vulnAmt = 0;
      p.slowT = Math.max(0, p.slowT - dt);
      if (p.slowT <= 0) p.slowAmt = 0;
      p.invulnT = Math.max(0, p.invulnT - dt);
      p.warcryT = Math.max(0, p.warcryT - dt);
      p.rageT = Math.max(0, p.rageT - dt);
      p.hasteT = Math.max(0, p.hasteT - dt);
      p.echoT = Math.max(0, p.echoT - dt);
      p.demonT = Math.max(0, p.demonT - dt);
      p.beastT = Math.max(0, p.beastT - dt);
      p.beamT = Math.max(0, p.beamT - dt);
      p.drawT = Math.max(0, p.drawT - dt);
      p.faceT = Math.max(0, p.faceT - dt);
      p.nimT = Math.max(0, p.nimT - dt);
      p.riposteT = Math.max(0, p.riposteT - dt);
      p.mistT = Math.max(0, p.mistT - dt);
      p.veilT = Math.max(0, p.veilT - dt);
      p.bareT = Math.max(0, p.bareT - dt);
      p.ambushT = Math.max(0, p.ambushT - dt);
      elixirTick(this, p, dt);
      p.lastHurt += dt;

      if (!p.alive) {
        if (this.reviving(p, dt)) continue;
        if ((this.phase === 'battle' || this.phase === 'world' || this.phase === 'siege') && (p.connected || p.bot) && p.respawn > 0) {
          p.respawn -= dt;
          if (p.respawn <= 0) {
            const at = this.respawnPoint(p);
            this.resetHero(p, at.x + this.rng.range(-2, 2), at.z + this.rng.range(-1, 3), at.rot);
            p.hp = p.stats.maxHp * 0.6;
            p.invulnT = 2;
            this.events.push({ e: 'respawn', pid: p.id });
          }
        }
        continue;
      }
      if (p.spectator) continue;

      // Регенерация и щит мага
      // Зов крови: в дуэлях без ускоренного лечения, иначе почти каждая дуэль кончается его камбэком
      const bloodCall = p.cls === 'werewolf' && p.hp < p.stats.maxHp * 0.4 && this.phase !== 'duel' ? 3 : 1;
      p.hp = Math.min(p.stats.maxHp, p.hp + p.stats.regen * bloodCall * (p.path === 'grove' ? 2 : 1) * dt);
      if (p.cls === 'mage') {
        const shm = this.shieldMax(p);
        if (p.lastHurt > 4) p.shield = Math.min(shm, p.shield + shm * 0.15 * dt);
      }

      if (isCombatPhase(this.phase)) perkTick(this, p, dt);

      // Вихрь
      if (p.whirlT > 0) {
        if (has(p, 'w_vortex')) for (const t of this.targetsFor(p)) if (Math.hypot(t.x - p.x, t.z - p.z) - t.rad < pv(p, 'w_vortex')) pull(this, t, p.x, p.z, 4.2 * dt);
        p.whirlT -= dt;
        p.whirlTick -= dt;
        if (p.whirlTick <= 0) {
          p.whirlTick = 0.33;
          this.tagged('wind', () => {
            for (const t of this.targetsFor(p)) {
              if (Math.hypot(t.x - p.x, t.z - p.z) - t.rad >= 3) continue;
              this.hit(p, t, 0.55 * (1 + kv(this, p, 'w_vortex', 1) / 100));
              if (has(p, 'w_fire')) dot(this, p, t, 'burn', 3, kv(this, p, 'w_fire') / 100);
            }
          });
        }
      }

      const pos = { x: p.x, z: p.z };
      const dash = p.dash;
      if (dash) {
        pos.x += dash.vx * dt;
        pos.z += dash.vz * dt;
        dash.t -= dt;
        if (dash.kind === 'slip') {
          // Шаг сквозь тень: стены не помеха, место и удар — в slipLand
          p.x = pos.x;
          p.z = pos.z;
          if (dash.t <= 0) {
            p.dash = null;
            slipLand(this, p, dash, pos);
          }
          continue;
        }
        if (dash.kind === 'charge' || dash.kind === 'shadow' || dash.kind === 'belly') {
          const shadow = dash.kind === 'shadow';
          const belly = dash.kind === 'belly';
          for (const t of this.targetsFor(p)) {
            // Отражённый урон или конец дуэли мог оборвать рывок посреди удара
            if (p.dash !== dash) break;
            const tid = this.targetId(t);
            if (dash.hit.has(tid)) continue;
            if (Math.hypot(t.x - pos.x, t.z - pos.z) < t.rad + 1.3) {
              dash.hit.add(tid);
              if (belly) {
                // Отскакивают от живота вперёд и в сторону
                this.tagged('wind', () => this.hit(p, t, 1.35, { slow: 0.4, slowT: 1.8 }));
                const l = Math.hypot(dash.vx, dash.vz) || 1;
                const [ux, uz] = [dash.vx / l, dash.vz / l];
                const side = (t.x - p.x) * uz - (t.z - p.z) * ux >= 0 ? 1 : -1;
                pull(this, t, t.x + ux * 5 + uz * side * 3, t.z + uz * 5 - ux * side * 3, 2.6);
              } else if (shadow) this.tagged('wind', () => this.hit(p, t, p.path === 'voidlord' ? 1.45 : 1.2, { slow: 0.4, slowT: 1.5 }));
              else this.tagged('heavy', () => this.hit(p, t, 1.3, { stun: 1.1 }));
            }
          }
        }
        if (p.dash !== dash) continue;
        // Огненная дорога теневого рывка: одна полоса от начала рывка до героя, тянется следом за ним
        if (dash.kind === 'shadow' && has(p, 'h_trail') && dash.trail === undefined) {
          const zn = this.addZone('duskfire', p.id, p.x, p.z, 1.15, 2.6, 0.05, kv(this, p, 'h_trail') / 100);
          zn.tag = 'fire';
          zn.a = Math.atan2(dash.vx, dash.vz);
          zn.arc = 0;
          dash.trail = zn.id;
        }
        if (dash.t <= 0) {
          let hits = dash.hit.size;
          if (dash.kind === 'pounce') {
            // Приземление прыжка: удар по площади
            const big = has(p, 'b_crater');
            const R = big ? 3.6 : 2.6;
            const k = (this.phase === 'duel' ? 1.3 : 1.7) * (1 + kv(this, p, 'b_crater') / 100);
            this.tagged('heavy', () => {
              for (const t of this.targetsFor(p)) {
                if (Math.hypot(t.x - pos.x, t.z - pos.z) - t.rad >= R) continue;
                hits++;
                this.hit(p, t, k, { slow: 0.4, slowT: 1.5, ...(big ? { stun: this.phase === 'duel' ? 0.25 : 0.7 } : {}) });
              }
            });
            this.events.push({ e: 'fx', k: big ? 'plandbig' : 'pland', x: r2(pos.x), z: r2(pos.z), r: R, pid: p.id });
          }
          if (p.dash !== dash) continue;
          dashEnd(this, p, dash.kind, hits, pos);
          p.dash = null;
        }
      } else {
        const spd = this.effectiveSpeed(p);
        pos.x += p.input.mx * spd * dt;
        pos.z += p.input.mz * spd * dt;
        if (p.faceT <= 0 && spd > 0 && Math.hypot(p.input.mx, p.input.mz) > 0.1) p.rot = Math.atan2(p.input.mx, p.input.mz);
      }
      // Синее пламя: герой сам доворачивается к врагу
      if (p.beamT > 0) {
        const t = this.nearestTarget(p, 12);
        const want = t ? Math.atan2(t.x - pos.x, t.z - pos.z) : p.rot;
        const da = Math.atan2(Math.sin(want - p.rot), Math.cos(want - p.rot));
        p.rot += Math.max(-2.4 * dt, Math.min(2.4 * dt, da));
        p.faceT = 0.2;
      }
      resolveCollision(pos, PLAYER_RADIUS, obs, bound);
      // Турель — твёрдая: сквозь неё не пройти
      for (const n of this.minions.values()) {
        if (n.kind !== 'turret' && n.kind !== 'chest') continue;
        const ox = pos.x - n.x;
        const oz = pos.z - n.z;
        const d = Math.hypot(ox, oz);
        const min = PLAYER_RADIUS + n.radius;
        if (d < min && d > 0.0001) {
          pos.x = n.x + (ox / d) * min;
          pos.z = n.z + (oz / d) * min;
        }
      }
      p.x = pos.x;
      p.z = pos.z;
      const road = dash?.trail !== undefined ? this.zones.get(dash.trail) : undefined;
      if (road) {
        const d = Math.hypot(p.x - road.x, p.z - road.z);
        if (d > 0.3) road.a = Math.atan2(p.x - road.x, p.z - road.z);
        road.arc = r2(d);
      }
    }
  }

  /** Павшего поднимает товарищ, стоящий рядом. true — герой уже на ногах. */
  private reviving(p: Player, dt: number): boolean {
    if (this.phase !== 'battle' && this.phase !== 'world') return false;
    let rate = 0;
    let by: Player | null = null;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.spectator || (!q.bot && !q.connected) || Math.hypot(q.x - p.x, q.z - p.z) > REVIVE_R) continue;
      // Второй помощник ускоряет вполовину
      const r = 1 + pv(q, 'g_savior') / 100;
      rate = by ? Math.max(rate, r) + Math.min(rate, r) * 0.5 : r;
      if (!by || has(q, 'g_savior')) by = q;
    }
    if (!by) {
      p.rv = Math.max(0, p.rv - dt * 0.25);
      return false;
    }
    p.rv += (dt * rate) / REVIVE_TIME;
    if (p.rv < 1) return false;
    this.raise(p, by, has(by, 'g_savior') ? 0.75 : 0.5);
    if (has(by, 'g_savior')) by.hp = Math.min(by.stats.maxHp, by.hp + by.stats.maxHp * 0.2);
    return true;
  }

  /** Павший встаёт на месте: part — с какой долей здоровья. */
  raise(p: Player, by: Player, part: number) {
    p.alive = true;
    p.respawn = 0;
    this.clearStatus(p);
    p.hp = p.stats.maxHp * part;
    p.shield = p.cls === 'mage' ? this.shieldMax(p) : 0;
    p.invulnT = 2;
    p.lastHurt = 99;
    this.events.push({ e: 'raise', pid: p.id, by: by.id });
    this.msg('m.raised', { name: p.name, by: by.name }, 'good');
  }

  // ------------------------------------------------------------------ карточки и пути

  /** После волны: каждому — три карточки (после PATH_ROUND-й — два пути). */
  private enterPerks() {
    this.wipeField();
    for (const p of this.players.values()) {
      p.alive = true;
      p.spectator = false;
      p.respawn = 0;
      this.clearStatus(p);
      p.picked = '';
      p.offer = !p.path && this.round >= PATH_ROUND ? pathsOf(p.cls) : rollPerks(this.perkRng, p.cls, p.perks, p.path, this.active().length < 2);
      p.ai.tavernT = 0.8 + Math.random() * 1.6;
    }
    this.setPhase('perk', PERK_TIME);
  }

  takePerk(p: Player, id: string) {
    if (this.phase !== 'perk' || p.picked || !p.offer.includes(id)) return;
    p.picked = id;
    this.applyPerk(p, id);
    this.events.push({ e: 'perk', pid: p.id, id, r: p.perks[id] ?? 0 });
    this.dirty = true;
    // Все выбрали — короткая пауза, чтобы полюбоваться, и дальше
    if (this.active().every((q) => q.picked)) this.timer = this.pickRest();
  }

  /** Сколько длится показ выбранного: карточка вспыхнула — и дальше; путь — превращение героя целиком. */
  private pickRest(): number {
    return [...this.players.values()].some((p) => p.picked in PATHS) ? PATH_SHOW : 1.6;
  }

  private applyPerk(p: Player, id: string) {
    if (id in PATHS) p.path = id as PathId;
    else p.perks[id] = Math.min(PERK_MAX, (p.perks[id] ?? 0) + 1);
  }

  /** Случайные карточки за rounds прошедших волн (старт с середины, проверки). */
  grantPerks(p: Player, rounds: number) {
    for (let r = 1; r <= Math.min(rounds, MAX_ROUNDS - 1); r++) {
      const list = !p.path && r >= PATH_ROUND ? pathsOf(p.cls) : rollPerks(this.perkRng, p.cls, p.perks, p.path, this.active().length < 2);
      if (list.length) this.applyPerk(p, this.perkRng.pick(list));
    }
    this.dirty = true;
  }

  // ------------------------------------------------------------------ мобы

  private validTarget(id: string | null): Victim | null {
    if (!id) return null;
    if (id.startsWith('n')) {
      const n = this.minions.get(Number(id.slice(1)));
      return n && n.kind !== 'totem' ? { id, x: n.x, z: n.z, n } : null;
    }
    const p = this.players.get(id);
    return p && p.alive && !p.spectator && p.veilT <= 0 && (p.connected || p.bot) ? { id, x: p.x, z: p.z, p } : null;
  }

  private updateMobs(dt: number) {
    const obs = this.obstacles;
    const bound = this.bound;
    const mobs = [...this.mobs.values()];
    for (const m of mobs) {
      if (m.spawnT > 0) {
        m.spawnT -= dt;
        continue;
      }
      const def = MOBS[m.kind];
      m.stunT = Math.max(0, m.stunT - dt);
      m.frozenT = Math.max(0, m.frozenT - dt);
      m.slowT = Math.max(0, m.slowT - dt);
      if (m.slowT <= 0) m.slowAmt = 0;
      m.tauntT = Math.max(0, m.tauntT - dt);
      m.atkCd -= dt;
      m.slamCd -= dt;
      if (!m.hammer) m.throwCd -= dt;
      if (m.burnT > 0) m.burnT -= dt;
      if (m.bleedT > 0) m.bleedT -= dt;
      if (m.poisonT > 0) m.poisonT -= dt;
      if (m.markT > 0) m.markT -= dt;
      if (m.vulnT > 0 && (m.vulnT -= dt) <= 0) m.vulnAmt = 0;
      m.acidT = Math.max(0, m.acidT - dt);
      m.comboT -= dt;
      m.ccT -= dt;
      if (def.still) {
        updateEgg(this, m, dt);
        continue;
      }
      if (m.downT > 0) {
        updateDown(this, m, dt);
        continue;
      }
      if (m.kind === 'dragon') {
        // Дракона нельзя надолго обездвижить
        m.stunT = Math.min(m.stunT, 0.35);
        m.frozenT = Math.min(m.frozenT, 0.35);
      }
      if (m.frozenT > 0 || m.stunT > 0) {
        m.windup = -1;
        // Замах босса сбит (в воздухе и под потолком его не достать)
        if (m.act && !m.away && !m.act.fired) m.act = null;
        if (m.throwT >= 0) {
          // Замах сбит — попробует снова чуть позже
          m.throwT = -1;
          m.throwCd = 2;
        }
        continue;
      }
      // Молот в полёте: босс стоит и тянет его обратно
      if (m.hammer) {
        const h = this.projs.get(m.hammer);
        if (!h) m.hammer = 0;
        else {
          m.rot = Math.atan2(h.x - m.x, h.z - m.z);
          continue;
        }
      }
      if (m.throwT >= 0) {
        m.throwT -= dt;
        if (m.throwT < 0) this.throwHammer(m);
        continue;
      }

      m.retarget -= dt;
      let tgt = this.validTarget(m.target);
      // Моб лагеря далеко не уходит: потеряв героя за поводком, возвращается домой. Но того, кто его ударил, преследует
      // до конца — пока не падёт один из них
      if (m.foes) {
        m.foes = m.foes.filter((id) => this.validTarget(id));
        if (!m.foes.length) m.foes = undefined;
      }
      const foes = m.foes;
      if (m.home && !foes && tgt && (Math.hypot(m.x - m.home.x, m.z - m.home.z) > WORLD_LEASH || Math.hypot(tgt.x - m.x, tgt.z - m.z) > WORLD_AGGRO + 4)) {
        tgt = null;
        m.target = null;
        m.retarget = 1.2;
      }
      if (m.tauntT > 0 && this.validTarget(m.tauntBy)) tgt = this.validTarget(m.tauntBy);
      else if (!tgt || m.retarget <= 0) {
        m.retarget = 0.7;
        let best: Victim | null = null;
        let bd = Infinity;
        for (const p of this.players.values()) {
          const v = this.validTarget(p.id);
          if (!v) continue;
          if (foes ? !foes.includes(p.id) : m.home && (Math.hypot(p.x - m.x, p.z - m.z) > WORLD_AGGRO || Math.hypot(p.x - m.home.x, p.z - m.home.z) > WORLD_LEASH)) continue;
          const d = Math.hypot(p.x - m.x, p.z - m.z) * (p.cls === 'warrior' ? 0.85 : 1);
          if (d < bd) {
            bd = d;
            best = v;
          }
        }
        for (const n of this.minions.values()) {
          if (n.kind === 'totem') continue;
          if (m.home && Math.hypot(n.x - m.x, n.z - m.z) > WORLD_AGGRO) continue;
          const d = Math.hypot(n.x - m.x, n.z - m.z) * (n.kind === 'golem' ? 0.6 : 1);
          if (d < bd) {
            bd = d;
            best = { id: `n${n.id}`, x: n.x, z: n.z, n };
          }
        }
        tgt = best;
      }
      m.target = tgt ? tgt.id : null;
      if (m.kind === 'dragon' && this.updateDragon(m, dt, tgt)) continue;
      if (isActor(m.kind) && updateBoss(this, m, dt, tgt)) continue;

      if (m.windup >= 0) {
        m.windup -= dt;
        if (m.windup < 0) {
          m.atkCd = def.atkCd;
          if (tgt) this.mobAttack(m, tgt);
        }
        continue;
      }

      let mx = 0;
      let mz = 0;
      // Точка, к которой моб идёт (не отступает): если упрётся — обойдёт по найденному пути
      let goX = 0;
      let goZ = 0;
      if (tgt) {
        goX = tgt.x;
        goZ = tgt.z;
        const dx = tgt.x - m.x;
        const dz = tgt.z - m.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        const nx = dx / dist;
        const nz = dz / dist;
        m.rot = Math.atan2(nx, nz);
        const reach = def.range + m.radius + (tgt.n ? tgt.n.radius : PLAYER_RADIUS);

        if (m.kind === 'troll' && m.throwCd <= 0 && dist > 4.5 && dist < 17 && tgt.p) {
          // Бросок молота: замах с подсказкой на земле, куда он полетит
          m.throwT = 0.9;
          m.throwDx = nx;
          m.throwDz = nz;
          m.throwDist = Math.min(16, Math.max(7, dist + 2.5));
          this.events.push({ e: 'fx', k: 'hwind', x: r2(m.x), z: r2(m.z), rot: r2(m.rot), r: r2(m.throwDist), id: m.id });
          continue;
        }
        const slam = m.kind === 'troll' ? { r: 4.6, mult: 1.5, cd: 7 } : def.slam;
        if (slam && m.slamCd <= 0 && dist < slam.r + 1.4) {
          m.slamCd = slam.cd;
          m.windup = 1.15;
          this.addZone('slam', null, m.x, m.z, slam.r, 0, 1.1, m.dmg * slam.mult);
          this.events.push({ e: 'matk', id: m.id });
          continue;
        }
        if (def.ranged) {
          // Камень на линии огня: стрелять бесполезно — подходим ближе, обходя его (иначе стрелок
          // вечно бьёт в камень, а герой за ним неуязвим)
          const walled = dist > 2 && dist <= def.range + 0.5 && shotBlocked(m.x, m.z, tgt.x, tgt.z, 0.15, obs);
          if (walled) {
            mx = nx;
            mz = nz;
          } else if (dist < (def.keepDist ?? 5) - 1) {
            mx = -nx;
            mz = -nz;
          } else if (dist > def.range) {
            mx = nx;
            mz = nz;
          }
          if (!walled && dist <= def.range + 0.5 && m.atkCd <= 0) {
            m.windup = def.windup;
            this.events.push({ e: 'matk', id: m.id });
            continue;
          }
        } else if (dist > reach * 0.92) {
          mx = nx;
          mz = nz;
        } else if (m.atkCd <= 0) {
          m.windup = def.windup;
          this.events.push({ e: 'matk', id: m.id });
          continue;
        }
      } else if (m.home) {
        goX = m.home.x;
        goZ = m.home.z;
        const hx = m.home.x - m.x;
        const hz = m.home.z - m.z;
        const d = Math.hypot(hx, hz);
        if (d > 2.5) {
          mx = hx / d;
          mz = hz / d;
          m.rot = Math.atan2(mx, mz);
        }
      } else {
        const d = Math.hypot(m.x, m.z);
        if (d > 4) {
          mx = -m.x / d;
          mz = -m.z / d;
        }
      }

      if (mx || mz) {
        const way = !def.flying && mx * (goX - m.x) + mz * (goZ - m.z) > 0 ? navigate((m.nav ??= newNav()), m.x, m.z, m.radius, m.speed * (m.slowT > 0 ? 1 - m.slowAmt : 1), goX, goZ, obs, bound, dt) : null;
        if (way) {
          mx = way.x - m.x;
          mz = way.z - m.z;
          m.rot = Math.atan2(mx, mz);
        }
        // Обход препятствий (летуны пролетают над ними)
        else if (!def.flying) for (const o of m.radius <= 2.6 ? obstaclesNear(obs, m.x, m.z) : obs) {
          const ox = o.x - m.x;
          const oz = o.z - m.z;
          const along = ox * mx + oz * mz;
          if (along <= 0 || along > 2.2 + o.r) continue;
          const lat = ox * mz - oz * mx;
          const clear = o.r + m.radius + 0.25;
          if (Math.abs(lat) < clear) {
            const side = lat > 0 ? -1 : 1;
            const w = (1 - Math.abs(lat) / clear) * 1.4;
            const px = mz * side;
            const pz = -mx * side;
            mx += px * w;
            mz += pz * w;
          }
        }
        const l = Math.hypot(mx, mz) || 1;
        const spd = m.speed * (m.slowT > 0 ? 1 - m.slowAmt : 1);
        m.x += (mx / l) * spd * dt;
        m.z += (mz / l) * spd * dt;
      }
    }

    // Расталкивание
    for (let i = 0; i < mobs.length; i++) {
      const a = mobs[i];
      if (!this.mobs.has(a.id) || a.away) continue;
      for (let j = i + 1; j < mobs.length; j++) {
        const b = mobs[j];
        if (b.away) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const min = a.radius + b.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < min * min) {
          const d = Math.sqrt(d2) || 0.01;
          const push = (min - d) / 2;
          const wa = MOBS[a.kind].still ? 0 : MOBS[a.kind].boss ? 0.1 : 1;
          const wb = MOBS[b.kind].still ? 0 : MOBS[b.kind].boss ? 0.1 : 1;
          a.x -= (dx / d) * push * wa;
          a.z -= (dz / d) * push * wa;
          b.x += (dx / d) * push * wb;
          b.z += (dz / d) * push * wb;
        }
      }
      // Герои не толкают боссов и не тащат мобов за собой рывком: босс — непреодолимая
      // туша (рывок в него обрывается у его края), сквозь обычных мобов рывок проходит,
      // а шагом герой лишь мягко раздвигает мелочь
      const boss = !!MOBS[a.kind].boss;
      for (const p of this.players.values()) {
        if (!p.alive || p.spectator) continue;
        const dx = a.x - p.x;
        const dz = a.z - p.z;
        const min = a.radius + PLAYER_RADIUS * 0.9;
        const d2 = dx * dx + dz * dz;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 0.01;
        if (boss) {
          // Рывок кончается у края туши, но приземление и удар в конце — как обычно (следующим тиком)
          if (p.dash) p.dash.vx = p.dash.vz = p.dash.t = 0;
          const pos = { x: a.x - (dx / d) * min, z: a.z - (dz / d) * min };
          resolveCollision(pos, PLAYER_RADIUS, obs, bound);
          p.x = pos.x;
          p.z = pos.z;
        } else if (!p.dash && !MOBS[a.kind].still) {
          a.x = p.x + (dx / d) * min;
          a.z = p.z + (dz / d) * min;
        }
      }
      const pos = { x: a.x, z: a.z };
      resolveCollision(pos, a.radius * (a.nav?.tight ?? 1), MOBS[a.kind].flying ? NO_OBSTACLES : obs, bound);
      a.x = pos.x;
      a.z = pos.z;
    }
  }

  private mobAttack(m: Mob, tgt: Victim) {
    const def = MOBS[m.kind];
    const dx = tgt.x - m.x;
    const dz = tgt.z - m.z;
    const dist = Math.hypot(dx, dz) || 0.01;
    if (def.explode) {
      // Огненный сгусток взрывается сам: урон вокруг и горящая земля
      this.burstAt(m.x, m.z, def.explode, m.dmg, 0.3);
      this.addZone('dfire', null, m.x, m.z, 1.6, 3, 0, m.dmg * 0.14);
      this.mobs.delete(m.id);
      this.events.push({ e: 'mdie', id: m.id, k: m.kind, by: null, x: r2(m.x), z: r2(m.z) });
      return;
    }
    if (def.ranged) {
      const sp = def.projSpeed ?? 12;
      this.mobProj(m, m.kind === 'spitter' ? 'flame' : m.kind === 'necro' ? 'gbolt' : 'earrow', dx / dist, dz / dist, sp, (def.range + 3) / sp, m.dmg, 0.3);
    } else {
      const reach = def.range + m.radius + (tgt.n ? tgt.n.radius : PLAYER_RADIUS) + 0.6;
      const v = m.dmg * this.rng.range(0.9, 1.1);
      if (dist <= reach && tgt.p && !this.damagePlayer(tgt.p, v, false, null)) return;
      this.events.push({ e: 'hit', x: r2(m.x + (dx / dist) * m.radius), z: r2(m.z + (dz / dist) * m.radius), k: m.kind });
      if (dist > reach || tgt.p) return;
      if (tgt.n) this.damageMinion(tgt.n, v, false);
    }
  }

  /** Снаряд моба по направлению. */
  mobProj(m: Mob, kind: ProjKind, dx: number, dz: number, speed: number, life: number, dmg: number, r: number): Proj {
    const pr: Proj = {
      id: this.nextId++,
      kind,
      owner: null,
      team: 'm',
      x: m.x + dx * (m.radius * 0.5 + 0.35),
      z: m.z + dz * (m.radius * 0.5 + 0.35),
      vx: dx * speed,
      vz: dz * speed,
      life,
      dmg,
      crit: false,
      r,
      explodeR: 0,
      hit: new Set(),
    };
    this.projs.set(pr.id, pr);
    return pr;
  }

  // ------------------------------------------------------------------ снаряды и зоны

  /** Босс бросает молот: тот летит по прямой и возвращается, раня каждого героя на пути. */
  private throwHammer(m: Mob) {
    const speed = 17;
    const pr: Proj = {
      id: this.nextId++,
      kind: 'hammer',
      owner: null,
      team: 'm',
      x: m.x + m.throwDx * (m.radius + 0.4),
      z: m.z + m.throwDz * (m.radius + 0.4),
      vx: m.throwDx * speed,
      vz: m.throwDz * speed,
      life: m.throwDist / speed,
      // Столько же, сколько удар по площади вокруг босса
      dmg: m.dmg * 1.5,
      crit: false,
      r: 1.1,
      explodeR: 0,
      hit: new Set(),
      boomerang: { mob: m.id, back: false, t: 0 },
    };
    this.projs.set(pr.id, pr);
    m.hammer = pr.id;
    this.events.push({ e: 'fx', k: 'hthrow', x: r2(m.x), z: r2(m.z), rot: r2(m.rot), id: m.id });
  }

  /** Полёт молота босса: туда и обратно, сквозь препятствия. */
  private updateHammer(pr: Proj, dt: number): boolean {
    const b = pr.boomerang!;
    b.t += dt;
    const boss = this.mobs.get(b.mob);
    if (!boss) {
      this.events.push({ e: 'hit', x: r2(pr.x), z: r2(pr.z), k: 'hammer' });
      return true;
    }
    if (!b.back && pr.life <= 0) {
      b.back = true;
      this.events.push({ e: 'fx', k: 'hturn', x: r2(pr.x), z: r2(pr.z) });
    }
    if (b.back) {
      // Притягивается к боссу, ускоряясь
      const dx = boss.x - pr.x;
      const dz = boss.z - pr.z;
      const d = Math.hypot(dx, dz) || 0.001;
      if (d < boss.radius + 0.5 || b.t > 6) {
        boss.hammer = 0;
        boss.throwCd = 6 + this.rng.next() * 5;
        boss.atkCd = Math.max(boss.atkCd, 0.6);
        this.events.push({ e: 'fx', k: 'hcatch', x: r2(boss.x), z: r2(boss.z), id: boss.id });
        return true;
      }
      const sp = Math.min(24, 12 + b.t * 6);
      pr.vx = (dx / d) * sp;
      pr.vz = (dz / d) * sp;
    }
    for (const p of this.players.values()) {
      if (!p.alive || p.spectator || pr.hit.has(p.id)) continue;
      if (Math.hypot(p.x - pr.x, p.z - pr.z) < PLAYER_RADIUS + pr.r) {
        pr.hit.add(p.id);
        if (!this.damagePlayer(p, pr.dmg * this.rng.range(0.9, 1.1), false, null)) continue;
        p.stunT = Math.max(p.stunT, 0.35);
        this.events.push({ e: 'hit', x: r2(p.x), z: r2(p.z), k: 'hammer' });
      }
    }
    for (const n of [...this.minions.values()]) {
      const key = `n${n.id}`;
      if (n.kind === 'totem' || pr.hit.has(key)) continue;
      if (Math.hypot(n.x - pr.x, n.z - pr.z) < n.radius + pr.r) {
        pr.hit.add(key);
        this.damageMinion(n, pr.dmg, false);
      }
    }
    return false;
  }

  private updateProjectiles(dt: number) {
    const obs = this.obstacles;
    for (const pr of [...this.projs.values()]) {
      pr.x += pr.vx * dt;
      pr.z += pr.vz * dt;
      pr.life -= dt;
      if (pr.boomerang) {
        if (this.updateHammer(pr, dt)) this.projs.delete(pr.id);
        continue;
      }
      let done = false;
      if (pr.team === 'p') {
        const owner = pr.owner ? this.players.get(pr.owner) : undefined;
        if (!owner) {
          this.projs.delete(pr.id);
          continue;
        }
        // Полумесяц описал дугу и возвращается к ближайшему врагу
        if (pr.turn !== undefined) {
          pr.turn -= dt;
          if (pr.turn > 0) continue;
          pr.turn = undefined;
          let q: Target | null = null;
          let bd = 7;
          for (const t of this.targetsFor(owner)) {
            const d = Math.hypot(t.x - pr.x, t.z - pr.z);
            if (d < bd) {
              bd = d;
              q = t;
            }
          }
          if (!q) {
            this.projs.delete(pr.id);
            continue;
          }
          const sp = Math.hypot(pr.vx, pr.vz);
          pr.vx = ((q.x - pr.x) / (bd || 1)) * sp;
          pr.vz = ((q.z - pr.z) / (bd || 1)) * sp;
          pr.life = bd / sp + 0.25;
          pr.hit.clear();
        }
        for (const t of this.targetsFor(owner)) {
          const tid = this.targetId(t);
          if (pr.hit.has(tid)) continue;
          if (Math.hypot(t.x - pr.x, t.z - pr.z) < t.rad + pr.r) {
            pr.hit.add(tid);
            if (pr.explodeR > 0) this.explode(pr, owner);
            else {
              // Увернулся — снаряд летит дальше
              if (t.kind === 'p' && !pr.unit && t.p.invulnT <= 0 && this.evades(t.p, owner.id)) continue;
              if (pr.unit) this.unitStrike(t, pr.dmg);
              else {
                this.minionStrike = !!pr.fromMinion;
                // Соколиный глаз: издалека больнее
                const far = owner.path === 'hawkeye' && pr.kind !== 'dawnarrow' && !pr.fromMinion && Math.hypot(t.x - owner.x, t.z - owner.z) > 7 ? 1.2 : 1;
                let landed = false;
                this.tagged(pr.tag ?? null, () => (landed = this.hit(owner, t, 0, undefined, { v: pr.dmg * far, crit: pr.crit })));
                this.minionStrike = false;
                if (landed) projHit(this, owner, pr, t);
              }
              this.events.push({ e: 'hit', x: r2(pr.x), z: r2(pr.z), k: pr.kind });
            }
            done = true;
            // Полумесяц отскакивает к ближайшему новому врагу
            if ((pr.bounces ?? 0) + (pr.keen ?? 0) > 0) {
              let next: Target | null = null;
              let bd = 6.5;
              for (const q of this.targetsFor(owner)) {
                if (pr.hit.has(this.targetId(q))) continue;
                const d = Math.hypot(q.x - pr.x, q.z - pr.z);
                if (d < bd) {
                  bd = d;
                  next = q;
                }
              }
              if (next) {
                const sp = Math.hypot(pr.vx, pr.vz);
                pr.vx = ((next.x - pr.x) / bd) * sp;
                pr.vz = ((next.z - pr.z) / bd) * sp;
                pr.life = bd / sp + 0.2;
                if (pr.bounces) pr.bounces--;
                else pr.keen!--;
                if (!has(owner, 'h_bounce')) pr.dmg *= 0.85;
                done = false;
              } else if (pr.keen) {
                pr.keen--;
                pr.turn = 0.12;
                if (!pr.back) pr.dmg *= 0.6 * duelCard(this, pr.kind === 'coin' ? 't_hop' : 'h_bounce');
                pr.back = true;
                done = false;
              }
            }
            // Пробивает насквозь
            if (pr.pierce && pr.pierce > 0) {
              pr.pierce--;
              done = false;
              // «Сквозной выстрел»: каждому следующему — на треть меньше
              if (pr.kind === 'arrow' || pr.kind === 'blastarrow') pr.dmg *= 0.67;
              // Разрывная стрела рвётся о первого же врага, а древко летит дальше
              if (pr.kind === 'blastarrow') {
                projEnd(this, owner, pr);
                pr.end = undefined;
                pr.kind = 'arrow';
              }
              continue;
            }
            break;
          }
        }
        // За фениксом тянется дорога огня
        const road = pr.road === undefined ? undefined : this.zones.get(pr.road);
        if (road) road.arc = r2(Math.hypot(pr.x - road.x, pr.z - road.z));
        if (!done && ((!pr.ghost && pr.kind !== 'phoenix' && hitsSolid(pr.x, pr.z, pr.r * 0.5, obs)) || pr.life <= 0)) {
          if (pr.explodeR > 0) this.explode(pr, owner);
          else if (pr.life > 0) this.events.push({ e: 'hit', x: r2(pr.x), z: r2(pr.z), k: pr.kind });
          done = true;
        }
        if (done) projEnd(this, owner, pr);
      } else {
        // Череп некроманта летит за героем, но поворачивает лениво
        if (pr.seek) {
          const q = this.players.get(pr.seek);
          if (q && q.alive) {
            const w = Math.atan2(pr.vx, pr.vz);
            let da = Math.atan2(q.x - pr.x, q.z - pr.z) - w;
            da = Math.atan2(Math.sin(da), Math.cos(da));
            const sp = Math.hypot(pr.vx, pr.vz);
            const a = w + Math.max(-1.7 * dt, Math.min(1.7 * dt, da));
            pr.vx = Math.sin(a) * sp;
            pr.vz = Math.cos(a) * sp;
          }
        }
        for (const p of this.players.values()) {
          if (!p.alive || p.spectator) continue;
          // Серп рыцаря проходит насквозь — каждого ранит один раз
          if (pr.hit.has(p.id)) continue;
          if (Math.hypot(p.x - pr.x, p.z - pr.z) < PLAYER_RADIUS + pr.r) {
            // Увернулся — снаряд летит дальше
            const inv = p.invulnT > 0;
            if (!this.damagePlayer(p, pr.dmg * this.rng.range(0.9, 1.1), false, null) && !inv) {
              pr.hit.add(p.id);
              continue;
            }
            this.events.push({ e: 'hit', x: r2(pr.x), z: r2(pr.z), k: pr.kind });
            if (pr.kind === 'crescent') {
              pr.hit.add(p.id);
              p.slowT = Math.max(p.slowT, 1.2);
              p.slowAmt = Math.max(p.slowAmt, 0.35);
              continue;
            }
            done = true;
            break;
          }
        }
        if (!done) {
          for (const n of this.minions.values()) {
            if (n.kind === 'totem') continue;
            if (Math.hypot(n.x - pr.x, n.z - pr.z) < n.radius + pr.r) {
              this.damageMinion(n, pr.dmg, false);
              this.events.push({ e: 'hit', x: r2(pr.x), z: r2(pr.z), k: pr.kind });
              done = true;
              break;
            }
          }
        }
        if (!done && (hitsSolid(pr.x, pr.z, pr.r * 0.5, obs) || pr.life <= 0)) done = true;
        // Плевок огнеплюя оставляет лужицу огня
        if (done && pr.kind === 'flame') this.addZone('dfire', null, pr.x, pr.z, 1.3, 2.5, 0, pr.dmg * 0.16);
      }
      if (done) this.projs.delete(pr.id);
    }
  }

  private explode(pr: Proj, owner: Player) {
    const small = pr.kind === 'firelet';
    this.tagged('fire', () => {
      for (const t of this.targetsFor(owner)) {
        if (Math.hypot(t.x - pr.x, t.z - pr.z) - t.rad < pr.explodeR) this.hit(owner, t, small ? kv(this, owner, 'm_split') / 100 : 2.0);
      }
    });
    this.events.push({ e: 'fx', k: small ? 'lavapop' : 'explode', x: r2(pr.x), z: r2(pr.z), r: pr.explodeR });
    if (small) return;
    // Паутину паучихи выжигает взрывом
    for (const z of [...this.zones.values()]) if (z.kind === 'web' && Math.hypot(z.x - pr.x, z.z - pr.z) < z.r + pr.explodeR * 0.7) burnWeb(this, z);
    const sea = kv(this, owner, 'm_inferno') / 100;
    this.addZone('burn', owner.id, pr.x, pr.z, 2.2 + sea * 0.7, 2.5 + sea * 0.5, 0, 0.22 * (1 + sea) * (owner.path === 'pyro' ? 1.5 : 1)).tag = 'fire';
    // Тройное пламя: шар раскалывается, осколки летят дальше веером
    if (has(owner, 'm_split')) {
      const base = Math.atan2(pr.vx, pr.vz);
      for (const off of [-0.75, 0, 0.75]) {
        const c = this.fireProj(owner, 'firelet', Math.sin(base + off), Math.cos(base + off), 11, 4.6, 0, 0.3, 1.9);
        c.x = pr.x + Math.sin(base + off) * 0.9;
        c.z = pr.z + Math.cos(base + off) * 0.9;
        c.tag = 'fire';
        for (const t of this.targetsFor(owner)) if (Math.hypot(t.x - pr.x, t.z - pr.z) - t.rad < 1) c.hit.add(this.targetId(t));
      }
    }
  }

  private updateZones(dt: number) {
    for (const zn of [...this.zones.values()]) {
      zn.t += dt;
      const owner = zn.owner ? this.players.get(zn.owner) : undefined;
      // Притяжение метеора и магнитная бомба стягивают врагов ещё до удара
      if (owner && zn.t < zn.delay && ((zn.kind === 'meteor' && has(owner, 'm_gravity')) || (zn.kind === 'bomb' && has(owner, 'd_magnet')))) {
        const reach = pv(owner, zn.kind === 'meteor' ? 'm_gravity' : 'd_magnet');
        for (const t of this.targetsFor(owner)) if (Math.hypot(t.x - zn.x, t.z - zn.z) - t.rad < reach) pull(this, t, zn.x, zn.z, 6 * dt);
      }
      if (zn.t < zn.delay) continue;
      this.tag = zn.tag ?? null;
      if (updatePerkZone(this, zn, dt) || updateBossZone(this, zn, dt)) {
        this.tag = null;
        continue;
      }
      switch (zn.kind) {
        case 'meteor':
          if (!zn.fired) {
            zn.fired = true;
            // Метеор не критует: иначе на поздних уровнях он сносит толпу с одного удара
            if (owner) for (const t of this.targetsFor(owner)) if (Math.hypot(t.x - zn.x, t.z - zn.z) - t.rad < zn.r) this.hit(owner, t, 0, { stun: 1.2 }, this.rollDamage(owner, zn.dmg, false));
            this.events.push({ e: 'fx', k: 'meteor', x: r2(zn.x), z: r2(zn.z), r: zn.r });
            for (const z of [...this.zones.values()]) if (z.kind === 'web' && Math.hypot(z.x - zn.x, z.z - zn.z) < z.r + zn.r) burnWeb(this, z);
            if (owner && has(owner, 'm_gravity')) this.addZone('lava', owner.id, zn.x, zn.z, 3.2, 3.5, 0.1, 0.13 * duelCard(this, 'm_gravity') * (owner.path === 'pyro' ? 1.5 : 1)).tag = 'fire';
          }
          if (zn.t > zn.delay + 0.15) this.zones.delete(zn.id);
          break;
        case 'bomb':
          if (!zn.fired && zn.t >= zn.delay) {
            zn.fired = true;
            const duel = this.phase === 'duel';
            if (owner) for (const t of this.targetsFor(owner)) if (Math.hypot(t.x - zn.x, t.z - zn.z) - t.rad < zn.r) this.hit(owner, t, zn.dmg, { stun: duel ? 0.5 : 0.8 });
            this.events.push({ e: 'fx', k: 'explode', x: r2(zn.x), z: r2(zn.z), r: zn.r });
            // Кассетная бомба: малые бомбы кольцом
            const n = owner ? pv(owner, 'd_cluster') : 0;
            for (let i = 0; i < n; i++) {
              const a = (i / n) * Math.PI * 2 + 0.4;
              this.addZone('rocketfall', owner!.id, zn.x + Math.cos(a) * 3.1, zn.z + Math.sin(a) * 3.1, 1.8, 0, 0.45 + i * 0.07, 0.9 * duelCard(this, 'd_cluster')).tag = 'heavy';
              this.events.push({ e: 'fx', k: 'bomblet', fx: r2(zn.x), fz: r2(zn.z), x: r2(zn.x + Math.cos(a) * 3.1), z: r2(zn.z + Math.sin(a) * 3.1), pid: owner!.id });
            }
          }
          if (zn.t > zn.delay + 0.15) this.zones.delete(zn.id);
          break;
        case 'slam':
          if (!zn.fired) {
            zn.fired = true;
            for (const p of this.players.values()) {
              if (p.alive && !p.spectator && Math.hypot(p.x - zn.x, p.z - zn.z) < zn.r + PLAYER_RADIUS) {
                if (this.damagePlayer(p, zn.dmg, false, null)) p.stunT = Math.max(p.stunT, 0.6);
              }
            }
            for (const n of [...this.minions.values()]) {
              if (n.kind !== 'totem' && Math.hypot(n.x - zn.x, n.z - zn.z) < zn.r + n.radius) this.damageMinion(n, zn.dmg, false);
            }
            this.events.push({ e: 'fx', k: 'slam', x: r2(zn.x), z: r2(zn.z), r: zn.r });
          }
          this.zones.delete(zn.id);
          break;
        case 'boulder':
          // Камень катапульты или требушета: урон врагам владельца вокруг, сооружениям — больше
          if (!zn.fired) {
            zn.fired = true;
            const vsBuild = zn.a ?? 1;
            if (zn.owner) for (const t of this.siegeEnemies(zn.owner)) if (Math.hypot(t.x - zn.x, t.z - zn.z) - t.rad < zn.r) this.unitStrike(t, zn.dmg * (t.kind === 'n' && t.n.u && STRUCTURES.includes(t.n.u.kind) ? vsBuild : 1));
            this.events.push({ e: 'fx', k: 'explode', x: r2(zn.x), z: r2(zn.z), r: zn.r });
          }
          this.zones.delete(zn.id);
          break;
        case 'dball':
          // Огненный шар дракона упал: взрыв и горящий след
          if (!zn.fired) {
            zn.fired = true;
            this.burstAt(zn.x, zn.z, zn.r, zn.dmg, 0.3);
            this.addZone('dfire', null, zn.x, zn.z, DRAGON.lob.fireR, DRAGON.lob.fireDur, 0, (zn.dmg / DRAGON.lob.dmg) * DRAGON.lob.fireDmg);
          }
          this.zones.delete(zn.id);
          break;
        case 'dfire':
        case 'breath': {
          zn.tickT -= dt;
          if (zn.tickT <= 0) {
            zn.tickT = zn.kind === 'breath' ? DRAGON.breath.tick : 0.5;
            const inside = (x: number, z: number, rad: number) => {
              const dx = x - zn.x;
              const dz = z - zn.z;
              const d = Math.hypot(dx, dz);
              if (d - rad > zn.r) return false;
              if (zn.kind !== 'breath') return true;
              if (d < 1.2) return true;
              let da = Math.atan2(dx, dz) - (zn.a ?? 0);
              da = Math.atan2(Math.sin(da), Math.cos(da));
              return Math.abs(da) < (zn.arc ?? 0.6) + rad / d;
            };
            for (const p of this.players.values()) {
              if (p.alive && !p.spectator && inside(p.x, p.z, PLAYER_RADIUS)) this.damagePlayer(p, zn.dmg * this.rng.range(0.9, 1.1), false, null);
            }
            for (const n of [...this.minions.values()]) {
              if (n.kind !== 'totem' && inside(n.x, n.z, n.radius)) this.damageMinion(n, zn.dmg, false);
            }
          }
          if (zn.t >= zn.dur) this.zones.delete(zn.id);
          break;
        }
        case 'rain':
        case 'burn': {
          // Ищущий ливень ползёт за врагами
          if (zn.kind === 'rain' && owner && has(owner, 'a_hunt')) {
            let best: Target | null = null;
            let bd = 9;
            for (const t of this.targetsFor(owner)) {
              const d = Math.hypot(t.x - zn.x, t.z - zn.z);
              if (d < bd) {
                bd = d;
                best = t;
              }
            }
            if (best && bd > 0.3) {
              const st = Math.min(bd, 2.2 * dt);
              zn.x += ((best.x - zn.x) / bd) * st;
              zn.z += ((best.z - zn.z) / bd) * st;
            }
          }
          zn.tickT -= dt;
          if (zn.tickT <= 0) {
            zn.tickT = zn.kind === 'rain' ? 0.3 : 0.5;
            if (owner && zn.kind === 'rain' && has(owner, 'a_storm') && (zn.n = (zn.n ?? 0) + 1) % 2 === 0) {
              const near = this.targetsFor(owner).filter((t) => Math.hypot(t.x - zn.x, t.z - zn.z) - t.rad < zn.r + 0.5);
              if (near.length) {
                const t = this.rng.pick(near);
                this.events.push({ e: 'fx', k: 'bolt', x: r2(t.x), z: r2(t.z), r: 1.2, pid: owner.id });
                this.hit(owner, t, kv(this, owner, 'a_storm') / 100);
              }
            }
            if (owner) {
              for (const t of this.targetsFor(owner)) {
                if (Math.hypot(t.x - zn.x, t.z - zn.z) - t.rad < zn.r) {
                  this.hit(owner, t, zn.dmg, zn.kind === 'rain' ? { slow: 0.4, slowT: 0.7 } : undefined);
                  if (zn.kind === 'burn') this.kindle(owner, t, 0.6);
                }
              }
            }
          }
          if (zn.t >= zn.dur) this.zones.delete(zn.id);
          break;
        }
      }
      this.tag = null;
    }
  }

  /** Взрыв врага по площади: урон героям и помощникам, короткое оглушение. */
  private burstAt(x: number, z: number, r: number, dmg: number, stun: number) {
    for (const p of this.players.values()) {
      if (p.alive && !p.spectator && Math.hypot(p.x - x, p.z - z) < r + PLAYER_RADIUS) {
        if (this.damagePlayer(p, dmg * this.rng.range(0.9, 1.1), false, null) && stun > 0) p.stunT = Math.max(p.stunT, stun);
      }
    }
    for (const n of [...this.minions.values()]) {
      if (n.kind !== 'totem' && Math.hypot(n.x - x, n.z - z) < r + n.radius) this.damageMinion(n, dmg, false);
    }
    this.events.push({ e: 'fx', k: 'explode', x: r2(x), z: r2(z), r });
  }

  /**
   * Умения дракона. Одиночные — укус (обычная атака) и огненный шар в каждого героя;
   * по конусу — огненное дыхание; по радиусу — удар хвостом и крыльями; издалека —
   * огненные шары, которые падают по дуге и оставляют горящий след.
   * Ниже половины здоровья — ярость: чаще шары и дыхание; рёв с подмогой тем чаще и
   * многолюднее, чем меньше у дракона здоровья.
   * Возвращает true, если дракон занят умением (и не ходит/не кусает).
   */
  private updateDragon(m: Mob, dt: number, tgt: Victim | null): boolean {
    const c = m.dcd;
    c.breath -= dt;
    c.lob -= dt;
    c.sweep -= dt;
    c.roar -= dt;
    const rage = m.hp < m.maxHp * 0.5;
    // Чем меньше у дракона здоровья, тем чаще и громче он зовёт подмогу:
    // на 70% и 35% здоровья — внеочередной рёв
    const lost = 1 - Math.max(0, m.hp) / m.maxHp;
    const step = lost >= 0.65 ? 2 : lost >= 0.3 ? 1 : 0;
    if (step > c.step) {
      c.step = step;
      c.roar = Math.min(c.roar, 0);
    }
    const sk = m.skill;
    if (sk) {
      sk.t += dt;
      if (sk.k === 'breath') {
        // Медленно ведёт струю огня за целью
        if (tgt) {
          const want = Math.atan2(tgt.x - m.x, tgt.z - m.z);
          let da = want - m.rot;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          m.rot += Math.max(-0.55 * dt, Math.min(0.55 * dt, da));
        }
        for (const zn of this.zones.values()) if (zn.kind === 'breath' && zn.owner === null && Math.hypot(zn.x - m.x, zn.z - m.z) < 0.01) zn.a = m.rot;
        if (sk.t >= DRAGON.breath.windup + DRAGON.breath.channel) m.skill = null;
      } else if (sk.k === 'lob') {
        if (sk.t >= DRAGON.lob.windup && !sk.fired) {
          sk.fired = true;
          this.dragonLob(m, rage);
        }
        if (sk.t >= DRAGON.lob.windup + 0.35) m.skill = null;
      } else if (sk.k === 'sweep') {
        if (sk.t >= DRAGON.sweep.windup + 0.25) m.skill = null;
      } else if (sk.k === 'roar') {
        if (sk.t >= 0.6 && !sk.fired) {
          sk.fired = true;
          this.dragonCall(m, lost);
        }
        if (sk.t >= DRAGON.roar.dur) m.skill = null;
      }
      return true;
    }
    if (m.windup >= 0 || !tgt) return false;
    const dist = Math.hypot(tgt.x - m.x, tgt.z - m.z);
    const near = [...this.players.values()].some((p) => p.alive && !p.spectator && Math.hypot(p.x - m.x, p.z - m.z) < DRAGON.sweep.r + 0.3);
    const start = (k: 'breath' | 'lob' | 'sweep' | 'roar') => {
      m.skill = { k, t: 0 };
      this.events.push({ e: 'matk', id: m.id });
    };
    if (c.roar <= 0) {
      c.roar = DRAGON.roar.cd * (1 - 0.55 * lost);
      start('roar');
      this.events.push({ e: 'fx', k: 'droar', x: r2(m.x), z: r2(m.z), id: m.id });
      this.msg(rage ? 'm.dragonRage' : 'm.dragonCall', null, 'bad');
      return true;
    }
    if (near && c.sweep <= 0) {
      c.sweep = DRAGON.sweep.cd;
      start('sweep');
      this.addZone('slam', null, m.x, m.z, DRAGON.sweep.r, 0, DRAGON.sweep.windup, m.dmg * DRAGON.sweep.dmg);
      return true;
    }
    if (dist < DRAGON.breath.range && c.breath <= 0) {
      c.breath = DRAGON.breath.cd * (rage ? 0.75 : 1);
      m.rot = Math.atan2(tgt.x - m.x, tgt.z - m.z);
      start('breath');
      const zn = this.addZone('breath', null, m.x, m.z, DRAGON.breath.range, DRAGON.breath.windup + DRAGON.breath.channel, DRAGON.breath.windup, m.dmg * DRAGON.breath.dmg);
      zn.a = m.rot;
      zn.arc = DRAGON.breath.arc;
      return true;
    }
    if (c.lob <= 0) {
      c.lob = DRAGON.lob.cd * (rage ? 0.7 : 1);
      m.rot = Math.atan2(tgt.x - m.x, tgt.z - m.z);
      start('lob');
      return true;
    }
    return false;
  }

  /** Огненные шары: по одному в каждого героя (с упреждением), в ярости ещё несколько вокруг. */
  private dragonLob(m: Mob, rage: boolean) {
    const L = DRAGON.lob;
    const spots: { x: number; z: number }[] = [];
    for (const p of this.players.values()) {
      if (!p.alive || p.spectator) continue;
      const lead = this.effectiveSpeed(p) * L.flight * 0.45;
      const mv = Math.hypot(p.input.mx, p.input.mz) || 1;
      spots.push({ x: p.x + (p.input.mx / mv) * lead * (p.input.mx || p.input.mz ? 1 : 0), z: p.z + (p.input.mz / mv) * lead * (p.input.mx || p.input.mz ? 1 : 0) });
      if (rage) {
        const a = this.rng.range(0, Math.PI * 2);
        spots.push({ x: p.x + Math.cos(a) * 3.5, z: p.z + Math.sin(a) * 3.5 });
      }
    }
    for (const sp of spots) {
      const pos = { x: sp.x, z: sp.z };
      resolveCollision(pos, 0.5, NO_OBSTACLES, this.bound - 1);
      this.addZone('dball', null, pos.x, pos.z, L.r, 0, L.flight, m.dmg * L.dmg);
      this.events.push({ e: 'fx', k: 'dlob', x: r2(pos.x), z: r2(pos.z), id: m.id, r: L.r });
    }
  }

  /**
   * Рёв: из пещер вылетают огненные сгустки и дракончики. lost — доля потерянного
   * здоровья: чем она больше, тем больше помощников (от 3 до 8), а после половины —
   * ещё и плюющиеся дракончики.
   */
  private dragonCall(m: Mob, lost: number) {
    const alive = [...this.mobs.values()].filter((x) => x.kind !== 'dragon').length;
    const want = 3 + Math.round(lost * 5);
    const cap = 8 + Math.round(lost * 8);
    const n = Math.max(0, Math.min(want, cap - alive));
    const kinds: MobKind[] = lost >= 0.5 ? ['ember', 'drake', 'spitter'] : ['ember', 'drake'];
    for (let i = 0; i < n; i++) {
      const a = (i / Math.max(1, n)) * Math.PI * 2;
      const k = kinds[i % kinds.length];
      this.spawnMob(k, m.x + Math.cos(a) * (m.radius + 2), m.z + Math.sin(a) * (m.radius + 2));
    }
  }

  // ------------------------------------------------------------------ снимок состояния

  snapshot(): Snapshot {
    const full = this.dirty || this.tick % 10 === 0;
    this.dirty = false;
    const P: PlayerSnap[] = [];
    for (const p of this.players.values()) {
      let st = '';
      if (p.stunT > 0) st += 's';
      if (p.frozenT > 0) st += 'f';
      if (p.whirlT > 0) st += 'w';
      if (p.invulnT > 0) st += 'i';
      if (p.warcryT > 0) st += 'c';
      if (p.hasteT > 0) st += 'h';
      if (p.rageT > 0) st += 'r';
      if (p.dash) st += 'd';
      if (p.slowT > 0) st += 'l';
      if (p.spectator) st += 'x';
      if (p.demonT > 0) st += 'm';
      if (p.beastT > 0) st += 'v';
      if (p.stormT > 0) st += 'o';
      if (p.massacre) st += 'y';
      if (p.beamT > 0) st += 'b';
      if (p.drawT > 0) st += 'a';
      if (p.vulnT > 0) st += 'u';
      if (p.veilT > 0) st += 'n';
      if (p.elixirT > 0) st += 'e';
      if (p.temperT > 0) st += 'g';
      if (p.brewT > 0) st += 'j';
      const ps: PlayerSnap = {
        id: p.id,
        n: p.name,
        c: p.cls,
        x: r2(p.x),
        z: r2(p.z),
        r: r2(p.rot),
        hp: Math.ceil(p.hp),
        mhp: Math.round(p.stats.maxHp),
        sh: Math.round(p.shield + p.guard),
        shm: Math.round((p.cls === 'mage' ? this.shieldMax(p) : 0) + p.guardMax),
        g: p.gold,
        k: p.kills,
        al: p.alive,
        rs: r2(Math.max(0, p.respawn)),
        cd: p.cds.map(r2),
        cdm: p.cdMax.map(r2),
        st,
        sp: r2(this.effectiveSpeed(p)),
        rdy: p.ready,
        con: p.connected,
        bot: p.bot,
        host: p.host,
        pw: p.pvpWins,
        pl: p.pvpLosses,
        dmg: Math.round(p.dmgDealt),
        pt: p.path ?? '',
        rv: p.alive ? 0 : r2(p.rv),
        pi: p.picked,
      };
      if (full) {
        ps.eq = p.equip;
        ps.stats = p.stats;
        ps.town = p.town;
        ps.pk = p.perks;
        ps.of = p.offer;
      }
      P.push(ps);
    }
    const M: MobSnap[] = [];
    for (const m of this.mobs.values()) {
      let st = '';
      if (m.stunT > 0) st += 's';
      if (m.frozenT > 0) st += 'f';
      if (m.slowT > 0) st += 'l';
      if (m.windup >= 0) st += 'w';
      if (m.burnT > 0) st += 'b';
      if (m.spawnT > 0) st += 'p';
      if (m.throwT >= 0) st += 't';
      if (m.hammer) st += 'h';
      if (m.bleedT > 0) st += 'e';
      if (m.poisonT > 0) st += 'o';
      if (m.vulnT > 0) st += 'v';
      if (m.downT > 0) st += 'k';
      if (m.risen) st += 'z';
      if (m.kind === 'egg' && m.hatchT < 2.5) st += 'w';
      // Умения дракона: B — дыхание, L — огненные шары, S — удар хвостом и крыльями, R — рёв
      if (m.skill) st += { breath: 'B', lob: 'L', sweep: 'S', roar: 'R' }[m.skill.k];
      M.push({ id: m.id, k: m.kind, x: r2(m.x), z: r2(m.z), r: r2(m.rot), hp: Math.max(0, Math.ceil(m.hp)), mhp: m.maxHp, st, ...(BOSS_KINDS.includes(m.kind) ? { a: m.downT > 0 ? 'down' : m.act?.k ?? '' } : {}) });
    }
    const snap: Snapshot = {
      t: 's',
      tick: this.tick,
      ph: this.phase,
      rd: this.round,
      tmr: r2(this.timer),
      ml: this.spawnQueue.length + this.mobs.size,
      mt: this.mobsTotal,
      P,
      M,
      S: [...this.minions.values()].map(
        (n): MinionSnap => ({ id: n.id, k: n.kind, o: n.owner, x: r2(n.x), z: r2(n.z), r: r2(n.rot), hp: Math.max(0, Math.ceil(n.hp)), mhp: Math.round(n.maxHp), l: r2(n.life) }),
      ),
      R: [...this.projs.values()].map((p) => ({ id: p.id, k: p.kind, x: r2(p.x), z: r2(p.z), vx: r2(p.vx), vz: r2(p.vz) })),
      Z: [...this.zones.values()].map((z) => ({ id: z.id, k: z.kind, x: r2(z.x), z: r2(z.z), r: z.r, t: r2(z.t), dur: z.dur, delay: z.delay, ...(z.a !== undefined ? { a: r2(z.a), arc: z.arc } : {}) })),
      E: this.events,
      duel: isArenaPhase(this.phase) && this.duels[this.duelIdx] ? { a: this.duels[this.duelIdx][0], b: this.duels[this.duelIdx][1], idx: this.duelIdx, total: this.duels.length } : null,
      full,
    };
    if (full && (this.phase === 'tavern' || this.phase === 'world' || this.phase === 'siege_shop')) snap.shop = this.shop;
    if (this.phase === 'world') snap.sr = Math.ceil(this.shopT);
    if (full) snap.df = this.difficulty;
    if (isSiegePhase(this.phase) && this.sieges[this.siegeIdx]) {
      const s = this.sieges[this.siegeIdx];
      snap.sg = { a: s.a, d: s.d, cap: r2(this.siegeCap), i: this.siegeIdx, k: s.k };
      snap.sl = this.sieges.map((q) => ({ ...q }));
      if (this.phase === 'siege_shop') snap.nx = this.upcoming();
    }
    if (this.phase === 'siege_prep') snap.tg = Object.fromEntries(this.siegeTargets);
    if (this.result) snap.result = this.result;
    if (this.paused) snap.pz = true;
    if (this.saved) snap.sv = { rd: this.saved.rd, at: this.saved.at, c: this.saved.H.map((h) => h.c) };
    this.events = [];
    return snap;
  }
}
