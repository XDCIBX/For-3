// node saves.cjs [папка для снимков] [язык] [ширина] [высота] — сохранения в настоящей игре: волна → автосохранение → своё
// сохранение на паузе → выход → перезагрузка страницы → «Продолжить» → то же место; поражение → «Переиграть волну».
// CLS=trader — за кого играть. Нужен vite на 5173. Части по ~50 с: PART=1 — место в бою, PART=2 — автосохранение после волны, PART=3 — поражение и порча данных; без PART — всё подряд.
const { chromium } = require('playwright');
(async () => {
  const [out = '/tmp', lang = 'ru', W = 844, H = 390] = process.argv.slice(2);
  const part = +(process.env.PART ?? 0);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: +W, height: +H }, hasTouch: true });
  await ctx.addInitScript((lang) => { if (!localStorage.getItem('three-heroes-settings')) localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang, quality: 'low', sound: false, music: false })); }, lang);
  const p = await ctx.newPage(); p.setDefaultTimeout(60000);
  let bad = 0;
  const check = (ok, text) => { if (!ok) bad++; console.log(ok ? 'да ' : 'НЕТ', text); };
  p.on('pageerror', (e) => { bad++; console.log('PAGEERROR', e.message); });
  const shot = (n) => p.screenshot({ path: `${out}/${n}.png` });
  const open = async (q = '') => { await p.goto(`http://localhost:${process.env.PORT ?? 5173}/${q}`, { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#solo'); await p.waitForFunction(() => document.querySelector('#boot')?.classList.contains('hide') ?? true); };
  const game = (f, a) => p.evaluate(`(${f})(window.__app.conn.room.game, ${JSON.stringify(a ?? null)})`);
  const place = () => game((g) => { const me = [...g.players.values()].find((x) => !x.bot); return { ph: g.phase, rd: g.round, x: +me.x.toFixed(2), z: +me.z.toFixed(2), hp: Math.round(me.hp), gold: me.gold, cls: me.cls, mobs: [...g.mobs.values()].map((m) => `${m.kind}${m.x.toFixed(1)}:${Math.round(m.hp)}`).join(), left: g.spawnQueue.length, perks: JSON.stringify(me.perks), paused: g.paused }; });
  const start = async (cls) => {
    await p.click('#solo'); await p.waitForSelector('.lobby');
    await p.evaluate((cls) => { const c = window.__app.conn; c.send({ t: 'pick', cls }); c.send({ t: 'ready', v: true }); c.send({ t: 'start' }); }, cls);
  };
  if (!part || part === 1) {
    await open('?round=6');
    check(!(await p.$('#resume')), 'без сохранений кнопки «Продолжить» нет');
    await start(process.env.CLS ?? 'dwarf');
    await p.waitForFunction(() => { const g = window.__app.conn.room.game; return g.phase === 'battle' && g.mobs.size >= 4; });
    await game((g) => { [...g.players.values()].find((x) => !x.bot).gold = 777; });
    await p.keyboard.press('KeyP');
    await p.waitForSelector('#psave'); await shot('s1-pause');
    await p.click('#psave');
    const was = await place();
    console.log('   подпись:', await p.textContent('#psave')); await shot('s2-saved');
    await p.click('#pmenu'); await p.waitForSelector('.modal .btn.red'); await shot('s3-menu');
    await p.click('.modal .btn.red'); await p.click('.modal .btn.red');
    await p.waitForSelector('#resume'); await shot('s4-main');
    await open();
    await p.click('#saves'); await p.waitForSelector('.save-card'); await shot('s5-list');
    check((await p.$$('.save-card')).length === 2, 'в списке своё сохранение и автосохранение при выходе');
    await p.click('.save-card:not(.auto) [data-a=play]');
    await p.waitForSelector('#resume.btn.green');
    const now = await place();
    check(JSON.stringify({ ...was, paused: 0 }) === JSON.stringify({ ...now, paused: 0 }) && now.paused, `продолжили с того же места на паузе: ${JSON.stringify(now).slice(0, 260)}`);
    if (JSON.stringify({ ...was, paused: 0 }) !== JSON.stringify({ ...now, paused: 0 })) console.log('   было:', JSON.stringify(was).slice(0, 260));
    await p.waitForTimeout(1500); await shot('s6-resumed');
    await p.click('#resume'); const t0 = await game((g) => g.time); await p.waitForTimeout(1500);
    check((await game((g) => g.time)) > t0, 'игра идёт дальше');
  }
  if (!part || part === 2) {
    await open('?round=3'); await start('mage');
    await p.waitForFunction(() => window.__app.conn.room.game.phase === 'battle');
    await game((g) => { g.spawnQueue = []; g.mobs.clear(); });
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('triom-saves') ?? '[]').some?.((e) => e.auto && e.s.at === 'done'));
    await p.waitForTimeout(1500); await shot('s7-auto');
    check(!(await p.$('.toast.good')), 'сохраняем молча, без плашки');
    const auto = await p.evaluate(() => JSON.parse(localStorage.getItem('triom-saves')).filter((e) => e.auto).map((e) => `${e.s.at}${e.s.rd}`));
    check(auto.includes('done3'), `автосохранение после волны: ${auto}`);
    await p.waitForFunction(() => window.__app.conn.room.game.phase === 'perk');
    const offer = await game((g) => [...g.players.values()].find((x) => !x.bot).offer.join());
    await open(); await p.click('#resume'); await p.waitForSelector('.perk-card, .perks, [class*=perk]');
    await p.waitForFunction(() => window.__app.conn?.room?.game?.phase === 'perk');
    check((await game((g) => [...g.players.values()].find((x) => !x.bot).offer.join())) === offer, `после перезагрузки — те же карточки: ${offer}`);
    await p.waitForTimeout(1200); await shot('s8-perk');
  }
  if (!part || part === 3) {
    await open('?round=4'); await start('archer');
    await p.waitForFunction(() => window.__app.conn.room.game.phase === 'battle');
    await game((g) => { for (const q of g.players.values()) { q.hp = 0; q.alive = false; q.respawn = 99; } });
    await p.waitForSelector('#retry'); await shot('s9-lost');
    await p.click('#retry');
    await p.waitForFunction(() => window.__app.screen === 'game' && ['intro', 'battle'].includes(window.__app.conn?.room?.game?.phase));
    await p.waitForTimeout(800); await shot('s10-retry');
    const r = await place(); check(r.rd === 4 && r.hp > 0 && !(await p.$('.over')), `волна заново: ${r.ph} ${r.rd}`);
    // Испорченное хранилище не мешает меню
    await p.evaluate(() => { window.__app.conn.close(); window.__app.conn = null; window.__app.screen = 'menu'; localStorage.setItem('triom-saves', '{"a":[1,'); });
    await open(); check(!(await p.$('#resume')), 'испорченное хранилище — меню работает');
  }
  console.log(bad ? `ошибок: ${bad}` : 'всё верно');
  await b.close();
})();
