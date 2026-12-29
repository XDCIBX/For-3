/**
 * Уровни сложности. Хост выбирает в лобби; множители усиливают здоровье и урон всех мобов, боссов и дракона
 * (золото с мобов то же). Подобраны прогонами (`tools/sim/difficulty.ts`) под долю прохождения всех 25 волн отрядом, где
 * двое ботов покупают с умом (`botShop.ts`), а третий — просто по редкости: «легко» ≈ 55 %, «тяжело» ≈ 45 %, «хардкор» ≈ 15 %.
 */
export const DIFFICULTIES = ['easy', 'hard', 'hardcore'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const DIFFICULTY: Record<Difficulty, { hp: number; dmg: number }> = {
  easy: { hp: 2.05, dmg: 2.05 },
  hard: { hp: 2.2, dmg: 2.2 },
  hardcore: { hp: 2.6, dmg: 2.6 },
};
