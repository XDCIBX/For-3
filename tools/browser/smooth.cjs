// node smooth.cjs [world|волна] [сек] — плавность бега: рисование отключено (swiftshader не мешает), страница идёт в 60 кадров/с,
// скрипт гоняет героя клавишами и смотрит скорость каждого кадра: у своего героя, у ботов, мобов и камеры.
// NET=80 — с задержкой сети и двоичными снимками (RAW=1 — целыми), PORT=5174 — другая версия. Печатает разброс скорости и долю «рваных» кадров (скорость отличается от соседних больше чем на четверть), а также долгие кадры.
const { chromium } = require('playwright');
(async () => {
  const [round = '2', sec = '12'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 480, height: 270 } });
  await ctx.addInitScript(() => localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang: 'en', quality: 'low', sound: false, music: false })));
  const p = await ctx.newPage(); p.setDefaultTimeout(60000);
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p.goto(`http://localhost:${process.env.PORT ?? 5173}/${+round ? '?round=' + round : ''}`, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#solo');
  if (+round) {
    await p.evaluate(() => document.querySelector('#solo').click()); await p.waitForTimeout(800);
    await p.evaluate(() => { const c = window.__app.conn; c.send({ t: 'ready', v: true }); c.send({ t: 'start' }); });
  } else await p.evaluate(() => document.querySelector('#test-endgame').click());
  await p.waitForFunction(() => window.__app.st.phase && window.__app.st.phase !== 'lobby');
  await p.evaluate(() => {
    const g = window.__app.conn.room.game;
    g.damagePlayer = () => {}; // бегаем, не отвлекаясь на гибель
    setInterval(() => { if (g.phase === 'town') g.timer = Math.min(g.timer, 1); if (g.phase === 'battle') for (const m of g.mobs.values()) m.hp = m.maxHp; }, 100);
  });
  const want = +round ? 'battle' : 'world';
  await p.waitForFunction((w) => window.__app.st.phase === w, want);
  await p.evaluate(() => {
    const A = window.__app, E = A.engine;
    E.renderer.render = () => {}; E.composer && (E.composer.render = () => {}); E.res.lock = true;
    window.__rec = [];
    const f = E.frame.bind(E);
    E.frame = (dt, t) => {
      const t0 = performance.now(); f(dt, t);
      const o = { t, ms: performance.now() - t0, e: {} };
      for (const [id, v] of E.heroes) o.e[(id === A.st.myId ? 'свой ' : 'бот ') + id] = [v.model.root.position.x, v.model.root.position.z];
      for (const [id, v] of E.mobs) o.e['моб ' + id] = [v.model.root.position.x, v.model.root.position.z];
      o.e['камера'] = [E.camera.position.x, E.camera.position.z];
      window.__rec.push(o);
    };
  });
  // NET=80 — как по сети: задержка туда-обратно в мс и разброс прихода ±NET/6 (порядок сообщений сохраняется)
  if (process.env.NET) await p.evaluate(([rtt, raw]) => {
    const c = window.__app.conn, send = c.send.bind(c), on = c.onMessage;
    const line = (f) => { let free = 0; return (m) => { const at = Math.max(free, performance.now() + rtt / 2 + (Math.random() - 0.5) * (rtt / 3)); free = at; setTimeout(() => f(m), at - performance.now()); }; };
    c.send = line(send); c.onMessage = line(on); c.rtt = rtt / 1000;
    // И снимки как по сети: двоичные, тихие тики не посылаются (старые версии игры — целиком)
    const S = window.__shared, room = c.room;
    window.__net = { n: 0, bytes: 0, t: performance.now() };
    if (S?.WireEncoder && !raw) {
      const dec = new S.WireDecoder();
      room.wire = new S.WireEncoder();
      for (const rc of room.clients.values()) rc.binary = (d) => { window.__net.n++; window.__net.bytes += d.length; const m = dec.decode(d); if (m) c.onMessage(m); };
      room.resync();
    }
  }, [+process.env.NET, process.env.RAW === '1']);
  await p.waitForTimeout(1500);
  await p.evaluate(() => (window.__rec.length = 0));
  const T0 = Date.now();
  const keys = [['KeyD'], ['KeyD', 'KeyS'], ['KeyA'], ['KeyA', 'KeyW']];
  for (let i = 0; Date.now() - T0 < +sec * 1000; i++) {
    for (const k of keys[i % 4]) await p.keyboard.down(k);
    await p.waitForTimeout(1500);
    for (const k of keys[i % 4]) await p.keyboard.up(k);
  }
  const rec = await p.evaluate(() => window.__rec);
  if (process.env.NET) console.log(await p.evaluate(() => { const N = window.__net, s = (performance.now() - N.t) / 1000; return `снимков ${(N.n / s).toFixed(1)}/с по ${(N.bytes / Math.max(1, N.n)).toFixed(0)} байт`; }));
  const gaps = rec.slice(1).map((r, i) => r.t - rec[i].t);
  const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;
  console.log(`кадров ${rec.length}, период ${med(gaps).toFixed(1)} мс, пропусков (>1,5 периода) ${gaps.filter((g) => g > med(gaps) * 1.5).length}, JS кадра: медиана ${med(rec.map((r) => r.ms)).toFixed(1)}, макс ${Math.max(...rec.map((r) => r.ms)).toFixed(0)} мс`);
  const kinds = {};
  const ids = new Set(rec.flatMap((r) => Object.keys(r.e)));
  for (const id of ids) {
    const kind = id.split(' ')[0]; const K = (kinds[kind] ??= { n: 0, bad: 0, dev: [] });
    const v = [];
    for (let i = 1; i < rec.length; i++) { const a = rec[i - 1].e[id], c = rec[i].e[id]; const dt = (rec[i].t - rec[i - 1].t) / 1000; v.push(a && c && dt > 0.004 ? [(c[0] - a[0]) / dt, (c[1] - a[1]) / dt] : null); }
    for (let i = 3; i < v.length - 3; i++) {
      const w = v.slice(i - 3, i + 4); if (w.some((x) => !x)) continue;
      const m = [med(w.map((x) => x[0])), med(w.map((x) => x[1]))]; const sp = Math.hypot(...m); if (sp < 2) continue;
      const d = Math.hypot(v[i][0] - m[0], v[i][1] - m[1]) / sp; K.n++; K.dev.push(d); if (d > 0.25) K.bad++;
    }
  }
  for (const [k, o] of Object.entries(kinds)) if (o.n) { const s = o.dev.sort((a, c) => a - c); console.log(`${k}: кадров на бегу ${o.n}, рваных ${((100 * o.bad) / o.n).toFixed(1)} %, отклонение скорости: медиана ${(100 * med(s)).toFixed(1)} %, 95 % — ${(100 * s[Math.floor(s.length * 0.95)]).toFixed(0)} %`); }
  await b.close(); process.exit(0);
})();
