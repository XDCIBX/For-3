// Лист кадров эффектов умений: node tools/browser/fxsheet.cjs <папка> [класс,класс] [качество]
// Нужен dev-сервер клиента (cd client && npx vite --port 5173). Страница — client/dev/fx.html:
// время проматывается точно, поэтому кадры одинаковы и на медленном swiftshader.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const out = process.argv[2] ?? 'fxsheet';
const classes = (process.argv[3] ?? 'warrior,mage,archer,hunter,summoner,werewolf,dwarf,trader,umbra,alchemist').split(',');
const Q = process.argv[4] ?? 'high';
const W = Number(process.env.W ?? 560);
const H = Number(process.env.H ?? 360);
const TIMES = {
  default: [0.06, 0.16, 0.45],
  'warrior:1': [0.08, 0.2, 0.4],
  'warrior:2': [0.2, 0.7, 1.4],
  'mage:0': [0.12, 0.3, 0.56],
  'mage:1': [0.25, 0.5, 0.9],
  'mage:3': [0.6, 1.06, 1.4],
  'archer:0': [0.1, 0.25, 0.4],
  'archer:1': [0.06, 0.2, 0.35],
  'archer:2': [0.08, 0.18, 0.35],
  'archer:3': [0.4, 1.0, 2.0],
  'hunter:1': [0.08, 0.2, 0.35],
  'hunter:2': [0.15, 0.3, 0.5],
  'summoner:0': [0.12, 0.3, 0.56],
  'summoner:3': [0.15, 0.56, 1.2],
  'werewolf:1': [0.15, 0.45, 0.7],
  'dwarf:1': [0.4, 0.86, 1.2],
  'dwarf:2': [0.15, 0.35, 0.95],
  'trader:0': [0.1, 0.16, 0.3],
  'trader:1': [0.08, 0.2, 0.4],
  'trader:2': [0.15, 1.3, 2.9],
  'trader:3': [0.5, 1.0, 1.35],
  'umbra:0': [0.05, 0.13, 0.25],
  'umbra:1': [0.05, 0.14, 0.4],
  'umbra:2': [0.1, 0.6, 2.2],
  'umbra:3': [0.15, 0.45, 0.8],
  'alchemist:0': [0.1, 0.3, 0.5],
  'alchemist:1': [0.2, 0.5, 1.2],
  'alchemist:2': [0.2, 0.5, 1.6],
  'alchemist:3': [0.15, 0.5, 1.1],
};
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  p.setDefaultTimeout(300000);
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('err ' + m.text().slice(0, 200)); });
  await p.goto(`http://localhost:5173/dev/fx.html?q=${Q}`);
  await p.waitForFunction(() => window.__ready);
  for (const cls of classes) {
    const files = [];
    for (let s = 0; s < 4; s++) {
      const sk = `${cls}:${s}`;
      for (const t of TIMES[sk] ?? TIMES.default) {
        await p.evaluate(([sk, t]) => window.__fx(sk, t), [sk, t]);
        const f = `${out}/${cls}_${s}_${t}.png`;
        await p.screenshot({ path: f });
        files.push(f);
      }
    }
    execFileSync('montage', [...files, '-tile', '3x4', '-geometry', '+2+2', '-background', '#222', `${out}/sheet_${cls}.png`]);
    console.log('лист', cls);
  }
  console.log('ошибки', errs);
  await b.close();
})();
