// Дуэли, где одним героем управляет «человек» (duel-pilot.ts), другим — бот: равен ли класс в живых руках.
// Запуск из shared/: npx tsx ../tools/sim/duel-human.ts     PILOT=mash|duel  CELLS=15:epic,20:live  REPS=20  BOTH=1 — «люди» с обеих сторон
import { HERO_CLASSES, PATH_IDS, clsOf, runAll, type Job, type Spec } from './duel-lab';
import { BUILDS } from './duel-sets';
import type { Pilot } from './duel-pilot';
import type { Rarity } from '../../shared/src/types';

async function main() {
  const pilot = (process.env.PILOT ?? 'mash') as Pilot;
  const cells = (process.env.CELLS ?? '5:live,10:live,15:live,20:live,24:live').split(',').map((c) => c.split(':') as [string, Rarity | 'live']);
  const REPS = +(process.env.REPS ?? 20);
  const jobs: Job[] = [];
  cells.forEach(([r, rarity], ci) => {
    const sp: readonly Spec[] = +r > 10 ? PATH_IDS : HERO_CLASSES;
    for (const a of sp) for (const b of sp) if (clsOf(a) !== clsOf(b))
      jobs.push({ a: { s: a, rarity, build: BUILDS[a][0], pilot }, b: { s: b, rarity, build: BUILDS[b][0], ...(process.env.BOTH ? { pilot } : {}) }, round: +r, n: REPS, seed: 7e6 + ci * 5e5 + jobs.length * 1009 + +(process.env.SEED ?? 0) * 1e8 });
  });
  const res = await runAll(jobs);
  const m: Record<string, [number, number]> = {};
  const add = (k: string, w: number, n: number) => { const x = (m[k] ??= [0, 0]); x[0] += w; x[1] += n; };
  jobs.forEach((j, i) => {
    const a = clsOf(j.a.s), b = clsOf(j.b.s);
    add(a, res[i].w, res[i].n);
    add(a + '@' + j.round, res[i].w, res[i].n);
    add(a + '>' + b, res[i].w, res[i].n);
    if (j.a.s !== a) add('*' + j.a.s, res[i].w, res[i].n);
  });
  const pc = (k: string) => (m[k] ? String(Math.round((100 * m[k][0]) / m[k][1])) : '·').padStart(7);
  console.log(`«человек» (${pilot}) против ${process.env.BOTH ? 'такого же' : 'бота'}: побед, %, строка — за кого играет человек`);
  console.log(' '.repeat(12) + HERO_CLASSES.map((c) => c.slice(0, 6).padStart(7)).join('') + '  всего  ' + cells.map((c) => c[0].padStart(4)).join(''));
  for (const a of HERO_CLASSES) console.log('  ' + a.padEnd(10) + HERO_CLASSES.map((b) => pc(a + '>' + b)).join('') + pc(a) + '  ' + cells.map((c) => pc(a + '@' + c[0]).slice(3)).join(''));
  console.log('пути: ' + PATH_IDS.map((p) => p + pc('*' + p).replace(/ +/, ' ')).join(', '));
}
if (!process.env.DUEL_WORKER) void main();
