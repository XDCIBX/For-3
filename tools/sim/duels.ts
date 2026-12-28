// Дуэли каждого с каждым: 14 путей (на волнах до 10-й — 7 классов), подходящий комплект одной редкости у обоих.
// Запуск из shared/: npx tsx ../tools/sim/duels.ts
//   CELLS=15:epic,20:legendary — волна:редкость (по умолчанию все разумные); REPS — дуэлей на пару;
//   ODD=10 — ещё столько пар дуэлей со случайными вещами той же редкости (SETS=0 — только они);
//   15:live — вещи и дома как в настоящих играх (duel-gear.ts), у обоих одни и те же редкости;
//   PAIRS=1 — показать самые перекошенные пары; SETS=1|2 — сколько комплектов на бойца.
import { HERO_CLASSES, PATH_IDS, runAll, clsOf, type Job, type Spec } from './duel-lab';
import { BUILDS } from './duel-sets';
import { ITEM_TEMPLATES } from '../../shared/src/data/items';
import { Rng } from '../../shared/src/rng';
import type { Rarity } from '../../shared/src/types';

export const ALL_CELLS = '5:common,5:rare,10:common,10:rare,10:epic,15:common,15:rare,15:epic,15:legendary,15:relic,20:common,20:rare,20:epic,20:legendary,20:relic,24:common,24:rare,24:epic,24:legendary,24:relic';
const ORDER = ['weapon', 'helmet', 'armor', 'boots', 'amulet', 'ring'];
export const specsAt = (round: number): Spec[] => (round > 10 ? PATH_IDS : HERO_CLASSES);

/** Все пары одной ячейки (без зеркальных: свой путь против себя; два пути одного класса — играют). */
export function cellJobs(round: number, rarity: Rarity | 'live', reps: number, seed: number, sets = 2, odd = 0): Job[] {
  const sp = specsAt(round);
  const jobs: Job[] = [];
  for (let i = 0; i < sp.length; i++)
    for (let j = i + 1; j < sp.length; j++)
      for (let k = 0; k < sets; k++) {
        const f = (s: Spec, x: number) => ({ s, rarity, build: BUILDS[s][x % BUILDS[s].length] });
        // Четыре сочетания двух комплектов или по порядку
        jobs.push({ a: f(sp[i], k), b: f(sp[j], sets === 4 ? k >> 1 : k), round, n: Math.max(1, Math.round(reps / sets)), seed: seed + jobs.length * 1009 });
      }
  // Сверх подходящих — случайные вещи у каждого: баланс не должен держаться на одном комплекте
  if (odd) {
    const rng = new Rng(seed + 77);
    const rnd = (s: Spec) => ORDER.map((slot) => rng.pick(ITEM_TEMPLATES.filter((t) => t.slot === slot && (!t.cls || t.cls === clsOf(s)))).id);
    for (let i = 0; i < sp.length; i++) for (let j = i + 1; j < sp.length; j++) for (let k = 0; k < odd; k++)
      jobs.push({ a: { s: sp[i], rarity, build: rnd(sp[i]) }, b: { s: sp[j], rarity, build: rnd(sp[j]) }, round, n: 2, seed: seed + jobs.length * 1009 });
  }
  return jobs;
}

