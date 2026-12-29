// node entry.cjs <волна> <фаза> [качество] — что занимает кадр при входе в фазу (world, siege_intro, battle…): список долгих вызовов sync/frame/onEvents
// и дерево функций внутри самых тяжёлых. Герои неуязвимы, мобы гибнут сразу. PORT — где клиент (5173), MIN — от скольких мс показывать ветку (60). До 4 минут.
const { chromium } = require("playwright");
(async () => {
  const [round = "25", ph = "world", q = "high"] = process.argv.slice(2);
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const p = await b.newPage({ viewport: { width: 300, height: 140 } });
  p.setDefaultTimeout(22e4);
  p.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  await p.addInitScript((q2) => localStorage.setItem("three-heroes-settings", JSON.stringify({ name: "L", lang: "en", quality: q2, sound: false, music: false })), q);
  await p.goto(`http://localhost:${process.env.PORT ?? 5173}/?round=${round}`, { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#solo", { state: "attached" });
  await p.waitForTimeout(2500);
  const cdp = await p.context().newCDPSession(p);
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 500 });
  await p.evaluate(() => document.querySelector("#solo").click());
  await p.waitForTimeout(1200);
  await p.evaluate(() => {
    const c = window.__app.conn;
    c.send({ t: "ready", v: true });
    c.send({ t: "start" });
    const g = c.room.game;
    const h = g.damagePlayer.bind(g);
    g.damagePlayer = (...a) => g.phase === "duel" ? h(...a) : void 0;
    window.__L = [];
    const E = window.__app.engine;
    for (const n of ["sync", "frame", "onEvents"]) {
      const o = E[n].bind(E);
      E[n] = (...a) => {
        const t = performance.now();
        const r = o(...a);
        const d = performance.now() - t;
        if (d > 60) window.__L.push([n, window.__app.st.phase, Math.round(d), t]);
        return r;
      };
    }
  });
  await p.waitForFunction(() => window.__app.st.phase === "battle", null, { polling: 100 });
  await p.waitForTimeout(2500);
  await p.waitForFunction(() => window.__app.engine.prepared, null, { polling: 200 });
  console.log("подготовка закончена");
  await cdp.send("Profiler.start");
  await p.evaluate(() => {
    setInterval(() => {
      const g = window.__app.conn.room.game;
      if (g.phase === "world" && g.timer > 3) g.timer = 3;
      if (g.phase === "siege_prep" && g.timer > 32) g.timer = 32;
      if (g.phase === "battle") {
        g.spawnQueue = [];
        for (const m of [...g.mobs.values()]) g.damageMob(m, 1e9, false, null);
      }
    }, 100);
  });
  await p.waitForFunction((ph2) => window.__app.st.phase === ph2, ph, { polling: 50, timeout: 22e4 });
  await p.waitForTimeout(2500);
  console.log(JSON.stringify(await p.evaluate(() => window.__L.map((l) => l.slice(0, 3)))));
  const { profile } = await cdp.send("Profiler.stop");
  const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
  for (const n of profile.nodes) for (const c of n.children ?? []) nodes.get(c).parent = n.id;
  const tot = /* @__PURE__ */ new Map();
  profile.samples.forEach((id, i) => {
    const dt = profile.timeDeltas[i] / 1e3;
    let k = id;
    while (k) {
      tot.set(k, (tot.get(k) ?? 0) + dt);
      k = nodes.get(k).parent;
    }
  });
  const show = (id, d) => {
    const n = nodes.get(id), t = tot.get(id) ?? 0;
    if (t < +(process.env.MIN ?? 60) || d > 14) return;
    console.log("  ".repeat(d) + n.callFrame.functionName + ":" + n.callFrame.lineNumber, Math.round(t) + "мс");
    for (const c of [...n.children ?? []].sort((a, b2) => (tot.get(b2) ?? 0) - (tot.get(a) ?? 0))) show(c, d + 1);
  };
  for (const n of profile.nodes) if (n.callFrame.functionName === "sync" && (tot.get(n.id) ?? 0) > 100) show(n.id, 0);
  await b.close();
})();
