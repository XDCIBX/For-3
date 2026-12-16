import { inflateSync } from 'fflate';
import { Room, type C2S, type HeroClass, type S2C } from '@game/shared';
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

  /** Текст прошлого сжатого снимка — словарь для следующего (см. SnapshotPacker на сервере). */
  private prevSnap: Uint8Array | null = null;
  private dec = new TextDecoder();

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    ws.onmessage = (ev) => {
      let m: S2C;
      try {
        if (typeof ev.data === 'string') m = JSON.parse(ev.data);
        else {
          // Сжатый снимок: байт 0 — сжат ли со словарём (прошлым снимком), дальше deflate-raw
          const b = new Uint8Array(ev.data as ArrayBuffer);
          if (b[0] === 1 && !this.prevSnap) return;
          const text = inflateSync(b.subarray(1), b[0] === 1 ? { dictionary: this.prevSnap!.subarray(-32768) } : undefined);
          this.prevSnap = text;
          m = JSON.parse(this.dec.decode(text));
        }
      } catch {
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
    this.pingTimer = window.setInterval(() => this.send({ t: 'ping', c: performance.now() }), 2000);
    this.send({ t: 'ping', c: performance.now() });
  }

  static open(url: string, timeoutMs = 8000): Promise<WsConnection> {
    return new Promise((resolve, reject) => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        reject(new Error(t('net.badAddress')));
        return;
      }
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
    // При входе в комнату сообщаем, что понимаем сжатые разностные снимки
    if (msg.t === 'create' || msg.t === 'join' || msg.t === 'rejoin') msg = { ...msg, z: 1 };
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
  rtt = 0;
  onMessage: (m: S2C) => void = () => {};
  onClose: (reason: string) => void = () => {};
  private room: Room;
  private pid = '';
  private timer = 0;
  private acc = 0;
  private last = performance.now();

  constructor(name: string, opts: { endgame?: boolean; cls?: HeroClass } = {}) {
    this.room = new Room('СОЛО');
    // Временная кнопка меню «Тест: открытый мир» — старт сразу после 25-й волны
    if (opts.endgame) this.room.game.testEndgame = true;
    // ?round=5 — начать одиночную игру с указанного раунда (удобно для проверки ПвП и боссов)
    const r = Number(new URLSearchParams(window.location.search).get('round'));
    if (r > 1) this.room.game.startRound = r;
    queueMicrotask(() => {
      this.room.join(name, {
        send: (m) => {
          if (m.t === 'welcome') this.pid = m.id;
          this.onMessage(m);
        },
      });
      // Проверка эндгейма: без лобби — боты уже добавлены при входе, сразу старт
      if (opts.endgame) {
        if (opts.cls) this.send({ t: 'pick', cls: opts.cls });
        this.send({ t: 'ready', v: true });
        this.send({ t: 'start' });
      }
    });
    this.timer = window.setInterval(() => {
      const now = performance.now();
      this.acc += Math.min(250, now - this.last);
      this.last = now;
      while (this.acc >= 50) {
        this.acc -= 50;
        try {
          this.room.step();
        } catch (e) {
          reportOnce('симуляция', e);
        }
      }
    }, 16);
  }

  send(msg: C2S) {
    if (this.pid) this.room.handle(this.pid, msg);
  }

  close() {
    clearInterval(this.timer);
  }
}
