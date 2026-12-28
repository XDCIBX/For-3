// Чего стоит каждая карточка: герой с одной-единственной карточкой против того же героя без карточек.
// Запуск из shared/: npx tsx ../tools/sim/cards.ts [класс…]
//   толпа  — насколько больше урона герой наносит потоку мобов (12 на поле), босс — одному троллю;
//   потери — сколько полных запасов здоровья уходит за минуту (− — теряет меньше, %);
//   дуэль  — доля побед над собой же без карточки (50 % — карточка ничего не дала).
//   CELLS=8:rare,16:epic — волна:редкость (с 11-й волны — оба пути класса); REPS — прогонов на клетку; DUELS — дуэлей;
//   SKILLS=1 — вместо карточек сами умения: сколько урона герой теряет без каждого из них;
//   TUNE=1 WRITE=1 — подобрать DUEL_CARD (сила карточек в дуэлях);
//   RANKS=1,3 — ступени; IDS=d_twin,d_rocket — только эти карточки; TRIO=1 — в отряде из трёх (два союзника без карточек).
import { fork } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { Game, type Player } from '../../shared/src/sim/game';
import { DT } from '../../shared/src/constants';
import { HERO_CLASSES, type HeroClass, type MobKind, type Rarity } from '../../shared/src/types';
import { makeItem, TEMPLATE_BY_ID } from '../../shared/src/data/items';
import { PERKS, pathsOf, type PathId } from '../../shared/src/data/perks';
import { Rng } from '../../shared/src/rng';
import { DUEL_CARD } from '../../shared/src/data/balance';
import { BUILDS } from './duel-sets';

interface Job { duel?: boolean; boss?: boolean; cls: HeroClass; path: PathId | null; id: string; rank: number; round: number; rarity: Rarity; seed: number }
type Out = [number, number, number];
/** Мобы живучее обычных — иначе удары уходили бы в добивание. */
const TOUGH = (round: number) => +(process.env.TOUGH ?? (round > 10 ? 5 : 2.5)), SEC = +(process.env.SEC ?? 45);

function dress(p: Player, cls: HeroClass, path: PathId | null, rarity: Rarity, round: number, k: number) {
  for (const id of BUILDS[path ?? cls][k % 2]) {
    const it = makeItem(TEMPLATE_BY_ID[id], rarity, round);
    p.equip[it.slot] = it;
  }
}

