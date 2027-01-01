import { inflateSync } from 'fflate';
import { Room, WIRE, WireDecoder, type C2S, type HeroClass, type S2C, type Save } from '@game/shared';
import { reportOnce } from '../report';
import { t } from '../i18n';

export interface Connection {
  readonly local: boolean;
  rtt: number;
  send(msg: C2S): void;
  close(): void;
  onMessage: (m: S2C) => void;
  onClose: (reason: string) => void;
}

/** Подключение к игровому серверу по WebSocket. */
export class WsConnection implements Connection {
  readonly local = false;
  rtt = 0.08;
  onMessage: (m: S2C) => void = () => {};
  onClose: (reason: string) => void = () => {};
  private ws: WebSocket;
  private pingTimer = 0;
  private closedByUs = false;
  private gotPong = false;

  /** Двоичные снимки (shared/src/sim/wire.ts) — если сервер их умеет; иначе — сжатый текст прежнего вида. */
  private wire: WireDecoder | null = null;
  /** Текст прошлого сжатого снимка — словарь для следующего (см. SnapshotPacker на сервере). */
  private prevSnap: Uint8Array | null = null;
  private dec = new TextDecoder();

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    ws.onmessage = (ev) => {
      let m: S2C;
      try {
        if (typeof ev.data === 'string') {
          m = JSON.parse(ev.data);
          if (m.t === 'welcome') this.wire = m.z === WIRE ? new WireDecoder() : null;
        } else if (this.wire) {
          const s = this.wire.decode(new Uint8Array(ev.data as ArrayBuffer));
          if (!s) return;
          m = s;
        } else {
          // Сжатый снимок: байт 0 — сжат ли со словарём (прошлым снимком), дальше deflate-raw
          const b = new Uint8Array(ev.data as ArrayBuffer);
          if (b[0] === 1 && !this.prevSnap) return;
          const text = inflateSync(b.subarray(1), b[0] === 1 ? { dictionary: this.prevSnap!.subarray(-32768) } : undefined);
          this.prevSnap = text;
          m = JSON.parse(this.dec.decode(text));
        }
      } catch (e) {
        // Сбились — начинаем заново с полного снимка
        if (this.wire && typeof ev.data !== 'string') {
          reportOnce('снимок', e);
          this.wire = new WireDecoder();
          this.send({ t: 'resync' });
        }
        return;
      }
      if (m.t === 'pong') {
        const r = (performance.now() - m.c) / 1000;
        this.rtt = this.gotPong ? this.rtt * 0.7 + r * 0.3 : r;
        this.gotPong = true;
        return;
      }
      this.onMessage(m);
    };
    ws.onclose = () => {
      clearInterval(this.pingTimer);
      if (!this.closedByUs) this.onClose(t('net.lost'));
    };
    this.pingTimer = window.setInterval(() => {
      // Свёрнутой игре задержка не нужна (живость соединения сервер проверяет сам)
      if (!document.hidden) this.send({ t: 'ping', c: performance.now() });
    }, 5000);
    this.send({ t: 'ping', c: performance.now() });
  }

  static open(url: string, timeoutMs = 8000, signal?: AbortSignal): Promise<WsConnection> {
    return new Promise((resolve, reject) => {
      let ws: WebSocket;
      if (signal?.aborted) return reject(new Error('aborted'));
      try {
        ws = new WebSocket(url);
      } catch {
        // Такого адреса быть не может — повторять незачем
        reject(Object.assign(new Error(t('net.badAddress')), { fatal: true }));
        return;
      }
      signal?.addEventListener('abort', () => {
        if (ws.readyState === WebSocket.OPEN) return;
        clearTimeout(timer);
        ws.onopen = ws.onerror = null;
        ws.close();
        reject(new Error('aborted'));
      });
      const timer = setTimeout(() => {
        if (ws.readyState === WebSocket.OPEN) return;
        ws.close();
        reject(new Error(t('net.noAnswer')));
      }, timeoutMs);
      ws.onopen = () => {
        clearTimeout(timer);
        resolve(new WsConnection(ws));
      };
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error(t('net.cantConnect')));
      };
    });
  }

  send(msg: C2S) {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    // Ход героя — самое частое сообщение: два байта вместо строки
    if (msg.t === 'in' && this.wire) return this.ws.send(new Int8Array([Math.round(msg.mx * 100), Math.round(msg.mz * 100)]));
    // При входе в комнату сообщаем, что понимаем двоичные снимки
    if (msg.t === 'create' || msg.t === 'join' || msg.t === 'rejoin') msg = { ...msg, z: WIRE };
    this.ws.send(JSON.stringify(msg));
  }

  close() {
    this.closedByUs = true;
    clearInterval(this.pingTimer);
    this.ws.close();
  }
}

