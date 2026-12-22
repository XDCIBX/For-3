// Лист спутников: node tools/browser/companions.cjs <имя> 'ids=hound&views=idle:0.6,run:1.6&zoom=1' [WxH]  (vite на 5173)
const { chromium } = require('playwright');
(async () => {
  const [name, query = '', size = '1600x1400'] = process.argv.slice(2);
  const [width, height] = size.split('x').map(Number);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width, height } });
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 600)));
  await p.goto('http://localhost:5173/dev/companions.html?' + query, { timeout: 120000 });
  await p.waitForFunction('window.ready', null, { timeout: 180000 });
  await p.screenshot({ path: name + '.png', timeout: 120000 });
  await b.close();
})();
