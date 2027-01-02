// Чем полезен лекарь: полные игры ботов до дракона — отряд с алхимиком и тот же отряд, где вместо него другой герой.
// Запуск из shared/: npx tsx ../tools/sim/healer.ts
//   N=40 — игр на каждый из двух наборов, SEED, DIFF=easy|hard|hardcore, PROC — процессов.
// Печатает: доля побед, средняя волна конца, гибелей и подъёмов за игру, доли убийств и богатства алхимика, сколько здоровья
// вернули его умения.
import { fork } from 'node:child_process';
import { cpus } from 'node:os';
import { Game, type Player } from '../../shared/src/sim/game';
import { DT } from '../../shared/src/constants';
import type { Difficulty } from '../../shared/src/data/difficulty';
import { HERO_CLASSES, type HeroClass } from '../../shared/src/types';

interface Out { win: boolean; round: number; deaths: number; raised: number; kills: number; wealth: number; healed: number; time: number; low: number; duels: [number, number]; skills: number[] }

function play(trio: HeroClass[], seed: number, diff: Difficulty): Out {
  const g = new Game(seed);
  g.difficulty = diff;
  const ps = trio.map((c) => { const p = g.addBot() as Player; p.cls = c; return p; });
  g.startGame();
  let t = 0, deaths = 0, raised = 0, healed = 0, time = 0, low = 0, n = 0;
  const skills = [0, 0, 0, 0, 0];
  let cds = [0, 0, 0, 0, 0];
  const wealth = (p: Player) => p.gold + Object.values(p.equip).reduce((a, it) => a + (it ? it.price : 0), 0);
  let K = 0, V = 0;
  while (g.phase !== 'gameover' && g.round <= 25 && !['world', 'siege_prep'].includes(g.phase) && t < 9000) {
    const was = ps.map((p) => p.hp);
    g.update(DT);
    for (const e of g.events) {
      if (e.e === 'pdie') deaths++;
      if (e.e === 'raise') raised++;
    }
    const p = ps[0];
    for (let i = 0; i < 5; i++) { if (p.cds[i] > cds[i] + 0.1) skills[i]++; }
    cds = [...p.cds];
    if (g.phase === 'battle') {
      time += DT;
      ps.forEach((q, i) => { if (q.alive && q.hp > was[i] && was[i] > 0) healed += q.hp - was[i]; if (q.alive) { low += q.hp / q.stats.maxHp; n++; } });
      const all = ps.reduce((a, q) => a + q.kills, 0);
      if (all) K = p.kills / all;
      const w = ps.reduce((a, q) => a + wealth(q), 0);
      if (w) V = wealth(p) / w;
    }
    g.events.length = 0;
    t += DT;
  }
  return { win: g.phase !== 'gameover' || !!g.result?.win, round: g.round, deaths, raised, kills: K, wealth: V, healed, time, low: low / Math.max(1, n), duels: [ps[0].pvpWins, ps[0].pvpLosses], skills };
}

type Job = { trio: HeroClass[]; seed: number; diff: Difficulty };
if (process.env.HEAL_WORKER) process.on('message', (m: { i: number; j: Job }) => process.send!({ i: m.i, r: play(m.j.trio, m.j.seed, m.j.diff) }));
else void (async () => {
  const N = +(process.env.N ?? 40), SEED = +(process.env.SEED ?? 500);
  const diff = (process.env.DIFF ?? 'easy') as Difficulty;
  const rest = HERO_CLASSES.filter((c) => c !== 'alchemist');
  const jobs: Job[] = [];
  for (const who of [0, 1]) for (let i = 0; i < N; i++) {
    const a = rest[i % rest.length], b = rest[(i * 2 + 1 + Math.floor(i / rest.length)) % rest.length];
    const two = a === b ? [a, rest[(rest.indexOf(a) + 1) % rest.length]] : [a, b];
    const c = rest.filter((x) => !two.includes(x))[i % (rest.length - 2)];
    jobs.push({ trio: [who ? c : 'alchemist', ...two], seed: SEED + i * 17, diff });
  }
  const out: Out[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: +(process.env.PROC ?? cpus().length) }, () => new Promise<void>((done) => {
    const w = fork(process.argv[1], [], { env: { ...process.env, HEAL_WORKER: '1' } });
    const give = () => (next < jobs.length ? w.send({ j: jobs[next], i: next++ }) : (w.kill(), done()));
    w.on('message', (m: { i: number; r: Out }) => { out[m.i] = m.r; give(); });
    give();
  })));
  for (const who of [0, 1]) {
    const r = out.slice(who * N, who * N + N);
    const m = (f: (o: Out) => number) => r.reduce((a, o) => a + f(o), 0) / r.length;
    console.log(`${who ? 'без лекаря ' : 'с алхимиком'}: побед ${Math.round(m((o) => +o.win) * 100)} %, волна ${m((o) => o.round).toFixed(1)}, гибелей ${m((o) => o.deaths).toFixed(1)}, подъёмов ${m((o) => o.raised).toFixed(1)}, бой ${Math.round(m((o) => o.time))} с, среднее здоровье ${Math.round(m((o) => o.low) * 100)} %, лечение ${Math.round(m((o) => o.healed / o.time))}/с; первый: убийств ${Math.round(m((o) => o.kills) * 100)} %, богатства ${Math.round(m((o) => o.wealth) * 100)} %, дуэли ${Math.round((m((o) => o.duels[0]) / Math.max(0.01, m((o) => o.duels[0] + o.duels[1]))) * 100)} %, умений ${[0, 1, 2, 3, 4].map((k) => m((o) => o.skills[k]).toFixed(0)).join('/')}`);
  }
})();
