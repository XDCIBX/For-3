// Студия крупным планом: node studio.cjs <имя> <запрос> [WxH] → <имя>.png
// Запрос — параметры client/dev/studio.ts: m=warrior,mage&view=face&rots=0,0.6,1.5&light=tavern или m=troll,dragon&zoom=2&ty=0.8
const { chromium } = require('playwright');
(async () => {
  const [name, query, size = '1200x1000'] = process.argv.slice(2);
  const [width, height] = size.split('x').map(Number);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width, height } });
  p.on('console', (m) => m.text().match(/^(кадр|вид)/) && console.log(m.text()));
  // Страница упала — не ждать до упора
  const fell = new Promise((ok) => p.on('pageerror', (e) => { console.log('PAGEERROR', e.stack.split('\n').slice(0, 4).join('\n')); setTimeout(ok, 1500); }));
  await p.goto(`http://localhost:${process.env.PORT ?? 5173}/dev/${query.startsWith('s=') ? 'scene' : 'studio'}.html?` + query);
  await Promise.race([fell, p.waitForFunction(() => window.__ready, null, { timeout: 90000 }).catch((e) => console.log(e.message.slice(0, 100)))]);
  await p.screenshot({ path: name + '.png', timeout: 90000 });
  await b.close();
})();
