// Стресс-тест симуляции: «люди» жмут что попало (ввод, умения, покупки, мусорные
// сообщения, отключения), боты добивают состав. Проверяем: нет исключений, NaN,
// разрастания сущностей; снимок сериализуется; игра доходит до конца.
// SAVE=1 — посреди игры сохраняемся и загружаемся: чаще с точного места, изредка с контрольной точки.
// N=, FROM=, START=25 (с дракона), GOLD= (стартовое золото), ENDGAME=1 — как тест-кнопка: поселение → открытый мир → осады.
import { Game, type Player } from '../../shared/src/sim/game';
import { DT } from '../../shared/src/constants';
import { cleanSave } from '../../shared/src/sim/save';
import { HERO_CLASSES } from '../../shared/src/types';

const N = +(process.env.N ?? 20);
const FROM = +(process.env.FROM ?? 0);
let fails = 0;
const maxCounts = { mobs: 0, zones: 0, projs: 0, minions: 0, snap: 0 };
const ends: Record<string, number> = {};
const cups: Record<number, number> = {}; // сколько осад было в турнирах
const saves = { live: 0, point: 0, max: 0 };
const SAVE = process.env.SAVE === '1';
const t0 = Date.now();
for (let gi = FROM; gi < FROM + N; gi++) {
  const seed = 5000 + gi;
  // mulberry32: у прежнего генератора бывали короткие циклы — «игрок» бесконечно загружал одно и то же сохранение
  let rs = (seed * 7919) | 0;
  const rnd = () => {
    rs = (rs + 0x6d2b79f5) | 0;
    let q = Math.imul(rs ^ (rs >>> 15), 1 | rs);
    q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q;
    return ((q ^ (q >>> 14)) >>> 0) / 4294967296;
  };
  let g = new Game(seed);
  const humans = 1 + (gi % 3);
  const ids: string[] = [];
  try {
    for (let i = 0; i < humans; i++) {
      const p = g.addPlayer('Игрок' + i) as Player;
      ids.push(p.id);
      g.handle(p.id, { t: 'pick', cls: HERO_CLASSES[(gi + i * 2) % HERO_CLASSES.length] });
    }
    for (let i = humans; i < 3; i++) g.handle(ids[0], { t: 'addBot' });
    for (const id of ids) g.handle(id, { t: 'ready', v: true });
    // START=25 — сразу с дракона (эндгейм почти целиком), GOLD= — стартовое золото
    if (process.env.START) g.startRound = +process.env.START;
    if (process.env.ENDGAME) g.testEndgame = true;
    g.handle(ids[0], { t: 'start' });
    if (process.env.GOLD) for (const p of g.players.values()) p.gold = +process.env.GOLD;
    if (g.phase === 'lobby') throw new Error('не стартовала');
    let t = 0;
    let points = 0;
    let dropped: string | null = null;
    while (g.phase !== 'gameover' && t < 2 * 60 * 60) {
      for (const id of ids) {
        const p = g.players.get(id);
        if (!p) continue;
        const r = rnd();
        if (r < 0.08) g.handle(id, { t: 'in', mx: rnd() * 2 - 1, mz: rnd() * 2 - 1 });
        else if (r < 0.2) {
          // Чаще всего бьёт в ближайшего врага, иногда — куда попало
          const t = rnd() < 0.7 ? g.nearestTarget(p, 30) : null;
          const dx = t ? t.x - p.x : rnd() * 2 - 1;
          const dz = t ? t.z - p.z : rnd() * 2 - 1;
          if (t && rnd() < 0.5) g.handle(id, { t: 'in', mx: dx, mz: dz });
          g.handle(id, { t: 'cast', s: (rnd() * 5) | 0, dx, dz, d: t ? Math.hypot(dx, dz) : rnd() * 14 });
        }
        else if (r < 0.2005) g.handle(id, { t: 'cast', s: 9, dx: NaN, dz: Infinity, d: -5 } as never);
        else if (r < 0.201) g.handle(id, { t: 'in', mx: 1e9, mz: NaN } as never);
        else if (r < 0.2015) g.handle(id, { t: 'buy', id: 'нет-такого' });
        else if (r < 0.202) g.handle(id, null as never);
        else if (r < 0.2025) g.handle(id, { t: 'kick', id: ids[0] });
        if ((g.phase === 'tavern' || g.phase === 'siege_shop') && rnd() < 0.05 && g.shop.length) g.handle(id, { t: 'buy', id: g.shop[(rnd() * g.shop.length) | 0].id });
        if ((g.phase === 'tavern' || g.phase === 'siege_shop') && rnd() < 0.02) g.handle(id, { t: 'ready', v: true });
        if (g.phase === 'perk' && rnd() < 0.03) g.handle(id, { t: 'perk', id: rnd() < 0.1 ? 'нет' : p.offer[(rnd() * p.offer.length) | 0] ?? '' });
        // Поселение: случайные улучшения (в том числе в чужой фазе и с мусорным id) и «готов»
        if (rnd() < 0.03) g.handle(id, { t: 'upgrade', b: (['forge', 'armory', 'temple', 'shrine', 'bank', 'walls', 'towers', 'trebuchet', 'spearmen', 'bowmen', 'knights', 'catapults', 'nope'] as const)[(rnd() * 13) | 0] as never });
        if ((g.phase === 'town' || g.phase === 'siege_prep') && rnd() < 0.02) g.handle(id, { t: 'ready', v: true });
        // Подготовка к осаде: выбор цели (в том числе себя и несуществующего)
        if (rnd() < 0.005) g.handle(id, { t: 'target', id: rnd() < 0.2 ? 'нет' : ids[(rnd() * ids.length) | 0] } as never);
      }
      if (SAVE && rnd() < 0.002) {
        const s = g.save();
        if (s) {
          const js = JSON.stringify(s);
          saves.max = Math.max(saves.max, js.length);
          const back = cleanSave(JSON.parse(js));
          if (!back) throw new Error('сохранение не читается ' + g.phase);
          const n = new Game(back.seed);
          // Точка возвращает к началу волны (в эндгейме — перед открытым миром): без счёта игра не кончилась бы
          if (points >= 3 || rnd() < 0.9) {
            if (!n.restore(back)) throw new Error('точное место не поднялось ' + g.phase);
            for (const id of ids) if (id !== dropped) n.reconnect(id);
            n.paused = false;
            saves.live++;
          } else {
            n.load(back);
            const cls = ids.map((id) => g.players.get(id)?.cls);
            ids.length = 0;
            for (const c of cls) {
              const p = n.addPlayer('Игрок', false, c);
              if (typeof p === 'string') throw new Error('не пустили: ' + p);
              ids.push(p.id);
            }
            for (const id of ids) n.handle(id, { t: 'ready', v: true });
            n.handle(ids[0], { t: 'start' });
            if ((n.phase as string) === 'lobby') throw new Error('контрольная точка не стартовала');
            dropped = null;
            saves.point++;
            points++;
          }
          g = n;
        }
      }
      // Отключение и возврат человека посреди игры
      if (humans > 1 && !dropped && rnd() < 0.0005) {
        dropped = ids[1];
        g.removePlayer(dropped);
      } else if (dropped && rnd() < 0.002) {
        g.reconnect(dropped);
        dropped = null;
      }
      g.update(DT);
      if (process.env.TRACE && g.phase === 'battle' && g.mobs.size === 1 && Math.round(t / DT) % 100 === 0) {
        const m = [...g.mobs.values()][0] as unknown as Record<string, unknown> & { x: number; z: number };
        console.log(t.toFixed(0), g.round, m.kind, m.x.toFixed(2), m.z.toFixed(2), 'target', m.target, 'windup', m.windup, 'taunt', m.tauntT, 'stun', m.stunT, 'frozen', m.frozenT, [...g.players.values()].map((p) => p.id + ':' + p.x.toFixed(1) + ',' + p.z.toFixed(1)).join(' '));
      }
      const s = g.snapshot();
      const js = JSON.stringify(s);
      if (js.includes('null,') && /"(x|z|hp)":null/.test(js)) throw new Error('null/NaN в снимке ' + g.phase + ' r' + g.round);
      maxCounts.snap = Math.max(maxCounts.snap, js.length);
      for (const p of g.players.values()) if (!Number.isFinite(p.x) || !Number.isFinite(p.z) || !Number.isFinite(p.hp)) throw new Error(`NaN у героя ${p.cls} r${g.round}`);
      for (const m of g.mobs.values()) if (!Number.isFinite(m.x) || !Number.isFinite(m.z) || !Number.isFinite(m.hp)) throw new Error(`NaN у моба ${m.kind} r${g.round}`);
      for (const n of g.minions.values()) if (!Number.isFinite(n.x) || !Number.isFinite(n.z) || !Number.isFinite(n.hp)) throw new Error(`NaN у помощника ${n.u?.kind ?? n.kind} ${g.phase}`);
      if (!Number.isFinite(g.timer)) throw new Error('NaN таймера ' + g.phase);
      maxCounts.mobs = Math.max(maxCounts.mobs, g.mobs.size);
      maxCounts.zones = Math.max(maxCounts.zones, g.zones.size);
      maxCounts.projs = Math.max(maxCounts.projs, (g as unknown as { projs: Map<string, unknown> }).projs?.size ?? 0);
      maxCounts.minions = Math.max(maxCounts.minions, g.minions.size);
      t += DT;
    }
    // Турнир осад: места у всех разные, в финале — победители первых двух осад
    const cup = g.phase === 'gameover' ? g.result?.sieges : undefined;
    if (cup?.length) {
      const won = (x: { a: string; d: string; win: boolean | null }) => (x.win ? x.a : x.d), pl = g.result!.places ?? [];
      if (new Set(pl).size !== g.players.size || pl.length !== g.players.size) throw new Error('места турнира: ' + pl.join(','));
      if (cup.some((x) => x.win === null || x.a === x.d) || cup.length > 3) throw new Error('осады турнира: ' + JSON.stringify(cup));
      if (cup.length === 3 && [cup[2].a, cup[2].d].sort().join() !== [won(cup[0]), won(cup[1])].sort().join()) throw new Error('не те в финале: ' + JSON.stringify(cup));
      cups[cup.length] = (cups[cup.length] ?? 0) + 1;
    }
    const key = g.phase === 'gameover' ? (g.result?.win ? 'победа' : 'поражение r' + g.round) : 'зависла r' + g.round + ' ' + g.phase;
    ends[key] = (ends[key] ?? 0) + 1;
    if (key.startsWith('зависла')) {
      const gg = g as unknown as { spawnQueue: unknown[]; timer: number };
      console.log('ЗАВИСЛА seed', seed, 'таймер', gg.timer, 'очередь', gg.spawnQueue?.length, 'мобы', [...g.mobs.values()].map((m) => `${m.kind}@${m.x.toFixed(1)},${m.z.toFixed(1)} hp${m.hp.toFixed(0)} spawnT${(m as unknown as { spawnT: number }).spawnT}`).join('; '));
      console.log('   герои', [...g.players.values()].map((p) => `${p.cls}${p.bot ? '(бот)' : ''} ${p.alive ? 'жив' : 'мёртв'} ${p.x.toFixed(1)},${p.z.toFixed(1)} conn${p.connected} spect${p.spectator} resp${p.respawn.toFixed(1)}`).join('; '), 'граница', g.bound);
    }
  } catch (e) {
    fails++;
    console.log(`игра ${gi} (seed ${seed}) упала на r${g.round} ${g.phase}:`, (e as Error).stack?.split('\n').slice(0, 4).join(' | '));
  }
}
console.log('исходы', ends, 'турниров по числу осад', cups, 'падений', fails, 'максимумы', maxCounts, SAVE ? saves : '', `за ${((Date.now() - t0) / 1000).toFixed(0)}с`);
