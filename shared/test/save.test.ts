import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, type Player } from '../src/sim/game';
import { Room } from '../src/sim/room';
import { LIVE_SKIP, LIVE_V, cleanSave, liveKeys, type Save } from '../src/sim/save';
import { DT, MAX_ROUNDS } from '../src/constants';
import type { Phase } from '../src/types';
import type { S2C } from '../src/protocol';

/** Свой Math.random на время f: две игры получают одни и те же «случайности». */
function seeded<T>(seed: number, f: () => T): T {
  const real = Math.random;
  let s = seed;
  Math.random = () => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  try {
    return f();
  } finally {
    Math.random = real;
  }
}
const step = (g: Game, seconds: number, until?: () => boolean) => {
  for (let i = 0; i < seconds / DT; i++) {
    g.update(DT);
    g.events = [];
    if (until?.()) return true;
  }
  return false;
};
/** Игра трёх ботов с волны round. */
function party(round: number, seed = 777): Game {
  const g = new Game(seed);
  for (let i = 0; i < 3; i++) g.addBot();
  g.startRound = round;
  g.startGame();
  return g;
}
const heroes = (g: Game) =>
  [...g.players.values()]
    .map((p) => ({
      c: p.cls, n: p.name, gold: p.gold, k: p.kills, w: p.pvpWins, l: p.pvpLosses, d: Math.round(p.dmgDealt), pk: p.perks, pt: p.path, town: p.town, stats: p.stats,
      eq: Object.values(p.equip).map((i) => i && [i.tpl, i.rarity, i.name, i.stats, i.price]),
    }))
    .sort((a, b) => (a.c < b.c ? -1 : 1));
const wire = (s: Save) => JSON.parse(JSON.stringify(s)) as Save;

test('сохранение: после волны игра продолжается с того же места — герои, вещи, карточки, дома', () => {
  seeded(5, () => {
    const g = party(6);
    for (const p of g.players.values()) p.gold = 4000;
    // Прожили волну с покупками и дошли до конца следующей
    const heal = () => { for (const p of g.players.values()) if (p.alive) p.hp = p.stats.maxHp; };
    assert.ok(step(g, 900, () => (heal(), g.phase === 'intro' && g.round === 7)), 'волна 7 началась');
    for (const m of g.players.values()) m.hp = m.stats.maxHp = 1e7;
    assert.ok(step(g, 900, () => g.phase === 'clear'), 'волна 7 пройдена');
    const s = cleanSave(wire(g.point!));
    assert.ok(s);
    assert.deepEqual(wire(s!), wire(g.point!), 'проверка не меняет честного сохранения');
    assert.equal(s!.at, 'done');
    assert.equal(s!.rd, 7);
    assert.ok(JSON.stringify(s).length < 6000, `сохранение ${JSON.stringify(s).length} байт`);
    const b = new Game(s!.seed);
    b.load(s!);
    b.addBot();
    b.startGame();
    step(g, 10, () => g.phase === 'perk');
    assert.equal(b.phase, 'perk');
    assert.equal(b.round, 7);
    assert.equal(b.players.size, 3, 'пустые места заняли боты');
    const offers = (x: Game) => [...x.players.values()].map((p) => [p.cls, p.offer]).sort();
    assert.deepEqual(offers(b), offers(g), 'карточки на выбор — те же');
    for (const p of g.players.values()) p.stats = b.players.get([...b.players.values()].find((q) => q.cls === p.cls)!.id)!.stats;
    assert.deepEqual(heroes(b), heroes(g));
    assert.equal(b.gameId, g.gameId);
    assert.ok(step(b, 200, () => b.phase === 'battle' && b.round === 8), 'играем дальше');
  });
});

