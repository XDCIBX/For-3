// Боссы волн 4, 9, 14, 19 против трёх ботов (запуск из shared/: npx tsx ../tools/sim/bosses.ts)
//   ROUND=9 — одна волна, N=<игр>, DIFF=easy|hard|hardcore. Снаряжение и карточки боты набирают сами с первой волны.
// Печатает: сколько боёв выиграно, сколько живёт босс, сколько раз пали и подняты герои, сколько связок, какие умения были.
import { Game, type Player } from '../../shared/src/sim/game';
import { DT } from '../../shared/src/constants';
import { HERO_CLASSES } from '../../shared/src/types';
import { bossesOf } from '../../shared/src/data/mobs';
import type { Difficulty } from '../../shared/src/data/difficulty';

const N = +(process.env.N ?? 12);
const rounds = process.env.ROUND ? process.env.ROUND.split(',').map(Number) : [4, 9, 14, 19];
const last = Math.max(...rounds);
const st: Record<number, { n: number; win: number; life: number[]; died: number; raised: number; combo: Record<string, number>; acts: Record<string, number>; wave: number[] }> = {};
for (const r of rounds) st[r] = { n: 0, win: 0, life: [], died: 0, raised: 0, combo: {}, acts: {}, wave: [] };
for (let i = 0; i < N; i++) {
  const g = new Game(4100 + i * 17);
  g.difficulty = (process.env.DIFF ?? 'easy') as Difficulty;
  const cls = [...HERO_CLASSES].sort((a, b) => ((a.charCodeAt(0) * 7 + i * 13) % 11) - ((b.charCodeAt(0) * 7 + i * 13) % 11)).slice(0, 3);
  for (const c of cls) (g.addBot() as Player).cls = c;
  g.startGame();
  let t = 0;
  let born = -1;
  let t0 = 0;
  let prev = '';
  const act = new Map<number, string>();
  while (g.phase !== 'gameover' && g.round <= last && t < 9000) {
    g.update(DT);
    const s = g.snapshot();
    t += DT;
    const R = st[g.round];
    if (g.phase !== prev) {
      if (R && g.phase === 'battle') { t0 = t; born = -1; R.n++; }
      if (R && prev === 'battle' && g.phase === 'clear') { R.win++; R.wave.push(t - t0); if (born >= 0) R.life.push(t - born); }
      prev = g.phase;
    }
    if (!R || g.phase !== 'battle') continue;
    const kinds = bossesOf(g.round);
    if (born < 0 && [...g.mobs.values()].some((m) => kinds.includes(m.kind))) born = t;
    if (born >= 0 && !g.spawnQueue.some((k) => kinds.includes(k)) && ![...g.mobs.values()].some((m) => kinds.includes(m.kind))) { R.life.push(t - born); born = -2; }
    for (const m of s.M) if (m.a !== undefined && act.get(m.id) !== m.a) { act.set(m.id, m.a); if (m.a) R.acts[m.a] = (R.acts[m.a] ?? 0) + 1; }
    for (const e of s.E) {
      if (e.e === 'pdie') R.died++;
      else if (e.e === 'raise') R.raised++;
      else if (e.e === 'combo') R.combo[e.k] = (R.combo[e.k] ?? 0) + 1;
      else if (e.e === 'msg' && (e.k === 'm.riteBroken' || e.k === 'm.twinUp')) R.acts[e.k] = (R.acts[e.k] ?? 0) + 1;
    }
  }
}
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0).toFixed(0);
for (const r of rounds) {
  const s = st[r];
  const per = (o: Record<string, number>) => Object.entries(o).map(([k, v]) => `${k} ${(v / Math.max(1, s.n)).toFixed(1)}`).join(', ');
  console.log(`волна ${r} (${bossesOf(r).join('+')}): ${s.win}/${s.n}, волна ${avg(s.wave)} с, босс живёт ${avg(s.life)} с, пали ${(s.died / Math.max(1, s.n)).toFixed(1)}, подняты ${(s.raised / Math.max(1, s.n)).toFixed(1)}; связки: ${per(s.combo)}; умения: ${per(s.acts)}`);
}
