import { DT } from '../constants';
import type { C2S, GameMsg, S2C, Snapshot } from '../protocol';
import type { HeroClass } from '../types';
import type { Save } from './save';
import { Game, type Player } from './game';
import { DeltaEncoder } from './delta';
import { WireEncoder } from './wire';

export interface RoomClient {
  send(msg: S2C): void;
  /**
   * Снимок мира: `wire` — разностный (если комната его делает), `raw` — полный. Клиент без этого метода
   * получает полный снимок через send.
   */
  snapshot?(wire: Snapshot, raw: Snapshot): void;
  /** Клиент с двоичными снимками (wire.ts): `start` — снимок начинает поток с чистого листа. */
  binary?: ((data: Uint8Array, start: boolean) => void) | null;
}

/**
 * Комната: игра + подключённые клиенты. Используется и сервером,
 * и клиентом (одиночная игра с ботами без сети).
 */
export class Room {
  readonly code: string;
  readonly game: Game;
  readonly clients = new Map<string, RoomClient>();
  emptySince = 0;
  /** Разностные снимки (для сети): сервер включает, одиночная игра в браузере обходится без них. */
  private delta: DeltaEncoder | null;
  private wire: WireEncoder | null;
  /** Прошлый снимок промолчали: два подряд не пропускаем. */
  private hushed = false;
  /** Игрок что-то сделал — следующий снимок уйдёт сразу. */
  private poke = false;
  private sent = { ph: '', paused: false };
  /** Контрольная точка, которая уже есть у игроков. */
  private point: Save | null = null;

  constructor(code: string, seed?: number, opts: { delta?: boolean } = {}) {
    this.code = code;
    this.game = new Game(seed);
    this.delta = opts.delta ? new DeltaEncoder() : null;
    this.wire = opts.delta ? new WireEncoder() : null;
  }

  /** want — каким героем продолжать сохранённую игру. */
  join(name: string, client: RoomClient, want?: HeroClass): Player | string {
    const p = this.game.addPlayer(name, false, want);
    if (typeof p === 'string') return p;
    this.attach(p, client);
    return p;
  }

  rejoin(token: string, client: RoomClient): Player | string {
    const p = [...this.game.players.values()].find((q) => q.token === token && !q.bot);
    if (!p) return 'err.session';
    this.game.reconnect(p.id);
    this.attach(p, client);
    return p;
  }

  private attach(p: Player, client: RoomClient) {
    this.clients.set(p.id, client);
    this.resync();
    client.send({ t: 'welcome', id: p.id, code: this.code, token: p.token, seed: this.game.seed });
    if (this.point) client.send({ t: 'save', d: this.point });
  }

  leave(pid: string, client?: RoomClient) {
    if (client && this.clients.get(pid) !== client) return;
    this.clients.delete(pid);
    this.game.removePlayer(pid);
    if (this.clients.size === 0) this.emptySince = Date.now();
  }

  /** Следующий снимок — полный: вошёл новый клиент или кто-то пропустил снимки. */
  resync() {
    this.delta?.reset();
    this.wire?.reset();
    this.game.dirty = true;
    this.poke = true;
  }

  handle(pid: string, msg: C2S) {
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
    if (msg.t !== 'in') this.poke = true;
    this.game.handle(pid, msg as GameMsg);
  }

  step() {
    this.game.update(DT);
    if (this.game.point !== this.point) {
      this.point = this.game.point;
      // Сохранение раздаём всем: продолжить игру сможет любой из отряда
      if (this.point) {
        const m: S2C = { t: 'save', d: this.point };
        for (const c of this.clients.values()) c.send(m);
      }
    }
    if (!this.due()) return;
    const raw = this.game.snapshot();
    let bin = 0;
    let old = 0;
    for (const c of this.clients.values()) {
      if (c.binary) bin++;
      else if (c.snapshot) old++;
    }
    // Клиент продолжает движение сам: тик, в котором не случилось ничего нового, можно не посылать — картинка та же
    if (bin && bin === this.clients.size && !this.hushed && this.wire!.quiet(raw)) {
      this.hushed = true;
      return;
    }
    this.hushed = false;
    // Кодировщики помнят, что сейчас у клиентов, поэтому видят каждый посланный снимок
    const data = bin && this.wire ? this.wire.encode(raw) : null;
    const delta = old && this.delta ? this.delta.encode(raw) : raw;
    for (const c of this.clients.values()) {
      if (c.binary && data) c.binary(data, this.wire!.started);
      else if (c.snapshot) c.snapshot(delta, raw);
      else c.send(raw);
    }
  }

  /**
   * Нужен ли снимок на этом тике. В бою — каждый тик (20 в секунду). Там, где никто не двигается (лобби, таверна,
   * поселение, сборы, итоги, пауза), — 4 в секунду, а покупки, готовность, события и смена фазы — сразу же.
   */
  private due(): boolean {
    const g = this.game;
    const still = g.paused || STILL.has(g.phase);
    const news = this.poke || g.dirty || g.events.length > 0 || g.phase !== this.sent.ph || g.paused !== this.sent.paused;
    if (still && !news && g.tick % 5 !== 0) return false;
    this.poke = false;
    this.sent.ph = g.phase;
    this.sent.paused = g.paused;
    return true;
  }
}

/** Фазы, где герои стоят на месте. */
const STILL = new Set<string>(['lobby', 'perk', 'tavern', 'town', 'siege_prep', 'siege_shop', 'gameover']);

export function makeRoomCode(exists: (c: string) => boolean): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += alphabet[Math.floor(Math.random() * alphabet.length)];
    if (!exists(c)) return c;
  }
}
