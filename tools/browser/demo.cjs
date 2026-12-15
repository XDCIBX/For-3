// Проверка собранного демо (один файл): node demo.cjs [путь к three-heroes.html] → demo_battle.png, ошибки страницы
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const file = path.resolve(process.argv[2] ?? path.join(__dirname, '../../client/dist-demo/three-heroes.html'));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'] });
  const p = await b.newPage({ viewport: { width: 1000, height: 560 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await p.goto('file://' + file);
  await p.waitForSelector('#solo', { timeout: 120000 });
  await p.click('#solo'); await p.waitForTimeout(1500);
  await p.click('#ready'); await p.waitForTimeout(300); await p.click('#start');
  await p.waitForTimeout(15000);
  await p.screenshot({ path: 'demo_battle.png', timeout: 120000 });
  console.log('ошибки:', errs.length ? errs.slice(0, 5) : 'нет');
  await b.close();
})();
