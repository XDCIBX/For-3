// Иконка приложения из модели красного дракона (client/dev/icon.html): node tools/art/icon.cjs — нужен dev-сервер на 5173.
// Пишет client/assets/icon-only|foreground|background.png (1024×1024); все размеры — следом: python3 tools/art/icons.py
const { chromium } = require('playwright');
const path = require('node:path');
const OUT = path.join(__dirname, '../../client/assets');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => console.log('ОШИБКА СТРАНИЦЫ', e.message));
  for (const [f, q] of [['icon-only', ''], ['icon-foreground', '?fg=1'], ['icon-background', '?bg=1']]) {
    await p.goto('http://localhost:5173/dev/icon.html' + q);
    await p.waitForTimeout(Number(process.env.WAIT ?? 6000));
    await p.screenshot({ path: path.join(OUT, f + '.png'), omitBackground: q === '?fg=1' });
    console.log('снято', f);
  }
  await b.close();
})();
