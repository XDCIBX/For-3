import type { Snapshot } from '../protocol';

/**
 * Разностные снимки для сети. Каждый снимок по-прежнему перечисляет все объекты (кто исчез из списка —
 * исчез из игры), но у объекта, который был и в прошлом снимке, остаются только `id` и то, чего клиент не
 * может вычислить сам:
 *  - обычные поля — если изменились;
 *  - поля, которые меняются равномерно (координаты идущего, перезарядки, срок жизни), — если пошли не так,
 *    как в прошлый тик: клиент продолжает их сам (`predict`). Допуск — цена округления, на глаз не видно;
 *  - поворот — если ушёл больше чем на полтора градуса;
 *  - снаряжение, характеристики, поселение, товар лавки — только когда действительно поменялись.
 *
 * Целиком всё уходит в полном снимке — после входа или возврата игрока (`reset`). Соединение — WebSocket, снимки
 * не теряются и не меняются местами, поэтому кодировщик точно знает, что сейчас у клиента.
 *
 * Сервер делает один текст на комнату и сжимает его один раз — чем короче снимок, тем меньше трафика и работы
 * процессору. Клиент восстанавливает полные записи в `decodeSnapshot` (ClientState.apply).
 */

type Entry = { id: string | number } & Record<string, unknown>;
type Lists = Record<string, Entry[] | undefined>;
const LISTS = ['P', 'M', 'S', 'R', 'Z'] as const;

/** Поля, которые клиент продолжает сам: значение + то же изменение, что в прошлый тик. */
const LINEAR: Record<string, readonly string[]> = { P: ['x', 'z', 'cd', 'rs'], M: ['x', 'z'], S: ['x', 'z', 'l'], R: ['x', 'z'], Z: ['t'] };
/** Редкие и громоздкие поля игрока: сравниваются по содержимому. */
const HEAVY = new Set(['eq', 'stats', 'town', 'pk', 'of']);
/** Ключ, без которого запись объекта неполна. */
const REQUIRED: Record<string, string> = { P: 'c', M: 'k', S: 'k', R: 'k', Z: 'k' };
const TOL = 0.0101;
const TOL_ROT = 0.026;

/** Запись этого же объекта тиком раньше (есть только у записей, полученных из соседних тиков). */
const before = new WeakMap<object, Entry>();

const r2 = (v: number) => Math.round(v * 100) / 100;

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }
  return false;
}

function near(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= TOL;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    // Ноль перезарядки — «умение готово»: он должен прийти точно
    for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > TOL || (a[i] === 0) !== (b[i] === 0)) return false;
    return true;
  }
  return a === b;
}

/** Чего клиент ждёт от поля в следующем тике: v — сейчас, old — тиком раньше. Кодировщик и клиент считают одинаково. */
function predict(v: unknown, old: unknown): unknown {
  if (old === undefined) return v;
  if (typeof v === 'number') return typeof old === 'number' ? r2(v + v - old) : v;
  if (Array.isArray(v) && Array.isArray(old) && v.length === old.length) return v.map((x, i) => Math.max(0, r2(x + x - (old as number[])[i])));
  return v;
}

/** Клиент: запись объекта на следующем снимке, если от сервера пришли только поля `d`. */
function advance(kind: string, base: Entry, d: Entry, next: boolean): Entry {
  const e: Entry = Object.assign({}, base);
  if (next) {
    const old = before.get(base);
    if (old) for (const f of LINEAR[kind]) if (f in base) e[f] = predict(base[f], old[f]);
  }
  Object.assign(e, d);
  if (next) {
    before.set(e, base);
    // Память — только на один тик назад
    before.delete(base);
  }
  return e;
}

/** Что сейчас у клиентов об одном объекте. */
interface Known {
  /** Последняя запись симуляции (обычные поля у клиента такие же). */
  e: Entry;
  /** Поля из LINEAR, как их видит клиент, и они же тиком раньше. */
  lin: unknown[];
  old: unknown[] | null;
  /** Поворот, который видит клиент. */
  r: unknown;
}

/** Кодировщик одной комнаты: помнит, что сейчас у клиентов. */
export class DeltaEncoder {
  private prev: Record<string, Map<string | number, Known>> = {};
  private heavy = new Map<string, string>();
  private tick = -1;
  private fresh = true;

  /** Вошёл новый клиент: следующий полный снимок комнаты уйдёт целиком. */
  reset() {
    this.fresh = true;
  }