/** Продолжили с точного места — обе игры идут шаг в шаг. */
function sameAfter(name: string, round: number, ph: Phase, seconds: number, ready?: (g: Game) => boolean, prep?: (g: Game) => void) {
  test(`сохранение: точное место — ${name}`, () => {
    const g = seeded(9, () => {
      const g = party(round);
      prep?.(g);
      const calm = () => g.phase === ph && !(g as unknown as { queue: unknown[] }).queue.length && ![...g.zones.values()].some((z) => z.aim) && (ready?.(g) ?? true);
      assert.ok(step(g, 1500, calm), `дошли до «${ph}»`);
      return g;
    });
    const s = cleanSave(wire(g.save()!))!;
    assert.ok(s.live, 'точное место есть');
    const b = new Game(s.seed);
    assert.ok(b.restore(s));
    b.paused = false;
    b.timer = g.timer;
    const go = (x: Game) =>
      seeded(31, () => {
        const out: string[] = [];
        for (let i = 0; i < seconds / DT; i++) {
          x.update(DT);
          x.dirty = true;
          const snap = x.snapshot();
          // Номера вещей свои у каждого прогона
          if (i % 20 === 0) out.push(JSON.stringify(snap, (k, v) => (k === 'id' && typeof v === 'string' && v.startsWith('it') ? 0 : v)));
        }
        return out;
      });
    const want = go(g);
    const got = go(b);
    want.forEach((w, i) => {
      if (got[i] === w) return;
      let k = 0;
      while (got[i][k] === w[k]) k++;
      assert.fail(`${name}: разошлись на ${i}-й секунде: было …${w.slice(Math.max(0, k - 60), k + 40)}… стало …${got[i].slice(Math.max(0, k - 60), k + 40)}…`);
    });
  });
}
sameAfter('бой', 8, 'battle', 25, (g) => g.mobs.size > 6 && g.projs.size > 0);
sameAfter('паучиха', 4, 'battle', 20, (g) => [...g.mobs.values()].some((m) => m.kind === 'spider' && m.act));
sameAfter('дракон', 25, 'battle', 15, (g) => [...g.mobs.values()].some((m) => m.skill));
sameAfter('дуэль', 15, 'duel', 40, (g) => g.timer < 85);
sameAfter('таверна', 3, 'tavern', 60, undefined, (g) => [...g.players.values()].forEach((p) => (p.gold = 3000)));
const rich = (g: Game) => {
  g.worldTime = 25;
  for (const p of g.players.values()) {
    p.gold = 9000;
    p.stats.maxHp = p.hp = 1e7;
    p.stats.damage *= 50;
    p.stats.skillPower *= 50;
  }
};
const strong = (g: Game) => {
  // Дракона проходим мгновенно: важна осада
  if (g.phase === 'battle') for (const m of g.mobs.values()) if (m.kind === 'dragon') m.hp = 1;
  for (const p of g.players.values()) if (g.phase === 'battle') p.hp = p.stats.maxHp;
};
sameAfter('открытый мир', MAX_ROUNDS, 'world', 20, (g) => g.timer < 15 && g.mobs.size > 10, (g) => { rich(g); step(g, 200, () => (strong(g), g.phase === 'world')); });
sameAfter('осада', MAX_ROUNDS, 'siege', 60, (g) => g.timer < 130, (g) => { rich(g); step(g, 200, () => (strong(g), g.phase === 'world')); });
sameAfter('лавка после осады', MAX_ROUNDS, 'siege_shop', 70, (g) => g.timer < 44, (g) => { rich(g); g.siegeTime = 30; step(g, 200, () => (strong(g), g.phase === 'world')); });

test('сохранение: снимок держит все поля игры, а его версия — их состав', () => {
  const g = seeded(3, () => party(8));
  const known = new Set([...liveKeys(), ...LIVE_SKIP]);
  const lost = Object.keys(g).filter((k) => !known.has(k));
  assert.deepEqual(lost, [], 'новое поле Game: внести в LIVE_KEYS или LIVE_SKIP (shared/src/sim/save.ts)');
  // Состав полей героя и моба. Изменился — старые точные места не подойдут: поднять LIVE_V и вписать новый состав сюда
  const sum = (o: object) => {
    let h = 7;
    for (const c of Object.keys(o).sort().join()) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
    return h;
  };
  const now = `${LIVE_V}:${sum([...g.players.values()][0])}:${sum(g.spawnMob('goblin', 0, 0))}`;
  assert.equal(now, SHAPE, 'поля героя или моба изменились: поднимите LIVE_V и обновите SHAPE');
});
const SHAPE = '4:-1647519778:-2027944549';

