import { WsConnection } from './connection';

/**
 * Подключение к серверу, который может спать: бесплатные хостинги (например, Render) выключают его без игроков и
 * запускают заново при первом обращении — это занимает до минуты. Поэтому не сдаёмся после первой неудачи: будим
 * запросом /health и пробуем снова, пока сервер не ответит.
 */

/** Адрес в интернете (не в домашней сети и не на этом же компьютере). */
export function isRemote(server: string): boolean {
  // Проверка (dev, ?sleepy=1): считать сервер на этом компьютере спящим хостингом
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('sleepy')) return true;
  try {
    const h = new URL(server).hostname;
    return h.includes('.') && !/^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) && !h.endsWith('.local');
  } catch {
    return false;
  }
}

/** Проверка живости: true — игровой сервер ответил. Заодно этот запрос будит спящий сервер. */
async function ping(server: string, signal?: AbortSignal): Promise<boolean> {
  try {
    const u = new URL(server);
    u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
    u.pathname = '/health';
    u.search = '';
    const r = await fetch(u, { signal, cache: 'no-store', credentials: 'omit' });
    return r.ok && !!((await r.json()) as { ok?: boolean }).ok;
  } catch {
    return false;
  }
}

/** Разбудить сервер заранее, пока игрок в меню: к нажатию кнопки он, может быть, уже проснётся. */
export function nudge(server: string) {
  if (isRemote(server)) void ping(server);
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((res) => {
    const done = () => {
      clearTimeout(t);
      signal.removeEventListener('abort', done);
      res();
    };
    const t = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });

/** Сколько ждём пробуждения: сервер в интернете — две минуты, в домашней сети спать некому. */
const PATIENCE = { far: 120_000, near: 9_000 };

export async function openServer(url: string, signal: AbortSignal): Promise<WsConnection> {
  const far = isRemote(url);
  const until = performance.now() + (far ? PATIENCE.far : PATIENCE.near);
  let refused = 0;
  for (;;) {
    let alive = false;
    if (far) void ping(url, signal).then((ok) => (alive = ok));
    try {
      return await WsConnection.open(url, far ? 20_000 : 8_000, signal);
    } catch (e) {
      const err = e as Error & { fatal?: boolean };
      // Сервер отвечает, но соединение не принимает — это уже не сон, ждать нечего
      if (alive) refused++;
      if (signal.aborted || err.fatal || refused >= 3 || performance.now() > until) throw err;
    }
    await wait(far ? 2500 : 1200, signal);
    if (signal.aborted) throw new Error('aborted');
  }
}
