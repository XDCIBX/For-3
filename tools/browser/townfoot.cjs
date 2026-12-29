// Следы домов поселения и наложения построек: node townfoot.cjs - <уровень 0..5> [WxH] [качество]
// Печатает для каждого дома прямоугольник в его координатах (low — до высоты 2 м, roof — выше) и клетки 0,5 м,
// где встречаются детали разных построек (clash: «armory+temple» — дома сошлись). По следам 5-го уровня
// подобраны HOUSE_FOOT (shared/src/data/town.ts). Нужен dev-сервер клиента (5173).
const { chromium } = require('playwright');
const CAMS = {
  all: { pos: [0, 30, 30], look: [0, 0, -3], fov: 42 },
  houses: { pos: [0, 9, 6], look: [0, 1.5, -6], fov: 50 },
  forge: { pos: [-3.5, 4, 4], look: [-8.6, 1.5, -0.6], fov: 45 },
  temple: { pos: [0, 5, -1], look: [0, 2.2, -9], fov: 48 },
  bank: { pos: [3.5, 4, 4], look: [8.6, 1.5, -0.6], fov: 45 },
  walls: { pos: [-15, 9, 14], look: [-9, 1.5, 3], fov: 45 },
  gate: { pos: [0, 5, 21], look: [0, 2, 10], fov: 45 },
  tower: { pos: [-6, 7, -6], look: [-11.6, 3.5, -12.5], fov: 45 },
  army: { pos: [0, 6, 1.5], look: [0, 0.8, 6.5], fov: 60 },
  knights: { pos: [3.2, 2.4, 3.4], look: [5.4, 1.1, 6.4], fov: 45 },
  spear: { pos: [-3.2, 2.2, 3.6], look: [-5.4, 1.0, 6.4], fov: 45 },
  bow: { pos: [-5.2, 2.2, 1.2], look: [-7.8, 1.0, 3.4], fov: 45 },
  cat: { pos: [5.4, 2.6, 0.8], look: [7.9, 1.0, 3.3], fov: 50 },
  well: { pos: [-1, 3.5, 4.5], look: [1.2, 1.0, -1.5], fov: 50 },
  treb: { pos: [0, 6, -6], look: [-5, 1.5, -12.6], fov: 50 },
  top: { pos: [0, 42, -2.9], look: [0, 0, -3], fov: 38 },
  back: { pos: [0, 15, -24], look: [0, 1, -4], fov: 50 },
  left: { pos: [-15, 10, 4], look: [-5, 1.5, -5], fov: 50 },
  right: { pos: [15, 10, 4], look: [5, 1.5, -5], fov: 50 },
};
(async () => {
  const [name = 'tc', lvArg = '5', size = '1280x720', q = 'high', shots = 'all,houses,walls,gate,army'] = process.argv.slice(2);
  const [W, H] = size.split('x').map(Number);
  const LV = +lvArg;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(([q]) => localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang: 'ru', quality: q, sound: false, music: false })), [q]);
  const p = await ctx.newPage();
  p.setDefaultTimeout(600000);
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await p.goto('http://localhost:5173/?shots=1&keep=1', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#solo');
  await p.click('#solo'); await p.waitForTimeout(1200);
  await p.click('#ready'); await p.waitForTimeout(300); await p.click('#start');
  await p.waitForFunction(() => window.__app?.conn?.room?.game?.phase === 'battle', null, { timeout: 120000 });
  await p.evaluate((LV) => {
    const g = window.__app.conn.room.game;
    const me = g.players.get(window.__app.st.myId);
    for (const k of Object.keys(me.town)) me.town[k] = LV;
    me.gold = 1500;
    g.mobs.clear();
    g.spawnQueue.length = 0;
    g.phase = 'tavern';
    g.enterTown();
    g.timer = 900;
  }, LV);
  await p.waitForTimeout(+(process.env.WAIT ?? 8000));
  const out = await p.evaluate(() => {
    const st = window.__app.engine.stage; const city = st.city;
    const res = {};
    const v = new (window.__app.engine.camera.position.constructor)();
    // occupancy grid at 0.5
    const grid = {};
    for (const [b, g] of city.groups) {
      g.updateWorldMatrix(true, true);
      const T = window.__shared.TOWN_SPOTS[b]; const sp = T && [T.x, T.z, T.rot];
      let lo = [1e9, 1e9, -1e9, -1e9], ro = [1e9, 1e9, -1e9, -1e9];
      g.traverse((o) => {
        if (!o.isMesh || !o.visible || o.name === 'outline') return;
        const pos = o.geometry.attributes.position;
        const step = Math.max(1, Math.floor(pos.count / 4000));
        for (let i = 0; i < pos.count; i += step) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          if (v.y > 0.05) { const k = Math.round(v.x * 2) + ',' + Math.round(v.z * 2); (grid[k] ??= new Set()).add(b); }
          if (!sp) continue;
          const dx = v.x - sp[0], dz = v.z - sp[1], c = Math.cos(sp[2]), s = Math.sin(sp[2]);
          const lx = dx * c - dz * s, lz = dx * s + dz * c;
          const r = v.y > 0.05 && v.y < 2.0 ? lo : ro;
          r[0] = Math.min(r[0], lx); r[1] = Math.min(r[1], lz); r[2] = Math.max(r[2], lx); r[3] = Math.max(r[3], lz);
        }
      });
      if (sp) res[b] = { low: lo.map((x) => +x.toFixed(2)), roof: ro.map((x) => +x.toFixed(2)) };
    }
    const clash = {};
    for (const [k, set] of Object.entries(grid)) if (set.size > 1) { const n = [...set].sort().join('+'); (clash[n] ??= []).push(k); }
    for (const k of Object.keys(clash)) clash[k] = clash[k].length + ' ' + clash[k].slice(0, 6).join(' ');
    return { res, clash };
  });
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
