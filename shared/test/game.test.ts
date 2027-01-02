import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, type Player } from '../src/sim/game';
import { DT, MAX_ROUNDS, PVP_EVERY, TRADER_GOLD, TRADER_SELL, isPvpRound } from '../src/constants';
import { Rng } from '../src/rng';
import { COMPANION_OF, TEMPLATE_BY_ID, computeStats, emptyEquip, generateShop, makeItem, sellValue } from '../src/data/items';
import { HERO_CLASSES, type HeroClass, type Rarity } from '../src/types';
import { CLASSES } from '../src/data/classes';
import { mobScale, roundComposition } from '../src/data/mobs';
import { PATHS, PATH_IDS, PERKS, PERK_BY_ID, pathsOf } from '../src/data/perks';
import { DUEL_POWER, WAVE_POWER, duelEven, duelPower } from '../src/data/balance';
import { BUILDING_DEFS, GATE_POS, HOUSE_FOOT, PLAZA, SIEGE_GOLD, TOWN_MAX, TOWN_SPOTS, TOWN_TIME, WALL_C, WALL_R } from '../src/data/town';
import { FARM_COTTAGE, FARM_R, cityMerchant, cityPlaza, cityRot, cityToWorld, generateOpenWorld, generateSiegeMap, generateWorld, hitsSolid, shotBlocked, type Obstacle } from '../src/world';
import { DeltaEncoder, decodeSnapshot } from '../src/sim/delta';
import { WireDecoder, WireEncoder } from '../src/sim/wire';
import type { Snapshot } from '../src/protocol';
import { nextSiege, siegeLoser, siegeOut, siegePlaces, siegeWinner, type SiegePair, type SiegeResult, type SiegeStep } from '../src/sim/siegeCup';
import { Room } from '../src/sim/room';

function run(g: Game, seconds: number, until?: () => boolean) {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    g.update(DT);
    g.snapshot();
    if (until?.()) return;
  }
}

function threePlayers(): [Game, Player, Player, Player] {
  const g = new Game(12345);
  const a = g.addPlayer('Аня') as Player;
  const b = g.addPlayer('Боря') as Player;
  const c = g.addPlayer('Вика') as Player;
  return [g, a, b, c];
}

test('мир генерируется детерминированно', () => {
  const w1 = generateWorld(42);
  const w2 = generateWorld(42);
  assert.deepEqual(w1, w2);
  assert.ok(w1.obstacles.filter((o) => o.kind === 'tree').length > 30);
  assert.equal(w1.spawns.length, 5);
});

test('каждому игроку достаётся свой класс, максимум 3 игрока', () => {
  const [g, a, b, c] = threePlayers();
  assert.deepEqual(new Set([a.cls, b.cls, c.cls]), new Set(['warrior', 'mage', 'archer']));
  assert.equal(typeof g.addPlayer('Лишний'), 'string');
  // Нельзя взять занятый класс
  g.handle(a.id, { t: 'pick', cls: b.cls });
  assert.notEqual(a.cls, b.cls);
  assert.ok(a.host && !b.host);
});

test('золото за убийство начисляется убийце', () => {
  const [g, a, b] = threePlayers();
  g.startGame();
  run(g, 3.2);
  assert.equal(g.phase, 'battle');
  const m = g.spawnMob('goblin', a.x + 1, a.z);
  m.spawnT = 0;
  const goldA = a.gold;
  const goldB = b.gold;
  g.damageMob(m, 9999, false, a.id);
  assert.ok(a.gold > goldA, 'убийца получил золото');
  assert.equal(b.gold, goldB, 'остальные — нет');
  assert.equal(a.kills, 1);
});

test('мобов становится больше с каждым раундом', () => {
  const g = new Game(7);
  g.addPlayer('Соло');
  g.addBot();
  g.addBot();
  g.startGame();
  run(g, 3.2);
  const r1 = g.mobsTotal;
  g.round = 3;
  g['startBattle']();
  const r3 = g.mobsTotal;
  assert.ok(r3 > r1, `${r3} > ${r1}`);
});

/** Все берут первую карточку — и сразу в таверну. */
function pickAll(g: Game) {
  assert.equal(g.phase, 'perk');
  for (const p of g.players.values()) g.handle(p.id, { t: 'perk', id: p.offer[0] });
  run(g, 3, () => g.phase !== 'perk');
}

test('общий магазин: купленный предмет пропадает у всех', () => {
  const [g, a, b] = threePlayers();
  g.startGame();
  g.phase = 'clear';
  g.timer = 0.01;
  run(g, 0.1);
  pickAll(g);
  assert.equal(g.phase, 'tavern');
  const it = g.shop.find((i) => !i.cls || i.cls === a.cls)!;
  a.gold = 10_000;
  const before = g.shop.length;
  g.handle(a.id, { t: 'buy', id: it.id });
  assert.equal(g.shop.length, before - 1);
  assert.equal(a.equip[it.slot]?.id, it.id);
  // Второй игрок уже не может купить этот предмет
  b.gold = 10_000;
  g.handle(b.id, { t: 'buy', id: it.id });
  assert.notEqual(b.equip[it.slot]?.id, it.id);
  const snap = g.snapshot();
  assert.ok(!snap.shop || !snap.shop.some((i) => i.id === it.id));
});

test('чужое оружие купить нельзя, без денег — тоже', () => {
  const [g, a] = threePlayers();
  g.startGame();
  g.phase = 'clear';
  g.timer = 0.01;
  run(g, 0.1);
  pickAll(g);
  const foreign = g.shop.find((i) => i.cls && i.cls !== a.cls)!;
  a.gold = 10_000;
  g.handle(a.id, { t: 'buy', id: foreign.id });
  assert.ok(g.shop.some((i) => i.id === foreign.id));
  a.gold = 0;
  const own = g.shop.find((i) => !i.cls)!;
  g.handle(a.id, { t: 'buy', id: own.id });
  assert.ok(g.shop.some((i) => i.id === own.id));
});

test('каждый 5-й раунд — ПвП дуэли между всеми; победа даёт золото, поражение отнимает', () => {
  const [g, a, b, c] = threePlayers();
  g.startGame();
  g.round = PVP_EVERY;
  g.beginRound();
  for (const p of [a, b, c]) p.gold = 200;
  run(g, 3.2);
  assert.equal(g.phase, 'duel_intro');
  assert.equal(g.duels.length, 3);
  const pairs = g.duels.map((d) => d.slice().sort().join('-')).sort();
  assert.deepEqual(pairs, [`${a.id}-${b.id}`, `${a.id}-${c.id}`, `${b.id}-${c.id}`].sort());
  run(g, 3.2);
  assert.equal(g.phase, 'duel');
  const [x, y] = g.duels[0].map((id) => g.players.get(id)!);
  const { win, lose } = g.pvpReward();
  g.damagePlayer(y, 99999, false, x.id);
  assert.equal(g.phase, 'duel_end');
  assert.equal(x.gold, 200 + win);
  assert.equal(y.gold, 200 - lose);
});

test('боты проходят первый раунд сами', () => {
  const g = new Game(99);
  g.addBot();
  g.addBot();
  g.addBot();
  g.startGame();
  run(g, 240, () => g.phase === 'tavern' || g.phase === 'gameover');
  assert.equal(g.phase, 'tavern');
  const total = [...g.players.values()].reduce((s, p) => s + p.kills, 0);
  assert.equal(total, g.mobsTotal);
});

test('полная симуляция с ботами до ПвП раунда не падает', () => {
  const g = new Game(2024);
  g.addBot();
  g.addBot();
  g.addBot();
  g.startGame();
  let sawDuel = false;
  run(g, 1500, () => {
    if (g.phase === 'duel') sawDuel = true;
    return g.round > PVP_EVERY || g.phase === 'gameover';
  });
  assert.ok(sawDuel || g.phase === 'gameover', `phase=${g.phase} round=${g.round}`);
});

test('охотник бьёт двумя клинками, призыватель призывает помощников, которые атакуют мобов', () => {
  const [g, a, b] = threePlayers();
  g.handle(a.id, { t: 'pick', cls: 'hunter' });
  g.handle(b.id, { t: 'pick', cls: 'summoner' });
  assert.equal(a.cls, 'hunter');
  assert.equal(b.cls, 'summoner');
  g.startGame();
  run(g, 3.2);
  assert.equal(g.phase, 'battle');
  for (const m of g.mobs.values()) m.hp = 0;
  g.mobs.clear();
  // Двойной удар: два попадания по одному мобу
  const m = g.spawnMob('orc', a.x + 1.2, a.z);
  m.spawnT = 0;
  a.rot = Math.atan2(m.x - a.x, m.z - a.z);
  g.castSkill(a, 0, (m.x - a.x) / 1.2, 0, 1.2);
  const hits = g.snapshot().E.filter((e) => e.e === 'dmg' && e.tp === 'm' && e.id === m.id);
  assert.equal(hits.length, 2);
  // Волки появляются и наносят урон мобу
  g.castSkill(b, 1, 1, 0, 0);
  const wolves = [...g.minions.values()].filter((n) => n.owner === b.id && n.kind === 'wolf');
  assert.equal(wolves.length, 2);
  const target = g.spawnMob('troll', b.x + 3, b.z);
  target.spawnT = 0;
  target.dmg = 0;
  const hp0 = target.hp;
  run(g, 3);
  assert.ok(target.hp < hp0, 'помощники атакуют мобов');
  assert.ok(g.snapshot().S.length >= 2);
});

test('тролль-вождь бросает молот: тот ранит героя и возвращается к боссу', () => {
  const g = new Game(5);
  const p = g.addPlayer('Аня') as Player;
  g.startGame();
  run(g, 3.2);
  for (const m of [...g.mobs.values()]) g.mobs.delete(m.id);
  const boss = g.spawnMob('troll', p.x + 10, p.z);
  boss.spawnT = 0;
  boss.throwCd = 0;
  boss.slamCd = 99;
  p.stats.maxHp = p.hp = 99999;
  const kinds: string[] = [];
  let hits = 0;
  for (let i = 0; i < Math.round(4 / DT); i++) {
    g.update(DT);
    for (const e of g.snapshot().E) {
      if (e.e === 'fx' && e.k.startsWith('h')) kinds.push(e.k);
      if (e.e === 'dmg' && e.tp === 'p') hits++;
    }
  }
  assert.deepEqual(kinds, ['hwind', 'hthrow', 'hturn', 'hcatch']);
  assert.equal(hits, 1, 'один удар за бросок');
  assert.equal(boss.hammer, 0);
  assert.ok(boss.throwCd >= 5, 'после поимки — перезарядка');
});

test('тотем призывателя каждые полсекунды ранит врагов в круге; золото с мобов: 75% × 1,25 × 1,35', () => {
  const [g, a] = threePlayers();
  g.handle(a.id, { t: 'pick', cls: 'summoner' });
  g.startGame();
  run(g, 3.2);
  for (const m of [...g.mobs.values()]) g.mobs.delete(m.id);
  const mob = g.spawnMob('troll', a.x + 4, a.z);
  mob.spawnT = 0;
  mob.dmg = 0;
  mob.throwCd = mob.slamCd = 99;
  assert.ok(Math.abs(mob.gold - 120 * 0.75 * 1.25 * 1.35) < 0.01, 'добыча босса — 75% × 1,25 × 1,35');
  g.castSkill(a, 3, 1, 0, 4);
  let pulses = 0;
  for (let i = 0; i < Math.round(2.6 / DT); i++) {
    g.update(DT);
    for (const e of g.snapshot().E) if (e.e === 'fx' && e.k === 'tpulse') pulses++;
  }
  assert.ok(pulses >= 4 && pulses <= 6, `волн: ${pulses}`);
  assert.ok(mob.hp < mob.maxHp);
});

test('оборотень прыгает и бьёт при приземлении; гном ставит турель; хозяин меняет класс бота', () => {
  const g = new Game(21);
  const a = g.addPlayer('Аня') as Player;
  const bot = g.addBot() as Player;
  // Хозяин выбирает боту класс, занятый класс взять нельзя
  g.handle(a.id, { t: 'botcls', id: bot.id, cls: 'dwarf' });
  assert.equal(bot.cls, 'dwarf');
  g.handle(a.id, { t: 'botcls', id: bot.id, cls: a.cls });
  assert.equal(bot.cls, 'dwarf');
  g.handle(a.id, { t: 'pick', cls: 'werewolf' });
  assert.equal(a.cls, 'werewolf');
  g.startGame();
  run(g, 3.2);
  for (const m of [...g.mobs.values()]) g.mobs.delete(m.id);
  const m = g.spawnMob('orc', a.x + 6, a.z);
  m.spawnT = 0;
  m.dmg = 0;
  const hp0 = m.hp;
  g.castSkill(a, 1, 1, 0, 6);
  const fx: string[] = [];
  for (let i = 0; i < 12; i++) {
    g.update(DT);
    for (const e of g.snapshot().E) if (e.e === 'fx') fx.push(e.k);
  }
  assert.ok(fx.includes('pounce') && fx.includes('pland'), fx.join());
  assert.ok(m.hp < hp0, 'приземление ранит');
  assert.ok(Math.hypot(a.x - m.x, a.z - m.z) < 3, 'оборотень долетел до цели');
  // Турель гнома
  bot.alive = true;
  g.castSkill(bot, 2, 1, 0, 3);
  assert.ok([...g.minions.values()].some((n) => n.owner === bot.id && n.kind === 'turret'));
});

