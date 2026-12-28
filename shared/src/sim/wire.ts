import type { Snapshot } from '../protocol';

/**
 * Двоичные снимки для сети — в 2–3 раза короче сжатого текста (delta.ts + deflate) и дешевле для процессора.
 *
 * Кодировщик и клиент держат одну и ту же картину игры и одинаково продолжают её: идущий идёт дальше, перезарядки
 * тают. В сеть уходит только то, что вышло иначе, и пишется это арифметическим кодером: у каждого поля своя
 * статистика, поэтому обычное («этот моб снова не изменился») стоит сотые доли бита, а редкое — дороже. Имена
 * полей, виды мобов и названия событий передаются один раз — при первом появлении.
 *
 * Код один на обе стороны: `bit(ctx, b)` на сервере записывает `b`, на клиенте возвращает прочитанное; всё остальное
 * (счётчики, словари, предсказание) идёт одинаково, поэтому разойтись им негде. Соединение — WebSocket: сообщения не
 * теряются и не меняются местами. Новый игрок или пропуск снимков — `reset`: следующий полный снимок начинает всё
 * с чистого листа. Поля снимка описывать здесь не нужно: незнакомое поле кодировщик объявит сам.
 *
 * Точность как у delta.ts: координаты, сроки и перезарядки — в пределах сотой, поворот — полтора градуса.
 * Формат изменился — поднять номер `WIRE` (клиент сообщает его при входе).
 */
export const WIRE = 3;

type Dict = Record<string, unknown>;
const LISTS = ['P', 'M', 'S', 'R', 'Z'] as const;
/** Поля, которые клиент продолжает сам. */
const LINEAR: Record<string, readonly string[]> = { P: ['x', 'z', 'cd', 'rs'], M: ['x', 'z'], S: ['x', 'z', 'l'], R: ['x', 'z'], Z: ['t'], '': ['tmr'] };
/** Есть только в полных снимках: нет в снимке — значит, не менялось. */
const HEAVY = new Set(['eq', 'stats', 'town', 'pk', 'of', 'shop', 'df']);
/** Вид объекта: новый описывается отличиями от прошлого такого же. */
const KIND: Record<string, string> = { P: 'c', M: 'k', S: 'k', R: 'k', Z: 'k' };
const TOL = 0.0101;
const TOL_ROT = 0.026;

const r2 = (v: number) => Math.round(v * 100) / 100;
const cents = (v: unknown) => (typeof v === 'number' ? Math.round(v * 100) : 0);
const whole = (v: unknown) => (typeof v === 'number' ? Math.round(v) : 0);

function near(a: number, b: number): boolean {
  // Ноль перезарядки — «умение готово»: он должен прийти точно
  return a === b || (Math.abs(a - b) <= TOL && (a === 0) === (b === 0));
}

/** Одинаковы ли значения для игры (undefined и отсутствие поля — одно и то же). */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false;
    return true;
  }
  for (const k in a) if (!same((a as Dict)[k], (b as Dict)[k])) return false;
  for (const k in b) if ((b as Dict)[k] !== undefined && (a as Dict)[k] === undefined) return false;
  return true;
}

// ------------------------------------------------------------------ арифметический кодер

/** Скорость привыкания: новый счётчик верит первым случаям, старый меняется медленно. */
const RATE = Array.from({ length: 256 }, (_, n) => 1 / (n + 1.6));

class Coder {
  private p = new Uint16Array(4096);
  private n = new Uint8Array(4096);
  private size = 0;
  private x1 = 0;
  private x2 = 0xffffffff;
  private x = 0;
  private buf: Uint8Array = new Uint8Array(1024);
  private pos = 0;
  private over = 0;

  constructor(readonly enc: boolean) {}

  /** Место под k счётчиков. */
  alloc(k: number): number {
    const at = this.size;
    this.size += k;
    if (this.size > this.p.length) {
      const p = new Uint16Array(this.size * 2);
      p.set(this.p);
      this.p = p;
      const n = new Uint8Array(this.size * 2);
      n.set(this.n);
      this.n = n;
    }
    this.p.fill(32768, at, this.size);
    this.n.fill(0, at, this.size);
    return at;
  }
  wipe() {
    this.size = 0;
  }

