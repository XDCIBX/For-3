// node saveplaces.cjs [папка для снимков] [места через запятую] — продолжение сохранённой игры из разных мест: tavern, town, duel, spider, necro,
// dragon, world, siege_prep, siege, siege_shop. Сохранения готовит симуляция (без браузера), игра поднимает каждое через «Продолжить». ~12 с на место, нужен vite.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '../..');
const [out = '/tmp', list = 'tavern,duel,spider,world'] = process.argv.slice(2);
const make = `
import { Game } from ${JSON.stringify(root + '/shared/src/sim/game')};
const WANT = { tavern: [6, 'tavern'], town: [6, 'town'], duel: [5, 'duel'], spider: [4, 'battle'], necro: [9, 'battle'], dragon: [25, 'battle'], world: [0, 'world'], siege_prep: [0, 'siege_prep'], siege: [0, 'siege'], siege_shop: [0, 'siege_shop'] };
const res = {};
for (const w of ${JSON.stringify(list)}.split(',')) {
  const [rd, ph] = WANT[w];
  const g = new Game(4242);
  const p = g.addPlayer('Lyra', false);
  g.handle(p.id, { t: 'pick', cls: 'summoner' }); g.handle(p.id, { t: 'addBot' }); g.handle(p.id, { t: 'addBot' }); g.handle(p.id, { t: 'ready', v: true });
  if (rd) g.startRound = rd; else g.testEndgame = true;
  g.handle(p.id, { t: 'start' });
  const boss = ['spider', 'necro', 'dragon'].includes(w);
  let stay = 0;
  for (let i = 0; i < 60000; i++) {
    if (g.phase === ph && ++stay > (boss ? 160 : 60)) break;
    for (const q of g.players.values()) { q.hp = q.stats.maxHp; q.invulnT = 1; if (!q.bot) { q.ready = g.phase !== ph; if (g.phase === 'perk' && !q.picked && q.offer.length) g.takePerk(q, q.offer[0]); } }
    if ((g.phase === 'world' || g.phase === 'siege') && ph !== g.phase) g.timer = Math.min(g.timer, 0.1);
    if (g.phase === 'battle' && ph !== 'battle') { g.spawnQueue = []; g.mobs.clear(); }
    g.update(0.05);
  }
  if (g.phase !== ph) throw new Error(w + ': дошли только до ' + g.phase + ' ' + g.round);
  for (const q of g.players.values()) q.invulnT = 60; // голых героев дракон сожжёт раньше снимка
  res[w] = g.save();
}
console.log(JSON.stringify(res));`;
(async () => {
  const tmp = path.join(root, 'tools', `_places${process.pid}.ts`);
  fs.writeFileSync(tmp, make);
  let saves;
  try { saves = JSON.parse(execFileSync('npx', ['tsx', tmp], { cwd: root, maxBuffer: 1 << 26 }).toString()); } finally { fs.unlinkSync(tmp); }
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  let bad = 0;
  for (const [w, s] of Object.entries(saves)) {
    const t0 = Date.now();
    const ctx = await b.newContext({ viewport: { width: 640, height: 360 } });
    await ctx.addInitScript(([w, s]) => {
      localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang: 'ru', quality: 'low', sound: false, music: false }));
      localStorage.setItem('triom-saves', JSON.stringify([{ key: w, auto: false, t: Date.now(), net: false, me: 'summoner', s }]));
    }, [w, s]);
    const p = await ctx.newPage(); p.setDefaultTimeout(60000);
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
    p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
    await p.goto(`http://localhost:${process.env.PORT ?? 5173}/`, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('#resume');
    await p.click('#resume');
    await p.waitForFunction(() => window.__app.screen === 'game' && window.__app.st.phase !== 'lobby');
    if (await p.evaluate(() => window.__app.st.paused)) { await p.waitForSelector('#resume.btn.green'); await p.click('#resume.btn.green'); }
    await p.waitForTimeout(3500);
    const now = await p.evaluate(() => { const g = window.__app.conn.room.game; return `${g.phase} ${g.round}, мобов ${g.mobs.size}, помощников ${g.minions.size}`; });
    await p.screenshot({ path: `${out}/${w}.png` });
    const ok = !errs.length && now.startsWith(s.ph);
    if (!ok) bad++;
    console.log(ok ? 'да ' : 'НЕТ', w, '→', now, `${Math.round(JSON.stringify(s).length / 1024)} КБ, ${((Date.now() - t0) / 1000).toFixed(0)} с`, errs.join(' | '));
    await ctx.close();
  }
  console.log(bad ? `ошибок: ${bad}` : 'всё верно');
  await b.close();
})();