test('сохранение: испорченное и подделанное не роняет игру', () => {
  const g = seeded(4, () => {
    const g = party(12);
    step(g, 5);
    return g;
  });
  const good = wire(g.point!);
  for (const bad of [null, 5, 'x', [], {}, { v: 1 }, { ...good, v: 99 }, { ...good, H: [] }, { ...good, H: [good.H[0], good.H[0]] }, { ...good, H: [{ c: 'constructor' }] }, { ...good, at: 'zzz' }])
    assert.equal(cleanSave(bad), null);
  const h = good.H[0];
  const evil = cleanSave({
    ...good,
    id: '<img>',
    rd: 1e9,
    seed: 'x',
    rng: ['a', -5],
    df: '__proto__',
    H: [{ ...h, n: '<b>Очень длинное имя игрока', g: 1e99, eq: [{ t: 'toString' }, { t: 'sword', r: 'nope' }, ...h.eq.map((i) => ({ ...i, s: { damage: 1e9, maxHp: 1e9, evil: 5 }, p: 1e12 }))], tw: { forge: 99, x: 3, bank: NaN }, pk: { constructor: 3, g_savior: 50, ...h.pk }, pt: 'hasOwnProperty' }],
  })!;
  assert.ok(evil);
  assert.equal(evil.rd, MAX_ROUNDS);
  assert.equal(evil.df, 'easy');
  assert.ok(/^[a-z0-9]+$/.test(evil.id));
  const e = evil.H[0];
  assert.ok(e.n.length <= 14 && !e.n.includes('<'));
  assert.ok(e.g <= 1e6);
  assert.deepEqual(e.tw, { forge: 5 });
  assert.equal(e.pt, null);
  assert.ok(Object.values(e.pk).every((v) => v <= 3) && !Object.keys(e.pk).includes('constructor'));
  for (const i of e.eq) for (const v of Object.values(i.s)) assert.ok(v! < 2000, `характеристика ${v}`);
  seeded(8, () => {
    const b = new Game(evil.seed);
    b.load(evil);
    b.addBot();
    b.startGame();
    step(b, 60);
    assert.ok(Number.isFinite([...b.players.values()][0].hp));
  });
  // Точное место от другой версии — продолжаем с контрольной точки
  const s = wire(g.save()!);
  s.live!.v = LIVE_V + 1;
  assert.equal(cleanSave(s)!.live, undefined);
  assert.equal(new Game(s.seed).restore(s), false);
  assert.equal(new Game(s.seed).restore({ ...s, live: { v: LIVE_V, g: { phase: 'battle' } } }), false);
});

test('сохранение: по сети — точки приходят всем, в новой комнате каждый занимает своего героя', () => {
  seeded(6, () => {
    const got: Record<string, Save[]> = { a: [], b: [] };
    const client = (k: string) => ({ send: (m: S2C) => void (m.t === 'save' && got[k].push(m.d)) });
    const r = new Room('AAAA', 4242, { delta: true });
    const a = r.join('Аня', client('a')) as Player;
    const b = r.join('Боря', client('b')) as Player;
    r.game.handle(a.id, { t: 'pick', cls: 'dwarf' });
    r.game.handle(b.id, { t: 'pick', cls: 'summoner' });
    r.game.handle(a.id, { t: 'addBot' });
    for (const p of [a, b]) r.game.handle(p.id, { t: 'ready', v: true });
    r.game.handle(a.id, { t: 'start' });
    r.step();
    a.gold = 500;
    r.game.mobs.clear();
    for (let i = 0; i < 400 && r.game.phase !== 'battle'; i++) r.step();
    r.game.spawnQueue = [];
    r.game.mobs.clear();
    for (let i = 0; i < 5; i++) r.step();
    assert.deepEqual(got.a.map((s) => s.at), ['start', 'done']);
    assert.equal(got.b.length, 2);
    const s = cleanSave(wire(got.b[1]))!;
    // Борис продолжает игру у себя: он хозяин новой комнаты
    const n = new Room('BBBB', s.seed, { delta: true });
    n.game.load(s);
    const b2 = n.join('Боря', client('b'), 'summoner') as Player;
    assert.equal(b2.cls, 'summoner');
    assert.equal(b2.host, true);
    n.game.handle(b2.id, { t: 'difficulty', v: 'hardcore' });
    assert.equal(n.game.difficulty, s.df, 'сложность сохранённой игры не меняется');
    n.game.handle(b2.id, { t: 'pick', cls: 'mage' === s.H[2].c ? 'archer' : 'mage' });
    assert.equal(b2.cls, 'summoner', 'чужого для этой игры класса не взять');
    n.game.handle(b2.id, { t: 'addBot' });
    const a2 = n.join('Аня', client('a')) as Player;
    assert.equal(a2.cls, 'dwarf');
    assert.equal(typeof n.join('Лишний', client('a')), 'string');
    const snap = n.game.snapshot();
    assert.equal(snap.sv?.rd, 1);
    assert.equal(snap.sv?.c.length, 3);
    for (const p of [a2, b2]) n.game.handle(p.id, { t: 'ready', v: true });
    n.game.handle(b2.id, { t: 'start' });
    assert.equal(n.game.phase, 'perk');
    assert.ok(a2.gold >= 500);
    assert.equal(n.game.snapshot().sv, undefined);
  });
});
