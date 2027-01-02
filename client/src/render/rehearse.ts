import * as THREE from 'three';
import type { HeroClass, MinionKind, PathId, ProjKind, ZoneKind } from '@game/shared';
import { Effects, ProjView, ZoneView } from './effects';
import { FLOW_TIME, releaseFlow } from './flow';
import { crafted, inSteps, releaseBaked } from './bake';
import { catForms } from './nightcat';
import { nightForms } from './midnight';
import { powerFx } from './powerfx';
import { MinionModel } from './minions';
import { sculptAhead } from './sculpt';
import { groveAhead } from './grove';
import { shadeGeo, spectralAhead } from './spectral';
import type { Particles } from './particles';

/**
 * Репетиция умений: до боя один раз «применяем» всё, что умеют эти герои, в невидимую группу. Рисунки, формы, шейдеры и
 * модели помощников создаются здесь, порциями между кадрами, а не в тот миг, когда все разом нажали кнопки.
 */

const S = { x: 0, z: 0, rot: 0 };

type Fx = (E: Effects) => void;
const f = (k: string, r = 3, o: object = {}): Fx => (E) => powerFx(E, { k, x: 0, z: 0, rot: 0, r, fx: 2, fz: 1, ...o }, { follow: () => null, y: 1.6 });

interface Part {
  fx: Fx[];
  proj?: ProjKind[];
  zone?: ZoneKind[];
  minion?: MinionKind[];
}

const CLASS: Record<HeroClass, Part> = {
  warrior: { fx: [(E) => E.slash(0, 0, 0), (E) => E.charge(0, 0, 0), (E) => E.whirl(() => null), (E) => E.warcry(0, 0, 9)] },
  mage: { fx: [(E) => E.hit(0, 0, 'bolt'), (E) => E.explosion(0, 0, 2.8), (E) => E.nova(0, 0, 5), (E) => E.meteor(0, 0, 3.5)], proj: ['bolt', 'fireball'], zone: ['burn', 'meteor'] },
  archer: { fx: [(E) => E.hit(0, 0, 'arrow'), (E) => E.roll(0, 0, 0)], proj: ['arrow'], zone: ['rain'] },
  hunter: { fx: [(E) => E.twin(0, 0, 0), (E) => E.shadowDash(0, 0, 0), (E) => E.demon(0, 0, 3)], proj: ['glaive'], zone: ['duskfire'] },
  summoner: { fx: [(E) => E.hit(0, 0, 'spirit'), (E) => E.summon(0, 0, false), (E) => E.summon(0, 0, true), (E) => E.totemPulse(0, 0, 5.5), (E) => E.golemSlam(0, 0, 2.2), (E) => E.unsummon(0, 0)], proj: ['spirit'], minion: ['wolf', 'wolf', 'golem', 'totem'] },
  werewolf: { fx: [(E) => E.rend(0, 0, 0), (E) => E.pounce(0, 0), (E) => E.pounceLand(0, 0, 2.6), (E) => E.howl(0, 0, 6), (E) => E.beast(0, 0)] },
  dwarf: { fx: [(E) => E.muzzle(0, 0, 0), (E) => E.explosion(0, 0, 3), (E) => E.turretUp(0, 0), (E) => E.quake(0, 0, 5), (E) => E.hit(0, 0, 'pellet')], proj: ['pellet'], zone: ['bomb'], minion: ['turret'] },
  trader: { fx: [f('purse', 1), f('belly'), f('pie'), f('chestpop'), f('weight', 3.4), f('weightlet', 1.5), f('gild', 1)], proj: ['coin', 'barrel'], zone: ['weight', 'weightlet'], minion: ['chest'] },
  umbra: { fx: [f('stab'), f('slip'), f('slipout', 1), f('smoke', 3.6), f('threads', 7), f('giftpop', 2.7)], proj: ['knife'], zone: ['smoke', 'gift', 'threads'] },
  alchemist: { fx: [f('flask', 1), f('flask', 3), f('globpop', 1.7), f('vitapop', 1.7), f('phial', 3.6), f('vitriol', 3.2), f('panacea', 9), f('lifedrop')], proj: ['glob', 'vitaglob', 'drop'], zone: ['phial', 'vitriol', 'acid'] },
};

