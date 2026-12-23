// Лаборатория дуэлей: общий код прогонов «каждый с каждым» на нескольких процессорах.
// Бойцы — 14 путей (или 7 классов без пути), снаряжение — подходящий комплект одной редкости, карточки —
// случайные по правилам игры. Пользуются duels.ts (замер), duel-tune.ts (подбор), duel-builds.ts (комплекты).
import { fork } from 'node:child_process';
import { cpus } from 'node:os';
import { Game, type Player } from '../../shared/src/sim/game';
import { DUEL_GROW, DUEL_PAIR, DUEL_PATH, DUEL_POWER } from '../../shared/src/data/balance';
import { DT } from '../../shared/src/constants';
import { HERO_CLASSES, type HeroClass, type Rarity } from '../../shared/src/types';
import { COMPANION_OF, makeItem, TEMPLATE_BY_ID } from '../../shared/src/data/items';
import { PATHS, PATH_IDS, PATH_ROUND, PERK_BY_ID, rollPerks, type PathId } from '../../shared/src/data/perks';
import { Rng } from '../../shared/src/rng';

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
  rarity: Rarity;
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
    for (const id of f.build) {
      const it = makeItem(TEMPLATE_BY_ID[id], f.rarity, round);
      p.equip[it.slot] = it;
    }
    // Спутник — только реликвия: к полному комплекту реликвий, с волн, где он уже продаётся
    if (round > 10 && f.rarity === 'relic') p.equip.companion = makeItem(COMPANION_OF[p.cls], 'relic', round);
    return p;
  });
  g.startRound = round;
  g.startGame();
  ps.forEach((p, i) => cards(p, nCards, pathOf(order[i].s), rng));
  g.timer = Math.min(g.timer, 0.05);
  let time = 0;
  while (g.phase !== 'duel_end' && time < 60) {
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
