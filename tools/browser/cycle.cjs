// node cycle.cjs [игр] [волны через запятую] — несколько игр подряд в одной вкладке: меню → волна, усиление, таверна, поселение → следующая волна → выход через паузу → меню.
// После каждого выхода в меню — сколько форм, текстур и памяти занято: от игры к игре расти не должно. PORT=, QUALITY= (high). ~40 с на игру.
const { chromium } = require('playwright');
(async () => {
  const games = +(process.argv[2] ?? 3);
  const rounds = (process.argv[3] ?? '2,21,2').split(',');
  const url = `http://localhost:${process.env.PORT ?? 5173}/`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const p = await browser.newPage({ viewport: { width: 480, height: 222 }, hasTouch: true, isMobile: true });
  p.setDefaultTimeout(90000);
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  p.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|KHR_parallel/.test(t)) errs.push(m.type() + ' ' + t.slice(0, 200)); });
  await p.addInitScript((q) => localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'L', lang: 'ru', quality: q, sound: false, music: false })), process.env.QUALITY ?? 'high');
  const info = () => p.evaluate(() => { window.gc?.(); const a = window.__app, e = a.engine, m = e.renderer.info.memory, g = a.conn?.room.game; return `экран ${a.screen}, ${g ? g.phase + ' ' + g.round : 'без игры'}: форм ${m.geometries}, текстур ${m.textures}, шейдеров ${e.renderer.info.programs.length}, память страницы ${Math.round(performance.memory.usedJSHeapSize / 1e6)} МБ`; });
  // Нажатия — через DOM: на swiftshader playwright подолгу ждёт «неподвижности» кнопки
  const tap = async (q) => { await p.waitForSelector(q, { state: 'attached' }); await p.evaluate((q) => document.querySelector(q).click(), q); };
  const until = async (want) => {
    for (let i = 0; i < 200; i++) {
      const ph = await p.evaluate(() => { const g = window.__app.conn.room.game; if (g.phase === 'battle') { g.spawnQueue = []; for (const m of g.mobs.values()) g.damageMob(m, 1e9, false, null); } else g.timer = Math.min(g.timer, 1.5); return g.phase; });
      if (want.includes(ph)) return ph;
      await p.waitForTimeout(400);
    }
    throw new Error('не дождались: ' + want);
  };
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#solo', { state: 'attached' });
  await p.waitForTimeout(3000);
  console.log('меню до игр   ', await info());
  for (let i = 0; i < games; i++) {
    await p.evaluate((r) => history.replaceState(null, '', '/?round=' + r), rounds[i % rounds.length]);
    await tap('#solo');
    await tap('#ready');
    await p.waitForFunction(() => { const s = document.querySelector('#start'); return s && !s.disabled; });
    await tap('#start');
    await until(['tavern']);
    await p.waitForTimeout(1500);
    await until(['town']);
    await p.waitForTimeout(1500);
    await until(['battle', 'duel']);
    await p.waitForTimeout(1500);
    console.log(`игра ${i + 1}: бой   `, await info());
    // Выход через меню паузы: первое нажатие — подтверждение, второе — выход
    await tap('#pause');
    await p.waitForTimeout(400);
    if (await p.$('.pause-ov #pmenu')) await tap('.pause-ov #pmenu');
    await p.waitForSelector('.modal .btn.red', { state: 'attached' });
    // Подтверждение ждёт 3 секунды, а кадр здесь бывает и дольше — нажимаем внутри страницы
    await p.evaluate(async () => { const b = document.querySelector('.modal .btn.red'); b.click(); await new Promise((r) => setTimeout(r, 200)); b.click(); });
    await p.waitForFunction(() => window.__app.screen === 'menu' && !window.__app.conn);
    await p.waitForTimeout(4000);
    console.log(`игра ${i + 1}: в меню`, await info());
  }
  console.log('ошибки:', errs.length ? errs : 'нет');
  await browser.close();
})();
