import { BANK, HITS, type Hit, type Inst, type Track, type Zone } from './bank';
import type { Reel } from './library';

/**
 * Оркестр: играет ноты записями живых инструментов (банк собирает tools/sound). Каждый инструмент — своя дорожка:
 * громкость, место в стерео, доля зала. Общий зал один на всех, поэтому темы сливаются, а не сменяют друг друга.
 */

interface Seat {
  /** Громкость. */
  g: number;
  /** Место: −1 слева, 1 справа. */
  p: number;
  /** Сколько звука уходит в зал. */
  r: number;
  /** Атака и затухание после ноты, с. */
  a: number;
  e: number;
}
const SEAT: Record<Inst, Seat> = {
  violins: { g: 0.62, p: -0.35, r: 0.5, a: 0.16, e: 0.55 },
  celli: { g: 0.6, p: 0.3, r: 0.4, a: 0.14, e: 0.5 },
  bass: { g: 0.62, p: 0.18, r: 0.22, a: 0.08, e: 0.35 },
  violin: { g: 0.74, p: -0.12, r: 0.5, a: 0.07, e: 0.4 },
  flute: { g: 0.84, p: 0.12, r: 0.5, a: 0.05, e: 0.32 },
  oboe: { g: 0.8, p: 0.2, r: 0.46, a: 0.05, e: 0.3 },
  clarinet: { g: 0.8, p: -0.18, r: 0.44, a: 0.05, e: 0.3 },
  recorder: { g: 0.92, p: 0.08, r: 0.46, a: 0.04, e: 0.28 },
  horn: { g: 0.62, p: -0.25, r: 0.6, a: 0.08, e: 0.45 },
  trombone: { g: 0.6, p: 0.35, r: 0.5, a: 0.07, e: 0.4 },
  trumpet: { g: 0.48, p: 0.25, r: 0.55, a: 0.05, e: 0.35 },
  harp: { g: 0.58, p: -0.22, r: 0.42, a: 0.001, e: 0.6 },
  pizz: { g: 0.6, p: 0.15, r: 0.36, a: 0.001, e: 0.25 },
  pizzlow: { g: 0.65, p: 0.25, r: 0.32, a: 0.001, e: 0.25 },
  spic: { g: 0.5, p: 0.28, r: 0.34, a: 0.001, e: 0.12 },
  spichi: { g: 0.4, p: -0.32, r: 0.38, a: 0.001, e: 0.12 },
  lute: { g: 0.5, p: -0.15, r: 0.26, a: 0.001, e: 0.3 },
  kalimba: { g: 0.42, p: 0.2, r: 0.42, a: 0.001, e: 0.4 },
  vibes: { g: 0.4, p: 0.25, r: 0.5, a: 0.001, e: 0.8 },
  chime: { g: 0.45, p: -0.28, r: 0.55, a: 0.001, e: 0.8 },
  glock: { g: 0.3, p: 0.34, r: 0.55, a: 0.001, e: 0.6 },
  tremlow: { g: 0.5, p: 0.3, r: 0.45, a: 0.3, e: 0.6 },
  tremhi: { g: 0.42, p: -0.35, r: 0.5, a: 0.3, e: 0.6 },
  glass: { g: 0.4, p: 0, r: 0.6, a: 0.5, e: 1.1 },
  choir: { g: 0.55, p: 0, r: 0.65, a: 0.28, e: 0.8 },
  bells: { g: 0.45, p: -0.2, r: 0.6, a: 0.001, e: 1.2 },
  didge: { g: 0.5, p: 0.1, r: 0.35, a: 0.6, e: 1 },
  timp: { g: 0.75, p: 0.1, r: 0.45, a: 0.001, e: 0.7 },
  timproll: { g: 0.6, p: 0.1, r: 0.45, a: 0.2, e: 0.7 },
};

export interface NoteOpt {
  /** Нота продолжает предыдущую: без нового удара языка или смычка. */
  legato?: boolean;
  /** Нарастание внутри ноты: 1 — ровно, больше — раздувается к середине. */
  swell?: number;
  /** Глуше (Гц) — для далёких и тихих голосов. */
  dark?: number;
}

interface Voice {
  g: GainNode;
  s: AudioBufferSourceNode;
  /** Когда вступает. */
  t: number;
}

/**
 * Состав одной темы: свои дорожки инструментов и общая громкость. При смене темы прежний состав плавно стихает целиком,
 * а новый уже играет — никому не приходится обрывать ноты на полуслове.
 */
