// Позы и гибель войск, героев, мобов и разрушение сооружений (кадры замороженной анимации).
// node unitposes.cjs <префикс> <сцена: poses|one|deaths|hm|structs> [кадры: wide,left,right,side,oneSide,oneFront,structs] [LV] [T — время гибели, с]
// Нужен dev-сервер клиента (5173).
const { chromium } = require('playwright');
const CAMS = {
  wide: { pos: [0, 3.2, 24.5], look: [0, 0.9, 16], fov: 42 },
  left: { pos: [-3.5, 2.0, 20.5], look: [-3.5, 0.9, 16], fov: 40 },
  right: { pos: [3.5, 2.2, 21], look: [3.5, 1.0, 16], fov: 40 },
  side: { pos: [9, 2.6, 16], look: [0, 0.9, 16], fov: 45 },
  walkSide: { pos: [-0.2, 1.6, 28], look: [-0.2, 0.9, 16], fov: 38 },
  walkInf: { pos: [-3.3, 1.1, 22.5], look: [-3.3, 0.75, 16], fov: 36 },
  walkSp: { pos: [-3.3, 1.05, 9.2], look: [-3.3, 0.75, 14.6], fov: 38 },
  walkKn: { pos: [2.7, 1.5, 24], look: [2.7, 1.0, 16], fov: 36 },
  oneSide: { pos: [3.6, 1.4, 18.6], look: [0, 0.9, 16], fov: 40 },
  oneFront: { pos: [0, 1.5, 20], look: [0, 0.9, 16], fov: 40 },
  structs: { pos: [0, 7, 36], look: [0, 2, 23], fov: 48 },
};
(async () => {
  const [name = 'p', scene = 'poses', shots = 'wide', LV = '3', T = '1'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang: 'ru', quality: 'high', sound: false, music: false })));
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
    g.mobs.clear(); g.spawnQueue.length = 0;
    g.phase = 'tavern'; g.enterTown(); g.timer = 900;
  });
  await p.waitForTimeout(6000);
  await p.evaluate(async ([scene, LV, T]) => { window.__T = T;
    const S = await import('/src/render/soldiers.ts');
    const sc = window.__app.engine.stage.scene;
    const put = (k, x, z, rot, fn) => {
      const u = new S.UnitModel(k, 0xd04a3a, LV, x, z);
      u.root.position.set(x, 0, z); u.root.rotation.y = rot ?? 0; sc.add(u.root);
      for (let i = 0; i < 30; i++) u.update(0.05, false);
      fn?.(u);
      return u;
    };
    const run = (u, t, mv = false, sp = 0) => { for (let x = 0; x < t; x += 0.02) u.update(0.02, mv, sp); };
    const atk = (u, t) => { u.update(0.02, false); for (let i = 0; i < 70; i++) { u.playAttack(); u.update(0.04, false); } u.playAttack(); run(u, t); };
    const die = (u, t) => { u.dying = 0.001; run(u, t); };
    if (scene === 'poses') {
      put('spearman', -6, 16, 0);
      put('spearman', -4.5, 16, 0, (u) => atk(u, 0.12));
      put('spearman', -3, 16, 0, (u) => atk(u, 0.26));
      put('bowman', -1.5, 16, 0, (u) => run(u, 0.4, true, 3.4));
      put('bowman', 0, 16, 0, (u) => atk(u, 0.35));
      put('bowman', 1.5, 16, 0, (u) => atk(u, 1.3));
      put('knight', 3.6, 15.6, 0, (u) => run(u, 0.37, true, 5.2));
      put('knight', 6.4, 15.6, 0, (u) => atk(u, 0.17));
    } else if (scene === 'walk') {
      // Цикл шага: пехота бегом (3.5) и шагом (1.3) в разных фазах, рыцари — шаг, рысь, галоп (вид сбоку)
      for (let i = 0; i < 5; i++) put('spearman', -5.5 + i * 1.1, 14.6, Math.PI / 2, (u) => run(u, 1 + i * 0.09, true, 3.5));
      for (let i = 0; i < 4; i++) put('bowman', -5.5 + i * 1.1, 17.2, Math.PI / 2, (u) => run(u, 1 + i * 0.16, true, 1.3));
      put('knight', 1.2, 17.6, Math.PI / 2, (u) => run(u, 1.2, true, 1.5));
      put('knight', 4.2, 17.6, Math.PI / 2, (u) => run(u, 1.2, true, 4.2));
      put('knight', 4.2, 14.4, Math.PI / 2, (u) => run(u, 1.25, true, 5.25));
      put('knight', 1.2, 14.4, Math.PI / 2, (u) => run(u, 1.32, true, 5.25));
    } else if (scene === 'one') {
      put('spearman', 0, 16, 0, (u) => atk(u, 2.0));
      put('bowman', 1.6, 16, 0, (u) => atk(u, 1.3));
      put('spearman', -1.6, 16, 0, (u) => atk(u, 0.26));
    } else if (scene === 'hm') {
      const H = await import('/src/render/heroes.ts');
      const M = await import('/src/render/mobs.ts');
      const T = +(window.__T ?? 1);
      const st = (dead) => ({ speed: 0, dead, stun: false, frozen: false, whirl: false, dash: false, invuln: false, buff: false });
      const hero = (cls, x, rot, t) => {
        const h = new H.HeroModel(cls); h.root.position.set(x, 0, 16); h.root.rotation.y = rot; sc.add(h.root);
        for (let i = 0; i < 20; i++) h.update(0.05, st(false));
        for (let x2 = 0; x2 < t; x2 += 0.02) h.update(0.02, st(true));
      };
      const mob = (k, x, z, rot, t) => {
        const m = new M.MobModel(k); m.root.position.set(x, 0, z); m.root.rotation.y = rot; sc.add(m.root);
        const ms = { moving: false, windup: false, stun: false, frozen: false, burn: false, slow: false, spawning: false };
        for (let i = 0; i < 20; i++) m.update(0.05, ms);
        m.dying = 0.001; for (let x2 = 0; x2 < t; x2 += 0.02) m.update(0.02, ms);
      };
      hero('warrior', -5, 0, T * 0.5);
      hero('mage', -3, 0.4, T);
      hero('dwarf', -1, -0.5, T * 1.6);
      mob('orc', 1, 16, 0, T * 0.6);
      mob('skeleton', 3, 16, 0.6, T);
      mob('direwolf', 5.2, 16, 1.2, T);
      mob('troll', 0, 20.5, 0, T * 1.2);
      mob('slime', 4, 19, 0, T);
    } else if (scene === 'deaths') {
      put('spearman', -6, 16, 0, (u) => die(u, 0.12));
      put('spearman', -4.5, 16, 0, (u) => die(u, 0.45));
      put('spearman', -3, 16, 0, (u) => die(u, 0.62));
      put('bowman', -1.5, 16, 0, (u) => die(u, 1.4));
      put('bowman', 0, 16, Math.PI / 2, (u) => die(u, 1.4));
      put('knight', 2.6, 15.6, 0, (u) => die(u, 0.5));
      put('knight', 6, 15.6, 0.5, (u) => die(u, 1.5));
      put('catapult', 0, 20, Math.PI, (u) => die(u, 1.2));
    } else {
      put('tower', -6, 24, 0, (u) => die(u, +(window.__T ?? 1.0)));
      put('gate', 0, 24, 0, (u) => die(u, +(window.__T ?? 1.0)));
      put('treb', 6, 23, 0, (u) => die(u, +(window.__T ?? 1.0)));
    }
    document.querySelector('#ui').style.visibility = 'hidden';
    window.__app.engine.cleanShot = true;
    window.__app.engine.stage.shadowsDirty = true;
  }, [scene, +LV, +T]);
  for (const s of shots.split(',')) {
    await p.evaluate((c) => (window.__app.engine.camOverride = c), CAMS[s]);
    await p.waitForTimeout(2500);
    await p.screenshot({ path: `${name}_${s}.png`, timeout: 600000 });
    console.log('снимок', s);
  }
  if (errs.length) console.log('ошибки:', errs.slice(0, 5));
  await b.close();
})();
