// Нагрузка сервера на одну комнату (запуск из shared/: npx tsx ../tools/sim/serverbench.ts)
// Полные игры тремя ботами; на каждом тике меряем: симуляцию (update), снимок с разностным кодированием,
// JSON и сжатие (один раз на комнату, словарь — прошлый снимок, как SnapshotPacker в server/src/index.ts).
// Итог — мс процессора на тик комнаты по стадиям игры (без отправки по сокетам — её меряет loadtest.cjs).
// ENDGAME=1 — вместо 25 волн поселение, открытый мир и осады; SKIP=1 — тихие тики не посылать (как комната сервера).
// N=<игр> SEED=<первое зерно>. Math.random подменён — прогоны воспроизводимы, удобно сравнивать «до/после».
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { Game, type Player } from '../../shared/src/sim/game';
import { DT } from '../../shared/src/constants';
import { HERO_CLASSES } from '../../shared/src/types';
import { DeltaEncoder, decodeSnapshot } from '../../shared/src/sim/delta';
import { WireDecoder, WireEncoder } from '../../shared/src/sim/wire';
import type { Snapshot } from '../../shared/src/protocol';

let rs = 1;
// ID предметов берут время — фиксируем часы, иначе снимки отличаются от прогона к прогону
Date.now = () => 1_800_000_000_000;
Math.random = () => ((rs = (Math.imul(rs, 1103515245) + 12345) >>> 0) / 4294967296);