export interface Side {
  dry: GainNode;
  wet: GainNode;
  strips: Map<string, GainNode>;
  voices: Set<Voice>;
  off: boolean;
}

const hz = (m: number) => Math.pow(2, m / 12);

export class Band {
  /** Общая громкость музыки. */
  readonly out: GainNode;
  private hall: ConvolverNode;
  private bus: AudioNode;
  private rr = 0;
  /** Кто играет сейчас: ноты уходят этому составу. */
  cur: Side;

  constructor(
    readonly c: BaseAudioContext,
    dest: AudioNode,
    readonly reels: Partial<Record<Track, Reel>> = {},
  ) {
    this.out = c.createGain();
    this.out.connect(dest);
    // Мягкое сжатие склеивает оркестр: тихие ноты слышны, громкие не выпирают
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -15;
    comp.knee.value = 12;
    comp.ratio.value = 2;
    comp.attack.value = 0.03;
    comp.release.value = 0.35;
    // Больше воздуха и меньше гула: на динамиках телефона низ пропадает, а мелодия должна петь
    const low = c.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 150;
    low.gain.value = -2.5;
    const air = c.createBiquadFilter();
    air.type = 'highshelf';
    air.frequency.value = 1700;
    air.gain.value = 3.5;
    low.connect(air).connect(comp).connect(this.out);
    this.bus = low;
    this.hall = c.createConvolver();
    this.hall.normalize = false;
    this.hall.buffer = hallIr(c, 2.7, 0.022, 1);
    // В зал не пускаем самый низ — он гудел бы
    const cut = c.createBiquadFilter();
    cut.type = 'highpass';
    cut.frequency.value = 170;
    this.hallIn = cut;
    cut.connect(this.hall).connect(low);
    this.cur = this.side();
  }
  private hallIn: AudioNode;

  /** Новый состав. */
  side(): Side {
    const dry = this.c.createGain();
    const wet = this.c.createGain();
    dry.connect(this.bus);
    wet.connect(this.hallIn);
    return { dry, wet, strips: new Map(), voices: new Set(), off: false };
  }

  /** Состав плавно стихает с мига t за rel секунд: его хвосты ложатся под новую тему. */
  fade(b: Side, t: number, rel: number) {
    b.off = true;
    for (const g of [b.dry, b.wet]) {
      g.gain.setValueAtTime(1, t);
      g.gain.setTargetAtTime(0, t, rel / 3.5);
    }
    for (const v of b.voices)
      try {
        // Что ещё не вступило — не вступит: ноты отданы вперёд, а такт уже принадлежит новой теме
        if (v.t > t - 0.03) {
          v.g.disconnect();
          v.s.stop();
        } else v.s.stop(t + rel * 1.4);
      } catch {
        /* уже остановлен */
      }
    this.drop(b);
  }
  private drop(b: Side) {
    if (!b.off || b.voices.size) return;
    b.dry.disconnect();
    b.wet.disconnect();
  }

  has(t: Track) {
    return !!this.reels[t];
  }

  private strip(key: string, seat: Pick<Seat, 'g' | 'p' | 'r'>): GainNode {
    const b = this.cur;
    let g = b.strips.get(key);
    if (g) return g;
    const c = this.c;
    g = c.createGain();
    g.gain.value = seat.g;
    const pan = c.createStereoPanner?.();
    if (pan) pan.pan.value = seat.p;
    const tail: AudioNode = pan ? g.connect(pan) : g;
    tail.connect(b.dry);
    const send = c.createGain();
    send.gain.value = seat.r;
    tail.connect(send).connect(b.wet);
    b.strips.set(key, g);
    return g;
  }

  private start(r: Reel, z: Zone, rate: number, t: number, skip: number): AudioBufferSourceNode {
    const s = this.c.createBufferSource();
    const o = z.o + r.off;
    s.buffer = r.b;
    s.playbackRate.value = rate;
    if (z.b) {
      s.loop = true;
      s.loopStart = o + z.a!;
      s.loopEnd = o + z.b;
      s.start(t, o + skip);
    } else s.start(t, o + skip, z.d - skip);
    return s;
  }

