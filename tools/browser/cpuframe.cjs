// node cpuframe.cjs <quality> <round|world> [сек] — сколько процессора тратит один кадр и на что (мс на кадр).
// Сама растеризация (swiftshader) идёт в другом процессе; здесь — наш JS и обход сцены three.
const { chromium } = require('playwright');
(async () => {
  const [q = 'high', round = '14', sec = '15'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 480, height: 270 } });
  await ctx.addInitScript((q) => localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang: 'en', quality: q, sound: false, music: false })), q);
  const p = await ctx.newPage(); p.setDefaultTimeout(100000);
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p.goto(`http://localhost:5173/${+round ? '?round=' + round : ''}`, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#solo');
  if (+round) { await p.click('#solo'); await p.waitForTimeout(800); await p.evaluate(() => { const c = window.__app.conn; c.send({ t: 'ready', v: true }); c.send({ t: 'start' }); }); } else await p.click('#test-endgame');
  
  await p.waitForFunction((r) => { const g = window.__app.conn.room.game; if (!r && g.phase === 'town') g.timer = Math.min(g.timer, 0.2); return r ? g.phase === 'battle' && g.mobs.size >= 8 : g.phase === 'world'; }, +round);
  await p.evaluate(() => { const g = window.__app.conn.room.game; for (const pl of g.players.values()) pl.hp = pl.stats.maxHp = 1e9; for (const m of g.mobs.values()) m.hp = m.maxHp = 1e9; });
  await p.waitForTimeout(5000);
  await p.evaluate(() => { window.__fr = 0; const E = window.__app.engine; const f = E.frame.bind(E); E.frame = (d) => { window.__fr++; f(d); }; });
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 }); await cdp.send('Profiler.start');
  await p.waitForTimeout(+sec * 1000);
  const { profile } = await cdp.send('Profiler.stop');
  const { fr, info } = await p.evaluate(() => { const E = window.__app.engine; let n = 0, m = 0; E.stage.scene.traverse((o) => { n++; if (o.matrixAutoUpdate) m++; }); return { fr: window.__fr, info: `узлов ${n} (с пересчётом матрицы ${m}), мобов ${E.mobs.size}, отрисовок ${E.renderer.info.render.calls}, треугольников ${E.renderer.info.render.triangles}` }; });
  const byId = new Map(profile.nodes.map((n) => [n.id, n])); const par = new Map(); for (const n of profile.nodes) for (const c of n.children ?? []) par.set(c, n.id);
  const nm = (x) => { const f = byId.get(x).callFrame; return `${f.functionName || '?'} ${f.url.split('/').pop().split('?')[0]}:${f.lineNumber + 1}`; };
  const self = new Map(), tot = new Map();
  profile.samples.forEach((id, i) => { const d = profile.timeDeltas[i] / 1000; self.set(nm(id), (self.get(nm(id)) ?? 0) + d); const s = new Set(); for (let x = id; x !== undefined; x = par.get(x)) s.add(nm(x)); for (const k of s) tot.set(k, (tot.get(k) ?? 0) + d); });
  const top = (m, k) => [...m].filter(([k]) => !/^\((idle|program|root)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, k).map(([k, v]) => `${(v / fr).toFixed(2).padStart(6)} ${k}`);
  console.log(`${q} ${round}: кадров ${fr}; ${info}`);
  const A = top(self, 26), B = top(tot, 26);
  for (let i = 0; i < 26; i++) console.log((A[i] ?? '').padEnd(58), B[i] ?? '');
  await b.close();
})();
