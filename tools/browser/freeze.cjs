// node freeze.cjs <с волны|endgame> [по волну] [качество] [класс] — зависания: проходит игру подряд и записывает каждую долгую задачу главного потока
// (кадр, снимок, вход в фазу, сборка сцены) с деревом функций, которые её заняли. Рисование отключено (вызовы drawElements и прочие пустые),
// поэтому кадры идут часто, как на настоящем устройстве, а видно именно работу самой игры.
// SELF=1 — сводка по функциям, LINKS=1 — какие шейдеры собрались прямо в кадре, MEM=1 — память по фазам, LIMIT — предел в секундах.
// PORT — где клиент (5173; лучше сборка без сжатия), MIN — от скольких мс задача долгая (50), TOP — сколько показать (14), LEN — секунд боя в волне (5).
const { chromium } = require('playwright');
(async () => {
  const [from = '1', to = '99', q = 'high', cls = 'mage'] = process.argv.slice(2);
  const MIN = +(process.env.MIN ?? 50);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info'] });
  const ctx = await b.newContext({ viewport: { width: 640, height: 300 } });
  await ctx.addInitScript(
    ([q, cls]) => {
      if (!localStorage.getItem('three-heroes-settings')) localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'L', lang: 'ru', quality: q, sound: false, music: false }));
      localStorage.setItem('w25-last-class', cls);
      const P = WebGL2RenderingContext.prototype;
      for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'clear', 'blitFramebuffer', 'generateMipmap']) P[k] = function () {};
      const S = (window.__z = { links: 0, frames: 0, phases: [] });
      const link = P.linkProgram;
      P.linkProgram = function (...a) { S.links++; return link.apply(this, a); };
    },
    [q, cls],
  );
  const p = await ctx.newPage();
  p.setDefaultTimeout(200000);
  const errs = new Set();
  p.on('pageerror', (e) => errs.add('PAGEERROR ' + e.message + ' ' + (e.stack ?? '').split('\n')[1]));
  p.on('console', (m) => m.type() === 'error' && errs.add(m.text().slice(0, 200)));
  await p.goto(`http://localhost:${process.env.PORT ?? 5173}/${+from ? `?round=${from}` : ''}`, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#solo', { state: 'attached' });
  await p.waitForTimeout(2500);
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
  await cdp.send('Profiler.start');
  // Какие материалы собирают шейдер прямо при отрисовке игрового кадра, а не во время подготовки
  await p.evaluate(() => {
    const E = window.__app.engine, R = E.renderer, Z = window.__z;
    Z.live = [];
    const pr = E.prepare.bind(E);
    E.prepare = (...a) => { Z.prep = true; try { return pr(...a); } finally { Z.prep = false; } };
    const rb = R.renderBufferDirect;
    R.renderBufferDirect = function (cam, scene, geo, mat, obj, group) {
      const n = Z.links, t = performance.now();
      rb.call(this, cam, scene, geo, mat, obj, group);
      if (Z.links > n && !Z.prep && Z.live.length < 200) { const up = []; for (let o = obj; o && up.length < 4; o = o.parent) up.push(o.name || o.userData.kind || o.type); Z.live.push(`${window.__app.st.phase} ${window.__app.st.round} ${mat.type} ${mat.name} ${mat.customProgramCacheKey?.().slice(0, 60).replace(/\s+/g, ' ')} · ${up.join('<')} · ${Object.keys(geo.attributes).join()} · сцена ${E.stage.name} · ${Math.round(performance.now() - t)} мс`); }
    };
    window.__ext = !!R.getContext().getExtension('KHR_parallel_shader_compile');
  });
  if (process.env.LINKS) console.log('фоновая сборка шейдеров:', await p.evaluate(() => window.__ext));
  await p.evaluate(() => (window.__z.t0 = performance.now()));
  if (+from) {
    await p.evaluate(() => document.querySelector('#solo').click());
    await p.waitForTimeout(700);
    await p.evaluate((c) => window.__app.conn.send({ t: 'pick', cls: c }), cls);
    await p.waitForTimeout(+(process.env.LOBBY ?? 5) * 1000);
    await p.evaluate(() => { const c = window.__app.conn; c.send({ t: 'ready', v: true }); c.send({ t: 'start' }); });
  } else await p.evaluate(() => document.querySelector('#test-endgame').click());
  await p.waitForFunction(() => window.__app.conn?.room?.game?.phase && window.__app.conn.room.game.phase !== 'lobby');
  // Управление — внутри страницы, раз в 100 мс: игрок ходит, бьёт всеми умениями, выбирает карточку, покупает, строит
  await p.evaluate(([to, len]) => {
    const A = window.__app, Z = window.__z;
    let was = '', t0 = 0, acted = 0;
    const g0 = () => A.conn?.room?.game;
    const f = () => { Z.frames++; requestAnimationFrame(f); };
    requestAnimationFrame(f);
    Z.timer = setInterval(() => {
      const g = g0();
      if (!g) return;
      if (!g.__safe) { g.__safe = true; const hurt = g.damagePlayer.bind(g); g.damagePlayer = (...a) => (g.phase.startsWith('duel') || g.phase.startsWith('siege') ? hurt(...a) : undefined); }
      const key = g.phase + ' ' + g.round;
      const now = performance.now();
      if (key !== was) { was = key; t0 = now; acted = 0; Z.phases.push([now, key, Z.frames, performance.memory?.usedJSHeapSize ?? 0, A.engine.renderer.info.memory.geometries, A.engine.renderer.info.memory.textures]); }
      const age = (now - t0) / 1000;
      if (g.phase === 'gameover' || g.round > to) { Z.done = true; return; }
      const me = [...g.players.values()].find((x) => !x.bot);
      if (Math.random() < 0.15) { const a = Math.random() * 6.3; A.conn.send({ t: 'in', mx: Math.cos(a), mz: Math.sin(a) }); }
      for (let i = 0; i < 5; i++) if (Math.random() < 0.25) A.conn.send({ t: 'cast', s: i, dx: Math.random() - 0.5, dz: Math.random() - 0.5, d: 5 });
      if (g.phase === 'battle' && age > len) for (const m of g.mobs.values()) if (m.spawnT <= 0 && Math.random() < 0.1) { if (m.kind !== 'dragon') g.damageMob(m, m.boss ? m.maxHp * 0.12 : 1e9, false, me); else if (A.engine.prepared || age > 40) g.damageMob(m, m.maxHp * 0.1, false, me); }
      if (g.phase === 'duel' && age > len) for (const x of g.players.values()) if (!x.spectator && Math.random() < 0.1) g.damagePlayer(x, 60, false, null);
      if (g.phase === 'perk' && age > 1) document.querySelector('.perk-screen:not(.picked) .pcard')?.click();
      if ((g.phase === 'tavern' || g.phase === 'siege_shop') && age > 1.5) {
        if (acted++ < 3 && g.shop.length) { me.gold = Math.max(me.gold, 700); A.conn.send({ t: 'buy', id: g.shop[(Math.random() * g.shop.length) | 0].id }); }
        else if (acted > 8) A.conn.send({ t: 'ready', v: true });
      }
      if ((g.phase === 'town' || g.phase === 'siege_prep') && age > 1.5) {
        const B = ['forge', 'armory', 'temple', 'shrine', 'bank', 'walls', 'towers', 'trebuchet', 'spearmen', 'bowmen', 'knights', 'catapults'];
        if (g.phase === 'siege_prep' && acted < 12) for (const x of g.players.values()) x.gold = Math.max(x.gold, 1500);
        if (acted++ < 12) A.conn.send({ t: 'upgrade', b: B[(Math.random() * B.length) | 0] });
        else if (acted > 25) A.conn.send({ t: 'ready', v: true });
      }
      if (g.phase === 'world') g.timer = Math.min(g.timer, 25);
      if (g.phase === 'siege') g.timer = Math.min(g.timer, 30);
    }, 100);
  }, [+to, +(process.env.LEN ?? 5)]);
  await p.waitForFunction(() => window.__z.done, null, { polling: 500, timeout: +(process.env.LIMIT ?? 270) * 1000 }).catch(() => console.log('предел времени'));
  const Z = await p.evaluate(() => ({ t0: window.__z.t0, end: performance.now(), frames: window.__z.frames, links: window.__z.links, live: window.__z.live, phases: window.__z.phases }));
  const { profile } = await cdp.send('Profiler.stop');
  await b.close();
  const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
  for (const n of profile.nodes) for (const c of n.children ?? []) nodes.get(c).parent = n.id;
  const name = (n) => n.callFrame.functionName || '(без имени):' + n.callFrame.lineNumber;
  // Долгая задача — подряд идущие отметки, где поток занят
  const tasks = [];
  let t = profile.startTime, cur = null;
  const off = Z.t0 - profile.startTime / 1000;
  for (let i = 0; i < profile.samples.length; i++) {
    t += profile.timeDeltas[i];
    const n = nodes.get(profile.samples[i]);
    const nm = n.callFrame.functionName;
    if (nm === '(idle)' || nm === '(program)' && !cur) { if (cur) { cur.ms = (t - cur.t) / 1000; tasks.push(cur); } cur = null; continue; }
    // Новая задача начинается с корня: другой верхний вызов — другая задача
    let r = n, top = n;
    while (r.parent) { top = r; r = nodes.get(r.parent); if (r.callFrame.functionName === '(root)') break; }
    const system = nm.startsWith('(');
    if (!cur) cur = { t, ids: new Map(), top: top.id };
    else if (!system && top.id !== cur.top) { cur.ms = (t - cur.t) / 1000; tasks.push(cur); cur = { t, ids: new Map(), top: top.id }; }
    const d = (profile.timeDeltas[i + 1] ?? 0) / 1000;
    cur.ids.set(profile.samples[i], (cur.ids.get(profile.samples[i]) ?? 0) + d);
  }
  const phaseAt = (ms) => { let k = 'начало'; for (const h of Z.phases) if (h[0] <= ms) k = h[1]; return k; };
  const long = tasks.filter((x) => x.ms > MIN).sort((a, c) => c.ms - a.ms);
  const sec = (Z.end - Z.t0) / 1000;
  console.log(`${cls} ${q}: ${sec.toFixed(0)} с, кадров ${Z.frames} (${(Z.frames / sec).toFixed(0)} в секунду), шейдеров ${Z.links}, долгих задач (> ${MIN} мс) ${long.length}, всего ${Math.round(long.reduce((s, x) => s + x.ms, 0))} мс`);
  const by = new Map();
  for (const x of long) { const k = phaseAt(x.t / 1000 + off); const o = by.get(k) ?? [0, 0]; o[0]++; o[1] = Math.max(o[1], x.ms); by.set(k, o); }
  console.log([...by].map(([k, o]) => `${k}: ×${o[0]} до ${Math.round(o[1])}`).join(' · '));
  for (const x of long.slice(0, +(process.env.TOP ?? 14))) {
    const tot = new Map();
    for (const [id, d] of x.ids) for (let k = id; k; k = nodes.get(k).parent) tot.set(k, (tot.get(k) ?? 0) + d);
    // Самая тяжёлая ветка: спускаемся, пока один ребёнок забирает больше трети задачи
    const path = [];
    let n = nodes.get(x.top);
    for (;;) {
      path.push(`${name(n)} ${Math.round(tot.get(n.id) ?? 0)}`);
      const next = (n.children ?? []).map((c) => nodes.get(c)).sort((a, c) => (tot.get(c.id) ?? 0) - (tot.get(a.id) ?? 0));
      if (!next[0] || (tot.get(next[0].id) ?? 0) < x.ms / 3) { path.push('{' + next.slice(0, 4).filter((c) => tot.get(c.id) > 3).map((c) => `${name(c)} ${Math.round(tot.get(c.id))}`).join(', ') + '}'); break; }
      n = next[0];
    }
    console.log(`${Math.round(x.ms)} мс  [${phaseAt(x.t / 1000 + off)}, ${((x.t / 1000 + off - Z.t0) / 1000).toFixed(0)}с]  ${path.join(' > ')}`);
  }
  if (process.env.SELF) {
    // Чистое время функций внутри долгих задач: что ускорять
    const self = new Map();
    for (const x of long) for (const [id, d] of x.ids) { const k = name(nodes.get(id)); self.set(k, (self.get(k) ?? 0) + d); }
    console.log('чистое время, мс: ' + [...self].sort((a, c) => c[1] - a[1]).slice(0, 40).map(([k, d]) => `${k} ${Math.round(d)}`).join(', '));
    // Сколько всего заняла каждая функция вместе с вложенными (без повторов в одной ветке)
    const all = new Map();
    for (const x of long) for (const [id, d] of x.ids) { const seen = new Set(); for (let k = id; k; k = nodes.get(k).parent) { const m = name(nodes.get(k)); if (!seen.has(m)) { seen.add(m); all.set(m, (all.get(m) ?? 0) + d); } } }
    console.log('с вложенными, мс: ' + [...all].sort((a, c) => c[1] - a[1]).slice(0, 60).map(([k, d]) => `${k} ${Math.round(d)}`).join(', '));
  }
  if (process.env.LINKS) for (const l of Z.live) console.log('шейдер в кадре:', l);
  if (process.env.MEM) for (const h of Z.phases) console.log(`${h[1]}: куча ${Math.round(h[3] / 1e6)} МБ, форм ${h[4]}, текстур ${h[5]}`);
  console.log('ошибки:', errs.size ? [...errs] : 'нет');
})();