/** Стенд: SEC секунд боя с потоком мобов (12 на поле) или с одним неубиваемым троллем. [урон/с, запасов здоровья потеряно за минуту, 0]. */
function bench(j: Job): Out {
  const g = new Game(j.seed);
  const rng = new Rng(j.seed * 31 + 7);
  const trio: HeroClass[] = process.env.TRIO ? [j.cls, ...HERO_CLASSES.filter((c) => c !== j.cls).sort((a, b) => ((j.seed * 7 + a.length * 13) % 11) - ((j.seed * 5 + b.length * 17) % 11)).slice(0, 2)] : [j.cls];
  const ps = trio.map((c, i) => {
    const p = g.addBot() as Player;
    p.cls = c;
    dress(p, c, i ? null : j.path, j.rarity, j.round, j.seed + i);
    return p;
  });
  g.startRound = j.round;
  g.startGame();
  for (const p of ps) {
    p.perks = {};
    p.path = null;
  }
  const p = ps[0];
  p.path = j.path;
  p.habits = true;
  // no1…no4 — герой без этого умения: какую долю урона оно приносит
  const off = j.id.startsWith('no') ? +j.id[2] : 0;
  if (j.id && !off) p.perks = { [j.id]: j.rank };
  const top = ps.map((q) => q.stats.maxHp);
  const G = g as unknown as { spawnQueue: MobKind[]; spawnMob(k: MobKind, x: number, z: number): void };
  const pool: MobKind[] = ['goblin', 'goblin', 'skeleton', 'orc', 'slime'];
  let lost = 0, warm = 0, base = 0;
  // Погибнуть на стенде нельзя: бой одиночки сразу кончился бы, а обрывки боёв портят среднее
  const hurt = g.damagePlayer.bind(g);
  let clock = 0;
  g.damagePlayer = (o, v, ...rest) => {
    const i = ps.indexOf(o);
    if (i >= 0 && v > o.hp) {
      if (!i && clock > 5) lost += (top[i] - o.hp) / top[i];
      o.hp = top[i];
      v = Math.min(v, top[i] * 0.9);
    }
    return hurt(o, v, ...rest);
  };
  while (g.phase === 'intro') g.update(DT);
  g.mobs.clear();
  const T = SEC + 5;
  for (let t = 0; t < T; t += DT) {
    if (g.phase !== 'battle') break;
    clock = t;
    G.spawnQueue.length = 0;
    const want = j.boss ? 1 : 12;
    while (g.mobs.size < want) {
      const a = rng.range(0, Math.PI * 2);
      const r = j.boss ? 8 : rng.range(9, 13);
      G.spawnMob(j.boss ? 'troll' : rng.pick(pool), p.x * 0.7 + Math.sin(a) * r, p.z * 0.7 + Math.cos(a) * r);
      const m = [...g.mobs.values()].at(-1)!;
      m.hp = m.maxHp = j.boss ? 1e9 : Math.round(m.maxHp * TOUGH(j.round));
      if (!j.boss && ps.length === 1) m.target = p.id;
    }
    ps.forEach((q, i) => {
      if (q.hp < top[i] * 0.3) {
        if (!i && t > 5) lost += (top[i] - q.hp) / top[i];
        q.hp = top[i];
      }
    });
    if (off) p.cds[off] = 9;
    g.update(DT);
    g.events.length = 0;
    if (t < 5) base = p.dmgDealt;
    else warm += DT;
  }
  lost += (top[0] - p.hp) / top[0];
  return [(p.dmgDealt - base) / warm, (lost / warm) * 60, 0];
}

function duel(j: Job): Out {
  const g = new Game(j.seed);
  const mine = j.seed % 2;
  const ps = [0, 1].map((i) => {
    const p = g.addBot() as Player;
    p.cls = j.cls;
    dress(p, j.cls, j.path, j.rarity, j.round, j.seed >> 1);
    void i;
    return p;
  });
  g.startRound = j.round;
  g.startGame();
  ps.forEach((p, i) => {
    p.perks = i === mine && j.id ? { [j.id]: j.rank } : {};
    p.path = j.path;
  });
  g.timer = Math.min(g.timer, 0.05);
  let t = 0;
  while (g.phase !== 'duel_end' && t < 60) {
    g.update(DT);
    g.events.length = 0;
    t += DT;
  }
  return [ps[mine].pvpWins > 0 ? 1 : ps[1 - mine].pvpWins > 0 ? 0 : 0.5, t, 0];
}

if (process.env.CARDS_WORKER) process.on('message', (m: { i: number; j: Job[]; t?: Record<string, number> }) => {
  if (m.t) Object.assign(DUEL_CARD, m.t);
  process.send!({ i: m.i, r: m.j.map((j) => (j.duel ? duel(j) : bench(j))) });
});

async function run(jobs: Job[], t?: Record<string, number>): Promise<Out[]> {
  const out: Out[] = [];
  const B = 8;
  let next = 0;
  await Promise.all(Array.from({ length: +(process.env.PROC ?? cpus().length) }, () => new Promise<void>((done) => {
    const w = fork(process.argv[1], [], { env: { ...process.env, CARDS_WORKER: '1' } });
    const give = () => {
      if (next >= jobs.length) { w.kill(); done(); return; }
      w.send({ i: next, j: jobs.slice(next, next + B), t });
      next += B;
    };
    w.on('message', (m: { i: number; r: Out[] }) => { m.r.forEach((r, k) => (out[m.i + k] = r)); give(); });
    give();
  })));
  return out;
}

/**
 * Подбор DUEL_CARD (TUNE=1): бой равных, у одного — карточка второй ступени. Её сила против героев ведётся к тому, чтобы любая
 * карточка давала примерно AIM побед. IT — кругов, DUELS — боёв на карточку и путь, WRITE=1 — записать в balance.ts.
 */