async function main() {
  const cells = (process.env.CELLS ?? ALL_CELLS).split(',').map((c) => c.split(':') as [string, Rarity | 'live']);
  const REPS = +(process.env.REPS ?? 20);
  const sets = +(process.env.SETS ?? 2);
  const all = cells.map(([r, q], i) => cellJobs(+r, q, REPS, 1e6 + i * 5e5 + +(process.env.SEED ?? 0) * 1e8, sets, +(process.env.ODD ?? 0)));
  const t0 = Date.now();
  const res = await runAll(all.flat());
  let at = 0;
  const score: Record<string, Record<string, [number, number]>> = {};
  const pairs: { c: string; a: Spec; b: Spec; w: number; n: number }[] = [];
  const info: string[] = [];
  cells.forEach((c, i) => {
    const key = c.join(':');
    const pm = new Map<string, { a: Spec; b: Spec; w: number; n: number }>();
    let time = 0, n = 0, dr = 0;
    all[i].forEach((j) => {
      const r = res[at++];
      time += r.time; n += r.n; dr += r.draws;
      for (const [s, w] of [[j.a.s, r.w], [j.b.s, r.n - r.w]] as [Spec, number][]) {
        const x = ((score[s] ??= {})[key] ??= [0, 0]);
        x[0] += w; x[1] += r.n;
      }
      const k = j.a.s + '>' + j.b.s;
      const p = pm.get(k) ?? { a: j.a.s, b: j.b.s, w: 0, n: 0 };
      p.w += r.w; p.n += r.n;
      pm.set(k, p);
    });
    pairs.push(...[...pm.values()].map((p) => ({ c: key, ...p })));
    info.push(`${key}: ${(time / n).toFixed(1)} с, ничьих ${Math.round((dr / n) * 100)} %`);
  });
  const total = res.reduce((s, r) => s + r.n, 0);
  console.log(`дуэлей ${total}, ${((Date.now() - t0) / 1000).toFixed(0)} с`);
  const short = (c: string[]) => `${c[0]}${c[1].slice(0, 3)}`;
  console.log(' '.repeat(12) + cells.map((c) => short(c).padStart(7)).join(''));
  let worst = 0, out = 0, cnt = 0;
  for (const s of [...HERO_CLASSES, ...PATH_IDS]) {
    if (!score[s]) continue;
    console.log('  ' + s.padEnd(10) + cells.map((c) => {
      const x = score[s][c.join(':')];
      if (!x) return '      —';
      const p = x[0] / x[1];
      worst = Math.max(worst, Math.abs(p - 0.5)); cnt++;
      if (Math.abs(p - 0.5) > 0.08) out++;
      return ((Math.abs(p - 0.5) > 0.08 ? '!' : '') + Math.round(p * 100)).padStart(7);
    }).join(''));
  }
  console.log(`вне 42–58 %: ${out} из ${cnt}; худшее отклонение ${Math.round(worst * 100)} п.`);
  console.log(info.join(' | '));
  const dev = pairs.map((p) => Math.abs(p.w / p.n - 0.5));
  console.log(`пары: среднее отклонение ${(dev.reduce((a, b) => a + b, 0) / dev.length * 100).toFixed(1)} п., вне 30–70 %: ${dev.filter((d) => d > 0.2).length} из ${dev.length}`);
  // Классы между собой по всем ячейкам с путями
  const cl: Record<string, [number, number]> = {};
  for (const p of pairs) {
    const a = clsOf(p.a), b = clsOf(p.b);
    if (a === b) continue;
    const x = (cl[a + '>' + b] ??= [0, 0]); x[0] += p.w; x[1] += p.n;
    const y = (cl[b + '>' + a] ??= [0, 0]); y[0] += p.n - p.w; y[1] += p.n;
  }
  console.log('класс против класса (строка — чьи победы, %):\n' + ' '.repeat(12) + HERO_CLASSES.map((c) => c.slice(0, 6).padStart(7)).join(''));
  for (const a of HERO_CLASSES) console.log('  ' + a.padEnd(10) + HERO_CLASSES.map((b) => (cl[a + '>' + b] ? String(Math.round((cl[a + '>' + b][0] / cl[a + '>' + b][1]) * 100)) : '·').padStart(7)).join(''));
  if (process.env.PAIRS) {
    const m: Record<string, [number, number]> = {};
    for (const p of pairs) { const x = (m[p.a + '>' + p.b] ??= [0, 0]); x[0] += p.w; x[1] += p.n; }
    console.log('самые перекошенные пары: ' + Object.entries(m).map(([k, v]) => [k, v[0] / v[1]] as const).sort((x, y) => Math.abs(y[1] - 0.5) - Math.abs(x[1] - 0.5)).slice(0, 24).map(([k, v]) => `${k} ${Math.round(v * 100)}`).join(', '));
  }
}
if (!process.env.DUEL_WORKER && process.argv[1].endsWith('duels.ts')) void main();
