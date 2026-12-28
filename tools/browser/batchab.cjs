// node batchab.cjs <качество> <battle:N|world|siege> <класс> <имя>: один и тот же кадр со сборкой и без — разница пикселей и отрисовок
const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const [q, what, cls, out] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: q === 'ultra' ? { width: 480, height: 270 } : { width: 800, height: 450 } });
  await ctx.addInitScript(([q, cls]) => { localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang: 'en', quality: q, sound: false, music: false })); localStorage.setItem('w25-last-class', cls);
    // До нужного кадра ничего не рисуем: программная отрисовка «ультра» — минуты на кадр
    const P = WebGL2RenderingContext.prototype; window.__draw = false;
    for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'blitFramebuffer']) { const f = P[n]; P[n] = function (...a) { if (window.__draw) f.apply(this, a); }; } }, [q, cls]);
  const p = await ctx.newPage(); p.setDefaultTimeout(110000);
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('ERR', m.text().slice(0, 300)));
  const round = what.startsWith('battle') ? +what.split(':')[1] : 0;
  await p.goto(`http://localhost:5173/${round ? '?round=' + round : ''}`, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#solo');
  if (round) { await p.click('#solo'); await p.waitForTimeout(600); await p.evaluate((cls) => { const c = window.__app.conn; c.send({ t: 'pick', cls }); c.send({ t: 'ready', v: true }); c.send({ t: 'start' }); }, cls); }
  else await p.click('#test-endgame');
  await p.waitForFunction((w) => { const g = window.__app.conn?.room?.game; if (!g) return false;
    if (w.startsWith('battle')) return g.phase === 'battle' && g.mobs.size >= 6;
    if (['town', 'siege_prep'].includes(g.phase) || (w === 'siege' && g.phase === 'world')) g.timer = Math.min(g.timer, 0.2);
    return g.phase === w; }, what);
  await p.evaluate(() => { const g = window.__app.conn.room.game; for (const pl of g.players.values()) pl.hp = pl.stats.maxHp = 1e9; for (const m of g.mobs.values()) { m.maxHp *= 50; m.hp = m.maxHp * 0.6; } });
  await p.waitForTimeout(2500);
  await p.evaluate(() => { const g = window.__app.conn.room.game; let n = 0; window.__c = setInterval(() => { for (const pl of g.players.values()) { pl.cds.fill(0); const s = n % 5; try { g.castSkill ? g.castSkill(pl, s, 0.7, 0.7, 5) : g.command(pl.id, { t: 'cast', s, dx: 0.7, dz: 0.7, d: 5 }); } catch (e) { window.__e = String(e); } } n++; }, 250); });
  await p.waitForTimeout(4500); console.log(await p.evaluate(() => { clearInterval(window.__c); return window.__e ?? ''; }));
  const r = await p.evaluate(() => {
    const E = window.__app.engine, R = E.renderer, sc = E.stage.scene, gl = R.getContext();
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    window.__draw = true;
    // «Ультра» — вместе с постобработкой: затенение, свечение, размытие краёв
    const full = E.composer && E.quality === 'ultra' ? () => E.renderUltra() : () => R.render(sc, E.camera);
    const shot = () => { R.setRenderTarget(null); R.info.autoReset = false; R.info.reset(); full(); R.info.autoReset = true; const a = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, a); return [a, R.info.render.calls, R.info.render.triangles, R.domElement.toDataURL('image/png')]; };
    E.frameN++; const on = shot();
    const hook = sc.onBeforeRender; sc.onBeforeRender = () => {}; E.flats.run([], E.camera); E.batch.run([], E.camera);
    const off = shot(); const off2 = shot();
    // Время процессора на один кадр: крошечное окно, чтобы закраска не мешала
    window.__draw = false;
    const px = R.getPixelRatio(), size = [R.domElement.width / px, R.domElement.height / px]; R.setSize(16, 9, false);
    const bench = (on) => { sc.onBeforeRender = on ? hook : () => {}; if (!on) { E.flats.run([], E.camera); E.batch.run([], E.camera); } const t = []; for (let i = 0; i < 90; i++) { E.frameN++; const t0 = performance.now(); R.render(sc, E.camera); t.push(performance.now() - t0); if (i % 15 === 14) gl.finish(); } t.sort((a, b) => a - b); return t[30].toFixed(2); };
    const time = [bench(0), bench(1), bench(0), bench(1)].join(' / ');
    sc.onBeforeRender = hook; R.setSize(size[0], size[1], false);
    const cmp = (a, b) => { let n = 0, max = 0, big = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d > 2) n++; if (d > 12) big++; if (d > max) max = d; } return `${((n / (a.length / 4)) * 100).toFixed(3)} % (>2), ${big} точек (>12), предел ${max}`; };
    return { time, on: on[1], off: off[1], diff: cmp(on[0], off[0]), self: cmp(off[0], off2[0]), a: on[3], b: off[3], mobs: E.mobs.size, flows: (() => { let n = 0, v = 0; sc.traverseVisible((o) => { if (o.material?.uniforms?.uErode && !o.material.defines?.FLOW_PACK) n++; if (o.material?.defines?.FLOW_PACK) v++; }); return n + '/' + v; })() };
  });
  console.log(`${q} ${what} ${cls}: отрисовок ${r.off} → ${r.on}, мобов ${r.mobs}, слоёв ${r.flows}, мс процессора без/со сборкой ${r.time}; разница ${r.diff}; сам с собой ${r.self}`);
  for (const k of ['a', 'b']) fs.writeFileSync(`${out}_${k}.png`, Buffer.from(r[k].split(',')[1], 'base64'));
  await b.close();
})();
