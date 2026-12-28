import { cleanSave, type HeroClass, type Save } from '@game/shared';

/**
 * Сохранения игрока — в хранилище его браузера или приложения.
 * Автосохранение у каждой игры одно (новое сменяет старое), свои сохранения копятся; лишние, самые старые, уходят.
 */
export interface SaveEntry {
  key: string;
  auto: boolean;
  /** Когда сохранено. */
  t: number;
  /** Игра шла по сети: продолжать удобнее с друзьями. */
  net: boolean;
  /** Чьим героем играли. */
  me: HeroClass;
  s: Save;
}

const KEY = 'triom-saves';
const MAX_AUTO = 4;
const MAX_OWN = 6;

/** Хранилище недоступно (частный режим, запрет страницы) — сохранения живут, пока открыта игра. */
let memory: string | null = null;
let blocked = false;

function read(): SaveEntry[] {
  let raw = memory;
  if (!blocked)
    try {
      raw = localStorage.getItem(KEY);
    } catch {
      blocked = true;
    }
  try {
    const list = JSON.parse(raw ?? '[]');
    return Array.isArray(list) ? list.filter((e) => e && typeof e === 'object' && typeof e.key === 'string' && e.s && typeof e.s === 'object') : [];
  } catch {
    return [];
  }
}

/** false — записать на диск не вышло (места нет или хранилище закрыто). */
function write(list: SaveEntry[]): boolean {
  let text = JSON.stringify(list);
  memory = text;
  if (blocked) return false;
  for (;;) {
    try {
      localStorage.setItem(KEY, text);
      return true;
    } catch {
      // Кончилось место: оставляем контрольные точки, точное место — только у последнего сохранения
      const heavy = [...list].sort((a, b) => a.t - b.t).find((e) => e.s.live);
      if (!heavy) return false;
      list = list.map((e) => (e === heavy ? { ...e, s: { ...e.s, live: undefined } } : e));
      text = JSON.stringify(list);
    }
  }
}

/** Все сохранения, свежие — первыми. */
export function listSaves(): SaveEntry[] {
  return read()
    .flatMap((e) => {
      const s = cleanSave(e.s);
      return s ? [{ ...e, s }] : [];
    })
    .sort((a, b) => b.t - a.t);
}

function trim(list: SaveEntry[]): SaveEntry[] {
  const pick = (auto: boolean, n: number) => {
    const own = list.filter((e) => !!e.auto === auto).sort((a, b) => b.t - a.t);
    // Первыми уходят едва начатые игры: пара проб не вытеснит автосохранение на двадцатой волне
    while (own.length > n) {
      let i = own.length - 1;
      if (auto) for (let k = i; k > 0; k--) if (own[k].s.rd <= 2) { i = k; break; }
      own.splice(i, 1);
    }
    return own;
  };
  const keep = new Set([...pick(true, MAX_AUTO), ...pick(false, MAX_OWN)]);
  return list.filter((e) => keep.has(e));
}

export function putSave(s: Save, me: HeroClass, net: boolean, auto: boolean): boolean {
  const list = read();
  const key = auto ? `a-${s.id}` : `m-${Date.now().toString(36)}`;
  if (auto) {
    // Та же контрольная точка уже есть (вернулись в игру) — не затираем более точное место
    const old = list.find((e) => e.key === key);
    if (old && !s.live && old.s.at === s.at && old.s.rd === s.rd && JSON.stringify(old.s.rng) === JSON.stringify(s.rng)) return true;
  }
  return write(trim([...list.filter((e) => e.key !== key), { key, auto, t: Date.now(), net, me, s }]));
}

export function dropSave(key: string) {
  write(read().filter((e) => e.key !== key));
}

/** Игра пройдена — продолжать нечего. */
export const dropAuto = (id: string) => dropSave(`a-${id}`);

/** Отряд погиб: точное место не спасёт, остаётся начало волны. */
export function rewindAuto(id: string): SaveEntry | null {
  const list = read();
  const e = list.find((x) => x.key === `a-${id}`);
  if (!e) return null;
  delete e.s.live;
  e.s.ph = 'intro';
  write(list);
  return e;
}
