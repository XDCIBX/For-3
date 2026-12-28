/**
 * Уровни сложности. Хост выбирает в лобби; множители усиливают здоровье и урон всех мобов, боссов и дракона
 * (золото с мобов то же). Подобраны прогонами ботов (`tools/sim/difficulty.ts`) под долю прохождения всех
 * 25 волн тремя ботами: «легко» ≈ 55 %, «тяжело» ≈ 37–44 %, «хардкор» ≈ 10 %.
 */
export const DIFFICULTIES = ['easy', 'hard', 'hardcore'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const DIFFICULTY: Record<Difficulty, { hp: number; dmg: number }> = {
  easy: { hp: 1.84, dmg: 1.84 },
  hard: { hp: 2, dmg: 2 },
  hardcore: { hp: 2.38, dmg: 2.38 },
};
