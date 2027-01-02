// Превращение героя при выборе пути — покадрово в настоящей игре (dev-сервер на 5173).
// node rite.cjs <префикс> <класс> <путь 0|1> "<мс после выбора>,…"
// Время в странице идёт шагами, поэтому снимки точны и на медленной машине. Переменные: Q=low|high|ultra, WH=1100x620, LANG_UI=ru, R=7 (карта волны; на 5, 10, 15 — дуэль, не годятся), COLS=4, CARDS=1 — ещё и окно выбора.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
(async () => {
  const [name, cls, which = '0', list = '300,800,1000,1200,1700,2300,3000,3900'] = process.argv.slice(2);
  const E = process.env;
  const [W, H] = (E.WH ?? '1100x620').split('x').map(Number);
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
  p.setDefaultTimeout(60000);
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
  await p.waitForFunction(() => window.__app?.conn?.room?.game?.phase === 'battle', null, { polling: 100, timeout: 30000 }).catch(async (e) => { console.log(await p.evaluate(() => [window.__app?.st?.phase, window.__app?.conn?.room?.game?.phase, window.__app?.conn?.room?.game?.timer]), errs.slice(0, 6)); await p.screenshot({ path: `${name}_err.png` }); throw e; });
  await p.evaluate(() => {
    const g = window.__app.conn.room.game;
    // Старт с поздней волны раздаёт путь сразу — забираем его обратно
    for (const q of g.players.values()) q.path = null;
    g.round = Math.max(10, g.round);
    g.mobs.clear();
    g.spawnQueue.length = 0;
    g.enterPerks();
  });
  await p.waitForSelector('.pcard.path');
  await p.waitForTimeout(900);
  const t0 = Date.now();
  const step = async (ms) => {
    for (let t = 0; t < ms; t += 50) {
      await p.evaluate((last) => { window.__skip = !last; window.__step(50); window.__skip = false; }, t + 50 >= ms);
      await p.waitForTimeout(8);
    }
  };
  if (E.CARDS) await p.screenshot({ path: `${name}_cards.png` });
  await p.evaluate(() => window.__hold());
  await step(300);
  await p.evaluate((i) => document.querySelectorAll('.pcard.path')[i].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), +which);
  await p.evaluate((i) => document.querySelectorAll('.pcard.path')[i].click(), +which);
  let t = 0;
  const files = [];
  for (const at of list.split(',').map(Number)) {
    await step(at - t);
    t = at;
    const f = `${name}_${at}.png`;
    await p.screenshot({ path: f });
    files.push(f);
  }
  console.log('кадры, с', ((Date.now() - t0) / 1000).toFixed(0), await p.evaluate(() => ({ phase: window.__app.st.phase, path: window.__app.st.me?.pt, rite: window.__app.engine.riteT })));
  console.log('ошибки', JSON.stringify([...new Set(errs)].slice(0, 5)));
  await b.close();
  const cols = +(E.COLS ?? 4);
  execFileSync('python3', ['-c', `
import sys
from PIL import Image
f=sys.argv[3:];c=int(sys.argv[2]);I=[Image.open(x).convert('RGB') for x in f];w,h=I[0].size
S=Image.new('RGB',(w*c,h*((len(I)+c-1)//c)))
for i,m in enumerate(I):S.paste(m,(i%c*w,i//c*h))
S.save(sys.argv[1])`, `${name}.png`, String(cols), ...files]);
})().catch((e) => { console.log('СБОЙ', e.message.slice(0, 400)); process.exit(1); });