test('турель гнома не появляется внутри врага в дуэли, и враг может её разбить', () => {
  const g = new Game(3);
  const d = g.addPlayer('Гном') as Player;
  const m = g.addPlayer('Маг') as Player;
  g.handle(d.id, { t: 'pick', cls: 'dwarf' });
  g.handle(m.id, { t: 'pick', cls: 'mage' });
  g.startRound = 5;
  g.startGame();
  run(g, 20, () => g.phase === 'duel');
  assert.equal(g.phase, 'duel');
  m.x = d.x + 4;
  m.z = d.z;
  d.cds[2] = 0;
  g.castSkill(d, 2, 1, 0, 4);
  const tur = [...g.minions.values()].find((n) => n.kind === 'turret')!;
  assert.ok(Math.hypot(tur.x - m.x, tur.z - m.z) > 1.4, 'турель не внутри мага');
  const hp0 = tur.hp;
  m.cds[0] = 0;
  g.castSkill(m, 0, tur.x - m.x, tur.z - m.z, 2);
  run(g, 0.6);
  assert.ok(tur.hp < hp0, 'выстрел мага попадает в турель');
});

test('25 волн: ПвП на 5/10/15/20 и 24-й, с 21-й — логово дракона, на 25-й — дракон', () => {
  for (const r of [5, 10, 15, 20, 24]) assert.ok(isPvpRound(r), `ПвП на ${r}`);
  for (const r of [19, 21, 22, 23, 25]) assert.ok(!isPvpRound(r), `не ПвП на ${r}`);
  assert.equal(MAX_ROUNDS, 25);
  const rng = new Rng(1);
  for (const r of [21, 22, 23]) {
    const list = roundComposition(r, 3, rng);
    assert.ok(list.length > 60);
    assert.ok(list.every((k) => k === 'ember' || k === 'drake' || k === 'spitter'), 'в логове — только его обитатели, без боссов');
  }
  assert.deepEqual(roundComposition(25, 3, rng), ['dragon']);
  // Мобы логова сильнее с каждой волной
  assert.ok(mobScale(22).hp > mobScale(21).hp && mobScale(23).hp > mobScale(22).hp && mobScale(21).hp > mobScale(19).hp * 1.3);

  const g = new Game(77);
  const p = g.addPlayer('Аня') as Player;
  g.startRound = 21;
  g.startGame();
  assert.equal(g.world.kind, 'lair');
  assert.ok(g.world.obstacles.some((o) => o.kind === 'lava') && g.world.obstacles.some((o) => o.kind === 'stalagmite'));
  run(g, 3.5);
  assert.equal(g.phase, 'battle');
  run(g, 4);
  assert.ok([...g.mobs.values()].every((m) => ['ember', 'drake', 'spitter'].includes(m.kind)));
  void p;
});

test('огненный сгусток взрывается рядом с героем и оставляет горящую землю', () => {
  const g = new Game(8);
  const p = g.addPlayer('Аня') as Player;
  g.startRound = 21;
  g.startGame();
  run(g, 3.2);
  for (const m of [...g.mobs.values()]) g.mobs.delete(m.id);
  g.spawnQueue = [];
  p.stats.maxHp = p.hp = 99999;
  const e = g.spawnMob('ember', p.x + 3, p.z);
  e.spawnT = 0;
  run(g, 3, () => !g.mobs.has(e.id));
  assert.ok(!g.mobs.has(e.id), 'сгусток взорвался');
  assert.ok(p.hp < 99999, 'герой получил урон');
  assert.ok([...g.zones.values()].some((z) => z.kind === 'dfire'));
});

test('дракон: укус, конус дыхания, удар по кругу, огненные шары с горящим следом; после него — открытый мир', () => {
  const g = new Game(9);
  const p = g.addPlayer('Аня') as Player;
  g.startRound = 25;
  g.startGame();
  run(g, 3.2);
  assert.equal(g.phase, 'battle');
  const d = [...g.mobs.values()].find((m) => m.kind === 'dragon')!;
  assert.ok(d, 'дракон проснулся в гнезде');
  p.stats.maxHp = p.hp = 1e7;
  d.spawnT = 0;
  const seen = new Set<string>();
  const zones = new Set<string>();
  // Огненные шары издалека
  d.dcd = { breath: 99, lob: 0, sweep: 99, roar: 99, step: 0 };
  for (let i = 0; i < Math.round(3 / DT); i++) {
    g.update(DT);
    for (const z of g.zones.values()) zones.add(z.kind);
    for (const ev of g.snapshot().E) if (ev.e === 'fx') seen.add(ev.k);
  }
  assert.ok(seen.has('dlob') && zones.has('dball') && zones.has('dfire'), 'шар падает и оставляет след');
  // Дыхание конусом и удар по кругу вблизи
  p.x = d.x;
  p.z = d.z + d.radius + 3;
  d.dcd = { breath: 0, lob: 99, sweep: 99, roar: 99, step: 0 };
  d.skill = null;
  let breathHits = 0;
  for (let i = 0; i < Math.round(3 / DT); i++) {
    g.update(DT);
    for (const z of g.zones.values()) zones.add(z.kind);
    for (const ev of g.snapshot().E) if (ev.e === 'dmg' && ev.tp === 'p') breathHits++;
  }
  assert.ok(zones.has('breath') && breathHits >= 4, 'дыхание жжёт несколько раз');
  p.x = d.x;
  p.z = d.z + d.radius + 2;
  d.dcd = { breath: 99, lob: 99, sweep: 0, roar: 99, step: 0 };
  d.skill = null;
  d.windup = -1;
  let slam = false;
  for (let i = 0; i < Math.round(1.5 / DT); i++) {
    g.update(DT);
    g.snapshot();
    if ([...g.zones.values()].some((z) => z.kind === 'slam')) slam = true;
  }
  assert.ok(slam, 'удар хвостом и крыльями по кругу');
  // Победа: дракон и его подмога повержены — героев переносит в открытый мир
  g.damageMob(d, 1e9, false, p.id);
  for (const m of [...g.mobs.values()]) g.damageMob(m, 1e9, false, p.id);
  run(g, 10, () => g.phase === 'world');
  assert.equal(g.phase, 'world');
  assert.equal(g.result, null);
});

test('раненый дракон зовёт больше подмоги и ревёт внеочередно', () => {
  const summon = (hpFrac: number) => {
    const g = new Game(11);
    const p = g.addPlayer('Аня') as Player;
    g.startRound = 25;
    g.startGame();
    run(g, 3.2);
    p.stats.maxHp = p.hp = 1e7;
    const d = [...g.mobs.values()].find((m) => m.kind === 'dragon')!;
    d.spawnT = 0;
    d.hp = d.maxHp * hpFrac;
    d.dcd = { breath: 99, lob: 99, sweep: 99, roar: 99, step: 0 };
    d.skill = null;
    for (let i = 0; i < Math.round(1 / DT); i++) g.update(DT);
    return [...g.mobs.values()].filter((m) => m.kind !== 'dragon').length;
  };
  assert.equal(summon(1), 0, 'целый дракон не ревёт раньше срока');
  const mid = summon(0.6);
  const low = summon(0.2);
  assert.ok(mid >= 4, `на 60% здоровья — рёв с подмогой (${mid})`);
  assert.ok(low > mid, `на 20% здоровья помощников больше (${low} > ${mid})`);
});

test('вихрь и прочие состояния не переносятся в таверну', () => {
  const g = new Game(31);
  const p = g.addPlayer('Аня') as Player;
  g.startGame();
  run(g, 3.2);
  p.whirlT = 3;
  p.stunT = 2;
  p.beastT = 5;
  for (const m of [...g.mobs.values()]) g.mobs.delete(m.id);
  g.spawnQueue = [];
  run(g, 10, () => g.phase === 'perk');
  pickAll(g);
  assert.equal(g.phase, 'tavern');
  assert.equal(p.whirlT, 0);
  assert.equal(p.stunT, 0);
  assert.equal(p.beastT, 0);
  assert.ok(!g.snapshot().P.find((q) => q.id === p.id)!.st.includes('w'));
});

test('пауза хоста: всё замирает, ставит и снимает только хост, уход хоста снимает паузу', () => {
  const g = new Game(41);
  const host = g.addPlayer('Хост') as Player;
  const guest = g.addPlayer('Гость') as Player;
  g.handle(guest.id, { t: 'pick', cls: 'mage' });
  g.addBot();
  g.startGame();
  run(g, 6, () => g.phase === 'battle' && g.mobs.size > 0);
  run(g, 2);
  assert.equal(g.phase, 'battle');
  // Гость не может поставить паузу
  g.handle(guest.id, { t: 'pause', v: true });
  assert.equal(g.paused, false);
  g.handle(host.id, { t: 'pause', v: true });
  assert.equal(g.paused, true);
  assert.equal(g.snapshot().pz, true);
  const mobs = [...g.mobs.values()].map((m) => `${m.x},${m.z},${m.hp}`).join('|');
  const timer = g.timer;
  const heroes = [...g.players.values()].map((p) => `${p.x},${p.z},${p.cds.join()}`).join('|');
  g.handle(guest.id, { t: 'in', mx: 1, mz: 0 });
  g.handle(guest.id, { t: 'cast', s: 1, dx: 1, dz: 0, d: 5 });
  run(g, 5);
  assert.equal([...g.mobs.values()].map((m) => `${m.x},${m.z},${m.hp}`).join('|'), mobs, 'мобы стоят');
  assert.equal([...g.players.values()].map((p) => `${p.x},${p.z},${p.cds.join()}`).join('|'), heroes, 'герои и перезарядки стоят');
  assert.equal(g.timer, timer, 'таймер стоит');
  assert.equal(g.projs.size + [...g.zones.values()].filter((z) => z.owner === guest.id).length, 0, 'умения на паузе не применяются');
  // Гость не может снять паузу, хост — может
  g.handle(guest.id, { t: 'pause', v: false });
  assert.equal(g.paused, true);
  g.handle(host.id, { t: 'pause', v: false });
  run(g, 1);
  assert.notEqual([...g.players.values()].map((p) => `${p.x},${p.z}`).join('|'), heroes, 'после паузы движение продолжается');
  // Хост ставит паузу и отключается — пауза снимается, хостом становится гость
  g.handle(host.id, { t: 'pause', v: true });
  g.removePlayer(host.id);
  assert.equal(g.paused, false);
  assert.equal(guest.host, true);
});

test('герои не толкают боссов и не тащат мобов рывком', () => {
  const g = new Game(17);
  const p = g.addPlayer('Аня') as Player;
  g.startRound = 25;
  g.startGame();
  run(g, 3.2);
  const d = [...g.mobs.values()].find((m) => m.kind === 'dragon')!;
  p.stats.maxHp = p.hp = 1e7;
  d.spawnT = 0;
  // Дракон не двигается сам — проверяем только, что его не сдвигает герой
  d.speed = 0;
  d.dcd = { breath: 99, lob: 99, sweep: 99, roar: 99, step: 9 };
  p.x = d.x;
  p.z = d.z + d.radius + 4;
  const before = { x: d.x, z: d.z };
  // Рывок щитом прямо в дракона
  p.cls = 'warrior';
  p.cds = [0, 0, 0, 0];
  g.castSkill(p, 1, 0, -1, 7);
  run(g, 1);
  assert.ok(Math.hypot(d.x - before.x, d.z - before.z) < 0.05, 'рывок не сдвинул дракона');
  assert.ok(Math.hypot(p.x - d.x, p.z - d.z) >= d.radius + 0.3, 'герой остановился у края дракона');
  assert.equal(p.dash, null, 'рывок оборвался о дракона');
  // Шагом в дракона — тоже упирается
  p.input = { mx: 0, mz: -1 };
  run(g, 2);
  assert.ok(Math.hypot(d.x - before.x, d.z - before.z) < 0.05, 'шагом дракона не сдвинуть');
  p.input = { mx: 0, mz: 0 };
  // Рывок сквозь гоблина не тащит его за собой
  const gob = g.spawnMob('goblin', p.x + 8, p.z);
  gob.spawnT = 0;
  gob.speed = 0;
  p.x = gob.x - 4;
  p.z = gob.z;
  const gx = gob.x;
  p.cds = [0, 0, 0, 0];
  g.castSkill(p, 1, 1, 0, 7);
  for (let i = 0; i < 6; i++) g.update(DT);
  assert.ok(Math.abs(gob.x - gx) < 1, `гоблина не протащило рывком (${(gob.x - gx).toFixed(2)})`);
});

