// Снимок поселения: node town.cjs <имя> <уровни через запятую: forge,armory,temple,shrine,bank,walls,towers,trebuchet> [WxH] [качество]
// Пример: node town.cjs t5 5,5,5,5,5,5,5,5 1280x720 high. Нужен dev-сервер клиента (5173).
const { chromium } = require('playwright');
(async () => {
  const [name = 'town', lv = '0,0,0,0,0,0,0,0', size = '1280x720', q = 'high'] = process.argv.slice(2);
  const [W, H] = size.split('x').map(Number);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(([q, lang]) => localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang, quality: q, sound: false, music: false })), [q, process.env.LANG_UI || 'ru']);
  const p = await ctx.newPage();
  p.setDefaultTimeout(300000);
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await p.goto('http://localhost:5173/?shots=1', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#solo');
  await p.click('#solo'); await p.waitForTimeout(1200);
  await p.click('#ready'); await p.waitForTimeout(300); await p.click('#start');
  await p.waitForFunction(() => window.__app?.conn?.room?.game?.phase === 'battle', null, { timeout: 120000 });
  await p.evaluate((lv) => {
    const g = window.__app.conn.room.game;
    const me = g.players.get(window.__app.st.myId);
    const names = ['forge', 'armory', 'temple', 'shrine', 'bank', 'walls', 'towers', 'trebuchet'];
    lv.split(',').forEach((v, i) => (me.town[names[i]] = +v));
    me.gold = 1500;
    g.mobs.clear();
    g.spawnQueue.length = 0;
    g.phase = 'tavern';
    g.enterTown();
    g.timer = 600;
  }, lv);
  await p.waitForTimeout(+(process.env.WAIT ?? 9000));
  await p.screenshot({ path: name + '.png', timeout: 300000 });
  if (errs.length) console.log('ошибки:', errs.slice(0, 5));
  await b.close();
})();
