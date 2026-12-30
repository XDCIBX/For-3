import type { Hit, Inst } from './bank';
import type { NoteOpt } from './band';

/** Нотная запись: аккорды и мелодии строками, сопровождение — рисунками. Из раздела получается список нот для оркестра. */

export interface Ev {
  /** Доля от начала раздела. */
  b: number;
  i?: Inst;
  hit?: Hit;
  /** Высота (MIDI) или скорость записи для ударных. */
  m: number;
  /** Длительность в долях. */
  d: number;
  v: number;
  o?: NoteOpt;
  /** Звучит, только когда бой горячее этого порога (0..1). */
  h?: number;
}

export interface Chord {
  root: number;
  bass: number;
  pcs: number[];
}

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pcOf = (s: string) => (PC[s[0]] + (s[1] === '#' ? 1 : s[1] === 'b' ? 11 : 0)) % 12;
const QUAL: Record<string, number[]> = {
  '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus4: [0, 5, 7], sus2: [0, 2, 7], add9: [0, 4, 7, 2], m9: [0, 3, 7, 2],
  '6': [0, 4, 7, 9], m6: [0, 3, 7, 9], dim: [0, 3, 6], '5': [0, 7], '7sus4': [0, 5, 7, 10],
};

export function chord(s: string): Chord {
  const m = /^([A-G][#b]?)([a-z0-9]*)(?:\/([A-G][#b]?))?$/.exec(s);
  if (!m || !(m[2] in QUAL)) throw new Error(`аккорд ${s}`);
  const root = pcOf(m[1]);
  return { root, bass: m[3] ? pcOf(m[3]) : root, pcs: QUAL[m[2]].map((x) => (root + x) % 12) };
}

export function midi(s: string): number {
  const m = /^([A-G][#b]?)(-?\d)$/.exec(s);
  if (!m) throw new Error(`нота ${s}`);
  return pcOf(m[1]) + 12 * (Number(m[2]) + 1) + (m[1] === 'Cb' ? 12 : 0) - (m[1] === 'B#' ? 12 : 0);
}

/** Мелодия: «A4:1 D5:1.5 r:.5 | …» — нота и длительность в долях, такты разделены чертой. */
export function melody(src: string, bar: number): { b: number; m: number; d: number }[] {
  const out: { b: number; m: number; d: number }[] = [];
  src.split('|').forEach((part, n) => {
    let b = n * bar;
    for (const tok of part.trim().split(/\s+/)) {
      if (!tok) continue;
      const [p, d] = tok.split(':');
      const dur = Number(d);
      if (!(dur > 0)) throw new Error(`длительность ${tok}`);
      if (p === '-') out[out.length - 1].d += dur; // нота тянется дальше
      else if (p !== 'r') out.push({ b, m: midi(p), d: dur });
      b += dur;
    }
    if (Math.abs(b - (n + 1) * bar) > 0.02) throw new Error(`такт ${n + 1} (${b - n * bar} из ${bar}): ${part}`);
  });
  return out;
}

/** Ступени аккорда вверх от ноты lo; первая — бас аккорда. */
export function stack(c: Chord, lo: number, n = 12): number[] {
  const out: number[] = [];
  let m = lo;
  while (m % 12 !== c.bass) m++;
  out.push(m);
  for (m++; out.length < n; m++) if (c.pcs.includes(m % 12)) out.push(m);
  return out;
}

export interface MelOpt {
  /** Сдвиг на октавы. */
  oct?: number;
  swell?: number;
  dark?: number;
  /** Отрывисто: без связывания нот. */
  apart?: boolean;
  h?: number;
}

export class Section {
  readonly ev: Ev[] = [];
  readonly beats: number;
  private seed: number;

  constructor(
    readonly chords: { b: number; d: number; c: Chord }[],
    readonly bar: number,
    /** Сила в начале и в конце раздела. */
    private dyn: [number, number] = [1, 1],
    seed = 1,
  ) {
    this.beats = chords.reduce((n, c) => Math.max(n, c.b + c.d), 0);
    this.seed = seed * 7919 + 13;
  }

  private rnd() {
    return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
  }
  /** Живые руки: чуть раньше или позже, чуть тише или громче. */
  private add(e: Ev, loose = 0.012) {
    const k = this.dyn[0] + (this.dyn[1] - this.dyn[0]) * Math.min(1, e.b / this.beats);
    e.v *= k * (0.94 + this.rnd() * 0.12);
    if (e.b > 0) e.b += (this.rnd() - 0.4) * loose * 2;
    this.ev.push(e);
  }

  /** Мелодия с дыханием: вершина фразы громче, хвост тише, соседние ноты связаны. */
  mel(i: Inst, src: string, v: number, o: MelOpt = {}): this {
    const ns = melody(src, this.bar);
    const top = Math.max(...ns.map((n) => n.m));
    const low = Math.min(...ns.map((n) => n.m));
    ns.forEach((n, k) => {
      const prev = ns[k - 1];
      const joined = !o.apart && !!prev && Math.abs(prev.b + prev.d - n.b) < 0.02 && prev.m !== n.m;
      const lift = top > low ? (n.m - low) / (top - low) : 0.5;
      const strong = n.b % this.bar < 0.01 ? 1.04 : n.b % 1 < 0.01 ? 1 : 0.93;
      this.add({ b: n.b, i, m: n.m + 12 * (o.oct ?? 0), d: o.apart ? n.d * 0.72 : n.d * 1.02, v: v * strong * (0.88 + 0.14 * lift), o: { legato: joined, swell: n.d >= 1.5 ? (o.swell ?? 1.1) : 1, dark: o.dark }, h: o.h }, 0.014);
    });
    return this;
  }

  /** Тянущиеся аккорды: n голосов в пределах lo..hi, каждый идёт к ближайшей ноте нового аккорда, общие ноты не перехватываются. */
  pad(i: Inst, v: number, lo: number, hi: number, n = 3, o: { dark?: number; h?: number; swell?: number } = {}): this {
    let prev: number[] | null = null;
    const lines: { b: number; d: number; m: number }[][] = Array.from({ length: n }, () => []);
    for (const { b, d, c } of this.chords) {
      const cand: number[] = [];
      for (let m = lo; m <= hi; m++) if (c.pcs.includes(m % 12)) cand.push(m);
      let best: number[] = [];
      let bs = Infinity;
      const pick = (from: number, acc: number[]) => {
        if (acc.length === n) {
          const has = new Set(acc.map((x) => x % 12));
          let s = 0;
          // Терция обязательна, квинта — желательна; тесное расположение без провалов
          if (!has.has(c.pcs[1])) s += 14;
          if (!has.has(c.root)) s += 5;
          s += (n - has.size) * 5;
          for (let k = 1; k < n; k++) {
            const g = acc[k] - acc[k - 1];
            if (g > 9) s += (g - 9) * 2;
            if (g < 3) s += (3 - g) * (acc[k] < 60 ? 7 : 3);
          }
          if (prev) acc.forEach((x, k) => (s += Math.abs(x - prev![k]) * 1.6));
          else s += Math.abs(acc.reduce((q, x) => q + x, 0) / n - (lo + hi) / 2);
          if (s < bs) {
            bs = s;
            best = [...acc];
          }
          return;
        }
        for (let k = from; k < cand.length; k++) {
          acc.push(cand[k]);
          pick(k + 1, acc);
          acc.pop();
        }
      };
      pick(0, []);
      best.forEach((m, k) => {
        const l = lines[k];
        const last = l[l.length - 1];
        if (last && last.m === m && last.b + last.d >= b - 0.01 && last.d < this.bar * 2) last.d += d;
        else l.push({ b, d, m });
      });
      prev = best;
    }
    lines.forEach((l, k) => l.forEach((x) => this.add({ b: x.b, i, m: x.m, d: x.d, v: v * (k === n - 1 ? 1 : 0.92), o: { swell: o.swell ?? 1.12, dark: o.dark }, h: o.h }, 0.02)));
    return this;
  }

  /** Рисунок по ступеням аккорда: «0 2 3 5 . 3»; точка — пауза, «'» после цифры — акцент. step — доля одного знака, len — сколько держится нота. */
  arp(i: Inst, v: number, pat: string, step: number, lo: number, o: { len?: number; h?: number; dark?: number; every?: number } = {}): this {
    const p = pat.trim().split(/\s+/);
    const total = Math.round(this.beats / step);
    for (let k = 0; k < total; k++) {
      const t = p[k % p.length];
      if (t === '.') continue;
      const b = k * step;
      const c = this.at(b);
      const acc = t.endsWith("'");
      const notes = stack(c, lo);
      this.add({ b, i, m: notes[parseInt(t, 10)], d: o.len ?? step * 1.9, v: v * (acc ? 1.22 : b % this.bar < 0.01 ? 1.08 : b % 1 < 0.01 ? 0.98 : 0.86), o: o.dark ? { dark: o.dark } : undefined, h: o.h });
    }
    return this;
  }

  /** Аккорд щипком или ударом по рисунку: «x . x x». */
  strum(i: Inst, v: number, pat: string, step: number, lo: number, n = 3, o: { roll?: number; len?: number; h?: number } = {}): this {
    const p = pat.trim().split(/\s+/);
    const total = Math.round(this.beats / step);
    for (let k = 0; k < total; k++) {
      const t = p[k % p.length];
      if (t === '.') continue;
      const b = k * step;
      const c = this.at(b);
      const notes: number[] = [];
      for (let m = lo; notes.length < n; m++) if (c.pcs.includes(m % 12)) notes.push(m);
      notes.forEach((m, j) => this.add({ b: b + j * (o.roll ?? 0.03), i, m, d: o.len ?? step * 2, v: v * (t === 'X' ? 1.2 : 1) * (1 - j * 0.06), h: o.h }));
    }
    return this;
  }

  /** Бас: рисунок «r . 5 . | …»: r — бас аккорда, 5 — квинта, 8 — октава; число знаков — на такт. */
  low(i: Inst, v: number, pat: string, lo: number, o: { h?: number; swell?: number; hold?: boolean } = {}): this {
    const p = pat.trim().split(/\s+/);
    const step = this.bar / p.length;
    const bars = Math.round(this.beats / this.bar);
    for (let n = 0; n < bars; n++)
      for (let k = 0; k < p.length; k++) {
        const t = p[k];
        if (t === '.' || t === '-') continue;
        let len = 1;
        while (k + len < p.length && p[k + len] === '-') len++;
        const b = n * this.bar + k * step;
        const c = this.at(b);
        // Длинная нота не переживает смену аккорда
        const left = this.until(b) - b;
        let m = lo;
        while (m % 12 !== c.bass) m++;
        // «Пятая» — квинта, а у обращений — ближайший к ней звук аккорда
        if (t === '5') m += [7, 5, 8, 9, 4, 3].find((k) => c.pcs.includes((m + k) % 12)) ?? 0;
        if (t === '8') m += 12;
        this.add({ b, i, m, d: Math.min(len * step * (o.hold === false ? 0.6 : 1), Math.max(step, left)), v: v * (k === 0 ? 1.08 : 0.92), o: { swell: o.swell ?? 1.04 }, h: o.h });
        // Аккорд сменился под длинной нотой — бас переходит вместе с ним
        if (left < len * step - 0.01) {
          const c2 = this.at(b + left + 0.01);
          let m2 = lo;
          while (m2 % 12 !== c2.bass) m2++;
          this.add({ b: b + left, i, m: m2, d: len * step - left, v: v, o: { swell: o.swell ?? 1.04, legato: true }, h: o.h });
        }
      }
    return this;
  }

  /** Ударные: «X . x o» — сильно, обычно, тихо; пробелы не важны, step — доля знака. */
  perc(hit: Hit, v: number, pat: string, step: number, o: { h?: number; from?: number; rate?: number } = {}): this {
    const p = pat.replace(/[\s|]+/g, '');
    const total = Math.round(this.beats / step);
    for (let k = Math.round((o.from ?? 0) / step); k < total; k++) {
      const t = p[k % p.length];
      if (t === '.') continue;
      this.add({ b: k * step, hit, m: (o.rate ?? 1) * (0.985 + this.rnd() * 0.03), d: 0, v: v * (t === 'X' ? 1 : t === 'x' ? 0.68 : 0.4), h: o.h }, 0.008);
    }
    return this;
  }

  /** Один удар или нота в нужную долю. */
  one(what: { hit?: Hit; i?: Inst; m?: number; d?: number; swell?: number }, b: number, v: number): this {
    this.ev.push({ b, hit: what.hit, i: what.i, m: what.m ?? 1, d: what.d ?? 1, v, o: what.swell ? { swell: what.swell } : undefined });
    return this;
  }

  /** Перебор вверх к сильной доле at — «дверь» в новую тему. */
  sweep(i: Inst, at: number, len: number, lo: number, n: number, v: number, c = this.at(at)): this {
    const notes = stack(c, lo, n);
    notes.forEach((m, k) => this.ev.push({ b: at - len + (len * k) / n, i, m, d: 1.6, v: v * (0.55 + (0.45 * k) / n) }));
    return this;
  }

  at(b: number): Chord {
    for (let k = this.chords.length - 1; k >= 0; k--) if (this.chords[k].b <= b + 0.03) return this.chords[k].c;
    return this.chords[0].c;
  }
  private until(b: number): number {
    for (const c of this.chords) if (c.b <= b + 0.03 && c.b + c.d > b + 0.03) return c.b + c.d;
    return this.beats;
  }

  done(): this {
    this.ev.sort((a, b) => a.b - b.b);
    return this;
  }
}

/** Раздел по строке аккордов: «Dm | Bb C | F». */
export function section(chords: string, bar = 4, dyn: [number, number] = [1, 1], seed = 1): Section {
  const list: { b: number; d: number; c: Chord }[] = [];
  chords.split('|').forEach((part, n) => {
    const t = part.trim().split(/\s+/);
    t.forEach((s, k) => list.push({ b: n * bar + (k * bar) / t.length, d: bar / t.length, c: chord(s) }));
  });
  return new Section(list, bar, dyn, seed);
}
