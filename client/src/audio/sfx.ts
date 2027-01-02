import type { ComboId, HeroClass, MobKind, PathId } from '@game/shared';
import { PUSH, type BodyMat, type HitKind } from '../render/hitmap';
import { Ambience, type Place } from './ambience';
import { Band, hallIr } from './band';
import { BANK, type Inst } from './bank';
import { Conductor, type MusicOpt } from './conductor';
import { FX, type Fx } from './fxbank';
import { tape, type Reel } from './library';
import { THEMES, type MusicKind } from './themes';

export type { MusicKind } from './themes';

/**
 * Весь звук игры. Музыка — оркестр из записей (band.ts) под управлением дирижёра (conductor.ts); звуки — короткие записи
 * (fxbank.ts), у частых по несколько вариантов. Поверх удара героя звучит тихая нота его инструмента — всегда в тональности музыки.
 */

/** Чем звучит вспышка превращения у каждого пути: что, громкость, высота, задержка. */
const RITE_SOUND: Record<PathId, [Fx, number, number, number][]> = {
  paladin: [['holy', 0.95, 1, 0], ['boom', 0.4, 0.8, 0]],
  berserker: [['shout', 0.8, 0.85, 0], ['ignite', 0.8, 0.8, 0]],
  frost: [['frost', 0.95, 0.9, 0], ['shatter', 0.45, 1.1, 0.12]],
  pyro: [['ignite', 0.95, 0.85, 0], ['boom', 0.55, 0.9, 0]],
  hawkeye: [['beam', 0.7, 1.15, 0], ['bow', 0.7, 0.8, 0.05]],
  tempest: [['thunder', 0.9, 1, 0], ['zap', 0.55, 1, 0.14]],
  voidlord: [['dark', 0.95, 0.75, 0], ['boom', 0.45, 0.6, 0]],
  avenger: [['dark', 0.6, 1.1, 0], ['swingbig', 0.8, 0.9, 0], ['steel', 0.4, 1.1, 0.08]],
  wildcaller: [['howl', 0.75, 1.1, 0], ['ghost', 0.7, 1, 0]],
  grove: [['creak', 0.9, 0.9, 0], ['holy', 0.5, 1.2, 0.05]],
  alpha: [['howl', 0.95, 0.95, 0], ['holy', 0.35, 1.3, 0.1]],
  bloodfang: [['roar', 0.75, 1.15, 0], ['growl', 0.7, 0.9, 0.1]],
  gunner: [['gunbig', 0.7, 0.9, 0], ['turret', 0.7, 1, 0.12], ['boom', 0.4, 1.1, 0.16]],
  mountain: [['quake', 0.9, 0.9, 0], ['rubble', 0.6, 1, 0.1], ['ignite', 0.5, 0.75, 0.05]],
  magnate: [['purse', 1, 0.9, 0], ['holy', 0.6, 1.1, 0], ['coin', 0.7, 0.9, 0.12], ['coin', 0.6, 1.1, 0.24]],
  fairmaster: [['cheer', 0.8, 1, 0], ['boom', 0.45, 1.3, 0], ['purse', 0.5, 1.2, 0.12], ['boom', 0.35, 1.5, 0.3]],
  midnight: [['dark', 0.7, 1.25, 0], ['holy', 0.5, 0.8, 0], ['steel', 0.5, 1.2, 0.1], ['steel', 0.35, 1.4, 0.22]],
  puppeteer: [['ghost', 0.8, 0.8, 0], ['growl', 0.6, 1.1, 0.08], ['ignite', 0.45, 1.1, 0]],
  lifespring: [['healwave', 1, 0.9, 0], ['splash', 1, 0.75, 0], ['holy', 0.45, 1.15, 0.06]],
  catalyst: [['flask', 0.9, 0.9, 0], ['boom', 0.5, 1.2, 0], ['boil', 0.9, 1, 0.08], ['flask', 0.6, 1.15, 0.16]],
};

/** Где звучит: громкость 0..1 по расстоянию и сторона −1..1. */
export interface Spot {
  v: number;
  p: number;
}
type At = number | Spot;
const spot = (a: At): Spot => (typeof a === 'number' ? { v: a, p: 0 } : a);

interface Play {
  v?: number;
  /** Сторона. */
  p?: number;
  /** Скорость: выше 1 — тоньше и короче. */
  r?: number;
  /** Когда, с. */
  t?: number;
  /** Доля зала. */
  s?: number;
  /** Не чаще, чем раз в столько мс. */
  gap?: number;
  /** Свой удар: в свалке его слышно лучше остального. */
  own?: boolean;
  /** Который вариант (иначе — случайный, но не тот же, что в прошлый раз). */
  n?: number;
  /** Долгий звук (огонь горит): столько секунд, плавно вступая и стихая. */
  len?: number;
}

/** Инструмент героя для тихой ноты поверх удара: свой тембр, октава, громкость и длина. */
const TONE: Record<HeroClass, { i: Inst; lo: number; v: number; len: number }> = {
  warrior: { i: 'chime', lo: 57, v: 0.13, len: 0.7 },
  mage: { i: 'glock', lo: 74, v: 0.1, len: 0.8 },
  archer: { i: 'harp', lo: 62, v: 0.2, len: 0.8 },
  hunter: { i: 'kalimba', lo: 62, v: 0.17, len: 0.6 },
  summoner: { i: 'vibes', lo: 62, v: 0.13, len: 1.1 },
  werewolf: { i: 'spic', lo: 38, v: 0.3, len: 0.4 },
  dwarf: { i: 'lute', lo: 50, v: 0.24, len: 0.5 },
  trader: { i: 'pizz', lo: 57, v: 0.3, len: 0.45 },
  umbra: { i: 'kalimba', lo: 74, v: 0.13, len: 0.5 },
  alchemist: { i: 'vibes', lo: 69, v: 0.12, len: 0.9 },
};

const LIVE = 26;
/** Темы, под которые дерутся: музыка тише, чтобы удары и умения были слышны. */
const LOUD = new Set<MusicKind>(['battle', 'boss', 'duel', 'lair', 'dragon', 'siege', 'world']);

export class Sfx {
  /** Громкость звуков и музыки: 0 — выключено. */
  private vol = 1;
  private mvol = 1;
  private get enabled() {
    return this.vol > 0;
  }
  private get musicOn() {
    return this.mvol > 0;
  }
  private ctx: BaseAudioContext | null = null;
  private bus!: GainNode;
  private room!: GainNode;
  private band: Band | null = null;
  private con: Conductor | null = null;
  private musicGain!: GainNode;
  private duckGain!: GainNode;
  private fx: Reel | null = null;
  private core: Reel | null = null;
  private amb: Ambience | null = null;
  private last = new Map<string, number>();
  private prev = new Map<Fx, number>();
  /** Когда кончатся звучащие сейчас: больше LIVE сразу не играем. */
  private ends: number[] = [];
  /** Сколько всего звучит прямо сейчас: в свалке каждый новый звук чуть тише. */
  private busy = 0;
  private busyT = 0;
  private worn = new Map<Fx, { k: number; t: number }>();
  private heat = 0;
  private heatT = 0;
  private climb = 0;
  private climbT = -9;
  private want: { kind: MusicKind; opt: MusicOpt } = { kind: 'none', opt: {} };
  private scene: Place = 'none';
  /** Для проверок без колонок: «сейчас» задаёт страница. */
  clock: number | null = null;

