// node duelburst.cjs <quality> [сек] [классы через запятую] — подлагивания в дуэли, когда оба применяют все умения разом.
// Каждые 2,5 с обоим сбрасываются перезарядки и они выпускают всё (с умением пути). Печатает по каждому кадру: наш JS (снимок, события,
// кадр), отрисовку (swiftshader — доля заливки), вызовы, треугольники; отдельно спокойные кадры и залпы, и худшие кадры.
const { chromium } = require('playwright');
(async () => {
  const [q = 'high', sec = '30', cl = 'mage,dwarf'] = process.argv.slice(2);
  const cls = cl.split(',');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const [W, H] = (process.env.VIEW ?? '480x270').split('x').map(Number);
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript((q) => {
    localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang: 'en', quality: q, sound: true, music: false }));
    Error.stackTraceLimit = 60;
    const S = (window.__h = { links: 0, up: 0, tex: 0, bufs: 0, why: [] });
    const P = WebGL2RenderingContext.prototype;
    const wrap = (n, f) => { const o = P[n]; P[n] = function (...a) { f(a); return o.apply(this, a); }; };
    wrap('linkProgram', () => { S.links++; S.whyKeys = S.whyKeys ?? []; setTimeout(() => { const l = window.__app?.engine?.renderer.info.programs ?? []; const q = l[l.length - 1]; if (q) S.whyKeys.push(q.name + ' ' + q.cacheKey.replace(/[\s\S]{400,}?,(?=[^,]*,[^,]*,)/, '').slice(0, 600)); }); S.why.push(new Error().stack.split('\n').slice(3).map((s) => (s.match(/at (\S+) .*\/([\w-]+\.ts)[^:]*:(\d+)/) || []).slice(1, 4).join(' ')).filter(Boolean).slice(0, 5).join(' < ')); });
    wrap('bufferData', (a) => { S.up += typeof a[1] === 'number' ? 0 : (a[1]?.byteLength ?? 0); S.bufs++; });
    S.sub = {};
    wrap('bufferSubData', (a) => { const n = a[4] ? a[4] * 4 : (a[2]?.byteLength ?? 0); S.up += n; const k = a[2]?.byteLength; S.sub[k] = (S.sub[k] ?? 0) + n; });
    const px = (a) => { const s = a[a.length - 1]; S.tex += s && s.byteLength ? s.byteLength : s && s.width ? s.width * s.height * 4 : 0; };
    for (const n of ['texImage2D', 'texSubImage2D', 'texSubImage3D', 'texImage3D']) wrap(n, px);
  }, q);
  const p = await ctx.newPage(); p.setDefaultTimeout(110000);
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p.goto('http://localhost:5173/?round=16', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#solo'); await p.click('#solo'); await p.waitForTimeout(600);
  await p.evaluate((c) => { const k = window.__app.conn; k.send({ t: 'pick', cls: c }); k.send({ t: 'ready', v: true }); k.send({ t: 'start' }); }, cls[0]);
  await p.waitForFunction(() => window.__app.conn.room.game.phase !== 'lobby');
  await p.evaluate((cls) => {
    const g = window.__app.conn.room.game; const S = window.__shared;
    [...g.players.values()].forEach((pl, i) => { if (i < 2) { pl.cls = cls[i] ?? cls[0]; pl.path = S.PATH_IDS.filter((x) => S.PATHS[x].cls === pl.cls)[i]; pl.stats = S.computeStats(pl.cls, pl.equip, pl.town); } });
    g.mobs.clear(); g.setupDuels();
  }, cls);
  // Как в игре: арена и умения готовятся заранее, до дуэлей (PREP=0 — сразу в бой)
  if (process.env.PREP !== '0') console.log('подготовка:', await p.evaluate(async () => {
    const A = window.__app, E = A.engine, g = A.conn.room.game; await new Promise((r) => setTimeout(r, 1500));
    const out = []; const run = async (n, gen) => { let mx = 0, sum = 0, c = 0; const top = []; for (;;) { const t = performance.now(); const d = gen.next().done; const dt = performance.now() - t; mx = Math.max(mx, dt); top.push([dt | 0, c]); sum += dt; c++; if (d) break; if (c % 20 === 0) await new Promise((r) => setTimeout(r)); } out.push(`${n}: шагов ${c}, всего ${sum.toFixed(0)} мс, дольше всего ${mx.toFixed(0)} мс (${top.sort((a, b) => b[0] - a[0]).slice(0, 5).map((x) => `${x[0]} на ${x[1]}`).join(', ')})`); };
    E.prepOn = false; await run('арена', E.prepStage('duel', 16, A.st)); E.prep.done.add(E.stageKey(E.arenaStage));
    await run('умения', E.prepSkills(E.arenaStage, [...g.players.values()].map((x) => ({ cls: x.cls, path: x.path || null }))));
    return out.join('; ');
  }));
  await p.evaluate(() => window.__app.conn.room.game.startDuelIntro());
  await p.waitForFunction(() => window.__app.conn.room.game.phase === 'duel' && window.__app.st?.phase === 'duel');
  await p.waitForTimeout(+(process.env.WARM ?? 3000));
  await p.evaluate(() => {
    const A = window.__app, E = A.engine, S = window.__h, R = E.renderer, gl = R.getContext();
    S.fr = []; S.gl = 0; S.ev = 0; S.sy = 0; S.calls = 0; S.tri = 0; S.why.length = 0; S.whyKeys = []; S.t0 = performance.now(); S.why.length = 0;
    const g = A.conn.room.game; const two = [...g.players.values()].filter((x) => !x.spectator).slice(0, 2);
    const keep = () => { for (const x of two) { x.stats.maxHp = 1e8; x.hp = 1e8; x.stunT = 0; x.frozenT = 0; } g.timer = 60; };
    keep();
    // Кто создал эффект: по стеку вызова add()
    const src = (skip) => new Error().stack.split('\n').slice(skip).map((x) => (x.match(/at (?:Effects\.|Object\.)?(\S+) .*\/([\w-]+)\.ts[^:]*:(\d+)/) || []).slice(1, 3).join('@')).filter(Boolean).slice(0, 3).join(' < ');
    { const ad = E.effects.add; E.effects.add = function (o, d, t) { o.userData.who = src(3); return ad.call(this, o, d, t); }; }
    const rr = R.render.bind(R); const px = new Uint8Array(4);
    R.render = (s, c) => { const t = performance.now(); rr(s, c); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); S.gl += performance.now() - t; S.calls += R.info.render.calls; S.tri += R.info.render.triangles; };
    const time = (o, k, n) => { const f = o[k].bind(o); o[k] = (...a) => { const t = performance.now(), l = S.gl; const r = f(...a); S[n] += performance.now() - t - (S.gl - l); return r; }; };
    time(E, 'onEvents', 'ev'); time(E, 'sync', 'sy');
    S.app = 0; { const o = A.frame ? 'frame' : null; if (o) time(A, o, 'app'); time(A, 'onSnapshot', 'app'); }
    const f = E.frame.bind(E); let last = -9, k = 0;
    E.frame = (d) => {
      const now = (performance.now() - S.t0) / 1000;
      const age = now - last;
      const g0 = S.gl, l0 = S.links, u0 = S.up, b0 = S.bufs, x0 = S.tex; S.calls = 0; S.tri = 0;
      const t = performance.now(); f(d); const js = performance.now() - t - (S.gl - g0);
      let vis = 0; E.stage.scene.traverseVisible((o) => { if (o.isMesh || o.isPoints || o.isSprite) vis++; });
      if (age > 0.2 && age < 0.5 && k > 1 && !S.who) {
        S.who = {}; const at = (o) => { for (let q = o; q; q = q.parent) if (q.userData?.who) return q.userData.who; let q = o; while (q.parent && q.parent.parent) q = q.parent; return q.name || q.constructor.name + (q.userData ? Object.keys(q.userData).slice(0, 3).join() : ''); };
        E.stage.scene.traverseVisible((o) => { if (o.isMesh || o.isPoints || o.isSprite) { const m = Array.isArray(o.material) ? o.material[0] : o.material; const key = `${at(o)} | ${m.constructor.name}${m.transparent ? ' прозр' : ''}${o.castShadow ? ' тень' : ''}`; S.who[key] = (S.who[key] ?? 0) + 1; } });
      }
      S.fr.push({ t: now, age, js, ev: S.ev, sy: S.sy, app: S.app, gl: S.gl - g0, calls: S.calls, tri: S.tri, links: S.links - (S.l ?? l0), up: (S.up - (S.u ?? u0)) / 1e3, bufs: S.bufs - (S.b ?? b0), tex: (S.tex - (S.x ?? x0)) / 1e6, vis });
      S.ev = S.sy = S.app = 0; S.l = S.links; S.u = S.up; S.b = S.bufs; S.x = S.tex;
      if (now - last > 5 && now > 2) {
        last = now; k++; keep();
        two.forEach((x, i) => { const y = two[1 - i]; const dx = y.x - x.x, dz = y.z - x.z, l = Math.hypot(dx, dz) || 1; for (const s of [4, 3, 1, 2, 0]) { x.cds[s] = 0; x.stunT = 0; g.castSkill(x, s, dx / l, dz / l, l); } });
      }
    };
  });
  await p.waitForTimeout(+sec * 1000);
  const { fr, why, who, sub, keys } = await p.evaluate(() => ({ fr: window.__h.fr, why: window.__h.why, who: window.__h.who, keys: window.__h.whyKeys, sub: window.__h.sub }));
  const av = (a, k) => a.reduce((s, f) => s + f[k], 0) / Math.max(1, a.length);
  const line = (n, a) => console.log(n.padEnd(16), `кадров ${a.length}`, ...['app', 'js', 'ev', 'sy', 'gl', 'calls', 'tri', 'vis', 'up', 'bufs'].map((k) => `${k} ${av(a, k).toFixed(k === 'js' || k === 'app' || k === 'ev' || k === 'sy' ? 1 : 0)}`));
  line('спокойно', fr.filter((f) => f.age > 4 || f.t < 2)); line('залп 0–1,5 с', fr.filter((f) => f.age < 1.5)); line('залп 1,5–4 с', fr.filter((f) => f.age >= 1.5 && f.age <= 4));
  console.log('худшие по JS:'); for (const f of [...fr].sort((a, b) => b.js + b.ev + b.sy - a.js - a.ev - a.sy).slice(0, 6)) console.log(`  ${f.t.toFixed(1)} с (после залпа ${f.age.toFixed(1)}): кадр ${f.js.toFixed(0)} события ${f.ev.toFixed(0)} снимок ${f.sy.toFixed(0)}, шейдеров ${f.links}, буферов ${f.bufs}, КБ ${f.up.toFixed(0)}, текстур МБ ${f.tex.toFixed(1)}, вызовов ${f.calls}`);
  if (why.length) console.log('шейдеры:', [...new Set(why)].slice(0, 6).join('\n   '));
  if (why.length && keys) console.log('ключи:', keys.join('\n   '));
  if (process.env.WHO) {
    console.log('кто в кадре залпа:', Object.entries(who ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 34).map(([k, v]) => `\n  ${v} ${k}`).join(''));
    console.log('заливка в буферы, КБ/кадр по размеру буфера:', Object.entries(sub).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k}: ${(v / fr.length / 1e3).toFixed(0)}`).join(', '));
  }
  await b.close();
})();