test('стрелок не стреляет в камень: обходит препятствие и попадает в героя', () => {
  const g = new Game(31);
  const p = g.addPlayer('Аня') as Player;
  g.startRound = 2;
  g.startGame();
  run(g, 60, () => g.phase === 'battle');
  for (const m of [...g.mobs.values()]) g.mobs.delete(m.id);
  (g as unknown as { spawnQueue: unknown[] }).spawnQueue.length = 0;
  // Чистое место: герой, за ним камень, за камнем — скелет-лучник на дистанции выстрела
  const obs = g.world.obstacles as Obstacle[];
  obs.length = 0;
  obs.push({ x: 0, z: 3.5, r: 1.2, kind: 'rock', variant: 0, scale: 1, rot: 0 });
  assert.equal(shotBlocked(0, 7, 0, 0, 0.15, obs), true, 'камень на линии огня');
  assert.equal(shotBlocked(4, 7, 4, 0, 0.15, obs), false, 'в стороне от камня путь свободен');
  p.x = 0;
  p.z = 0;
  p.stats.maxHp = p.hp = 1e6;
  const sk = g.spawnMob('skeleton', 0, 7);
  sk.spawnT = 0;
  run(g, 12, () => p.hp < 1e6);
  assert.ok(p.hp < 1e6, 'скелет обошёл камень и попал');
});

test('разностные снимки: клиент восстанавливает каждый снимок (координаты — с точностью округления), новичок начинает с полного', () => {
  const g = new Game(77);
  for (let i = 0; i < 3; i++) g.addBot();
  g.startRound = 19;
  g.startGame();
  const enc = new DeltaEncoder();
  let client: Snapshot | null = null;
  let late: Snapshot | null = null;
  let wireBytes = 0;
  let fullBytes = 0;
  // Всё, кроме координат и поворота, — точь-в-точь; они — в пределах цены округления (их клиент продолжает сам)
  const check = (got: Snapshot, want: Snapshot, note: string) => {
    for (const k of ['P', 'M', 'S', 'R', 'Z']) {
      const a = (got as unknown as Record<string, Record<string, unknown>[]>)[k] ?? [];
      const b = (want as unknown as Record<string, Record<string, unknown>[]>)[k] ?? [];
      assert.deepEqual(a.map((e) => e.id), b.map((e) => e.id), `${note}: список ${k}`);
      b.forEach((e, n) => {
        for (const f of Object.keys(e)) {
          const x = a[n][f];
          if (['x', 'z', 'l', 't', 'rs'].includes(f)) assert.ok(Math.abs((x as number) - (e[f] as number)) < 0.0102, `${note}: ${k}.${f} ${x} вместо ${e[f]}`);
          else if (f === 'cd') (e.cd as number[]).forEach((c, j) => assert.ok(Math.abs((x as number[])[j] - c) < 0.0102 && ((x as number[])[j] === 0) === (c === 0), `${note}: перезарядка`));
          else if (f === 'r' && k !== 'Z') assert.ok(Math.abs((x as number) - (e[f] as number)) < 0.0262, `${note}: поворот`);
          else assert.deepEqual(x, e[f], `${note}: ${k}.${f}`);
        }
      });
    }
  };
  let seen = false;
  for (let i = 0; i < 1200; i++) {
    g.update(DT);
    // Новичок вошёл посреди игры: комната шлёт полный снимок
    if (i === 600) {
      enc.reset();
      g.dirty = true;
    }
    const raw = g.snapshot();
    const want = JSON.stringify(raw);
    const wire = JSON.stringify(enc.encode(raw));
    wireBytes += wire.length;
    fullBytes += want.length;
    client = decodeSnapshot(JSON.parse(wire), client);
    check(client, JSON.parse(want), `тик ${i}`);
    if (i >= 600) {
      late = decodeSnapshot(JSON.parse(wire), late);
      check(late, JSON.parse(want), `новичок, тик ${i}`);
      seen = true;
    }
  }
  assert.ok(seen);
  assert.ok(wireBytes < fullBytes * 0.5, `разностные снимки короче (${wireBytes} против ${fullBytes})`);
});

test('двоичные снимки: клиент восстанавливает игру и события, промолчанные тики не сбивают, новичок начинает с полного', () => {
  for (const [seed, round] of [[77, 19], [78, 3], [79, 22]]) {
    const g = new Game(seed);
    for (let i = 0; i < 3; i++) g.addBot();
    g.startRound = round;
    g.startGame();
    const enc = new WireEncoder();
    const client = new WireDecoder();
    let late: WireDecoder | null = null;
    let bytes = 0;
    let sent = 0;
    let hushed = false;
    // Чего кодировщик не обещает точно: координаты, сроки, поворот — в пределах округления
    const loose: Record<string, number> = { x: 0.0102, z: 0.0102, l: 0.0102, t: 0.0102, rs: 0.0102, cd: 0.0102, tmr: 0.0102, r: 0.0262 };
    const close = (a: unknown, b: unknown, k: string, note: string): void => {
      if (typeof b === 'number') return assert.ok(typeof a === 'number' && Math.abs(a - b) <= (loose[k] ?? 1e-9), `${note}: ${a} вместо ${b}`);
      if (!b || typeof b !== 'object') return assert.equal(a, b, note);
      for (const f of Object.keys(b)) {
        const v = (b as Record<string, unknown>)[f];
        if (v !== undefined) close((a as Record<string, unknown>)?.[f], v, Array.isArray(b) ? k : f, `${note}.${f}`);
      }
      if (Array.isArray(b)) assert.equal((a as unknown[]).length, b.length, `${note}: длина`);
    };
    for (let i = 0; i < 700; i++) {
      g.update(DT);
      if (i === 350) {
        enc.reset();
        g.dirty = true;
        late = new WireDecoder();
      }
      const raw = g.snapshot();
      if (!hushed && enc.quiet(raw)) {
        hushed = true;
        continue;
      }
      hushed = false;
      const data = enc.encode(raw);
      bytes += data.length;
      sent++;
      const want = JSON.parse(JSON.stringify(raw)) as Snapshot;
      want.full = enc.started;
      for (const c of [client, late]) if (c) close(c.decode(data), want, '', `волна ${round}, тик ${i}`);
    }
    assert.ok(bytes / sent < 60, `в среднем короче 60 байт (${(bytes / sent).toFixed(1)})`);
    assert.ok(sent < 690, 'тихие тики не посылаются');
    // Чужое начало: пока не пришёл чистый лист, клиент молчит
    assert.equal(new WireDecoder().decode(enc.encode(g.snapshot())), null);
  }
});

test('комната: в таверне и лобби снимки реже, действия игроков видны сразу, смена героя доходит целиком', () => {
  const room = new Room('ТЕСТ', 5, { delta: true });
  let st: Snapshot | null = null;
  let n = 0;
  const p = room.join('Игрок', {
    send: () => {},
    snapshot: (wire) => {
      n++;
      st = decodeSnapshot(JSON.parse(JSON.stringify(wire)), st);
    },
  }) as Player;
  const view = () => st!.P.find((q) => q.id === p.id)!;
  room.step();
  assert.equal(view().c, p.cls);
  n = 0;
  for (let i = 0; i < 100; i++) room.step();
  assert.ok(n >= 18 && n <= 24, `в лобби 4 снимка в секунду (было ${n} за 5 с)`);
  for (const cls of ['dwarf', 'mage', 'werewolf'] as const) {
    room.handle(p.id, { t: 'pick', cls });
    room.step();
    assert.equal(view().c, cls, 'выбор героя виден на следующем же тике');
    assert.equal(view().n, 'Игрок');
  }
  room.handle(p.id, { t: 'ready', v: true });
  room.step();
  room.handle(p.id, { t: 'start' });
  room.step();
  assert.notEqual(st!.ph, 'lobby');
  n = 0;
  for (let i = 0; i < 40; i++) room.step();
  assert.equal(n, 40, 'в игре снимок на каждом тике');
});

test('поселение: после таверны минута на дома, бонусы героя, укрепления строятся, затем следующая волна', () => {
  const [g, a, b, c] = threePlayers();
  g.startGame();
  g.phase = 'clear';
  g.timer = 0.01;
  run(g, 0.1);
  pickAll(g);
  assert.equal(g.phase, 'tavern');
  // В таверне улучшать нельзя
  a.gold = 5000;
  g.handle(a.id, { t: 'upgrade', b: 'forge' });
  assert.equal(a.town.forge, 0);
  for (const p of [a, b, c]) g.handle(p.id, { t: 'ready', v: true });
  run(g, 0.1);
  assert.equal(g.phase, 'town');
  assert.equal(g.timer > TOWN_TIME - 1, true, 'на поселение — минута');
  const round = g.round;
  // Кузница: урон растёт, золото списывается
  const dmg0 = a.stats.damage;
  g.handle(a.id, { t: 'upgrade', b: 'forge' });
  assert.equal(a.town.forge, 1);
  assert.equal(a.gold, 5000 - BUILDING_DEFS.forge.cost[0]);
  assert.ok(a.stats.damage > dmg0, 'кузница прибавила урон');
  // Оружейная и храм
  const arm0 = a.stats.armor, reg0 = a.stats.regen;
  g.handle(a.id, { t: 'upgrade', b: 'armory' });
  g.handle(a.id, { t: 'upgrade', b: 'temple' });
  assert.ok(a.stats.armor > arm0 && a.stats.regen > reg0);
  // Не выше максимума, не в долг
  for (let i = 0; i < 9; i++) g.handle(a.id, { t: 'upgrade', b: 'walls' });
  assert.equal(a.town.walls, TOWN_MAX);
  b.gold = 10;
  g.handle(b.id, { t: 'upgrade', b: 'bank' });
  assert.equal(b.town.bank, 0);
  g.handle(b.id, { t: 'upgrade', b: 'nope' as never });
  // Снимок несёт уровни домов
  assert.equal(g.snapshot().P.find((p) => p.id === a.id)!.town!.forge, 1);
  // Все готовы — следующая волна, бонусы остаются
  for (const p of [a, b, c]) g.handle(p.id, { t: 'ready', v: true });
  run(g, 0.1);
  assert.equal(g.phase, 'intro');
  assert.equal(g.round, round + 1);
  assert.ok(a.stats.damage > dmg0);
  // Банк: больше золота за волну; алтарь: быстрее возрождение
  a.town.bank = 5;
  a.town.shrine = 5;
  const g0a = a.gold, g0b = b.gold;
  g['finishRound']();
  assert.ok(a.gold - g0a > b.gold - g0b, 'банк добавил золота');
});

test('сложность: выбирает только хост в лобби, мобы крепче и бьют сильнее', () => {
  const [g, a, b] = threePlayers();
  assert.equal(g.difficulty, 'easy');
  g.handle(b.id, { t: 'difficulty', v: 'hardcore' });
  assert.equal(g.difficulty, 'easy', 'не хост не меняет');
  g.handle(a.id, { t: 'difficulty', v: 'nope' as never });
  assert.equal(g.difficulty, 'easy');
  g.handle(a.id, { t: 'difficulty', v: 'hard' });
  assert.equal(g.difficulty, 'hard');
  assert.equal(g.snapshot().df, 'hard');
  const hard = g.spawnMob('orc', 0, 10);
  g.difficulty = 'hardcore';
  const hc = g.spawnMob('orc', 0, 12);
  g.difficulty = 'easy';
  const easy = g.spawnMob('orc', 0, 14);
  assert.ok(easy.maxHp < hard.maxHp && hard.maxHp < hc.maxHp);
  assert.ok(easy.dmg < hard.dmg && hard.dmg < hc.dmg);
  g.startGame();
  g.handle(a.id, { t: 'difficulty', v: 'easy' });
  g.handle(a.id, { t: 'difficulty', v: 'hardcore' });
  assert.equal(g.difficulty, 'easy', 'после старта менять нельзя');
});