  begin(data?: Uint8Array) {
    this.x1 = 0;
    this.x2 = 0xffffffff;
    this.pos = this.over = 0;
    if (data) {
      this.buf = data;
      this.x = 0;
      for (let i = 0; i < 4; i++) this.x = ((this.x << 8) | this.next()) >>> 0;
    }
  }
  private next(): number {
    if (this.pos < this.buf.length) return this.buf[this.pos++];
    // Сообщение кончилось, а клиент всё читает — значит, сбился
    if (++this.over > 64) throw new Error('снимок оборван');
    return 0;
  }
  private put(b: number) {
    if (this.pos === this.buf.length) {
      const n = new Uint8Array(this.pos * 2);
      n.set(this.buf);
      this.buf = n;
    }
    this.buf[this.pos++] = b;
  }
  /** Последние байты; нули в конце не нужны — их дочитает клиент. */
  finish(): Uint8Array {
    let v = 0;
    for (let k = 0; k < 4; k++) {
      const unit = 2 ** (32 - 8 * k);
      v = Math.ceil(this.x1 / unit) * unit;
      if (v <= this.x2) break;
      v = this.x1;
    }
    for (let s = 24; s >= 0; s -= 8) this.put((v >>> s) & 255);
    while (this.pos && !this.buf[this.pos - 1]) this.pos--;
    return this.buf.slice(0, this.pos);
  }

  /** Бит с известной вероятностью единицы (p из 65536). */
  fixed(p: number, b: number): number {
    const mid = this.x1 + Math.floor(((this.x2 - this.x1) * p) / 65536);
    if (!this.enc) b = this.x <= mid ? 1 : 0;
    if (b) this.x2 = mid;
    else this.x1 = mid + 1;
    while (((this.x1 ^ this.x2) & 0xff000000) === 0) {
      if (this.enc) this.put(this.x2 >>> 24);
      else this.x = ((this.x << 8) | this.next()) >>> 0;
      this.x1 = (this.x1 << 8) >>> 0;
      this.x2 = ((this.x2 << 8) | 255) >>> 0;
    }
    return b;
  }
  /** Бит со своим счётчиком. */
  bit(ctx: number, b: number): number {
    const p = this.p[ctx];
    b = this.fixed(p, b);
    const n = this.n[ctx];
    const q = p + ((b ? 65535 : 0) - p) * RATE[n];
    this.p[ctx] = q < 48 ? 48 : q > 65488 ? 65488 : q;
    if (n < 60) this.n[ctx] = n + 1;
    return b;
  }
  /** Число из k бит деревом счётчиков (место — 2^k). */
  tree(ctx: number, k: number, v: number): number {
    let m = 1;
    for (let i = k - 1; i >= 0; i--) m = (m << 1) | this.bit(ctx + m, (v >>> i) & 1);
    return m - (1 << k);
  }
  /** Одно из n равновероятных. */
  even(n: number, v: number): number {
    let lo = 0;
    let hi = n;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.fixed(Math.floor(((mid - lo) / (hi - lo)) * 65536), v < mid ? 1 : 0)) hi = mid;
      else lo = mid;
    }
    return lo;
  }
}

// ------------------------------------------------------------------ узлы схемы

const enum T { Int, Cents, Known, Text, True, False, Null, List, Dict, Double, None }

/** Одно место в снимке (например, «здоровье моба»): его статистика, словарь строк и вложенные поля. */
class Node {
  /** Менялось ли: по двум прошлым разам. */
  readonly chg: number;
  readonly type: number;
  /** Числа: сколько бит, знак, старшие биты; два набора — после малого и после большого отличия. */
  private num = -1;
  big = 0;
  /** Поле бывает дробным: пишем в сотых. */
  frac = false;
  readonly words: string[] = [];
  private readonly at = new Map<string, number>();
  private readonly trees: number[] = [];
  last = 0;
  readonly keys: string[] = [];
  readonly kids: Node[] = [];
  private readonly has = new Map<string, Node>();
  more = -1;
  lin = false;
  rot = false;
  heavy = false;
  /** Объекты списка: номер передаётся отдельно. */
  owned = false;
  /** Прошлое событие этого вида; прошлый новый объект каждого вида. */
  prev: Dict | undefined;
  tmpl: Map<unknown, Dict> | undefined;
  /** Откуда вернее брать место события: счёт промахов. */
  miss: number[] | undefined;

