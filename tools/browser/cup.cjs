// Турнир осад на экране: node cup.cjs <префикс> [WxH] [качество] — сервер игры на PORT (5173).
// Снимки: сборы (prep, только по просьбе), заставка осады, лавка торговца после первой осады, заставка второй, ожидание третьего игрока или лавка, финал, итоги.
// Переменные: LANG_UI=ru, CLS=класс, ROLE=play|watch (свой герой в первой осаде или третий), STEPS=shop,wait,over (какие снимки), LV=4.
const { chromium } = require('playwright');
(async () => {
  const [name = 'cup', size = '1280x720', q = 'high'] = process.argv.slice(2);
  const E = process.env;
  const [W, H] = size.split('x').map(Number);
  const steps = (E.STEPS ?? 'intro,shop,second,wait,final,over').split(',');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +(E.DPR ?? 1) });
  await ctx.addInitScript(([q, lang, cls]) => {
    localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang, quality: q, sound: false, music: false, haptics: false }));
    localStorage.setItem('w25-last-class', cls);
  }, [q, E.LANG_UI ?? 'ru', E.CLS ?? 'warrior']);
  const p = await ctx.newPage();
  p.setDefaultTimeout(90000);
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 300)); });
  await p.goto(`http://localhost:${E.PORT ?? 5173}/?shots=1&round=6`, { waitUntil: 'domcontentloaded' });
  await p.click('#solo');
  await p.waitForTimeout(800);
  await p.evaluate((cls) => window.__app.conn.send({ t: 'pick', cls }), E.CLS ?? 'warrior');
  await p.click('#ready');
  await p.waitForTimeout(200);
  await p.click('#start');
  await p.waitForFunction(() => window.__app?.conn?.room?.game?.phase === 'battle', null, { polling: 100 });
  const shot = async (n) => {
    if (!steps.includes(n)) return;
    await p.screenshot({ path: `${name}_${n}.png` });
    steps.splice(steps.indexOf(n), 1);
    if (steps.length) return;
    // Остальные снимки не просили
    console.log('ошибки', JSON.stringify([...new Set(errs)]));
    await b.close();
    process.exit(0);
  };
  const phase = (ph) => p.waitForFunction((x) => window.__app.conn.room.game.phase === x && window.__app.st.phase === x, ph, { polling: 100 });
  // Снаряжение и дома — как к концу игры; осады решаем сами: win — берёт ли штурмующий город
  await p.evaluate(([LV]) => {
    const A = window.__app, g = A.conn.room.game;
    const ps = [...g.players.values()];
    g.mobs.clear();
    g.spawnQueue.length = 0;
    g.round = 25;
    for (const q of ps) {
      for (const k of Object.keys(q.town)) q.town[k] = LV;
      q.gold = 2400;
    }
    g.enterWorld();
    g.enterSiegePrep();
    g.timer = 600;
  }, [+(E.LV ?? 4)]);
  if (steps.includes('prep')) {
    await phase('siege_prep');
    await p.waitForTimeout(+(E.WAIT ?? 2500));
    await shot('prep');
  }
  await p.evaluate(([role]) => {
    const A = window.__app, g = A.conn.room.game, ps = [...g.players.values()], me = g.players.get(A.st.myId);
    const [a, b] = ps.filter((q) => q !== me);
    if (role === 'watch') { me.connected = true; a.bot = false; a.connected = true; g.siegeTargets.set(a.id, b.id); me.bot = true; }
    else g.siegeTargets.set(me.id, a.id);
    g.startSieges();
    if (role === 'watch') { me.bot = false; a.bot = true; }
    window.__decide = (win) => { g.setPhase('siege', 60); for (const n of [...g.minions.values()]) if (n.u && n.u.kind === 'gate' && win) g.damageMinion(n, 1e9, false); g.endSiege(win); g.timer = 0.6; };
    // Боты не торопятся: снимок успевает
    window.__hold = setInterval(() => { if (g.phase === 'siege_shop') g.timer = 40; if (g.phase === 'siege_intro') g.timer = 3; for (const q of ps) if (g.phase === 'siege_shop' && q !== me) q.ready = false; }, 50);
  }, [E.ROLE ?? 'play']);
  if (E.V) setInterval(async () => console.log(Date.now() % 1e6, await p.evaluate(() => { const g = window.__app?.conn?.room?.game; return g ? g.phase + ' ' + g.timer.toFixed(1) + ' / ' + window.__app.st.phase : '-'; }).catch((e) => e.message.slice(0, 80))), 5000);
  const next = () => p.evaluate(() => window.__app.conn.room.game.nextRoundOfSieges());
  await phase('siege_intro');
  await p.waitForTimeout(+(E.WAIT ?? 2500));
  await shot('intro');
  await p.evaluate((w) => window.__decide(w), E.WIN1 !== '0');
  await phase('siege_shop');
  await p.waitForTimeout(+(E.WAIT ?? 2500));
  await shot('shop');
  await next();
  await phase('siege_intro');
  await p.waitForTimeout(1500);
  await shot('second');
  await p.evaluate(() => window.__decide(false));
  await phase('siege_shop');
  await p.waitForTimeout(+(E.WAIT ?? 2500));
  await shot('wait');
  await next();
  await phase('siege_intro');
  await p.waitForTimeout(1500);
  await shot('final');
  await p.evaluate(() => window.__decide(true));
  await phase('gameover');
  await p.waitForTimeout(1500);
  await shot('over');
})().catch((e) => { console.log('СБОЙ', e.message.slice(0, 400)); process.exit(1); });