test('после дракона: открытый мир с лагерями, подготовка, осады с армиями и захватом площади', () => {
  const g = new Game(41);
  const ps = [0, 1, 2].map(() => g.addBot() as Player);
  ps.forEach((p, i) => (p.cls = (['warrior', 'mage', 'archer'] as const)[i]));
  g.worldTime = 20;
  g.siegeTime = 60;
  g.startRound = 25;
  g.startGame();
  g['enterWorld']();
  assert.equal(g.phase, 'world');
  assert.equal(g.world.kind, 'open');
  assert.equal(g.world.cities?.length, 3);
  run(g, 2);
  assert.ok(g.mobs.size > 20, 'лагеря заселены');
  assert.ok([...g.mobs.values()].every((m) => m.home), 'у мобов есть лагерь');
  assert.ok([...g.mobs.values()].some((m) => m.kind === 'ogre') && [...g.mobs.values()].some((m) => m.kind === 'treant'), 'оба босса');
  // Мобы лагеря не бегут через всю карту к героям
  const far = [...g.mobs.values()].filter((m) => Math.hypot(m.x, m.z) > 30);
  run(g, 4);
  assert.ok(far.every((m) => !g.mobs.has(m.id) || Math.hypot(m.x - m.home!.x, m.z - m.home!.z) < 26));
  // Армия и укрепления: у первого сильное войско, у второго — крепость
  Object.assign(ps[0].town, { knights: 5, spearmen: 5, bowmen: 5, catapults: 5 });
  Object.assign(ps[1].town, { walls: 5, towers: 5, trebuchet: 5, spearmen: 2 });
  run(g, 20, () => g.phase === 'siege_prep');
  assert.equal(g.phase, 'siege_prep');
  assert.equal(g.mobs.size, 0);
  // Ботов заменяем ручным выбором цели: первый штурмует второго
  for (const p of ps) p.bot = false, (p.connected = true);
  g.handle(ps[0].id, { t: 'target', id: ps[1].id });
  g.handle(ps[0].id, { t: 'target', id: ps[0].id });
  g.handle(ps[0].id, { t: 'upgrade', b: 'knights' });
  for (const p of ps) g.handle(p.id, { t: 'ready', v: true });
  run(g, 0.2);
  assert.equal(g.phase, 'siege_intro');
  assert.deepEqual(g.sieges, [{ a: ps[0].id, d: ps[1].id, k: 'first', win: null }]);
  const units = [...g.minions.values()];
  assert.equal(units.filter((n) => n.owner === ps[0].id && n.u?.kind === 'knight').length, 5);
  assert.equal(units.filter((n) => n.owner === ps[1].id && n.u?.kind === 'tower').length, 5);
  assert.equal(units.filter((n) => n.u?.kind === 'gate').length, 1);
  assert.equal(units.filter((n) => n.u?.kind === 'treb').length, 3);
  assert.ok(g.world.obstacles.some((o) => o.kind === 'gate'), 'ворота закрывают проход');
  assert.ok(ps[2].spectator, 'третий смотрит');
  const sn = g.snapshot();
  assert.equal(sn.sg?.a, ps[0].id);
  // Осада идёт: ворота разбиты — препятствие исчезает
  run(g, 4.5);
  assert.equal(g.phase, 'siege');
  const gate = [...g.minions.values()].find((n) => n.u?.kind === 'gate')!;
  g.damageMinion(gate, 1e9, false);
  assert.ok(!g.world.obstacles.some((o) => o.kind === 'gate'));
  // Гибель героя не уничтожает его армию
  g.damagePlayer(ps[0], 1e9, false, null);
  assert.ok([...g.minions.values()].some((n) => n.owner === ps[0].id));
  // Площадь без защитников захватывается
  for (const n of [...g.minions.values()]) if (n.owner === ps[1].id && n.speed > 0) g.damageMinion(n, 1e9, false);
  ps[1].alive = false;
  ps[1].respawn = 999;
  const k = [...g.minions.values()].find((n) => n.owner === ps[0].id && n.u?.kind === 'knight')!;
  k.x = 0;
  k.z = 1;
  const gold = ps.map((p) => p.gold);
  run(g, 25, () => g.phase === 'siege_end');
  assert.equal(g.phase, 'siege_end');
  assert.equal(g.sieges[0].win, true);
  // Взял город — 1500 золота, потерял — 750, зрителю ничего
  assert.deepEqual(ps.map((p, i) => p.gold - gold[i]), [SIEGE_GOLD.win, SIEGE_GOLD.lose, 0]);
  // Лавка торговца открыта обоим участникам осады, третьему — нет
  run(g, 10, () => g.phase === 'siege_shop');
  assert.equal(g.phase, 'siege_shop');
  assert.ok(g.shop.length >= 8, 'новый товар');
  assert.ok(g.shop.every((it) => !it.cls || it.cls === 'warrior' || it.cls === 'mage'), 'оружие — только участникам');
  g.dirty = true;
  const shop = g.snapshot();
  assert.equal(shop.shop?.length, g.shop.length);
  assert.deepEqual(shop.nx, { a: ps[1].id, d: ps[2].id, k: 'second' } satisfies SiegePair, 'потерявший город теперь штурмует третьего');
  for (const p of ps) p.gold = 1e5;
  const goods = g.shop.filter((it) => !it.cls);
  g.handle(ps[2].id, { t: 'buy', id: goods[0].id });
  assert.ok(g.shop.includes(goods[0]), 'зритель не покупает');
  g.handle(ps[0].id, { t: 'buy', id: goods[0].id });
  g.handle(ps[1].id, { t: 'buy', id: goods[1].id });
  assert.equal(ps[0].equip[goods[0].slot]?.id, goods[0].id);
  assert.equal(ps[1].equip[goods[1].slot]?.id, goods[1].id);
  // Готовы оба — ждать остальных не нужно
  g.handle(ps[0].id, { t: 'ready', v: true });
  run(g, 0.2);
  assert.equal(g.phase, 'siege_shop');
  g.handle(ps[1].id, { t: 'ready', v: true });
  run(g, 0.2);
  assert.equal(g.phase, 'siege_intro');
  assert.deepEqual(g.sieges[1], { a: ps[1].id, d: ps[2].id, k: 'second', win: null });
  assert.equal(g.shop.length, 0);
  assert.ok(ps[0].spectator && !ps[2].spectator && !ps[1].spectator);
  // Вторую и финал доигрывают боты, игра заканчивается итогами с местами
  for (const p of ps) p.bot = true;
  run(g, 700, () => g.phase === 'gameover');
  assert.equal(g.phase, 'gameover');
  assert.equal(g.result?.win, true);
  const cup = g.result!.sieges!;
  assert.deepEqual(cup.map((s) => s.k), ['first', 'second', 'final']);
  assert.equal(siegeWinner(cup[2]), g.result!.places![0]);
  assert.equal(new Set(g.result!.places).size, 3);
  assert.equal(g.result!.places![2], siegeLoser(cup[1]), 'проигравший второй осады — третий');
});

test('турнир осад: пары, роли, места и ушедшие игроки', () => {
  const s = (a: string, d: string, k: SiegeStep, win: boolean): SiegeResult => ({ a, d, k, win });
  const all = ['a', 'b', 'c'];
  // a взял город b: дальше b (оборонялся — теперь штурмует) идёт на c
  const s1 = s('a', 'b', 'first', true);
  assert.deepEqual(nextSiege([s1], all), { a: 'b', d: 'c', k: 'second' });
  // b отбился: a штурмовал — теперь обороняется от c
  assert.deepEqual(nextSiege([s('a', 'b', 'first', false)], all), { a: 'c', d: 'a', k: 'second' });
  // Во второй победил c — финал c с a; a штурмовал в первой, поэтому обороняется
  const s2 = s('b', 'c', 'second', false);
  assert.deepEqual(nextSiege([s1, s2], all), { a: 'c', d: 'a', k: 'final' });
  assert.equal(siegeOut([s1, s2], all), 'b');
  const s3 = s('c', 'a', 'final', true);
  assert.equal(nextSiege([s1, s2, s3], all), null);
  assert.deepEqual(siegePlaces([s1, s2, s3], all, all), ['c', 'a', 'b']);
  assert.deepEqual(siegePlaces([s1, s2, s('c', 'a', 'final', false)], all, all), ['a', 'c', 'b']);
  // Проигравший ушёл — третий сразу играет финал с победителем
  assert.deepEqual(nextSiege([s1], ['a', 'c']), { a: 'c', d: 'a', k: 'final' });
  assert.deepEqual(siegePlaces([s1, s('c', 'a', 'final', true)], ['a', 'c'], all), ['c', 'a', 'b']);
  // Ушёл победитель первой: победивший во второй — первый
  assert.equal(nextSiege([s1, s2], ['b', 'c']), null);
  assert.equal(siegePlaces([s1, s2], ['b', 'c'], all)[0], 'c');
  // Вдвоём — до двух побед
  const two = ['a', 'b'];
  assert.deepEqual(nextSiege([s1], two), { a: 'b', d: 'a', k: 'second' });
  assert.equal(nextSiege([s1, s('b', 'a', 'second', false)], two), null, 'две победы подряд');
  assert.deepEqual(siegePlaces([s1, s('b', 'a', 'second', false)], two, two), ['a', 'b']);
  assert.deepEqual(nextSiege([s1, s('b', 'a', 'second', true)], two), { a: 'a', d: 'b', k: 'final' });
  assert.equal(nextSiege([s1], ['a']), null);
});

test('осада: бот входит в пролом, стоит на площади и захватывает город, а не рушит башни', () => {
  const g = new Game(17);
  const ps = [0, 1, 2].map(() => g.addBot() as Player);
  ps.forEach((p, i) => (p.cls = (['warrior', 'mage', 'archer'] as const)[i]));
  g.worldTime = 1;
  g.startRound = 25;
  g.startGame();
  g['enterWorld']();
  Object.assign(ps[0].town, { spearmen: 5, knights: 3 });
  Object.assign(ps[1].town, { walls: 1, towers: 3 });
  run(g, 5, () => g.phase === 'siege_prep');
  // Первым штурмует человек, выбравший цель; дальше героем снова правит бот
  ps[0].bot = false;
  ps[0].connected = true;
  g.handle(ps[0].id, { t: 'target', id: ps[1].id });
  run(g, 90, () => g.phase === 'siege');
  ps[0].bot = true;
  const s = g.sieges[g.siegeIdx];
  assert.equal(s.a, ps[0].id);
  assert.equal(s.d, ps[1].id);
  // Защитник-герой не мешает: смотрим только на решения штурмующих
  ps[1].alive = false;
  ps[1].respawn = 999;
  const gate = [...g.minions.values()].find((n) => n.u?.kind === 'gate')!;
  g.damageMinion(gate, 1e9, false);
  let on = 0;
  let t = 0;
  run(g, 60, () => {
    t++;
    if (Math.hypot(ps[0].x - PLAZA.x, ps[0].z - PLAZA.z) < PLAZA.r) on++;
    return g.phase !== 'siege';
  });
  assert.equal(s.win, true, 'город взят меньше чем за минуту');
  assert.ok(on / t > 0.3, `бот на площади ${Math.round((on / t) * 100)} % времени`);
});

test('проверка путей: из лобби — сразу выбор пути у всех, потом таверна, поселение и 11-я волна', () => {
  for (const cls of HERO_CLASSES) {
    const g = new Game(310);
    g.testPath = true;
    const a = g.addPlayer('Аня') as Player;
    g.handle(a.id, { t: 'addBot' });
    g.handle(a.id, { t: 'addBot' });
    for (const p of g.players.values()) if (p.bot && p.cls === cls) g.handle(a.id, { t: 'botcls', id: p.id, cls: HERO_CLASSES.find((c) => ![...g.players.values()].some((q) => q.cls === c))! });
    g.handle(a.id, { t: 'pick', cls });
    g.handle(a.id, { t: 'ready', v: true });
    g.handle(a.id, { t: 'start' });
    assert.equal(a.cls, cls);
    assert.equal(g.phase, 'perk');
    assert.equal(g.round, 10);
    for (const p of g.players.values()) {
      assert.equal(p.path, null);
      assert.deepEqual(p.offer, pathsOf(p.cls));
      assert.equal(Object.values(p.perks).reduce((s, n) => s + n, 0), 9);
      assert.ok((['weapon', 'armor', 'helmet', 'boots', 'amulet', 'ring'] as const).every((s) => p.equip[s] && (!p.equip[s]!.cls || p.equip[s]!.cls === p.cls)));
    }
    // Игру можно сохранить, не выбрав: продолжение — с того же выбора
    assert.equal(g.point?.at, 'done');
    assert.equal(g.point?.H.find((h) => h.c === cls)?.pt, null);
    g.handle(a.id, { t: 'perk', id: pathsOf(cls)[1] });
    assert.equal(a.path, pathsOf(cls)[1]);
    run(g, 20, () => g.phase === 'tavern');
    assert.equal(g.phase, 'tavern');
    assert.ok([...g.players.values()].every((p) => p.path));
    g.handle(a.id, { t: 'ready', v: true });
    run(g, 90, () => g.phase === 'town');
    g.handle(a.id, { t: 'ready', v: true });
    run(g, 90, () => g.round === 11);
    assert.equal(g.round, 11);
    assert.equal(g.phase, 'intro');
  }
});