  constructor(readonly c: Coder) {
    this.chg = c.alloc(4);
    this.type = c.alloc(16);
  }
  get(key: string): Node | undefined {
    return this.has.get(key);
  }
  add(key: string): Node {
    const n = new Node(this.c);
    this.has.set(key, n);
    this.keys.push(key);
    this.kids.push(n);
    return n;
  }
  kid(key: string): Node {
    return this.has.get(key) ?? this.add(key);
  }
  child(i: number): Node {
    return this.kids[i] ?? this.add(String(i));
  }

  /** Целое со знаком. */
  int(v: number): number {
    const c = this.c;
    if (this.num < 0) this.num = c.alloc(2 * 192);
    const at = this.num + (this.big ? 192 : 0);
    let a = Math.abs(v);
    let k = 0;
    if (c.enc) {
      k = a ? 32 - Math.clz32(a) : 0;
      for (let i = 0; i < k; i++) c.bit(at + i, 1);
      if (k < 31) c.bit(at + k, 0);
    } else while (k < 31 && c.bit(at + k, 0)) k++;
    this.big = k > 4 ? 1 : 0;
    if (!k) return 0;
    const neg = c.bit(at + 32 + k, v < 0 ? 1 : 0);
    let m = 1;
    let ctx = 1;
    for (let i = k - 2; i >= 0; i--) {
      const b = (a >>> i) & 1;
      // Две старшие цифры ещё предсказуемы, младшие — шум
      const got = i >= k - 3 ? c.bit(at + 64 + k * 4 + ctx, b) : c.fixed(32768, b);
      ctx = ctx * 2 + got;
      m = m * 2 + got;
    }
    a = m;
    return neg ? -a : a;
  }

  private tree(old: number): number {
    const i = (old + 1) & 15;
    return (this.trees[i] ??= this.c.alloc(256));
  }
  /** Номер строки в словаре места, −1 — новая. */
  find(s: string): number {
    return this.at.get(s) ?? -1;
  }
  word(i: number, old: number): string {
    return this.words[(this.last = this.c.tree(this.tree(old), 8, i))];
  }
  learn(s: string) {
    if (this.words.length >= 255) {
      // Словарь полон (имена и номера без конца не повторяются) — начинаем заново
      this.words.length = 0;
      this.at.clear();
    }
    this.last = this.words.length;
    this.at.set(s, this.last);
    this.words.push(s);
  }
}

/** Объект списка, как его видит клиент. */
interface Known {
  e: Dict;
  /** Скорость полей LINEAR (за тик); null — ещё неизвестна. */
  vel: Record<string, number | number[]> | null;
  /** Менялось ли каждое поле два прошлых раза; any — объект целиком. */
  hist: Uint8Array;
  any: number;
}

class Wire {
  protected c: Coder;
  private root!: Node;
  private lists!: Record<string, Node>;
  private events!: Node;
  private letters = 0;
  protected known: Record<string, Map<string | number, Known>> = {};
  protected top: Known = blank({});
  protected tick = -1;
  /** Все, кто был или есть в этом снимке, — на них ссылаются события. */
  private all: Dict[] = [];
  private where = new Map<string | number, number>();
  /** Сколько здоровья у них убыло: обычно это и есть урон из событий. */
  private drop = new Map<string | number, number>();
  private lastId: string | number = 0;
  private lx = 0;
  private lz = 0;

  constructor(enc: boolean) {
    this.c = new Coder(enc);
    this.wipe();
  }

  private wipe() {
    this.c.wipe();
    this.letters = this.c.alloc(8 * 256);
    this.root = new Node(this.c);
    this.lists = {};
    for (const k of LISTS) {
      (this.lists[k] = new Node(this.c)).owned = true;
      this.known[k] = new Map();
    }
    this.events = new Node(this.c);
    this.top = blank({});
    this.tick = -1;
    this.lastId = 0;
    this.lx = this.lz = 0;
  }

  // ------------------------------------------------ значения

  private text(n: Node, s: string): string {
    const c = this.c;
    if (n.more < 0) n.more = c.alloc(32);
    const len = c.enc ? s.length : 0;
    let k = 0;
    while (c.bit(n.more + Math.min(k, 31), k < len ? 1 : 0)) {
      const prev = k ? s.charCodeAt(k - 1) : 0;
      let code = c.enc ? s.charCodeAt(k) : 0;
      if (c.fixed(1024, code > 255 ? 1 : 0)) {
        for (let i = 15; i >= 0; i--) code = (code & ~(1 << i)) | (c.fixed(32768, (code >> i) & 1) << i);
      } else code = c.tree(this.letters + (Math.min(prev, 255) >> 5) * 256, 8, code);
      if (!c.enc) s += String.fromCharCode(code);
      k++;
    }
    return s;
  }

