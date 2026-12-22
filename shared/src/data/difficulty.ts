/**
 * Уровни сложности. Хост выбирает в лобби; множители усиливают здоровье и урон всех мобов, боссов и дракона
 * (золото с мобов то же). Подобраны прогонами ботов (`tools/sim/difficulty.ts`) под долю прохождения всех
 * 25 волн тремя ботами: «легко» ≈ 60 %, «тяжело» ≈ 35 %, «хардкор» ≈ 5 %.
 */
export const DIFFICULTIES = ['easy', 'hard', 'hardcore'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const DIFFICULTY: Record<Difficulty, { hp: number; dmg: number }> = {
  easy: { hp: 1.33, dmg: 1.33 },
  hard: { hp: 1.5, dmg: 1.5 },
  hardcore: { hp: 1.85, dmg: 1.85 },
};