/** Локальная игра: та же комната и симуляция, но прямо в приложении (без сети). */
export class LocalConnection implements Connection {
  readonly local = true;
  /** «Тест: выбор пути»: герои выбираются в лобби, дальше — как после 10-й волны. */
  readonly testPath: boolean;
  rtt = 0;
  onMessage: (m: S2C) => void = () => {};
  onClose: (reason: string) => void = () => {};
  private room: Room;
  private pid = '';
  private timer = 0;
  private acc = 0;
  private closed = false;
  private last = performance.now();

  /** save — продолжить сохранённую игру: с точного места, а если оно от другой версии игры — с контрольной точки. */
  constructor(name: string, opts: { endgame?: boolean; path?: boolean; cls?: HeroClass; save?: Save } = {}) {
    this.room = new Room('СОЛО', opts.save?.seed);
    let token = '';
    if (opts.save) {
      let ok = false;
      try {
        ok = this.room.game.restore(opts.save);
      } catch (e) {
        reportOnce('сохранение', e);
        this.room = new Room('СОЛО', opts.save.seed);
      }
      if (ok) token = [...this.room.game.players.values()].find((p) => !p.bot)?.token ?? '';
      if (!token) {
        if (ok) this.room = new Room('СОЛО', opts.save.seed);
        this.room.game.load(opts.save);
      }
    }
    // Временная кнопка меню «Тест: открытый мир» — старт сразу после 25-й волны
    if (opts.endgame) this.room.game.testEndgame = true;
    this.testPath = this.room.game.testPath = !!opts.path;
    // ?round=5 — начать одиночную игру с указанного раунда (удобно для проверки ПвП и боссов)
    const r = Number(new URLSearchParams(window.location.search).get('round'));
    if (r > 1) this.room.game.startRound = r;
    queueMicrotask(() => {
      if (this.closed) return;
      const me = {
        send: (m: S2C) => {
          if (m.t === 'welcome') this.pid = m.id;
          this.onMessage(m);
        },
      };
      if (token) this.room.rejoin(token, me);
      else this.room.join(name, me, opts.cls);
      if (opts.save && !token) {
        this.send({ t: 'ready', v: true });
        this.send({ t: 'start' });
      }
      // Проверка эндгейма: без лобби — боты уже добавлены при входе, сразу старт
      if (opts.endgame) {
        if (opts.cls) this.send({ t: 'pick', cls: opts.cls });
        this.send({ t: 'ready', v: true });
        this.send({ t: 'start' });
      }
    });
    this.arm();
  }

  /** Просыпаемся ровно к следующему тику (на паузе — изредка), а не 60 раз в секунду вхолостую. */
  private arm() {
    clearTimeout(this.timer);
    if (this.closed) return;
    const wait = this.room.game.paused ? 250 : Math.max(1, 50 - this.acc - (performance.now() - this.last));
    this.timer = window.setTimeout(() => {
      this.run();
      this.arm();
    }, wait);
  }

  private run() {
    const now = performance.now();
    this.acc += Math.min(250, now - this.last);
    this.last = now;
    if (this.room.game.paused) this.acc = Math.min(this.acc, 50);
    // Таймер браузера может сработать на миллисекунду раньше
    while (this.acc >= 49) {
      this.acc -= 50;
      try {
        this.room.step();
      } catch (e) {
        reportOnce('симуляция', e);
      }
    }
  }

  send(msg: C2S) {
    if (!this.pid) return;
    const paused = this.room.game.paused;
    this.room.handle(this.pid, msg);
    // На паузе таймер спит — откликаемся сразу
    if (paused) {
      this.acc = 50;
      this.last = performance.now();
      this.arm();
    }
  }

  /** Сохранение прямо сейчас, вместе с точным местом. */
  save(): Save | null {
    try {
      return this.room.game.save();
    } catch (e) {
      reportOnce('сохранение', e);
      return null;
    }
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
  }
}
