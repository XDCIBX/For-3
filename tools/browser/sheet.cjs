// Лист любых моделей (дома, войска, ворота, крестьяне…): node tools/browser/sheet.cjs <файл.png> <столбцов> <ячейка px> '<код>' [детализация]
// код — async (imp, add, THREE) => { … }: imp('soldiers') загружает client/src/render/soldiers.ts,
// add(модель, { rot, el, d, h, x, z }) — ещё один кадр (поворот и подъём камеры, расстояние, куда смотрит).
const { chromium } = require('playwright');
(async () => {
  const [out = 'sheet.png', cols = '4', cell = '320', code = 'async () => {}', D = '2'] = process.argv.slice(2);
  const S = Number(cell);
  const n = Number(cols);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: S * n, height: S } });
  p.setDefaultTimeout(60000);
  p.on('pageerror', (e) => {
    console.log('PAGEERROR', e.message);
    process.exit(1);
  });
  p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 400)));
  const count = await (async () => {
    await p.goto(`http://localhost:5173/dev/preview.html?freeze=1&cls=warrior&detail=${D}`);
    await p.waitForFunction('window.ready');
    return p.evaluate(async (code) => {
      window.__cells = [];
      await (0, eval)(`(${code})`)((m) => import(`/src/render/${m}.ts`), (o, c = {}) => window.__cells.push({ o, ...c }), window.__three);
      return window.__cells.length;
    }, code);
  })();
  await p.setViewportSize({ width: S * n, height: S * Math.ceil(count / n) });
  await p.waitForTimeout(200);
  await p.evaluate(([S, n]) => window.__sheet(S, n, window.__cells), [S, n]);
  await p.screenshot({ path: out });
  await b.close();
})().catch((e) => {
  console.log(String(e.message).slice(0, 500));
  process.exit(1);
});
