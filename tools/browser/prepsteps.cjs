// Долгие шаги подготовки сцен и моделей: каждый шаг генератора — это остановка игры, пусть и в «спокойной» фазе.
//   node tools/browser/prepsteps.cjs [сцены через запятую]   (нужен dev-сервер клиента, PORT)
// Сцены: tavern, town, upgrade, arena, lair, island, world, siege, army, heroes, mobs. MIN — от скольких мс показывать (16),
// TOP — сколько строк, SELF=1 — какие функции заняли шаг.
const { chromium } = require('playwright');
const PORT = process.env.PORT || 5173;
const MIN = +(process.env.MIN || 16);
const what = (process.argv[2] || 'tavern,town,upgrade,arena,lair,island,world,siege').split(',');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const w of what) {
    const p = await b.newPage({ viewport: { width: 300, height: 140 } });
    p.on('pageerror', (e) => console.log('ОШИБКА', e.message));
    await p.goto(`http://localhost:${PORT}/dev/prepsteps.html`, { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__steps, null, { timeout: 40000 });
    const cdp = await p.context().newCDPSession(p);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
    await cdp.send('Profiler.start');
    const r = await p.evaluate(([k, min]) => window.__steps(k, min), [w, MIN]);
    const { profile } = await cdp.send('Profiler.stop');
    const N = new Map(profile.nodes.map((n) => [n.id, n]));
    for (const n of profile.nodes) for (const c of n.children ?? []) N.get(c).parent = n.id;
    const name = (n) => n.callFrame.functionName || n.callFrame.url.split('/').pop().split('?')[0] + ':' + n.callFrame.lineNumber;
    let t = profile.startTime;
    const at = profile.samples.map((id, i) => [(t += profile.timeDeltas[i]), id]);
    console.log(`\n== ${w}: шагов ${r.n}, всего ${Math.round(r.total)} мс, долгих (от ${MIN} мс) ${r.long.length}, самый долгий ${Math.round(r.max)} мс`);
    for (const s of r.long.sort((a, c) => c.d - a.d).slice(0, +(process.env.TOP || 12))) {
      // Метки времени страницы и профиля — одни часы (performance.timeOrigin), сдвиг берём по началу
      const [t0, t1] = [s.t0, s.t0 + s.d].map((v) => profile.startTime + (v - r.t0) * 1000);
      const kids = new Map(), own = new Map();
      let sum = 0;
      for (const [q, id] of at) {
        if (q < t0 || q > t1) continue;
        sum++;
        const path = [];
        for (let k = id; k; k = N.get(k).parent) path.push(name(N.get(k)));
        own.set(path[0], (own.get(path[0]) ?? 0) + 1);
        path.reverse();
        for (let i = 1; i <= path.length; i++) {
          const key = path.slice(0, i).join('>');
          kids.set(key, (kids.get(key) ?? 0) + 1);
        }
      }
      // Самый тяжёлый путь: спускаемся, пока ветка держит больше трети
      let cur = '(root)';
      for (;;) {
        let best = null;
        for (const [k, n] of kids) if (k.startsWith(cur + '>') && !k.slice(cur.length + 1).includes('>') && n > sum * 0.34 && (!best || n > kids.get(best))) best = k;
        if (!best) break;
        cur = best;
      }
      console.log(`${String(Math.round(s.d)).padStart(5)} мс  шаг ${s.i}  ${cur.split('>').filter((x) => !/^(\(root\)|next|run|prepsteps|__steps|window|completeAll|complete)/.test(x)).slice(-7).join(' > ')}`);
      if (process.env.SELF) console.log('           ' + [...own].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, n]) => `${k} ${Math.round((n / sum) * 100)}%`).join(', '));
    }
    await p.close();
  }
  await b.close();
})();
