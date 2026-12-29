// node livecheck.cjs <battle:N|world|siege> [класс] [качество] — настоящая игра: у кого тело едет, а форма не меняется («ноги стоят»).
// (Огненный сгусток летит глыбой — у него живут лапы и пламя, его не отмечаем. При 1–2 кадрах/с цифры занижены: гонять одно, без соседей.)
// Для каждого героя, моба, помощника и бойца: сколько прошёл и насколько при этом шевелятся вершины его модели относительно тела. PORT=, SHOT=файл.png, KIND=skeleton — десяток мобов одного вида
const { chromium } = require('playwright');
(async () => {
  const [what = 'battle:6', cls = 'summoner', q = 'low'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 640, height: 360 } });
  await ctx.addInitScript(([q, cls]) => { localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang: 'en', quality: q, sound: false, music: false })); localStorage.setItem('w25-last-class', cls); }, [q, cls]);
  const p = await ctx.newPage(); p.setDefaultTimeout(110000);
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  const round = what.startsWith('battle') ? +what.split(':')[1] : 0;
  await p.goto(`http://localhost:${process.env.PORT ?? 5173}/?keep=1${round ? '&round=' + round : ''}`, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#solo');
  if (round) { await p.click('#solo'); await p.waitForTimeout(600); await p.evaluate((cls) => { const c = window.__app.conn; c.send({ t: 'pick', cls }); c.send({ t: 'ready', v: true }); c.send({ t: 'start' }); }, cls); }
  else await p.click('#test-endgame');
  await p.waitForFunction((w) => { const g = window.__app.conn?.room?.game; if (!g) return false;
    if (w.startsWith('battle')) return g.phase === 'battle' && g.mobs.size >= (w === 'battle:25' ? 1 : 3);
    if (['town', 'siege_prep'].includes(g.phase) || (w === 'siege' && g.phase === 'world')) g.timer = Math.min(g.timer, 0.2);
    return g.phase === w; }, what);
  await p.evaluate((kind) => {
    const g = window.__app.conn.room.game;
    if (kind) { for (const id of [...g.mobs.keys()]) g.mobs.delete(id); for (let i = 0; i < 10; i++) { const m = g.spawnMob(kind, Math.cos(i) * 11, Math.sin(i) * 11); m.hp = m.maxHp = 1e9; } }
    for (const pl of g.players.values()) pl.hp = pl.stats.maxHp = 1e9;
    const me = [...g.players.values()].find((x) => !x.bot);
    window.__walk = setInterval(() => { const a = performance.now() / 1400; window.__app.conn.send({ t: 'in', mx: Math.cos(a), mz: Math.sin(a) }); me.cds.fill(0); window.__app.conn.send({ t: 'cast', s: (window.__s = ((window.__s ?? 0) + 1) % 5), dx: 0.7, dz: 0.7, d: 4 }); }, 400);
  }, process.env.KIND ?? '');
  const res = await p.evaluate(async () => {
    const E = window.__app.engine, seen = new Map();
    const V = E.camera.position.clone();
    const probe = (v, name) => {
      const root = v.model.root; let skin = null, n = 0;
      root.traverse((o) => { if (o.isMesh && o.visible && o.geometry.attributes.position.count > n) { n = o.geometry.attributes.position.count; skin = o; } });
      if (!skin) return null;
      root.updateMatrixWorld(true);
      const P = skin.geometry.attributes.position, pts = [];
      for (let i = 0; i < 90; i++) { V.fromBufferAttribute(P, Math.floor((i / 90) * P.count)); if (skin.isSkinnedMesh) skin.applyBoneTransform(Math.floor((i / 90) * P.count), V); skin.localToWorld(V); root.worldToLocal(V); pts.push([V.x, V.y, V.z]); }
      return { x: root.position.x, z: root.position.z, pts, skin: !!skin.isSkinnedMesh, name };
    };
    const end = performance.now() + 16000;
    while (performance.now() < end) {
      await new Promise((r) => setTimeout(r, 350));
      for (const [tag, m] of [['герой', E.heroes], ['моб', E.mobs], ['помощник', E.minions]]) for (const [id, v] of m) {
        const now = probe(v, `${tag} ${v.info?.k ?? v.info?.c ?? v.model.cls ?? ''}`); if (!now) continue;
        const key = tag + id, s = seen.get(key) ?? { name: now.name, was: null, way: 0, act: [], skin: now.skin };
        if (s.was) { const d = Math.hypot(now.x - s.was.x, now.z - s.was.z); if (d > 0.5 && d < 8) { s.way += d; s.act.push(Math.max(...now.pts.map((q, i) => Math.hypot(q[0] - s.was.pts[i][0], q[1] - s.was.pts[i][1], q[2] - s.was.pts[i][2])))); } }
        s.was = now; seen.set(key, s);
      }
    }
    const by = new Map();
    for (const s of seen.values()) { const k = by.get(s.name) ?? { n: 0, way: 0, act: [], rigid: 0 }; k.n++; k.way += s.way; k.act.push(...s.act); if (!s.skin) k.rigid++; by.set(s.name, k); }
    return [...by].map(([k, v]) => { v.act.sort((a, b) => a - b); const med = v.act[Math.floor(v.act.length / 2)]; return `${k.padEnd(22)} штук ${String(v.n).padStart(3)}  прошли ${v.way.toFixed(0).padStart(4)}  шевелятся на ${med === undefined ? '—' : med.toFixed(2)}${med !== undefined && med < 0.12 && k !== 'моб ember' ? '   <<< НЕ ДВИГАЮТСЯ' : ''}`; });
  });
  console.log(`== порт ${process.env.PORT ?? 5173} ${what} ${cls} ${q}\n${res.join('\n')}`);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT, timeout: 100000 });
  await b.close();
})();
