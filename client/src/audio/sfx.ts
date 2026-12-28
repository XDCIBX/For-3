import type { ComboId, MobKind, PathId } from '@game/shared';
import type { BodyMat, HitKind } from '../render/impact';

/** Процедурные звуки и музыка на WebAudio — никаких файлов, всё синтезируется. */
export type MusicKind = 'none' | 'calm' | 'battle' | 'tavern' | 'lair' | 'dragon';

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  enabled = true;
  musicOn = true;
  private musicKind: MusicKind = 'none';
  private dry: AudioNode | null = null;
  private wet: AudioNode | null = null;
  private step = 0;
  private nextTime = 0;
  private last: Record<string, number> = {};

  unlock() {
    if (this.ctx) return this.power();
    if (!this.enabled) return; // звук выключен — звуковую систему не будим
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.enabled ? 0.55 : 0;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.musicOn ? 0.22 : 0;
    this.musicGain.connect(this.master);
    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    window.setInterval(() => this.tickMusic(), 100);
  }

  private hidden = false;
  /** Звуковая система работает, только когда её слышно: выключенный звук и свёрнутая игра не тратят заряд. */
  private power() {
    const c = this.ctx;
    if (!c) return;
    const want = this.enabled && !this.hidden;
    if (want && c.state !== 'running') void c.resume().catch(() => {});
    else if (!want && c.state === 'running') void c.suspend().catch(() => {});
  }

  /** Приложение свернули или вернулись в него. */
  setHidden(v: boolean) {
    this.hidden = v;
    this.power();
  }

  setEnabled(v: boolean) {
    this.enabled = v;
    if (this.master) this.master.gain.value = v ? 0.55 : 0;
    this.power();
  }
  setMusic(v: boolean) {
    this.musicOn = v;
    if (this.musicGain) this.musicGain.gain.value = v ? 0.22 : 0;
  }

  private throttle(key: string, ms: number) {
    const now = performance.now();
    if ((this.last[key] ?? 0) + ms > now) return true;
    this.last[key] = now;
    return false;
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.3, slide = 0, delay = 0, dest?: AudioNode) {
    const c = this.ctx;
    if (!c || !this.master || !this.enabled || this.hidden) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest ?? this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noise(dur: number, vol = 0.3, filter = 1200, q = 1, type: BiquadFilterType = 'bandpass', delay = 0, sweep = 0) {
    const c = this.ctx;
    if (!c || !this.master || !this.noiseBuf || !this.enabled || this.hidden) return;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(filter, t);
    if (sweep) f.frequency.exponentialRampToValueAtTime(filter * sweep, t + dur);
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
  }

  click() {
    this.tone(660, 0.07, 'triangle', 0.2);
  }
  swing() {
    if (this.throttle('swing', 60)) return;
    this.noise(0.18, 0.35, 900, 0.8, 'bandpass', 0, 3);
  }
  bow() {
    if (this.throttle('bow', 50)) return;
    this.tone(220, 0.12, 'triangle', 0.15, 2.2);
    this.noise(0.1, 0.18, 3000, 2, 'highpass');
  }
  magic() {
    if (this.throttle('magic', 50)) return;
    this.tone(880, 0.18, 'sine', 0.15, 1.8);
    this.tone(1320, 0.14, 'triangle', 0.08, 1.5, 0.03);
  }
  fireball() {
    this.noise(0.4, 0.3, 500, 1, 'lowpass', 0, 3);
    this.tone(180, 0.3, 'sawtooth', 0.08, 2);
  }
  explosion(big = false) {
    if (this.throttle('boom', 80)) return;
    this.noise(big ? 1.0 : 0.6, big ? 0.7 : 0.5, 400, 0.7, 'lowpass', 0, 0.2);
    this.tone(big ? 70 : 110, big ? 0.7 : 0.4, 'sine', 0.5, 0.4);
  }
  freeze() {
    for (let i = 0; i < 5; i++) this.tone(1800 + i * 300, 0.25, 'sine', 0.06, 0.9, i * 0.03);
    this.noise(0.4, 0.2, 5000, 1, 'highpass');
  }
  shout() {
    this.tone(140, 0.5, 'sawtooth', 0.18, 0.8);
    this.tone(210, 0.5, 'sawtooth', 0.12, 0.8);
    this.noise(0.4, 0.15, 700, 1);
  }
  dash() {
    this.noise(0.25, 0.3, 600, 1, 'bandpass', 0, 4);
  }
  /**
   * Удар по телу: звук складывается из оружия (лезвие режет воздух, молот бухает, пуля щёлкает, магия звенит)
   * и материала цели (кость трещит, слизь чавкает, чешуя и латы звенят, дерево стучит). vol — громкость по расстоянию.
   */
  impact(hit: HitKind, body: BodyMat, crit: boolean, vol: number, heavy = false) {
    if (vol < 0.05 || this.throttle('impact', 38)) return;
    const r = 0.88 + Math.random() * 0.26;
    const v = Math.min(1, vol) * 1.3;
    // Плотный низ — вес удара
    const low = { blade: 120, blunt: 78, pierce: 150, claw: 135, magic: 170, bullet: 95 }[hit] * (heavy ? 0.7 : 1) * r;
    this.tone(low, hit === 'blunt' || crit ? 0.2 : 0.12, 'sine', v * (hit === 'blunt' ? 0.55 : 0.38), 0.42);
    switch (hit) {
      case 'blade':
        this.noise(0.11, v * 0.42, 3200 * r, 1.4, 'bandpass', 0, 0.35);
        break;
      case 'claw':
        for (let i = 0; i < 3; i++) this.noise(0.06, v * 0.3, (2300 + i * 500) * r, 2, 'bandpass', i * 0.022, 0.5);
        break;
      case 'blunt':
        this.noise(0.14, v * 0.6, 420 * r, 0.8, 'lowpass');
        this.noise(0.04, v * 0.35, 1800 * r, 1);
        break;
      case 'pierce':
        this.noise(0.05, v * 0.45, 2600 * r, 2.2);
        this.noise(0.09, v * 0.25, 700 * r, 1, 'bandpass', 0.015);
        break;
      case 'bullet':
        this.noise(0.05, v * 0.55, 1500 * r, 0.8);
        this.noise(0.12, v * 0.22, 5200 * r, 3, 'bandpass', 0.01, 0.4);
        break;
      case 'magic':
        this.tone(980 * r, 0.16, 'triangle', v * 0.12, 0.45);
        this.tone(1470 * r, 0.22, 'sine', v * 0.07, 0.7, 0.01);
        this.noise(0.13, v * 0.22, 1900 * r, 1.2, 'bandpass', 0, 0.5);
        break;
    }
    // Голос материала — громче самого удара: по нему и слышно, в кого попал
    const mv = v * 1.8;
    switch (body) {
      case 'bone':
        for (let i = 0; i < 3; i++) this.tone((760 + Math.random() * 700) * r, 0.045, 'square', mv * 0.075, 0.7, 0.008 + i * 0.026);
        this.noise(0.05, mv * 0.3, 2100, 3, 'bandpass', 0.01);
        break;
      case 'slime':
        this.tone(330 * r, 0.16, 'sine', mv * 0.28, 0.3, 0.01);
        this.noise(0.17, mv * 0.35, 620 * r, 3.5, 'bandpass', 0.01, 2.2);
        break;
      case 'scale':
      case 'armor':
        this.tone(1850 * r, 0.24, 'triangle', mv * 0.1, 0.96, 0.004);
        this.tone(2790 * r, 0.17, 'sine', mv * 0.07, 0.97, 0.004);
        break;
      case 'wood':
        this.tone(290 * r, 0.07, 'square', mv * 0.13, 0.75, 0.004);
        this.noise(0.09, mv * 0.32, 950 * r, 3, 'bandpass', 0.01);
        break;
      case 'fire':
        this.noise(0.28, mv * 0.3, 2600 * r, 0.7, 'highpass', 0.01, 0.6);
        break;
      default:
        this.noise(0.09, mv * 0.38, 520 * r, 1.2, 'lowpass', 0.006);
    }
    if (crit) {
      this.tone(1250 * r, 0.2, 'triangle', v * 0.16, 0.6);
      this.noise(0.16, v * 0.3, 4200, 1, 'highpass', 0.01);
    }
  }
  /** Короткий вскрик моба от удара — не каждый раз. */
  yelp(kind: MobKind, vol: number) {
    if (vol < 0.15 || this.throttle('yelp', 260)) return;
    const base: Partial<Record<MobKind, [number, number, OscillatorType]>> = {
      goblin: [620, 0.12, 'sawtooth'], bandit: [210, 0.14, 'sawtooth'], orc: [130, 0.2, 'sawtooth'], troll: [80, 0.34, 'sawtooth'], ogre: [88, 0.32, 'sawtooth'],
      direwolf: [520, 0.16, 'triangle'], boar: [260, 0.16, 'sawtooth'], drake: [430, 0.18, 'sawtooth'], spitter: [350, 0.18, 'sawtooth'], dragon: [62, 0.5, 'sawtooth'], treant: [96, 0.34, 'square'],
      spider: [940, 0.2, 'sawtooth'], spiderling: [1500, 0.08, 'sawtooth'], necro: [175, 0.3, 'sawtooth'], dawn: [155, 0.2, 'sawtooth'], dusk: [128, 0.22, 'sawtooth'],
    };
    const b = base[kind];
    if (!b) return;
    const f = b[0] * (0.88 + Math.random() * 0.26);
    this.tone(f, b[1], b[2], vol * 0.07, 0.62, 0.03);
    this.tone(f * 1.52, b[1] * 0.7, 'triangle', vol * 0.04, 0.55, 0.03);
  }
  // ------------------------------------------------------------------ усиления, пути, связки, боссы

  /** Раскат грома: треск разряда и низкий гул, который уходит вдаль. */
  private thunder(v: number, delay = 0, len = 1.3) {
    this.noise(0.09, v * 0.7, 5200, 0.8, 'highpass', delay, 0.3);
    this.noise(0.22, v * 0.55, 1900, 0.8, 'bandpass', delay + 0.03, 0.3);
    this.noise(len, v * 0.6, 210, 0.7, 'lowpass', delay + 0.06, 0.35);
    this.tone(62, len * 0.7, 'sine', v * 0.45, 0.5, delay + 0.05);
  }
  /** Аккорд голосов: полифония тёплых синусов (свет, луна, лес). */
  private choir(notes: number[], v: number, dur: number, delay = 0, gap = 0.05) {
    notes.forEach((f, i) => {
      this.tone(f, dur, 'sine', v, 1, delay + i * gap);
      this.tone(f * 2.003, dur * 0.8, 'triangle', v * 0.28, 1, delay + i * gap);
    });
  }
  /** Вой: голос поднимается, держится и спадает. */
  private howlVoice(f: number, v: number, delay = 0) {
    this.tone(f, 0.35, 'triangle', v * 0.6, 1.6, delay);
    this.tone(f * 1.6, 0.8, 'triangle', v, 0.97, delay + 0.28);
    this.tone(f * 1.61, 0.8, 'sine', v * 0.8, 0.95, delay + 0.28);
    this.tone(f * 1.55, 0.5, 'triangle', v * 0.5, 0.62, delay + 1);
  }

  /** Раздача карточек: три щелчка по столу и мерцание. */
  cards() {
    for (let i = 0; i < 3; i++) {
      this.noise(0.07, 0.28, 2400 + i * 300, 1.6, 'bandpass', i * 0.11, 0.5);
      this.tone(520 + i * 130, 0.09, 'triangle', 0.1, 1, i * 0.11);
    }
    this.choir([1047, 1319, 1568], 0.045, 0.5, 0.34);
  }
  /** Карточка взята; путь — торжественнее. */
  perk(path = false) {
    if (path) {
      this.tone(98, 1.1, 'sine', 0.4, 0.7);
      this.noise(0.9, 0.22, 500, 0.8, 'bandpass', 0, 5);
      this.choir([392, 523, 659, 784, 1047], 0.09, 1.3, 0.12, 0.09);
      return;
    }
    this.noise(0.3, 0.16, 1200, 1, 'bandpass', 0, 4);
    this.choir([659, 880, 1109, 1319], 0.075, 0.55, 0.02, 0.055);
  }
  /** Павший поднят: сердце и светлый взлёт. */
  raise() {
    this.tone(70, 0.16, 'sine', 0.5, 0.7);
    this.tone(74, 0.2, 'sine', 0.5, 0.7, 0.2);
    this.choir([523, 659, 784, 1047, 1319], 0.085, 0.7, 0.26, 0.07);
  }
  /** Связка двух героев: общий звон и свой характер. */
  combo(k: ComboId, v: number) {
    if (v < 0.05 || this.throttle('combo', 120)) return;
    this.tone(784, 0.3, 'triangle', v * 0.16, 1.5);
    this.tone(1568, 0.4, 'sine', v * 0.09, 1, 0.08);
    this.tone(90, 0.35, 'sine', v * 0.45, 0.45);
    if (k === 'shatter') {
      for (let i = 0; i < 9; i++) this.tone(1900 + Math.random() * 2600, 0.16, 'triangle', v * 0.055, 0.8, i * 0.018);
      this.noise(0.35, v * 0.5, 4200, 1, 'highpass', 0.01, 0.5);
    } else if (k === 'steam') this.noise(0.8, v * 0.5, 3000, 0.7, 'highpass', 0, 0.4);
    else if (k === 'wildfire') {
      this.noise(0.8, v * 0.5, 380, 0.8, 'bandpass', 0, 4);
      this.noise(0.5, v * 0.35, 300, 0.7, 'lowpass', 0.12);
    } else if (k === 'arc') this.thunder(v * 0.6, 0, 0.6);
    else {
      this.howlVoice(330, v * 0.13);
      this.noise(0.1, v * 0.4, 2600, 1.6, 'bandpass', 0.04, 0.5);
    }
  }

  /** Умение пути: замах, у каждого свой голос; сами удары звучат из fx(). */
  pathCast(id: PathId, v: number) {
    if (v < 0.05) return;
    switch (id) {
      case 'paladin':
        this.choir([392, 494, 587, 784], v * 0.12, 1, 0, 0.06);
        this.noise(0.75, v * 0.25, 700, 0.8, 'bandpass', 0, 5);
        break;
      case 'berserker':
        this.shout();
        this.tone(82, 0.8, 'sawtooth', v * 0.22, 1.35);
        this.noise(0.8, v * 0.35, 500, 0.8, 'bandpass', 0.1, 3);
        break;
      case 'frost':
        this.freeze();
        for (let i = 0; i < 3; i++) this.noise(1.6, v * 0.16, 900 + i * 500, 2.5, 'bandpass', i * 0.5, i % 2 ? 0.6 : 1.7);
        break;
      case 'pyro':
        this.noise(1, v * 0.5, 260, 0.8, 'bandpass', 0, 6);
        this.tone(880, 0.7, 'sawtooth', v * 0.06, 1.9, 0.1);
        this.tone(1180, 0.6, 'triangle', v * 0.08, 0.6, 0.45);
        break;
      case 'hawkeye':
        for (let i = 0; i < 6; i++) this.tone(260 + i * 70, 0.12, 'triangle', v * 0.07, 1.15, i * 0.09);
        this.choir([1319, 1760], v * 0.05, 0.6, 0.1);
        break;
      case 'tempest':
        this.bow();
        this.thunder(v * 0.7, 0.35, 2);
        break;
      case 'voidlord':
        this.tone(220, 1.5, 'sawtooth', v * 0.12, 0.2);
        this.tone(55, 1.8, 'sine', v * 0.5, 0.8);
        this.noise(1.6, v * 0.3, 1800, 1, 'bandpass', 0, 0.12);
        break;
      case 'avenger':
        this.tone(110, 2.1, 'sawtooth', v * 0.16, 1.5);
        this.tone(165, 2.1, 'square', v * 0.07, 1.48);
        this.noise(2.1, v * 0.3, 1500, 1.5, 'bandpass', 0, 1.6);
        break;
      case 'wildcaller':
        this.howlVoice(300, v * 0.17);
        this.howlVoice(372, v * 0.12, 0.16);
        for (let i = 0; i < 10; i++) this.noise(0.06, v * 0.22, 220, 1.5, 'bandpass', 0.35 + i * 0.085);
        break;
      case 'grove':
        for (let i = 0; i < 7; i++) this.tone(150 + Math.random() * 130, 0.16, 'sawtooth', v * 0.05, 1.3, i * 0.09);
        this.noise(0.9, v * 0.3, 350, 1.4, 'bandpass', 0, 1.8);
        this.choir([392, 494, 659], v * 0.08, 1.1, 0.45, 0.1);
        break;
      case 'alpha':
        this.howlVoice(262, v * 0.2);
        this.choir([523, 659, 988], v * 0.06, 1.6, 0.6, 0.12);
        break;
      case 'bloodfang':
        this.tone(95, 0.5, 'sawtooth', v * 0.25, 0.7);
        this.noise(0.5, v * 0.3, 400, 1.2, 'bandpass', 0, 2.5);
        break;
      case 'gunner':
        for (let i = 0; i < 12; i++) this.noise(0.28, v * 0.22, 900 + i * 40, 1.2, 'bandpass', i * 0.055, 3.2);
        break;
      case 'mountain':
        this.noise(1.8, v * 0.6, 160, 0.8, 'lowpass', 0, 1.6);
        this.tone(42, 1.6, 'sine', v * 0.6, 1.3);
        break;
    }
  }

  /** Звук эффекта мира: взрывы карточек, удары путей, умения боссов. v — громкость по расстоянию. */
  fx(k: string, v: number) {
    if (v < 0.05 || this.throttle(`fx${k}`, k === 'zap' || k === 'lash' || k === 'moonray' ? 90 : 60)) return;
    switch (k) {
      // Мелкие взрывы карточек
      case 'rocketpop':
      case 'rocketfall':
      case 'bomblet':
      case 'arrowpop':
      case 'lavapop':
      case 'wolfburst':
      case 'brand':
        this.noise(0.4, v * 0.42, 520, 0.7, 'lowpass', 0, 0.25);
        this.tone(k === 'wolfburst' ? 190 : 105, 0.26, 'sine', v * 0.35, 0.4);
        break;
      case 'shade':
      case 'echo':
        this.tone(340, 0.35, 'sawtooth', v * 0.09, 0.3);
        this.noise(0.4, v * 0.3, 900, 1.2, 'bandpass', 0, 0.3);
        break;
      case 'zap':
        this.noise(0.09, v * 0.4, 4600, 1, 'highpass', 0, 0.4);
        this.tone(1500, 0.09, 'sawtooth', v * 0.06, 0.25);
        break;
      case 'titan':
      case 'spikering':
        this.noise(0.6, v * 0.55, 260, 0.7, 'lowpass');
        this.tone(58, 0.45, 'sine', v * 0.45, 0.5);
        break;
      case 'magnet':
      case 'gravity':
        this.tone(150, 0.5, 'sawtooth', v * 0.08, 2.4);
        break;
      case 'trapsnap':
        this.noise(0.05, v * 0.55, 3200, 3);
        this.tone(1400, 0.2, 'triangle', v * 0.12, 0.9, 0.01);
        break;
      case 'moonray':
        this.tone(1319, 0.28, 'sine', v * 0.09, 0.7);
        this.noise(0.12, v * 0.2, 3000, 1.4, 'bandpass', 0, 0.5);
        break;
      case 'lash':
        // Земля трещит, корень скрипит на замахе, свистит и бьёт (через 0,3 с)
        this.noise(0.16, v * 0.26, 420, 1.1, 'bandpass', 0, 1.7);
        this.tone(118 + Math.random() * 40, 0.17, 'sawtooth', v * 0.045, 1.5, 0.05);
        this.noise(0.12, v * 0.3, 1000, 1.4, 'bandpass', 0.19, 3);
        this.noise(0.07, v * 0.42, 2100, 1.4, 'bandpass', 0.3);
        this.noise(0.16, v * 0.34, 260, 0.8, 'lowpass', 0.3, 0.5);
        break;
      case 'rootgrip':
        for (let i = 0; i < 4; i++) this.tone(100 + Math.random() * 70, 0.13, 'sawtooth', v * 0.04, 1.35, i * 0.08);
        this.noise(0.5, v * 0.26, 380, 1.2, 'bandpass', 0, 1.6);
        break;
      // Развязки умений путей
      case 'judge':
        this.noise(1, v * 0.75, 320, 0.7, 'lowpass', 0, 0.3);
        this.tone(58, 0.9, 'sine', v * 0.6, 0.5);
        this.choir([784, 988, 1175, 1568], v * 0.1, 1.2, 0.03, 0.03);
        this.tone(2350, 0.7, 'triangle', v * 0.09, 0.98);
        break;
      case 'phoenixend':
      case 'riftend':
        this.noise(1, v * 0.7, k === 'riftend' ? 240 : 420, 0.7, 'lowpass', 0, 0.2);
        this.tone(64, 0.7, 'sine', v * 0.5, 0.4);
        if (k === 'riftend') this.tone(900, 0.5, 'sawtooth', v * 0.08, 0.1);
        break;
      case 'dawnshot':
        this.noise(0.5, v * 0.5, 2600, 1, 'bandpass', 0, 0.25);
        this.tone(1760, 0.6, 'triangle', v * 0.2, 0.35);
        this.choir([1047, 1568, 2093], v * 0.09, 0.8, 0.02, 0.02);
        this.tone(75, 0.4, 'sine', v * 0.5, 0.5);
        break;
      case 'massacre':
        for (let i = 0; i < 2; i++) this.noise(0.09, v * 0.45, 2400 + i * 700, 1.8, 'bandpass', i * 0.04, 0.4);
        this.tone(140, 0.12, 'sawtooth', v * 0.14, 0.6);
        break;
      case 'lavalob':
        this.noise(0.4, v * 0.45, 300, 0.9, 'bandpass', 0, 3);
        this.tone(75, 0.25, 'sine', v * 0.4, 1.6);
        break;
      // Паучиха
      case 'webshot':
        this.noise(0.3, v * 0.45, 1500, 1.4, 'bandpass', 0, 0.35);
        this.tone(520, 0.22, 'triangle', v * 0.1, 0.4);
        break;
      case 'webbed':
        this.noise(0.3, v * 0.35, 900, 2.5, 'bandpass', 0, 0.5);
        break;
      case 'egg':
        this.tone(210, 0.24, 'sine', v * 0.3, 0.45);
        this.noise(0.22, v * 0.3, 600, 3, 'bandpass', 0, 2);
        break;
      case 'hatch':
        this.noise(0.16, v * 0.45, 1300, 2, 'bandpass', 0, 0.5);
        for (let i = 0; i < 5; i++) this.tone(1500 + Math.random() * 900, 0.06, 'sawtooth', v * 0.05, 1.3, 0.08 + i * 0.05);
        break;
      case 'spiderland':
        this.slam();
        for (let i = 0; i < 4; i++) this.noise(0.05, v * 0.4, 1800, 3, 'bandpass', 0.05 + i * 0.05);
        break;
      // Некромант
      case 'mist':
        this.noise(0.6, v * 0.3, 1400, 0.9, 'bandpass', 0, 0.25);
        this.tone(440, 0.5, 'sine', v * 0.1, 0.4);
        break;
      case 'bones':
        for (let i = 0; i < 6; i++) this.tone(420 + Math.random() * 500, 0.06, 'square', v * 0.07, 0.7, i * 0.035);
        this.noise(0.4, v * 0.45, 420, 0.9, 'lowpass');
        break;
      case 'raisedead':
        [98, 104, 147, 156].forEach((f, i) => this.tone(f, 1.7, 'sawtooth', v * 0.09, 1.04, i * 0.08));
        this.noise(1.6, v * 0.35, 300, 1, 'bandpass', 0, 2);
        break;
      case 'arise':
        this.noise(0.4, v * 0.35, 500, 1.2, 'bandpass', 0, 0.5);
        this.tone(130, 0.4, 'sawtooth', v * 0.1, 1.4);
        break;
      case 'ritebreak':
        this.noise(0.5, v * 0.55, 3000, 0.9, 'highpass', 0, 0.4);
        this.tone(620, 0.7, 'sawtooth', v * 0.14, 0.2);
        this.choir([659, 988, 1319], v * 0.09, 0.6, 0.12);
        break;
      // Рыцари-близнецы
      case 'dawnland':
      case 'duskland':
        this.slam();
        this.tone(k === 'dawnland' ? 1175 : 587, 0.9, 'triangle', v * 0.13, 0.97, 0.02);
        break;
      case 'lance':
        this.noise(0.8, v * 0.4, 380, 0.9, 'bandpass', 0, 5);
        this.tone(880, 0.6, 'triangle', v * 0.1, 1.5);
        break;
      case 'crescents':
        this.noise(0.4, v * 0.45, 2200, 1.4, 'bandpass', 0, 0.35);
        this.tone(330, 0.5, 'sawtooth', v * 0.1, 0.5);
        break;
      case 'oath':
        this.choir([294, 370, 440, 587], v * 0.14, 1.6, 0, 0.1);
        break;
      case 'twindown':
        this.tone(90, 0.6, 'sine', v * 0.5, 0.5);
        this.noise(0.35, v * 0.45, 2100, 2.5, 'bandpass', 0, 0.6);
        [784, 659, 523].forEach((f, i) => this.tone(f, 0.4, 'triangle', v * 0.14, 1, 0.1 + i * 0.12));
        break;
    }
  }

  hit() {
    if (this.throttle('hit', 45)) return;
    this.noise(0.08, 0.35, 1600, 1.2);
    this.tone(160 + Math.random() * 60, 0.08, 'square', 0.08, 0.5);
  }
  crit() {
    if (this.throttle('crit', 60)) return;
    this.noise(0.12, 0.45, 2500, 1);
    this.tone(900, 0.12, 'square', 0.1, 0.5);
  }
  hurt() {
    if (this.throttle('hurt', 120)) return;
    this.tone(300, 0.18, 'sawtooth', 0.15, 0.5);
    this.noise(0.12, 0.25, 800);
  }
  coin() {
    if (this.throttle('coin', 70)) return;
    this.tone(1320, 0.08, 'square', 0.07);
    this.tone(1760, 0.15, 'square', 0.07, 1, 0.07);
  }
  buy() {
    [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.15, 'triangle', 0.15, 1, i * 0.06));
    this.coin();
  }
  mobDie() {
    if (this.throttle('mdie', 60)) return;
    this.tone(400, 0.25, 'triangle', 0.15, 0.3);
    this.noise(0.2, 0.15, 900);
  }
  slam() {
    this.noise(0.8, 0.7, 250, 0.6, 'lowpass');
    this.tone(55, 0.6, 'sine', 0.6, 0.5);
  }
  death() {
    [523, 440, 349, 262].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.18, 1, i * 0.15));
  }
  respawn() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.25, 'sine', 0.15, 1, i * 0.08));
  }
  fanfare() {
    // Свой мотив: шаг вниз и два подъёма по ре-мажору, без триольного затакта
    const notes = [740, 587, 659, 740, 988, 880, 1109, 1175];
    const times = [0, 0.2, 0.36, 0.46, 0.62, 0.86, 1.0, 1.16];
    notes.forEach((f, i) => {
      this.tone(f, 0.35, 'square', 0.08, 1, times[i]);
      this.tone(f / 2, 0.35, 'triangle', 0.1, 1, times[i]);
    });
  }
  victory() {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.18, 1, i * 0.13));
  }
  defeat() {
    [392, 370, 349, 330].forEach((f, i) => this.tone(f, 0.5, 'sawtooth', 0.1, 1, i * 0.3));
  }
  /** Стройка в поселении: три удара молотка по дереву и звонкий аккорд. */
  build() {
    for (let i = 0; i < 3; i++) {
      this.noise(0.07, 0.45, 900, 1.5, 'bandpass', i * 0.13);
      this.tone(190 - i * 12, 0.08, 'triangle', 0.18, 0.6, i * 0.13);
    }
    [659, 831, 988, 1319].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.13, 1, 0.42 + i * 0.06));
  }
  /** Переход в поселение: мягкий взлёт. */
  whoosh() {
    this.noise(1.1, 0.22, 300, 0.7, 'bandpass', 0, 6);
    [392, 523, 659].forEach((f, i) => this.tone(f, 0.6, 'sine', 0.08, 1, 0.5 + i * 0.12));
  }
  /** Ворота города: заскрипели и пошли, створки сошлись, решётка упала. */
  gate(e: 'open' | 'shut' | 'grate', vol: number, big: boolean) {
    if (vol < 0.05 || this.throttle(`gate${e}`, 200)) return;
    const v = Math.min(1, vol);
    if (e === 'open') {
      // Щелчок засова, затем протяжный скрип петель
      this.noise(0.05, v * 0.35, 1400, 2);
      this.tone(170, 0.07, 'triangle', v * 0.2, 0.6);
      for (let i = 0; i < 5; i++) this.tone(215 + (i % 2) * 34 + i * 16, 0.15, 'sawtooth', v * 0.022, 1.25, 0.14 + i * 0.12);
      this.noise(0.75, v * 0.12, 420, 3, 'bandpass', 0.12, 1.7);
      if (big) for (let i = 0; i < 6; i++) this.noise(0.04, v * 0.16, 2600, 5, 'bandpass', 0.06 + i * 0.075);
    } else if (e === 'shut') {
      this.tone(big ? 72 : 95, 0.3, 'sine', v * 0.5, 0.5);
      this.noise(0.16, v * 0.5, 480, 0.8, 'lowpass');
      this.noise(0.05, v * 0.25, 1500, 2, 'bandpass', 0.24);
    } else {
      this.noise(0.12, v * 0.35, 2400, 4);
      for (const f of [523, 811, 1240]) this.tone(f, 0.35, 'triangle', v * 0.05, 0.96);
      this.tone(80, 0.2, 'sine', v * 0.35, 0.5);
    }
  }
  bell() {
    this.tone(1046, 1.2, 'sine', 0.2);
    this.tone(2093, 0.8, 'sine', 0.06);
  }

  music(kind: MusicKind) {
    if (this.musicKind === kind) return;
    this.musicKind = kind;
    this.step = 0;
    if (this.ctx) this.nextTime = this.ctx.currentTime + 0.15;
  }

  /** Шина музыки: мягкий компрессор и общая реверберация — инструменты звучат в «зале», а не в лоб. */
  private bus() {
    const c = this.ctx!;
    if (this.dry) return;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -20;
    comp.ratio.value = 3;
    comp.attack.value = 0.02;
    comp.release.value = 0.3;
    // Компенсация громкости после компрессора: музыка слышна под звуками боя, но не перекрывает их
    const makeup = c.createGain();
    makeup.gain.value = 2.3;
    comp.connect(makeup).connect(this.musicGain!);
    // Тёплый верх: срезаем резкие частоты всей музыки
    const warm = c.createBiquadFilter();
    warm.type = 'lowpass';
    warm.frequency.value = 6500;
    warm.connect(comp);
    this.dry = warm;
    // Импульс реверберации — затухающий шум 2,8 с
    const len = Math.floor(c.sampleRate * 2.8);
    const ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    const conv = c.createConvolver();
    conv.buffer = ir;
    const wet = c.createGain();
    wet.gain.value = 0.5;
    conv.connect(wet).connect(comp);
    this.wet = conv;
  }

  /** Огибающая громкости: атака, спад до уровня sustain, отпускание. */
  private env(g: GainNode, t: number, dur: number, vol: number, a: number, rel: number, sus = 1) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + a);
    if (sus < 1) g.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol * sus), t + a + Math.min(dur, 0.25));
    g.gain.setValueAtTime(Math.max(0.0001, vol * sus), t + Math.max(a, dur));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a, dur) + rel);
  }

  /** Подключить голос к шине: сухой сигнал и посыл в реверберацию. */
  private out(node: AudioNode, send: number) {
    node.connect(this.dry!);
    if (send > 0) {
      const g = this.ctx!.createGain();
      g.gain.value = send;
      node.connect(g).connect(this.wet!);
    }
  }

  /** Пэд: пара расстроенных пил через мягкий фильтр, медленная атака. */
  private pad(freqs: number[], delay: number, dur: number, vol: number, cutoff = 1400, a = 0.5) {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff * 0.6, t);
    f.frequency.linearRampToValueAtTime(cutoff, t + dur * 0.6);
    f.Q.value = 0.6;
    const g = c.createGain();
    this.env(g, t, dur, vol, a, 1.4);
    for (const fr of freqs)
      for (const det of [-7, 7]) {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = fr;
        o.detune.value = det;
        o.connect(f);
        o.start(t);
        o.stop(t + dur + 1.6);
      }
    f.connect(g);
    this.out(g, 0.55);
  }

  /** Щипок (лютня/арфа): треугольник с обертоном и быстрым затуханием. */
  private pluck(freq: number, delay: number, vol: number, decay = 0.6, bright = 2600, send = 0.35) {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(bright, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(300, bright * 0.25), t + decay);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    for (const [mul, type, v] of [[1, 'triangle', 1], [2, 'sine', 0.35]] as const) {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = freq * mul;
      const og = c.createGain();
      og.gain.value = v;
      o.connect(og).connect(f);
      o.start(t);
      o.stop(t + decay + 0.05);
    }
    f.connect(g);
    this.out(g, send);
  }

  /** Колокольчик: синус с негармоничным обертоном, длинный хвост. */
  private chime(freq: number, delay: number, vol: number, decay = 2.2) {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    for (const [mul, v] of [[1, 1], [2.76, 0.22], [5.4, 0.06]]) {
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * mul;
      const og = c.createGain();
      og.gain.value = v;
      o.connect(og).connect(g);
      o.start(t);
      o.stop(t + decay + 0.05);
    }
    this.out(g, 0.6);
  }

  /** Мелодический голос (флейта/скрипка): треугольник с вибрато и мягкой атакой. */
  private lead(freq: number, delay: number, dur: number, vol: number, type: OscillatorType = 'triangle', send = 0.45) {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const lfo = c.createOscillator();
    lfo.frequency.value = 5.2;
    const lg = c.createGain();
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(freq * 0.006, t + dur * 0.6);
    lfo.connect(lg).connect(o.frequency);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = type === 'triangle' ? 3200 : 1800;
    const g = c.createGain();
    this.env(g, t, dur, vol, 0.06, 0.35, 0.8);
    o.connect(f).connect(g);
    this.out(g, send);
    o.start(t);
    lfo.start(t);
    o.stop(t + dur + 0.5);
    lfo.stop(t + dur + 0.5);
  }

  /** Бас: синус с треугольной подкладкой. */
  private bass(freq: number, delay: number, dur: number, vol: number) {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const g = c.createGain();
    this.env(g, t, dur * 0.85, vol, 0.015, 0.12, 0.7);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 600;
    for (const [type, v] of [['sine', 1], ['triangle', 0.4]] as const) {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      const og = c.createGain();
      og.gain.value = v;
      o.connect(og).connect(f);
      o.start(t);
      o.stop(t + dur + 0.2);
    }
    f.connect(g);
    this.out(g, 0.08);
  }

  /** Ударные: бочка, тайко (томы), щётка/тарелка, «малый» на шуме. */
  private drum(kind: 'kick' | 'taiko' | 'hat' | 'snare' | 'riser', delay: number, vol: number, len = 1) {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    if (kind === 'kick' || kind === 'taiko') {
      const o = c.createOscillator();
      const g = c.createGain();
      const [f0, f1, d] = kind === 'kick' ? [120, 42, 0.32] : [150, 70, 0.55];
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + d * 0.6);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g);
      this.out(g, kind === 'taiko' ? 0.5 : 0.1);
      o.start(t);
      o.stop(t + d + 0.05);
      if (kind === 'taiko') this.noiseMusic(t, 0.12, vol * 0.5, 900, 'bandpass', 0.4);
      return;
    }
    if (kind === 'hat') return this.noiseMusic(t, 0.05, vol, 7000, 'highpass', 0.1);
    if (kind === 'snare') return this.noiseMusic(t, 0.18, vol, 1800, 'bandpass', 0.35);
    // Нарастающий шумовой «взлёт» к концу фразы
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf!;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 2;
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(4000, t + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + len);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.08);
    s.connect(f).connect(g);
    this.out(g, 0.5);
    s.start(t);
    s.stop(t + len + 0.1);
  }

  private noiseMusic(t: number, dur: number, vol: number, freq: number, type: BiquadFilterType, send: number) {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf!;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g);
    this.out(g, send);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
  }

  private tickMusic() {
    const c = this.ctx;
    if (!c || this.musicKind === 'none' || !this.musicOn || !this.musicGain || c.state !== 'running') return;
    this.bus();
    const bpm = { calm: 70, battle: 108, tavern: 96, lair: 92, dragon: 116 }[this.musicKind];
    const stepDur = 60 / bpm / 2;
    // Если вкладка спала — не пытаемся догнать пропущенные ноты разом
    if (this.nextTime < c.currentTime - 0.5) this.nextTime = c.currentTime + 0.05;
    while (this.nextTime < c.currentTime + 0.3) {
      this.playStep(this.step, Math.max(0, this.nextTime - c.currentTime), stepDur);
      this.step++;
      this.nextTime += stepDur;
    }
  }

  /**
   * Музыка по шагам (восьмые доли, 8 шагов в такте). Все темы — в миноре: красиво, но не весело.
   * Остров — светлая печаль ля-минора, бой — решительный ре-минор, таверна — неспешная дорийская лютня,
   * логово — фригийское остинато ми с тайко и нарастанием, дракон — то же быстрее, с медью и хором.
   */
  private playStep(i: number, delay: number, d: number) {
    const s = i % 8;
    const bar = Math.floor(i / 8);
    const k = this.musicKind;
    const N = (n: number) => 440 * Math.pow(2, (n - 69) / 12); // MIDI-нота → частота
    if (k === 'calm') {
      // Am – F – C – Em: мягкий пэд, арфа и редкие колокольчики
      const prog = [[57, 60, 64], [53, 57, 60], [48, 55, 64], [52, 55, 59]];
      const ch = prog[bar % 4];
      if (s === 0) {
        this.pad(ch.map(N), delay, d * 8, 0.045, 1100, 0.9);
        this.bass(N(ch[0] - 12), delay, d * 6, 0.16);
      }
      const arp = [0, 1, 2, 1, 2, 1, 0, 2];
      if (s % 2 === 0 || bar % 2 === 1) this.pluck(N(ch[arp[s]] + 12), delay, 0.06, 1.1, 2000, 0.5);
      const mel = [76, 0, 74, 72, 71, 0, 72, 0, 69, 0, 0, 72, 71, 0, 67, 0];
      const m = mel[(bar % 2) * 8 + s];
      if (bar % 4 >= 2 && m) this.chime(N(m), delay, 0.05);
    } else if (k === 'battle') {
      // Dm – B♭ – F – C: пульс баса, ровные барабаны, мотив флейты каждые 2 такта из 4
      const prog = [[62, 65, 69], [58, 62, 65], [53, 57, 60], [48, 52, 55]];
      const ch = prog[bar % 4];
      if (s === 0) this.pad(ch.map(N), delay, d * 8, 0.032, 1600, 0.25);
      this.bass(N(ch[0] - 24 + (s === 3 || s === 7 ? 12 : 0)), delay, d, s % 2 === 0 ? 0.2 : 0.12);
      if (s === 0 || s === 4) this.drum('kick', delay, 0.5);
      if (s === 2 || s === 6) this.drum('snare', delay, 0.12);
      if (s % 2 === 1) this.drum('hat', delay, 0.05);
      this.pluck(N(ch[[0, 1, 2, 1][s % 4]] + 12), delay, 0.04, 0.35, 2400, 0.25);
      const mel = [74, 0, 77, 76, 74, 0, 72, 74, 69, 0, 0, 0, 70, 72, 69, 0];
      const m = mel[(bar % 2) * 8 + s];
      if (bar % 4 >= 2 && m) this.lead(N(m), delay, d * 1.6, 0.06);
      if (bar % 8 === 7 && s === 4) this.drum('riser', delay, 0.06, d * 4);
    } else if (k === 'tavern') {
      // Неспешная лютня в ре-дорийском: тёплая, без писка
      const prog = [[50, 57, 62], [48, 55, 60], [50, 57, 62], [52, 59, 64]];
      const ch = prog[bar % 4];
      if (s === 0 || s === 4) this.bass(N(ch[0] - 12), delay, d * 3, 0.14);
      if (s % 2 === 1) for (const n of ch) this.pluck(N(n + 12), delay, 0.025, 0.5, 1800, 0.3);
      const mel = [74, 76, 77, 76, 74, 72, 74, 69, 72, 74, 76, 74, 72, 71, 69, 67, 74, 76, 77, 79, 81, 79, 77, 76, 76, 74, 72, 71, 69, 71, 72, 74];
      this.pluck(N(mel[i % 32]), delay, 0.06, 0.55, 3000, 0.35);
      if (s === 0 && bar % 2 === 0) this.drum('taiko', delay, 0.08);
    } else {
      // Логово (и дракон): фригийское остинато ми, тайко, гул, нагнетающий фильтр; каждые 8 тактов — «взлёт»
      const dragon = k === 'dragon';
      const phrase = bar % 8;
      const ost = [40, 40, 41, 40, 40, 43, 41, 40];
      this.bass(N(ost[s] + (phrase >= 4 && s === 7 ? 3 : 0)), delay, d, s === 0 ? 0.22 : 0.14);
      if (s === 0) {
        // Гул растёт к концу фразы — напряжение нагнетается
        const cutoff = 500 + phrase * 260 + (dragon ? 600 : 0);
        this.pad([N(52), N(55), N(59), N(53 + (phrase % 2))], delay, d * 8, dragon ? 0.04 : 0.034, cutoff, 0.4);
      }
      const taiko = dragon ? [0, 2, 3, 4, 6, 7] : [0, 3, 6];
      if (taiko.includes(s)) this.drum('taiko', delay, s === 0 ? 0.5 : 0.28);
      if (s === 4) this.drum(dragon ? 'snare' : 'kick', delay, dragon ? 0.16 : 0.32);
      if (dragon || phrase >= 4) this.drum('hat', delay, s % 2 ? 0.035 : 0.02);
      // Тревожная трель полутоном в верхах
      if (phrase % 4 === 3 && s % 2 === 0) this.lead(N(s % 4 === 0 ? 76 : 77), delay, d * 0.9, 0.025, 'sine', 0.6);
      if (dragon && (s === 0 || s === 3) && phrase % 2 === 0) {
        // Медные удары хором: тяжёлый аккорд с быстрым фильтром
        this.pad([N(40), N(47), N(52), N(53)], delay, d * 1.2, 0.07, 2200, 0.02);
      }
      if (phrase === 7 && s === 0) this.drum('riser', delay, dragon ? 0.12 : 0.08, d * 8);
    }
  }


}

export const sfx = new Sfx();
