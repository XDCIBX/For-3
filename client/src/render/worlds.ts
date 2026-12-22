import { LAIR_ROUND, generateLair, generateOpenWorld, generateWorld, worldForPhase, type Phase, type Town, type WorldData } from '@game/shared';

/**
 * Карты мира на клиенте: одна и та же карта нужна сцене, предсказанию движения и миникарте. Открытый мир
 * генерируется десятки миллисекунд — считаем его один раз на игру, а не трижды в момент входа.
 */
const last = new Map<string, WorldData>();

function memo(kind: string, seed: number, make: (seed: number) => WorldData): WorldData {
  const key = `${kind}|${seed}`;
  let w = last.get(key);
  if (!w) {
    // Помним карты двух последних игр (меню — своё зерно)
    if (last.size > 7) last.delete(last.keys().next().value!);
    last.set(key, (w = make(seed)));
  }
  return w;
}

export const islandWorld = (seed: number) => memo('island', seed, generateWorld);
export const lairWorld = (seed: number) => memo('lair', seed, generateLair);
export const openWorld = (seed: number) => memo('open', seed, generateOpenWorld);

/** Карта текущей фазы (то же, что worldForPhase, но без повторной генерации). */
export function phaseWorld(seed: number, round: number, phase: Phase, def?: Town | null): WorldData {
  if (phase === 'world') return openWorld(seed);
  if (def && (phase === 'siege_intro' || phase === 'siege' || phase === 'siege_end')) return worldForPhase(seed, round, phase, def);
  return round >= LAIR_ROUND ? lairWorld(seed) : islandWorld(seed);
}
