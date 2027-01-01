// Подбор DUEL_POWER и DUEL_PAIR (shared/src/data/balance.ts) по дуэлям каждого с каждым. Запуск из shared/:
//   IT=8 REPS=40 npx tsx ../tools/sim/duel-tune.ts   → печатает таблицы (WRITE=1 — сразу пишет их в balance.ts)
//   PATHK=1 — сначала выровнять два пути каждого класса долей силы их умений (DUEL_PATH), сила у них общая;
//   ONLY=trader — подбирать только этот класс против остальных, чужие числа не трогать;
//   ZERO=1 — с чистого листа; PAIRK=0 — только силу бойцов, без пар; LIM=1.3 — предел поправки пары.
import { readFileSync, writeFileSync } from 'node:fs';
import { DUEL_GROW, DUEL_PAIR, DUEL_PATH, DUEL_POWER } from '../../shared/src/data/balance';
import { RARITY } from '../../shared/src/data/items';
import type { Rarity } from '../../shared/src/types';
import { PATHS, type PathId } from '../../shared/src/data/perks';
import { HERO_CLASSES, liveLevel, PATH_IDS, runAll, type Spec } from './duel-lab';
import { cellJobs } from './duels';

const EARLY = '5:common,5:rare,10:common,10:rare,10:epic';
const LATE = '15:common,15:rare,15:epic,15:legendary,15:relic,20:rare,20:epic,20:legendary,20:relic,24:epic,24:legendary,24:relic';

/** Сила вещей ячейки — как gearLevel. */
const level = (q: Rarity | 'live', round: number) => q === 'live' ? liveLevel(round) : RARITY[q].mult * (1 + 0.14 * (round - 1));

