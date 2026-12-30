// Сколько процессора берёт звук в живом бою: node tools/browser/soundcpu.cjs план.json [секунд]
// План — tools/sim/battle-sound.ts. Нужен dev-сервер клиента. Печатает долю одного ядра по потокам браузера: тишина / музыка / музыка со звуками.
const { chromium } = require('playwright');
const fs = require('fs');
const { execSync } = require('child_process');
const plan = JSON.parse(fs.readFileSync(process.argv[2]));
const SEC = +(process.argv[3] ?? 12);
const PORT = process.env.PORT ?? 5173;
const threads = (root) => {
  const kids = new Map();
  for (const l of execSync('ps -eo pid,ppid').toString().trim().split('\n').slice(1)) {
    const [p, pp] = l.trim().split(/\s+/).map(Number);
    (kids.get(pp) ?? kids.set(pp, []).get(pp)).push(p);
  }
  const all = [];
  const walk = (p) => (all.push(p), (kids.get(p) ?? []).forEach(walk));
  walk(root);
  const o = {};
  for (const p of all) {
    try {
      for (const t of fs.readdirSync(`/proc/${p}/task`)) {
        const s = fs.readFileSync(`/proc/${p}/task/${t}/stat`, 'utf8');
        const name = s.slice(s.indexOf('(') + 1, s.lastIndexOf(')'));
        const f = s.slice(s.lastIndexOf(')') + 2).split(' ');
        o[name] = (o[name] ?? 0) + (+f[11] + +f[12]) / 100;
      }
    } catch {}
  }
  return o;
};
(async () => {
  const srv = await chromium.launchServer({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const b = await chromium.connect(srv.wsEndpoint());
  for (const [name, p] of [['тишина', null], ['музыка', { ...plan, do: [] }], ['музыка и звуки', plan]]) {
    const pg = await b.newPage();
    await pg.goto(`http://localhost:${PORT}/dev/sound.html`);
    await pg.waitForFunction(() => window.__ready, null, { timeout: 60000 });
    if (p) await pg.evaluate((q) => window.__live(q), { ...p, do: p.do.map(([t, ...r]) => [t - (plan.from ?? 0), ...r]).filter((x) => x[0] >= 0) });
    await pg.waitForTimeout(3000);
    const a = threads(srv.process().pid);
    const t0 = Date.now();
    await pg.waitForTimeout(SEC * 1000);
    const z = threads(srv.process().pid);
    const dt = (Date.now() - t0) / 1000;
    const top = Object.entries(z).map(([k, v]) => [k, ((v - (a[k] ?? 0)) / dt) * 100]).filter((x) => x[1] > 0.4).sort((x, y) => y[1] - x[1]).slice(0, 5);
    console.log(`${name}: ${top.map(([k, v]) => `${k} ${v.toFixed(1)}%`).join(', ')}`);
    await pg.close();
  }
  await b.close();
  await srv.close();
})();
