// node sharp.cjs [качество] [кадров в секунду] [ШxВ] — чёткость на экране телефона (3 точки на точку CSS): размер картинки в меню, лобби, бою и таверне, когда
// телефон сам держит столько кадров. Отрисовка подменена пустой, поэтому видеокарта ни при чём и разрешение должно остаться полным. Нужен dev-сервер. ~1 мин.
const { chromium } = require('playwright');
(async () => {
  const [q = 'high', fps = '30', size = '956x440'] = process.argv.slice(2);
  const [width, height] = size.split('x').map(Number);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  const p = await c.newPage(); p.setDefaultTimeout(90000);
  let bad = 0;
  p.on('pageerror', (e) => (bad++, console.log('ERR', e.message)));
  await p.addInitScript(([q, fps]) => {
    localStorage.setItem('three-heroes-settings', JSON.stringify({ quality: q, lang: 'ru', music: 0, sound: 0 }));
    // Телефон отдаёт обновления экрана не чаще fps
    const raf = window.requestAnimationFrame.bind(window); let next = 0, list = [];
    const pump = (t) => { raf(pump); if (t < next - 2) return; next = Math.max(next + 1000 / fps, t); const l = list; list = []; for (const f of l) f(t); };
    raf(pump); window.requestAnimationFrame = (f) => list.push(f);
  }, [q, +fps]);
  await p.goto('http://localhost:5173/');
  await p.waitForFunction(() => !!window.__app);
  await p.evaluate(() => { const e = window.__app.engine; e.renderer.render = () => {}; if (e.composer) e.composer.render = () => {}; e.ensureComposer = () => {}; e.renderUltra = () => {}; });
  const tap = (s) => p.waitForSelector(s, { state: 'attached' }).then(() => p.evaluate((q) => document.querySelector(q)?.click(), s));
  const look = async (name, ms) => {
    await p.waitForTimeout(ms);
    const r = await p.evaluate(() => { const e = window.__app.engine, d = e.renderer.domElement; return { w: d.width, h: d.height, k: d.width / d.clientWidth, hz: e.res.hz, s: e.res.scale }; });
    const ok = r.s > 0.99 && r.k > (q === 'low' ? 1.7 : 2.2); if (!ok) bad++;
    console.log(`${ok ? ' ' : '✗'} ${name}: ${r.w}×${r.h} (${r.k.toFixed(2)} точки на точку CSS, ×${r.s.toFixed(2)}), экран ${r.hz} Гц`);
  };
  await look('меню', 8000);
  await tap('#solo'); await look('лобби', 9000);
  await tap('#ready'); await p.waitForFunction(() => !document.querySelector('#start')?.disabled); await tap('#start');
  await p.evaluate(() => { window.__app.conn.room.game.damagePlayer = () => {}; });
  await p.waitForFunction(() => window.__app.st.phase === 'battle'); await look('бой', 9000);
  await p.evaluate(() => { const g = window.__app.conn.room.game; const t = setInterval(() => { for (const m of g.mobs.values()) m.hp = Math.min(m.hp, 1); if (g.phase !== 'battle') clearInterval(t); }, 200); });
  await p.waitForFunction(() => window.__app.st.phase === 'perk', null, { timeout: 60000 }).catch(() => {});
  await p.evaluate(() => { const a = window.__app; if (a.st.phase === 'perk') a.conn.send({ t: 'perk', id: a.st.me.of[0] }); });
  await p.waitForFunction(() => window.__app.st.phase === 'tavern', null, { timeout: 40000 }).then(() => look('таверна', 8000)).catch(() => console.log('  до таверны не дошли'));
  console.log(bad ? `не так: ${bad}` : 'чётко везде'); await b.close();
})();
