// node shields.cjs <начало имени снимков> <запрос…> — листы щитов воина (dev/shields.html: ry= поворот, tpl=, r=, lv= качество) и число треугольников
const { chromium } = require('playwright');
(async () => { const [out, ...qs] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (let i = 0; i < qs.length; i++) { const p = await b.newPage({ viewport: { width: 1200, height: 1480 } }); const L=[]; p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => L.push(m.text()));
  await p.goto('http://localhost:5173/dev/shields.html?' + qs[i]); await p.waitForTimeout(3500); await p.screenshot({ path: out + i + '.png' }); if (!i) console.log(L.filter((x)=>/треуг|rror/.test(x)).join('\n')); await p.close(); }
  await b.close(); })();