test('проверка эндгейма: поселение, затем открытый мир; в свой город входят через ворота и улучшают его на площади', () => {
  const g = new Game(777);
  g.testEndgame = true;
  g.difficulty = 'hard';
  const a = g.addPlayer('Аня') as Player;
  g.handle(a.id, { t: 'addBot' });
  g.handle(a.id, { t: 'addBot' });
  g.handle(a.id, { t: 'ready', v: true });
  g.handle(a.id, { t: 'start' });
  assert.equal(g.phase, 'town');
  assert.equal(g.round, MAX_ROUNDS);
  assert.equal(g.difficulty, 'easy');
  for (const p of g.players.values()) {
    assert.equal(p.gold, 20000);
    assert.ok(Object.values(p.equip).every((it) => it && it.rarity === (it.slot === 'companion' ? 'relic' : 'legendary')));
  }
  g.handle(a.id, { t: 'upgrade', b: 'forge' });
  assert.equal(a.town.forge, 1);
  g.handle(a.id, { t: 'ready', v: true });
  run(g, 10, () => g.phase === 'world');
  assert.equal(g.phase, 'world');
  assert.ok(g.timer <= 120 && g.timer > 115, 'открытый мир в проверке — 2 минуты');
  run(g, 1);
  assert.ok(g.mobs.size > 0, 'лагеря заселены');

  // Свой город: стены твёрдые, ворота открыты — идём от ворот к площади
  const idx = [...g.players.values()].indexOf(a);
  const c = g.world.cities![idx];
  const rot = cityRot(c);
  const gateOut = cityToWorld(c, rot, GATE_POS.x, GATE_POS.z + 3);
  const plaza = cityPlaza(g.world, idx)!;
  assert.ok(!g.atOwnPlaza(a));
  // Вне площади улучшать нельзя
  g.handle(a.id, { t: 'upgrade', b: 'armory' });
  assert.equal(a.town.armory, 0);
  a.x = gateOut.x;
  a.z = gateOut.z;
  for (let i = 0; i < 200 && !g.atOwnPlaza(a); i++) {
    const dx = plaza.x - a.x, dz = plaza.z - a.z;
    const d = Math.hypot(dx, dz) || 1;
    g.handle(a.id, { t: 'in', mx: dx / d, mz: dz / d });
    g.update(DT);
    a.alive = true;
    a.hp = a.stats.maxHp;
  }
  assert.ok(g.atOwnPlaza(a), 'дошёл до площади через ворота');
  const gold = a.gold;
  g.handle(a.id, { t: 'upgrade', b: 'armory' });
  assert.equal(a.town.armory, 1);
  assert.ok(a.gold < gold);
  // Сквозь стену не пройти: идём наружу вбок — герой остаётся внутри круга стен
  const side = cityToWorld(c, rot, WALL_C.x - WALL_R - 4, WALL_C.z);
  for (let i = 0; i < 120; i++) {
    const dx = side.x - a.x, dz = side.z - a.z;
    const d = Math.hypot(dx, dz) || 1;
    g.handle(a.id, { t: 'in', mx: dx / d, mz: dz / d });
    g.update(DT);
    a.alive = true;
  }
  const wc = cityToWorld(c, rot, WALL_C.x, WALL_C.z);
  assert.ok(Math.hypot(a.x - wc.x, a.z - wc.z) < WALL_R, 'стена держит');
});

test('сквозь дома поселения не пройти: ни в открытом мире, ни при осаде', () => {
  const g = new Game(52);
  const me = g.addPlayer('Тест') as Player;
  g.startRound = 25;
  g.startGame();
  g['enterWorld']();
  const c = g.world.cities![0];
  const rot = cityRot(c);
  // Внутри ли точка следа дома (координаты дома), с запасом
  const inside = (b: keyof typeof HOUSE_FOOT, x: number, z: number) => {
    const sp = TOWN_SPOTS[b];
    const dx = x - sp.x, dz = z - sp.z, cs = Math.cos(sp.rot), sn = Math.sin(sp.rot);
    const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
    const [x0, x1, z0, z1] = HOUSE_FOOT[b];
    return lx > x0 + 0.3 && lx < x1 - 0.3 && lz > z0 + 0.3 && lz < z1 - 0.3;
  };
  for (const b of Object.keys(HOUSE_FOOT) as (keyof typeof HOUSE_FOOT)[]) {
    const sp = TOWN_SPOTS[b];
    for (const [ox, oz] of [[0, 4.2], [4.6, 0.3], [-4.6, 0.3], [0, -3.8], [3.8, 3.6]]) {
      const cs = Math.cos(sp.rot), sn = Math.sin(sp.rot);
      const lx = sp.x + ox * cs + oz * sn, lz = sp.z - ox * sn + oz * cs;
      const st = cityToWorld(c, rot, lx, lz);
      me.x = st.x;
      me.z = st.z;
      g.mobs.clear();
      // Идём прямо к середине дома три секунды
      const ctr = cityToWorld(c, rot, sp.x, sp.z);
      const l = Math.hypot(ctr.x - st.x, ctr.z - st.z);
      g.handle(me.id, { t: 'in', mx: (ctr.x - st.x) / l, mz: (ctr.z - st.z) / l });
      let moved = 0;
      for (let i = 0; i < 60; i++) {
        g.update(DT);
        // Обратно в координаты города
        const wx = me.x - c.x, wz = me.z - c.z, rc = Math.cos(rot), rs = Math.sin(rot);
        assert.ok(!inside(b, wx * rc - wz * rs, wx * rs + wz * rc), `в доме ${b} со стороны ${ox},${oz}`);
        moved = Math.max(moved, Math.hypot(me.x - st.x, me.z - st.z));
      }
      assert.ok(moved > 0.3, `герой шёл к дому ${b}`);
    }
  }
  // Алтарь круглый, лавки и колодец тоже твёрдые
  const shrine = cityToWorld(c, rot, TOWN_SPOTS.shrine.x, TOWN_SPOTS.shrine.z);
  assert.ok(g.world.obstacles.some((o) => o.kind === 'house' && Math.hypot(o.x - shrine.x, o.z - shrine.z) < 0.01 && o.r >= 2));
  // В осаде — та же раскладка
  const siege = generateSiegeMap(1, 3, 2, 1);
  for (const b of Object.keys(HOUSE_FOOT) as (keyof typeof HOUSE_FOOT)[]) {
    const sp = TOWN_SPOTS[b];
    assert.ok(siege.obstacles.some((o) => o.kind === 'house' && Math.hypot(o.x - sp.x, o.z - sp.z) < 1.2), `дом ${b} в осаде`);
  }
});

test('торговцы открытого мира: товар как в таверне, покупка только у прилавка, новый товар за золото и перед осадами', () => {
  const g = new Game(91);
  const a = g.addPlayer('Аня') as Player;
  g.startRound = 25;
  g.startGame();
  g['enterWorld']();
  assert.equal(g.phase, 'world');
  assert.ok(g.shop.length >= 6, 'товар есть сразу');
  const snap = g.snapshot();
  assert.equal(snap.sr, 270, '5 минут мира минус 30 секунд');
  assert.ok(g.snapshot().sr !== undefined);
  a.gold = 1e6;
  // Вдали от торговца купить нельзя
  const it = g.shop.find((i) => i.slot === 'weapon' && i.cls === a.cls)!;
  g.handle(a.id, { t: 'buy', id: it.id });
  assert.ok(g.shop.some((i) => i.id === it.id), 'не у торговца — не продаёт');
  // У торговца чужого города — можно; покупка не лечит
  const m = cityMerchant(g.world, 2)!;
  a.x = m.x;
  a.z = m.z;
  a.hp = 10;
  assert.ok(g.atMerchant(a));
  g.handle(a.id, { t: 'buy', id: it.id });
  assert.equal(a.equip[it.slot]?.id, it.id);
  assert.ok(!g.shop.some((i) => i.id === it.id));
  assert.ok(a.hp < a.stats.maxHp * 0.5, 'не вылечился');
  const goods = () => g.shop.map((i) => i.id).join();
  // Новый товар сразу — за 1000 золота, только у торговца; двойное нажатие платит один раз
  a.gold = 999;
  let before = goods();
  g.handle(a.id, { t: 'reroll' });
  assert.equal(goods(), before, 'не хватает золота');
  a.gold = 5000;
  const at = { x: a.x, z: a.z };
  a.x = a.z = 0;
  g.handle(a.id, { t: 'reroll' });
  assert.equal(goods(), before, 'не у торговца');
  a.x = at.x;
  a.z = at.z;
  g.handle(a.id, { t: 'reroll' });
  g.handle(a.id, { t: 'reroll' });
  assert.notEqual(goods(), before);
  assert.equal(a.gold, 4000);
  // Дальше сам товар меняется один раз — за 30 секунд до осад
  before = goods();
  run(g, 268);
  assert.equal(goods(), before);
  run(g, 3);
  assert.equal(g.phase, 'world');
  assert.notEqual(goods(), before);
  assert.ok(g.timer > 28 && g.timer < 30.5, `осталось ${g.timer}`);
  before = goods();
  run(g, 20);
  assert.equal(goods(), before);
  assert.equal(g.snapshot().sr, 0);
  // Подготовка к осаде — лавка закрыта
  g.timer = 0.01;
  run(g, 0.2);
  assert.equal(g.phase, 'siege_prep');
  assert.equal(g.shop.length, 0);
});

test('открытый мир: нетронутый моб бросает погоню у края поводка, а ударивший его герой уводит его за собой через всю карту', () => {
  const chase = (hit: boolean) => {
    const g = new Game(92);
    const a = g.addPlayer('Аня') as Player;
    g.startRound = 25;
    g.startGame();
    g['enterWorld']();
    run(g, 2);
    const m = [...g.mobs.values()].find((q) => q.kind === 'direwolf')!;
    for (const q of [...g.mobs.values()]) if (q !== m) g.mobs.delete(q.id);
    g.camps = [];
    m.hp = m.maxHp = 1e6;
    a.stats.maxHp = a.hp = 1e9;
    a.x = m.x * 0.94;
    a.z = m.z * 0.94;
    if (hit) g.damageMob(m, 5, false, a.id);
    const home = m.home!;
    let far = 0;
    // Герой уходит к центру карты и дальше, моб видит его в нескольких шагах перед собой
    const step = () => {
      const d = Math.hypot(a.x - m.x, a.z - m.z);
      if (d < 9) {
        const r = Math.hypot(home.x, home.z);
        a.x -= (home.x / r) * 0.22;
        a.z -= (home.z / r) * 0.22;
      }
      run(g, 0.05);
      far = Math.max(far, Math.hypot(m.x - home.x, m.z - home.z));
    };
    for (let i = 0; i < 500; i++) step();
    return { g, a, m, far };
  };
  const calm = chase(false);
  assert.ok(calm.far < 27, `нетронутый ушёл на ${calm.far}`);
  const angry = chase(true);
  assert.ok(angry.far > 40, `ударенный ушёл на ${angry.far}`);
  // Герой пал — моб возвращается к лагерю
  angry.a.alive = false;
  angry.a.respawn = 1e9;
  run(angry.g, 40);
  assert.ok(Math.hypot(angry.m.x - angry.m.home!.x, angry.m.z - angry.m.home!.z) < 6, 'вернулся домой');
});

test('хутора открытого мира: дом твёрдый, внутри хутора нет деревьев, камней и лагерей, дорога свободна', () => {
  for (const seed of [1, 7, 42, 1234, 99991]) {
    const w = generateOpenWorld(seed);
    const farms = w.farms ?? [];
    assert.ok(farms.length >= 9, `хуторов ${farms.length}`);
    for (const f of farms) {
      for (const o of w.obstacles) if (o.kind === 'tree' || o.kind === 'rock') assert.ok(Math.hypot(o.x - f.x, o.z - f.z) >= FARM_R, 'дерево или камень на хуторе');
      for (const c of w.camps ?? []) assert.ok(Math.hypot(c.x - f.x, c.z - f.z) >= FARM_R + 6, 'лагерь у хутора');
      // Середина дома — твёрдая
      const cs = Math.cos(f.rot), sn = Math.sin(f.rot);
      const hx = f.x + FARM_COTTAGE.x * cs + FARM_COTTAGE.z * sn, hz = f.z - FARM_COTTAGE.x * sn + FARM_COTTAGE.z * cs;
      assert.ok(hitsSolid(hx, hz, 0.4, w.obstacles), 'сквозь дом хутора можно пройти');
      // Хутор не на дороге к городу (дорога петляет не дальше 2 м от прямой)
      for (const c of w.cities ?? []) {
        const t = Math.max(0, Math.min(1, (f.x * c.x + f.z * c.z) / (c.x * c.x + c.z * c.z)));
        assert.ok(Math.hypot(f.x - c.x * t, f.z - c.z * t) > FARM_R + 1.5, 'хутор на дороге');
      }
    }
  }
});

test('спутники: по одному на класс, только реликвия, в лавке с 10-й волны и сначала тем, у кого их нет', () => {
  const rng = new Rng(5);
  for (const cls of HERO_CLASSES) {
    const t = COMPANION_OF[cls];
    assert.ok(t && t.cls === cls && t.only === 'relic' && t.slot === 'companion', cls);
    // Какую бы редкость ни просили — выходит реликвия с именем и характеристиками
    const it = makeItem(t, 'common', 12);
    assert.equal(it.rarity, 'relic');
    assert.ok(it.name && it.price > 0 && it.stats.skillPower);
    const eq = emptyEquip();
    const before = computeStats(cls, eq);
    const after = computeStats(cls, { ...eq, companion: it });
    for (const k of Object.keys(t.stats) as (keyof typeof before)[]) assert.ok(after[k] > before[k], `${cls}: ${k}`);
  }
  const cls: HeroClass[] = ['warrior', 'mage', 'archer'];
  let seen = 0;
  for (let i = 0; i < 400; i++) {
    const early = generateShop(rng, 1 + (i % 9), cls);
    assert.equal(early.length, 8);
    assert.ok(!early.some((x) => x.slot === 'companion'));
    const late = generateShop(rng, 10 + (i % 16), cls, ['mage']);
    const comp = late.filter((x) => x.slot === 'companion');
    assert.ok(comp.length <= 1 && late.length === 8 + comp.length);
    if (comp.length) {
      seen++;
      assert.equal(comp[0].cls, 'mage');
    }
  }
  assert.ok(seen > 160 && seen < 280, `выпадений: ${seen}`);
  // У торговца открытого мира — всегда
  assert.ok(generateShop(rng, 26, cls).some((x) => x.slot === 'companion'));
});