  encode(s: Snapshot): Snapshot {
    const whole = this.fresh && s.full;
    if (whole) {
      this.fresh = false;
      this.heavy.clear();
    }
    const next = s.tick - this.tick === 1;
    this.tick = s.tick;
    const out = { ...s, full: whole } as unknown as Record<string, unknown>;
    for (const k of LISTS) {
      const list = (s as unknown as Lists)[k];
      if (!list) continue;
      const had = this.prev[k];
      const now = new Map<string | number, Known>();
      const res: Entry[] = new Array(list.length);
      const linear = LINEAR[k];
      const main = REQUIRED[k];
      const turn = k !== 'Z';
      for (let i = 0; i < list.length; i++) {
        const e = k === 'P' ? this.light(list[i]) : list[i];
        const p = whole ? undefined : had?.get(e.id);
        // Новый объект или сменилось ключевое поле (игрок выбрал другого героя) — запись целиком
        if (!p || e[main] !== p.e[main]) {
          now.set(e.id, { e, lin: linear.map((f) => e[f]), old: null, r: e.r });
          res[i] = e;
          continue;
        }
        const d: Entry = { id: e.id };
        const lin: unknown[] = new Array(linear.length);
        for (let j = 0; j < linear.length; j++) {
          const f = linear[j];
          const guess = next && p.old ? predict(p.lin[j], p.old[j]) : p.lin[j];
          if (near(e[f], guess)) lin[j] = guess;
          else d[f] = lin[j] = e[f];
        }
        let r = e.r;
        for (const f in e) {
          if (f === 'id' || linear.includes(f)) continue;
          if (turn && f === 'r') {
            if (Math.abs((e.r as number) - (p.r as number)) <= TOL_ROT) r = p.r;
            else d.r = e.r;
          } else if (HEAVY.has(f) || !same(e[f], p.e[f])) d[f] = e[f]; // HEAVY в записи — значит, изменились (см. light)
        }
        res[i] = d;
        now.set(e.id, { e, lin, old: next ? p.lin : null, r });
      }
      this.prev[k] = now;
      out[k] = res;
    }
    // Товар лавки повторяется в каждом полном снимке комнаты — в сеть уходит, только когда сменился
    if (s.shop && !this.changed('shop', s.shop)) delete out.shop;
    // В фазах без лавки клиент забывает товар — при следующем входе он нужен снова
    if (s.ph !== 'tavern' && s.ph !== 'world') this.heavy.delete('shop');
    if (s.df && !this.changed('df', s.df)) delete out.df;
    return out as unknown as Snapshot;
  }

  /** Запись игрока без снаряжения, характеристик и поселения, если у клиентов они уже есть. */
  private light(e: Entry): Entry {
    if (e.eq === undefined && e.stats === undefined && e.town === undefined && e.pk === undefined) return e;
    const r: Entry = { id: e.id };
    for (const f in e) if (!HEAVY.has(f) || (e[f] !== undefined && this.changed(`${e.id}|${f}`, e[f]))) r[f] = e[f];
    return r;
  }

  private changed(key: string, v: unknown): boolean {
    const text = JSON.stringify(v);
    if (this.heavy.get(key) === text) return false;
    this.heavy.set(key, text);
    return true;
  }
}

/**
 * Восстановить полные записи по прошлому (уже восстановленному) снимку. Записи без базы пропускаются до
 * ближайшего полного снимка. Полные снимки и снимки старого формата проходят как есть.
 */
export function decodeSnapshot(s: Snapshot, prev: Snapshot | null): Snapshot {
  const S = s as unknown as Lists;
  const P = prev as unknown as Lists | null;
  const next = !!prev && s.tick - prev.tick === 1;
  for (const k of LISTS) {
    const list = S[k];
    if (!list) continue;
    let base: Map<string | number, Entry> | null = null;
    const res: Entry[] = [];
    for (const e of list) {
      // Запись с ключевым полем — полная (новый объект или полный снимок)
      if (e[REQUIRED[k]] !== undefined) {
        res.push(e);
        continue;
      }
      if (!base) {
        base = new Map();
        for (const q of P?.[k] ?? []) base.set(q.id, q);
      }
      const b = base.get(e.id);
      if (b) res.push(advance(k, b, e, next));
    }
    S[k] = res;
  }
  return s;
}
