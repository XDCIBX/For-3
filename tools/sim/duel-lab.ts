// Лаборатория дуэлей: общий код прогонов «каждый с каждым» на нескольких процессорах.
// Бойцы — 14 путей (или 7 классов без пути), снаряжение — подходящий комплект одной редкости, карточки —
// случайные по правилам игры. Пользуются duels.ts (замер), duel-tune.ts (подбор), duel-builds.ts (комплекты).
import { fork } from 'node:child_process';
import { cpus } from 'node:os';
import { readFileSync } from 'node:fs';
import { Game, type Player } from '../../shared/src/sim/game';
import { DUEL_GROW, DUEL_PAIR, DUEL_PATH, DUEL_POWER } from '../../shared/src/data/balance';
import { DT } from '../../shared/src/constants';
import { HERO_CLASSES, type HeroClass, type Rarity } from '../../shared/src/types';
import { COMPANION_OF, computeStats, ITEM_TEMPLATES, makeItem, RARITY, SKILL_POWER, TEMPLATE_BY_ID } from '../../shared/src/data/items';
import { PATHS, PATH_IDS, PATH_ROUND, PERK_BY_ID, rollPerks, type PathId } from '../../shared/src/data/perks';
import { Rng } from '../../shared/src/rng';
import { BUILDS } from './duel-sets';
import type { Own, Shape } from './duel-gear';
import { fly, newHands, type Pilot } from './duel-pilot';

/** Боец: путь или (до 10-й волны) просто класс. */
export type Spec = PathId | HeroClass;
export const clsOf = (s: Spec): HeroClass => (s in PATHS ? PATHS[s as PathId].cls : (s as HeroClass));
export const pathOf = (s: Spec): PathId | null => (s in PATHS ? (s as PathId) : null);
export { PATH_IDS, HERO_CLASSES };

/** Подходящие комплекты: оружие, голова, доспех, обувь, амулет, кольцо. */
export type Build = string[];

export interface Fighter {
  s: Spec;
  build: Build;
  /** 'live' — вещи и дома как в настоящих играх (duel-gear.json): у обоих одни и те же редкости, волны покупки и места. */
  rarity: Rarity | 'live';
  /** Кто управляет: бот (по умолчанию) или «человек» — см. duel-pilot.ts. */
  pilot?: Pilot;
}

let shapes: Record<string, Shape[]> | null = null;
export const gearShapes = (): Record<string, Shape[]> => (shapes ??= JSON.parse(readFileSync(new URL('./duel-gear.json', 'file://' + process.argv[1]).pathname, 'utf8')));

/** Какие вещи берёт класс в настоящих играх. */
const gearOwn = (): Own => (gearShapes() as unknown as { own: Own }).own;

/** Сила «живых» вещей волны — в тех же единицах, что gearLevel в balance.ts. */
export function liveLevel(round: number): number {
  const sum = Object.entries(SKILL_POWER).reduce((q, [k, v]) => (k === 'companion' ? q : q + v), 0);
  const a = gearShapes()[round];
  return a.reduce((q, x) => q + Object.entries(x.gear).reduce((w, [slot, [rar, at]]) => w + SKILL_POWER[slot as keyof typeof SKILL_POWER] * RARITY[rar].mult * (1 + 0.14 * (at - 1)), 0), 0) / a.length / sum;
}

/** Одеть героя по образцу: места, редкости и волны покупки — из игры, сами вещи — какие берёт этот класс, из подходящего комплекта или случайные. */
function dressLive(p: Player, s: Spec, sh: Shape, rng: Rng) {
  const build = BUILDS[s][rng.int(0, BUILDS[s].length - 1)];
  for (const [slot, [rarity, at]] of Object.entries(sh.gear)) {
    if (slot === 'companion') { p.equip.companion = makeItem(COMPANION_OF[p.cls], 'relic', at, rng); continue; }
    const own = build.map((id) => TEMPLATE_BY_ID[id]).find((t) => t.slot === slot);
    const worn = gearOwn()[p.cls]?.[slot];
    let tpl;
    if (worn && rng.next() < 0.6) {
      let x = rng.next() * Object.values(worn).reduce((q, n) => q + n, 0);
      for (const [id, n] of Object.entries(worn)) if ((x -= n) <= 0) { tpl = TEMPLATE_BY_ID[id]; break; }
    }
    tpl ??= own && rng.next() < 0.4 ? own : rng.pick(ITEM_TEMPLATES.filter((t) => t.slot === slot && !t.only && (!t.cls || t.cls === p.cls)));
    p.equip[tpl.slot] = makeItem(tpl, rarity, at, rng);
  }
}
export interface Job {
  a: Fighter;
  b: Fighter;
  round: number;
  n: number;
  seed: number;
  /** С какой волны карточки (по умолчанию — все за прошедшие волны); 0 — без карточек. */
  cards?: number;
}
export interface Res {
  /** Победы первого (ничья — половина). */
  w: number;
  n: number;
  draws: number;
  time: number;
}

/** Карточки, как их берёт бот: чаще своё и начатое. */
export function cards(p: Player, rounds: number, path: PathId | null, rng: Rng) {
  p.perks = {};
  p.path = null;
  for (let r = 1; r <= rounds; r++) {
    if (r === PATH_ROUND && path) {
      p.path = path;
      continue;
    }
    const list = rollPerks(rng, p.cls, p.perks, p.path);
    if (!list.length) continue;
    const w = list.map((id) => (PERK_BY_ID[id].cls ? 1 : 0.7) * (p.perks[id] ? 1.6 : 1) * (0.5 + rng.next()));
    const id = list[w.indexOf(Math.max(...w))];
    p.perks[id] = (p.perks[id] ?? 0) + 1;
  }
}

