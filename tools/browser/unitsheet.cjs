// Лист моделей войск и сооружений осады (UnitModel — как в бою) перед воротами поселения, лицом к камере.
// node unitsheet.cjs <префикс> [уровень 1..5] [WxH] [качество] [кадры: units,closeK,closeS,closeB,structs]
// Нужен dev-сервер клиента (5173).
const { chromium } = require('playwright');
const CAMS = {
  units: { pos: [0, 2.6, 23], look: [0, 1.1, 16], fov: 40 },
  closeS: { pos: [-3.6, 1.5, 18.2], look: [-3.6, 1.0, 16], fov: 40 },
  closeB: { pos: [-1.2, 1.5, 18.2], look: [-1.2, 1.0, 16], fov: 40 },
  closeK: { pos: [1.6, 2.0, 19.6], look: [1.4, 1.4, 16], fov: 42 },
  closeC: { pos: [4.6, 2.2, 19.6], look: [4.4, 0.9, 16], fov: 42 },
  side: { pos: [6.5, 2.0, 15.6], look: [0, 1.2, 15.8], fov: 40 },
  structs: { pos: [0, 6, 33], look: [0, 2.5, 22], fov: 45 },
};
(async () => {
  const [name = 'us', lvArg = '5', size = '1280x720', q = 'high', shots = 'units,closeS,closeB,closeK,closeC,structs'] = process.argv.slice(2);
  const [W, H] = size.split('x').map(Number);
  const LV = +lvArg;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(([q]) => localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang: 'ru', quality: q, sound: false, music: false })), [q]);
  const p = await ctx.newPage();
  p.setDefaultTimeout(600000);
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await p.goto('http://localhost:5173/?shots=1', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#solo');
  await p.click('#solo'); await p.waitForTimeout(1200);
  await p.click('#ready'); await p.waitForTimeout(300); await p.click('#start');
  await p.waitForFunction(() => window.__app?.conn?.room?.game?.phase === 'battle', null, { timeout: 120000 });
  await p.evaluate(() => {
    const g = window.__app.conn.room.game;
    const me = g.players.get(window.__app.st.myId);
    for (const k of Object.keys(me.town)) me.town[k] = 2;
    g.mobs.clear();
    g.spawnQueue.length = 0;
    g.phase = 'tavern';
    g.enterTown();
    g.timer = 900;
  });
  await p.waitForTimeout(6000);
  await p.evaluate(async (LV) => {
    const S = await import('/src/render/soldiers.ts');
    const scene = window.__app.engine.stage.scene;
    const units = [];
    const put = (k, x, z, rot = 0) => {
      const u = new S.UnitModel(k, 0xd04a3a, LV, x, z);
      u.root.position.set(x, 0, z);
      u.root.rotation.y = rot;
      scene.add(u.root);
      units.push(u);
      return u;
    };
    put('spearman', -3.6, 16);
    put('bowman', -1.2, 16);
    put('knight', 1.4, 15.6);
    put('catapult', 4.4, 15.6, Math.PI);
    put('tower', -5, 24);
    put('treb', 0, 23);
    const gt = put('gate', 5, 24);
    void gt;
    for (let i = 0; i < 40; i++) for (const u of units) u.update(0.05, false);
    window.__units = units;
    document.querySelector('#ui').style.visibility = 'hidden';
    window.__app.engine.cleanShot = true;
    window.__app.engine.stage.shadowsDirty = true;
  }, LV);
  for (const s of shots.split(',')) {
    await p.evaluate((c) => (window.__app.engine.camOverride = c), CAMS[s]);
    await p.waitForTimeout(+(process.env.SHOT_WAIT ?? 2500));
    await p.screenshot({ path: `${name}_${s}.png`, timeout: 600000 });
    console.log('снимок', s);
  }
  if (errs.length) console.log('ошибки:', errs.slice(0, 5));
  await b.close();
})();