async function tune(classes: HeroClass[]) {
  const AIM = 0.62, IT = +(process.env.IT ?? 5), N = +(process.env.DUELS ?? 40), ids = process.env.IDS?.split(',');
  const cards = PERKS.filter((p) => p.id !== 'g_bond' && p.id !== 'g_savior' && (!p.cls || classes.includes(p.cls)) && (!ids || ids.includes(p.id)));
  const k: Record<string, number> = Object.fromEntries(cards.map((c) => [c.id, DUEL_CARD[c.id] ?? 1]));
  const seen: Record<string, [number, number][]> = {};
  for (let it = 0; it < IT; it++) {
    const jobs: Job[] = [];
    for (const c of cards) for (const cls of c.cls ? [c.cls] : classes) for (const path of pathsOf(cls)) {
      const n = c.cls ? N : Math.ceil(N / 3);
      for (let i = 0; i < n; i++) jobs.push({ duel: true, key: c.id, cls, path, id: c.id, rank: 2, round: 15, rarity: 'epic', seed: 7e5 + it * 1000 + i });
    }
    const out = await run(jobs, k);
    const acc: Record<string, [number, number]> = {};
    out.forEach((r, i) => { const a = (acc[jobs[i].key] ??= [0, 0]); a[0] += r[0]; a[1]++; });
    for (const c of cards) {
      const w = acc[c.id][0] / acc[c.id][1];
      (seen[c.id] ??= []).push([k[c.id], w]);
      if (it < IT - 1) k[c.id] = Math.min(2, Math.max(0.12, k[c.id] * Math.exp(Math.max(-0.75, Math.min(0.5, (AIM - w) * (it < 2 ? 2.6 : 1.7))))));
    }
    console.log(`круг ${it + 1}: ` + cards.map((c) => `${c.id} ${(seen[c.id][it][1] * 100).toFixed(0)}`).join(' '));
  }
  const lines = cards.map((c) => {
    // Итог — среднее двух последних кругов: подбор колеблется вокруг цели
    const last = seen[c.id].slice(-2);
    k[c.id] = last.reduce((x, [v]) => x + v, 0) / last.length;
    return `${c.id.padEnd(10)} ×${k[c.id].toFixed(2)}  ${seen[c.id].map(([v, w]) => `${v.toFixed(2)}→${(w * 100).toFixed(0)}%`).join('  ')}`;
  });
  console.log(lines.join('\n'));
  if (process.env.WRITE) {
    const file = new URL('../../shared/src/data/balance.ts', 'file://' + process.argv[1]).pathname;
    const all: Record<string, number> = { ...DUEL_CARD, ...k };
    const rows: string[] = [];
    for (const cls of [...HERO_CLASSES, null]) {
      const row = PERKS.filter((p) => p.cls === cls && all[p.id] !== undefined).map((p) => `${p.id}: ${+all[p.id].toFixed(2)}`);
      if (row.length) rows.push(`  ${row.join(', ')},`);
    }
    writeFileSync(file, readFileSync(file, 'utf8').replace(/(export const DUEL_CARD[^\n]*= \{)[^]*?\};/, (_, x) => `${x}\n${rows.join('\n')}\n};`));
  }
}