  /** Нота: m — высота (MIDI), t — миг начала, d — длительность, v — сила 0..1. */
  note(i: Inst, m: number, t: number, d: number, v: number, o: NoteOpt = {}) {
    const k = BANK[i];
    const buf = this.reels[k.f];
    if (!buf || v <= 0) return;
    let z = k.z[0];
    for (const x of k.z) if (Math.abs(x[0].m - m) < Math.abs(z[0].m - m)) z = x;
    const one = z[this.rr++ % z.length];
    const seat = SEAT[i];
    const c = this.c;
    const rate = hz(m - one.m);
    const loops = !!one.b;
    const g = c.createGain();
    const a = o.legato ? Math.max(0.07, seat.a) : seat.a;
    const p = g.gain;
    p.setValueAtTime(0, t);
    let end: number;
    if (loops) {
      // Тянущийся голос дышит: чуть набирает к трети ноты и отпускает к концу
      const sw = o.swell ?? 1.06;
      const len = Math.max(d, a + 0.04);
      p.linearRampToValueAtTime(v * (sw > 1 ? 0.92 : 1), t + a);
      if (len > 0.5) {
        p.linearRampToValueAtTime(v * sw, t + Math.max(a + 0.05, len * 0.45));
        p.linearRampToValueAtTime(v * 0.9, t + len);
      } else p.setValueAtTime(v, t + len);
      p.setTargetAtTime(0, t + len, seat.e / 3.2);
      end = t + len + seat.e * 1.9;
    } else {
      p.linearRampToValueAtTime(v, t + 0.002);
      const full = one.d / rate;
      const len = Math.min(full, d + seat.e);
      if (len < full) p.setTargetAtTime(0, t + d, seat.e / 3.5);
      end = t + len + (len < full ? seat.e : 0);
    }
    const s = this.start(buf, one, rate, t, o.legato && loops ? 0.09 * rate : 0);
    let head: AudioNode = s;
    if (o.dark) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.dark;
      f.Q.value = 0.3;
      head = s.connect(f);
    }
    head.connect(g).connect(this.strip(i, seat));
    if (loops || end < t + one.d / rate) s.stop(end);
    this.keep({ g, s, t });
  }

  /** Ударные без высоты. rate — чуть выше или ниже. */
  hit(h: Hit, t: number, v: number, rate = 1) {
    const k = HITS[h];
    const buf = this.reels[k.f];
    if (!buf || v <= 0) return;
    const z = k.z[this.rr++ % k.z.length];
    const g = this.c.createGain();
    g.gain.value = v;
    const s = this.start(buf, z, rate, t, 0);
    s.connect(g).connect(this.strip(`hit:${h}`, { g: k.g, p: k.p, r: k.r }));
    this.keep({ g, s, t });
  }

  private keep(v: Voice) {
    const b = this.cur;
    v.s.onended = () => {
      v.g.disconnect();
      b.voices.delete(v);
      this.drop(b);
    };
    b.voices.add(v);
  }

  get active() {
    return this.cur.voices.size;
  }
}

/** Отклик зала: ранние отражения и рассеянный хвост, верх гаснет быстрее низа. len — сколько тянется, с. */
export function hallIr(c: BaseAudioContext, len: number, pre: number, gain: number, bright = 1): AudioBuffer {
  const sr = c.sampleRate;
  const n = Math.floor(sr * (len + pre));
  const ir = c.createBuffer(2, n, sr);
  // Свой генератор: зал одинаков при каждом запуске
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const p0 = Math.floor(pre * sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let y = 0;
    let lo = 0;
    for (let i = p0; i < n; i++) {
      const t = (i - p0) / sr;
      const k = Math.exp((-6.9 * t) / len);
      // Чем дальше в хвост, тем глуше стены
      const cut = Math.min(0.9, (0.62 * Math.exp(-t * 2.1) + 0.1) * bright);
      y += (rnd() - y) * cut;
      lo += (y - lo) * 0.012;
      const build = 1 - Math.exp(-t * 45);
      d[i] = (y - lo * 0.8) * k * build;
    }
    // Ранние отражения: у левого и правого уха — свои
    for (let r = 0; r < 9; r++) {
      const at = p0 + Math.floor((0.004 + r * 0.0085 + (ch ? 0.0031 : 0) + (rnd() + 1) * 0.0022) * sr);
      const a = 0.5 * Math.pow(0.78, r) * (r % 2 ? -1 : 1);
      for (let j = 0; j < 24; j++) d[at + j] += a * Math.exp(-j / 6) * 0.35;
    }
    let e = 0;
    for (let i = 0; i < n; i++) e += d[i] * d[i];
    const g = (gain * 1.0) / Math.sqrt(e);
    for (let i = 0; i < n; i++) d[i] *= g;
  }
  return ir;
}
