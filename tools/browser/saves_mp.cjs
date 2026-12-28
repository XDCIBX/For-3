// node saves_mp.cjs [папка для снимков] — сохранение по сети: двое играют на настоящем сервере, волна пройдена, оба вышли; один продолжает
// игру в новой комнате «с друзьями», второй входит по коду и получает своего героя. Нужны vite (5173) и сервер (2567).
// PART=1 — контрольная точка по сети и порча данных, PART=2 — продолжение вдвоём (по ~50 с). Кадры здесь редкие: проверяется не картинка.
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2] ?? '/tmp';
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const part = +(process.env.PART ?? 0);
  let bad = 0; const t0 = Date.now();
  const check = (ok, text) => { if (!ok) bad++; console.log(`${((Date.now() - t0) / 1000).toFixed(0)}с`, ok ? 'да ' : 'НЕТ', text); };
  const open = async (name) => {
    const ctx = await b.newContext({ viewport: { width: 640, height: 360 } });
    await ctx.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => window.setTimeout(() => raf(f), 250); });
    await ctx.addInitScript((name) => localStorage.setItem('three-heroes-settings', JSON.stringify({ name, lang: 'ru', quality: 'low', sound: false, music: false, server: `ws://localhost:${2567}` })), name);
    const p = await ctx.newPage(); p.setDefaultTimeout(60000);
    p.on('pageerror', (e) => { bad++; console.log('PAGEERROR', name, e.message); });
    await p.goto(`http://localhost:${process.env.PORT ?? 5173}/`, { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#solo');
    return p;
  };
  const st = (p, f) => p.evaluate(`(${f})(window.__app.st)`);
  const phase = (p, ph) => p.waitForFunction((ph) => window.__app.st.phase === ph, ph);
  const [a, c] = await Promise.all([open('Аня'), open('Боря')]);
  const join = async (host, guest) => { const code = await st(host, (s) => s.code); await guest.evaluate((code) => window.__app.connect({ t: 'join', code, name: window.__app.settings.name }), code); await guest.waitForSelector('.lobby'); return code; };
  const send = (p, m) => p.evaluate((m) => window.__app.conn.send(m), m);
  if (part !== 2) {
  await a.click('#create'); await a.waitForSelector('.lobby');
  await join(a, c);
  await send(a, { t: 'pick', cls: 'dwarf' }); await send(c, { t: 'pick', cls: 'summoner' });
  for (const p of [a, c]) await send(p, { t: 'ready', v: true });
  await a.waitForTimeout(300); await send(a, { t: 'start' }); await phase(a, 'battle');
  const point = await a.evaluate(() => window.__app.point);
  check(point?.H.length === 2 && point.at === 'start', `контрольная точка пришла по сети: ${JSON.stringify(point).length} байт`);
  // Своё сохранение по сети — с контрольной точки
  console.log('   подпись:', await a.evaluate(() => window.__app.saveNow()));
  // Подделка: сервер отвечает ошибкой и живёт дальше
  await a.evaluate(() => window.__app.leave());
  await a.evaluate(() => window.__app.connect({ t: 'create', name: 'Аня', save: { v: 1, H: [{ c: 'нет такого' }] } }));
  await a.waitForFunction(() => /повреждено/.test(document.querySelector('#err')?.textContent ?? '')); check(true, 'испорченное сохранение — понятная ошибка');
  }
  if (part !== 1) {
    // Сохранение пятой волны, будто Аня и Боря играли долго
    await a.evaluate(() => {
      const { Room } = window.__shared;
      const g = new Room('ТЕСТ').game;
      for (const [n, cls] of [['Аня', 'dwarf'], ['Боря', 'summoner']]) { const q = g.addPlayer(n, false); g.handle(q.id, { t: 'pick', cls }); g.handle(q.id, { t: 'ready', v: true }); }
      g.handle([...g.players.keys()][0], { t: 'addBot' }); g.handle([...g.players.keys()][0], { t: 'start' }); for (let i = 0; i < 200 && !g.point; i++) g.update(0.05);
      const s = structuredClone(g.point); s.rd = 5; s.at = 'done'; for (const h of s.H) { h.g = 640; h.tw = { forge: 2 }; h.pk = { g_savior: 1 }; }
      localStorage.setItem('triom-saves', JSON.stringify([{ key: 'a-x', auto: true, t: Date.now(), net: true, me: 'dwarf', s }]));
      window.__app.showMenu();
    });
  await a.waitForSelector('#resume'); await a.screenshot({ path: `${out}/n1.png` });
  await a.click('#resume'); await a.waitForSelector('.lobby .saved-box b'); await a.waitForFunction(() => window.__app.st.saved);
  const code2 = await join(a, c); check(/^[A-Z0-9]{4}$/.test(code2), `новая комната ${code2}`);
  await a.waitForFunction(() => window.__app.st.order.length === 2); await a.waitForTimeout(600); await a.screenshot({ path: `${out}/n2.png` }); await c.screenshot({ path: `${out}/n3.png` });
  check((await st(a, (s) => s.me.c)) === 'dwarf' && (await st(c, (s) => s.me.c)) === 'summoner', 'каждый при своём герое');
  check(await a.evaluate(() => /5 · Легко/.test(document.querySelector('.saved-box b').textContent) && document.querySelector('.diff-box').style.display === 'none'), 'волна и сложность — в табличке, выбрать другую нельзя');
  for (const p of [a, c]) await send(p, { t: 'ready', v: true });
  await a.waitForTimeout(300); await send(a, { t: 'start' });
  await Promise.all([phase(a, 'perk'), phase(c, 'perk')]);
  check(await st(a, (s) => s.order.length === 3 && s.snap.P.filter((q) => q.bot).length === 1), 'свободного героя ведёт бот');
  const me = await st(c, (s) => ({ rd: s.round, g: s.me.g, t: s.me.town?.forge, pk: s.me.pk }));
  check(me.rd === 5 && me.g === 640 && me.t === 2 && me.pk?.g_savior === 1, `игра продолжилась: ${JSON.stringify(me)}`);
  await c.waitForTimeout(800); await c.screenshot({ path: `${out}/n4.png` });
  }
  console.log(bad ? `ошибок: ${bad}` : 'всё верно');
  await b.close();
})();