/** Бой с одним мобом: два героя рядом, волна больше никого не присылает. */
function duo(cls: [string, string], seed = 5) {
  const g = new Game(seed);
  const a = g.addPlayer('Аня') as Player;
  const b = g.addPlayer('Боря') as Player;
  a.cls = cls[0] as Player['cls'];
  b.cls = cls[1] as Player['cls'];
  g.startGame();
  g.phase = 'battle';
  g.timer = -1;
  g.spawnQueue = [];
  g.mobs.clear();
  for (const p of [a, b]) p.cds = [0, 0, 0, 0, 0];
  return { g, a, b };
}
/** Моб, который уже появился и стоит на месте. */
function dummy(g: Game, kind: Parameters<Game['spawnMob']>[0], x: number, z: number, hp = 1e6) {
  const m = g.spawnMob(kind, x, z);
  m.spawnT = 0;
  m.hp = m.maxHp = hp;
  m.speed = 0;
  m.dmg = 0;
  return m;
}

test('карточки: после волны каждому три разных своего класса, взятая усиливает; не успел — берётся первая; на 10-й — путь', () => {
  const [g, a, b] = threePlayers();
  g.startGame();
  g.phase = 'clear';
  g.timer = 0.01;
  run(g, 0.1);
  assert.equal(g.phase, 'perk');
  for (const p of g.players.values()) {
    assert.equal(new Set(p.offer).size, 3);
    for (const id of p.offer) assert.ok(PERK_BY_ID[id].cls === null || PERK_BY_ID[id].cls === p.cls, id);
  }
  // Чужую карточку взять нельзя, вторую — тоже
  g.handle(a.id, { t: 'perk', id: 'нет такой' });
  assert.equal(a.picked, '');
  const [first, second] = a.offer;
  g.handle(a.id, { t: 'perk', id: first });
  g.handle(a.id, { t: 'perk', id: second });
  assert.deepEqual(a.perks, { [first]: 1 });
  const snap = g.snapshot();
  assert.equal(snap.P[0].pi, first);
  assert.deepEqual(snap.P[0].pk, { [first]: 1 });
  const auto = b.offer[0];
  run(g, 40, () => g.phase !== 'perk');
  assert.equal(b.perks[auto], 1);
  assert.equal(g.phase, 'tavern');
  // Десятая волна: вместо карточек — два пути своего класса, и появляется пятое умение
  g.round = 10;
  g.phase = 'clear';
  g.timer = 0.01;
  run(g, 0.1);
  assert.deepEqual(a.offer, pathsOf(a.cls));
  g.handle(a.id, { t: 'perk', id: a.offer[1] });
  assert.equal(a.path, pathsOf(a.cls)[1]);
  // Выбрали все — превращение успевает показаться; не выбрал сам — путь достаётся первый, и его тоже показывают
  g.timer = 0.01;
  run(g, 0.1);
  assert.equal(b.path, pathsOf(b.cls)[0]);
  assert.equal(b.picked, b.path);
  run(g, 3);
  assert.equal(g.phase, 'perk');
  run(g, 3, () => g.phase !== 'perk');
  assert.equal(g.phase, 'tavern');
});

test('каждая карточка и каждый путь каждого класса работают без ошибок и бьют врагов', () => {
  for (const cls of HERO_CLASSES) {
    for (const path of pathsOf(cls)) {
      const { g, a } = duo([cls, cls === 'mage' ? 'archer' : 'mage'], 17);
      a.path = path;
      for (const p of PERKS) if (p.cls === null || p.cls === cls) a.perks[p.id] = 3;
      const m = dummy(g, 'orc', a.x + 2.2, a.z);
      dummy(g, 'goblin', a.x + 3.4, a.z + 1);
      for (let s = 4; s >= 0; s--) {
        a.cds = [0, 0, 0, 0, 0];
        const hp = m.hp;
        a.stunT = a.frozenT = 0;
        a.dash = null;
        g.handle(a.id, { t: 'cast', s, dx: m.x - a.x, dz: m.z - a.z, d: Math.hypot(m.x - a.x, m.z - a.z) });
        run(g, 2.5);
        if (s === 4) assert.ok(m.hp < hp, `${path}: умение пути ранит`);
        assert.ok(Number.isFinite(a.x + a.z + a.hp + m.hp + m.x), `${path}:${s}`);
      }
      run(g, 6);
      assert.equal(a.massacre, null);
    }
  }
});

test('связки: молот по замороженному другом врагу раскалывает его; в одиночку связки нет', () => {
  const { g, a, b } = duo(['mage', 'dwarf']);
  const m = dummy(g, 'orc', a.x + 2, a.z);
  b.x = m.x;
  b.z = m.z + 2;
  g.handle(a.id, { t: 'cast', s: 2, dx: 1, dz: 0, d: 1 });
  assert.ok(m.frozenT > 0);
  g.snapshot();
  g.handle(b.id, { t: 'cast', s: 3, dx: 0, dz: -1, d: 1 });
  const e = g.snapshot().E.find((x) => x.e === 'combo');
  assert.ok(e && e.e === 'combo' && e.k === 'shatter' && e.a === b.id && e.b === a.id);
  assert.equal(m.frozenT, 0, 'лёд расколот');
  // Маг сам себе связку не замыкает
  m.comboT = 0;
  a.cds = [0, 0, 0, 0, 0];
  g.handle(a.id, { t: 'cast', s: 2, dx: 1, dz: 0, d: 1 });
  g.snapshot();
  g.handle(a.id, { t: 'cast', s: 3, dx: m.x - a.x, dz: m.z - a.z, d: 2 });
  run(g, 1.2);
  assert.ok(!g.snapshot().E.some((x) => x.e === 'combo'));
});

test('подъём павшего: товарищ стоит рядом три секунды — герой встаёт там, где упал; отошёл — подъём сползает', () => {
  const { g, a, b } = duo(['warrior', 'archer']);
  dummy(g, 'slime', 20, 0);
  a.x = 6;
  a.z = 6;
  b.x = -6;
  b.z = -6;
  g.damagePlayer(a, 1e6, false, null);
  assert.equal(a.alive, false);
  run(g, 1);
  assert.equal(a.rv, 0);
  b.x = 7;
  b.z = 6;
  run(g, 1.5);
  assert.ok(a.rv > 0.4 && a.rv < 0.6, `${a.rv}`);
  b.x = -6;
  run(g, 1);
  assert.ok(a.rv < 0.35);
  b.x = 7;
  run(g, 2.4);
  assert.equal(a.alive, true);
  assert.ok(Math.hypot(a.x - 6, a.z - 6) < 0.7);
  assert.ok(a.hp > 0 && a.hp <= a.stats.maxHp * 0.55);
});

test('паучиха: кладка вылупляется, если её не разбить; из-под потолка бьёт по площади; паутину сжигает огонь', () => {
  const { g, a } = duo(['mage', 'warrior']);
  a.stats.maxHp = a.hp = 1e6;
  const m = g.spawnMob('spider', a.x + 6, a.z);
  m.spawnT = 0;
  m.bcd = { web: 99, eggs: 0, leap: 99 };
  run(g, 1.4);
  const eggs = [...g.mobs.values()].filter((x) => x.kind === 'egg');
  assert.ok(eggs.length >= 2);
  g.damageMob(eggs[0], 1e6, false, a.id);
  run(g, 9);
  const kids = [...g.mobs.values()].filter((x) => x.kind === 'spiderling').length;
  assert.ok(kids >= 3 * (eggs.length - 1) - 1, `паучков ${kids}`);
  m.bcd = { web: 99, eggs: 99, leap: -5 };
  run(g, 1.6);
  assert.equal(m.away, true);
  assert.ok(!g.targetsFor(a).some((t) => t.kind === 'm' && t.m === m), 'под потолком не достать');
  run(g, 3);
  assert.equal(m.away, false);
  const web = [...g.zones.values()].find((z) => z.kind === 'web')!;
  assert.ok(web);
  g.addZone('burn', a.id, web.x, web.z, 2, 2, 0, 0.1);
  run(g, 0.2);
  assert.ok(!g.zones.has(web.id), 'огонь сжёг паутину');
});

test('некромант: поднимает павших из могил; оглушение срывает ритуал', () => {
  const { g, a } = duo(['warrior', 'mage']);
  a.stats.maxHp = a.hp = 1e6;
  const m = g.spawnMob('necro', a.x + 8, a.z);
  m.spawnT = 0;
  m.bcd = { raise: 99, skulls: 99, bones: 99, blink: 99 };
  for (let i = 0; i < 4; i++) g.damageMob(dummy(g, 'goblin', a.x + 5, a.z + i, 1), 1e6, false, a.id);
  assert.equal([...g.zones.values()].filter((z) => z.kind === 'grave').length, 4);
  m.bcd.raise = 0;
  m.maxHp = m.hp = 1e6;
  run(g, 1);
  assert.equal(m.act?.k, 'raise');
  g.hit(a, g.targetsFor(a).find((t) => t.kind === 'm' && t.m === m)!, 0.1, { stun: 1 });
  assert.equal(m.act, null);
  assert.ok(m.stunT > 1.5);
  run(g, 3);
  m.bcd.raise = 0;
  run(g, 3.2);
  const up = [...g.mobs.values()].filter((x) => x.risen);
  assert.equal(up.length, 4);
  assert.ok(up.every((x) => x.kind === 'goblin'));
});

test('рыцари-близнецы: павшего поднимает брат, пали оба — бой окончен', () => {
  const { g, a } = duo(['warrior', 'mage']);
  a.stats.maxHp = a.hp = 1e6;
  const [d, k] = [dummy(g, 'dawn', 10, 0, 1000), dummy(g, 'dusk', -10, 0, 1000)];
  g.damageMob(d, 5000, false, a.id);
  assert.ok(g.mobs.has(d.id) && d.downT > 0);
  assert.equal(g.damageMob(d, 500, false, a.id), 0, 'на колене не добить');
  run(g, 10.5);
  assert.ok(d.downT <= 0 && d.hp >= 399, 'брат поднял');
  g.damageMob(d, 5000, false, a.id);
  g.damageMob(k, 5000, false, a.id);
  assert.equal(g.mobs.size, 0);
});

test('рывок, оборванный посреди удара (отражение, конец дуэли), не роняет игру', () => {
  const { g, a } = duo(['warrior', 'archer']);
  const m = dummy(g, 'slime', a.x + 1.2, a.z);
  const hit = g.hit.bind(g);
  g.hit = ((...args: Parameters<typeof hit>) => {
    const r = hit(...args);
    a.dash = null;
    return r;
  }) as typeof g.hit;
  a.dash = { vx: 14, vz: 0, t: 0.03, kind: 'charge', hit: new Set() } as typeof a.dash;
  run(g, 0.5);
  assert.ok(m.hp < m.maxHp);
});

test('дуэль: после оглушения соперник держится на ногах — цепочкой контроля не удержать', () => {
  const g = new Game(5);
  g.addBot();
  g.addBot();
  const [a, b] = [...g.players.values()];
  a.cls = 'dwarf';
  b.cls = 'mage';
  g.startRound = 5;
  g.startGame();
  run(g, 20, () => g.phase === 'duel');
  b.steadyT = 0;
  const foe = { kind: 'p' as const, p: b, x: b.x, z: b.z, rad: 0.5 };
  g.hit(a, foe, 0.01, { stun: 1 });
  assert.ok(b.stunT > 0.5);
  b.stunT = 0;
  g.hit(a, foe, 0.01, { stun: 1 });
  assert.equal(b.stunT, 0, 'второе оглушение подряд не действует');
  b.steadyT = 0;
  g.hit(a, foe, 0.01, { freeze: 2 });
  assert.ok(b.frozenT > 0.5);
});

test('баланс: поправки есть у всех бойцов, пары взаимны, броня в дуэли не решает всё', () => {
  const all = [...HERO_CLASSES, ...PATH_IDS];
  for (const s of all) for (const t of [DUEL_POWER, WAVE_POWER]) assert.ok(t[s] > 0.55 && t[s] < 1.7, `${s}: ${t[s]}`);
  const wear = (cls: HeroClass, ids: string[]) => {
    const e = emptyEquip();
    for (const id of ids) {
      const it = makeItem(TEMPLATE_BY_ID[id], 'legendary', 20);
      e[it.slot] = it;
    }
    return computeStats(cls, e);
  };
  const plate = wear('mage', ['staff', 'greathelm', 'plate', 'greaves', 'torc', 'signet']);
  const robe = wear('mage', ['staff', 'circlet', 'robe', 'boots', 'vial', 'serpent']);
  for (const a of PATH_IDS) for (const b of PATH_IDS) {
    if (a === b) continue;
    const k = duelPower(a, PATHS[a].cls, robe, b) / duelPower(a, PATHS[a].cls, robe, null);
    const back = duelPower(b, PATHS[b].cls, robe, a) / duelPower(b, PATHS[b].cls, robe, null);
    assert.ok(Math.abs(k * back - 1) < 0.02, `${a} — ${b}`);
  }
  const tough = (s: typeof plate) => (s.maxHp * (50 + s.armor)) / duelEven('mage', s);
  const ratio = tough(plate) / tough(robe);
  assert.ok(ratio > 1.2 && ratio < 3, `латы против мантии: ${ratio.toFixed(2)}`);
});

