// Эндгейм ботами: открытый мир, подготовка, осады (запуск из shared/: npx tsx ../tools/sim/siege.ts)
//   N=<игр> FROM=<с какой> WORLD=<секунд мира, по умолчанию 300>. Печатает золото после мира, что построено и итоги осад.
import { Game, type Player } from '../../shared/src/sim/game';
import { DT } from '../../shared/src/constants';
import { HERO_CLASSES } from '../../shared/src/types';
import { BUILDINGS } from '../../shared/src/data/town';
import { TEMPLATE_BY_ID, computeStats, makeItem } from '../../shared/src/data/items';
import type { HeroClass } from '../../shared/src/types';
const WEAPON: Record<HeroClass, string> = { warrior: 'sword', mage: 'staff', archer: 'bow', hunter: 'glaives', summoner: 'tome', werewolf: 'claws', dwarf: 'blunderbuss', trader: 'purse', umbra: 'dirks', alchemist: 'retort' };

const N = +(process.env.N ?? 6);
let att = 0, total = 0, capT = 0;
const towns: Record<string, number> = {};
let worldGold = 0, kills = 0;
let diag = { gate: 0, cap: 0, au: 0, du: 0, ds: 0 };
const FROM = +(process.env.FROM ?? 0);
for (let i = FROM; i < FROM + N; i++) {
  const g = new Game(900 + i * 17);
  const ps = [0, 1, 2].map((k) => {
    const p = g.addBot() as Player;
    p.cls = HERO_CLASSES[(i + k * 3) % HERO_CLASSES.length];
    return p;
  });
  g.worldTime = +(process.env.WORLD ?? 300);
  // Начинаем с 25-й волны, как будто прошли всю игру: снаряжение и дома как у ботов к концу (≈4 уровень)
  g.startRound = 25;
  g.startGame();
  for (const p of ps) {
    for (const b of ['forge', 'armory', 'temple', 'shrine', 'bank'] as const) p.town[b] = 4;
    // Вещи к концу игры: легендарные (RARITY=relic — реликвии)
    for (const id of [WEAPON[p.cls], 'helm', 'leather', 'boots', 'amulet', 'ring']) {
      const it = makeItem(TEMPLATE_BY_ID[id], (process.env.RARITY ?? 'legendary') as 'legendary', 25);
      p.equip[it.slot] = it;
    }
    p.stats = computeStats(p.cls, p.equip, p.town);
    p.hp = p.stats.maxHp;
    p.gold = +(process.env.GOLD ?? 150);
  }
  g['enterWorld']();
  let t = 0;
  let g0 = 0;
  while (g.phase !== 'gameover' && t < 4000) {
    g.update(DT);
    const s = g.snapshot();
    for (const e of s.E) {
      if (e.e === 'mdie') kills++;
      if (e.e === 'siege') {
        total++;
        if (e.win) att++;
      }
    }
    if (g.phase === 'siege_prep' && !g0) {
      g0 = 1;
      worldGold += ps.reduce((a, p) => a + p.gold, 0) / 3;
    }
    if (g.phase === 'siege' && g.siegeCap > 0) capT += DT;
    if (process.env.DIAG && g.phase === 'siege') {
      const sg = g.sieges[g.siegeIdx];
      const gate = [...g.minions.values()].some((n) => n.u?.kind === 'gate');
      if (!gate && !diag.gate) diag.gate = g.siegeTime - g.timer;
      diag.cap = Math.max(diag.cap, g.siegeCap);
      diag.au = [...g.minions.values()].filter((n) => n.owner === sg.a && n.u).length;
      diag.du = [...g.minions.values()].filter((n) => n.owner === sg.d && n.u && n.speed > 0).length;
      diag.ds = [...g.minions.values()].filter((n) => n.owner === sg.d && n.u && n.speed === 0).length;
    }
    for (const e of s.E) if (process.env.DIAG && e.e === 'siege') {
      console.log(`  осада: ворота пали на ${diag.gate ? diag.gate.toFixed(0) + ' с' : '—'}, захват макс ${(diag.cap * 100).toFixed(0)} %, у штурма отрядов ${diag.au}, у защиты отрядов ${diag.du} и сооружений ${diag.ds}`);
      diag = { gate: 0, cap: 0, au: 0, du: 0, ds: 0 };
    }
    t += DT;
  }
  for (const p of ps) for (const b of BUILDINGS) towns[b] = (towns[b] ?? 0) + p.town[b] / (3 * N);
  console.log(`игра ${i}: ${g.result?.sieges?.map((s) => (s.win ? 'взят' : 'отбит')).join(', ')} за ${(t / 60).toFixed(1)} мин`);
}
console.log(`золото к концу мира в среднем ${Math.round(worldGold / N)} на героя; убито мобов ${Math.round(kills / N)} за игру`);
console.log('средние уровни:', Object.entries(towns).map(([b, v]) => `${b} ${v.toFixed(1)}`).join(', '));
console.log(`осад ${total}, взято ${att} (${Math.round((att / Math.max(1, total)) * 100)} %)`);
