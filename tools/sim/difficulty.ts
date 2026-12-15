// Доля прохождения 25 волн тремя ботами на каждой сложности (запуск из shared/: npx tsx ../tools/sim/difficulty.ts)
//   DIFF=easy|hard|hardcore (по умолчанию все), N=<игр на сложность>, SEED=<первое зерно>
//   K=1.3 — проверить свой множитель здоровья и урона мобов вместо таблицы (для подбора)
import { Game, type Player } from '../../shared/src/sim/game';
import { DT } from '../../shared/src/constants';
import { HERO_CLASSES } from '../../shared/src/types';
import { DIFFICULTIES, DIFFICULTY, type Difficulty } from '../../shared/src/data/difficulty';

const N = +(process.env.N ?? 40);
const SEED = +(process.env.SEED ?? 7000);
const list = (process.env.DIFF ? process.env.DIFF.split(',') : [...DIFFICULTIES]) as Difficulty[];
if (process.env.K) for (const d of list) DIFFICULTY[d] = { hp: +process.env.K, dmg: +(process.env.KD ?? process.env.K) };
for (const d of list) {
  let wins = 0;
  const lost: Record<number, number> = {};
  for (let i = 0; i < N; i++) {
    const g = new Game(SEED + i * 31);
    g.difficulty = d;
    // Каждый раз другой состав из трёх разных классов
    const cls = [...HERO_CLASSES].sort((a, b) => ((a.charCodeAt(0) * 7 + i * 13) % 11) - ((b.charCodeAt(0) * 7 + i * 13) % 11)).slice(0, 3);
    for (const c of cls) {
      const p = g.addBot() as Player;
      p.cls = c;
    }
    g.startGame();
    let t = 0;
    while (g.phase !== 'gameover' && t < 30000) {
      g.update(DT);
      g.snapshot();
      t += DT;
    }
    if (g.result?.win) wins++;
    else lost[g.result?.round ?? g.round] = (lost[g.result?.round ?? g.round] ?? 0) + 1;
  }
  console.log(`${d.padEnd(9)} ×${DIFFICULTY[d].hp}/${DIFFICULTY[d].dmg}: побед ${wins}/${N} = ${Math.round((wins / N) * 100)} %  проигрыши по волнам ${JSON.stringify(lost)}`);
}