const N = +(process.env.N ?? 6);
const SEED = +(process.env.SEED ?? 100);
const NOZIP = process.env.NOZIP === '1';
// DELTA=0 — старый формат (полные снимки), для сравнения; CHECK=1 — проверять, что клиент восстанавливает снимок точно
const DELTA = process.env.DELTA !== '0';
const CHECK = process.env.CHECK === '1';
// SKIP=1 — сколько подряд «тихих» снимков можно не посылать
const SKIP = +(process.env.SKIP ?? 0);
let skipped = 0;
let mismatches = 0;
type Acc = { ticks: number; upd: number; snap: number; json: number; zip: number; bytes: number; zbytes: number; mobs: number; bin: number; wbytes: number; sent: number };
const blank = (): Acc => ({ ticks: 0, upd: 0, snap: 0, json: 0, zip: 0, bytes: 0, zbytes: 0, mobs: 0, bin: 0, wbytes: 0, sent: 0 });
const stages: Record<string, Acc> = {};
const stageOf = (g: Game) => (g.phase === 'world' ? 'открытый мир' : g.phase.startsWith('siege') ? 'осада' : g.phase === 'town' ? 'поселение' : g.phase === 'tavern' || g.phase === 'lobby' ? 'таверна' : g.phase.startsWith('duel') ? 'дуэль' : g.round >= 25 ? 'дракон' : g.round >= 21 ? 'логово 21–24' : g.round >= 11 ? 'остров 11–20' : 'остров 1–10');
const now = () => Number(process.hrtime.bigint()) / 1e6;
const hash = createHash('sha1');
let wins = 0;
/** Координаты, перезарядки и сроки клиент продолжает сам — в пределах цены округления; остальное точно. */
function compare(who: string, gotS: Snapshot, wantS: Snapshot, tick: number, all = false) {
  const got = gotS as unknown as Record<string, unknown[]>, want = wantS as unknown as Record<string, unknown[]>;
  const off = (note: string, a: unknown, b: unknown) => { if (mismatches++ < 5) console.log('РАСХОЖДЕНИЕ', who, note, 'тик', tick, JSON.stringify(a)?.slice(0, 300), '\n   ожидалось', JSON.stringify(b)?.slice(0, 300)); };
  const norm = (v: unknown): unknown => (typeof v === 'number' ? Math.round(v * 100) / 100 : Array.isArray(v) ? v.map(norm) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort().map(([k, x]) => [k, norm(x)])) : v);
  for (const k of ['P', 'M', 'S', 'R', 'Z']) {
    if (got[k].length !== want[k].length) { off(k, got[k].length, want[k].length); continue; }
    want[k].forEach((e, i) => {
      const a = got[k][i] as Record<string, unknown>, b = e as Record<string, unknown>;
      const bad = Object.keys(b).find((f) => {
        if (f === 'r' && k !== 'Z') return Math.abs((a.r as number) - (b.r as number)) > 0.0262;
        const x = [a[f]].flat(), y = [b[f]].flat();
        if (typeof y[0] === 'number') return x.length !== y.length || y.some((v, j) => Math.abs((x[j] as number) - (v as number)) > (['x', 'z', 'l', 't', 'rs', 'cd'].includes(f) ? 0.0102 : 0));
        return JSON.stringify(norm(a[f])) !== JSON.stringify(norm(b[f]));
      });
      if (bad) off(`${k}.${bad}`, a, b);
    });
  }
  if (!all) return;
  // Прочие поля и события
  if (JSON.stringify(norm(got.E)) !== JSON.stringify(norm(want.E))) off('события', got.E, want.E);
  for (const k of Object.keys(want)) {
    if (['P', 'M', 'S', 'R', 'Z', 'E', 'full'].includes(k)) continue;
    if (k === 'tmr' ? Math.abs((got.tmr as unknown as number) - (want.tmr as unknown as number)) > 0.0102 : JSON.stringify(norm(got[k])) !== JSON.stringify(norm(want[k]))) off(k, got[k], want[k]);
  }
}
(async () => {
for (let gi = 0; gi < N; gi++) {
  rs = SEED + gi * 7919;
  const g = new Game(SEED + gi);
  for (let i = 0; i < 3; i++) {
    const p = g.addBot() as Player;
    p.cls = HERO_CLASSES[(gi + i * 3) % HERO_CLASSES.length];
  }
  if (process.env.ENDGAME === '1') g.testEndgame = true;
  g.startGame();
  const enc = new DeltaEncoder();
  const wenc = new WireEncoder();
  const wdec = new WireDecoder();
  let client: Snapshot | null = null;
  let prevText: Buffer | null = null;
  let t = 0;
  while (g.phase !== 'gameover' && t < 3600) {
    const a = stages[stageOf(g)] ??= blank();
    let t0 = now();
    g.update(DT);
    let t1 = now();
    a.upd += t1 - t0;
    const s = g.snapshot();
    // Хэш — по полному снимку: оптимизация сети не должна менять саму игру
    const sim = JSON.stringify(s);
    hash.update(sim);
    t0 = now();
    const wire = DELTA ? enc.encode(s) : s;
    t1 = now();
    a.snap += t1 - t0;
    const js = DELTA ? JSON.stringify(wire) : sim;
    t0 = now();
    a.json += t0 - t1;
    t1 = t0;
    if (CHECK) {
      client = decodeSnapshot(JSON.parse(js), client);
      compare('дельта', client, JSON.parse(sim), g.tick);
    }
    t0 = now();
    if (SKIP && skipped < SKIP && wenc.quiet(s)) { skipped++; a.bin += now() - t0; a.ticks++; a.mobs += g.mobs.size; t += DT; continue; }
    skipped = 0;
    a.sent++;
    const bin = wenc.encode(s);
    t1 = now();
    a.bin += t1 - t0;
    a.wbytes += bin.length;
    if (CHECK) {
      const got = wdec.decode(bin);
      if (!got) throw new Error('клиент ничего не понял');
      compare('двоичный', got, JSON.parse(sim), g.tick, true);
    }
    t1 = now();
    let zb = 0;
    if (!NOZIP) {
      const text = Buffer.from(js);
      const dict = prevText && !wire.full && prevText.length <= 32768 ? prevText : null;
      zb = (dict ? zlib.deflateRawSync(text, { level: 6, dictionary: dict }) : zlib.deflateRawSync(text, { level: 6 })).length + 1;
      prevText = text;
    }
    t0 = now();
    a.zip += t0 - t1;
    a.bytes += js.length;
    a.zbytes += zb;
    a.ticks++;
    a.mobs += g.mobs.size;
    t += DT;
  }
  if (g.result?.win) wins++;
}
const tot = blank();
console.log('стадия            тиков   мобов  update  snapshot  JSON   сжатие    итого мс/тик   КБ/с на игрока | двоичный: мс/тик, КБ/с, байт на снимок');
for (const [k, a] of Object.entries(stages)) {
  for (const f of Object.keys(tot) as (keyof Acc)[]) tot[f] += a[f];
  const per = (x: number) => (x / a.ticks).toFixed(3).padStart(7);
  console.log(`${k.padEnd(16)} ${String(a.ticks).padStart(6)} ${(a.mobs / a.ticks).toFixed(0).padStart(6)} ${per(a.upd)} ${per(a.snap)}  ${per(a.json)} ${per(a.zip)}    ${per(a.upd + a.snap + a.json + a.zip)}       ${((a.zbytes / a.ticks) * 20 / 1024).toFixed(1)}  | ${per(a.bin)} ${((a.wbytes / a.ticks) * 20 / 1024).toFixed(2)} ${(a.wbytes / a.sent).toFixed(0)} снимков/с ${((a.sent / a.ticks) * 20).toFixed(1)}`);
}
const ms = (tot.upd + tot.snap + tot.json + tot.zip) / tot.ticks;
console.log(`всего: ${ms.toFixed(3)} мс/тик в среднем → одно ядро ≈ ${Math.floor(50 / ms)} комнат (${Math.floor(50 / ms) * 3} игроков) при 100 % загрузке; побед ${wins}/${N}`);
if (CHECK) console.log('расхождений при восстановлении:', mismatches);
console.log('хэш всех снимков:', hash.digest('hex').slice(0, 16));
})();
