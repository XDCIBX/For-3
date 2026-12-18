// node tools/browser/arena.cjs <префикс> [WxH] [качество] — арена дуэлей: общий вид и ракурсы (V=top,game,gate,loggia,col,stands). Нужен dev-сервер на 5173.
const { chromium } = require('playwright');
const pre = process.argv[2] ?? 'a';
const [W, H] = (process.argv[3] ?? '1280x720').split('x').map(Number);
const Q = process.argv[4] ?? 'high';
const VIEWS = (process.env.V ?? 'top,game,gate,loggia,col').split(',');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await ctx.addInitScript((q) => localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang: 'ru', quality: q, sound: false, music: false, haptics: false })), Q);
  const p = await ctx.newPage();
  p.setDefaultTimeout(400000);
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('err ' + m.text().slice(0, 200)); });
  await p.goto('http://localhost:5173/?shots=1&round=5', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#solo');
  await p.click('#solo');
  await p.waitForTimeout(1500);
  await p.evaluate(() => { const A = window.__app; A.conn.send({ t: 'ready', v: true }); A.conn.send({ t: 'start' }); });
  for (let i = 0; i < 100; i++) {
    const ph = await p.evaluate(() => window.__app.conn.room.game.phase);
    if (ph === 'duel' || ph === 'duel_intro') break;
    await p.waitForTimeout(500);
  }
  // Замораживаем бой: герои стоят, таймер не идёт
  await p.evaluate(() => { const g = window.__app.conn.room.game; setInterval(() => { g.timer = 40; for (const q of g.players.values()) { q.hp = q.stats.maxHp; q.input = { mx: 0, mz: 0 }; } }, 50); });
  await p.waitForTimeout(3000);
  const cams = {
    top: { pos: [0, 34, 22], look: [0, 0, -1], fov: 50 },
    game: null,
    gate: { pos: [-4, 3.5, 3], look: [12, 2.5, 0], fov: 55 },
    loggia: { pos: [0, 4, -2], look: [0, 3.5, -14], fov: 55 },
    col: { pos: [-1, 3, 1], look: [-4.6, 2, -4.6], fov: 55 },
    stands: { pos: [6, 6, 6], look: [12, 4, -10], fov: 55 },
  };
  for (const v of VIEWS) {
    await p.evaluate((c) => { window.__app.engine.camOverride = c; }, cams[v]);
    await p.waitForTimeout(2500);
    await p.screenshot({ path: `${pre}_${v}.png`, timeout: 400000 });
    console.log('снято', v);
  }
  console.log('ошибки', errs);
  const info = await p.evaluate(() => { const r = window.__app.engine.renderer.info; return { calls: r.render.calls, tris: r.render.triangles, geo: r.memory.geometries }; });
  console.log(JSON.stringify(info));
  await b.close();
})();
