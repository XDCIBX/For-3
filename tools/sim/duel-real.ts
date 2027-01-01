// Дуэли героев настоящих игр: полные игры ботов дают героев ровно такими, какими они вышли на арену (вещи, дома, карточки,
// путь), затем случайные пары разных классов с одной волны бьются тысячи раз. Самая честная доля побед класса: сами полные игры
// дают её с ошибкой ±9 %, а ровные комплекты (duels.ts) не похожи на то, что носят на деле.
// Запуск из shared/: npx tsx ../tools/sim/duel-real.ts     SEED=2 — другие игры; GATHER=60, FIGHT=45 — секунд на игры и на дуэли.
// TUNE=5 — ещё и подобрать по этим героям DUEL_POWER, DUEL_GROW и DUEL_PAIR (столько кругов по FIGHT секунд; три четверти дуэлей — герои игр
// с вещами равной цены, четверть — каждый в лучшем для себя комплекте одной редкости) и записать их в balance.ts. Ровные комплекты после этого проверить: duels.ts.
// ONLY=trader — подбирать только этот класс, чужие числа не трогать.
import { clsOf, duel, pathOf, PATH_IDS, type Spec } from './duel-lab';
import { BUILDS } from './duel-sets';
import { PATHS } from '../../shared/src/data/perks';
import { fork } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { DUEL_GROW, DUEL_PAIR, DUEL_POWER } from '../../shared/src/data/balance';
import { Game, type Player } from '../../shared/src/sim/game';
import { DT } from '../../shared/src/constants';
import { HERO_CLASSES, type HeroClass, type Rarity } from '../../shared/src/types';
import { computeStats } from '../../shared/src/data/items';
import { Rng } from '../../shared/src/rng';

const ROUNDS = [5, 10, 15, 20, 24];
type Hero = Pick<Player, 'equip' | 'town' | 'perks' | 'path'> & { worth: number };
type Pool = Record<number, Partial<Record<HeroClass, Hero[]>>>;
/** Волна, равные ли по цене вещи, победитель, проигравший, их пути; последнее — одинаковые комплекты (не из игры). */
type Fight = [number, boolean, HeroClass, HeroClass, string, string, boolean?];
/** Ровные комплекты для подбора: какой редкости вещи бывают на этой волне. */
const KITS: Record<number, Rarity[]> = { 5: ['common', 'rare'], 10: ['rare', 'epic'], 15: ['epic'], 20: ['epic', 'legendary'], 24: ['legendary', 'relic'] };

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

/** Дуэли героев из запаса ms миллисекунд подряд; only — только пары с вещами равной цены. */
function battle(pool: Pool, w: number, ms: number, only = false): Fight[] {
  const rng = new Rng(w), res: Fight[] = [], star = process.env.ONLY as HeroClass | undefined;
  for (let k = 0, t0 = Date.now(); Date.now() - t0 < ms; k++)
    for (const r of ROUNDS) {
      const a = star ?? rng.pick([...HERO_CLASSES]), b = rng.pick([...HERO_CLASSES]), A = pool[r]?.[a], B = pool[r]?.[b];
      if (a === b || !A || !B) continue;
      if (only && k % 4 === 1) {
        // Четверть дуэлей подбора — каждый в лучшем для себя комплекте одной редкости (у волка латы, у ворона кожа). Вес у них меньше:
        // в играх на равные деньги герои одеты почти одинаково, и ровными должны быть прежде всего такие бои
        const of = (c: HeroClass): Spec => (r > 10 ? rng.pick(PATH_IDS.filter((x) => clsOf(x) === c)) : c), rarity = rng.pick(KITS[r]), two = [of(a), of(b)];
        const { win } = duel({ s: two[0], rarity, build: rng.pick(BUILDS[two[0]]) }, { s: two[1], rarity, build: rng.pick(BUILDS[two[1]]) }, r, w * 1e6 + k * 11 + r);
        if (win === 0.5) continue;
        const [i, j] = win ? [0, 1] : [1, 0];
        res.push([r, true, clsOf(two[i]), clsOf(two[j]), pathOf(two[i]) ?? '', pathOf(two[j]) ?? '', true]);
        continue;
      }
      const even = only || k % 2 === 1, x = rng.pick(A);
      const y = even ? B.reduce((q, z) => (Math.abs(z.worth - x.worth) < Math.abs(q.worth - x.worth) ? z : q)) : rng.pick(B);
      // Кто первый в списке — по очереди: место на арене не должно решать
      const two: [HeroClass, Hero][] = k % 4 < 2 ? [[a, x], [b, y]] : [[b, y], [a, x]];
      const win = fight(w * 1e6 + k * 7 + r, r, two);
      res.push([r, even, two[win][0], two[1 - win][0], two[win][1].path ?? '', two[1 - win][1].path ?? '']);
    }
  return res;
}

