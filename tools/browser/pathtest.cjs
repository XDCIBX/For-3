// Кнопка «Тест: выбор пути» целиком: лобби → выбор → превращение → таверна → поселение → волна 11; снимки OUT-1lobby … OUT-5wave.
// node tools/browser/pathtest.cjs OUT класс путь [ШxВ] [язык] [качество] — нужен dev-сервер на 5173
const { chromium } = require('playwright');
(async () => {
  const [out, cls, path, size = '1280x720', lang = 'ru', q = 'high'] = process.argv.slice(2);
  const [width, height] = size.split('x').map(Number);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width, height }, hasTouch: width < 900, isMobile: width < 900 });
  let bad = 0; const T0 = Date.now(); const at = () => ((Date.now() - T0) / 1000).toFixed(0) + 'с';
  p.on('pageerror', (e) => (bad++, console.log('ERR', e.message)));
  p.on('console', (m) => m.type() === 'error' && (bad++, console.log('console', m.text().slice(0, 200))));
  await p.addInitScript(([l, q]) => localStorage.setItem('three-heroes-settings', JSON.stringify({ quality: q, lang: l, music: 0, sound: 0 })), [lang, q]);
  await p.goto('http://localhost:5173/?shots=1');
  const shot = (n) => p.screenshot({ path: `${out}-${n}.png`, timeout: 90000 });
  const tap = (sel) => p.evaluate((s) => document.querySelector(s).click(), sel);
  const phase = (ph, r) => p.waitForFunction(([ph, r]) => window.__app.st.phase === ph && (!r || window.__app.st.round === r), [ph, r], { timeout: 100000, polling: 100 });
  await p.waitForSelector('#test-path', { timeout: 60000 }); await p.waitForTimeout(1500);
  await tap('#test-path');
  await p.waitForSelector('.cls-card', { timeout: 30000 });
  await p.evaluate((c) => { const a = window.__app; const taken = [...a.st.players.values()].find((x) => x.c === c && x.id !== a.st.myId); if (taken) { const free = ['warrior', 'mage', 'archer', 'hunter', 'summoner', 'werewolf', 'dwarf', 'trader', 'umbra', 'alchemist'].find((k) => ![...a.st.players.values()].some((x) => x.c === k)); a.conn.send({ t: 'botcls', id: taken.id, cls: free }); } }, cls);
  await p.waitForTimeout(600);
  await p.evaluate((c) => window.__app.conn.send({ t: 'pick', cls: c }), cls);
  await p.waitForTimeout(2500);
  await shot('1lobby');
  await tap('#ready');
  await p.waitForFunction(() => !document.querySelector('#start').disabled, null, { timeout: 60000 });
  await tap('#start');
  await phase('perk', 10); console.log(at(), 'выбор пути, волна', 10);
  await p.waitForTimeout(3500); await shot('2choice');
  console.log(await p.evaluate(() => { const s = window.__app.st; return [...s.players.values()].map((x) => `${x.c}: золото ${x.g}, вещей ${Object.values(x.eq).filter(Boolean).length}, карточек ${Object.values(x.pk).reduce((a, n) => a + n, 0)}, предложено ${x.of}`).join('\n'); }));
  await p.evaluate((id) => window.__app.conn.send({ t: 'perk', id }), path);
  await p.waitForTimeout(3200); await shot('3rite');
  await phase('tavern'); console.log(at(), 'таверна'); await p.waitForTimeout(3000); await shot('4tavern');
  await p.evaluate(() => window.__app.conn.send({ t: 'ready', v: true }));
  await phase('town'); console.log(at(), 'поселение');
  await p.evaluate(() => window.__app.conn.send({ t: 'ready', v: true }));
  await phase('battle', 11); console.log(at(), 'волна 11, путь', await p.evaluate(() => window.__app.st.me.pt)); await p.waitForTimeout(6000); await shot('5wave');
  console.log('ошибок', bad); await b.close();
})();
