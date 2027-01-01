// Кто забирает мобов: тройки разных классов в полном комплекте одной редкости проходят волны; доли убийств, урона и
// золота каждого пути (ровно — 33 %). Запуск из shared/: npx tsx ../tools/sim/pve-share.ts
//   GAMES=2 — вместо этого полные игры с покупками (35 троек × N): убийства, богатство, победы в дуэлях;
//   SOLO=1 — каждый в одиночку: за сколько секунд чистит волну.
//   CELLS=12:epic,16:epic,18:legendary,22:legendary — волна:редкость; REPS — прогонов на тройку классов.
import { fork } from 'node:child_process';
import { cpus } from 'node:os';
import { Game, type Player } from '../../shared/src/sim/game';
import { DT } from '../../shared/src/constants';
import { HERO_CLASSES, type HeroClass, type Rarity } from '../../shared/src/types';
import { computeStats, makeItem, TEMPLATE_BY_ID } from '../../shared/src/data/items';
import { WAVE_GROW, WAVE_POWER } from '../../shared/src/data/balance';
import { pathsOf } from '../../shared/src/data/perks';
import { Rng } from '../../shared/src/rng';
import { cards, type Spec } from './duel-lab';
import { BUILDS } from './duel-sets';

interface Row { s: Spec; kills: number; dmg: number; gold: number; deaths: number; time: number; win: boolean }

function wave(trio: HeroClass[], round: number, rarity: Rarity, seed: number): Row[] {
  const g = new Game(seed);
  const rng = new Rng(seed * 13 + 1);
  const ps = trio.map((c) => {
    const p = g.addBot() as Player;
    p.cls = c;
    const s: Spec = round > 10 ? rng.pick(pathsOf(c)) : c;
    for (const id of BUILDS[s][rng.int(0, 1)]) {
      const it = makeItem(TEMPLATE_BY_ID[id], rarity, round);
      p.equip[it.slot] = it;
    }
    return { p, s, deaths: 0, was: true };
  });
  g.startRound = round;
  g.startGame();
  for (const q of ps) cards(q.p, round - 1, q.s === q.p.cls ? null : (q.s as never), rng);
  let t = 0, fight = 0;
  while (t < 300 && (g.phase === 'intro' || g.phase === 'battle')) {
    g.update(DT);
    g.events.length = 0;
    t += DT;
    if (g.phase === 'battle') fight += DT;
    for (const q of ps) {
      if (q.was && !q.p.alive) q.deaths++;
      q.was = q.p.alive;
    }
  }
  return ps.map((q) => ({ s: q.s, kills: q.p.kills, dmg: q.p.dmgDealt, gold: q.p.gold, deaths: q.deaths, time: fight, win: g.phase !== 'gameover' }));
}

/** Полная игра с 1-й волны с покупками: доли убийств и богатства (золото + цена вещей) на волнах 5…24. */
export const MARKS = [5, 10, 15, 20, 24];
export interface Mark { round: number; s: Spec; cls: HeroClass; kills: number; wealth: number; won: number; duels: number }
function fullGame(trio: HeroClass[], seed: number): Mark[] {
  const g = new Game(seed);
  const ps = trio.map((c) => {
    const p = g.addBot() as Player;
    p.cls = c;
    p.stats = computeStats(c, p.equip);
    p.hp = p.stats.maxHp;
    return p;
  });
  g.startGame();
  const rows: Mark[] = [];
  let t = 0, last = 0;
  const wealth = (p: Player) => p.gold + Object.values(p.equip).reduce((a, it) => a + (it ? it.price : 0), 0);
  while (g.phase !== 'gameover' && t < 9000 && g.round <= 24) {
    g.update(DT);
    g.events.length = 0;
    t += DT;
    if (!MARKS.includes(g.round) || g.round === last || g.phase === 'battle') continue;
    last = g.round;
    const K = ps.reduce((a, p) => a + p.kills, 0) || 1, V = ps.reduce((a, p) => a + wealth(p), 0) || 1;
    for (const p of ps) rows.push({ round: g.round, s: p.path ?? p.cls, cls: p.cls, kills: p.kills / K, wealth: wealth(p) / V, won: p.pvpWins, duels: p.pvpWins + p.pvpLosses });
  }
  return rows;
}

