// Чем заняты штурмующие в осаде (запуск из shared/: npx tsx ../tools/sim/siege-diag.ts) — без открытого мира, быстро.
//   N=<осад> FROM=<с какой> LV=<уровень армии и укреплений обеих сторон, 0..5> V=1 — строка на осаду; CLS=archer — штурмует только этот класс.
import { Game, type Player } from '../../shared/src/sim/game';
import { DT } from '../../shared/src/constants';
import { HERO_CLASSES, type HeroClass } from '../../shared/src/types';
import { BUILDINGS, PLAZA, GATE_POS, WALL_C, WALL_R } from '../../shared/src/data/town';
import { TEMPLATE_BY_ID, computeStats, makeItem } from '../../shared/src/data/items';

const WEAPON: Record<HeroClass, string> = { warrior: 'sword', mage: 'staff', archer: 'bow', hunter: 'glaives', summoner: 'tome', werewolf: 'claws', dwarf: 'blunderbuss', trader: 'purse', umbra: 'dirks', alchemist: 'retort' };
const N = +(process.env.N ?? 21);
const FROM = +(process.env.FROM ?? 0);
const LV = +(process.env.LV ?? 3);
const T = { won: 0, n: 0, gate: 0, time: 0, left: 0, deaths: 0, defDeaths: 0 };
const H = { all: 0, stuck: 0, plaza: 0, tower: 0, dead: 0, open: 0, uStuck: 0, uAll: 0, uPlaza: 0 };
const byCls: Record<string, [number, number]> = {};
const inside = (x: number, z: number) => Math.hypot(x - WALL_C.x, z - WALL_C.z) < WALL_R;
for (let i = FROM; i < FROM + N; i++) {
  const g = new Game(5000 + i * 31);
  const ps = [0, 1].map((k) => {
    const p = g.addBot() as Player;
    p.cls = HERO_CLASSES[(k ? i + 1 + Math.floor(i / HERO_CLASSES.length) : i) % HERO_CLASSES.length];
    if (!k && process.env.CLS) p.cls = process.env.CLS as HeroClass;
    return p;
  });
  g.startRound = 25;
  g.startGame();
  for (const p of ps) {
    for (const b of BUILDINGS) p.town[b] = ['forge', 'armory', 'temple', 'shrine', 'bank'].includes(b) ? 4 : Math.max(0, Math.min(5, LV + ((i + b.length) % 3) - 1));
    for (const id of [WEAPON[p.cls], 'helm', 'leather', 'boots', 'amulet', 'ring']) {
      const it = makeItem(TEMPLATE_BY_ID[id], 'legendary', 25);
      p.equip[it.slot] = it;
    }
    p.stats = computeStats(p.cls, p.equip, p.town);
  }
  g.siegeTargets.set(ps[0].id, ps[1].id);
  g['startSieges']();
  let t = 0, gateT = 0;
  const hist = new Map<number | string, [number, number, number]>();
  let wasA = true, wasD = true;
  let res: boolean | null = null;
  while (res === null && t < 200) {
    g.update(DT);
    t += DT;
    for (const e of g.snapshot().E) if (e.e === 'siege') res = e.win;
    if (g.phase !== 'siege') continue;
    const a = ps[0], d = ps[1];
    if (wasA && !a.alive) T.deaths++;
    if (wasD && !d.alive) T.defDeaths++;
    wasA = a.alive; wasD = d.alive;
    const gate = [...g.minions.values()].some((n) => n.u?.kind === 'gate');
    if (!gate && !gateT) gateT = g.siegeTime - g.timer;
    H.all += DT;
    if (!gate) H.open += DT;
    if (!a.alive) H.dead += DT;
    else {
      if (Math.hypot(a.x - PLAZA.x, a.z - PLAZA.z) < PLAZA.r + 0.6) H.plaza += DT;
      const nt = g.nearestTarget(a, 60);
      if (!gate && nt?.kind === 'n' && nt.n.u && ['tower', 'treb'].includes(nt.n.u.kind) && Math.hypot(nt.x - a.x, nt.z - a.z) < 11) H.tower += DT;
    }
    // Стоит на месте больше 2 с не на площади и не у цели
    const watch = (id: string | number, x: number, z: number, busy: boolean, hero: boolean) => {
      const h = hist.get(id) ?? [x, z, 0];
      if (Math.hypot(x - h[0], z - h[1]) > 0.6 || busy) hist.set(id, [x, z, 0]);
      else {
        h[2] += DT;
        hist.set(id, h);
        if (h[2] > 2) hero ? (H.stuck += DT) : (H.uStuck += DT);
      }
    };
    // Дело — бить кого-то (перезарядка атаки идёт) или стоять на площади
    if (a.alive) watch('a', a.x, a.z, Math.hypot(a.x - PLAZA.x, a.z - PLAZA.z) < PLAZA.r + 0.6 || a.cds[0] > 0, true);
    for (const n of g.minions.values()) if (n.owner === a.id && n.u && n.speed > 0) {
      H.uAll += DT;
      const pl = Math.hypot(n.x - PLAZA.x, n.z - PLAZA.z) < PLAZA.r + 0.6;
      if (pl) H.uPlaza += DT;
      watch(n.id, n.x, n.z, pl || n.atkCd > -0.6, false);
    }
    void inside;
  }
  T.n++;
  const c = (byCls[ps[0].cls] ??= [0, 0]);
  c[1]++;
  if (res) { T.won++; c[0]++; T.time += t; }
  T.gate += gateT || 150;
  if (process.env.V) console.log(`${i} ${ps[0].cls} → ${ps[1].cls}: ${res ? 'взят' : 'отбит'} за ${t.toFixed(0)} с, ворота ${gateT ? gateT.toFixed(0) : '—'} с, флаг ${(g.siegeCap * 100).toFixed(0)} %`);
}
const p = (v: number, o = H.all) => ((v / o) * 100).toFixed(0) + ' %';
console.log(`осад ${T.n}, взято ${T.won} (${Math.round((T.won / T.n) * 100)} %), в среднем за ${(T.time / Math.max(1, T.won)).toFixed(0)} с; ворота падают на ${(T.gate / T.n).toFixed(0)} с`);
console.log(`герой штурма: погибает ${(T.deaths / T.n).toFixed(1)} раза, мёртв ${p(H.dead)}, стоит без дела ${p(H.stuck)}; ворота открыты: на площади ${p(H.plaza, H.open)}, у башен/требушетов ${p(H.tower, H.open)}; герой защиты погибает ${(T.defDeaths / T.n).toFixed(1)}`);
console.log(`отряды штурма: стоят без дела ${p(H.uStuck, H.uAll)}, на площади ${p(H.uPlaza, H.uAll)}`);
console.log('по классам:', Object.entries(byCls).map(([c, [w, n]]) => `${c} ${w}/${n}`).join(', '));