export function duel(a: Fighter, b: Fighter, round: number, seed: number, nCards = round - 1): { win: number; time: number } {
  const g = new Game(seed);
  const order = seed % 2 ? [b, a] : [a, b];
  const rng = new Rng(seed * 7 + 3);
  const ps = order.map((f) => {
    const p = g.addBot() as Player;
    p.cls = clsOf(f.s);
    if (f.rarity === 'live') {
      const all = gearShapes()[round];
      dressLive(p, f.s, all[(seed * 31) % all.length], rng);
      return p;
    }
    for (const id of f.build) {
      const it = makeItem(TEMPLATE_BY_ID[id], f.rarity, round);
      p.equip[it.slot] = it;
    }
    // Спутник — только реликвия: к полному комплекту реликвий, с волн, где он уже продаётся
    if (round > 10 && f.rarity === 'relic') p.equip.companion = makeItem(COMPANION_OF[p.cls], 'relic', round);
    return p;
  });
  // Третий герой смотрит с трибуны — как в игре: его не должны задевать ни умения, ни прицел
  if (process.env.WATCH) (g.addBot() as Player).cls = HERO_CLASSES[seed % HERO_CLASSES.length];
  g.startRound = round;
  g.startGame();
  ps.forEach((p, i) => {
    // Дома — после старта: игра начинает с пустого поселения. И к ровным комплектам — тоже, у обоих одинаковые, как бывают
    // к этой волне в играх (BARE=1 — без домов): с ними расклад другой — древо призывателя заметно сильнее
    if (gearShapes()[round] && !process.env.BARE) {
      const all = gearShapes()[round], keys = Object.keys(p.town) as (keyof typeof p.town)[];
      all[(seed * 31) % all.length].town.forEach((v, k) => (p.town[keys[k]] = v));
      p.stats = computeStats(p.cls, p.equip, p.town);
      p.hp = p.stats.maxHp;
    }
    cards(p, nCards, pathOf(order[i].s), rng);
  });
  g.timer = Math.min(g.timer, 0.05);
  const hands = ps.flatMap((p, i) => (order[i].pilot ? [{ p, h: newHands(order[i].pilot!, rng) }] : []));
  for (const { p } of hands) p.bot = false;
  let time = 0;
  while (g.phase !== 'duel_end' && time < 60) {
    for (const { p, h } of hands) fly(g, p, h, DT);
    g.update(DT);
    g.events.length = 0;
    time += DT;
  }
  const pa = ps[order.indexOf(a)];
  const pb = ps[order.indexOf(b)];
  return { win: pa.pvpWins > 0 ? 1 : pb.pvpWins > 0 ? 0 : 0.5, time };
}

function runJob(j: Job): Res {
  const r: Res = { w: 0, n: 0, draws: 0, time: 0 };
  for (let i = 0; i < j.n; i++) {
    const d = duel(j.a, j.b, j.round, j.seed + i, j.cards);
    r.w += d.win;
    r.n++;
    if (d.win === 0.5) r.draws++;
    r.time += d.time;
  }
  return r;
}

type Tables = { grow: typeof DUEL_GROW; path: typeof DUEL_PATH; power: typeof DUEL_POWER; pair: typeof DUEL_PAIR };
const isWorker = !!process.env.DUEL_WORKER;
if (isWorker) {
  process.on('message', (m: { t?: Tables; j?: Job; i?: number }) => {
    if (m.t) {
      Object.assign(DUEL_PATH, m.t.path);
      Object.assign(DUEL_GROW, m.t.grow);
      Object.assign(DUEL_POWER, m.t.power);
      Object.assign(DUEL_PAIR, m.t.pair);
    }
    if (m.j) process.send!({ i: m.i, r: runJob(m.j) });
  });
}

/** Выполнить дуэли на всех процессорах. Большие задания дробятся сами. */
export async function runAll(jobs: Job[]): Promise<Res[]> {
  const out: Res[] = jobs.map(() => ({ w: 0, n: 0, draws: 0, time: 0 }));
  const parts: { i: number; j: Job }[] = [];
  jobs.forEach((j, i) => {
    for (let k = 0; k < j.n; k += 20) parts.push({ i, j: { ...j, n: Math.min(20, j.n - k), seed: j.seed + k } });
  });
  const W = Math.min(parts.length, +(process.env.PROC ?? cpus().length));
  let next = 0;
  await Promise.all(
    Array.from({ length: W }, () => new Promise<void>((done, fail) => {
      const w = fork(process.argv[1], [], { env: { ...process.env, DUEL_WORKER: '1' } });
      const give = () => {
        if (next >= parts.length) {
          w.kill();
          done();
          return;
        }
        const k = next++;
        w.send({ j: parts[k].j, i: parts[k].i });
      };
      w.on('error', fail);
      w.on('exit', (code) => code && fail(new Error('процесс упал: ' + code)));
      w.on('message', (m: { i: number; r: Res }) => {
        const o = out[m.i];
        o.w += m.r.w;
        o.n += m.r.n;
        o.draws += m.r.draws;
        o.time += m.r.time;
        give();
      });
      w.send({ t: { path: DUEL_PATH, grow: DUEL_GROW, power: DUEL_POWER, pair: DUEL_PAIR } });
      give();
    })),
  );
  return out;
}
