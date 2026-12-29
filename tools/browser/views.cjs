// Обход сцены игры камерой: несколько ракурсов за один запуск (dev-сервер на 5173).
// node views.cjs <префикс> <battle|tavern|perk|town|world|siege_prep|siege> "<имя:x,y,z>tx,ty,tz>fov;…"
//   ракурс «имя:me» — обычная игровая камера с интерфейсом; координаты с «@» в начале имени — относительно героя.
// Переменные: Q=high|ultra|low, R=волна, WH=1280x720, LV=4 (поселение), CLS=класс, GO=x,z (поставить героя), CAMP=boar (к лагерю стаи), WAIT=мс, LANG_UI=ru
const { chromium } = require('playwright');
(async () => {
  const [name, phase, list] = process.argv.slice(2);
  const E = process.env;
  const [W, H] = (E.WH ?? '1280x720').split('x').map(Number);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(([q, lang, cls]) => {
    localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang, quality: q, sound: false, music: false, haptics: false }));
    localStorage.setItem('w25-last-class', cls);
  }, [E.Q ?? 'high', E.LANG_UI ?? 'ru', E.CLS ?? 'warrior']);
  const p = await ctx.newPage();
  p.setDefaultTimeout(80000);
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 300)); });
  await p.goto(`http://localhost:${E.PORT ?? 5173}/?shots=1&round=${E.R ?? 6}`, { waitUntil: 'domcontentloaded' });
  await p.click('#solo');
  await p.waitForTimeout(1000);
  await p.click('#ready');
  await p.waitForTimeout(200);
  await p.click('#start');
  await p.waitForFunction(() => window.__app?.conn?.room?.game?.phase === 'battle', null, { polling: 100 });
  await p.evaluate(([phase, LV, go, camp]) => {
    const g = window.__app.conn.room.game;
    const me = g.players.get(window.__app.st.myId);
    for (const q of g.players.values()) {
      for (const k of Object.keys(q.town)) q.town[k] = LV;
      q.gold = 1500;
    }
    if (phase !== 'battle') {
      g.mobs.clear();
      g.spawnQueue.length = 0;
      if (phase === 'tavern') g.enterTavern();
      else if (phase === 'perk') g.enterPerks();
      else if (phase === 'town') g.enterTown();
      else g.enterWorld();
      if (phase.startsWith('siege')) g.enterSiegePrep();
      if (phase === 'siege') { g.siegeTargets = new Map([[me.id, [...g.players.keys()].find((id) => id !== me.id)]]); g.startSieges(); }
      else g.timer = 900;
      // Карточки: на часах — обычное время, но оно не идёт
      if (phase === 'perk') setInterval(() => { g.timer = 24; }, 20);
    }
    if (go) [me.x, me.z] = go;
    if (camp) { const c = g.world.camps.find((k) => k.pack[0] === camp); const l = Math.hypot(c.x, c.z); me.x = c.x - (c.x / l) * 5; me.z = c.z - (c.z / l) * 5; }
    setInterval(() => { for (const q of g.players.values()) if (q.hp > 0) q.hp = q.stats.maxHp; }, 100);
  }, [phase, +(E.LV ?? 4), E.GO ? E.GO.split(',').map(Number) : null, E.CAMP ?? null]);
  await p.waitForTimeout(+(E.WAIT ?? 7000));
  for (const v of list.split(';')) {
    const [nm, cam] = v.split(':');
    await p.evaluate(([nm, cam]) => {
      const A = window.__app;
      const free = cam !== 'me';
      document.querySelector('#ui').style.visibility = free ? 'hidden' : '';
      A.engine.cleanShot = free;
      if (!free) return void (A.engine.camOverride = null);
      const [pos, look, fov] = cam.split('>');
      const me = A.conn.room.game.players.get(A.st.myId);
      const at = (s) => { const c = s.split(',').map(Number); if (nm[0] === '@') { c[0] += me.x; c[2] += me.z; } return c; };
      A.engine.camOverride = { pos: at(pos), look: at(look), fov: +(fov ?? 50) };
    }, [nm, cam]);
    await p.waitForTimeout(cam === 'me' ? 1500 : 900);
    await p.screenshot({ path: `${name}_${nm.replace('@', '')}.png`, timeout: 80000 });
  }
  console.log('ошибки', JSON.stringify([...new Set(errs)]));
  await b.close();
})().catch((e) => { console.log('СБОЙ', e.message.slice(0, 400)); process.exit(1); });
