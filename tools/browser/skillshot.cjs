// Умения героя в настоящем бою — покадрово (dev-сервер на 5173).
// node skillshot.cjs <префикс> <класс> "<слот>@<мс>,<мс>;<слот>@…"     слоты: 0 — удар, 1–3 — умения, 4 — умение пути, d — герой уворачивается
// Время в странице идёт шагами (как в rite.cjs), поэтому снимки точны и на медленной машине.
// Переменные: Q=low|high|ultra, WH=900x506, LANG_UI=ru, R=7 (карта волны), PATHID=midnight, COLS=3, FREE=1 — мобы живут и дерутся, UI=1 — с кнопками и цифрами, TMO=200000 — ждать дольше (ultra на программной графике).
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
(async () => {
  const [name, cls, plan = '1@150;2@600;3@300'] = process.argv.slice(2);
  const E = process.env;
  const [W, H] = (E.WH ?? '900x506').split('x').map(Number);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(([q, lang, cls]) => {
    localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang, quality: q, sound: false, music: false, haptics: false }));
    localStorage.setItem('w25-last-class', cls);
    // Своё время: после __hold() кадры и часы идут только по __step()
    const [now, raf] = [performance.now.bind(performance), window.requestAnimationFrame.bind(window)];
    let virt = null;
    let queue = [];
    performance.now = () => virt ?? now();
    window.requestAnimationFrame = (f) => (virt === null ? raf(f) : (queue.push(f), 0));
    // Кадры между снимками считаются, но не рисуются — программная отрисовка медленная
    window.__skip = false;
    const gl = WebGL2RenderingContext.prototype;
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) {
      const f = gl[k];
      gl[k] = function (...a) { if (!window.__skip) f.apply(this, a); };
    }
    window.__hold = () => (virt = now());
    window.__step = (ms) => {
      virt += ms;
      const run = queue;
      queue = [];
      for (const f of run) f(virt);
    };
  }, [E.Q ?? 'high', E.LANG_UI ?? 'ru', cls]);
  const p = await ctx.newPage();
  p.setDefaultTimeout(+(E.TMO ?? 60000));
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 300)); });
  await p.goto(`http://localhost:${E.PORT ?? 5173}/?shots=1&round=${E.R ?? 7}`, { waitUntil: 'domcontentloaded' });
  await p.click('#solo');
  await p.waitForTimeout(600);
  // Класс занят ботом — бот берёт свободный
  await p.evaluate((c) => {
    const a = window.__app;
    const ps = [...a.conn.room.game.players.values()];
    const o = ps.find((q) => q.bot && q.cls === c);
    if (o) o.cls = ['warrior', 'mage', 'archer', 'hunter', 'summoner', 'werewolf', 'dwarf', 'trader', 'umbra', 'alchemist'].find((k) => !ps.some((q) => q.cls === k));
    a.conn.send({ t: 'pick', cls: c });
  }, cls);
  await p.waitForTimeout(300);
  await p.click('#ready');
  await p.waitForTimeout(200);
  await p.click('#start');
  await p.waitForFunction(() => window.__app?.conn?.room?.game?.phase === 'battle', null, { polling: 100, timeout: +(E.TMO ?? 30000) }).catch(async (e) => { console.log(await p.evaluate(() => [window.__app?.st?.phase, window.__app?.conn?.room?.game?.phase, window.__app?.conn?.room?.game?.timer]), errs.slice(0, 6)); await p.screenshot({ path: `${name}_err.png` }); throw e; });
  await p.evaluate(([path, free, ui]) => {
    const g = window.__app.conn.room.game;
    const me = [...g.players.values()].find((x) => !x.bot);
    me.path = path || null;
    for (const q of g.players.values()) { q.stats.maxHp = q.hp = 1e8; if (q !== me) { q.x = -9; q.z = -4; q.stunT = 1e6; } }
    g.mobs.clear();
    g.spawnQueue.length = 0;
    me.x = -2; me.z = 1;
    for (let i = 0; i < 8; i++) {
      const m = g.spawnMob(['orc', 'goblin', 'skeleton'][i % 3], 0.6 + (i % 4) * 1.2, 1 + (i < 4 ? -0.8 : 1) * (1 + (i % 2) * 0.5));
      m.hp = m.maxHp = 1e8;
      if (!free) { m.speed = 0; m.stunT = 1e6; }
    }
    Object.assign(window, { __me: me, __g: g });
    if (!ui) document.querySelector('#ui').style.opacity = 0;
  }, [E.PATHID, !!E.FREE, !!E.UI]);
  await p.waitForTimeout(3000);
  const step = async (ms) => {
    for (let t = 0; t < ms; t += 25) {
      await p.evaluate((last) => { window.__skip = !last; window.__step(25); window.__skip = false; }, t + 25 >= ms);
      await p.waitForTimeout(6);
    }
  };
  await p.evaluate(() => window.__hold());
  await step(200);
  const files = [];
  for (const part of plan.split(';')) {
    const [slot, ts] = part.split('@');
    await p.evaluate((s) => {
      const { __me: me, __g: g } = window;
      g.zones.clear();
      me.cds.fill(0);
      Object.assign(me, { x: -2, z: 1, veilT: 0 });
      if (s !== 'd') return window.__app.conn.send({ t: 'cast', s: +s, dx: 1, dz: 0, d: 5 });
      me.stats.dodge = 0.6;
      const o = g.update.bind(g);
      let i = 0;
      g.update = (dt) => { if (i++ % 3 === 0) g.damagePlayer(me, 40, [...g.mobs.keys()][i % 8], 'phys'); o(dt); };
    }, slot);
    let t = 0;
    for (const at of ts.split(',').map(Number)) {
      await step(at - t);
      t = at;
      const f = `${name}_${slot}_${at}.png`;
      await p.screenshot({ path: f });
      files.push(f);
    }
    await step(1500);
  }
  console.log('ошибки', JSON.stringify([...new Set(errs)].filter((e) => !e.includes('GL_CLOSE')).slice(0, 5)));
  await b.close();
  const cols = +(E.COLS ?? 3);
  execFileSync('python3', ['-c', `
import sys
from PIL import Image
f=sys.argv[3:];c=int(sys.argv[2]);I=[Image.open(x).convert('RGB') for x in f];w,h=I[0].size
S=Image.new('RGB',(w*c,h*((len(I)+c-1)//c)))
for i,m in enumerate(I):S.paste(m,(i%c*w,i//c*h))
S.save(sys.argv[1])`, `${name}.png`, String(cols), ...files]);
})().catch((e) => { console.log('СБОЙ', e.message.slice(0, 400)); process.exit(1); });