type Tables = { power: Record<string, number>; grow: Record<string, number>; pair: Record<string, Record<string, number>> };
/** Круг подбора: сила бойца и пары сдвигается против их доли побед; у редких пар шаг меньше. */
function tune(res: Fight[], it: number): Tables {
  const n: Record<string, [number, number]> = {}, step = 0.3 / (1 + it * 0.35);
  const add = (k: string, win: number) => ((n[k] ??= [0, 0]), (n[k][0] += win), n[k][1]++);
  for (const [r, , wc, lc, wp, lp, kit] of res) {
    const [a, b] = [wp || wc, lp || lc];
    add(`${a}@${r}`, 1), add(`${b}@${r}`, 0), add(a, 1), add(b, 0), add(`${a}>${b}`, 1), add(`${b}>${a}`, 0);
    add(a + (kit ? '#k' : '#g'), 1), add(b + (kit ? '#k' : '#g'), 0);
  }
  const rate = (k: string) => (n[k] ? n[k][0] / n[k][1] : 0.5);
  console.log(`круг ${it}, дуэлей ${res.length}, побед % (герои игр/ровные комплекты): ` + Object.keys(DUEL_POWER).map((k) => `${k} ${Math.round(100 * rate(k))} (${Math.round(100 * rate(k + '#g'))}/${Math.round(100 * rate(k + '#k'))})`).join(' '));
  const sd = Object.keys(n).filter((k) => k.includes('>') && n[k][1] > 60).map((k) => Math.abs(rate(k) - 0.5));
  console.log(`   пары: в среднем ±${((100 * sd.reduce((q, x) => q + x, 0)) / sd.length).toFixed(1)}, вне 40–60: ${sd.filter((x) => x > 0.1).length / 2} из ${sd.length / 2}`);
  // Рост с вещами: кто к последней волне сильнее, чем был на первой, тому показатель меньше
  const [e0, e1, l0, l1] = [5, 10, 15, 24];
  const rise = (k: string) => (n[`${k}@${l1}`] ? rate(`${k}@${l1}`) - rate(`${k}@${l0}`) : rate(`${k}@${e1}`) - rate(`${k}@${e0}`));
  console.log('   рост от первой волны к последней: ' + Object.keys(DUEL_GROW).map((k) => `${k} ${Math.round(100 * rise(k))}`).join(' '));
  const star = process.env.ONLY, mine = (k: string) => !star || k === star || (PATH_IDS as readonly string[]).includes(k) && clsOf(k as Spec) === star;
  for (const k of Object.keys(DUEL_GROW).filter(mine)) DUEL_GROW[k] = Math.max(-0.35, Math.min(0.35, DUEL_GROW[k] - step * 2 * rise(k)));
  for (const k of Object.keys(DUEL_POWER).filter(mine)) DUEL_POWER[k] *= Math.exp(-step * 2 * (rate(k) - 0.5));
  for (const [a, row] of Object.entries(DUEL_PAIR)) for (const b of Object.keys(row)) {
    const x = n[`${a}>${b}`];
    if (!x || (!mine(a) && !mine(b))) continue;
    // Общий перевес бойцов уже учтён их силой — паре остаётся только своё
    // При ONLY остальные дерутся только с ним: их доля побед — про него же, а не про их силу
    const all = (k: string) => (mine(k) ? rate(k) - 0.5 : 0);
    const own = rate(`${a}>${b}`) - 0.5 - all(a) + all(b);
    row[b] = Math.min(1.4, Math.max(0.7, row[b] * Math.exp((-step * 2 * own * x[1]) / (x[1] + 120))));
  }
  return { power: DUEL_POWER, grow: DUEL_GROW, pair: DUEL_PAIR };
}
function write() {
  const file = new URL('../../shared/src/data/balance.ts', 'file://' + process.argv[1]).pathname, f = (x: number) => String(+x.toFixed(2));
  const keys = Object.keys(DUEL_POWER), line = (l: string[], t = DUEL_POWER) => '  ' + l.map((k) => `${k}: ${f(t[k])}`).join(', ') + ',\n';
  const early = keys.filter((k) => !(k in PATHS)), late = keys.filter((k) => k in PATHS);
  const power = line(early) + line(late);
  const grow = line(early, DUEL_GROW) + line(late, DUEL_GROW);
  const pair = Object.entries(DUEL_PAIR).map(([a, row]) => `  ${a}: { ${Object.entries(row).map(([b, v]) => `${b}: ${f(v)}`).join(', ')} },\n`).join('');
  let s = readFileSync(file, 'utf8');
  s = s.replace(/(export const DUEL_POWER[^\n]*= \{\n)[^]*?(\n?\};)/, (_, x) => x + power + '};');
  s = s.replace(/(export const DUEL_GROW[^\n]*= \{\n)[^]*?(\n?\};)/, (_, x) => x + grow + '};');
  s = s.replace(/(export const DUEL_PAIR[^\n]*= \{\n)[^]*?(\n?\};)/, (_, x) => x + pair + '};');
  writeFileSync(file, s);
}

