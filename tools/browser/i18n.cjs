// Меню, настройки, лобби, бой, усиления и таверна на разных языках. Языки независимы: `i18n.cjs en & i18n.cjs el & …`
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  for (const lang of (process.argv[2] ?? 'en,el,de').split(',')) {
    const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, locale: lang });
    // Проверяем надписи, а не графику — качество низкое
    await ctx.addInitScript((l) => localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Alexandra', lang: l, quality: 'low', sound: false })), lang);
    const p = await ctx.newPage();
    p.setDefaultTimeout(90000);
    p.on('pageerror', (e) => errs.push(lang + ' PAGEERROR ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error') errs.push(lang + ' ' + m.text().slice(0, 200)); });
    await p.goto('http://localhost:5173/?round=' + (process.env.ROUND ?? 1), { waitUntil: 'domcontentloaded', timeout: 120000 });
    await p.waitForSelector('#solo', { timeout: 120000 });
    await p.waitForTimeout(2000);
    await p.screenshot({ path: `i18n_${lang}_menu.png` });
    // Нажатия — через DOM: на swiftshader playwright подолгу ждёт «неподвижности» кнопки
    const tap = (q) => p.evaluate((q) => document.querySelector(q).click(), q);
    await tap('#settings'); await p.waitForTimeout(300);
    await p.screenshot({ path: `i18n_${lang}_settings.png` });
    await tap('.modal #ok');
    await tap('#solo'); await p.waitForTimeout(1500);
    await p.screenshot({ path: `i18n_${lang}_lobby.png` });
    await tap('#ready');
    await p.waitForFunction(() => { const b = document.querySelector('#start'); return b && !b.disabled; });
    await tap('#start');
    await p.waitForTimeout(6000);
    await p.screenshot({ path: `i18n_${lang}_battle.png` });
    // Усиления, затем таверна
    let perk = false;
    for (let i = 0; i < 60; i++) {
      const ph = await p.evaluate(() => window.__app.conn.room.game.phase);
      if (ph === 'tavern') break;
      if (ph === 'perk') {
        if (!perk) { perk = true; await p.waitForTimeout(1500); await p.screenshot({ path: `i18n_${lang}_perk.png` }); }
        await p.evaluate(() => { const g = window.__app.conn.room.game; g.timer = Math.min(g.timer, 0.1); });
        await p.waitForTimeout(500);
        continue;
      }
      await p.evaluate(() => { const g = window.__app.conn.room.game; g.spawnQueue = []; for (const m of g.mobs.values()) g.damageMob(m, 1e9, false, null); });
      await p.waitForTimeout(500);
    }
    await p.waitForTimeout(2500);
    await p.screenshot({ path: `i18n_${lang}_tavern.png` });
    await ctx.close();
  }
  console.log('ошибки:', errs.length ? errs : 'нет');
  await browser.close();
})();
