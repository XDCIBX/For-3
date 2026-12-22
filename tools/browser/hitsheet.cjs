// Лист попаданий по мобам: node tools/browser/hitsheet.cjs <файл.png> "класс:оружие:моб[:crit[:n]],…" [качество] [кадры]
// Столбцы — время после касания; нужен dev-сервер (cd client && npx vite --port 5173).
const { chromium } = require('playwright');
const [out = 'hits.png', list = 'warrior:sword:goblin', Q = 'high', ts = '0.02,0.07,0.14,0.28'] = process.argv.slice(2);
(async () => {
  const [W, H] = [Number(process.env.W ?? 400), Number(process.env.H ?? 260)];
  const T = ts.split(',').map(Number);
  const L = list.split(',');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: W, height: H } });
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  p.on('console', (m) => m.type() === 'error' && console.log('ERR', m.text().slice(0, 300)));
  await p.goto(`http://localhost:5173/dev/fx.html?q=${Q}${process.env.FAR ? '&far=1' : ''}&zoom=${process.env.ZOOM ?? 1.9}`);
  await p.waitForFunction(() => window.__ready, null, { timeout: 90000 });
  // Все кадры собираются на одном холсте прямо на странице
  const url = await p.evaluate(({ L, T, W, H }) => {
    const c = document.createElement('canvas');
    c.width = W * T.length;
    c.height = H * L.length;
    const g = c.getContext('2d');
    L.forEach((l, j) => {
      const [cls, w, kind, crit, n] = l.split(':');
      T.forEach((t, i) => {
        window.__hit(cls, w, kind, t, crit === 'crit', Number(n ?? 0));
        g.drawImage(document.getElementById('c'), W * i, H * j, W, H);
      });
    });
    return c.toDataURL('image/png');
  }, { L, T, W, H });
  require('fs').writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
  await b.close();
})().catch((e) => { console.log(e.message.slice(0, 400)); process.exit(1); });
