// Экран пробуждения сервера: node wake.cjs <случай> <порт> [WxH] [язык] [качество] — dev-сервер на 5173, сервер собран.
// Случаи: sleep — сервер запускается через 9 с (карта → облёт → лобби); fast — уже работает (экрана нет);
// cancel — отмена в полёте; room — спит, а комнаты нет; near — в домашней сети никого нет (быстрый отказ).
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');
const [mode, port, size = '844x390', lang = 'ru', q = 'low'] = process.argv.slice(2);
const [W, H] = size.split('x').map(Number);
const out = process.env.OUT ?? '.';
const t0 = Date.now();
const log = (...a) => console.log(`[${mode}] ${((Date.now() - t0) / 1000).toFixed(1)} с:`, ...a);
let srv = null;
const start = () => {
  srv = spawn('node', [path.join(__dirname, '../../server/dist/server.mjs')], { env: { ...process.env, PORT: port }, stdio: 'ignore' });
  log('сервер запущен');
};
(async () => {
  if (mode === 'fast') start();
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const server = `ws://127.0.0.1:${port}`;
  await ctx.addInitScript(([l, q, server]) => localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang: l, quality: q, server, sound: 0.5, music: 0.5 })), [lang, q, server]);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => log('ОШИБКА СТРАНИЦЫ', e.message));
  await p.goto(`http://localhost:5173/${mode === 'near' ? '' : '?sleepy=1'}`, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#boot.hide', { state: 'attached', timeout: 60000 });
  log('меню');
  if (mode === 'room') await p.evaluate(() => ((document.querySelector('#code').value = 'ZZZZ'), document.querySelector('#join').click()));
  else await p.evaluate(() => document.querySelector('#create').click());
  await p.mouse.click(5, 5); // звук просыпается от касания
  const shot = async (n) => p.screenshot({ path: `${out}/wake_${mode}_${lang}_${n}.png`, timeout: 60000 });
  const text = () => p.evaluate(() => ({ boot: document.querySelector('#boot').className, title: document.querySelector('.vy-title')?.textContent, err: document.querySelector('#err')?.textContent, lobby: !!document.querySelector('.code'), screen: window.__app.screen, snd: `${window.__sfx?.con?.kind}/${window.__sfx?.scene}` }));
  if (mode !== 'fast' && mode !== 'near') {
    await p.waitForSelector('.vy-panel', { state: 'attached' });
    await p.waitForSelector('#boot.flying', { state: 'attached', timeout: 60000 });
    log('полёт', JSON.stringify(await text()));
    await p.waitForTimeout(2500);
    await shot('fly');
    if (mode === 'cancel') await p.evaluate(() => document.querySelector('.vy-cancel').click());
    else start();
  }
  if (mode === 'sleep' || mode === 'fast') await p.waitForFunction(() => window.__app.screen === 'lobby', null, { timeout: 60000, polling: 100 });
  else await p.waitForFunction((n) => !document.querySelector('.vy-panel') && (n === 'cancel' || (document.querySelector('#err')?.textContent ?? '').length > 16), mode, { timeout: 60000, polling: 100 });
  log('итог', JSON.stringify(await text()));
  await p.waitForTimeout(4500);
  await shot('end');
  log('камера', await p.evaluate(() => { const e = window.__app.engine; return `fov ${e.camera.fov} дальность ${e.camera.far} сцена ${e.stage.world?.kind ?? 'остров'} ui ${getComputedStyle(document.querySelector('#ui')).visibility} слоёв ${document.querySelectorAll('.vy-wipe,.vy-panel').length}`; }));
  await b.close();
  srv?.kill();
})().catch((e) => { log('СБОЙ', e.message.split('\n')[0]); srv?.kill(); process.exit(1); });
