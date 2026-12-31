// Замер шагов подготовки сцен и моделей (tools/browser/prepsteps.cjs).
import { HERO_CLASSES, TEMPLATE_BY_ID, emptyEquip, emptyTown, makeItem, type MobKind } from '@game/shared';
import { setDetail } from '../src/render/detail';
import { inSteps } from '../src/render/bake';
import { ArenaStage } from '../src/render/arena';
import { TavernStage } from '../src/render/tavern';
import { SiegeStage, TownStage } from '../src/render/town';
import { LairStage } from '../src/render/lair';
import { IslandStage } from '../src/render/island';
import { HeroModel } from '../src/render/heroes';
import { UnitModel } from '../src/render/soldiers';
import { MobModel, forgeMob } from '../src/render/mobs';
import { islandWorld, lairWorld, openWorld } from '../src/render/worlds';
import { loadFaces } from '../src/render/heads';
import type { Stage } from '../src/render/env';

await loadFaces();

setDetail((new URLSearchParams(location.search).get('q') ?? 'high') as 'high');
const full = { ...emptyTown(), forge: 3, armory: 2, temple: 3, shrine: 2, bank: 3, walls: 3, towers: 2, trebuchet: 2, spearmen: 3, bowmen: 3, knights: 2, catapults: 2 };

function* stage(s: Stage): Generator<void> {
  while (s.building) {
    if (s.building.next().done) s.building = null;
    yield;
  }
}

function* job(k: string): Generator<void> {
  if (k === 'tavern') yield* stage(new TavernStage(true));
  else if (k === 'arena') yield* stage(new ArenaStage(true));
  else if (k === 'lair') yield* stage(new LairStage(lairWorld(77), true));
  else if (k === 'island') yield* stage(new IslandStage(islandWorld(77), true));
  else if (k === 'world') {
    const s = new IslandStage(openWorld(77), true);
    yield* stage(s);
    yield* s.citySteps([0, 1, 2].map((i) => ({ town: full, color: [0xe0533d, 0x4a7ae0, 0x4aa04a][i] })));
  } else if (k === 'town' || k === 'upgrade') {
    const s = new TownStage(true);
    const g = (function* () {
      yield* stage(s);
      yield* s.city.setTownSteps(k === 'town' ? full : emptyTown(), 0xe0533d);
    })();
    if (k === 'town') yield* g;
    else {
      for (const _ of g) void _;
      // Покупки одна за другой — так, как их видит игрок
      const t = emptyTown();
      for (const b of Object.keys(t) as (keyof typeof t)[])
        for (let i = 1; i <= 2; i++) {
          t[b] = i;
          yield* s.city.setTownSteps({ ...t }, 0xe0533d);
          yield;
        }
    }
  } else if (k === 'siege') {
    const s = new SiegeStage(true);
    yield* stage(s);
    yield* s.city.setTownSteps(full, 0xe0533d);
  } else if (k === 'army') {
    for (const u of ['spearman', 'bowman', 'knight', 'catapult', 'tower', 'gate', 'treb'] as const) yield* inSteps(() => new UnitModel(u, 0xe0533d, 2, 0, 0, 1));
  } else if (k === 'heroes') {
    for (const c of HERO_CLASSES)
      yield* inSteps(() => {
        const h = new HeroModel(c, false);
        h.dress(null, { ...emptyEquip(), armor: makeItem(TEMPLATE_BY_ID.plate, 'epic', 1) });
        return h;
      });
  } else if (k === 'mobs') {
    for (const m of ['goblin', 'skeleton', 'orc', 'slime', 'treant', 'direwolf', 'boar', 'bandit', 'ogre', 'troll', 'spider', 'spiderling', 'necro', 'dawn', 'dusk', 'drake', 'spitter', 'ember', 'dragon'] as MobKind[]) {
      yield* forgeMob(m);
      yield* inSteps(() => new MobModel(m));
    }
  }
}

(window as unknown as { __steps: unknown }).__steps = (k: string, min: number) => {
  const g = job(k);
  const long: { i: number; t0: number; d: number }[] = [];
  const t0 = performance.now();
  let n = 0;
  let max = 0;
  for (;;) {
    const a = performance.now();
    const r = g.next();
    const d = performance.now() - a;
    n++;
    max = Math.max(max, d);
    if (d >= min) long.push({ i: n, t0: a, d });
    if (r.done) break;
  }
  return { n, long, max, t0, total: performance.now() - t0 };
};
