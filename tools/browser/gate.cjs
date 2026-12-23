// node gate.cjs <начало имени снимков> <уровень стен 1–5> [качество] [out|in] — ворота города: кадры открытия и настоящий проход героя (dev-сервер)
const { chromium } = require('playwright');
(async () => {
  const [out, lvl = '5', q = 'high', side='out'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 640, height: 400 } });
  await ctx.addInitScript((q) => localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'L', lang: 'ru', quality: q, sound: false, music: false })), q);
  const p = await ctx.newPage(); p.setDefaultTimeout(40000);
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  await p.goto('http://localhost:5173/?shots=1', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#solo'); await p.evaluate(() => document.querySelector('#solo').click()); await p.waitForSelector('#ready'); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelector('#ready').click()); await p.waitForTimeout(200); await p.evaluate(() => document.querySelector('#start').click());
  await p.waitForFunction(() => window.__app?.conn?.room?.game?.phase === 'battle');
  const r = await p.evaluate(async ([lvl, side]) => {
    const app = window.__app, e = app.engine, g = app.conn.room.game;
    for (const pl of g.players.values()) for (const k of Object.keys(pl.town)) pl.town[k] = +lvl;
    g.round = 25; g.mobs.clear(); g.spawnQueue.length = 0; g.enterWorld(); g.timer = 900; g.camps = []; g.mobs.clear();
    const me = g.players.get(app.st.myId); me.invulnT = 1e9;
    await new Promise((r) => setTimeout(r, 1500));
    // дальше кадры считаем сами
    app.loop = () => {};
    const render = e.frame.bind(e);
    const c = g.world.cities[0], ry = Math.atan2(-c.x, -c.z);
    window.__g = { app, e, g, me, c, ry, render };
    return { c, keys: Object.keys(app).length };
  }, [lvl, side]);
  console.log(JSON.stringify(r));
  const info = await p.evaluate(([side]) => {
    const { e, c } = window.__g, s = e.stage, city = s.cities[0];
    const ry = city.root.rotation.y, gx = city.root.position.x + Math.sin(ry) * 10, gz = city.root.position.z + Math.cos(ry) * 10;
    const k = side === 'in' ? -1 : 1;
    window.__cam = { gx, gz, ry };
    e.camOverride = { pos: [gx + Math.sin(ry) * 9.5 * k + Math.cos(ry) * 3, side==='in'?7:5.5, gz + Math.cos(ry) * 9.5 * k - Math.sin(ry) * 3], look: [gx, 1.5, gz] };
    return Object.keys(e.camOverride);
  }, [side]);
  await p.addStyleTag({ content: '#ui,#vignette{display:none!important}' });
  const shots = [['0', 0, false], ['1', 0.3, true], ['3', 1.2, true], ['6',2.6,false]];
  for (const [n, dt, near] of shots) {
    await p.evaluate(([dt, near]) => {
      const s = window.__g.e.stage, g = s.cities[0].gate;
      s.updateGate0 ??= s.updateGate; s.updateGate = () => {}; g.near(near);
      for (let t = 0; t < dt; t += 0.02) g.update(0.02, (x) => (window.__ev ??= []).push(x));
    }, [dt, near]);
    await p.evaluate(() => { const { e } = window.__g; e.frame(0.016); });
    await p.screenshot({ path: `${out}${n}.png` });
  }
  // Настоящий проход: герой переставляется по прямой снаружи внутрь
  console.log(await p.evaluate(async () => {
    const { e, g, me, app } = window.__g, s = e.stage; s.updateGate = s.updateGate0;
    const { gx, gz, ry } = window.__cam, out = [];
    for (const d of [14, 9, 6, 0, -6, -8, -11]) {
      me.x = gx + Math.sin(ry) * d; me.z = gz + Math.cos(ry) * d; app.pred = null;
      e.sync(app.st);
      for (let i = 0; i < 4; i++) { await new Promise((r) => setTimeout(r, 60)); e.sync(app.st); e.frame(0.05); }
      const h = e.heroPos(app.st.myId);
      out.push(d + ':' + s.cities[0].gate.isOpen + '(' + Math.hypot(h.x - gx, h.z - gz).toFixed(1) + ')');
    }
    return out.join(' ');
  }));
  console.log(await p.evaluate(() => window.__ev), errs.slice(0, 4));
  await b.close();
})();
