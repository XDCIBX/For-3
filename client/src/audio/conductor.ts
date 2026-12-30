import type { Band, Side } from './band';
import type { Section } from './score';
import { THEMES, type Mood, type MusicKind, type Theme } from './themes';

/**
 * Дирижёр: ведёт темы и переводит одну в другую. Смена никогда не рвёт музыку: новая тема ждёт сильной доли, перед ней
 * звучит её затакт (арфа, дробь литавр), прежние голоса гаснут в общем зале, темп перетекает за вступление. Тема помнит,
 * где её оставили: следующая волна продолжает музыку, а не начинает её сначала.
 */

/** Насколько вперёд отдаём ноты звуковой системе, с: с запасом на долгий кадр при сборке сцены. */
const AHEAD = 0.85;
/** Самая ранняя смена темы, с: ноты прежней, отданные дальше этого мига, состав снимает сам (`Band.fade`). */
const TURN = 0.46;

interface Play {
  kind: Exclude<MusicKind, 'none'>;
  th: Theme;
  sec: Section;
  /** Раздел-вступление. */
  intro: boolean;
  /** Начало раздела и следующая нота. */
  t0: number;
  k: number;
  /** Темп раздела: в начале и в конце (вступление плавно меняет темп). */
  from: number;
  to: number;
}

export interface MusicOpt {
  round?: number;
  final?: boolean;
  /** После победы: вступление — торжественное. */
  win?: boolean;
}

export class Conductor {
  kind: MusicKind = 'none';
  private play: Play | null = null;
  private next: { kind: MusicKind; at: number; opt: MusicOpt; led: boolean } | null = null;
  /** Состав новой темы, уже сыгравший затакт. */
  private coming: Side | null = null;
  /** Место в каждой теме: номер раздела и круга. */
  private memo = new Map<MusicKind, { n: number; pass: number }>();
  private opt: MusicOpt = {};
  /** Накал боя 0..1. */
  heat = 0;

  constructor(private band: Band) {}

  private mood(kind: MusicKind): Mood {
    const r = this.opt.round ?? 1;
    return { pass: this.memo.get(kind)?.pass ?? 0, tier: Math.max(0, Math.min(3, Math.floor((r - 1) / 5))), final: !!this.opt.final };
  }

  /** Сменить тему. now — время звуковой системы. */
  set(kind: MusicKind, now: number, opt: MusicOpt = {}) {
    const goal = this.next?.kind ?? this.kind;
    if (goal === kind) {
      if (this.next) this.next.opt = opt;
      else this.opt = opt;
      return;
    }
    if (this.next && this.kind === kind) {
      // Передумали до смены — остаёмся в прежней
      if (!this.next.led) this.next = null;
      else this.next = { kind, at: this.next.at, opt, led: true };
      return;
    }
    this.next = { kind, at: this.play ? this.gate(now) : now + 0.12, opt, led: false };
  }

  /** Ближайшая удобная граница: такт, иначе полтакта, иначе доля. */
  private gate(now: number): number {
    const p = this.play!;
    const bar = p.th.bar;
    const lim = now + TURN;
    const find = (step: number, far: number) => {
      for (let b = 0; b <= p.sec.beats + bar; b += step) {
        const t = this.time(p, b);
        if (t >= lim) return t <= now + far ? t : 0;
      }
      return 0;
    };
    return find(bar, 1.7) || find(bar / 2, 1.6) || find(1, 1.6) || lim;
  }

  /** Миг доли b раздела: темп внутри вступления меняется линейно. */
  private time(p: Play, b: number): number {
    const B = p.sec.beats;
    if (p.from === p.to || b <= 0) return p.t0 + (b * 60) / p.from;
    const x = Math.min(b, B);
    // Средний темп до доли x — по середине отрезка (для плавной смены этого достаточно)
    const mid = p.from + ((p.to - p.from) * x) / (2 * B);
    return p.t0 + (x * 60) / mid + (b > B ? ((b - B) * 60) / p.to : 0);
  }

