import { FX, type Fx } from './fxbank';
import type { Reel } from './library';

/** Звук места: прибой и птицы, гул лавы, огонь в очаге, трибуны. Очень тихо — чтобы замечалось только тишиной. */

export type Place = 'none' | 'island' | 'lair' | 'tavern' | 'town' | 'arena' | 'world' | 'siege';

interface Scene {
  loops: [Fx, number][];
  /** Редкие голоса: что, громкость, раз в сколько секунд, разброс высоты. */
  now?: [Fx, number, number][];
}
const SCENES: Record<Place, Scene> = {
  none: { loops: [] },
  island: { loops: [['sea', 0.3], ['wind', 0.14]], now: [['bird', 0.5, 7]] },
  lair: { loops: [['lava', 0.42], ['wind', 0.1]], now: [['bubble', 0.5, 3], ['drip', 0.5, 6]] },
  tavern: { loops: [['embers', 0.26]] },
  town: { loops: [['wind', 0.16]], now: [['bird', 0.55, 5]] },
  arena: { loops: [['crowd', 0.42]] },
  world: { loops: [['wind', 0.26]], now: [['bird', 0.6, 5]] },
  siege: { loops: [['wind', 0.22], ['embers', 0.1]] },
};

export class Ambience {
  reel: Reel | null = null;
  private on = new Map<Fx, { g: GainNode; s: AudioBufferSourceNode }>();
  private cur: Place = 'none';
  private due = new Map<Fx, number>();

  constructor(
    private c: BaseAudioContext,
    private dest: AudioNode,
  ) {}

  place(p: Place, now: number) {
    this.cur = p;
    if (!this.reel) return;
    const want = new Map(SCENES[p].loops);
    for (const [k, l] of this.on)
      if (!want.has(k)) {
        l.g.gain.setTargetAtTime(0, now, 0.7);
        l.s.stop(now + 4);
        this.on.delete(k);
      }
    for (const [k, v] of want) {
      let l = this.on.get(k);
      if (!l) {
        const z = FX[k][0];
        const s = this.c.createBufferSource();
        const g = this.c.createGain();
        g.gain.value = 0;
        s.buffer = this.reel.b;
        s.loop = true;
        s.loopStart = z.o + this.reel.off + z.a!;
        s.loopEnd = z.o + this.reel.off + z.b!;
        s.connect(g).connect(this.dest);
        s.start(now, s.loopStart + Math.random() * (z.b! - z.a!) * 0.8);
        s.onended = () => g.disconnect();
        this.on.set(k, (l = { g, s }));
      }
      l.g.gain.setTargetAtTime(v, now, 0.9);
    }
  }

  tick(now: number) {
    if (!this.reel) return;
    for (const [k, v, every] of SCENES[this.cur].now ?? []) {
      const d = this.due.get(k);
      if (d === undefined || d < now - 30) this.due.set(k, now + every * Math.random());
      else if (now >= d) {
        this.due.set(k, now + every * (0.4 + Math.random() * 1.4));
        const list = FX[k];
        const z = list[Math.floor(Math.random() * list.length)];
        const s = this.c.createBufferSource();
        const g = this.c.createGain();
        s.buffer = this.reel.b;
        s.playbackRate.value = 0.85 + Math.random() * 0.35;
        g.gain.value = v * (0.4 + Math.random() * 0.6);
        let tail: AudioNode = s.connect(g);
        if (this.c.createStereoPanner) {
          const p = this.c.createStereoPanner();
          p.pan.value = Math.random() * 1.5 - 0.75;
          tail = tail.connect(p);
        }
        tail.connect(this.dest);
        s.onended = () => tail.disconnect();
        s.start(now, z.o + this.reel.off, z.d);
      }
    }
  }
}
