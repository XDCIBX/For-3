// Дуэли героев настоящих игр: полные игры ботов дают героев ровно такими, какими они вышли на арену (вещи, дома, карточки,
// путь), затем случайные пары разных классов с одной волны бьются тысячи раз. Самая честная доля побед класса: сами полные игры
// дают её с ошибкой ±9 %, а ровные комплекты (duels.ts) не похожи на то, что носят на деле.
// Запуск из shared/: npx tsx ../tools/sim/duel-real.ts     SEED=2 — другие игры; GATHER=60, FIGHT=45 — секунд на игры и на дуэли.
import { fork } from 'node:child_process';
import { Game, type Player } from '../../shared/src/sim/game';
import { DT } from '../../shared/src/constants';
import { HERO_CLASSES, type HeroClass } from '../../shared/src/types';
import { computeStats } from '../../shared/src/data/items';
import { Rng } from '../../shared/src/rng';

const ROUNDS = [5, 10, 15, 20, 24];
type Hero = Pick<Player, 'equip' | 'town' | 'perks' | 'path'> & { worth: number };
type Pool = Record<number, Partial<Record<HeroClass, Hero[]>>>;
/** Волна, равные ли по цене вещи, победитель, проигравший. */
type Fight = [number, boolean, HeroClass, HeroClass];

/** Полные игры: герои перед первой дуэлью каждой ПвП-волны. */
function gather(seed: number, ms: number): Pool {
  const pool: Pool = {};
  for (let s = 0, t0 = Date.now(); Date.now() - t0 < ms; s++) {
    const rng = new Rng(seed + s), g = new Game(seed + s), left = [...HERO_CLASSES];
    const ps = [0, 1, 2].map(() => {
      const p = g.addBot() as Player;
      p.cls = left.splice(rng.int(0, left.length - 1), 1)[0];
      return p;
    });
    g.startGame();
    let was = '';
    for (let t = 0; g.phase !== 'gameover' && t < 9000 && g.round <= 24; t += DT) {
      g.update(DT);
      g.events.length = 0;
      if (g.phase === 'duel_intro' && was !== 'duel_intro' && was !== 'duel_end')
        for (const p of ps) {
          const worth = Object.values(p.equip).reduce((q, i) => q + (i ? i.price : 0), 0);
          ((pool[g.round] ??= {})[p.cls] ??= []).push({ equip: { ...p.equip }, town: { ...p.town }, perks: { ...p.perks }, path: p.path, worth });
        }
      was = g.phase;
    }
  }
  return pool;
}

/** Одна дуэль; номер победителя. */
function fight(seed: number, round: number, two: [HeroClass, Hero][]): number {
  const g = new Game(seed);
  const ps = two.map(([cls]) => Object.assign(g.addBot() as Player, { cls }));
  g.startRound = round;
  g.startGame();
  ps.forEach((p, i) => {
    const h = two[i][1];
    Object.assign(p, { equip: { ...h.equip }, town: { ...h.town }, perks: { ...h.perks }, path: h.path });
    p.stats = computeStats(p.cls, p.equip, p.town);
    p.hp = p.stats.maxHp;
  });
  for (let t = 0; g.phase !== 'duel' && t < 60; t += DT) g.update(DT);
  for (let t = 0; g.phase === 'duel' && t < 120; t += DT) {
    g.update(DT);
    g.events.length = 0;
  }
  return ps[0].pvpWins > ps[1].pvpWins ? 0 : 1;
}

if (process.env.W) {
  const w = +process.env.W + 10 * +(process.env.SEED ?? 0);
  const pool = gather(w * 1e5, +(process.env.GATHER ?? 60) * 1000);
  const rng = new Rng(w), res: Fight[] = [];
  for (let k = 0, t0 = Date.now(); Date.now() - t0 < +(process.env.FIGHT ?? 45) * 1000; k++)
    for (const r of ROUNDS) {
      const a = rng.pick([...HERO_CLASSES]), b = rng.pick([...HERO_CLASSES]), A = pool[r]?.[a], B = pool[r]?.[b];
      if (a === b || !A || !B) continue;
      const even = k % 2 === 1, x = rng.pick(A);
      const y = even ? B.reduce((q, z) => (Math.abs(z.worth - x.worth) < Math.abs(q.worth - x.worth) ? z : q)) : rng.pick(B);
      // Кто первый в списке — по очереди: место на арене не должно решать
      const two: [HeroClass, Hero][] = k % 4 < 2 ? [[a, x], [b, y]] : [[b, y], [a, x]];
      const win = fight(w * 1e6 + k * 7 + r, r, two);
      res.push([r, even, two[win][0], two[1 - win][0]]);
    }
  process.send!(res, () => process.exit(0));
} else {
  void Promise.all([1, 2, 3].map((w) => new Promise<Fight[]>((ok) => fork(process.argv[1], [], { env: { ...process.env, W: String(w) } }).on('message', (m) => ok(m as Fight[]))))).then((parts) => {
    const all = parts.flat();
    for (const even of [false, true]) {
      console.log(`${even ? 'вещи равной цены' : 'как есть'}: побед, % (волны ${ROUNDS.join(', ')})`);
      for (const c of HERO_CLASSES) {
        const rate = (list: Fight[]) => {
          const n = list.filter((f) => f[2] === c || f[3] === c).length;
          return `${Math.round((100 * list.filter((f) => f[2] === c).length) / Math.max(1, n))}`.padStart(4);
        };
        const mine = all.filter((f) => f[1] === even);
        console.log(`  ${c.padEnd(9)}`, ROUNDS.map((r) => rate(mine.filter((f) => f[0] === r))).join(' '), '  всего', rate(mine));
      }
    }
  });
}