  /** Отдать звуковой системе ноты до now + запас. */
  tick(now: number, ahead = AHEAD) {
    const until = now + ahead;
    if (this.next) {
      const n = this.next;
      const th = n.kind === 'none' ? null : THEMES[n.kind];
      // Затакт новой темы звучит поверх конца прежней
      if (th?.pickup && !n.led) {
        const beat = 60 / th.bpm;
        const lead = th.pickup.lead * beat;
        if (n.at - lead <= until) {
          n.led = true;
          const s = th.pickup.make();
          const old = this.band.cur;
          this.band.cur = this.coming = this.band.side();
          for (const e of s.ev) {
            const t = n.at - lead + e.b * beat;
            if (t >= now + 0.03) this.sound(e, t, beat, 1);
          }
          this.band.cur = old;
        }
      }
      if (n.at <= until) {
        this.run(n.at);
        this.band.fade(this.band.cur, n.at, this.play ? 1.6 : 0.3);
        this.band.cur = this.coming ?? this.band.side();
        this.coming = null;
        this.swap(n.kind, n.at, n.opt);
        this.next = null;
      }
    }
    this.run(until);
  }

  private swap(kind: MusicKind, at: number, opt: MusicOpt) {
    const was = this.play;
    this.kind = kind;
    this.opt = opt;
    if (kind === 'none') {
      this.play = null;
      return;
    }
    const th = THEMES[kind];
    const m = this.mood(kind);
    const from = was ? was.to : th.bpm;
    // Слишком далёкий темп не тянем: переход на резину хуже честной смены
    const near = Math.max(from, th.bpm) / Math.min(from, th.bpm) < 1.32;
    if (th.enter) this.play = { kind, th, sec: th.enter(m, !!opt.win).done(), intro: true, t0: at, k: 0, from: near ? from : th.bpm, to: th.bpm };
    else this.play = this.section(kind, th, at);
  }

  private section(kind: Exclude<MusicKind, 'none'>, th: Theme, at: number): Play {
    const mem = this.memo.get(kind) ?? { n: 0, pass: 0 };
    if (mem.n >= th.order.length) {
      mem.n = 0;
      mem.pass++;
    }
    this.memo.set(kind, mem);
    const sec = th.order[mem.n](this.mood(kind)).done();
    mem.n++;
    return { kind, th, sec, intro: false, t0: at, k: 0, from: th.bpm, to: th.bpm };
  }

  private run(until: number) {
    for (;;) {
      const p = this.play;
      if (!p) return;
      const ev = p.sec.ev;
      while (p.k < ev.length) {
        const t = this.time(p, ev[p.k].b);
        if (t >= until) return;
        this.sound(ev[p.k++], t, 60 / p.to, 1);
      }
      const end = this.time(p, p.sec.beats);
      if (end >= until) return;
      this.play = this.section(p.kind, p.th, end);
    }
  }

  private sound(e: Section['ev'][number], t: number, beat: number, k: number) {
    if (e.h !== undefined) {
      const x = (this.heat - e.h) / 0.18;
      if (x <= 0) return;
      k *= Math.min(1, x);
    }
    if (e.hit) this.band.hit(e.hit, t, e.v * k, e.m);
    else if (e.i) this.band.note(e.i, e.m, t, e.d * beat, e.v * k, e.o);
  }

  /** Вкладка спала: не догоняем пропущенные ноты, продолжаем с этого места. */
  skip(now: number) {
    const p = this.play;
    if (!p) return;
    const ev = p.sec.ev;
    const t = p.k < ev.length ? this.time(p, ev[p.k].b) : this.time(p, p.sec.beats);
    if (t < now - 0.25) p.t0 += now + 0.1 - t;
    if (this.next && this.next.at < now) this.next.at = now + 0.1;
  }

  /** Ноты, которые сейчас созвучны музыке: их берут звоны ударов. chordOnly — только ступени звучащего аккорда. */
  tones(now: number, chordOnly = false): number[] {
    const p = this.play;
    if (!p) return THEMES.title.scale;
    if (!chordOnly) return p.th.scale;
    const beats = ((now - p.t0) * p.to) / 60;
    return p.sec.at(Math.max(0, Math.min(p.sec.beats - 0.1, beats))).pcs;
  }
}
