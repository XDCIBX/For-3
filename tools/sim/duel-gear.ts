// С какими вещами герои на самом деле выходят на дуэли: полные игры ботов → образцы «редкость и волна покупки каждой
// вещи + дома» в tools/sim/duel-gear.json. По ним duels.ts и duel-tune.ts проводят «живые» дуэли (клетки `20:live`): вещи разной
// редкости, пустые места, кузница и храм — как в игре, а не ровный комплект. Заодно — какие вещи берёт каждый класс (`own`). Запуск из shared/: npx tsx ../tools/sim/duel-gear.ts
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { Game, type Player } from '../../shared/src/sim/game';
import { DT } from '../../shared/src/constants';
import { HERO_CLASSES, type HeroClass, type Rarity } from '../../shared/src/types';
import { Rng } from '../../shared/src/rng';

/** Вещи по местам: [редкость, волна покупки] или null; дома 0–4. */
export interface Shape { gear: Record<string, [Rarity, number]>; town: number[] }

/** Какие вещи в каком месте носит класс: сколько раз встретилась. */
export type Own = Record<string, Record<string, Record<string, number>>>;

function play(seed: number, out: Record<number, Shape[]>, own: Own) {
  const rng = new Rng(seed);
  const g = new Game(seed);
  const left = [...HERO_CLASSES];
  const ps = Array.from({ length: 3 }, () => { const p = g.addBot() as Player; p.cls = left.splice(rng.int(0, left.length - 1), 1)[0] as HeroClass; return p; });
  const bought = new Map<string, number>();
  g.startGame();
  let t = 0, was = '';
  while (g.phase !== 'gameover' && t < 9000 && g.round <= 24) {
    g.update(DT);
    g.events.length = 0;
    t += DT;
    if (g.phase !== was)
      for (const p of ps) for (const it of Object.values(p.equip)) if (it && !bought.has(it.id)) bought.set(it.id, g.round);
    if (g.phase === 'duel_intro' && was !== 'duel_intro' && was !== 'duel_end')
      for (const p of ps) {
        for (const [slot, it] of Object.entries(p.equip)) if (it) ((own[p.cls] ??= {})[slot] ??= {})[it.tpl] = (own[p.cls][slot][it.tpl] ?? 0) + 1;
        (out[g.round] ??= []).push({
          gear: Object.fromEntries(Object.entries(p.equip).filter(([, it]) => it).map(([s, it]) => [s, [it!.rarity, bought.get(it!.id) ?? g.round]])),
          town: Object.values(p.town).slice(0, 5) as number[],
        });
      }
    was = g.phase;
  }
}

if (process.env.GEAR_WORKER) {
  const out: Record<number, Shape[]> = {}, own: Own = {}, t0 = Date.now();
  for (let s = 0; Date.now() - t0 < 40000; s++) play(+process.env.GEAR_WORKER * 1e5 + s, out, own);
  process.send!({ out, own }, () => process.exit(0));
} else if (process.argv[1].endsWith('duel-gear.ts')) {
  const all: Record<number, Shape[]> = {}, own: Own = {};
  void Promise.all([1, 2, 3, 4].map((w) => new Promise<void>((done) => {
    fork(process.argv[1], [], { env: { ...process.env, GEAR_WORKER: String(w) } }).on('message', (m: { out: Record<number, Shape[]>; own: Own }) => {
      for (const [r, a] of Object.entries(m.out)) (all[+r] ??= []).push(...a);
      for (const [c, slots] of Object.entries(m.own)) for (const [sl, t] of Object.entries(slots)) for (const [id, n] of Object.entries(t))
        ((own[c] ??= {})[sl] ??= {})[id] = (own[c][sl][id] ?? 0) + n;
      done();
    });
  }))).then(() => {
    for (const r of Object.keys(all)) {
      const a = all[+r];
      console.log(`волна ${r}: ${a.length} героев, вещей в среднем ${(a.reduce((q, x) => q + Object.keys(x.gear).length, 0) / a.length).toFixed(1)}`);
      // Хватает 80 образцов на волну
      all[+r] = a.filter((_, i) => i % Math.ceil(a.length / 80) === 0);
    }
    writeFileSync(new URL('./duel-gear.json', 'file://' + process.argv[1]).pathname, '{\n' + `"own": ${JSON.stringify(own)},\n` + Object.entries(all).map(([r, a]) => `"${r}": [\n${a.map((x) => JSON.stringify(x)).join(',\n')}\n]`).join(',\n') + '\n}\n');
  });
}
