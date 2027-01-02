// Сравнение предметов одного слота: каждый против первого в классе в зеркальных дуэлях (остальное снаряжение равное).
// npx tsx tools/sim/weapons.ts [N=24] [CLS=warrior,mage] [SLOT=weapon|armor|helmet|boots|amulet|ring] [ROUNDS=10,20]
// 50 % — вещи равны; ниже 35 % или выше 65 % — вещь слабее/сильнее соседей по лавке.
import { COMPANION_OF, Game, HERO_CLASSES, ITEM_TEMPLATES, TEMPLATE_BY_ID, computeStats, makeItem, type HeroClass, type Player, type Rarity } from '../../shared/src';

const N = +(process.env.N ?? 24);
const SLOT = process.env.SLOT ?? 'weapon';
const CLS = (process.env.CLS?.split(',') ?? [...HERO_CLASSES]) as HeroClass[];
const ROUNDS = (process.env.ROUNDS ?? '10,20').split(',').map(Number);
const RAR: Record<number, Rarity> = { 5: 'common', 10: 'rare', 15: 'epic', 20: 'legendary', 24: 'relic' };
const BASE: Record<HeroClass, string> = { warrior: 'sword', mage: 'staff', archer: 'bow', hunter: 'glaives', summoner: 'tome', werewolf: 'claws', dwarf: 'blunderbuss', trader: 'purse', umbra: 'dirks', alchemist: 'retort' };
const KIT = ['helm', 'leather', 'boots', 'amulet', 'ring'];
const DT = 1 / 20;
let seed = 500000;

/** Одна дуэль: 1 — победил предмет a, 0 — b, 0.5 — ничья. */
function duel(cls: HeroClass, round: number, a: string, b: string, flip: boolean): number {
  const g = new Game(seed++);
  const ps: Player[] = [];
  for (const id of flip ? [b, a] : [a, b]) {
    const p = g.addBot() as Player;
    p.cls = cls;
    for (const t of [BASE[cls], ...KIT, id]) {
      const it = makeItem(TEMPLATE_BY_ID[t], RAR[round], round);
      p.equip[it.slot] = it;
    }
    if (round > 10) p.equip.companion = makeItem(COMPANION_OF[cls], 'relic', round);
    p.stats = computeStats(cls, p.equip);
    p.hp = p.stats.maxHp;
    ps.push(p);
  }
  const me = flip ? ps[1].id : ps[0].id;
  g.startRound = round;
  g.startGame();
  for (let t = 0; t < 200; t += DT) {
    g.update(DT);
    for (const e of g.snapshot().E) if (e.e === 'duel') return e.winner === null ? 0.5 : e.winner === me ? 1 : 0;
  }
  return 0.5;
}

for (const cls of CLS) {
  const list = ITEM_TEMPLATES.filter((t) => t.slot === SLOT && (!t.cls || t.cls === cls)).map((t) => t.id);
  const base = SLOT === 'weapon' ? BASE[cls] : KIT.find((k) => TEMPLATE_BY_ID[k].slot === SLOT)!;
  const row = list.filter((id) => id !== base).map((id) => {
    const w = ROUNDS.map((r) => {
      let s = 0;
      for (let i = 0; i < N; i++) s += duel(cls, r, id, base, i % 2 === 1);
      return Math.round((s / N) * 100);
    });
    return `${id} ${w.join('/')}`;
  });
  console.log(`${cls} (против ${base}, волны ${ROUNDS.join('/')}): ${row.join(', ')}`);
}