  private str(n: Node, v: string, old: number): string {
    const i = this.c.enc ? n.find(v) : 0;
    // 255 — «новая строка»
    const w = n.word(i < 0 ? 255 : i, old);
    if (n.last !== 255) return w;
    v = this.text(n, this.c.enc ? v : '');
    n.learn(v);
    return v;
  }

  /** Записать значение: v — что нужно, ref — что клиент думает сейчас. Возвращает то, что получилось у клиента. */
  private val(n: Node, v: unknown, ref: unknown): unknown {
    const c = this.c;
    let t = T.None;
    if (c.enc) {
      if (typeof v === 'number') {
        if (!Number.isFinite(v)) t = T.Null;
        else if (Math.abs(v) > 2e7) t = T.Double;
        else if (Number.isInteger(v) && !n.frac) t = T.Int;
        else if (r2(v) === v) t = T.Cents;
        else t = T.Double;
      } else if (typeof v === 'string') t = T.Known;
      else if (v === true) t = T.True;
      else if (v === false) t = T.False;
      else if (v === null) t = T.Null;
      else if (Array.isArray(v)) t = T.List;
      else if (v !== undefined) t = T.Dict;
    }
    t = c.tree(n.type, 4, t);
    switch (t) {
      case T.Int:
        return whole(ref) + n.int(c.enc ? (v as number) - whole(ref) : 0);
      case T.Cents:
        n.frac = true;
        return (cents(ref) + n.int(c.enc ? cents(v) - cents(ref) : 0)) / 100;
      case T.Known:
        return this.str(n, v as string, typeof ref === 'string' ? n.find(ref) : -1);
      case T.True:
        return true;
      case T.False:
        return false;
      case T.Null:
        return null;
      case T.List: {
        const a = (v as unknown[]) ?? [];
        const r = Array.isArray(ref) ? ref : [];
        const len = r.length + n.int(a.length - r.length);
        if (len < 0 || len > 4096) throw new Error('снимок не сходится');
        const out: unknown[] = new Array(len);
        for (let i = 0; i < len; i++) out[i] = this.maybe(n.child(Math.min(i, 9)), a[i], r[i], 0);
        return out;
      }
      case T.Dict:
        return this.dict(n, (v as Dict) ?? {}, ref && typeof ref === 'object' && !Array.isArray(ref) ? (ref as Dict) : {});
      case T.Double:
        return this.double(v as number);
      default:
        return undefined;
    }
  }

  private double(v: number): number {
    F64[0] = v;
    for (let i = 0; i < 2; i++)
      for (let b = 31; b >= 0; b--) {
        const got = this.c.fixed(32768, (U32[i] >>> b) & 1);
        U32[i] = got ? U32[i] | (1 << b) : U32[i] & ~(1 << b);
      }
    return F64[0];
  }

  /** Значение, если оно изменилось; h — менялось ли в прошлые разы. */
  private maybe(n: Node, v: unknown, ref: unknown, h: number): unknown {
    return this.c.bit(n.chg + h, this.c.enc && !same(v, ref) ? 1 : 0) ? this.val(n, v, ref) : ref;
  }

  private dict(n: Node, v: Dict, ref: Dict): Dict {
    // Порядок полей — как был: новая карточка встаёт в конец
    const out: Dict = { ...ref };
    for (let i = 0; i < n.keys.length; i++) {
      const k = n.keys[i];
      const x = this.maybe(n.kids[i], v[k], ref[k], 0);
      if (x !== undefined) out[k] = x;
      else delete out[k];
    }
    this.fresh(n, v, (k, kid) => {
      const x = this.val(kid, v[k], ref[k]);
      if (x !== undefined) out[k] = x;
    });
    return out;
  }

  /** Поля, которых в этом месте ещё не встречалось. */
  private fresh(n: Node, v: Dict, each: (k: string, kid: Node) => void) {
    const c = this.c;
    if (n.more < 0) n.more = c.alloc(32);
    if (c.enc) {
      for (const k in v) {
        if (v[k] === undefined || (n.owned && k === 'id') || n.get(k)) continue;
        c.bit(n.more, 1);
        this.text(this.root, k);
        each(k, n.add(k));
      }
      c.bit(n.more, 0);
    } else
      while (c.bit(n.more, 0)) {
        const k = this.text(this.root, '');
        each(k, n.add(k));
      }
  }