async function main() {
  const classes = (process.argv.slice(2).length ? process.argv.slice(2) : HERO_CLASSES) as HeroClass[];
  const cells = (process.env.CELLS ?? '8:rare,16:epic').split(',').map((c) => c.split(':') as [string, Rarity]);
  if (process.env.TUNE) return tune(classes);
  const REPS = +(process.env.REPS ?? 24), DUELS = +(process.env.DUELS ?? 100);
  const ranks = (process.env.RANKS ?? '1,3').split(',').map(Number);
  const only = process.env.IDS?.split(',');
  const jobs: (Job & { key: string })[] = [];
  for (const cls of classes) for (const [r, rarity] of cells) {
    const round = +r;
    for (const path of round > 10 ? pathsOf(cls) : [null]) {
      const col = `${path ?? 'до пути'}`;
      const add = (id: string, rank: number) => {
        const n = REPS * (id ? 1 : 3);
        for (let i = 0; i < n; i++) for (const boss of [false, true]) if (!boss || i % 2 === 0) jobs.push({ key: `${cls}|${col}|${id}|${rank}`, boss, cls, path, id, rank, round, rarity, seed: 5e5 + i });
        if (id && !process.env.SKILLS) for (let i = 0; i < DUELS; i++) jobs.push({ duel: true, key: `${cls}|${col}|${id}|${rank}`, cls, path, id, rank, round: path ? 15 : 5, rarity, seed: 6e5 + i });
      };
      add('', 0);
      if (process.env.SKILLS) {
        for (const s of path ? [1, 2, 3, 4] : [1, 2, 3]) add(`no${s}`, ranks[0]);
        continue;
      }
      for (const p of PERKS) if ((!p.cls || p.cls === cls) && (path || p.s !== 4) && (!only || only.includes(p.id)) && (process.env.TRIO || (p.id !== 'g_bond' && p.id !== 'g_savior'))) for (const k of ranks) add(p.id, k);
    }
  }
  const out = await run(jobs);
  const acc: Record<string, { ts: number[]; bs: number[]; ls: number[]; w: number; d: number }> = {};
  out.forEach((r, i) => {
    const a = (acc[jobs[i].key] ??= { ts: [], bs: [], ls: [], w: 0, d: 0 });
    if (jobs[i].duel) { a.w += r[0]; a.d++; } else if (jobs[i].boss) a.bs.push(r[0]);
    else { a.ts.push(r[0]); a.ls.push(r[1]); }
  });
  // Среднее без крайних 15 % с каждой стороны
  const avg = (all: number[]) => {
    const xs = [...all].sort((x, y) => x - y), cut = Math.floor(xs.length * 0.15), mid = xs.slice(cut, xs.length - cut);
    return mid.reduce((x, y) => x + y, 0) / (mid.length || 1);
  };
  for (const cls of classes) {
    const cols = [...new Set(jobs.filter((j) => j.cls === cls).map((j) => j.key.split('|')[1]))];
    console.log(`\n${cls}: ступени ${ranks.join('/')} — урон по толпе, % · по боссу, % · потери здоровья, % · побед в дуэли, %`);
    console.log(' '.repeat(12) + cols.map((c) => { const b = acc[`${cls}|${c}||0`]; return `${c} (${avg(b.ts).toFixed(0)}/${avg(b.bs).toFixed(0)} в с, −${avg(b.ls).toFixed(1)})`.padStart(42); }).join(''));
    for (const p of process.env.SKILLS ? [1, 2, 3, 4].map((s) => ({ id: `no${s}` })) : PERKS) {
      if (!acc[`${cls}|${cols[cols.length - 1]}|${p.id}|${ranks[0]}`]) continue;
      console.log('  ' + p.id.padEnd(10) + cols.map((c) => {
        const b = acc[`${cls}|${c}||0`];
        const xs = (process.env.SKILLS ? ranks.slice(0, 1) : ranks).map((k) => acc[`${cls}|${c}|${p.id}|${k}`]).filter(Boolean);
        if (!xs.length) return '—'.padStart(42);
        const f = (v: number[]) => v.map((x) => (x > 0 ? '+' : '') + x.toFixed(0)).join('/');
        return `${f(xs.map((a) => (avg(a.ts) / avg(b.ts) - 1) * 100))} · ${f(xs.map((a) => (avg(a.bs) / avg(b.bs) - 1) * 100))} · ${f(xs.map((a) => (avg(a.ls) / Math.max(0.05, avg(b.ls)) - 1) * 100))} · ${xs.map((a) => (a.d ? ((a.w / a.d) * 100).toFixed(0) : '—')).join('/')}`.padStart(42);
      }).join(''));
    }
  }
}
if (!process.env.CARDS_WORKER) void main();
