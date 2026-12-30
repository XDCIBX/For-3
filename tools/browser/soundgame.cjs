// Звук в настоящей игре: приглашение «коснитесь», музыка по фазам, ошибки. node tools/browser/soundgame.cjs [папка снимков]
// Нужен dev-сервер клиента. Печатает, какая тема и шум места играют в каждой фазе и сколько звуков сыграно.
const { chromium } = require('playwright');
const PORT = process.env.PORT ?? 5173;
const out = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 844, height: 390 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 200)));
  const st = () =>
    p.evaluate(() => {
      const s = window.__sfx;
      const a = window.__app;
      return { awake: s.awake, ready: s.ready, kind: s.con?.kind, want: s.want.kind, place: s.scene, phase: a.screen === 'game' ? a.st.phase : a.screen, round: a.st.round, boot: document.getElementById('boot').className, voices: s.band?.active, heat: +s.heat.toFixed(2) };
    });
  await p.addInitScript(() => localStorage.setItem('three-heroes-settings', JSON.stringify({ quality: 'low', lang: 'ru' })));
  await p.goto(`http://localhost:${PORT}/?tap&round=${process.env.ROUND ?? 2}`);
  await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('tap'), null, { timeout: 60000 });
  await p.waitForFunction(() => window.__sfx.ready, null, { timeout: 30000 });
  console.log('до касания', JSON.stringify(await st()));
  if (out) await p.screenshot({ path: `${out}/tap.png` });
  await p.mouse.click(420, 200);
  await p.waitForTimeout(1500);
  console.log('после касания', JSON.stringify(await st()));
  await p.evaluate(() => document.querySelector('#solo').click());
  await p.waitForSelector('#ready');
  await p.evaluate(() => document.querySelector('#ready').click());
  await p.waitForFunction(() => { const x = document.querySelector('#start'); return x && !x.disabled; });
  await p.evaluate(() => document.querySelector('#start').click());
  const log = new Map();
  const played = {};
  await p.exposeFunction('__note', (n) => (played[n] = (played[n] ?? 0) + 1));
  await p.evaluate(() => {
    const s = window.__sfx;
    const f = s.play.bind(s);
    s.play = (n, o) => {
      const r = f(n, o);
      if (r) window.__note(n);
      return r;
    };
  });
  const T = +(process.env.T ?? 60);
  const t0 = Date.now();
  while (Date.now() - t0 < T * 1000) {
    const s = await st();
    log.set(`${s.phase}${s.round}`, `${s.phase} ${s.round}: играет ${s.kind}, шум ${s.place}, голосов ${s.voices}, накал ${s.heat}`);
    if (s.phase === 'battle') await p.keyboard.down('Space');
    await p.waitForTimeout(700);
  }
  console.log([...log.values()].join('\n'));
  console.log('звуки:', Object.entries(played).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v}`).join(', '));
  console.log('ошибки:', errs.length ? [...new Set(errs)].join(' | ') : 'нет');
  await b.close();
})();
