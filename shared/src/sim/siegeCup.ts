/**
 * Турнир осад. Первая осада — один герой штурмует город другого. Проигравший встречается с третьим, а победитель их осады
 * — с победителем первой: это финал, за первое место. Кто вернулся на поле, меняет роль: штурмовал — теперь обороняется.
 * Вдвоём — до двух побед. Вышедшего из игры не ждём: его соперник проходит дальше сам.
 */
export type SiegeStep = 'first' | 'second' | 'final';

export interface SiegePair {
  /** Кто штурмует. */
  a: string;
  /** Чей город. */
  d: string;
  k: SiegeStep;
}
export interface SiegeResult extends SiegePair {
  /** Город взят; null — осада ещё идёт. */
  win: boolean | null;
}

export const siegeWinner = (s: SiegeResult) => (s.win ? s.a : s.d);
export const siegeLoser = (s: SiegeResult) => (s.win ? s.d : s.a);

/** Следующая осада после сыгранных; null — турнир окончен. on — кто сейчас в игре. */
export function nextSiege(done: readonly SiegeResult[], on: readonly string[]): SiegePair | null {
  const first = done[0];
  if (!first || done.some((s) => s.k === 'final')) return null;
  const here = (id: string) => on.includes(id);
  const back = (id: string, foe: string, k: SiegeStep): SiegePair => {
    const last = [...done].reverse().find((s) => s.a === id || s.d === id);
    return last?.a === id ? { a: foe, d: id, k } : { a: id, d: foe, k };
  };
  const champ = siegeWinner(first);
  const lost = siegeLoser(first);
  const second = done.find((s) => s.k === 'second');
  if (!second) {
    const third = on.find((id) => id !== champ && id !== lost);
    if (third && here(lost)) return back(lost, third, 'second');
    if (third) return here(champ) ? back(champ, third, 'final') : null;
    return here(champ) && here(lost) ? back(lost, champ, 'second') : null;
  }
  const rival = siegeWinner(second);
  return rival !== champ && here(rival) && here(champ) ? back(champ, rival, 'final') : null;
}

/** Кто выбыл и ждать ничего не ждёт: проигравший второй осады (вдвоём — после неё ещё может быть решающая). */
export function siegeOut(done: readonly SiegeResult[], on: readonly string[]): string | null {
  const s = done[done.length - 1];
  if (!s || s.k === 'first' || s.win === null) return null;
  const l = siegeLoser(s);
  const n = nextSiege(done, on);
  return n && (n.a === l || n.d === l) ? null : l;
}

/** Места по итогам турнира — от первого к последнему. */
export function siegePlaces(done: readonly SiegeResult[], on: readonly string[], all: readonly string[]): string[] {
  const [first] = done;
  if (!first) return [];
  const second = done.find((s) => s.k === 'second');
  const final = done.find((s) => s.k === 'final');
  const out: string[] = [];
  if (final) out.push(siegeWinner(final), siegeLoser(final));
  else if (second) {
    // Финала не было: победитель один и тот же или один из финалистов ушёл
    const pair = [siegeWinner(first), siegeWinner(second)];
    if (!on.includes(pair[0]) && on.includes(pair[1])) pair.reverse();
    out.push(...pair, siegeLoser(second));
  } else out.push(siegeWinner(first), siegeLoser(first));
  return [...new Set([...out, ...all])];
}