  // ------------------------------------------------ объекты списков

  /** Чего клиент ждёт от поля через dt тиков. */
  protected guess(q: Known, k: string, dt: number): unknown {
    const v = q.e[k];
    const s = q.vel?.[k];
    if (s === undefined) return v;
    if (typeof v === 'number') return typeof s === 'number' ? r2(v + s * dt) : v;
    if (Array.isArray(v) && Array.isArray(s) && v.length === s.length) return v.map((x, i) => Math.max(0, r2((x as number) + s[i] * dt)));
    return v;
  }

  /** Обновить объект: в сеть — только то, что вышло не так, как ждал клиент. */
  private entity(list: string, n: Node, q: Known, v: Dict | null, dt: number) {
    const c = this.c;
    const e = q.e;
    const lin = LINEAR[list];
    // Клиент продолжает движение сам
    const next: Dict = {};
    for (const k of lin) if (e[k] !== undefined) next[k] = this.guess(q, k, dt);
    const size = n.keys.length;
    let news = 0;
    let extra = false;
    if (c.enc && v) {
      // Одним проходом: что изменилось и нет ли полей, которых раньше не было
      if (MOVED.length < size) MOVED = new Uint8Array(size + 32);
      let has = v.id === undefined ? 0 : 1;
      for (let i = 0; i < size; i++) {
        const k = n.keys[i];
        const kid = n.kids[i];
        const x = v[k];
        if (x !== undefined) has++;
        const ref = kid.lin && e[k] !== undefined ? next[k] : e[k];
        const b = x === ref ? 0 : this.moved(kid, x, ref) ? 1 : 0;
        MOVED[i] = b;
        news |= b;
      }
      if (Object.keys(v).length !== has) for (const k in v) if (v[k] !== undefined && k !== 'id' && !n.get(k)) extra = true;
    }
    const any = c.bit(n.type + q.any, news || extra ? 1 : 0);
    q.any = ((q.any << 1) | any) & 3;
    if (any) {
      if (q.hist.length < size) {
        const h = new Uint8Array(size + 8);
        h.set(q.hist);
        q.hist = h;
      }
      for (let i = 0; i < size; i++) {
        const kid = n.kids[i];
        const h = q.hist[i];
        const b = c.bit(kid.chg + h, c.enc ? MOVED[i] : 0);
        q.hist[i] = ((h << 1) | b) & 3;
        if (!b) continue;
        const k = n.keys[i];
        const ref = kid.lin && e[k] !== undefined ? next[k] : e[k];
        const x = kid.lin && Array.isArray(ref) ? this.series(kid, v?.[k] as number[], ref as number[]) : this.val(kid, v?.[k], ref);
        if (kid.lin) next[k] = x;
        else if (x === undefined) delete e[k];
        else e[k] = x;
      }
      if (n.more < 0) n.more = c.alloc(32);
      if (c.bit(n.more + 30, extra ? 1 : 0))
        this.fresh(n, v ?? {}, (k, kid) => {
          this.mark(list, k, kid);
          const x = this.val(kid, v?.[k], undefined);
          if (kid.lin) next[k] = x;
          else e[k] = x;
        });
    }
    const vel: NonNullable<Known['vel']> = q.vel ?? {};
    for (const k of lin) {
      const a = e[k];
      const b = next[k];
      if (typeof b === 'number') vel[k] = typeof a === 'number' ? (b - a) / dt : 0;
      else if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
        const s = vel[k];
        if (Array.isArray(s) && s.length === b.length) for (let i = 0; i < b.length; i++) s[i] = (b[i] - a[i]) / dt;
        else vel[k] = b.map((x, i) => (x - a[i]) / dt);
      } else delete vel[k];
      if (b !== undefined) e[k] = b;
    }
    q.vel = vel;
  }

  /** Ряд чисел (перезарядки): каждое — только если вышло не так, как ждали. */
  private series(n: Node, v: number[] | undefined, ref: number[]): unknown {
    const c = this.c;
    if (c.bit(n.type, c.enc && v?.length !== ref.length ? 1 : 0)) return this.val(n.kid('all'), v, ref);
    return ref.map((r, i) => {
      const kid = n.kid(String(i));
      return c.bit(kid.chg, c.enc && !near(v![i], r) ? 1 : 0) ? (this.val(kid, v?.[i], r) as number) : r;
    });
  }

  private moved(kid: Node, v: unknown, ref: unknown): boolean {
    if (kid.heavy && v === undefined) return false;
    if (kid.rot && typeof v === 'number' && typeof ref === 'number') return Math.abs(v - ref) > TOL_ROT;
    if (kid.lin) {
      if (typeof v === 'number' && typeof ref === 'number') return !near(v, ref);
      if (Array.isArray(v) && Array.isArray(ref)) return v.length !== ref.length || v.some((x, i) => !near(x as number, ref[i] as number));
    }
    return !same(v, ref);
  }
  private mark(list: string, k: string, kid: Node) {
    kid.lin = LINEAR[list].includes(k);
    kid.rot = k === 'r' && list !== 'Z' && list !== '';
    kid.heavy = HEAVY.has(k);
  }

  private born(list: string, n: Node, v: Dict | null): Known {
    const kk = KIND[list];
    const kid = n.kid(kk);
    const kind = this.val(kid, v?.[kk], n.prev?.[kk]);
    const ref = (n.tmpl ??= new Map()).get(kind) ?? {};
    const e: Dict = {};
    for (let i = 0; i < n.keys.length; i++) {
      const k = n.keys[i];
      if (k === kk) {
        e[k] = kind;
        continue;
      }
      const x = this.maybe(n.kids[i], v?.[k], ref[k], 0);
      if (x !== undefined) e[k] = x;
    }
    this.fresh(n, v ?? {}, (k, kid2) => {
      this.mark(list, k, kid2);
      e[k] = this.val(kid2, v?.[k], ref[k]);
    });
    n.tmpl.set(kind, { ...e });
    n.prev = e;
    const q = blank(e);
    // Снаряд летит туда, куда выпущен
    if (typeof e.vx === 'number' && typeof e.vz === 'number') q.vel = { x: e.vx * 0.05, z: e.vz * 0.05 };
    return q;
  }

  private list(name: string, now: Dict[] | null, dt: number): Dict[] {
    const c = this.c;
    const n = this.lists[name];
    const had = this.known[name];
    if (n.more < 0) n.more = c.alloc(32);
    const by = c.enc ? new Map(now!.map((e) => [e.id as string | number, e])) : null;
    let order = true;
    if (by) {
      // Обычно: прежние в прежнем порядке, новые — в конце. Иначе проще описать всех заново
      let i = 0;
      for (const id of had.keys()) if (by.has(id) && now![i++].id !== id) order = false;
      for (; i < now!.length; i++) if (had.has(now![i].id as string)) order = false;
    }
    const again = c.bit(n.more + 31, order ? 0 : 1);
    const out = new Map<string | number, Known>();
    for (const [id, q] of had) {
      const hp = q.e.hp;
      const ends = typeof q.e.l === 'number' ? q.e.l < 0.1 : typeof q.e.t === 'number' && q.e.t < 0.1;
      const v = by && !again ? by.get(id) ?? null : null;
      const alive = c.bit(n.more + 28 + (ends ? 1 : 0), v ? 1 : 0);
      if (alive) {
        this.entity(name, n, q, v, dt);
        out.set(id, q);
      }
      if (typeof hp === 'number') {
        const d = hp - (alive ? (q.e.hp as number) : 0);
        if (d > 0) this.drop.set(id, d);
      }
      this.link(id, q.e);
    }
    const rest = by ? now!.slice(out.size) : [];
    for (let i = 0; c.bit(n.more + Math.min(i, 7), i < rest.length ? 1 : 0); i++) {
      const v = c.enc ? rest[i] : null;
      const id = this.val(this.ids(name), v?.id, this.lists[name].last) as string | number;
      if (typeof id === 'number') this.lists[name].last = id + 1;
      const q = this.born(name, n, v);
      q.e = { id, ...q.e };
      out.set(id, q);
      this.link(id, q.e);
    }
    this.known[name] = out;
    if (c.enc) return [];
    const res: Dict[] = [];
    for (const q of out.values()) res.push({ ...q.e });
    return res;
  }
  private ids(name: string): Node {
    return this.root.kid(`#${name}`);
  }
  private link(id: string | number, e: Dict) {
    this.where.set(id, this.all.length);
    this.all.push(e);
  }

  // ------------------------------------------------ события

  private event(v: Dict | null, prev: Node | null): [Dict, Node] {
    const E = this.events;
    // Вид события; у эффектов — ещё и какой именно. Что было перед ним, тоже подсказывает
    const name = this.str(E, v?.e as string, prev ? E.find(prev.words[0]) : -1);
    let n = E.kid(name);
    if (!n.words.length) n.words.push(name);
    const out: Dict = { e: name };
    if (name === 'fx' || name === 'mdie' || name === 'hit') {
      const k = this.str(n.kid('k'), v?.k as string, -1);
      out.k = k;
      n = n.kid(`k:${k}`);
      if (!n.words.length) n.words.push(name);
    }
    const ref = n.prev ?? {};
    const field = (k: string, kid: Node) => {
      const x = this.part(kid, k, v?.[k], ref[k], out);
      if (x !== undefined) out[k] = x;
    };
    const known = n.keys.length;
    // Сперва «кто», затем «где» и «сколько»: место и урон видны по самому объекту
    for (let pass = 0; pass < 2; pass++)
      for (let i = 0; i < known; i++) {
        const k = n.keys[i];
        if (LATE.has(k) === !!pass) field(k, n.kids[i]);
      }
    this.fresh(n, v ? { ...v, e: undefined, k: name === 'fx' || name === 'mdie' || name === 'hit' ? undefined : v.k } : {}, field);
    n.prev = out;
    if (typeof out.x === 'number') {
      this.lx = out.x;
      this.lz = out.z as number;
    }
    return [out, n];
  }

  private part(n: Node, k: string, v: unknown, ref: unknown, ev: Dict): unknown {
    const c = this.c;
    // Есть ли поле в этом событии
    if (!c.bit(n.chg, v === undefined ? 0 : 1)) return undefined;
    if (k === 'id') {
      const at = c.enc ? this.where.get(v as string) ?? -1 : 0;
      if (n.more < 0) n.more = c.alloc(32);
      if (c.bit(n.more, at < 0 ? 1 : 0)) return this.val(n, v, ref);
      if (!c.bit(n.more + 1, v === this.lastId ? 1 : 0)) this.lastId = this.all[c.even(this.all.length, at)].id as string | number;
      return this.lastId;
    }
    const x = k === 'x' || k === 'fx';
    if (x || k === 'z' || k === 'fz') {
      if (typeof v === 'number') v = r2(v);
      const f = x ? 'x' : 'z';
      const who = this.all[this.where.get(ev.id as string) ?? -1];
      const pid = this.all[this.where.get(ev.pid as string) ?? -1];
      const from = [who?.[f], pid?.[f], x ? this.lx : this.lz, ref];
      const miss = (n.miss ??= [0, 1, 2, 3]);
      let best = 3;
      for (let i = 0; i < 4; i++) if (from[i] !== undefined && miss[i] < miss[best]) best = i;
      const got = this.val(n, v, from[best] ?? 0) as number;
      for (let i = 0; i < 4; i++) miss[i] = miss[i] * 0.8 + (typeof from[i] === 'number' ? Math.min(20, Math.abs((from[i] as number) - got)) : 20);
      return got;
    }
    if (k === 'v' && ev.id !== undefined) {
      const d = this.drop.get(ev.id as string);
      const got = this.val(n, v, d ?? ref) as number;
      if (d !== undefined) {
        if (d - got > 0) this.drop.set(ev.id as string, d - got);
        else this.drop.delete(ev.id as string);
      }
      return got;
    }
    return this.val(n, v, ref);
  }

  // ------------------------------------------------ снимок целиком

  protected run(s: Snapshot | null, fresh: boolean): Snapshot | null {
    const c = this.c;
    // Чистый лист — в самом начале, до любых счётчиков
    if (c.fixed(64, fresh ? 1 : 0)) {
      this.wipe();
      fresh = true;
    } else {
      fresh = false;
      if (this.tick < 0) return null;
    }
    const src = s as unknown as Dict | null;
    this.all.length = 0;
    this.where.clear();
    this.drop.clear();
    const tick = this.tick + 1 + this.root.kid('#tick').int(s ? s.tick - this.tick - 1 : 0);
    const dt = Math.max(1, Math.min(8, tick - this.tick));
    this.tick = tick;
    const head: Dict | null = src ? { ...src } : null;
    if (head) for (const k of SKIP) head[k] = undefined;
    const top = this.root.kid('#top');
    this.entity('', top, this.top, head, dt);
    const out: Dict = c.enc ? {} : { t: 's', tick, ...this.top.e, full: fresh };
    for (const k of LISTS) out[k] = this.list(k, src ? (src[k] as Dict[]) : null, dt);
    const E = this.events;
    if (E.more < 0) E.more = c.alloc(32);
    const list = s?.E as unknown as Dict[] | undefined;
    const evs: Dict[] = [];
    let prev: Node | null = null;
    for (let i = 0; c.bit(E.more + 8 + Math.min(i, 7), list && i < list.length ? 1 : 0); i++) {
      const [e, n] = this.event(list ? list[i] : null, prev);
      prev = n;
      if (!c.enc) evs.push(e);
    }
    out.E = evs;
    // Метка конца: сбившийся клиент почти наверняка прочтёт не то — и попросит начать заново
    if (!c.fixed(16384, 1)) throw new Error('снимок не сходится');
    return out as unknown as Snapshot;
  }
}

