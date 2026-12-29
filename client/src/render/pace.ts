import type * as THREE from 'three';

/**
 * Сборка моделей с остановками. Форма или рисунок считается один раз и ложится в запас (memo). Когда на новое ушло
 * слишком много времени, сборка прерывается, а в следующий раз начинается сначала: всё посчитанное уже в запасе, и
 * она проходит дальше. Так любая модель делится на порции между кадрами — без генераторов в каждой функции.
 */
const PAUSE = Symbol('пауза');
/** Сколько мс нового можно посчитать за один заход; 0 — без остановок. */
let limit = 0;
let spent = 0;
let depth = 0;
let since = 0;
let drafts = 0;

/** Сейчас отдали заглушку вместо настоящей формы (примерка в sculptAhead): всё, что из неё посчитано, в запас не идёт. */
export const draft = () => void drafts++;

/** Взять из запаса или посчитать и положить туда. Все общие формы и рисунки — через эту функцию. */
export function memo<K, T>(cache: Map<K, T>, key: K, make: () => T): T {
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const outer = depth++ === 0;
  const before = drafts;
  if (outer) since = performance.now();
  let made: T;
  try {
    made = make();
  } finally {
    depth--;
    if (outer) spent += performance.now() - since;
  }
  if (drafts !== before) return made;
  cache.set(key, made);
  if (limit && (outer ? spent : spent + performance.now() - since) > limit) throw PAUSE;
  return made;
}

/** Собрать порциями. make может начинаться заново, поэтому не должен менять ничего снаружи (undo — убрать следы). */
export function* paced<T>(make: () => T, undo?: () => void, budget = 10): Generator<void, T> {
  for (;;) {
    const [l, s, d] = [limit, spent, depth];
    [limit, spent, depth] = [budget, 0, 0];
    try {
      return make();
    } catch (e) {
      if (e !== PAUSE) throw e;
      undo?.();
    } finally {
      [limit, spent, depth] = [l, s, d];
    }
    yield;
  }
}

/**
 * То же для сборки, которая добавляет детали прямо в группу: при остановке добавленное убирается. also — что ещё вернуть
 * на место: списки (огни, свет) и генераторы случайных чисел, чтобы вторая попытка расставила всё так же.
 */
export function pacedInto<T>(group: THREE.Object3D, make: () => T, ...also: (unknown[] | { state: number })[]): Generator<void, T> {
  const n = group.children.length;
  const was = also.map((x) => (Array.isArray(x) ? x.length : x.state));
  return paced(make, () => {
    while (group.children.length > n) group.remove(group.children[group.children.length - 1]);
    also.forEach((x, i) => {
      if (Array.isArray(x)) x.length = was[i];
      else x.state = was[i];
    });
  });
}

/** Выполнить без остановок (внутри генератора, который нельзя прервать исключением). */
export function whole<T>(f: () => T): T {
  const l = limit;
  limit = 0;
  try {
    return f();
  } finally {
    limit = l;
  }
}
