const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); p.on('pageerror', (e) => console.log('ошибка', e.message));
  await p.goto('http://127.0.0.1:5173/dev/sound.html'); await p.mouse.click(5, 5);
  console.log(await p.evaluate(async () => {
    const { Sfx } = await import('/src/audio/sfx.ts'); const s = new Sfx(); s.unlock(); const zz = (ms) => new Promise((r) => setTimeout(r, ms));
    while (!s.band || !s.fx) await zz(100);
    const made = new Set(); const side = s.band.side.bind(s.band); s.band.side = () => { const x = side(); made.add(x); const d = x.dry.disconnect.bind(x.dry); x.dry.disconnect = () => { made.delete(x); d(); }; return x; };
    const t = ['battle', 'camp', 'tavern', 'town', 'boss', 'duel', 'lair', 'dragon', 'win', 'world', 'prep', 'siege']; const out = [];
    for (let i = 0; i < 36; i++) { s.music(t[i % 12], { round: 3 }); s.place(['island', 'tavern', 'arena', 'lair'][i % 4]); for (let k = 0; k < 6; k++) s.play(['warblade', 'steel', 'boom', 'coin', 'flesh'][k % 5], {}); await zz(900); if (i % 6 === 5) out.push(`${made.size}/${s.band.active}/${s.amb.on.size}`); }
    await zz(6000); out.push(`покой ${made.size}/${s.band.active}/${s.amb.on.size}`); return out.join('  ');
  }));
  await b.close();
})();
