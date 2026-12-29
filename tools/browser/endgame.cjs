// Снимки эндгейма: открытый мир с тремя городами, подготовка к осаде, осада.
// node endgame.cjs <префикс> [WxH] [качество] [этапы через запятую: world,camps,farm,city,merchant,prep,siege,gate]
// merchant — герой у торговца своего города (кнопки «Торговец» и «Открыть улучшения»), затем открытая лавка.
// camps — по снимку у лагеря каждого вида (разбойники, волки, кабаны, огр, древень); farm — хутор у города (дом, огород, крестьянин, куры).
// Нужен dev-сервер клиента (5173). Герой и два бота, поселения прокачаны до уровня LV (по умолчанию 4).
const { chromium } = require('playwright');
(async () => {
  const [name = 'eg', size = '1280x720', q = 'high', stages = 'world,prep,siege'] = process.argv.slice(2);
  const [W, H] = size.split('x').map(Number);
  const LV = +(process.env.LV ?? 4);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(([q, lang]) => localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang, quality: q, sound: false, music: false })), [q, process.env.LANG_UI || 'ru']);
  const p = await ctx.newPage();
  p.setDefaultTimeout(300000);
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 1500)); });
  await p.goto('http://localhost:5173/?shots=1', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#solo');
  await p.click('#solo'); await p.waitForTimeout(1200);
  await p.waitForTimeout(800); // два бота добавляются сами в одиночной игре
  await p.click('#ready'); await p.waitForTimeout(300); await p.click('#start');
  await p.waitForFunction(() => window.__app?.conn?.room?.game?.phase === 'battle', null, { timeout: 120000 });
  // Прокачка поселений и снаряжение — как к концу игры
  await p.evaluate((LV) => {
    const g = window.__app.conn.room.game;
    const lv = { forge: LV, armory: LV, temple: LV, shrine: LV, bank: LV, walls: LV, towers: LV, trebuchet: LV, spearmen: LV, bowmen: LV, knights: LV, catapults: LV };
    let k = 0;
    for (const pl of g.players.values()) {
      for (const key of Object.keys(lv)) pl.town[key] = Math.max(1, lv[key] - (k % 2));
      pl.gold = 1200;
      k++;
    }
    g.round = 25;
    g.mobs.clear();
    g.spawnQueue.length = 0;
    g.enterWorld();
    g.timer = 900;
  }, LV);
  const shot = async (stage, wait) => {
    await p.waitForTimeout(wait);
    await p.screenshot({ path: `${name}_${stage}.png`, timeout: 400000 });
    console.log('снимок', stage, await p.evaluate(() => window.__app.conn.room.game.phase));
  };
  const st = stages.split(',');
  if (st.includes('world')) await shot('world', +(process.env.WAIT ?? 9000));
  if (st.includes('camps')) {
    for (const kind of ['bandit', 'direwolf', 'boar', 'ogre', 'treant']) {
      await p.evaluate((kind) => {
        const g = window.__app.conn.room.game;
        const c = g.world.camps.find((cp) => cp.pack[0] === kind);
        const me = [...g.players.values()].find((pl) => !pl.bot);
        const l = Math.hypot(c.x, c.z) || 1;
        me.x = c.x - (c.x / l) * 4; me.z = c.z - (c.z / l) * 4;
        g.mobs.clear();
      }, kind);
      await shot('camp_' + kind, +(process.env.WAIT ?? 6000));
    }
  }
  if (st.includes('farm')) {
    await p.evaluate(() => {
      const g = window.__app.conn.room.game;
      // Перед двором первого хутора (у хутора спереди — +z в его координатах)
      const f = g.world.farms[0];
      const me = [...g.players.values()].find((pl) => !pl.bot);
      me.x = f.x + Math.sin(f.rot) * 5.5; me.z = f.z + Math.cos(f.rot) * 5.5;
      g.mobs.clear();
    });
    await shot('farm', +(process.env.WAIT ?? 6000));
  }
  if (st.includes('city')) {
    // Герой у ворот первого города (город — препятствие kind 'city', ворота смотрят к центру мира)
    await p.evaluate(() => {
      const g = window.__app.conn.room.game;
      const c = g.world.obstacles.find((o) => o.kind === 'city');
      const k = 1 - (c.r + 5) / Math.hypot(c.x, c.z);
      const me = [...g.players.values()].find((pl) => !pl.bot);
      me.x = c.x * k; me.z = c.z * k;
    });
    await shot('city', +(process.env.WAIT ?? 9000));
  }
  if (st.includes('merchant')) {
    await p.evaluate(() => {
      const g = window.__app.conn.room.game;
      const me = [...g.players.values()].find((pl) => !pl.bot);
      const i = [...g.players.values()].indexOf(me);
      const m = window.__shared.cityMerchant(g.world, i);
      const pz = window.__shared.cityPlaza(g.world, i);
      // Между прилавком и площадью — видны обе кнопки (герой ближе к площади, торговец не закрыт)
      me.x = m.x + (pz.x - m.x) * 0.5; me.z = m.z + (pz.z - m.z) * 0.5;
      g.mobs.clear();
    });
    await shot('merchant', +(process.env.WAIT ?? 9000));
    await p.click('.act-box [data-act="shop"]');
    await shot('merchant_shop', 3000);
    await p.keyboard.press('Escape');
  }
  if (st.includes('prep') || st.includes('siege')) {
    await p.evaluate(() => {
      const g = window.__app.conn.room.game;
      g.enterSiegePrep();
      g.timer = 600;
    });
    if (st.includes('prep')) await shot('prep', +(process.env.WAIT ?? 9000));
  }
  if (st.includes('siege')) {
    // Свой герой штурмует первым
    await p.evaluate(() => {
      const g = window.__app.conn.room.game;
      const [me, foe] = [...g.players.values()].sort((a, b) => +a.bot - +b.bot);
      g.siegeTargets = new Map([[me.id, foe.id]]);
      g.startSieges();
    });
    await p.waitForFunction(() => window.__app.conn.room.game.phase === 'siege', null, { timeout: 120000 });
    await shot('siege', +(process.env.SIEGE_WAIT ?? 12000));
    if (st.includes('gate')) {
      await p.evaluate(() => {
        const g = window.__app.conn.room.game;
        const me = [...g.players.values()].find((pl) => !pl.bot);
        me.x = 0; me.z = 15;
      });
      await shot('gate', +(process.env.WAIT ?? 9000));
    }
  }
  if (errs.length) console.log('ошибки:', errs.slice(0, 8));
  await b.close();
})();