/** Один герой с карточкой в бою, без лишних мобов. */
function cardHero(cls: HeroClass, perks: Record<string, number>, round = 8): [Game, Player] {
  const g = new Game(777);
  const p = g.addPlayer('Герой') as Player;
  p.cls = cls;
  g.startGame();
  run(g, 4, () => g.phase === 'battle');
  g.round = round;
  g.mobs.clear();
  g.spawnQueue.length = 0;
  Object.assign(p.perks, perks);
  p.x = p.z = 0;
  p.cds.fill(0);
  return [g, p];
}
const mark = (g: Game, x: number, z: number, kind: 'goblin' | 'troll' = 'goblin') => {
  const m = g.spawnMob(kind, x, z);
  m.spawnT = 0;
  m.hp = m.maxHp = 1e6;
  m.stunT = 99;
  return m;
};

test('«Вторая турель»: одно нажатие ставит сразу две, и обе стреляют', () => {
  const [g, p] = cardHero('dwarf', { d_twin: 1 });
  mark(g, 0, 6);
  g.handle(p.id, { t: 'cast', s: 2, dx: 0, dz: 1, d: 3 } as never);
  run(g, 0.3);
  const t = [...g.minions.values()].filter((n) => n.owner === p.id && n.kind === 'turret');
  assert.equal(t.length, 2, 'две турели с одного нажатия');
  assert.ok(Math.hypot(t[0].x - t[1].x, t[0].z - t[1].z) > 1, 'стоят порознь');
  // Враг стоит посередине: ядра левой турели летят слева, правой — справа
  const from = new Set<number>();
  run(g, 3, () => {
    for (const q of g.projs.values()) if (q.kind === 'pellet' && Math.abs(q.x) > 0.3) from.add(Math.sign(q.x));
    return from.size === 2;
  });
  assert.equal(from.size, 2, 'стреляют обе');
  // Новое нажатие заменяет обе, а не копит
  p.cds.fill(0);
  g.handle(p.id, { t: 'cast', s: 2, dx: 0, dz: 1, d: 3 } as never);
  run(g, 0.3);
  assert.equal([...g.minions.values()].filter((n) => n.owner === p.id && n.kind === 'turret').length, 2);
});

test('прыжок и рывок в большого босса доходят до удара', () => {
  for (const [cls, slot] of [['werewolf', 1], ['warrior', 1]] as [HeroClass, number][]) {
    const [g, p] = cardHero(cls, {});
    const boss = mark(g, 0, 4, 'troll');
    g.handle(p.id, { t: 'cast', s: slot, dx: 0, dz: 1, d: 4 } as never);
    run(g, 1.2);
    assert.ok(boss.hp < 1e6, `${cls}: босс получил урон от рывка`);
  }
});

test('карточки, у которых описание раньше расходилось с делом', () => {
  // Полумесяц без новых врагов возвращается к прежнему
  const hits = (perks: Record<string, number>) => {
    const [g, p] = cardHero('hunter', perks);
    const m = mark(g, 0, 4);
    p.stats.crit = 0;
    let n = 0;
    let hp = m.hp;
    g.handle(p.id, { t: 'cast', s: 2, dx: 0, dz: 1, d: 5 } as never);
    run(g, 2.5, () => {
      if (m.hp < hp) n++;
      hp = m.hp;
      return false;
    });
    return n;
  };
  assert.equal(hits({}), 1);
  assert.ok(hits({ h_bounce: 1 }) >= 3, 'полумесяц вернулся к той же цели');
  // Эхо поднимает урон, облик ворона с карточкой бьёт сильнее и длится дольше
  const dealt = (cls: HeroClass, perks: Record<string, number>, setup: (p: Player) => void) => {
    const [g, p] = cardHero(cls, perks);
    const m = mark(g, 0, 1.5);
    p.stats.crit = 0;
    setup(p);
    let sum = 0;
    for (let i = 0; i < 60; i++) {
      const h = m.hp;
      g.hit(p, { kind: 'm', m, x: m.x, z: m.z, rad: m.radius }, 1);
      sum += h - m.hp;
    }
    return sum;
  };
  assert.ok(dealt('mage', { g_echo: 3 }, (p) => (p.echoT = 3)) > dealt('mage', { g_echo: 3 }, () => {}) * 1.15);
  assert.ok(dealt('hunter', { h_soul: 3 }, (p) => (p.demonT = 5)) > dealt('hunter', {}, (p) => (p.demonT = 5)) * 1.1);
});

// ------------------------------------------------------------------ Купец
test('купец: с мобов больше золота, за старую вещь — больше, чем у других', () => {
  const gold = (cls: HeroClass) => {
    const [g, p] = cardHero(cls, {});
    const had = p.gold;
    for (let i = 0; i < 40; i++) {
      const m = mark(g, 3, 0, 'troll');
      g.hit(p, { kind: 'm', m, x: m.x, z: m.z, rad: m.radius }, 1e6);
    }
    return p.gold - had;
  };
  const k = gold('trader') / gold('warrior');
  assert.ok(Math.abs(k - TRADER_GOLD) < 0.05, `золото ×${k.toFixed(2)}`);
  const it = makeItem(TEMPLATE_BY_ID.helm, 'epic', 10);
  assert.equal(sellValue(it, 'trader'), Math.floor(it.price * TRADER_SELL));
  assert.equal(sellValue(it, 'mage'), sellValue(it));
  assert.ok(sellValue(it, 'trader') > sellValue(it) && sellValue(it, 'trader') < it.price * 0.7);
});

test('купец: каждый третий удар рассыпает монеты, пузо расталкивает, сундук приманивает и лопается, гиря оглушает', () => {
  const cast = (g: Game, p: Player, s: number, d = 3) => (p.cds.fill(0), g.handle(p.id, { t: 'cast', s, dx: 0, dz: 1, d } as never));
  {
    const [g, p] = cardHero('trader', { t_mint: 1 });
    mark(g, 20, 0);
    const seen: number[] = [];
    for (let i = 0; i < 6; i++) {
      const was = new Set([...g.projs.values()].map((q) => q.id));
      cast(g, p, 0);
      g.update(DT);
      seen.push([...g.projs.values()].filter((q) => q.kind === 'coin' && !was.has(q.id)).length);
      run(g, 0.7);
    }
    assert.deepEqual(seen, [0, 0, 5, 0, 0, 5]);
  }
  {
    const [g, p] = cardHero('trader', { t_pie: 2 });
    const m = mark(g, 0.3, 3);
    p.hp = p.stats.maxHp / 2;
    const hp = p.hp;
    cast(g, p, 1, 6);
    run(g, 0.8);
    assert.ok(m.hp < 1e6 && Math.hypot(m.x - 0.3, m.z - 3) > 1, 'врага ударило и отбросило');
    assert.ok(p.hp > hp + p.stats.maxHp * 0.05 && p.rageT > 1.5, 'пирог подкрепил');
  }
  {
    const [g, p] = cardHero('trader', { t_bottom: 1 });
    const m = mark(g, 5, 4);
    m.stunT = 0;
    cast(g, p, 2);
    run(g, 1.2);
    const chest = [...g.minions.values()].find((n) => n.kind === 'chest');
    assert.ok(chest && m.tauntBy === `n${chest.id}`, 'моб пошёл к сундуку');
    const hp = m.hp;
    let coins = 0;
    run(g, 5, () => ((coins = Math.max(coins, [...g.projs.values()].filter((q) => q.kind === 'coin').length)), false));
    assert.ok(![...g.minions.values()].some((n) => n.kind === 'chest') && m.hp < hp && coins >= 5, 'сундук лопнул');
  }
  {
    const [g, p] = cardHero('trader', { t_bunch: 1, t_gild: 1 });
    const m = mark(g, 0, 4);
    m.stunT = 0;
    cast(g, p, 3, 4);
    run(g, 1.1);
    assert.ok(m.hp < 1e6 && m.stunT > 0.5, 'гиря ударила и оглушила');
  }
});

test('купец: вал несёт врагов вперёд, ярмарка лечит и бьёт фейерверками', () => {
  {
    const [g, p] = cardHero('trader', {}, 12);
    p.path = 'magnate';
    const m = mark(g, 0, 4);
    g.handle(p.id, { t: 'cast', s: 4, dx: 0, dz: 1, d: 8 } as never);
    run(g, 2);
    assert.ok(m.hp < 1e6 && m.z > 5, `вал унёс врага: z ${m.z.toFixed(1)}`);
  }
  {
    const [g, p] = cardHero('trader', {}, 12);
    p.path = 'fairmaster';
    const m = mark(g, 0, 6);
    p.hp = p.stats.maxHp / 2;
    const hp = p.hp;
    g.handle(p.id, { t: 'cast', s: 4, dx: 0, dz: 1, d: 2 } as never);
    run(g, 4);
    assert.ok(p.hp > hp * 1.1 && m.hp < 1e6 && p.rageT > 0, 'шатёр лечит и бьёт');
  }
});

test('феникс оставляет одну сплошную дорогу огня: жжёт по всей длине и догорает от начала', () => {
  const [g, p] = cardHero('mage', {}, 12);
  p.path = 'pyro';
  const near = mark(g, 0, 3);
  const far = mark(g, 0, 15);
  const aside = mark(g, 6, 8);
  g.handle(p.id, { t: 'cast', s: 4, dx: 0, dz: 1, d: 10 } as never);
  run(g, 1.6);
  const roads = [...g.zones.values()].filter((z) => z.kind === 'firepath');
  assert.equal(roads.length, 1, 'дорога одна, а не цепочка пятен');
  assert.ok((roads[0].arc ?? 0) > 17, `тянется за птицей на весь полёт: ${roads[0].arc}`);
  const burns = (sec: number) => {
    const was = [near, far].map((m) => m.hp);
    run(g, sec);
    return [near, far].map((m, i) => was[i] - m.hp > 0);
  };
  assert.deepEqual(burns(1), [true, true], 'горит от начала до конца');
  assert.equal(aside.hp, 1e6, 'в стороне от дороги огня нет');
  run(g, 1.7);
  const late = burns(0.7);
  assert.deepEqual(late, [false, true], 'начало уже догорело, конец ещё горит');
  run(g, 2);
  assert.ok(![...g.zones.values()].some((z) => z.kind === 'firepath'), 'дорога погасла');
});

// ------------------------------------------------------------------ Уклонение
/** Дуэль двух героев: оба на месте, боты не мешают. */
function pair(a: HeroClass, b: HeroClass): [Game, Player, Player] {
  const g = new Game(4242);
  const p = g.addPlayer('А') as Player;
  const q = g.addPlayer('Б') as Player;
  p.cls = a;
  q.cls = b;
  g.startRound = 5;
  p.ready = q.ready = true;
  g.startGame();
  run(g, 20, () => g.phase === 'duel');
  assert.equal(g.phase, 'duel');
  p.x = 0;
  p.z = 0;
  q.x = 0;
  q.z = 2;
  p.rot = 0;
  q.rot = Math.PI;
  q.hp = q.stats.maxHp = 1e6;
  q.shield = 0;
  p.cds.fill(0);
  return [g, p, q];
}

test('уклонение: у каждого героя есть своё с начала игры, у Тени — самое высокое', () => {
  for (const c of HERO_CLASSES) {
    const d = CLASSES[c].base.dodge;
    assert.ok(d >= 0.03 && d <= 0.2, `${c}: ${d}`);
    if (c !== 'umbra') assert.ok(d < CLASSES.umbra.base.dodge - 0.05, `${c} не ловчее Тени`);
  }
  assert.ok(CLASSES.warrior.base.dodge < CLASSES.archer.base.dodge, 'воин в латах неповоротливее лучника');
});

test('уклонение: кожа прибавляет, мантия — чуть-чуть, латы отнимают; меньше 1 % не бывает', () => {
  const wear = (cls: HeroClass, ids: string[], rarity: Rarity = 'legendary', round = 20) => {
    const e = emptyEquip();
    for (const id of ids) {
      const it = makeItem(TEMPLATE_BY_ID[id], rarity, round);
      e[it.slot] = it;
    }
    return computeStats(cls, e).dodge;
  };
  const bare = CLASSES.archer.base.dodge;
  const [leather, robe, plate] = ['leather', 'robe', 'plate'].map((id) => wear('archer', [id]) - bare);
  assert.ok(leather > 0.05 && leather > robe * 1.8, `кожа ${leather}`);
  assert.ok(robe > 0.01 && robe < 0.05, `мантия ${robe}`);
  assert.ok(plate < -0.02, `латы ${plate}`);
  // Тяжесть не растёт с редкостью
  assert.equal(wear('archer', ['plate'], 'common', 1), wear('archer', ['plate'], 'relic', 24));
  assert.equal(wear('warrior', ['plate', 'greathelm', 'greaves']), 0.01);
  assert.ok(wear('umbra', ['parriers', 'hood', 'leather', 'spurs', 'serpent', 'roofcat'], 'relic', 25) <= 0.45);
});

