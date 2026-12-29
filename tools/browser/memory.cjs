// node memory.cjs [с волны] [до волны | world] [качество] [класс] — сколько памяти занимает игра по фазам: видеопамять (буферы, текстуры, буферы кадра —
// считается каждый вызов WebGL), память страницы (объекты JS и массивы), холсты. «пик» — наибольшее значение с прошлой строки. Телефон закрывает
// страницу, когда сумма переходит предел (у iPhone точный предел не объявлен; считаем от 1 ГБ на всё), поэтому следить за суммой и пиками на входе в логово и открытый мир.
// Нужен dev-сервер (PORT=5173) или готовая сборка с window.__app (URL=, собрать: NODE_ENV=development npx vite build --mode development --minify false).
// WHO=1 — кто держит больше всего. ~1–2 мин на 4–5 волн.
const { chromium } = require('playwright');
(async () => {
  const [from = '19', to = '21', quality = 'high', cls = 'summoner'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const [W, H] = (process.env.VIEW ?? '422x195').split('x').map(Number);
  const p = await b.newPage({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true });
  p.setDefaultTimeout(240000);
  p.on('crash', () => console.log('ВЫЛЕТ СТРАНИЦЫ'));
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p.addInitScript(([quality, who]) => {
    localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'L', lang: 'en', quality, sound: false, music: false }));
    const M = (window.__mem = { buf: 0, tex: 0, rb: 0, peak: 0, ctx: 0, icons: 0, who: new Map() }); let id = 0;
    const add = (k, d, why) => { M[k] += d; if (id) M.icons += d; M.peak = Math.max(M.peak, M.buf + M.tex + M.rb); if (why) M.who.set(why, (M.who.get(why) ?? 0) + d); };
    const G = WebGL2RenderingContext.prototype;
    const wrap = (n, f) => { const o = G[n]; G[n] = function (...a) { id = S(this).id; f.call(this, a); return o.apply(this, a); }; };
    const st = new WeakMap();
    const S = (gl) => { let s = st.get(gl); if (!s) st.set(gl, (s = { b: new Map(), t: new Map(), unit: 0, rb: null, vao: null, el: new Map(), id: M.ctx++ })); return s; };
    const size = new WeakMap(), why = new WeakMap();
    const stack = () => (window.__who ? new Error().stack.split('\n').slice(4, 30).filter((l) => !/three\.(module|core)|node_modules/.test(l)).slice(0, 3).map((l) => l.trim().replace(/^at /, '').replace(/\(?https?:\/\/[^/]+\/src\//, '(').replace(/\?t=\d+/, '')).join(' < ') : '');
    const set = (k, o, n) => { if (!o) return; const old = size.get(o) ?? 0; if (old) add(k, -old, why.get(o)); if (n && !why.has(o)) why.set(o, k + ' ' + stack()); size.set(o, n); if (n) add(k, n, why.get(o)); };
    wrap('bindBuffer', function ([t, o]) { const s = S(this); if (t === this.ELEMENT_ARRAY_BUFFER) s.el.set(s.vao, o); else s.b.set(t, o); });
    wrap('bindVertexArray', function ([v]) { S(this).vao = v; });
    wrap('bufferData', function ([t, d]) { const s = S(this); set('buf', t === this.ELEMENT_ARRAY_BUFFER ? s.el.get(s.vao) : s.b.get(t), typeof d === 'number' ? d : d?.byteLength ?? 0); });
    wrap('deleteBuffer', function ([o]) { if (o) set('buf', o, 0); });
    wrap('activeTexture', function ([u]) { S(this).unit = u; });
    wrap('bindTexture', function ([t, o]) { S(this).t.set(S(this).unit + ':' + t, o); });
    const bpp = (f) => ({ 0x8058: 4, 0x8c43: 4, 0x881a: 8, 0x8814: 16, 0x8229: 1, 0x822b: 2, 0x822d: 2, 0x822e: 4, 0x8c3a: 4, 0x81a5: 2, 0x81a6: 4, 0x88f0: 4, 0x8cac: 4, 0x8cad: 8, 0x822f: 4, 0x8230: 8 })[f] ?? 4;
    const mips = (l, w, h, d) => { let n = 0; for (let i = 0; i < l; i++) n += Math.max(1, w >> i) * Math.max(1, h >> i) * d; return n; };
    const cur = (gl, t) => { const s = S(gl); const c = t >= 0x8515 && t <= 0x851a ? 0x8513 : t; return s.t.get(s.unit + ':' + c); };
    wrap('texStorage2D', function ([t, l, f, w, h]) { set('tex', cur(this, t), mips(l, w, h, 1) * bpp(f) * (t === 0x8513 ? 6 : 1)); });
    wrap('texStorage3D', function ([t, l, f, w, h, d]) { set('tex', cur(this, t), mips(l, w, h, d) * bpp(f)); });
    wrap('texImage2D', function (a) { if (a[1] === 0 && a.length === 9) set('tex', cur(this, a[0]), a[3] * a[4] * bpp(a[2])); else if (a[1] === 0) set('tex', cur(this, a[0]), (a[5]?.width ?? 0) * (a[5]?.height ?? 0) * 4); });
    wrap('deleteTexture', function ([o]) { if (o) set('tex', o, 0); });
    wrap('bindRenderbuffer', function ([, o]) { S(this).rb = o; });
    wrap('renderbufferStorage', function ([, f, w, h]) { set('rb', S(this).rb, w * h * bpp(f)); });
    wrap('renderbufferStorageMultisample', function ([, n, f, w, h]) { set('rb', S(this).rb, w * h * bpp(f) * Math.max(1, n)); });
    wrap('deleteRenderbuffer', function ([o]) { if (o) set('rb', o, 0); });
    // Большие массивы: где созданы и живы ли ещё
    if (who) {
      const live = (window.__arr = []), known = new WeakSet();
      for (const N of ['Float32Array', 'Uint8Array', 'Uint16Array', 'Uint32Array', 'Uint8ClampedArray', 'Int16Array', 'Int8Array', 'Int32Array']) {
        const C = window[N];
        window[N] = new Proxy(C, { construct(t, a, nt) {
          const r = Reflect.construct(t, a, nt === window[N] ? t : nt);
          if (r.byteLength > 2048 && !known.has(r.buffer)) { known.add(r.buffer);
            live.push([new WeakRef(r.buffer), r.byteLength, N + ' ' + new Error().stack.split('\n').slice(2, 14).map((l) => l.trim().replace(/^at /, '').replace(/\(?https?:.*?([^/]+?)(\?t=\d+)?:(\d+):\d+\)?/, '($1:$3)')).filter((l) => !/node_modules|Attribute|BufferGeometry|Proxy/.test(l)).slice(0, 5).join(' < ')]); }
          return r;
        } });
      }
    }
    // Холсты: телефон держит их пиксели отдельно
    const cv = (window.__cv = new Set()); const mk = document.createElement;
    document.createElement = function (n, ...r) { const e = mk.call(this, n, ...r); if (String(n).toLowerCase() === 'canvas') cv.add(new WeakRef(e)); return e; };
  }, [quality, !!process.env.WHO]);
  const cdp = await p.context().newCDPSession(p);
  await p.goto(`${process.env.URL ?? `http://localhost:${process.env.PORT ?? 5173}/`}?round=${from}`, { waitUntil: 'domcontentloaded' });
  if (process.env.WHO) await p.evaluate(() => (window.__who = true));
  await p.waitForSelector('#solo');
  const tap = (s) => p.waitForSelector(s, { state: 'attached' }).then(() => p.evaluate((q) => document.querySelector(q)?.click(), s));
  await tap('#solo'); await p.waitForTimeout(500);
  await p.evaluate((c) => window.__app.conn.send({ t: 'pick', cls: c }), cls);
  await tap('#ready'); await p.waitForFunction(() => !document.querySelector('#start')?.disabled); await tap('#start');
  await p.evaluate(() => { const g = window.__app.conn.room.game; const h = g.damagePlayer.bind(g); g.damagePlayer = (...a) => (g.phase.startsWith('duel') ? h(...a) : undefined); });
  const mb = (n) => (n / 1048576).toFixed(0).padStart(5);
  let worst = 0, raw = 0;
  console.log('фаза        волна | буферы текстуры  кадр | видео  пик | JS  массивы холсты | всего | страница с мусором, пик | сцен форм иконки слоёв');
  const row = async (name) => {
    const top = raw; raw = 0;
    await cdp.send('HeapProfiler.collectGarbage');
    const h = await cdp.send('Runtime.getHeapUsage');
    const m = await p.evaluate(() => {
      const M = window.__mem, e = window.__app.engine; let c = 0;
      for (const r of window.__cv) { const x = r.deref(); if (x) c += x.width * x.height * 4; else window.__cv.delete(r); }
      const out = { buf: M.buf, tex: M.tex, rb: M.rb, peak: M.peak, icons: M.icons, layers: window.__layers ? `${window.__layers().count}/${window.__layers().cap}` : '', cv: c, geo: e.renderer.info.memory.geometries, r: window.__app.st.round,
        st: [...e.islands.keys()].length + ['tavernStage', 'townStage', 'arenaStage', 'lairStage', 'siegeStage', 'openStage'].filter((k) => e[k]).length };
      M.peak = M.buf + M.tex + M.rb; return out;
    });
    const gpu = m.buf + m.tex + m.rb, all = gpu + h.usedSize + (h.backingStorageSize ?? 0) + m.cv;
    worst = Math.max(worst, all + m.peak - gpu);
    console.log(`${name.padEnd(12)} ${String(m.r).padStart(3)} | ${mb(m.buf)} ${mb(m.tex)} ${mb(m.rb)} | ${mb(gpu)} ${mb(m.peak)} | ${mb(h.usedSize)} ${mb(h.backingStorageSize ?? 0)} ${mb(m.cv)} | ${mb(all)} | ${mb(top)} | ${m.st} ${m.geo} ${mb(m.icons)} ${m.layers}`);
  };
  const T0 = Date.now(), LIMIT = Number(process.env.MIN ?? 9) * 60000;
  let last = '', stay = 0;
  // Между уборками мусора: сколько страница занимает на деле
  const poll = setInterval(async () => { const h = await cdp.send('Runtime.getHeapUsage').catch(() => null); if (h) raw = Math.max(raw, h.usedSize + (h.backingStorageSize ?? 0)); }, 120);
  while (Date.now() - T0 < LIMIT) {
    const s = await p.evaluate(() => {
      const a = window.__app, g = a.conn.room.game;
      if (g.phase === 'battle') for (const m of g.mobs.values()) if (m.spawnT <= 0 && Math.random() < 0.7) g.damageMob(m, m.kind === 'dragon' ? m.maxHp * 0.2 : 1e9, false, null);
      if (g.phase === 'duel') for (const q of g.players.values()) if (Math.random() < 0.3) g.damagePlayer(q, 1e4, false, null);
      if (g.phase === 'perk') for (const q of g.players.values()) if (!q.picked && q.offer.length) g.takePerk(q, q.offer[0]);
      // Как в жизни: пауза между фазами есть, следующая сцена успевает подготовиться
      if (a.engine.prepared && ['tavern', 'town', 'siege_prep', 'siege_shop'].includes(g.phase) && (a.__calm = (a.__calm ?? 0) + 1) > 5) { a.__calm = 0; g.timer = Math.min(g.timer, 0.5); }
      return { ph: g.phase, r: g.round, shown: a.st.phase };
    });
    const key = s.ph + s.r;
    if (key !== last) { last = key; stay = 0; }
    stay++;
    if (stay === 3 && s.shown === s.ph && !['intro', 'clear', 'duel_intro', 'duel_end', 'siege_intro', 'siege_end'].includes(s.ph)) await row(s.ph);
    if (s.ph === 'world' && stay === 4) {
      // Герой идёт к логову босса и бьёт его
      await p.evaluate(() => { const g = window.__app.conn.room.game; const me = [...g.players.values()].find((q) => !q.bot); const m = [...g.mobs.values()].find((q) => q.kind === 'ogre'); me.x = m.x + 4; me.z = m.z; for (const q of g.players.values()) { q.x = m.x + 3; q.z = m.z + 2; } g.damageMob(m, 100, false, me); });
    }
    if (process.env.STAGES && s.ph === 'world' && stay === 6) console.log(await p.evaluate(() => {
      // Сколько весит каждая сцена, которую держит движок: в видеопамяти (по числу и виду атрибутов) и копиями в странице
      const e = window.__app.engine, out = [], all = new Set(), mbs = (n) => (n / 1048576).toFixed(1).padStart(6);
      for (const [n, st] of [...[...e.islands].map(([k, v]) => ['остров ' + k, v]), ...['tavernStage', 'townStage', 'arenaStage', 'lairStage', 'siegeStage', 'openStage'].map((k) => [k, e[k]])]) {
        if (!st) continue; let geo = 0, cpu = 0, sh = 0, n0 = 0; const top = {};
        st.scene.traverse((o) => { if (o.shadow?.map) sh += o.shadow.mapSize.x ** 2 * 8; const g = o.geometry; if (!g) return; n0++;
          let mine = 0;
          for (const a of [...Object.values(g.attributes), g.index, o.instanceMatrix, o.instanceColor]) { if (!a) continue; const x = a.array ?? a.data?.array; if (all.has(x?.byteLength ? x.buffer : a)) continue; all.add(x?.byteLength ? x.buffer : a);
            const bpe = x?.byteLength ? x.BYTES_PER_ELEMENT : a === g.index ? 2 : a.isFloat16BufferAttribute || a === g.attributes.normal ? 2 : a === g.attributes.position || a === g.attributes.uv ? 4 : 1;
            mine += a.count * a.itemSize * bpe; if (x) cpu += x.byteLength; }
          geo += mine; let q = o; while (q.parent && q.parent !== st.scene) q = q.parent; const k = `${q.type}${q.name ? ':' + q.name : ''}${q.userData.baked ? ' склейка' : ''}${o.isInstancedMesh ? ' копии' : ''}${o.visible ? '' : ' (скрыто)'}`; top[k] = (top[k] ?? 0) + mine; });
        out.push(`${n.padEnd(18)} деталей ${String(n0).padStart(5)}, вершины ${mbs(geo)}, из них копии в странице ${mbs(cpu)}, тени ${mbs(sh)} МБ${st === e.stage ? ' ← сейчас' : ''}  ` + Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => k + mbs(v)).join(', '));
      }
      return out.join('\n');
    }));
    if (s.ph === 'world' && stay === 20) { await row('мир: босс'); if (to === 'world') break; }
    if (s.ph === 'gameover' || (to !== 'world' && s.r >= +to && s.ph === 'battle' && stay > 8)) break;
    await p.waitForTimeout(350);
  }
  await row('конец');
  clearInterval(poll);
  console.log(`наибольшее (с пиком видеопамяти): ${mb(worst)} МБ, ${((Date.now() - T0) / 1000).toFixed(0)} с`);
  if (process.env.WHO) for (const [k, n] of await p.evaluate(() => [...window.__mem.who].filter((x) => x[1] > 1.5e6).sort((a, b) => b[1] - a[1]).slice(0, 45))) console.log(mb(n), k.slice(0, 260));
  if (process.env.WHO) {
    await cdp.send('HeapProfiler.collectGarbage');
    const rep = await p.evaluate(() => {
      const by = {}; let sum = 0;
      for (const [r, n, st0] of window.__arr) if (r.deref()) {
        // Склейку и упаковку пропускаем: важно, чья это деталь
        const st = st0.replace(/^\w+ /, '').split(' < ').filter((l) => !/^(buildGeometry|pack\w+|bake\w*|openness|shadeAll|\w+\.next|new (Polyhedron|Icosa|Lathe|Cylinder)\w+|finish\S*|build\$\d+) /.test(l)).slice(0, 2).join(' < ') || st0;
        by[st] = (by[st] ?? 0) + n; sum += n; }
      return [['ВСЕ БОЛЬШИЕ МАССИВЫ', sum], ...Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 60)];
    });
    console.log('Массивы в памяти страницы:'); for (const [k, n] of rep) console.log(mb(n), k.slice(0, 340));
  }
  await b.close();
})();
