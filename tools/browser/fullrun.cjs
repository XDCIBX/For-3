// node fullrun.cjs <класс> [с волны] — полный прогон 25 волн в браузере (dev-сервер, PORT=, MIN= — предел в минутах): ошибки страницы, утечки памяти, FPS
const { chromium } = require('playwright');
(async () => {
  const CLS = process.argv[2] ?? 'warrior';
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info'] });
  const p = await browser.newPage({ viewport: { width: 480, height: 222 }, hasTouch: true, isMobile: true });
  const errs = [];
  // Сообщение попадает в журнал сразу и один раз; служебные (клики, драйвер) — не ошибки
  const note = (t) => { if (/GPU stall due to ReadPixels|KHR_parallel_shader_compile/.test(t) || errs.includes(t)) return; errs.push(t); console.log('   ! ' + t); };
  p.on('pageerror', (e) => note('PAGEERROR ' + e.message));
  p.on('console', (m) => { const t = m.text(); if (t.startsWith('КЛИК')) return console.log('   ' + t); if (m.type() === 'error' || m.type() === 'warning') note(m.type() + ' ' + t.slice(0, 300)); });
  await p.goto(`http://localhost:${process.env.PORT ?? 5173}/` + (process.argv[3] ? `?round=${process.argv[3]}` : ''));
  await p.evaluate(() => document.addEventListener('click', (e) => { const t = e.target.closest && e.target.closest('button'); if (t) console.warn('КЛИК ' + (t.id || t.className) + ' ' + t.textContent.slice(0, 30)); }, true));
  await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelector('#solo')?.click()); await p.waitForTimeout(800);
  // Класс занят ботом — бот берёт прежний класс игрока
  await p.evaluate((c) => { const a = window.__app; const ps = [...a.conn.room.game.players.values()]; const me = ps.find((q) => !q.bot), o = ps.find((q) => q.bot && q.cls === c); if (o) { o.cls = HERO_FREE(ps); } a.conn.send({ t: 'pick', cls: c }); function HERO_FREE(l) { return ['warrior', 'mage', 'archer', 'hunter', 'summoner', 'werewolf', 'dwarf', 'trader', 'umbra', 'alchemist'].find((k) => !l.some((q) => q.cls === k)); } }, CLS);
  await p.waitForTimeout(300);
  await p.evaluate(() => document.querySelector('#ready')?.click()); await p.waitForFunction(() => { const b = document.querySelector('#start'); return b && !b.disabled; }); await p.evaluate(() => document.querySelector('#start')?.click());
  // В волнах герои не ранятся (иначе без снаряжения не дойти), поселение и открытый мир короче
  await p.waitForFunction(() => window.__app.conn?.room);
  await p.evaluate(() => {
    const g = window.__app.conn.room.game;
    const hurt = g.damagePlayer.bind(g);
    g.damagePlayer = (...a) => (g.phase === 'battle' || g.phase === 'world' ? undefined : hurt(...a));
    setInterval(() => { const m = { town: 4, world: 12, siege_prep: 4, siege: 25, siege_shop: 6 }[g.phase]; if (m) g.timer = Math.min(g.timer, m); }, 300);
  });
  const T0 = Date.now();
  let lastR = 0, frames = 0, lastPh = '', lastSnd = '';
  const fpsStart = { t: Date.now(), f: 0 };
  await p.evaluate(() => { window.__frames = 0; const f = () => { window.__frames++; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  const LIMIT = Number(process.env.MIN ?? 45) * 60 * 1000;
  let done = false;
  while (Date.now() - T0 < LIMIT) {
    const st = await p.evaluate(() => {
      const a = window.__app;
      if (!a.conn) return { lost: true, screen: a.screen, ui: document.querySelector('#ui')?.innerText?.slice(0, 300) };
      const g = a.conn.room.game;
      const mem = a.engine.renderer.info.memory; const ren = a.engine.renderer.info.render;
      return { ph: g.phase, r: g.round, mobs: g.mobs.size, geo: mem.geometries, tex: mem.textures, prog: a.engine.renderer.info.programs?.length, calls: ren.calls, heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : 0, frames: window.__frames, res: g.result, dom: document.getElementsByTagName('*').length, snd: `${window.__sfx?.con?.kind}/${window.__sfx?.scene}` };
    });
    if (st.lost) { console.log('СЕССИЯ ПОТЕРЯНА', JSON.stringify(st)); await p.screenshot({ path: 'lost.png' }); break; }
    if (st.ph !== lastPh) { console.log('  фаза', st.ph, 'волна', st.r, 't=' + ((Date.now() - T0) / 1000).toFixed(0) + 'с'); lastSnd = ''; }
    if (st.snd !== lastSnd) console.log('    музыка/место:', (lastSnd = st.snd));
    if (st.ph === 'gameover') { console.log('КОНЕЦ', JSON.stringify(st.res)); done = true; break; }
    if (st.r !== lastR && (st.ph === 'battle' || st.ph === 'duel')) {
      const fps = ((st.frames - fpsStart.f) / ((Date.now() - fpsStart.t) / 1000)).toFixed(1);
      console.log(`волна ${st.r} ${st.ph}: геометрий ${st.geo} текстур ${st.tex} шейдеров ${st.prog} вызовов ${st.calls} heap ${st.heap}МБ DOM ${st.dom} fps(пред.) ${fps} t=${((Date.now() - T0) / 1000).toFixed(0)}с`);
      fpsStart.t = Date.now(); fpsStart.f = st.frames; lastR = st.r;
      await p.screenshot({ path: `run_${CLS}_${st.r}.png`, timeout: 120000 }).catch(() => console.log('   (снимок не успел)'));
    }
    // Управление: джойстик и кнопки умений касаниями
    if (st.ph === 'battle' || st.ph === 'duel') {
      const x = 120 + Math.random() * 60, y = 150 + Math.random() * 40;
      await p.touchscreen.tap(x, y).catch(() => {});
      for (const s of ['.sk.s0', '.sk.s1', '.sk.s2', '.sk.s3', '.sk.s4']) if (Math.random() < 0.4) { const b = await p.$(s); const bb = b && await b.boundingBox(); if (bb) await p.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2); }
      // Ускоряем: через пару секунд боя добиваем мобов (кроме дракона — его ранят частями)
      await p.evaluate(() => {
        if (!window.__app.conn) return;
        const g = window.__app.conn.room.game;
        for (const m of g.mobs.values()) { if (m.spawnT > 0) continue; if (m.kind === 'dragon') g.damageMob(m, m.maxHp * 0.06, false, null); else if (Math.random() < 0.3) g.damageMob(m, 1e9, false, null); }
        if (g.phase === 'duel') for (const q of g.players.values()) if (q.bot && Math.random() < 0.2) g.damagePlayer(q, 60, false, null);
      });
    }
    // Выбор усиления или пути: случайная карточка
    if (st.ph === 'perk') {
      const cards = await p.$$('.perk-screen:not(.picked) .pcard');
      if (cards.length) await cards[Math.floor(Math.random() * cards.length)].tap().catch(() => {});
    }
    if (st.ph === 'tavern' && lastPh !== 'tavern') {
      await p.waitForTimeout(1500);
      const cards = await p.$$('.item');
      for (const c of cards.slice(0, 2)) { await c.tap().catch(() => {}); await p.waitForTimeout(200); }
      await p.evaluate(() => document.querySelector('#tready')?.click()).catch(() => {});
    }
    lastPh = st.ph;
    await p.waitForTimeout(400);
  }
  if (!done) console.log(`НЕ ДОШЛИ ДО КОНЦА: остановились на волне ${lastR}, фаза ${lastPh}`);
  console.log('ошибки:', errs.length ? errs : 'нет');
  await browser.close();
})();
