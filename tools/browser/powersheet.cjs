// Лист кадров новых умений: node tools/browser/powersheet.cjs <файл.png> '<что@t,t,t> …' [качество]
// Что: path:имя (умение пути), fx:вид:радиус (карточки, боссы), combo:вид, proj:вид, zone:вид:радиус:срок:задержка, revive.
// COLS=4 — кадров в ряду. FAR=4 — камера как в игре, смотрит на x = 4; ZOOM=2 — крупнее; EYE=x,y,z AT=x,y,z — своя камера.
// Нужен dev-сервер (cd client && npx vite --port 5173). Каждая запись — строка кадров листа.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const out = process.argv[2] ?? 'powers.png';
const rows = (process.argv[3] ?? '').trim().split(/\s+/);
const Q = process.argv[4] ?? 'high';
const [W, H] = [Number(process.env.W ?? 480), Number(process.env.H ?? 300)];
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-'));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  p.setDefaultTimeout(110000);
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message.slice(0, 300)));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  await p.goto(`http://localhost:5173/dev/fx.html?q=${Q}${process.env.ZOOM ? `&zoom=${process.env.ZOOM}` : ''}${process.env.FAR ? `&far=1&cx=${process.env.FAR}` : ''}${process.env.EYE ? `&eye=${process.env.EYE}&at=${process.env.AT ?? '0,1,0'}` : ''}`);
  await p.waitForFunction(() => window.__ready);
  const files = [];
  let cols = 1;
  for (const r of rows) {
    const [k, ts] = r.split('@');
    const T = (ts ?? '0.1,0.4,1').split(',').map(Number);
    cols = Math.max(cols, T.length);
    for (const t of T) {
      await p.evaluate(([k, t]) => window.__fx(k, t), [k, t]);
      const f = path.join(dir, `${files.length}.png`);
      await p.screenshot({ path: f });
      files.push(f);
    }
  }
  await b.close();
  execFileSync('montage', [...files, '-tile', `${process.env.COLS ?? cols}x`, '-geometry', '+2+2', '-background', '#222', out]);
  fs.rmSync(dir, { recursive: true });
  console.log('ошибки', errs);
})();
