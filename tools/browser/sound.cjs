// Записать музыку игры в файл без колонок: node tools/browser/sound.cjs <папка> <имя> '<план JSON>' …
// Нужен dev-сервер клиента (cd client && npx vite --port 5173); страница — client/dev/sound.html. Рядом кладётся .f32 (стерео, 44100).
// «score» — ноты всех тем в JSON (для tools/sound/check_score.py), «balance тема …» — перевес мелодии над сопровождением.
// Пример плана: {"len":60,"set":[[0,"battle",{"round":2}],[30,"camp",{"win":true}]],"heat":[[0,0.6]]}
const { chromium } = require('playwright');
const fs = require('fs');
const [out, ...rest] = process.argv.slice(2);
const PORT = process.env.PORT ?? 5173;
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR ' + e.message));
  p.on('console', (m) => m.type() === 'error' && console.log('err ' + m.text().slice(0, 300)));
  await p.goto(`http://localhost:${PORT}/dev/sound.html`);
  await p.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  if (rest[0] === 'score') fs.writeFileSync(`${out}/score.json`, JSON.stringify(await p.evaluate(() => window.__score())));
  else if (rest[0] === 'balance') console.log((await p.evaluate((k) => window.__balance(k), rest.slice(1))).join('\n'));
  else
    for (let i = 0; i < rest.length; i += 2) {
      const fn = rest[i].startsWith('fx') ? '__fx' : '__music';
      const r = await p.evaluate(([f, plan]) => window[f](plan), [fn, JSON.parse(rest[i + 1])]);
      fs.writeFileSync(`${out}/${rest[i]}.f32`, Buffer.from(r.wav, 'base64'));
      delete r.wav;
      console.log(rest[i], JSON.stringify(r));
    }
  await b.close();
})();