/** Уходит отдельно от прочих полей снимка. */
const SKIP = ['t', 'tick', 'full', 'E', ...LISTS];
const LATE = new Set(['x', 'z', 'fx', 'fz', 'v']);
/** Какие поля объекта изменились — общий черновик кодировщика. */
let MOVED = new Uint8Array(64);
const F64 = new Float64Array(1);
const U32 = new Uint32Array(F64.buffer);
/** На сколько метров клиент может промахнуться в промолчанном тике. */
const SLACK = 0.05;
const blank = (e: Dict): Known => ({ e, vel: null, hist: new Uint8Array(40), any: 0 });

/** Кодировщик комнаты: один на всех игроков, получает каждый снимок по порядку. */
export class WireEncoder extends Wire {
  private anew = true;
  constructor() {
    super(true);
  }
  /** Вошёл новый клиент или кто-то пропустил снимки: следующий полный снимок начнёт всё с начала. */
  reset() {
    this.anew = true;
  }
  /** Чистый ли это лист: клиенту, который ждёт начала, подходит только такой. */
  started = false;
  /** Можно ли промолчать: событий нет, а движение клиент и сам продолжит почти так же (разница на глаз не видна). */
  quiet(s: Snapshot): boolean {
    if (this.anew || s.E.length || s.tick - this.tick > 3) return false;
    const dt = s.tick - this.tick;
    const top = s as unknown as Dict;
    for (const k in this.top.e) if (k !== 'tmr' && !(HEAVY.has(k) && top[k] === undefined) && !same(this.top.e[k], top[k])) return false;
    for (const k in top) if (top[k] !== undefined && !(k in this.top.e) && !SKIP.includes(k)) return false;
    for (const k of LISTS) {
      const now = top[k] as Dict[];
      const had = this.known[k];
      if (now.length !== had.size) return false;
      let i = 0;
      for (const [id, q] of had) {
        const v = now[i++];
        if (v.id !== id) return false;
        for (const f in v) {
          const a = v[f];
          const b = q.e[f];
          if (a === undefined && HEAVY.has(f)) continue;
          if (LINEAR[k].includes(f)) {
            const g = this.guess(q, f, dt);
            if (typeof a === 'number' && typeof g === 'number') {
              if (Math.abs(a - g) > SLACK) return false;
            } else if (!Array.isArray(a) || !Array.isArray(g) || a.length !== g.length || a.some((x, j) => Math.abs(x - g[j]) > 0.06)) return false;
          } else if (a === b) continue;
          else if (typeof a === 'number' && typeof b === 'number' && (f === 'hp' || f === 'sh' || (f === 'r' && k !== 'Z'))) {
            if (Math.abs(a - b) > (f === 'r' ? 0.2 : 4)) return false;
          } else if (!same(a, b)) return false;
        }
      }
    }
    return true;
  }
  encode(s: Snapshot): Uint8Array {
    this.started = this.anew && s.full;
    if (this.started) this.anew = false;
    this.c.begin();
    this.run(s, this.started);
    return this.c.finish();
  }
}

export class WireDecoder extends Wire {
  constructor() {
    super(false);
  }
  /** Снимок с полными записями; null — начало ещё не пришло. */
  decode(data: Uint8Array): Snapshot | null {
    this.c.begin(data);
    return this.run(null, false);
  }
}