async function main() {
  const IT = +(process.env.IT ?? 8);
  const REPS = +(process.env.REPS ?? 40);
  const PAIRK = +(process.env.PAIRK ?? 1);
  const PATHK = +(process.env.PATHK ?? 0);
  const LIM = +(process.env.LIM ?? 1.35);
  if (process.env.ZERO) for (const t of [DUEL_POWER, DUEL_PAIR, DUEL_GROW]) for (const k of Object.keys(t)) delete t[k];
  const groups: [readonly Spec[], [string, Rarity | 'live'][]][] = [
    [HERO_CLASSES, (process.env.EARLY ?? EARLY).split(',').map((c) => c.split(':') as [string, Rarity | 'live'])],
    [PATH_IDS, (process.env.LATE ?? LATE).split(',').map((c) => c.split(':') as [string, Rarity | 'live'])],
  ];
  // GROUP=early|late — подбирать только бойцов без пути или с путём
  if (process.env.GROUP) groups.splice(process.env.GROUP === 'early' ? 1 : 0, 1);
  const lp: Record<string, number> = {};
  const pr: Record<string, number> = {};
  for (const [sp] of groups) sp.forEach((a, i) => {
    lp[a] = Math.log(DUEL_POWER[a] ?? 1);
    sp.forEach((b, j) => j > i && (pr[a + '>' + b] = Math.log(DUEL_PAIR[a]?.[b] ?? 1)));
  });
  // Кого подбираем: при ONLY — только его самого, его пути и пары с ними
  const only = process.env.ONLY, mine = (a: string) => !only || a === only || (a in PATHS && PATHS[a as PathId].cls === only);
  const put = () => {
    for (const [sp] of groups) sp.forEach((a, i) => {
      DUEL_POWER[a] = Math.exp(lp[a]);
      sp.forEach((b, j) => j > i && ((DUEL_PAIR[a] ??= {})[b] = Math.exp(pr[a + '>' + b])));
    });
  };
  put();
  for (let it = 0; it <= IT; it++) {
    const jobs = groups.flatMap(([, cells], gi) => cells.flatMap(([r, q], i) => cellJobs(+r, q, Math.max(4, REPS / cells.length), 1e7 * (it + 1) + gi * 1e6 + i * 5e4, 4, Math.round(REPS / cells.length / 5)))).filter((j) => mine(j.a.s) || mine(j.b.s));
    const res = await runAll(jobs);
    const w: Record<string, [number, number]> = {};
    jobs.forEach((j, i) => {
      const x = (w[j.a.s + '>' + j.b.s] ??= [0, 0]);
      x[0] += res[i].w;
      x[1] += res[i].n;
    });
    // Шаг слабеет: сначала быстро к цели, потом усреднение шума
    const step = +(process.env.STEP ?? 0.16) / (1 + it * 0.25);
    // Рост с вещами: наклон доли побед от силы вещей
    const by: Record<string, Record<string, [number, number]>> = {};
    jobs.forEach((j, i) => {
      const c = String(level(j.a.rarity, j.round));
      for (const [k, x] of [[j.a.s, res[i].w], [j.b.s, res[i].n - res[i].w]] as [Spec, number][]) {
        const y = ((by[k] ??= {})[c] ??= [0, 0]);
        y[0] += x;
        y[1] += res[i].n;
      }
    });
    const slope: string[] = [];
    for (const [a, cs] of Object.entries(by)) {
      if (!mine(a)) continue;
      const pts = Object.entries(cs).map(([c, [x, n]]) => ({ x: Math.log(+c), y: Math.log((x + 1) / (n - x + 1)) }));
      const mx = pts.reduce((q, t) => q + t.x, 0) / pts.length, my = pts.reduce((q, t) => q + t.y, 0) / pts.length;
      const vx = pts.reduce((q, t) => q + (t.x - mx) ** 2, 0);
      if (vx < 0.01) continue;
      const k = pts.reduce((q, t) => q + (t.x - mx) * (t.y - my), 0) / vx;
      slope.push(`${a} ${k.toFixed(2)}`);
      DUEL_GROW[a] = Math.max(-0.35, Math.min(0.35, (DUEL_GROW[a] ?? 0) - step * 0.7 * k));
    }
    if (process.env.VERB) console.log('  рост: ' + slope.join(' '));
    let sumDev = 0, bad = 0, cnt = 0, worst = 0;
    const line: string[] = [];
    for (const [sp] of groups) {
      const d: Record<string, number> = {};
      for (const a of sp) d[a] = 0;
      sp.forEach((a, i) => sp.forEach((b, j) => {
        if (j <= i || (!mine(a) && !mine(b))) return;
        const [x, n] = w[a + '>' + b];
        const p = (x + 1) / (n + 2);
        const lg = Math.log(p / (1 - p));
        d[a] += lg; d[b] -= lg;
        sumDev += Math.abs(x / n - 0.5); cnt++;
        if (Math.abs(x / n - 0.5) > 0.2) bad++;
        if (PAIRK) {
          const k = a + '>' + b;
          pr[k] = Math.max(-Math.log(LIM), Math.min(Math.log(LIM), pr[k] - step * 0.5 * PAIRK * lg));
        }
      }));
      for (const a of sp) {
        if (!mine(a)) continue;
        const avg = d[a] / (sp.length - 1);
        worst = Math.max(worst, Math.abs(avg));
        const mate = PATHK ? sp.find((b) => b !== a && a in PATHS && PATHS[a as PathId].cls === PATHS[b as PathId].cls) : undefined;
        if (mate) {
          const both = (avg + d[mate] / (sp.length - 1)) / 2;
          if (it === 0) lp[a] = lp[mate] = (lp[a] + lp[mate]) / 2;
          lp[a] -= step * both;
          const q = a as PathId;
          DUEL_PATH[q] = Math.min(1.1, Math.max(0.2, DUEL_PATH[q] * Math.exp(-step * 3 * (avg - both))));
        } else lp[a] -= step * (PAIRK ? 0.5 : 1) * avg;
        line.push(`${a} ${Math.round(100 / (1 + Math.exp(-avg)))}`);
      }
      // Общий уровень не плывёт
      const m = sp.reduce((s, a) => s + lp[a], 0) / sp.length;
      if (!only) for (const a of sp) lp[a] -= m;
    }
    console.log(`${it}: пары в среднем ±${((sumDev / cnt) * 100).toFixed(1)}, вне 30–70: ${bad}/${cnt}; ${line.join(' ')}`);
    if (it < IT) put();
  }
  const f = (x: number) => String(+x.toFixed(2));
  // Записать таблицы в игру
  const power = [HERO_CLASSES, PATH_IDS].map((sp) => '  ' + (sp as Spec[]).map((a) => `${a}: ${f(DUEL_POWER[a] ?? 1)}`).join(', ') + ',\n').join('');
  const pair = [...HERO_CLASSES, ...PATH_IDS].filter((a) => PAIRK && Object.keys(DUEL_PAIR[a] ?? {}).length)
    .map((a) => `  ${a}: { ${Object.entries(DUEL_PAIR[a]).map(([b, v]) => `${b}: ${f(v)}`).join(', ')} },\n`).join('');
  const grow = [HERO_CLASSES, PATH_IDS].map((sp) => '  ' + (sp as Spec[]).map((a) => `${a}: ${f(DUEL_GROW[a] ?? 0)}`).join(', ') + ',\n').join('');
  const path = '  ' + PATH_IDS.map((a) => `${a}: ${f(DUEL_PATH[a])}`).join(', ') + ',\n';
  console.log(power + grow + pair + (PATHK ? path : ''));
  if (process.env.WRITE) {
    const file = new URL('../../shared/src/data/balance.ts', 'file://' + process.argv[1]).pathname;
    let s = readFileSync(file, 'utf8');
    s = s.replace(/(export const DUEL_POWER[^\n]*= \{\n)[^]*?(\n?\};)/, (_, x) => x + power + '};');
    s = s.replace(/(export const DUEL_GROW[^\n]*= \{\n)[^]*?(\n?\};)/, (_, x) => x + grow + '};');
    if (PATHK) s = s.replace(/(export const DUEL_PATH[^\n]*= \{\n)[^]*?(\n?\};)/, (_, x) => x + path + '};');
    if (PAIRK) s = s.replace(/(export const DUEL_PAIR[^\n]*= \{\n)[^]*?(\n?\};)/, (_, x) => x + pair + '};');
    writeFileSync(file, s);
  }
}
if (!process.env.DUEL_WORKER) void main();
