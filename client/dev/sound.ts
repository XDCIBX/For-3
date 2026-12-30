/** Проверка звука без колонок: темы, переходы и удары считаются быстрее реального времени и отдаются записью (tools/browser/sound.cjs). */
import { Band } from '../src/audio/band';
import { Conductor, type MusicOpt } from '../src/audio/conductor';
import { tape } from '../src/audio/library';
import { Sfx } from '../src/audio/sfx';
import { THEMES, type MusicKind } from '../src/audio/themes';

const SR = 44100;

/** Партитура смен: [когда, тема, условия]; накал — [когда, сколько]. */
interface Plan {
  len: number;
  set: [number, MusicKind, MusicOpt?][];
  heat?: [number, number][];
  solo?: string[];
}

function pack(b: AudioBuffer): string {
  const l = b.getChannelData(0);
  const r = b.numberOfChannels > 1 ? b.getChannelData(1) : l;
  const o = new Float32Array(b.length * 2);
  for (let i = 0; i < b.length; i++) {
    o[i * 2] = l[i];
    o[i * 2 + 1] = r[i];
  }
  const u = new Uint8Array(o.buffer);
  let s = '';
  for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(s);
}

async function music(p: Plan) {
  const c = new OfflineAudioContext(2, Math.floor(p.len * SR), SR);
  const [core, epic] = await Promise.all([tape('core', c), tape('epic', c)]);
  const band = new Band(c, c.destination, { core: core!, epic: epic! });
  const con = new Conductor(band);
  if (p.solo) {
    const note = band.note.bind(band);
    band.note = (i, ...a) => (p.solo!.includes(i) ? note(i, ...a) : undefined);
    const hit = band.hit.bind(band);
    band.hit = (h, ...a) => (p.solo!.includes(h) ? hit(h, ...a) : undefined);
  }
  let peak = 0;
  for (let t = 0; t < p.len; t += 0.1) {
    for (const [at, k, o] of p.set) if (at >= t && at < t + 0.1) con.set(k, t, o ?? {});
    const h = (p.heat ?? []).filter((x) => x[0] <= t).pop();
    con.heat = h ? h[1] : 0;
    con.tick(t);
    peak = Math.max(peak, band.active);
  }
  const t0 = performance.now();
  const b = await c.startRendering();
  return { wav: pack(b), ms: performance.now() - t0, off: [core!.off, epic!.off], kind: con.kind };
}

/** Все разделы темы подряд: ошибки записи нот всплывают здесь. */
function score() {
  const out: { kind: string; name: string; beats: number; bar: number; bpm: number; ev: unknown[]; chords: unknown[] }[] = [];
  for (const [kind, th] of Object.entries(THEMES)) {
    for (const tier of [0, 1, 2, 3])
      for (const pass of [0, 1, 2]) {
        const m = { pass, tier, final: pass === 1 };
        const list: [string, import('../src/audio/score').Section][] = th.order.map((f, i) => [`${i}/${tier}${pass}`, f(m).done()]);
        if (th.enter) list.push([`in/${tier}${pass}`, th.enter(m, pass === 1).done()]);
        for (const [name, s] of list) out.push({ kind, name, beats: s.beats, bar: s.bar, bpm: th.bpm, ev: s.ev, chords: s.chords });
      }
  }
  return out;
}

/** Слышна ли мелодия: громкость голосов мелодии против всего остального в каждом разделе (как на динамике телефона — без низа). */
async function balance(kinds: MusicKind[], sec = 11) {
  const out: string[] = [];
  for (const kind of kinds) {
    const th = THEMES[kind as Exclude<MusicKind, 'none'>];
    const m = { pass: 0, tier: 1, final: false };
    const list = [...(th.enter ? [th.enter(m, true)] : []), ...th.order.map((f) => f(m))];
    for (const [n, s] of list.entries()) {
      s.done();
      const lvl: number[] = [];
      for (const part of [0, 1]) {
        const c = new OfflineAudioContext(2, sec * SR, SR);
        const hp = c.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 280;
        hp.connect(c.destination);
        const [core, epic] = await Promise.all([tape('core', c), tape('epic', c)]);
        const band = new Band(c, hp, { core: core!, epic: epic! });
        const beat = 60 / th.bpm;
        for (const e of s.ev) {
          const lead = !!e.o && 'legato' in e.o && e.i !== 'bass' && e.i !== 'pizzlow';
          const t = 0.05 + e.b * beat;
          if (lead !== !part || t > sec) continue;
          if (e.hit) band.hit(e.hit, t, e.v, e.m);
          else if (e.i) band.note(e.i, e.m, t, e.d * beat, e.v, e.o);
        }
        const b = await c.startRendering();
        let q = 0;
        for (const d of [b.getChannelData(0), b.getChannelData(1)]) for (let i = 0; i < d.length; i++) q += d[i] * d[i];
        lvl.push(10 * Math.log10(q / b.length / 2 + 1e-12));
      }
      out.push(`${kind} ${th.enter ? (n ? n - 1 : 'in') : n}: мелодия ${lvl[0].toFixed(1)}, остальное ${lvl[1].toFixed(1)}, перевес ${(lvl[0] - lvl[1]).toFixed(1)}`);
    }
  }
  return out;
}

Object.assign(window, {
  __balance: balance,
  __music: music,
  __score: score,
  __ready: true,
});

/** Удары и звуки — той же системой, что в игре. Шаг: [когда, метод, аргументы…]; тема — чтобы звоны ударов попадали в лад. */
interface FxPlan {
  len: number;
  music?: MusicKind;
  place?: import('../src/audio/ambience').Place;
  do: [number, string, ...unknown[]][];
  /** Только звуки, без музыки (она лишь задаёт лад). */
  dry?: boolean;
}
async function fx(p: FxPlan) {
  const c = new OfflineAudioContext(2, Math.floor(p.len * SR), SR);
  await Promise.all([tape('core', c), tape('epic', c), tape('fx', c)]);
  const s = new Sfx();
  s.clock = 0;
  s.prepare(c);
  await new Promise((r) => setTimeout(r, 30));
  if (p.dry) s.setVolume(1, 0);
  if (p.music) s.music(p.music, { round: 6 });
  if (p.place) s.place(p.place);
  for (let t = 0; t < p.len; t = +(t + 0.02).toFixed(2)) {
    s.clock = t;
    for (const [at, m, ...a] of p.do) if (at >= t && at < t + 0.02) (s as unknown as Record<string, (...x: unknown[]) => void>)[m](...a);
    if (Math.round(t * 50) % 3 === 0) s.tick();
  }
  const t0 = performance.now();
  const b = await c.startRendering();
  return { wav: pack(b), ms: performance.now() - t0, off: [], kind: '' };
}
Object.assign(window, { __fx: fx });

/** Живое воспроизведение того же плана: сколько процессора берёт звук (tools/browser/soundcpu.cjs). */
async function live(p: FxPlan) {
  const s = new Sfx();
  s.unlock();
  while (!s.ready) await new Promise((r) => setTimeout(r, 50));
  if (p.dry) s.setVolume(1, 0);
  if (p.music) s.music(p.music, { round: 6 });
  if (p.place) s.place(p.place);
  for (const [at, m, ...a] of p.do) setTimeout(() => (s as unknown as Record<string, (...x: unknown[]) => void>)[m](...a), at * 1000);
  return s.awake;
}
Object.assign(window, { __live: live });