export type Job = { full?: boolean; trio: HeroClass[]; round: number; rarity: Rarity; seed: number };
if (process.env.PVE_WORKER)
  process.on('message', (m: { t?: [typeof WAVE_POWER, typeof WAVE_GROW]; j?: Job; i?: number }) => {
    if (m.t) {
      Object.assign(WAVE_POWER, m.t[0]);
      Object.assign(WAVE_GROW, m.t[1]);
    }
    if (m.j) process.send!({ i: m.i, r: m.j.full ? fullGame(m.j.trio, m.j.seed) : wave(m.j.trio, m.j.round, m.j.rarity, m.j.seed) });
  });

/** Все тройки классов. */
export const TRIOS: HeroClass[][] = [];
const CN = HERO_CLASSES.length;
for (let i = 0; i < CN; i++) for (let j = i + 1; j < CN; j++) for (let k = j + 1; k < CN; k++) TRIOS.push([HERO_CLASSES[i], HERO_CLASSES[j], HERO_CLASSES[k]]);

/** Прогнать задания на всех процессорах. */
export async function runPve<T>(jobs: Job[]): Promise<T[]> {
  const out: T[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: +(process.env.PROC ?? cpus().length) }, () => new Promise<void>((done) => {
    const w = fork(process.argv[1], [], { env: { ...process.env, PVE_WORKER: '1' } });
    const give = () => (next < jobs.length ? w.send({ j: jobs[next], i: next++ }) : (w.kill(), done()));
    w.on('message', (m: { i: number; r: T }) => { out[m.i] = m.r; give(); });
    w.send({ t: [WAVE_POWER, WAVE_GROW] });
    give();
  })));
  return out;
}

async function games() {
  const N = +(process.env.GAMES ?? 2);
  const jobs = Array.from({ length: N }, (_, n) => TRIOS.map((trio, i): Job => ({ full: true, trio, round: 1, rarity: 'common', seed: 9000 + n * 100 + i + +(process.env.SEED ?? 0) * 1e5 }))).flat();
  const acc: Record<string, Record<number, [number, number, number]>> = {};
  const pvp: Record<string, [number, number]> = {};
  // Дуэли по волнам: отметка снята до дуэлей своей волны, поэтому разница двух отметок — дуэли предыдущей
  const by: Record<string, Record<number, [number, number]>> = {};
  let prev: Record<string, Mark> = {};
  for (const m of (await runPve<Mark[]>(jobs)).flat()) {
    const a = ((acc[m.cls] ??= {})[m.round] ??= [0, 0, 0]);
    a[0] += m.kills; a[1] += m.wealth; a[2]++;
    if (m.round === MARKS[0]) prev[m.cls] = m;
    else {
      const p = prev[m.cls], b = ((by[m.cls] ??= {})[p?.round ?? 0] ??= [0, 0]);
      if (p) { b[0] += m.won - p.won; b[1] += m.duels - p.duels; }
      prev[m.cls] = m;
    }
    if (m.round === 24) { const x = (pvp[m.cls] ??= [0, 0]); x[0] += m.won; x[1] += m.duels; }
  }
  console.log(`полных игр ${jobs.length}: доля убийств / богатства, % (число игр)`);
  console.log(' '.repeat(12) + MARKS.map((r) => `в${r}`.padStart(14)).join('') + '   побед в дуэлях');
  for (const c of HERO_CLASSES) console.log('  ' + c.padEnd(10) + MARKS.map((r) => { const a = acc[c]?.[r]; return (a ? `${Math.round((a[0] / a[2]) * 100)}/${Math.round((a[1] / a[2]) * 100)} (${a[2]})` : '—').padStart(14); }).join('') + (pvp[c] ? `   ${Math.round((pvp[c][0] / (pvp[c][1] || 1)) * 100)} %` : ''));
  console.log('победы в дуэлях по волнам, %');
  for (const c of HERO_CLASSES) console.log('  ' + c.padEnd(10) + MARKS.slice(0, -1).map((r) => { const b = by[c]?.[r]; return (b?.[1] ? `в${r} ${Math.round((b[0] / b[1]) * 100)}` : '—').padStart(10); }).join(''));
}

