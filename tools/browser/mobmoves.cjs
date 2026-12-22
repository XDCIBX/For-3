// Движения мобов покадрово: node tools/browser/mobmoves.cjs <файл.png> <столбцов> <ячейка px> '<json>' [детализация]
// json — массив ячеек { k, walk, v, wind, atk, die, dk, rot, n, stun } (см. __mob в client/dev/preview.ts)
// или короткая запись { rows: [[ячейка…]…], cols: [[…]…] } — таблица, строка и столбец складываются.
const { chromium } = require('playwright');
(async () => {
  const [out = 'fit.png', cols = '7', cell = '260', json = '[]', D = '2'] = process.argv.slice(2);
  const S = Number(cell);
  let j = JSON.parse(json);
  let n = Number(cols);
  if (!Array.isArray(j)) {
    n = j.cols.length;
    j = j.rows.flatMap((r) => j.cols.map((c) => ({ ...r, ...c, eq: [...(r.eq ?? []), ...(c.eq ?? [])] })));
  }
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: S * n, height: S * Math.ceil(j.length / n) } });
  p.setDefaultTimeout(110000);
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 400)));
  await p.goto(`http://localhost:5173/dev/preview.html?freeze=1&cls=warrior&detail=${D}`);
  await p.waitForFunction('window.ready');
  await p.evaluate(([S, n, j]) => window.__mob(S, n, j), [S, n, j]);
  await p.screenshot({ path: out });
  await b.close();
})().catch((e) => {
  console.log(String(e.message).slice(0, 500));
  process.exit(1);
});
