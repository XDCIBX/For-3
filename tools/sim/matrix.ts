// Матрица полных игр: сложность × состав × снаряжение × стартовая волна. Ищет то, что не ловит «доля побед»:
// падения, NaN, застрявших мобов и ботов, выход за карту и внутрь препятствий, слишком долгие волны, отрицательное
// золото, забытые объекты между фазами, медленные тики. Каждая вещь лавки хотя бы раз надета на подходящий класс.
//   N=<игр> FROM=<первая> (запуск из shared/: npx tsx ../tools/sim/matrix.ts), GOD=1 — герои не умирают (проходят всё),
//   ENDGAME=1 — поселение → открытый мир (2 мин) → осады
import { Game, type Player } from '../../shared/src/sim/game';
import { DT } from '../../shared/src/constants';
import { HERO_CLASSES, RARITIES, SLOTS, type HeroClass } from '../../shared/src/types';
import { DIFFICULTIES } from '../../shared/src/data/difficulty';
import { ITEM_TEMPLATES, computeStats, makeItem } from '../../shared/src/data/items';
import { MOBS } from '../../shared/src/data/mobs';
import { worldForPhase } from '../../shared/src/world';

const N = +(process.env.N ?? 30), FROM = +(process.env.FROM ?? 0);
const GOD = process.env.GOD === '1', ENDGAME = process.env.ENDGAME === '1';
const STARTS = [1, 1, 6, 11, 16, 21, 24, 25];
const notes = new Map<string, { n: number; ex: string }>();
const note = (k: string, ex: string) => { const o = notes.get(k); if (o) o.n++; else notes.set(k, { n: 1, ex }); };
const ends: Record<string, number> = {};
const worn = new Set<string>();
const turn: Record<string, number> = {};
let ticks = 0, busy = 0;
const slow: { ms: number; at: string }[] = [];
for (let gi = FROM; gi < FROM + N; gi++) {
  const g = new Game(9000 + gi * 13);
  const diff = DIFFICULTIES[gi % 3];
  g.difficulty = diff;
  const ps = [0, 1, 2].map((k) => { const p = g.addBot() as Player; p.cls = HERO_CLASSES[(gi * 3 + k * (1 + (gi >> 3) % 3)) % HERO_CLASSES.length] as HeroClass; return p; });
  if (ENDGAME) g.testEndgame = true;
  else g.startRound = STARTS[gi % STARTS.length];
  const rar = RARITIES[(gi >> 1) % RARITIES.length];
  const tag = () => `игра ${gi} ${diff} ${ps.map((p) => p.cls).join('+')} ${rar} волна ${g.round} ${g.phase}`;
  try {
    g.startGame();
    if (gi % 4 !== 0) for (const [k, p] of ps.entries()) {
      for (const s of SLOTS) {
        const pool = ITEM_TEMPLATES.filter((t) => t.slot === s && (!t.cls || t.cls === p.cls));
        if (!pool.length) continue;
        const ck = `${p.cls}|${s}`;
        const tpl = pool[(turn[ck] = (turn[ck] ?? FROM) + 1) % pool.length];
        p.equip[s] = makeItem(tpl, tpl.only ?? rar, Math.max(1, g.round));
        worn.add(tpl.id);
      }
      p.stats = computeStats(p.cls, p.equip, p.town);
      p.hp = p.stats.maxHp;
      for (const [f, v] of Object.entries(p.stats)) if (!Number.isFinite(v)) note('NaN в характеристиках ' + f, tag());
    }
    let t = 0, phT = 0, ph = '', rd = 0;
    const still = new Map<string | number, { x: number; z: number; t: number; hp: number }>();
    while (g.phase !== 'gameover' && t < 9000) {
      if (g.phase !== ph || g.round !== rd) { ph = g.phase; rd = g.round; phT = 0; still.clear(); }
      if (GOD) for (const p of ps) if (p.alive && !g.phase.startsWith('duel')) p.hp = p.stats.maxHp;
      const a = performance.now();
      g.update(DT);
      const s = g.snapshot();
      const ms = performance.now() - a;
      busy += ms; ticks++;
      if (ms > 12) slow.push({ ms, at: tag() });
      t += DT; phT += DT;
      const fight = ph === 'battle' || ph === 'duel' || ph === 'siege' || ph === 'world';
      if (ph === 'battle' && Math.abs(phT - 420) < DT) note('волна дольше 7 минут', tag() + ' мобов ' + g.mobs.size + ' ' + [...g.mobs.values()].slice(0, 3).map((m) => `${m.kind}@${m.x.toFixed(1)},${m.z.toFixed(1)}`));
      if (g.tick % 20) continue;
      if (/null/.test(JSON.stringify([s.P.map((p) => [p.x, p.z, p.hp, p.g, p.r]), s.M.map((m) => [m.x, m.z, m.hp, m.r]), s.S.map((m) => [m.x, m.z, m.hp, m.r]), s.R.map((r) => [r.x, r.z, r.vx, r.vz])]))) note('NaN в снимке', tag());
      if (g.phase !== ph) continue;
      if (!fight) {
        if ((ph === 'tavern' || ph === 'town') && phT > 2 && (g.mobs.size || g.zones.size || s.R.length)) note('забытые объекты в ' + ph, `${tag()} мобы ${g.mobs.size} зоны ${g.zones.size} снаряды ${s.R.length}`);
        continue;
      }
      const w = ph === 'duel' ? null : worldForPhase(g.seed, g.round, g.phase, ph === 'siege' ? g.players.get(g.sieges[g.siegeIdx]?.d)?.town : null);
      const check = (id: string | number, who: string, x: number, z: number, r: number, hp: number, lim: number, busyNow: boolean) => {
        const rad = w?.radius ?? 13;
        if (Math.hypot(x, z) > rad + 1.5) note('за краем карты: ' + who, `${tag()} ${x.toFixed(1)},${z.toFixed(1)}`);
        if (w && !MOBS[who as 'drake']?.flying) for (const o of w.obstacles) if ((o.kind as string) !== 'gate' && Math.hypot(o.x - x, o.z - z) < o.r * 0.55) { note(`внутри препятствия ${o.kind}: ${who}`, `${tag()} ${x.toFixed(1)},${z.toFixed(1)}`); break; }
        const o = still.get(id);
        if (!o || Math.hypot(o.x - x, o.z - z) > 0.6 || o.hp !== hp || busyNow) still.set(id, { x, z, t: phT, hp });
        else if (phT - o.t > lim) { note('застрял: ' + who, `${tag()} ${x.toFixed(1)},${z.toFixed(1)} на ${phT.toFixed(0)} с`); o.t = phT + 1e9; }
      };
      for (const m of g.mobs.values()) {
        const near = Math.min(...ps.filter((p) => p.alive).map((p) => Math.hypot(p.x - m.x, p.z - m.z)), 1e9);
        check(m.id, m.kind, m.x, m.z, MOBS[m.kind].radius, m.hp, 25, ph === 'world' || near > 1e8 || m.windup >= 0 || near < MOBS[m.kind].range + 2 || m.kind === 'dragon');
        if (m.hp <= 0 && !(m.downT > 0)) note('моб с 0 здоровья жив: ' + m.kind, tag());
      }
      for (const p of ps) {
        if (p.gold < 0) note('золото < 0', tag());
        if (p.alive && !p.spectator) check(p.id, 'бот ' + p.cls, p.x, p.z, 0.55, p.hp, ph === 'siege' ? 60 : 30, (ph !== 'battle' && ph !== 'world') || p.dmgDealt !== (p as unknown as { _d?: number })._d);
        (p as unknown as { _d?: number })._d = p.dmgDealt;
      }
    }
    const key = g.phase === 'gameover' ? `${diff} ${g.result?.win ? 'победа' : 'поражение'}` : 'ЗАВИСЛА ' + g.phase;
    if (g.phase !== 'gameover') note('игра не закончилась', tag());
    ends[key] = (ends[key] ?? 0) + 1;
  } catch (e) {
    note('ПАДЕНИЕ ' + (e as Error).message, tag() + ' ' + (e as Error).stack?.split('\n').slice(1, 4).join(' | '));
  }
}
console.log('исходы', JSON.stringify(ends), `тиков ${ticks}, среднее ${(busy / ticks).toFixed(3)} мс`);
slow.sort((a, b) => b.ms - a.ms);
console.log('медленные тики (>12 мс):', slow.length, slow.slice(0, 6).map((s) => `${s.ms.toFixed(0)}мс ${s.at}`));
const miss = ITEM_TEMPLATES.filter((t) => !worn.has(t.id)).map((t) => t.id);
console.log(miss.length ? 'не надеты: ' + miss.join(' ') : 'все вещи надеты хотя бы раз');
for (const [k, v] of [...notes].sort((a, b) => b[1].n - a[1].n)) console.log(`! ${k} ×${v.n} — ${v.ex}`);
if (!notes.size) console.log('замечаний нет');