async function main() {
  const cells = (process.env.CELLS ?? '8:epic,13:epic,17:epic,13:legendary,17:legendary,22:legendary').split(',').map((c) => c.split(':') as [string, Rarity]);
  const REPS = +(process.env.REPS ?? 6);
  const jobs: Job[] = [];
  for (const [r, q] of cells)
    if (process.env.SOLO) for (const c of HERO_CLASSES) for (let n = 0; n < REPS * 6; n++) jobs.push({ trio: [c], round: +r, rarity: q, seed: 4e5 + jobs.length });
    else for (const trio of TRIOS)
      for (let n = 0; n < REPS; n++) jobs.push({ trio, round: +r, rarity: q, seed: 4e5 + jobs.length });
  const out = await runPve<Row[]>(jobs);
  const acc: Record<string, Record<string, { k: number; d: number; t: number; w: number; g: number; de: number; n: number }>> = {};
  const info: Record<string, { t: number; n: number; lost: number }> = {};
  out.forEach((rows, i) => {
    const key = `${jobs[i].round}:${jobs[i].rarity}`;
    const sum = (f: (r: Row) => number) => rows.reduce((a, r) => a + f(r), 0) || 1;
    const K = sum((r) => r.kills), D = sum((r) => r.dmg), G = sum((r) => r.gold);
    const inf = (info[key] ??= { t: 0, n: 0, lost: 0 });
    inf.t += rows[0].time; inf.n++; if (!rows[0].win) inf.lost++;
    for (const r of rows) {
      const a = ((acc[r.s] ??= {})[key] ??= { k: 0, d: 0, t: 0, w: 0, g: 0, de: 0, n: 0 });
      a.k += r.kills / K; a.d += r.dmg / D; a.g += r.gold / G; a.de += r.deaths; a.n++; a.t += r.time; a.w += r.win ? 1 : 0;
    }
  });
  const keys = cells.map((c) => c.join(':'));
  if (process.env.SOLO) {
    console.log('в одиночку: секунд на волну (прошёл, %)');
    for (const s of Object.keys(acc)) console.log('  ' + s.padEnd(10) + keys.map((k) => {
      const a = acc[s][k];
      return (a ? `${(a.t / a.n).toFixed(1)} (${Math.round((a.w / a.n) * 100)})` : '—').padStart(15);
    }).join(''));
    return;
  }
  console.log('доля убийств / урона, % (ровно 33/33), в скобках — гибелей за волну');
  console.log(' '.repeat(12) + keys.map((k) => k.slice(0, 7).padStart(15)).join(''));
  for (const s of Object.keys(acc)) console.log('  ' + s.padEnd(10) + keys.map((k) => {
    const a = acc[s][k];
    return (a ? `${Math.round((a.k / a.n) * 100)}/${Math.round((a.d / a.n) * 100)} (${(a.de / a.n).toFixed(1)})` : '—').padStart(15);
  }).join(''));
  console.log('  волна, с  ' + keys.map((k) => `${(info[k].t / info[k].n).toFixed(0)}, проиграно ${info[k].lost}`.padStart(15)).join(''));
}
if (!process.env.PVE_WORKER && process.argv[1].endsWith('pve-share.ts')) void (process.env.GAMES ? games() : main());
