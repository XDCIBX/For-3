// Поиск подходящего комплекта: для каждого пути по очереди меняет вещь в каждом слоте и оставляет ту, с которой он
// чаще побеждает всех остальных. Запуск из shared/: ONLY=paladin,frost REPS=6 CELL=20:legendary npx tsx ../tools/sim/duel-builds.ts
import { ITEM_TEMPLATES } from '../../shared/src/data/items';
import type { Rarity, Slot } from '../../shared/src/types';
import { clsOf, HERO_CLASSES, PATH_IDS, runAll, type Build, type Job, type Spec } from './duel-lab';
import { BUILDS } from './duel-sets';

const ORDER: Slot[] = ['weapon', 'helmet', 'armor', 'boots', 'amulet', 'ring'];
async function main() {
  const [r, rarity] = (process.env.CELL ?? '20:legendary').split(':') as [string, Rarity];
  const round = +r;
  const field: Spec[] = round > 10 ? PATH_IDS : HERO_CLASSES;
  const only = (process.env.ONLY?.split(',') as Spec[]) ?? field;
  const REPS = +(process.env.REPS ?? 6);
  const best: Record<string, Build> = Object.fromEntries(only.map((s) => [s, [...BUILDS[s][0]]]));
  const last: Record<string, string[]> = {};
  for (let pass = 0; pass < +(process.env.PASS ?? 2); pass++)
    for (let k = 0; k < 6; k++) {
      // Все бойцы сразу: каждому — все вещи этого слота
      const jobs: Job[] = [];
      const tag: [Spec, string][] = [];
      for (const s of only)
        for (const t of ITEM_TEMPLATES.filter((x) => x.slot === ORDER[k] && (!x.cls || x.cls === clsOf(s)))) {
          const build = best[s].map((x, i) => (i === k ? t.id : x));
          for (const o of field) if (o !== s) for (const ob of [0, 1]) {
            jobs.push({ a: { s, build, rarity }, b: { s: o, build: BUILDS[o][ob], rarity }, round, n: REPS, seed: 5e7 * (pass + 1) + k * 1e6 + field.indexOf(o) * 1000 + ob * 100 });
            tag.push([s, t.id]);
          }
        }
      const res = await runAll(jobs);
      const w: Record<string, Record<string, [number, number]>> = {};
      res.forEach((x, i) => { const y = ((w[tag[i][0]] ??= {})[tag[i][1]] ??= [0, 0]); y[0] += x.w; y[1] += x.n; });
      for (const s of only) {
        const list = Object.entries(w[s]).map(([id, v]) => [id, v[0] / v[1]] as const).sort((a, b) => b[1] - a[1]);
        best[s][k] = list[0][0];
        (last[s] ??= [])[k] = list.map(([id, v]) => `${id} ${Math.round(v * 100)}`).join(', ');
      }
    }
  for (const s of only) console.log(`${s}: ['${best[s].join("', '")}']\n    ${last[s].join(' | ')}`);
}
if (!process.env.DUEL_WORKER) void main();
