// Подбор WAVE_POWER и WAVE_GROW (shared/src/data/balance.ts): чтобы в отряде из трёх разных классов каждый забирал
// около трети убийств — в полных играх и в полном эпике/легендарках. Запуск из shared/:
//   IT=4 WRITE=1 npx tsx ../tools/sim/pve-tune.ts          ONLY=trader — править только этот класс, остальных не трогать
import { readFileSync, writeFileSync } from 'node:fs';
import { WAVE_GROW, WAVE_POWER } from '../../shared/src/data/balance';
import { RARITY } from '../../shared/src/data/items';
import { PATHS, PATH_IDS, type PathId } from '../../shared/src/data/perks';
import { HERO_CLASSES, type HeroClass, type Rarity } from '../../shared/src/types';
import { runPve, TRIOS, type Job, type Mark } from './pve-share';

const CELLS: [number, Rarity][] = [[8, 'epic'], [13, 'epic'], [17, 'epic'], [13, 'legendary'], [18, 'legendary'], [22, 'legendary']];
/** Примерная сила вещей ботов на волнах полной игры. */
const GAME_LVL: Record<number, number> = { 5: 1.6, 10: 4, 15: 7, 20: 12, 24: 16 };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

async function main() {
  const IT = +(process.env.IT ?? 4);
  const REPS = +(process.env.REPS ?? 2);
  const FULL = +(process.env.FULL ?? 1);
  const STEP = +(process.env.STEP ?? 1);
  const TUNED = HERO_CLASSES.filter((c) => !process.env.ONLY || c === process.env.ONLY);
  const TR = TRIOS.filter((t) => !process.env.ONLY || t.includes(process.env.ONLY as HeroClass));
  for (const s of [...HERO_CLASSES, ...PATH_IDS]) WAVE_POWER[s] ??= 1;
  for (const c of HERO_CLASSES) WAVE_GROW[c] ??= 0;
  for (let it = 0; it <= IT; it++) {
    const sets: Job[] = CELLS.flatMap(([round, rarity], ci) => TR.flatMap((trio, i) => Array.from({ length: REPS }, (_, n) => ({ trio, round, rarity, seed: 1e6 * (it + 1) + ci * 1e4 + i * 50 + n }))));
    const full: Job[] = TR.flatMap((trio, i) => Array.from({ length: FULL }, (_, n) => ({ full: true, trio, round: 1, rarity: 'common' as Rarity, seed: 3e7 * (it + 1) + i * 50 + n })));
    const res = await runPve<never>([...full, ...sets]);
    // Точки: класс (или путь), сила вещей, логарифм доли, вес
    const pts: { c: HeroClass; s: string; x: number; y: number; n: number; k: number }[] = [];
    full.forEach((_, i) => (res[i] as Mark[]).forEach((m) => pts.push({ c: m.cls, s: m.s, x: GAME_LVL[m.round], y: m.kills, n: 1, k: 0 })));
    sets.forEach((j, i) => {
      const rows = res[full.length + i] as { s: string; kills: number }[];
      const K = rows.reduce((a, r) => a + r.kills, 0) || 1;
      rows.forEach((r, q) => pts.push({ c: j.trio[q], s: r.s, x: RARITY[j.rarity].mult * (1 + 0.14 * (j.round - 1)), y: r.kills / K, n: 1, k: 1 }));
    });
    const mean = (f: (p: (typeof pts)[0]) => boolean) => { const q = pts.filter(f); return q.length ? q.reduce((a, p) => a + p.y, 0) / q.length : 1 / 3; };
    const line: string[] = [];
    const lg = (v: number) => Math.log(clamp(v, 0.1, 0.8) * 3);
    const step = STEP / (1 + it * 0.35);
    for (const c of TUNED) {
      const lo = (mean((p) => p.c === c && p.x < 5 && p.k === 0) * 2 + mean((p) => p.c === c && p.x < 6 && p.k === 1)) / 3;
      const hi = (mean((p) => p.c === c && p.x >= 5 && p.k === 0) + mean((p) => p.c === c && p.x >= 6 && p.k === 1)) / 2;
      const sets1 = mean((p) => p.c === c && p.k === 1 && p.x > 6);
      const full1 = mean((p) => p.c === c && p.k === 0 && p.x > 9);
      line.push(`${c} ${Math.round(lo * 100)}→${Math.round(hi * 100)} (вещи ${Math.round(sets1 * 100)}, игра ${Math.round(full1 * 100)})`);
      const d = (lg(lo) + lg(hi)) / 2;
      WAVE_GROW[c] = clamp(WAVE_GROW[c] - step * 0.35 * (lg(hi) - lg(lo)), -0.35, 0.35);
      WAVE_POWER[c] = clamp(WAVE_POWER[c] * Math.exp(-step * 0.8 * d), 0.6, 1.6);
      for (const s of PATH_IDS.filter((q) => PATHS[q as PathId].cls === c)) {
        const own = mean((p) => p.s === s && p.k === 1);
        const both = mean((p) => p.c === c && p.s in PATHS && p.k === 1);
        WAVE_POWER[s] = clamp(WAVE_POWER[s] * Math.exp(-step * 0.8 * (d + 0.6 * (lg(own) - lg(both)))), 0.6, 1.6);
      }
    }
    console.log(`${it}: ${line.join('; ')}`);
  }
  const f = (x: number) => String(+x.toFixed(2));
  const power = '  ' + HERO_CLASSES.map((c) => `${c}: ${f(WAVE_POWER[c])}`).join(', ') + ',\n  ' + PATH_IDS.map((c) => `${c}: ${f(WAVE_POWER[c])}`).join(', ') + ',\n';
  const grow = '  ' + HERO_CLASSES.map((c) => `${c}: ${f(WAVE_GROW[c])}`).join(', ') + ',\n';
  console.log(power + grow);
  if (process.env.WRITE) {
    const file = new URL('../../shared/src/data/balance.ts', 'file://' + process.argv[1]).pathname;
    let s = readFileSync(file, 'utf8');
    s = s.replace(/(export const WAVE_POWER[^\n]*= \{\n)[^]*?(\n?\};)/, (_, x) => x + power + '};');
    s = s.replace(/(export const WAVE_GROW[^\n]*= \{\n)[^]*?(\n?\};)/, (_, x) => x + grow + '};');
    writeFileSync(file, s);
  }
}
if (!process.env.PVE_WORKER) void main();