test('уклонение: увернулся от заморозки — не замёрз и не ранен, вместо урона — «dodge»', () => {
  const [g, p, q] = pair('mage', 'archer');
  const cast = (dodge: number) => {
    q.stats.dodge = dodge;
    q.frozenT = q.steadyT = q.slowT = q.slowAmt = q.stunT = 0;
    q.hp = 1e6;
    p.cds.fill(0);
    p.x = 0;
    p.z = 0;
    q.x = 0;
    q.z = 2;
    g.events.length = 0;
    g.handle(p.id, { t: 'cast', s: 2, dx: 0, dz: 1, d: 2 } as never);
    return [...g.events];
  };
  const dodged = cast(1);
  // Предел уклонения — 60 %: берём бросок, который вышел
  let ev = dodged;
  for (let i = 0; i < 40 && !ev.some((e) => e.e === 'dodge'); i++) {
    g.tick++;
    ev = cast(1);
  }
  assert.ok(ev.some((e) => e.e === 'dodge' && e.id === q.id && e.by === p.id));
  assert.ok(!ev.some((e) => e.e === 'dmg' && e.id === q.id), 'урона нет');
  assert.equal(q.hp, 1e6);
  assert.equal(q.frozenT, 0);
  assert.equal(q.slowT, 0);
  for (let i = 0; i < 40 && !ev.some((e) => e.e === 'dmg'); i++) {
    g.tick++;
    ev = cast(0);
  }
  assert.ok(q.frozenT > 0 && q.hp < 1e6, 'попало — замёрз');
  // Скованный не увернётся
  q.stats.dodge = 1;
  for (let i = 0; i < 30; i++) {
    g.tick++;
    assert.equal(g.evades(q, p.id), false);
  }
});

test('уклонение: мобы промахиваются примерно с обещанной частотой, оглушение промаха не цепляет', () => {
  const [g, p] = cardHero('umbra', {});
  p.stats.maxHp = p.hp = 1e9;
  p.stats.dodge = 0.3;
  let miss = 0;
  for (let i = 0; i < 3000; i++) if (!g.damagePlayer(p, 10, false, null)) miss++;
  assert.ok(miss > 800 && miss < 1000, `мимо ${miss} из 3000`);
});

// ------------------------------------------------------------------ Тень
test('Тень: удар в спину сильнее, а после уворота — критический', () => {
  const [g, p] = cardHero('umbra', {});
  p.stats.crit = 0;
  const m = mark(g, 0, 1.6);
  const deal = (rot: number) => {
    m.rot = rot;
    let v = 0;
    for (let i = 0; i < 40; i++) {
      p.cds.fill(0);
      p.x = p.z = 0;
      g.events.length = 0;
      g.handle(p.id, { t: 'cast', s: 0, dx: 0, dz: 1, d: 1.6 } as never);
      for (const e of g.events) if (e.e === 'dmg') v += e.v;
    }
    return v;
  };
  const back = deal(0);
  const face = deal(Math.PI);
  assert.ok(back > face * 1.25 && back < face * 1.45, `в спину ${back}, в лицо ${face}`);
  p.riposteT = 4;
  p.cds.fill(0);
  g.events.length = 0;
  g.handle(p.id, { t: 'cast', s: 0, dx: 0, dz: 1, d: 1.6 } as never);
  assert.ok(g.events.some((e) => e.e === 'dmg' && e.c));
  assert.equal(p.riposteT, 0);
});

test('Тень: шаг выводит за спину врага, карточка ведёт к следующему', () => {
  const [g, p] = cardHero('umbra', { u_cross: 2, u_gift: 1 });
  const a = mark(g, 0, 6);
  const b = mark(g, 4, 8);
  a.rot = b.rot = Math.PI;
  g.handle(p.id, { t: 'cast', s: 1, dx: 0, dz: 1, d: 6 } as never);
  run(g, 0.25);
  assert.ok(a.hp < 1e6, 'первый ранен');
  run(g, 0.3);
  assert.ok(b.hp < 1e6, 'и второй');
  assert.ok(Math.hypot(p.x - b.x, p.z - b.z) < 2.5 && p.z > b.z, 'Тень за спиной второго');
  assert.equal(p.dash, null);
});

test('Тень: в дыму невидима — мобы её теряют; удар из дыма сильнее и выдаёт её', () => {
  const [g, p] = cardHero('umbra', { u_cloak: 1 });
  p.stats.crit = 0;
  p.hp = p.stats.maxHp * 0.5;
  const m = g.spawnMob('goblin', 0, 4);
  m.spawnT = 0;
  m.hp = m.maxHp = 1e6;
  run(g, 0.3);
  assert.equal(m.target, p.id);
  g.handle(p.id, { t: 'cast', s: 2, dx: 0, dz: 1, d: 0 } as never);
  run(g, 1);
  assert.ok(p.veilT > 0);
  assert.equal(m.target, null, 'моб потерял её');
  assert.ok(p.mistT > 0 && g.dodgeOf(p) > p.stats.dodge + 0.15, 'в дыму уворачиваются чаще');
  m.x = p.x;
  m.z = p.z + 1.5;
  const hp = p.hp;
  p.cds.fill(0);
  g.handle(p.id, { t: 'cast', s: 0, dx: 0, dz: 1, d: 1.5 } as never);
  assert.equal(p.veilT, 0);
  assert.ok(p.ambushT > 0 && p.hp > hp, 'лечит карточка');
});

test('Тень: ножи на нитках бьют дважды и тянут к себе; часы и зверь бьют врагов', () => {
  const [g, p] = cardHero('umbra', {});
  const m = mark(g, 0, 5);
  let hits = 0;
  g.handle(p.id, { t: 'cast', s: 3, dx: 0, dz: 1, d: 0 } as never);
  for (let i = 0; i < 30; i++) {
    g.events.length = 0;
    g.update(DT);
    hits += g.events.filter((e) => e.e === 'dmg' && e.id === m.id).length;
  }
  assert.equal(hits, 2);
  assert.ok(m.z < 4, `подтянуло: ${m.z}`);
  for (const path of ['midnight', 'puppeteer'] as const) {
    const [g2, p2] = cardHero('umbra', {});
    p2.path = path;
    const t = mark(g2, 0, 6);
    g2.handle(p2.id, { t: 'cast', s: 4, dx: 0, dz: 1, d: 6 } as never);
    run(g2, 5);
    assert.ok(t.hp < 1e6 - 60, `${path}: ${1e6 - t.hp}`);
    assert.ok(![...g2.zones.values()].some((z) => z.kind === path || z.kind === 'nightcat'));
    if (path === 'puppeteer') {
      g2.handle(p2.id, { t: 'cast', s: 2, dx: 0, dz: 1, d: 0 } as never);
      assert.ok([...g2.minions.values()].some((n) => n.kind === 'double'), 'остался двойник');
    }
  }
});

// ------------------------------------------------------------------ Алхимик
/** Алхимик (0, 0) и воин (0, 5) в бою без мобов; у воина часть здоровья. */
function healerDuo(path: 'lifespring' | 'catalyst' | null = null, hp = 0.3): [Game, Player, Player] {
  const [g, p, q] = threePlayers();
  p.cls = 'alchemist';
  q.cls = 'warrior';
  for (const h of g.players.values()) {
    if (h === p || h === q) Object.assign(h, { stats: computeStats(h.cls, h.equip) });
    h.stats.regen = h.stats.dodge = 0;
  }
  g.startRound = path ? 12 : 1;
  g.startGame();
  run(g, 6, () => g.phase === 'battle');
  for (const h of g.players.values()) {
    h.stats = computeStats(h.cls, h.equip);
    h.stats.regen = h.stats.dodge = 0;
    h.perks = {};
    h.x = 30;
    h.z = 0;
    h.hp = h.stats.maxHp;
  }
  p.path = path;
  p.x = p.z = q.x = 0;
  q.z = 5;
  q.hp = q.stats.maxHp * hp;
  clearMobs(g);
  return [g, p, q];
}
const clearMobs = (g: Game) => {
  g.mobs.clear();
  (g as unknown as { spawnQueue: unknown[] }).spawnQueue = [];
  const m = g.spawnMob('goblin', -40, -40);
  m.spawnT = 1e9;
};

test('Алхимик: фиал без прицела летит к раненому, лечит сразу и потом', () => {
  const [g, p, q] = healerDuo();
  g.handle(p.id, { t: 'cast', s: 1, dx: 0, dz: 0, d: 0 } as never);
  run(g, 0.6);
  const now = q.hp / q.stats.maxHp;
  assert.ok(now > 0.47 && now < 0.52, `сразу 18 %: ${now}`);
  assert.ok(q.elixirT > 5 && q.elixirBy === p.id);
  assert.ok(g.snapshot().P.find((s) => s.id === q.id)!.st.includes('e'));
  run(g, 7);
  const later = q.hp / q.stats.maxHp;
  assert.ok(later > now + 0.1 && later < now + 0.16, `и ещё 12 % потом: ${later}`);
  assert.equal(q.elixirT, 0);
});

test('Алхимик: панацея лечит, снимает оковы, закаляет и поднимает павшего', () => {
  const [g, p, q] = healerDuo();
  const c = [...g.players.values()].find((h) => h !== p && h !== q)!;
  p.perks = { e_temper: 3 };
  q.frozenT = q.stunT = 9;
  c.x = 2;
  c.z = 2;
  (g as unknown as { playerDie(a: Player, k: null): void }).playerDie(c, null);
  assert.equal(c.alive, false);
  g.handle(p.id, { t: 'cast', s: 3, dx: 0, dz: 1, d: 0 } as never);
  assert.ok(q.hp / q.stats.maxHp > 0.57 && q.frozenT === 0 && q.stunT === 0);
  assert.ok(c.alive && c.hp > 0 && g.events.some((e) => e.e === 'raise' && e.pid === c.id));
  const hurt = () => {
    const was = q.hp;
    q.invulnT = 0;
    g.damagePlayer(q, 50, false, null, true);
    return was - q.hp;
  };
  const soft = hurt();
  q.temperT = 0;
  const full = hurt();
  assert.ok(soft > full * 0.7 && soft < full * 0.78, `закалка ${soft} против ${full}`);
});

test('Алхимик: склянка разъедает, с убитых капает жизнь и доля золота', () => {
  const [g, p, q] = healerDuo();
  p.perks = { e_drain: 1, e_pool: 1 };
  const m = mark(g, 0, 7);
  m.speed = 0;
  g.handle(p.id, { t: 'cast', s: 2, dx: 0, dz: 1, d: 7 } as never);
  run(g, 0.6);
  assert.ok(m.hp < 1e6 && m.vulnAmt > 0.17 && m.acidT > 4 && m.acidBy === p.id);
  assert.ok([...g.zones.values()].some((z) => z.kind === 'acid'));
  q.elixirT = 3;
  q.elixirBy = p.id;
  const [hp, gold] = [q.hp, p.gold];
  m.gold = 100;
  m.hp = 1;
  g.hit(q, { kind: 'm', m, x: m.x, z: m.z, rad: m.radius }, 3);
  assert.equal(g.mobs.has(m.id), false);
  assert.ok(q.hp > hp + q.stats.maxHp * 0.035, 'капля жизни');
  assert.ok(p.gold >= gold + 25, `доля лекаря: ${p.gold - gold}`);
});

test('Алхимик: у источника не погибнуть, цепная реакция рвёт врагов и лечит своих', () => {
  {
    const [g, p, q] = healerDuo('lifespring');
    g.handle(p.id, { t: 'cast', s: 4, dx: 0, dz: 1, d: 5 } as never);
    run(g, 1);
    q.invulnT = 0;
    g.damagePlayer(q, 1e5, false, null, true);
    assert.ok(q.alive && q.hp >= 1, 'держится');
    run(g, 5);
    assert.ok(q.hp > q.stats.maxHp * 0.25, `вылечен: ${q.hp}`);
    run(g, 1.5);
    assert.ok(![...g.zones.values()].some((z) => z.kind === 'spring'));
  }
  const [g, p, q] = healerDuo('catalyst');
  const m = mark(g, 0, 7);
  m.speed = 0;
  let n = 0;
  const hp = q.hp;
  g.handle(p.id, { t: 'cast', s: 4, dx: 0, dz: 1, d: 7 } as never);
  for (let i = 0; i < 70; i++) {
    g.events.length = 0;
    g.update(DT);
    n += g.events.filter((e) => e.e === 'fx' && e.k === 'reaction').length;
  }
  assert.equal(n, 5);
  assert.ok(m.hp < 1e6 - 100);
  assert.ok(q.hp > hp && q.brewT > 0, 'последняя лечит, вылеченный бьёт сильнее');
});
