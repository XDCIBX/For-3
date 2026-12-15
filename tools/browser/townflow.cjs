// Настоящий ход игры: волна → таверна → «Готов» → переход в поселение (шторка, пролёт) → улучшение → «К бою» → волна 2.
// node townflow.cjs [WxH] — снимки flow_*.png в текущей папке. Нужен dev-сервер клиента (5173).
const { chromium } = require('playwright');
(async () => {
  const [size = '1280x720'] = process.argv.slice(2);
  const [W, H] = size.split('x').map(Number);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, hasTouch: W < H || H < 500 });
  await ctx.addInitScript(() => localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang: 'ru', quality: 'high', sound: false, music: false })));
  const p = await ctx.newPage();
  p.setDefaultTimeout(300000);
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await p.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#solo');
  await p.click('#solo'); await p.waitForTimeout(1200);
  await p.click('#ready'); await p.waitForTimeout(300); await p.click('#start');
  const phase = () => p.evaluate(() => window.__app.conn.room.game.phase);
  await p.waitForFunction(() => window.__app.conn.room.game.phase === 'battle', null, { timeout: 120000 });
  // Быстро заканчиваем волну
  await p.evaluate(() => { const g = window.__app.conn.room.game; g.spawnQueue.length = 0; for (const m of g.mobs.values()) g.damageMob(m, 1e9, false, window.__app.st.myId); for (const q of g.players.values()) q.gold += 400; });
  await p.waitForFunction(() => window.__app.conn.room.game.phase === 'tavern', null, { timeout: 120000 });
  await p.waitForSelector('#tready');
  await p.waitForTimeout(1500);
  // Боты могли ещё не нажать «Готов» — ждём их и жмём сами
  await p.click('#tready');
  await p.waitForFunction(() => window.__app.conn.room.game.phase === 'town', null, { timeout: 120000 });
  console.log('шторка есть:', await p.waitForSelector('.town-curtain', { timeout: 5000 }).then(() => true, () => false));
  await p.screenshot({ path: 'flow_1_curtain.png', timeout: 300000 });
  await p.waitForTimeout(4000);
  await p.screenshot({ path: 'flow_2_town.png', timeout: 300000 });
  const gold0 = await p.evaluate(() => window.__app.st.me.g);
  // Строим кузницу и улучшаем храм дважды
  for (const bld of ['forge', 'temple', 'temple']) {
    await p.click(`[data-b="${bld}"] .up`);
    await p.waitForTimeout(700);
  }
  await p.waitForTimeout(1500);
  const after = await p.evaluate(() => ({ g: window.__app.st.me.g, town: window.__app.st.me.town, dmg: window.__app.st.me.stats.damage }));
  console.log('золото', gold0, '→', after.g, 'дома', JSON.stringify(after.town), 'урон', after.dmg);
  await p.screenshot({ path: 'flow_3_built.png', timeout: 300000 });
  await p.click('#townready');
  await p.waitForFunction(() => ['intro', 'battle'].includes(window.__app.conn.room.game.phase), null, { timeout: 120000 });
  console.log('после поселения: фаза', await phase(), 'волна', await p.evaluate(() => window.__app.conn.room.game.round));
  await p.waitForTimeout(2500);
  await p.screenshot({ path: 'flow_4_wave2.png', timeout: 300000 });
  console.log('ошибки:', errs.length ? errs.slice(0, 8) : 'нет');
  await b.close();
})();