const PATH: Record<PathId, Part> = {
  paladin: { fx: [f('judge', 5)], zone: ['judge', 'holy'] },
  berserker: { fx: [f('bloodstorm', 6)] },
  frost: { fx: [], zone: ['blizzard'] },
  pyro: { fx: [f('phoenix'), f('phoenixend', 4)], proj: ['phoenix'], zone: ['firepath'] },
  hawkeye: { fx: [f('draw', 28), f('dawnshot', 28)], proj: ['dawnarrow'] },
  tempest: { fx: [f('bolt', 1.4)], zone: ['storm'] },
  voidlord: { fx: [f('riftend', 5)], zone: ['rift'] },
  avenger: { fx: [], zone: ['beam'] },
  wildcaller: { fx: [f('wildhunt')], proj: ['hunt'] },
  grove: { fx: [f('grove', 6), f('lash'), f('rootgrip', 0.5), f('rootgrip', 1)], zone: ['grove'] },
  alpha: { fx: [f('moonray', 1.6)], zone: ['moon'] },
  bloodfang: { fx: [f('bloodmark', 7), f('massacre')] },
  gunner: { fx: [f('barrage'), f('rocketpop', 2.1)], zone: ['rocketfall'] },
  mountain: { fx: [f('volcano', 6), f('lavalob'), f('lavapop', 2)], zone: ['volcano', 'lavaball'] },
  magnate: { fx: [f('goldrush'), f('goldcrash', 2.6)], proj: ['goldwave'] },
  fairmaster: { fx: [f('fair', 5.5), ...[0, 1, 2, 3, 4].map((r) => f('firework', r))], zone: ['fair'] },
  midnight: { fx: [f('hourblade', 12), f('midnight', 5.5)], zone: ['midnight'] },
  puppeteer: { fx: [f('catleap', 1), f('catland', 3.2, { rot: 3 })], zone: ['nightcat'], minion: ['double'] },
  lifespring: { fx: [f('springwave', 5)], zone: ['spring'] },
  catalyst: { fx: [f('flask', 11), ...[0, 1, 2, 3, 4].map((rot) => f('reaction', 3, { rot }))], zone: ['reaction'] },
};

/** Эффекты карточек: срабатывают у любого класса. */
const COMMON: Part = { fx: ['zap', 'bolt', 'echo', 'icepop', 'shade', 'darkpop', 'brand', 'clawring', 'crush', 'spikering', 'gravity', 'magnet', 'bomblet', 'wolfburst', 'titan', 'plandbig', 'arrowpop', 'trapsnap'].map((k) => f(k)) };

export interface Rehearsal {
  /** Невидимая игроку сцена умений: её рисует прогрев. */
  group: THREE.Group;
  /** Модели помощников держим до конца игры: следующая такая же возьмёт готовые формы. */
  keep: MinionModel[];
  dispose(): void;
}

/** Собрать репетицию порциями. fx — отдельные частицы, игроку они не видны. */
export function* rehearse(who: { cls: HeroClass; path: PathId | null }[], fx: Particles): Generator<void, Rehearsal> {
  const group = new THREE.Group();
  const E = new Effects(fx);
  // Умения добавляют себя в «сцену» — ею служит группа
  E.scene = group as unknown as THREE.Scene;
  // Короткие эффекты успевают кончиться раньше показа — помним все и возвращаем их в группу
  const all: THREE.Object3D[] = [];
  const add = E.add;
  E.add = function (o, d, t) {
    all.push(o);
    add.call(E, o, d, t);
  };
  const keep: MinionModel[] = [];
  const parts: Part[] = [COMMON];
  const seen = new Set<string>();
  for (const w of who) {
    if (!seen.has(w.cls)) {
      seen.add(w.cls);
      parts.push(CLASS[w.cls], { fx: [0, 1, 2, 3, 4].map((s): Fx => (e) => e.cast(w.cls, s, 0, 0, 0)) });
    }
    if (w.path && !seen.has(w.path)) {
      seen.add(w.path);
      parts.push(PATH[w.path]);
    }
  }
  const views: THREE.Object3D[] = [];
  yield* sculptAhead(() => void shadeGeo());
  if (who.some((w) => w.path === 'grove')) yield* groveAhead();
  if (who.some((w) => w.path === 'midnight')) yield* nightForms();
  for (const p of parts) {
    for (const run of p.fx) {
      run(E);
      yield;
    }
    for (const k of p.proj ?? []) {
      if (k === 'hunt' || k === 'phoenix') yield* spectralAhead(k);
      const v = new ProjView(k);
      views.push(v.obj);
      group.add(v.obj);
      yield;
    }
    for (const k of p.zone ?? []) {
      if (k === 'nightcat') yield* crafted(catForms);
      const v = new ZoneView({ id: 0, k, ...S, r: 3.5, t: 0, dur: 3, delay: 0.5 });
      views.push(v.obj);
      group.add(v.obj);
      yield;
    }
    for (const k of p.minion ?? []) {
      // Лепка тела дорогая — порциями, между кадрами
      yield* sculptAhead(() => new MinionModel(k).dispose());
      const m = yield* inSteps(() => new MinionModel(k));
      keep.push(m);
      group.add(m.root);
      yield;
    }
  }
  // Отложенные удары (вторая волна эффекта) тоже должны успеть родиться
  for (let i = 0; i < 8; i++) {
    E.update(0.06);
    FLOW_TIME.value -= 0.06;
    yield;
  }
  group.add(...all);
  // Часть слоёв начинает с нулевого размера или прозрачности — для загрузки это неважно, но видимыми они быть обязаны.
  // Помощников не трогаем: у них спрятаны исходные детали, вместо которых рисуется склейка
  for (const o of [...all, ...views]) o.traverse((c) => (c.visible = true));
  return {
    group,
    keep,
    dispose() {
      E.clear();
      for (const m of keep) m.root.removeFromParent();
      for (const v of views) {
        releaseFlow(v);
        releaseBaked(v);
      }
      group.removeFromParent();
    },
  };
}
