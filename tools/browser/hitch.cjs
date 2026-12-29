// node hitch.cjs <quality> <round|endgame> [сек] [класс] — рывки: где кадр (или сборка сцены) занимает много времени и почему.
// Проходит фазы ускоренно (мобов добивает, таверну пропускает) и пишет: долгие вызовы кадра и снимка, компиляции
// шейдеров посреди игры, крупные загрузки в видеопамять. Время отрисовки swiftshader вычитается — важен наш JS.
const { chromium } = require('playwright');
(async () => {
  const [q = 'high', round = '4', sec = '60', cls = 'mage'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 480, height: 270 } });
  await ctx.addInitScript(([q, cls]) => {
    localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang: 'en', quality: q, sound: false, music: false }));
    localStorage.setItem('w25-last-class', cls);
    const S = (window.__h = { links: 0, up: 0, tex: 0, stacks: [], log: [] });
    const P = WebGL2RenderingContext.prototype;
    const wrap = (n, f) => { const o = P[n]; P[n] = function (...a) { f(a); return o.apply(this, a); }; };
    wrap('linkProgram', () => { S.links++; if (S.on) S.stacks.push(new Error().stack.split('\n').slice(3).map((s) => (s.match(/at (\S+) .*\/([\w-]+\.ts)[^:]*:(\d+)/) || []).slice(1, 4).join(' ')).filter(Boolean).slice(0, 4).join(' < ')); });
    wrap('bufferData', (a) => { S.up += typeof a[1] === 'number' ? 0 : (a[1]?.byteLength ?? 0); });
    const px = (a) => { const s = a[a.length - 1]; S.tex += s && s.byteLength ? s.byteLength : s && s.width ? s.width * s.height * 4 : 0; };
    for (const n of ['texImage2D', 'texSubImage2D', 'texSubImage3D', 'texImage3D']) wrap(n, px);
  }, [q, cls]);
  const p = await ctx.newPage();
  p.setDefaultTimeout(200000);
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  p.on('console', (m) => { if (m.type() === 'error') console.log('ERR', m.text().slice(0, 200)); });
  await p.goto(`http://localhost:${process.env.PORT ?? 5173}/${+round ? `?round=${round}` : ''}`, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#solo');
  await p.evaluate(() => {
    const A = window.__app, S = window.__h, E = A.engine;
    const seen = {};
    const time = (o, k, name) => { const f = o[k].bind(o); o[k] = (...a) => {
      const l0 = S.links, u0 = S.up, t0u = S.tex, r0 = S.gl; S.stacks.length = 0; S.on = true;
      const t0 = performance.now(); const r = f(...a); const ms = performance.now() - t0 - (S.gl - r0); S.on = false;
      const ph = A.st.phase + ' r' + A.st.round;
      const dl = S.links - l0, du = (S.up - u0) / 1e6, dt = (S.tex - t0u) / 1e6;
      if (ms > 40 || dl || du > 3 || dt > 8) S.log.push({ ph, name, ms: Math.round(ms), links: dl, geo: +du.toFixed(1), tex: +dt.toFixed(1), why: [...new Set(S.stacks)].slice(0, 3).join(' || ') });
      return r; }; };
    S.gl = 0;
    const R = E.renderer, rr = R.render.bind(R);
    R.render = (s, c) => { const l = S.links; const t0 = performance.now(); rr(s, c); const d = performance.now() - t0; S.gl += d; };
    time(E, 'frame', 'кадр'); time(E, 'sync', 'снимок'); time(E, 'onEvents', 'события'); time(A, 'onPhase', 'фаза');
  });
  if (+round) {
    await p.click('#solo'); await p.waitForTimeout(800);
    await p.evaluate((c) => window.__app.conn.send({ t: 'pick', cls: c }), cls);
    await p.waitForTimeout(2500); await p.evaluate(() => { const c = window.__app.conn; c.send({ t: 'ready', v: true }); c.send({ t: 'start' }); });
  } else await p.click('#test-endgame');
  const T0 = Date.now(); let last = '';
  while (Date.now() - T0 < +sec * 1000) {
    const ph = await p.evaluate(() => {
      const A = window.__app; const g = A.conn?.room.game; if (!g) return 'нет игры';
      // Герои не гибнут (кроме дуэлей): между опросами проходит много тиков, одной лечебной поправки мало
      if (!g.__safe) { g.__safe = true; const hurt = g.damagePlayer.bind(g); g.damagePlayer = (...a) => (g.phase.startsWith('duel') ? hurt(...a) : undefined); }
      // Бой с драконом у людей — минуты: за это время собирается открытый мир
      if (g.phase === 'battle') for (const m of g.mobs.values()) if (m.spawnT <= 0 && Math.random() < 0.25 && (m.kind !== 'dragon' || A.engine.prepared)) g.damageMob(m, m.kind === 'dragon' ? m.maxHp * 0.1 : 1e9, false, [...g.players.values()][0]);
      if (g.phase === 'duel') for (const q of g.players.values()) if (!q.spectator && Math.random() < 0.2) g.damagePlayer(q, 80, false, null);
      // Обычный игрок сидит в таверне десятки секунд — даём подготовке сцен закончиться (swiftshader рисует 2–4 кадра в секунду)
      const idle = A.engine.prepared === undefined || (A.engine.prepared && (window.__idle = (window.__idle ?? 0) + 1) > 6);
      if (!A.engine.prepared) window.__idle = 0;
      if (idle && (g.phase === 'tavern' || g.phase === 'town' || g.phase === 'siege_prep' || g.phase === 'siege_shop')) { const me = [...g.players.values()][0]; me.gold = 9999; if (g.phase === 'tavern' && g.shop[0]) A.conn.send({ t: 'buy', id: g.shop[(Math.random() * g.shop.length) | 0].id }); if (g.timer < (g.phase === 'tavern' ? 40 : 55)) g.timer = Math.min(g.timer, 0.5); }
      const me0 = [...g.players.values()][0];
      if (g.phase === 'perk' && !me0.picked) document.querySelector('.perk-screen:not(.picked) .pcard')?.click();
      if (g.phase === 'world' && g.timer > 12) g.timer = 12;
      if (g.phase === 'siege' && g.timer > 14) g.timer = 14;
      for (let i = 0; i < 4; i++) A.conn.send({ t: 'cast', s: i, dx: Math.random() - 0.5, dz: Math.random() - 0.5, d: 5 });
      return g.phase + ' r' + g.round;
    }).catch((e) => 'ошибка ' + e.message);
    if (ph !== last) { last = ph; process.stdout.write(`${((Date.now() - T0) / 1000).toFixed(0)}с ${ph}; `); }
    if (ph.startsWith('gameover')) break;
    await p.waitForTimeout(250);
  }
  console.log();
  const log = await p.evaluate(() => window.__h.log);
  const by = new Map();
  for (const l of log) { const k = `${l.ph} ${l.name}`; const o = by.get(k) ?? { n: 0, ms: 0, max: 0, links: 0, geo: 0, tex: 0, why: '' }; o.n++; o.ms += l.ms; o.max = Math.max(o.max, l.ms); o.links += l.links; o.geo += l.geo; o.tex += l.tex; if (!o.why && l.why) o.why = l.why; by.set(k, o); }
  for (const [k, o] of by) console.log(`${k}: ×${o.n}, самый долгий ${o.max} мс, шейдеров ${o.links}, геометрий ${o.geo.toFixed(1)} МБ, текстур ${o.tex.toFixed(1)} МБ ${o.why.slice(0, 260)}`);
  if (!log.length) console.log('рывков нет');
  await b.close(); process.exit(0);
})();
