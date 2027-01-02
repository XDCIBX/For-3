// npx tsx tools/sim/adapt.ts — автоматика разрешения (client/src/render/resolution.ts) на искусственных кадрах: экраны 30–240 Гц, видеокарта и
// процессор разной силы. Кадр длится целое число обновлений экрана. Видно, на каком разрешении картинка и сколько кадров. Секунда работы.
import { Resolution, density } from '../../client/src/render/resolution';

type Case = [name: string, hz: number, ms: (pixels: number, t: number) => number, o?: { calm?: boolean; screen?: number; q?: 'low' | 'high' | 'ultra'; min?: number; fps?: number }];
/** pixels — доля точек от полного разрешения. min — ниже какого множителя в конце быть не должно. */
const cases: Case[] = [
  ['Телефон сам держит 30 кадров', 30, () => 6, { min: 1 }],
  ['То же в лобби', 30, () => 6, { calm: true, min: 1 }],
  ['30 кадров первые 20 с, потом 60', NaN, () => 6, { min: 1 }],
  ['Процессор 20 мс (60 Гц)', 60, () => 20, { min: 1 }],
  ['Лобби: 15 с сборки мира по 45 мс, потом 8 мс', 60, (_, t) => (t < 15000 ? 45 : 8), { calm: true, min: 1, fps: 55 }],
  ['Бой: 15 с загрузки по 25 мс, потом 9 мс', 60, (_, t) => (t < 15000 ? 25 : 9), { min: 1, fps: 55 }],
  ['60 Гц, запас по видеокарте', 60, (s) => 6 * s, { min: 1, fps: 60 }],
  ['60 Гц, видеокарта 20 мс', 60, (s) => 20 * s, { min: 0.75, fps: 55 }],
  ['60 Гц, видеокарта 30 мс', 60, (s) => 30 * s, { min: 0.6, fps: 55 }],
  ['60 Гц, видеокарта 60 мс (очень слабая)', 60, (s) => 60 * s, { min: 0.5, fps: 28 }],
  ['Лобби, видеокарта 28 мс', 60, (s) => 28 * s, { calm: true, min: 0.75, fps: 55 }],
  ['Лобби, видеокарта 50 мс', 60, (s) => 50 * s, { calm: true, min: 0.5, fps: 28 }],
  ['120 Гц, видеокарта 12 мс', 120, (s) => 12 * s, { min: 0.85 }],
  ['120 Гц, видеокарта 10 мс', 120, (s) => 10 * s, { min: 0.85, fps: 110 }],
  ['144 Гц, видеокарта 8 мс', 144, (s) => 8 * s, { min: 0.85, fps: 130, screen: 1 }],
  ['240 Гц, видеокарта 6 мс', 240, (s) => 6 * s, { min: 0.8, screen: 1 }],
  ['120 Гц, процессор 11 мс', 120, (s) => 11 + 0.5 * s, { min: 1 }],
  ['Монитор 1×, 60 Гц, видеокарта 30 мс', 60, (s) => 30 * s, { min: 0.55, fps: 55, screen: 1 }],
  ['Видеокарта 30 мс, потом бой тяжелее: 45 мс', 60, (s, t) => (t < 30000 ? 30 : 45) * s, { min: 0.5, fps: 50 }],
];
let bad = 0;
for (const [name, hz0, ms, o = {}] of cases) {
  const r = new Resolution();
  const q = o.q ?? 'high';
  const { base, limits } = density(q, !!o.calm, o.screen ?? 3);
  // Первые 5 с — меню: лёгкая сцена
  r.enter(true);
  r.limits = density(q, true, o.screen ?? 3).limits;
  let now = 1000, changes = 0, blank = 0, drawn = 0, t60 = 0;
  const trace: string[] = [];
  let inGame = false, mark = 0, work = 3;
  while (now < 185000) {
    const t = now - 6000;
    if (!inGame && t >= 0) {
      inGame = true;
      r.enter(!!o.calm);
      r.limits = limits;
    }
    const hz = Number.isNaN(hz0) ? (t < 20000 ? 30 : 60) : hz0;
    const period = 1000 / hz;
    now += Math.max(1, Math.ceil(work / period - 1e-6)) * period;
    if (r.due(now, !inGame || !!o.calm)) {
      work = inGame ? ms(r.scale ** 2, t) : 3;
      if (r.drawn(now) && inGame) changes++;
      if (now > 125000) drawn++;
    } else {
      work = 0;
      blank++;
    }
    if (now > 125000 && !t60) t60 = now;
    if (t >= 0 && t > mark) {
      if (trace.length < 30) trace.push(r.scale.toFixed(2));
      mark += trace.length < 12 ? 2000 : 9000;
    }
  }
  const fps = (drawn / (now - t60)) * 1000;
  const ok = r.scale >= (o.min ?? 0) - 1e-6 && fps >= (o.fps ?? 0);
  if (!ok) bad++;
  console.log(`${ok ? '  ' : '✗ '}${name}: ${r.hz} Гц, ×${r.scale.toFixed(2)} = ${(base * r.scale).toFixed(2)} точки, ${fps.toFixed(0)} к/с, перестроек ${changes}\n     ${trace.join(' ')}`);
}
console.log(bad ? `не так: ${bad}` : 'всё как задумано');
