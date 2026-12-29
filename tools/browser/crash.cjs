// node crash.cjs — вылет одиночной игры: потеря видеоконтекста, падение страницы, обычный выход. После вылета игра должна сама вернуться на то же место,
// после обычного закрытия — открыться в меню. Заодно — сколько стоит запомнить место. Нужен dev-сервер (PORT=) или сборка с window.__app (URL=). ~50 с.
const { chromium } = require('playwright');
(async () => {
  const url = process.env.URL ?? `http://localhost:${process.env.PORT ?? 5173}/`;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 422, height: 195 } });
  await ctx.addInitScript(() => localStorage.getItem('three-heroes-settings') ?? localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'L', lang: 'ru', quality: 'low', sound: false, music: false })));
  let bad = 0; const check = (ok, what) => { console.log(ok ? '✔' : '✘', what); if (!ok) bad++; };
  const p = await ctx.newPage(); p.setDefaultTimeout(40000);
  p.on('pageerror', (e) => check(false, 'ошибка страницы: ' + e.message));
  const place = () => p.evaluate(() => { const g = window.__app.conn?.room?.game; if (!g) return null; const me = [...g.players.values()].find((x) => !x.bot); return { ph: g.phase, rd: g.round, gold: me.gold, x: me.x, z: me.z, mobs: g.mobs.size, paused: g.paused, screen: window.__app.screen }; });
  await p.goto(url + '?round=7'); await p.waitForSelector('#solo');
  await p.evaluate(() => document.querySelector('#solo').click()); await p.waitForSelector('.lobby');
  await p.evaluate(() => { const c = window.__app.conn; c.send({ t: 'pick', cls: 'mage' }); c.send({ t: 'ready', v: true }); c.send({ t: 'start' }); });
  const fight = () => p.waitForFunction(() => { const g = window.__app.conn?.room?.game; return g?.phase === 'battle' && g.mobs.size >= 5; });
  await fight();
  await p.evaluate(() => { [...window.__app.conn.room.game.players.values()].find((x) => !x.bot).gold = 777; });
  const cost = await p.evaluate(() => { const t = []; for (let i = 0; i < 8; i++) { const a = performance.now(); window.__app.keepPlace(); t.push(performance.now() - a); } return [Math.max(...t.slice(1)).toFixed(1), (localStorage.getItem('triom-saves').length / 1024).toFixed(0)]; });
  console.log(`запомнить место: ${cost[0]} мс, хранилище ${cost[1]} КБ`);
  // 1. Система отобрала видеоконтекст
  const a = await place();
  await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), p.evaluate(() => { window.__app.engine.renderer.getContext().getExtension('WEBGL_lose_context').loseContext(); })]);
  await p.waitForFunction(() => window.__app?.screen === 'game');
  const c = await place();
  check(c.ph === a.ph && c.rd === a.rd && c.gold === 777 && Math.hypot(c.x - a.x, c.z - a.z) < 1.5 && c.paused, `потерян видеоконтекст — игра вернулась сама, на паузе: ${JSON.stringify(c)}`);
  await p.waitForSelector('#resume'); await p.waitForTimeout(2500); await p.screenshot({ path: process.env.OUT ?? '/tmp/crash.png' });
  await p.evaluate(() => document.querySelector('#resume').click()); await p.waitForFunction(() => !window.__app.conn.room.game.paused);
  // 2. Страница упала: снять отметку «играем» было некому (как после закрытия телефоном)
  await p.evaluate(() => window.__app.keepPlace()); const d = await place();
  const noBye = () => p.evaluate(() => { Storage.prototype.removeItem = () => {}; });
  await noBye();
  await p.reload(); await p.waitForFunction(() => window.__app?.screen === 'game');
  const e = await place(); check(e.rd === d.rd && e.gold === d.gold && e.paused, `страница упала — игра вернулась сама: ${JSON.stringify(e)}`);
  // 3. Обычное закрытие — меню с кнопкой «Продолжить»
  await p.evaluate(() => document.querySelector('#resume')?.click()); await p.waitForTimeout(300);
  await p.reload(); await p.waitForSelector('#solo'); await p.waitForTimeout(1200);
  check((await p.evaluate(() => window.__app.screen)) === 'menu' && !!(await p.$('#resume')), 'обычное закрытие — меню с кнопкой «Продолжить»');
  // 4. Падает раз за разом — не крутимся по кругу
  let last = '';
  for (let i = 0; i < 3; i++) { await p.evaluate(() => { const id = JSON.parse(localStorage.getItem('triom-saves')).find((x) => x.auto).s.id; sessionStorage.setItem('triom-run', id); }); await noBye(); await p.reload(); await p.waitForFunction(() => window.__app); await p.waitForTimeout(1500); last = await p.evaluate(() => window.__app.screen); }
  check(last === 'menu', `вылет за вылетом — остаёмся в меню: ${last}`);
  await b.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