  private get now() {
    return this.clock ?? this.ctx?.currentTime ?? 0;
  }

  // ------------------------------------------------------------------ запуск

  /** Завести звуковую систему: до первого касания браузер держит её спящей, но записи уже грузятся. */
  prepare(ctx?: BaseAudioContext) {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      const c = (this.ctx = ctx ?? new AC({ latencyHint: 'interactive' }));
      const out = c.createDynamicsCompressor(); // предохранитель: громкая свалка не хрипит
      out.threshold.value = -9;
      out.knee.value = 8;
      out.ratio.value = 9;
      out.attack.value = 0.003;
      out.release.value = 0.18;
      out.connect(c.destination);
      this.bus = c.createGain();
      this.bus.gain.value = this.vol ** 1.6;
      this.bus.connect(out);
      this.room = c.createGain();
      const conv = c.createConvolver();
      conv.normalize = false;
      conv.buffer = hallIr(c, 1.1, 0.012, 0.8);
      const cut = c.createBiquadFilter();
      cut.type = 'highpass';
      cut.frequency.value = 220;
      this.room.connect(cut).connect(conv).connect(this.bus);
      this.musicGain = c.createGain();
      this.musicGain.gain.value = 0;
      this.duckGain = c.createGain();
      this.dim = c.createBiquadFilter();
      this.dim.type = 'lowpass';
      this.dim.frequency.value = 18000;
      this.duckGain.connect(this.dim).connect(this.musicGain).connect(out);
      this.amb = new Ambience(c, this.bus);
      void tape('fx', c).then((r) => {
        this.fx = r;
        this.amb!.reel = r;
        this.amb!.place(this.scene, this.now);
      });
      void tape('core', c).then((r) => {
        this.core = r;
        this.band = new Band(c, this.duckGain, { core: r });
        this.con = new Conductor(this.band);
        this.follow();
      });
      this.applyMusic();
      if (!ctx) window.setInterval(() => this.tick(), 60);
    } catch {
      this.ctx = null;
    }
  }

  /** Касание или клавиша: звук можно включать. */
  unlock() {
    this.prepare();
    this.power();
  }

  /** Звук уже слышен (браузер разрешил)? */
  get awake() {
    return this.ctx?.state === 'running';
  }
  /** Музыка загружена и готова играть? */
  get ready() {
    return !!this.con;
  }

  /** Свёрнутая игра или выключенный звук — звуковая система спит, заряд не тратится. */
  private hidden = false;
  private power() {
    const c = this.ctx as AudioContext | null;
    if (!c?.resume) return;
    if (this.hidden || !(this.enabled || this.musicOn)) {
      if (c.state === 'running') void c.suspend();
    } else if (c.state !== 'running' && c.state !== 'closed') void c.resume().catch(() => undefined);
  }
  /** Система усыпляла звук сама (звонок, другое приложение) — после возвращения просыпаемся. */
  setHidden(v: boolean) {
    this.hidden = v;
    this.power();
  }
  /** Громкость из настроек. Слух воспринимает её не прямо: половина ползунка — примерно вдвое тише на слух. */
  setVolume(sound: number, music: number) {
    const live = this.vol !== sound || this.mvol !== music;
    this.vol = sound;
    this.mvol = music;
    if (!this.ctx || !live) return;
    this.bus.gain.setTargetAtTime(sound ** 1.6, this.now, 0.03);
    this.quick = true;
    this.applyMusic();
    this.power();
  }
  /** Пробный звук к ползунку громкости. */
  sample() {
    this.play('coin', { v: 0.6, gap: 0 });
  }
  /** Пауза: музыка отступает и звучит словно из соседней комнаты. */
  private muffled = false;
  muffle(on: boolean) {
    if (this.muffled === on) return;
    this.muffled = on;
    this.applyMusic();
  }
  private applyMusic() {
    if (!this.ctx) return;
    const lvl = (LOUD.has(this.want.kind) ? 0.68 : 0.88) * this.mvol ** 1.6;
    // Громкость и пауза — сразу, сменить сцену — плавно, вместе с переходом музыки
    const slow = !this.quick && this.muffled === this.wasMuffled;
    this.quick = false;
    this.wasMuffled = this.muffled;
    this.musicGain.gain.setTargetAtTime(lvl * (this.muffled ? 0.55 : 1), this.now, slow ? 0.8 : 0.08);
    this.dim.frequency.setTargetAtTime(this.muffled ? 750 : 18000, this.now, 0.15);
  }
  private dim!: BiquadFilterNode;
  private quick = true;
  private wasMuffled = false;

  // ------------------------------------------------------------------ музыка

  /** Сменить тему: переход случится на ближайшей сильной доле. */
  music(kind: MusicKind, opt: MusicOpt = {}) {
    this.want = { kind, opt };
    this.applyMusic();
    this.follow();
  }
  private follow() {
    const { kind, opt } = this.want;
    // «Грозные» инструменты догружаются заранее — задолго до логова
    if (this.ctx && this.band && !this.band.has('epic') && (kind === 'battle' || kind === 'world' || (kind !== 'none' && THEMES[kind].needs)))
      void tape('epic', this.ctx).then((r) => this.band && (this.band.reels.epic = r));
    if (this.con) this.con.set(kind, this.now, opt);
  }
  tick() {
    const c = this.ctx;
    if (!c || (this.clock === null && c.state !== 'running')) return;
    const t = this.now;
    this.cool(t);
    this.amb?.tick(t);
    if (!this.con || !this.musicOn) return;
    this.con.heat = this.heat;
    this.con.skip(t);
    this.con.tick(t);
  }

  /** Накал боя: растёт от ударов, спадает за несколько секунд. */
  private cool(t: number) {
    const dt = Math.max(0, Math.min(1, t - this.heatT));
    this.heatT = t;
    this.heat *= Math.exp(-dt / 5);
  }
  private warm(k: number) {
    this.heat = Math.min(1, this.heat + k);
  }

  /** Музыка на миг уступает место большому удару. */
  private duck(k: number, len = 0.5) {
    if (!this.ctx) return;
    const g = this.duckGain.gain;
    const t = this.now;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(1 - k, t, 0.02);
    g.setTargetAtTime(1, t + len, 0.35);
  }

  /** Место действия: шум прибоя, гул пещеры, огонь в таверне, трибуны. */
  place(p: Place) {
    this.scene = p;
    this.amb?.place(p, this.now);
  }

  // ------------------------------------------------------------------ сыграть звук

  play(name: Fx, o: Play = {}): boolean {
    const c = this.ctx;
    if (!c || !this.enabled || !this.fx || (this.clock === null && c.state !== 'running')) return false;
    let v = o.v ?? 1;
    if (v < 0.03) return false;
    const now = this.now;
    const gap = (o.gap ?? 45) / 1000;
    if (gap && now - (this.last.get(name) ?? -9) < gap) return false;
    this.last.set(name, now);
    this.busy *= Math.exp(-(now - this.busyT) * 2.4);
    this.busyT = now;
    // Одно и то же раз за разом приедается: каждый повтор тише, через пару секунд звук снова в полный голос
    const w = this.worn.get(name) ?? { k: 0, t: now };
    w.k *= Math.exp(-(now - w.t) / 1.7);
    w.t = now;
    this.worn.set(name, w);
    v /= (1 + w.k * (o.own ? 0.05 : 0.22)) * (1 + this.busy * (o.own ? 0.08 : 0.3));
    w.k++;
    if (v < 0.03) return false;
    this.ends = this.ends.filter((t) => t > now);
    if (this.ends.length >= LIVE || (this.ends.length > LIVE * 0.6 && v < 0.3)) return false;
    v *= 0.92 + Math.random() * 0.16;
    this.busy += v;
    const list = FX[name];
    let n = o.n ?? Math.floor(Math.random() * list.length);
    if (o.n === undefined && list.length > 1 && n === this.prev.get(name)) n = (n + 1) % list.length;
    this.prev.set(name, n);
    const z = list[n % list.length];
    const s = c.createBufferSource();
    s.buffer = this.fx.b;
    s.playbackRate.value = (o.r ?? 1) * (0.97 + Math.random() * 0.06);
    const g = c.createGain();
    g.gain.value = v;
    let tail: AudioNode = s;
    // Далёкое — глуше
    if (v < 0.45) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 900 + 11000 * v;
      tail = tail.connect(f);
    }
    tail = tail.connect(g);
    if (o.p && c.createStereoPanner) {
      const pan = c.createStereoPanner();
      pan.pan.value = Math.max(-0.8, Math.min(0.8, o.p));
      tail = tail.connect(pan);
    }
    tail.connect(this.bus);
    let wet: GainNode | null = null;
    const send = (o.s ?? 0.16) * (this.scene === 'lair' ? 1.7 : 1);
    if (send > 0.02) {
      wet = c.createGain();
      wet.gain.value = send;
      tail.connect(wet).connect(this.room);
    }
    const d = Math.min(z.d, o.len ?? z.d);
    if (o.len) {
      const at = now + (o.t ?? 0);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(v, at + 0.3);
      g.gain.setValueAtTime(v, at + d * 0.65);
      g.gain.linearRampToValueAtTime(0, at + d);
    }
    this.ends.push(now + (o.t ?? 0) + d);
    s.onended = () => {
      tail.disconnect();
      wet?.disconnect();
    };
    s.start(now + (o.t ?? 0), z.o + this.fx.off, d);
    return true;
  }

  /** Нота инструмента из оркестра: m — высота. */
  private ping(i: Inst, m: number, v: number, t = 0, len = 0.8, p = 0) {
    const c = this.ctx;
    if (!c || !this.core || !this.enabled || (this.clock === null && c.state !== 'running') || v < 0.01) return;
    let z = BANK[i].z[0];
    for (const x of BANK[i].z) if (Math.abs(x[0].m - m) < Math.abs(z[0].m - m)) z = x;
    const one = z[Math.floor(Math.random() * z.length)];
    const s = c.createBufferSource();
    const g = c.createGain();
    const at = this.now + t;
    s.buffer = this.core.b;
    s.playbackRate.value = Math.pow(2, (m - one.m) / 12);
    g.gain.setValueAtTime(v, at);
    g.gain.setTargetAtTime(0, at + len * 0.4, len * 0.25);
    let tail: AudioNode = s.connect(g);
    if (p && c.createStereoPanner) {
      const pan = c.createStereoPanner();
      pan.pan.value = p * 0.7;
      tail = tail.connect(pan);
    }
    tail.connect(this.bus);
    const wet = c.createGain();
    wet.gain.value = 0.45;
    tail.connect(wet).connect(this.room);
    s.onended = () => (tail.disconnect(), wet.disconnect());
    s.start(at, one.o + this.core.off, Math.min(one.d, len * 1.6));
  }

  /** Ступень k лада, в котором сейчас играет музыка, не ниже lo. */
  private degree(k: number, lo: number): number {
    const pcs = this.con?.tones(this.now) ?? THEMES.title.scale;
    const set = new Set(pcs);
    let m = lo;
    while (!set.has(m % 12)) m++;
    for (let n = 0; n < k; ) if (set.has(++m % 12)) n++;
    return m;
  }
  /** Короткий узор нот из лада: ступени, шаг по времени. */
  private motif(i: Inst, steps: number[], lo: number, v: number, dt: number, len = 0.9, t = 0) {
    steps.forEach((k, n) => this.ping(i, this.degree(k, lo), v, t + n * dt, len));
  }

  // ------------------------------------------------------------------ удары

  /**
   * Удар героя. У каждого свой голос: воин — кожа щита и тёплая сталь, маг — хлопок воздуха и стеклянная пыль, лучник — «тук» стрелы,
   * вороний клинок — два взмаха пера, призыватель — выдох духа, оборотень — росчерк когтей, гном — круглое «пум», алхимик — «блюм» густого зелья.
   * Серия ударов поднимается по ладу музыки ступень за ступенью.
   */
  strike(cls: HeroClass, hit: HitKind, body: BodyMat, crit: boolean, mine: boolean, basic: boolean, at: At, heavy = false) {
    const { v: d, p } = spot(at);
    if (d <= 0.03) return;
    this.warm(mine ? 0.05 : 0.02);
    // Умения бьют по многим сразу — их удары мягче: главный звук у самого умения
    const v = d * (mine ? 0.85 : 0.34) * (basic ? 1 : 0.5);
    const gap = mine ? 60 : 130;
    const own = mine && basic;
    const r = heavy ? 0.84 : 1;
    let name: Fx;
    let steel = 0;
    switch (cls) {
      case 'warrior':
        name = hit === 'blunt' ? 'warblunt' : hit === 'pierce' ? 'warpierce' : 'warblade';
        break;
      case 'mage':
        name = 'magehit';
        steel = hit === 'blade' ? 0.8 : 0;
        break;
      case 'archer':
        name = 'archerhit';
        break;
      case 'hunter':
        name = 'ravenhit';
        break;
      case 'summoner':
        name = 'spirithit';
        break;
      case 'werewolf':
        name = hit === 'blunt' ? 'wolffist' : 'wolfclaw';
        steel = hit === 'blade' ? 0.7 : 0;
        break;
      case 'trader':
        name = 'pursehit';
        steel = hit === 'pierce' ? 0.6 : 0;
        break;
      case 'umbra':
        name = 'shadowhit';
        steel = hit === 'pierce' ? 0.35 : 0.15;
        break;
      case 'alchemist':
        name = 'potionhit';
        break;
      default:
        name = 'dwarfhit';
        steel = hit === 'pierce' ? 0.9 : 0;
    }
    if (!this.play(name, { v, p, r, gap, own, s: 0.12 })) return;
    if (steel) this.play('steel', { v: v * steel, p, gap, own });
    if (body !== 'armor' || Math.random() < 0.6) {
      const on: Fx = { flesh: 'flesh', fur: 'flesh', bone: 'bone', slime: 'slime', fire: 'fire', scale: 'metal', armor: 'metal', wood: 'wood' }[body] as Fx;
      this.play(on, { v: v * 0.8, p, r, gap: 70, own, t: 0.012 });
    }
    if (mine) {
      const t = this.now;
      this.climb = t - this.climbT > 1.7 ? 0 : this.climb + 1;
      this.climbT = t;
      const k = this.climb < 6 ? this.climb : 3 + Math.floor(Math.random() * 4);
      const n = TONE[cls];
      if (basic || crit) this.ping(n.i, this.degree(k, n.lo), n.v * d * (crit ? 1.5 : 1), 0.012, n.len, p);
    }
    if (crit) this.play('crit', { v: d * (mine ? 0.75 : 0.3), p, gap: 130, s: 0.25 });
  }

  /** Увернулся: лёгкий шорох воздуха мимо уха. */
  dodge(mine: boolean, at: At) {
    const { v, p } = spot(at);
    this.play('swinglight', { v: v * (mine ? 0.6 : 0.2), p, r: 1.45, gap: 160, s: 0.1 });
  }

  /** Удар без героя: мобы, башни, войска. */
  hit(at: At = 0.4) {
    const { v, p } = spot(at);
    this.warm(0.01);
    this.play('flesh', { v: v * 0.8, p, gap: 80 });
  }
  /** Вскрик моба. */
  yelp(kind: MobKind, at: At) {
    const { v: d, p } = spot(at);
    const v = d * 0.75;
    if (v < 0.12) return;
    // Великаны рычат редко: их бьют без передышки, и рык слился бы в гул
    const big = PUSH[kind] < 0.3 && kind !== 'egg';
    if (!this.free(big ? `yelp-${kind}` : 'yelp', big ? 1500 : 260)) return;
    const say = (n: Fx, r = 1, k = 1) => this.play(n, { v: v * k, p, r, gap: 0 });
    if (kind === 'goblin' || kind === 'bandit') say('goblin', kind === 'bandit' ? 0.62 : 1);
    else if (kind === 'skeleton' || kind === 'necro') say('bones');
    else if (kind === 'slime' || kind === 'ember') say('slimev', kind === 'ember' ? 0.8 : 1);
    else if (kind === 'direwolf' || kind === 'boar') say('beast', kind === 'boar' ? 0.8 : 1.15);
    else if (kind === 'spider' || kind === 'spiderling' || kind === 'egg') say('spider', kind === 'spider' ? 0.7 : 1.2);
    else if (kind === 'drake' || kind === 'spitter') say('drake', kind === 'spitter' ? 0.8 : 1);
    else if (kind === 'dragon') say('growl', 0.62, 1.1);
    else if (kind === 'treant') say('creak', 0.8);
    else if (kind === 'orc') say('orc');
    else if (kind === 'ogre' || kind === 'troll') say('orc', 0.72, 1.2);
    else say('metal', 0.8);
  }

  /** Замах или выстрел обычной атаки. */
  attack(cls: HeroClass, weapon: string, hit: HitKind, mine: boolean, at: At) {
    const { v: d, p } = spot(at);
    const v = d * (mine ? 0.8 : 0.32);
    const go = (n: Fx, r = 1, k = 1, t = 0) => this.play(n, { v: v * k, p, r, t, gap: 60, s: 0.1 });
    switch (cls) {
      case 'warrior':
        go(hit === 'blunt' ? 'swingbig' : 'swing', weapon === 'axe' ? 0.85 : weapon === 'spear' ? 1.2 : 1);
        break;
      case 'mage':
        if (hit === 'blade') go('swing', 1.15);
        go('bolt', weapon === 'orb' ? 0.8 : weapon === 'wand' ? 1.15 : 1);
        break;
      case 'archer':
        go(weapon === 'crossbow' || weapon === 'repeater' ? 'crossbow' : 'bow', weapon === 'repeater' ? 1.25 : weapon === 'recurve' ? 1.1 : 1);
        if (weapon === 'harpbow') this.ping('harp', this.degree(4, 62), 0.16 * v);
        break;
      case 'hunter':
        go('swinglight', weapon === 'warblades' ? 0.8 : 1);
        break;
      case 'summoner':
        go('spirit', weapon === 'drum' ? 0.7 : 1);
        if (weapon === 'bell') this.ping('chime', this.degree(3, 69), 0.07 * v);
        if (weapon === 'drum') go('flesh', 1.1, 0.8);
        break;
      case 'werewolf':
        go(hit === 'blunt' ? 'swing' : 'swinglight', 0.85);
        break;
      case 'trader':
        go(weapon === 'cane' ? 'swinglight' : weapon === 'purse' ? 'swing' : 'swingbig', weapon === 'cane' ? 0.9 : weapon === 'purse' ? 0.85 : 1.1);
        // Костяшки счётов, чаши безмена
        if (weapon === 'abacus') for (let k = 0; k < 3; k++) this.play('click', { v: v * (0.75 - k * 0.15), p, r: 0.85 + k * 0.1, t: 0.05 + k * 0.045, gap: 0, s: 0.05 });
        if (weapon === 'steelyard') go('steel', 1.35, 0.3, 0.03);
        break;
      case 'umbra':
        // Парные клинки: два лёгких росчерка подряд
        go('swinglight', weapon === 'kukris' ? 0.95 : 1.15, 0.8);
        this.play('swinglight', { v: v * 0.6, p: p + 0.15, r: weapon === 'kukris' ? 1.1 : 1.35, t: 0.06, gap: 0, s: 0.1 });
        if (weapon === 'shards') this.ping('glock', this.degree(5, 81), 0.035 * v);
        break;
      case 'alchemist':
        // Взмах посудиной, внутри плеснуло; у распылителя — «пшш», у ступки — пестик
        if (weapon === 'atomizer') go('gust', 1.5, 0.7);
        else go('swinglight', weapon === 'mortar' ? 0.75 : 0.95, 0.75);
        go('bubble', 1.25, 1, 0.03);
        if (weapon === 'mortar') go('wood', 1.3, 0.4);
        if (weapon === 'retort') this.ping('glock', this.degree(4, 76), 0.035 * v);
        break;
      default:
        if (weapon === 'harpoon') go('crossbow', 0.75, 1.1);
        else go(weapon === 'handcannon' ? 'gunbig' : 'gun', weapon === 'multigun' ? 1.18 : weapon === 'runerifle' ? 1.08 : 1);
        if (weapon === 'runerifle') this.ping('glock', this.degree(2, 74), 0.05 * v);
    }
  }

  /** Умение героя (кроме обычной атаки и умения пути). */
  skill(id: string, mine: boolean, at: At) {
    const { v: d, p } = spot(at);
    const v = d * (mine ? 1 : 0.45);
    this.warm(0.08);
    const go = (n: Fx, k = 1, r = 1, t = 0, s = 0.2) => this.play(n, { v: v * k, p, r, t, s, gap: 30 });
    switch (id) {
      case 'charge':
        go('dash');
        go('steel', 0.7, 0.8, 0.05);
        break;
      case 'whirl':
        for (let k = 0; k < 4; k++) this.play('swingbig', { v: v * (0.9 - k * 0.12), p: p + (k % 2 ? 0.35 : -0.35), r: 1 + k * 0.05, t: k * 0.17, gap: 0 });
        break;
      case 'warcry':
        go('shout');
        this.motif('chime', [0, 2, 4], 57, 0.12 * v, 0.07);
        break;
      case 'fireball':
        go('ignite', 0.9);
        go('swing', 0.6, 0.9, 0.04);
        break;
      case 'nova':
        this.motif('glock', [7, 5, 4, 2, 0], 74, 0.07 * v, 0.045);
        break;
      case 'meteor':
        go('rise', 0.9, 0.8);
        break;
      case 'multishot':
        for (let k = 0; k < 3; k++) this.play('bow', { v: v * (0.8 - k * 0.15), p: p + (k - 1) * 0.3, r: 1 + k * 0.07, t: k * 0.035, gap: 0 });
        break;
      case 'roll':
        go('dash', 0.8, 1.25);
        break;
      case 'rain':
        for (let k = 0; k < 3; k++) this.play('bow', { v: v * 0.6, p: p + (k - 1) * 0.3, r: 0.9 + k * 0.08, t: k * 0.07, gap: 0 });
        go('gust', 0.8, 1.2, 0.15);
        this.motif('harp', [0, 2, 4, 6, 8], 62, 0.14 * v, 0.05);
        break;
      case 'shadowdash':
        go('dark', 0.7, 1.35);
        go('dash', 0.6, 1.3, 0.05);
        break;
      case 'glaive':
        go('swinglight', 0.9);
        go('swinglight', 0.7, 0.85, 0.11);
        go('steel', 0.6, 1.2, 0.03);
        break;
      case 'demon':
        go('dark', 1);
        for (let k = 0; k < 3; k++) this.play('swingbig', { v: v * (0.55 - k * 0.1), p, r: 0.8 + k * 0.08, t: 0.28 + k * 0.16, gap: 0 });
        break;
      case 'wolves':
        go('ghost', 0.8);
        go('howl', 0.6, 1.2, 0.12, 0.4);
        break;
      case 'golem':
        go('quake', 0.7);
        go('rubble', 1, 1, 0.06);
        go('creak', 0.7, 0.7, 0.2);
        break;
      case 'totem':
        go('wood', 1.1, 0.8);
        go('ghost', 0.7, 1.1, 0.05);
        this.motif('kalimba', [0, 3, 5], 62, 0.13 * v, 0.09);
        break;
      case 'pounce':
        go('growl', 0.8, 1.2);
        go('dash', 0.7, 1, 0.05);
        break;
      case 'howl':
        go('howl', 0.7, 1, 0, 0.45);
        break;
      case 'beast':
        go('roar', 0.75, 1.2, 0, 0.3);
        break;
      case 'bomb':
        go('swing', 0.8, 0.8);
        go('click', 0.7);
        break;
      case 'turret':
        go('turret');
        break;
      case 'quake':
        go('steel', 0.6, 0.7);
        break;
      case 'belly':
        go('dash', 0.8, 0.8);
        go('belly', 0.8, 1.15, 0.02);
        go('coins', 0.4, 1.1, 0.06);
        break;
      case 'chest':
        go('wood', 1.1, 0.7);
        go('creak', 0.9, 1.25, 0.06);
        go('coins', 0.55, 1, 0.14);
        this.motif('vibes', [0, 4, 7], 65, 0.12 * v, 0.07, 1, 0.14);
        break;
      case 'weight':
        // Свист падающей гири: сама она грохнет в миг касания
        go('fall', 0.6, 0.85);
        go('swingbig', 0.6, 0.7, 0.1);
        break;
      case 'blink':
        // Нырнул в тень: вдох темноты, вынырнет — клинок
        go('dark', 0.45, 1.6);
        go('dash', 0.5, 1.5, 0.02);
        break;
      case 'smoke':
        go('poof', 1.5, 0.6);
        go('gust', 0.8, 0.8, 0.04);
        this.motif('kalimba', [7, 4, 2], 62, 0.12 * v, 0.11, 1);
        break;
      case 'threads':
        for (let k = 0; k < 4; k++) this.play('swinglight', { v: v * (0.75 - k * 0.1), p: p + (k % 2 ? 0.45 : -0.45), r: 0.95 + k * 0.07, t: k * 0.04, gap: 0 });
        go('steel', 0.45, 1.3, 0.03);
        // Нити натянулись и щёлкнули: ножи летят обратно
        go('strings', 1, 1, 0.5, 0.3);
        break;
      case 'phial':
        // Склянка ушла в полёт: лопнет и запоёт она сама, когда долетит
        go('swinglight', 0.9, 0.9);
        go('bubble', 1, 1.1, 0.06);
        this.motif('vibes', [0, 2, 4], 65, 0.11 * v, 0.08, 1);
        break;
      case 'vitriol':
        go('swinglight', 0.75, 1);
        go('bubble', 0.7, 1.2, 0.05);
        break;
      case 'panacea':
        // Взболтала, пробка вылетела — и пошёл пар
        for (let k = 0; k < 3; k++) this.play('bubble', { v: v * (0.7 + k * 0.1), p, r: 0.85 + k * 0.12, t: k * 0.07, gap: 0 });
        go('boil', 1, 0.8, 0.05);
        break;
      default:
        go('swing');
    }
  }

  /** Умение пути (пятое). */
  pathCast(id: PathId, at: At) {
    const { v, p } = spot(at);
    this.warm(0.2);
    this.duck(0.3 * v, 0.7);
    const go = (n: Fx, k = 1, r = 1, t = 0, s = 0.28) => this.play(n, { v: v * k, p, r, t, s, gap: 0 });
    switch (id) {
      case 'paladin':
        go('holy');
        go('bell', 0.8, 1, 0.1);
        break;
      case 'berserker':
        go('shout', 0.9, 0.85);
        go('roar', 0.6, 1.1, 0.1);
        break;
      case 'frost':
        go('frost');
        go('gust', 1, 1.1, 0.05);
        this.motif('glock', [8, 6, 5, 3, 1, 0], 74, 0.08 * v, 0.06);
        break;
      case 'pyro':
        go('ignite', 1.1, 0.85);
        go('boom', 0.9, 0.9, 0.22);
        break;
      case 'hawkeye':
        go('bow', 1.2, 0.85);
        go('rise', 0.6, 1.4);
        this.motif('harp', [0, 2, 4, 5, 7, 9], 57, 0.18 * v, 0.04, 1.2);
        break;
      case 'tempest':
        go('thunder', 0.8);
        go('zap', 1);
        go('gust', 0.9, 1.1, 0.1);
        break;
      case 'voidlord':
        go('dark', 1.2, 0.72);
        go('ghost', 0.8, 0.7, 0.1);
        break;
      case 'avenger':
        go('dark', 0.8);
        for (let k = 0; k < 5; k++) this.play('swinglight', { v: v * (0.8 - k * 0.08), p: p + (k % 2 ? 0.4 : -0.4), r: 0.9 + k * 0.06, t: 0.2 + k * 0.075, gap: 0 });
        break;
      case 'wildcaller':
        go('howl', 0.9, 0.9, 0, 0.5);
        go('howl', 0.5, 1.12, 0.25, 0.5);
        go('ghost', 0.7, 0.8);
        break;
      case 'grove':
        go('creak', 1, 0.75);
        go('crack', 0.8, 0.8, 0.14);
        go('rise', 0.7, 0.9, 0.05);
        this.motif('kalimba', [0, 2, 4, 5, 7], 57, 0.15 * v, 0.09);
        break;
      case 'alpha':
        go('howl', 1, 0.86, 0, 0.5);
        go('growl', 0.9, 0.9, 0.1);
        break;
      case 'bloodfang':
        go('growl', 1.1, 0.8);
        go('quake', 0.4, 1.3, 0.12);
        go('quake', 0.35, 1.3, 0.42);
        break;
      case 'gunner':
        for (let k = 0; k < 4; k++) this.play('gun', { v: v * 0.85, p: p + (k % 2 ? 0.25 : -0.25), r: 0.95 + k * 0.04, t: k * 0.09, gap: 0 });
        break;
      case 'mountain':
        go('quake', 1.1, 0.85);
        go('rubble', 1, 0.8, 0.1);
        go('steel', 0.8, 0.6, 0.04);
        break;
      case 'magnate':
        go('coins', 1.3, 0.8);
        go('coins', 1, 1, 0.22);
        go('quake', 0.5, 1.25);
        this.motif('vibes', [0, 2, 4, 7, 9], 57, 0.15 * v, 0.07, 1.2);
        break;
      case 'fairmaster':
        go('cheer', 0.7, 1.05);
        go('gust', 0.7, 1.2);
        go('firework', 0.9, 1, 0.25);
        // Наигрыш балаганной шарманки
        this.motif('recorder', [0, 4, 7, 4, 9, 7, 11], 69, 0.13 * v, 0.11, 0.5);
        this.motif('pizz', [0, 7, 4, 7], 50, 0.2 * v, 0.2, 0.5);
        break;
      case 'midnight':
        // Ночь спускается, часы пошли
        go('dark', 0.9, 0.8);
        go('bell', 1, 0.7, 0.12, 0.5);
        this.motif('kalimba', [0, 4, 7, 11, 9, 7, 4, 2], 62, 0.13 * v, 0.2, 1);
        break;
      case 'puppeteer':
        go('strings', 0.9, 0.75);
        go('ghost', 0.7, 0.75, 0.05);
        go('catcry', 1, 1, 0.16, 0.35);
        this.motif('pizz', [0, 3, 7, 6], 50, 0.2 * v, 0.14, 0.5);
        break;
      case 'lifespring':
        // Посудина бьёт о землю — и из-под неё поднимается вода
        go('quake', 0.5, 1.3);
        go('rise', 0.9, 0.85, 0.08);
        go('splash', 1.2, 0.7, 0.45);
        go('healwave', 1, 0.9, 0.45);
        this.motif('harp', [0, 2, 4, 7, 9, 11, 14], 57, 0.17 * v, 0.07, 1.4, 0.3);
        break;
      case 'catalyst':
        go('boil', 1);
        for (let k = 0; k < 5; k++) this.play('swinglight', { v: v * 0.6, p: p + (k - 2) * 0.18, r: 0.9 + k * 0.07, t: 0.04 + k * 0.045, gap: 0 });
        this.motif('kalimba', [0, 1, 2, 3, 4], 62, 0.14 * v, 0.05, 0.5);
        break;
    }
  }

  // ------------------------------------------------------------------ события боя

  /** Связка двух героев: звук стихии и яркий взлёт нот. */
  combo(k: ComboId, at: At) {
    const { v, p } = spot(at);
    this.warm(0.1);
    const go = (n: Fx, a = 1, r = 1, t = 0) => this.play(n, { v: v * a, p, r, t, gap: 60, s: 0.3 });
    if (k === 'shatter') go('shatter');
    else if (k === 'steam') (go('fire', 1, 0.8), go('gust', 0.8, 1.3));
    else if (k === 'wildfire') (go('ignite', 0.9), go('boom', 0.5, 1.2, 0.1));
    else if (k === 'arc') go('zap');
    else if (k === 'hunt') (go('growl', 0.7, 1.3), go('bow', 0.8, 1, 0.05));
    if (this.free('combo-tune', 400)) this.motif('vibes', [2, 4, 7], 69, 0.16 * v, 0.07, 1);
  }
  private free(key: string, ms: number): boolean {
    const t = this.now;
    if (t - (this.last.get(key) ?? -9) < ms / 1000) return false;
    this.last.set(key, t);
    return true;
  }

  /** Подъём павшего. */
  raise() {
    this.play('holy', { v: 0.8, s: 0.4 });
    this.motif('harp', [0, 2, 4, 5, 7, 9], 57, 0.2, 0.06, 1.4);
  }

  /** Взрывы, зоны, снаряды и умения мобов: имя эффекта — как в симуляции; n — какой по счёту удар (час полуночи, прыжок кошки). */
  fxEvent(k: string, at: At, n = 1) {
    const { v, p } = spot(at);
    if (v < 0.04) return;
    const go = (n: Fx, a = 1, r = 1, t = 0, s = 0.2) => this.play(n, { v: v * a, p, r, t, s, gap: 55 });
    switch (k) {
      case 'explode':
        go('boom', 0.9);
        break;
      case 'meteor':
        go('boombig');
        this.duck(0.4 * v);
        break;
      case 'nova':
        go('frost');
        break;
      case 'warcry':
      case 'hwind':
        go('shout', 0.9);
        break;
      case 'gslam':
      case 'pland':
      case 'plandbig':
      case 'hcatch':
        go('quake', 0.75, 1.15);
        break;
      case 'quake':
      case 'slam':
        go('quake', 1, 0.9);
        go('rubble', 0.7, 1, 0.08);
        break;
      case 'hthrow':
      case 'hturn':
        go('swingbig', 1.1, 0.85);
        break;
      case 'bossspawn':
        go('quake', 0.75, 0.75);
        go('roar', 0.55, 0.9, 0.1, 0.4);
        this.duck(0.35 * v, 0.8);
        break;
      case 'droar':
        go('dragon', 0.8, 1, 0, 0.4);
        this.duck(0.45 * v, 1.6);
        break;
      case 'breath':
        go('ignite', 1.1, 0.7);
        go('growl', 0.8, 0.7);
        break;
      case 'gatefall':
      case 'collapse':
        go('crack', 1, 0.75);
        go('boombig', 0.8, 1, 0.08);
        go('rubble', 1.1, 0.8, 0.25);
        break;
      case 'howl':
      case 'wildhunt':
        go('howl', 0.45, 1.05, 0, 0.5);
        break;
      case 'volcano':
        go('boombig', 0.8);
        break;
      case 'phoenix':
        go('ignite', 0.9);
        go('rise', 0.8, 1.2);
        // Дорога огня потрескивает, пока горит
        this.play('embers', { v: v * 0.8, p, t: 0.2, len: 5.2, gap: 0 });
        break;
      case 'bloodstorm':
        go('growl', 0.8);
        break;
      case 'barrage':
        go('gunbig', 0.8);
        break;
      case 'hammer':
        go('steel', 1, 0.7);
        break;
      case 'rocketpop':
      case 'rocketfall':
      case 'bomblet':
        go('boom', 0.7, 1.15);
        break;
      case 'arrowpop':
        go('boom', 0.35, 1.35);
        break;
      case 'dlob':
        go('ignite', 0.8, 0.75);
        break;
      case 'webburn':
        go('fire', 1, 0.9);
        break;
      case 'tpulse':
        go('spirit', 0.35, 0.8);
        break;
      case 'lavapop':
        go('ignite', 0.8, 0.8);
        go('bubble', 1, 0.7);
        break;
      case 'wolfburst':
      case 'shade':
      case 'echo':
        go('ghost', 0.8, k === 'echo' ? 1.2 : 1);
        break;
      case 'brand':
        go('fire', 1.1);
        break;
      case 'zap':
        if (this.free('arc', 160)) go('zap', 0.6, 1.1);
        break;
      case 'titan':
        go('quake', 0.9, 0.8);
        go('shout', 0.6, 0.8);
        break;
      case 'spikering':
        go('quake', 0.6, 1.2);
        go('crack', 0.5, 0.9);
        break;
      case 'magnet':
      case 'gravity':
        go('dark', 0.9, 0.85);
        break;
      case 'trapsnap':
        go('crossbow', 1.1, 0.7);
        go('steel', 0.8, 1.1);
        break;
      case 'moonray':
        if (this.free('beam', 900)) go('beam', 0.6);
        break;
      case 'lash':
        // Корни древа: свист замаха и удар по земле — в миг касания (0,3 с, как в игре)
        go('swingbig', 0.8, 0.75, 0.04);
        go('crack', 0.8, 0.85, 0.3);
        break;
      case 'rootgrip':
        go('creak', 0.9, 1.1);
        break;
      case 'judge':
        go('holy', 0.7);
        go('boom', 0.6, 0.9, 0.05);
        break;
      case 'phoenixend':
        go('ignite', 1);
        go('fall', 0.8, 1.1);
        break;
      case 'riftend':
        go('dark', 1, 0.8);
        go('boom', 0.6, 0.8, 0.35);
        break;
      case 'dawnshot':
      case 'dawnland':
        go('beam', 0.7, 1.15);
        if (k === 'dawnland') go('quake', 0.9);
        break;
      case 'duskland':
        go('dark', 0.8);
        go('quake', 0.9, 0.9, 0.05);
        break;
      case 'massacre':
        for (let n = 0; n < 3; n++) this.play('swingbig', { v: v * 0.8, p, r: 1 + n * 0.08, t: n * 0.09, gap: 0 });
        break;
      case 'lavalob':
        go('bubble', 1.1, 0.6);
        go('ignite', 0.6, 0.9);
        break;
      case 'webshot':
      case 'webbed':
        go('web', 1, k === 'webbed' ? 0.8 : 1);
        break;
      case 'egg':
        go('slime', 1.1, 0.7);
        break;
      case 'hatch':
        go('slime', 1);
        go('spider', 1, 1.2, 0.05);
        break;
      case 'spiderland':
        go('quake', 0.9);
        go('spider', 1.2, 0.6, 0.05);
        break;
      case 'mist':
        go('ghost', 0.9, 0.75, 0, 0.5);
        break;
      case 'bones':
      case 'raisedead':
        go('rattle', 1.1, k === 'raisedead' ? 0.8 : 1);
        if (k === 'raisedead') go('ghost', 0.8, 0.7);
        break;
      case 'arise':
        go('rattle', 0.9, 1.1);
        go('rise', 0.5, 0.7);
        break;
      case 'ritebreak':
        go('shatter', 0.8);
        go('fall', 0.8);
        break;
      case 'lance':
        go('dash', 1, 0.85);
        go('steel', 0.8, 0.9, 0.06);
        break;
      case 'crescents':
        go('swingbig', 1);
        go('swingbig', 0.8, 1.15, 0.14);
        break;
      case 'oath':
        go('bell', 0.9, 0.8);
        go('shout', 0.5, 0.75);
        break;
      case 'twindown':
        go('steel', 1, 0.6);
        go('quake', 0.6, 1.1, 0.12);
        break;
      case 'purse3':
        // Каждый третий удар купца: мошна рвётся монетами
        go('coins', 0.55, 1.05, 0.1);
        break;
      case 'pie':
        this.motif('vibes', [0, 2, 4], 62, 0.1 * v, 0.08, 1);
        break;
      case 'chestpop':
        go('crack', 0.8, 1.15);
        go('boom', 0.6, 1.1);
        go('coins', 1.1, 1, 0.05);
        break;
      case 'weight':
        go('iron', 1);
        go('quake', 0.7, 1, 0.01);
        go('coins', 0.45, 0.85, 0.12);
        this.duck(0.25 * v, 0.5);
        break;
      case 'weightlet':
        go('iron', 0.5, 1.5);
        go('quake', 0.35, 1.3);
        break;
      case 'gild':
        if (this.free('gild', 180)) go('coin', 0.9, 1.1);
        break;
      case 'slipout':
        go('swinglight', 0.7, 1.2);
        go('steel', 0.4, 1.35, 0.03);
        break;
      case 'smoke':
        go('poof', 1, 0.5);
        break;
      case 'giftpop':
        go('firework', 0.9, 0.8);
        go('poof', 1, 0.7, 0.03);
        break;
      case 'hourblade':
        // Бой часов: ход — и клинок сверху; с каждым часом чуть выше, каждый третий — с тихим колоколом
        go('tick', 0.9, 0.86 + n * 0.022);
        go('steel', 0.35, 1.15 + n * 0.025, 0.1);
        if (n % 3 === 0) go('bell', 0.16 + n * 0.012, 1, 0.02, 0.45);
        // После двенадцатого — затишье: свет стекается к луне
        if (n === 12) go('rise', 0.55, 1.1, 0.14, 0.4);
        break;
      case 'midnight':
        // Полночь: двенадцатый удар
        go('bell', 1.2, 0.5, 0, 0.5);
        go('boom', 0.8, 0.7);
        go('dark', 0.8, 0.9, 0.05);
        this.duck(0.35 * v, 0.7);
        break;
      case 'catleap':
        // Рука дёрнула нити — кошка взлетела
        go('strings', 0.5, 0.95 + n * 0.12);
        go('growl', 0.6, 1.5);
        go('gust', 0.6, 1.2, 0.04);
        break;
      case 'catland':
        go('quake', 0.65, 1.25);
        for (let c = 0; c < 3; c++) this.play('swingbig', { v: v * (0.7 - c * 0.14), p: p + (c - 1) * 0.25, r: 1.15 + c * 0.1, t: 0.02 + c * 0.05, gap: 0 });
        this.duck(0.2 * v, 0.4);
        break;
      case 'goldcrash':
        go('boom', 0.9, 0.9);
        go('coins', 1.4, 0.85, 0.03);
        go('coins', 1, 1.1, 0.25);
        this.duck(0.3 * v, 0.6);
        break;
      case 'fair':
        go('firework', 0.8, 0.9);
        go('firework', 0.6, 1.1, 0.16);
        break;
      case 'firework':
        // Ракета долетает за 0,3 с
        go('firework', 0.55, 1, 0.3);
        break;
      case 'globpop':
        if (this.free('globpop', 110)) go('splash', 0.55, 1.15);
        break;
      case 'vitapop':
        go('splash', 0.7, 1);
        go('healwave', 0.45, 1.3, 0.02);
        break;
      case 'phial':
        go('flask', 0.9, 1.05);
        go('splash', 0.8, 0.95, 0.02);
        go('healwave', 1, 1, 0.03);
        this.motif('vibes', [0, 2, 4, 7], 65, 0.14 * v, 0.07, 1.3, 0.05);
        break;
      case 'vitriol':
        go('flask', 1, 0.85);
        go('boom', 0.5, 1.2);
        go('boil', 1, 0.85, 0.04);
        break;
      case 'panacea':
        go('splash', 0.7, 0.8);
        go('healwave', 1.2, 0.85);
        go('holy', 0.45, 1.1, 0.05);
        go('gust', 0.9, 0.8);
        this.motif('harp', [0, 2, 4, 7, 9, 11], 57, 0.18 * v, 0.06, 1.4);
        break;
      case 'springwave':
        go('splash', 0.7, 0.75);
        this.motif('vibes', [0, 4], 62, 0.08 * v, 0.1, 1);
        break;
      case 'reaction': {
        // Пять склянок: огонь, лёд, молния, кислота — и большой взрыв
        go('flask', 0.8, 0.9 + n * 0.05);
        const [k1, a, r] = ([['ignite', 0.9, 1.1], ['frost', 0.9, 1.1], ['zap', 0.9, 1], ['boil', 1.1, 1], ['boombig', 0.9, 1.1]] as const)[n] ?? (['boom', 0.8, 1] as const);
        go(k1, a, r, 0.01);
        this.ping('glock', this.degree(n * 2, 74), 0.09 * v);
        if (n >= 4) {
          go('healwave', 0.9, 1, 0.06);
          this.duck(0.35 * v, 0.7);
        } else go('boom', 0.35, 1.3);
        break;
      }
      case 'lifedrop':
        if (this.free('lifedrop', 200)) go('bubble', 1, 1.4);
        break;
    }
  }

  mobDie(at: At = 0.5) {
    const { v, p } = spot(at);
    this.play('poof', { v: v * 0.8, p, gap: 70 });
  }
  hurt() {
    this.warm(0.08);
    this.play('hurt', { v: 0.85, gap: 160 });
  }
  death() {
    this.play('down', { v: 1, s: 0.4 });
    this.motif('harp', [5, 4, 2, 0], 50, 0.2, 0.16, 1.6);
  }
  respawn() {
    this.play('rise', { v: 0.8, s: 0.3 });
    this.motif('harp', [0, 2, 4, 5, 7], 57, 0.2, 0.07, 1.2);
  }

  // ------------------------------------------------------------------ интерфейс

  click() {
    this.play('click', { v: 0.8, s: 0.06, gap: 30 });
  }
  /** Отказ: не хватает золота. */
  deny() {
    this.play('no', { v: 0.9, s: 0.06, gap: 150 });
  }
  /** Золото: монетки звенят по ладу музыки, чем чаще — тем выше. */
  coin() {
    this.play('coin', { v: 0.75, gap: 70, s: 0.1 });
  }
  buy() {
    this.play('purse', { v: 0.8 });
    this.play('equip', { v: 0.8, t: 0.16 });
    this.motif('vibes', [0, 4], 69, 0.14, 0.09, 1, 0.12);
  }
  cards() {
    for (let k = 0; k < 3; k++) this.play('card', { v: 0.8, r: 0.95 + k * 0.06, t: k * 0.11, gap: 0 });
    this.motif('harp', [0, 2, 4, 6], 62, 0.16, 0.09, 1.2, 0.05);
  }
  /** Герою открылся путь. */
  pathway() {
    this.play('rise', { v: 0.7, s: 0.3 });
    this.motif('harp', [0, 2, 4, 5, 7, 9, 10], 50, 0.22, 0.07, 1.6);
    this.motif('chime', [0, 4], 69, 0.12, 0.3, 2, 0.5);
  }
  perk() {
    this.card();
    this.motif('vibes', [0, 2, 4], 69, 0.18, 0.07, 1.4);
    this.motif('harp', [0, 4], 57, 0.2, 0.05, 1.4);
  }
  card() {
    this.play('card', { v: 0.9, r: 0.9 });
  }
  /** Превращение: сила собирается — арфа бежит вверх, гул нарастает; вспышка — стихия пути и валторны. Чужое — тихо. */
  rite(e: 'gather' | 'burst', path: PathId, at: At, own: boolean) {
    const { v: d, p } = spot(at);
    const v = own ? 1 : d * 0.3;
    if (v < 0.04) return;
    if (e === 'gather') {
      this.play('rise', { v: v * 0.7, p, r: 0.85, s: 0.4 });
      this.play('gust', { v: v * 0.5, p, r: 0.7, s: 0.3 });
      if (own) this.motif('harp', [0, 2, 4, 5, 7, 9, 10, 12, 14, 16], 45, 0.22, 0.085, 1.6);
      return;
    }
    for (const [n, a, r, t] of RITE_SOUND[path]) this.play(n, { v: v * a, p, r, t, s: 0.4 });
    if (!own) return;
    this.duck(0.35);
    this.motif('timp', [0], 41, 0.5, 0, 1.8);
    this.motif('horn', [0, 4, 7], 50, 0.2, 0, 1.7);
    this.motif('chime', [7, 9, 11, 14], 69, 0.12, 0.09, 1.8, 0.06);
  }
  build() {
    this.play('build', { v: 0.9 });
    this.motif('vibes', [0, 2, 5], 65, 0.15, 0.09, 1.2, 0.5);
  }
  whoosh() {
    this.play('gust', { v: 0.8, r: 1.15, s: 0.2 });
  }
  /** Ворота города: створки, решётка. */
  gate(e: 'open' | 'shut' | 'grate', at: At, big: boolean) {
    const { v, p } = spot(at);
    this.play(e === 'open' ? 'gateopen' : e === 'shut' ? 'gateshut' : 'grate', { v: v * (big ? 1 : 0.75), p, r: big ? 0.9 : 1.05, gap: 250 });
  }
  bell() {
    this.play('bell', { v: 0.7, s: 0.3, gap: 300 });
  }
  cheer(v = 0.7) {
    this.play('cheer', { v, s: 0.3, gap: 900 });
  }
  /** Сигнал начала: если музыка включена, фанфару играет она сама. */
  fanfare() {
    if (this.enabled && !this.musicOn) this.motif('chime', [0, 3, 5], 57, 0.2, 0.18, 1.6);
  }
  victory() {
    if (this.enabled && !this.musicOn) this.motif('harp', [0, 2, 4, 5, 7], 57, 0.26, 0.12, 1.8);
  }
  defeat() {
    if (this.enabled && !this.musicOn) this.motif('harp', [5, 3, 2, 0], 50, 0.26, 0.24, 2);
  }
}

export const sfx = new Sfx();
