import type { MobKind } from '../types';
import type { Rng } from '../rng';
import { DRAGON_ROUND, LAIR_ROUND, isBossRound } from '../constants';

export interface MobDef {
  kind: MobKind;
  name: string;
  hp: number;
  dmg: number;
  speed: number;
  radius: number;
  gold: number;
  /** Дистанция атаки (от края до края). */
  range: number;
  atkCd: number;
  windup: number;
  ranged?: boolean;
  projSpeed?: number;
  /** Держится на расстоянии (для стрелков). */
  keepDist?: number;
  boss?: boolean;
  /** Взрывается при атаке (огненный сгусток): урон по площади и горящий след. */
  explode?: number;
  /** Летает: не застревает на препятствиях (визуально — парит). */
  flying?: boolean;
  minRound: number;
  /** Удар по площади вокруг себя раз в несколько секунд (огр, древень). */
  slam?: { r: number; mult: number; cd: number };
  /** Боссы волн 4, 9, 14: дольше стольких секунд не удержать, и следующее оцепенение — не раньше чем через 3 с. */
  hold?: number;
  /** Доля надбавки сложности, которая достаётся этому боссу (1 — вся): ранняя волна не должна быть стеной. */
  diff?: number;
  /** Стоит на месте и не дерётся (кладка паучихи). */
  still?: boolean;
}

export const MOBS: Record<MobKind, MobDef> = {
  slime: { kind: 'slime', name: 'Слизень', hp: 42, dmg: 11, speed: 2.7, radius: 0.6, gold: 6, range: 0.5, atkCd: 1.3, windup: 0.35, minRound: 1 },
  goblin: { kind: 'goblin', name: 'Гоблин', hp: 55, dmg: 13, speed: 4.1, radius: 0.5, gold: 8, range: 0.6, atkCd: 1.0, windup: 0.3, minRound: 1 },
  skeleton: { kind: 'skeleton', name: 'Скелет-лучник', hp: 48, dmg: 13, speed: 3.0, radius: 0.5, gold: 9, range: 9, atkCd: 2.0, windup: 0.55, ranged: true, projSpeed: 13, keepDist: 6.5, minRound: 2 },
  orc: { kind: 'orc', name: 'Орк-громила', hp: 170, dmg: 30, speed: 2.9, radius: 0.85, gold: 18, range: 0.9, atkCd: 1.7, windup: 0.6, minRound: 3 },
  troll: { kind: 'troll', name: 'Тролль-вождь', hp: 1500, dmg: 42, speed: 3.0, radius: 1.5, gold: 120, range: 1.2, atkCd: 1.8, windup: 0.7, boss: true, minRound: 4 },
  // Паучиха-матка (4): рвёт дистанцию прыжком с неба, вяжет паутиной, откладывает кладки — их надо успеть разбить
  spider: { kind: 'spider', name: 'Паучиха-матка', hp: 1150, dmg: 27, speed: 3.3, radius: 1.5, gold: 120, range: 1.1, atkCd: 1.5, windup: 0.5, boss: true, minRound: 99, hold: 0.7, diff: 0.25 },
  spiderling: { kind: 'spiderling', name: 'Паучок', hp: 30, dmg: 8, speed: 4.7, radius: 0.42, gold: 2, range: 0.45, atkCd: 1.0, windup: 0.25, minRound: 99 },
  egg: { kind: 'egg', name: 'Кладка', hp: 95, dmg: 0, speed: 0, radius: 0.7, gold: 5, range: 0, atkCd: 99, windup: 0, minRound: 99, still: true },
  // Некромант (9): поднимает павших врагов, если не сбить ритуал
  necro: { kind: 'necro', name: 'Некромант', hp: 1250, dmg: 26, speed: 3.1, radius: 0.95, gold: 150, range: 10.5, atkCd: 1.7, windup: 0.5, boss: true, ranged: true, projSpeed: 11, keepDist: 7, minRound: 99, hold: 0.7, diff: 0.7 },
  // Рыцари-близнецы (14): павшего поднимает брат — добивать обоих разом
  dawn: { kind: 'dawn', name: 'Рыцарь Зари', hp: 1150, dmg: 36, speed: 3.7, radius: 1.1, gold: 110, range: 1.5, atkCd: 1.7, windup: 0.6, boss: true, minRound: 99, hold: 0.7, diff: 0.75 },
  dusk: { kind: 'dusk', name: 'Рыцарь Сумрака', hp: 1150, dmg: 34, speed: 3.9, radius: 1.1, gold: 110, range: 1.5, atkCd: 1.5, windup: 0.5, boss: true, minRound: 99, hold: 0.7, diff: 0.75 },
  // Логово дракона (21–23 волны)
  ember: { kind: 'ember', name: 'Огненный сгусток', hp: 70, dmg: 26, speed: 4.6, radius: 0.55, gold: 9, range: 0.5, atkCd: 9, windup: 0.5, explode: 2.3, flying: true, minRound: 21 },
  drake: { kind: 'drake', name: 'Дракончик', hp: 125, dmg: 14, speed: 4.3, radius: 0.7, gold: 14, range: 0.7, atkCd: 0.95, windup: 0.3, flying: true, minRound: 21 },
  spitter: { kind: 'spitter', name: 'Огнеплюй', hp: 100, dmg: 16, speed: 3.3, radius: 0.65, gold: 14, range: 9.5, atkCd: 2.5, windup: 0.6, ranged: true, projSpeed: 11, keepDist: 7, flying: true, minRound: 21 },
  // Открытый мир после дракона (minRound 99 — в волнах не появляются). Сила — под героев 25-й волны.
  direwolf: { kind: 'direwolf', name: 'Лютый волк', hp: 70, dmg: 15, speed: 5.0, radius: 0.55, gold: 10, range: 0.6, atkCd: 0.9, windup: 0.25, minRound: 99 },
  bandit: { kind: 'bandit', name: 'Разбойник', hp: 110, dmg: 20, speed: 3.8, radius: 0.55, gold: 14, range: 0.8, atkCd: 1.2, windup: 0.4, minRound: 99 },
  boar: { kind: 'boar', name: 'Вепрь', hp: 150, dmg: 24, speed: 4.4, radius: 0.75, gold: 15, range: 0.7, atkCd: 1.4, windup: 0.35, minRound: 99 },
  ogre: { kind: 'ogre', name: 'Огр-вожак', hp: 2600, dmg: 46, speed: 2.9, radius: 1.6, gold: 260, range: 1.3, atkCd: 1.9, windup: 0.75, boss: true, minRound: 99, slam: { r: 4.8, mult: 1.6, cd: 7 } },
  treant: { kind: 'treant', name: 'Оживший дуб', hp: 3200, dmg: 40, speed: 2.2, radius: 1.8, gold: 300, range: 1.6, atkCd: 2.1, windup: 0.8, boss: true, minRound: 99, slam: { r: 5.6, mult: 1.3, cd: 6 } },
  dragon: { kind: 'dragon', name: 'Красный дракон', hp: 4700, dmg: 58, speed: 2.7, radius: 2.6, gold: 600, range: 1.6, atkCd: 1.6, windup: 0.55, boss: true, minRound: 25 },
};