if (process.env.W) {
  const w = +process.env.W + 10 * +(process.env.SEED ?? 0), ms = +(process.env.FIGHT ?? 45) * 1000;
  const pool = gather(w * 1e5, +(process.env.GATHER ?? 60) * 1000);
  if (!process.env.TUNE) process.send!(battle(pool, w, ms), () => process.exit(0));
  else {
    let it = 0;
    const go = () => process.send!(battle(pool, w + 1000 * ++it, ms, true));
    process.on('message', (m: Tables) => {
      Object.assign(DUEL_POWER, m.power);
      Object.assign(DUEL_GROW, m.grow);
      Object.assign(DUEL_PAIR, m.pair);
      go();
    });
    go();
  }
} else if (process.env.TUNE) {
  const kids = [1, 2, 3].map((w) => fork(process.argv[1], [], { env: { ...process.env, W: String(w) } }));
  void (async () => {
    for (let it = 0; it <= +process.env.TUNE!; it++) {
      const all = (await Promise.all(kids.map((k) => new Promise<Fight[]>((ok) => k.once('message', (m) => ok(m as Fight[])))))).flat();
      if (it === +process.env.TUNE!) {
        write();
        tune(all, it);
        break;
      }
      const t = tune(all, it);
      for (const k of kids) k.send(t);
    }
    for (const k of kids) k.kill();
  })();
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
    // Пути при вещах равной цены: по ним правят DUEL_POWER, если в настоящих играх путь сильнее или слабее, чем в ровных комплектах
    const late = all.filter((f) => f[1] && f[0] > 10), byPath: Record<string, [number, number]> = {};
    for (const f of late) for (const k of [4, 5] as const) if (f[k]) {
      const x = (byPath[f[k]] ??= [0, 0]);
      x[0] += k === 4 ? 1 : 0;
      x[1]++;
    }
    console.log('пути, вещи равной цены, волны 15–24: ' + Object.entries(byPath).sort((a, b) => b[1][0] / b[1][1] - a[1][0] / a[1][1]).map(([k, [w, n]]) => `${k} ${Math.round((100 * w) / n)} (${n})`).join(', '));
    // Кто кого: равные по цене вещи, волны с путями
    const pair = (a: HeroClass, b: HeroClass) => {
      const list = all.filter((f) => f[1] && f[0] > 10 && ((f[2] === a && f[3] === b) || (f[2] === b && f[3] === a)));
      return list.length ? `${Math.round((100 * list.filter((f) => f[2] === a).length) / list.length)}` : '·';
    };
    console.log('класс против класса, вещи равной цены, волны 15–24 (строка — чьи победы, %):\n' + ' '.repeat(12) + HERO_CLASSES.map((c) => c.slice(0, 6).padStart(7)).join(''));
    for (const a of HERO_CLASSES) console.log('  ' + a.padEnd(10) + HERO_CLASSES.map((b) => pair(a, b).padStart(7)).join(''));
  });
}