/** Общее усиление мобов — уравновешивает возросшую добычу золота. */
export const MOB_POWER = { hp: 1.28, dmg: 1.12 };

export function mobScale(round: number) {
  // В логове каждая следующая волна заметно злее предыдущей
  const lair = Math.max(0, round - (LAIR_ROUND - 1));
  return {
    hp: (1 + 0.32 * (round - 1) + 0.03 * (round - 1) ** 2) * MOB_POWER.hp * (1 + 0.13 * lair),
    // Волны логова чуть мягче по урону, чем дракон: на них обрывалась треть забегов
    dmg: (1 + 0.22 * (round - 1) + 0.011 * (round - 1) ** 2) * MOB_POWER.dmg * (1 + (round >= DRAGON_ROUND ? 0.08 : 0.05) * lair),
    gold: 1 + 0.1 * (round - 1),
  };
}

/** Состав волны: с каждым раундом мобов больше. */
export function roundComposition(round: number, players: number, rng: Rng): MobKind[] {
  const pf = 0.55 + 0.15 * Math.max(1, players);
  if (round >= DRAGON_ROUND) return ['dragon'];
  if (round >= LAIR_ROUND) {
    // Логово: только дракончики, огнеплюи и огненные сгустки, без боссов
    const total = Math.round((5 + 3.5 * round) * pf);
    const list: MobKind[] = [];
    for (let i = 0; i < total; i++) {
      const roll = rng.next();
      list.push(roll < 0.3 ? 'ember' : roll < 0.7 ? 'drake' : 'spitter');
    }
    return list;
  }
  const total = Math.round((5 + 3.5 * round) * pf);
  const list: MobKind[] = [];
  for (let i = 0; i < total; i++) {
    const roll = rng.next();
    let k: MobKind = 'slime';
    if (round >= 3 && roll < 0.08 + round * 0.012) k = 'orc';
    else if (round >= 2 && roll < 0.3) k = 'skeleton';
    else if (roll < 0.62) k = 'goblin';
    list.push(k);
  }
  return [...list, ...bossesOf(round)];
}

/** Боссы волны: каждые пять волн — новый, со своим правилом. */
export function bossesOf(round: number): MobKind[] {
  if (round >= DRAGON_ROUND) return ['dragon'];
  if (!isBossRound(round)) return [];
  return ([['spider'], ['necro'], ['dawn', 'dusk'], ['troll', 'troll']] as MobKind[][])[Math.min(3, Math.floor(round / 5))];
}
