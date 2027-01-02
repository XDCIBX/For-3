// node footslide.cjs [detail=1] [фильтр] — скользят ли ступни: модель идёт со своей игровой скоростью, а мы смотрим, что делает опорная стопа.
// «скольжение» — скорость опорных вершин по земле в долях скорости тела: 0 — стоит на месте, 1 — ноги не двигаются, больше 1 — перебирает слишком быстро назад (со знаком минус).
const { chromium } = require('playwright');
(async () => {
  const [detail = '1', only = ''] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 300, height: 200 } })).newPage();
  p.setDefaultTimeout(110000);
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p.goto(`http://localhost:${process.env.PORT ?? 5173}/dev/studio.html?detail=${detail}&m=n-totem&rots=0&view=full`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(1500);
  const rows = await p.evaluate(async (only) => {
    const I = (f) => import(`/src/render/${f}.ts`);
    const [H, M, N, U] = await Promise.all(['heroes', 'mobs', 'minions', 'soldiers'].map(I));
    const { MOBS } = await import('/@id/@game/shared').catch(() => import('/src/shared-probe.ts'));
    const DT = 1 / 60;
    const mob = { moving: true, windup: false, stun: false, frozen: false, burn: false, slow: false, spawning: false, throwWind: false, hammerOut: false, skill: '', act: '' };
    const hero = { speed: 1, dead: false, stun: false, frozen: false, whirl: false, dash: false, invuln: false, buff: false, demon: false, beast: false };
    const list = [['помощник wolf', () => new N.MinionModel('wolf'), 6.2, (m, v) => m.update(DT, true, v)], ['помощник golem', () => new N.MinionModel('golem'), 3.6, (m, v) => m.update(DT, true, v)]];
    for (const k of ['goblin', 'skeleton', 'orc', 'troll', 'dragon', 'direwolf', 'bandit', 'boar', 'ogre', 'treant', 'spider', 'spiderling', 'necro', 'dawn', 'dusk']) list.push([`моб ${k}`, () => new M.MobModel(k), MOBS[k].speed, (m) => m.update(DT, mob)]);
    for (const [k, v] of [['spearman', 3.4], ['bowman', 3.4], ['knight', 5.2]]) list.push([`войско ${k}`, () => new U.UnitModel(k, 0xe0533d, 3), v, (m, v) => m.update(DT, true, v)]);
    for (const c of ['warrior', 'mage', 'archer', 'hunter', 'summoner', 'werewolf', 'dwarf', 'trader', 'umbra', 'alchemist']) list.push([`герой ${c}`, () => new H.HeroModel(c), 5.5, (m) => m.update(DT, hero)]);
    const out = [];
    for (const [name, make, v, step] of list) {
      if (only && !new RegExp(only).test(name)) continue;
      const m = make(), root = m.root;
      for (let i = 0; i < 60; i++) { root.position.z += v * DT; step(m, v); }
      root.updateMatrixWorld(true);
      // Имена костей — по полям модели: нужны только ноги, а не подол, хвост или опущенное оружие
      const names = new Map();
      const nameAll = (o, path, d) => { if (!o || typeof o !== 'object' || d > 3) return; for (const [k, v] of Object.entries(o)) { if (v?.isObject3D) names.has(v) || names.set(v, `${path}${k}`); else if (Array.isArray(v)) v.forEach((x, i) => (x?.isObject3D ? names.has(x) || names.set(x, `${path}${k}[${i}]`) : nameAll(x, `${path}${k}[${i}].`, d + 1))); else if (v && typeof v === 'object' && !v.isMaterial && !v.isBufferGeometry && !(v instanceof Map)) nameAll(v, `${path}${k}.`, d + 1); } };
      nameAll(m, '', 0);
      let skin = null;
      root.traverse((o) => { if (o.isSkinnedMesh && (!skin || o.geometry.attributes.position.count > skin.geometry.attributes.position.count)) skin = o; });
      const P = skin.geometry.attributes.position, V = skin.position.clone();
      const at = (i, w) => skin.localToWorld(skin.applyBoneTransform(i, w.fromBufferAttribute(P, i)));
      // Вершины подошв: самые низкие в позе склейки
      const low = [];
      let min = 1e9;
      const S = skin.geometry.attributes.skinIndex, W = skin.geometry.attributes.skinWeight;
      const leg = skin.skeleton.bones.map((q) => { for (; q && q !== root; q = q.parent) if (/leg|knee|ankle|foot|hind|fore|shin/i.test(names.get(q) ?? '')) return true; return false; });
      const mine = [];
      for (let i = 0; i < P.count; i++) { let k = 0; for (let j = 0; j < 4; j++) if (leg[S.getComponent(i, j)]) k += W.getComponent(i, j); if (k > 0.8) mine.push(i); }
      if (!mine.length) { out.push(`${name.padEnd(20)} ног не нашлось: ${[...new Set(names.values())].slice(0, 12).join(' ')}`); continue; }
      for (const i of mine) min = Math.min(min, P.getY(i));
      for (const i of mine) if (P.getY(i) < min + 0.07) low.push(i);
      const pick = low.filter((_, i) => i % Math.max(1, Math.floor(low.length / 160)) === 0);
      const film = [];
      for (let f = 0; f < 180; f++) {
        root.position.z += v * DT; step(m, v); root.updateMatrixWorld(true);
        film.push(pick.map((i) => { const q = at(i, V); return [q.x, q.y, q.z]; }));
      }
      // Опора — вершины у самой земли (у самой низкой точки цикла), пока они там
      const los = film.map((now) => Math.min(...now.map((q) => q[1])));
      const floor = [...los].sort((a, b) => a - b)[9];
      const vs = [];
      film.forEach((now, f) => f && now.forEach((q, i) => { const w = film[f - 1][i]; if (q[1] < floor + 0.035 && w[1] < floor + 0.035) vs.push((q[2] - w[2]) / DT / v); }));
      vs.sort((a, b) => a - b);
      // Сколько времени хоть одна стопа на земле
      const down = los.filter((y) => y < floor + 0.035).length / los.length;
      out.push(`${name.padEnd(20)} скорость ${v.toFixed(1)}  скольжение ${(vs[Math.floor(vs.length / 2)] ?? 9).toFixed(2).padStart(5)} (${(vs[Math.floor(vs.length / 5)] ?? 9).toFixed(2)}…${(vs[Math.floor(vs.length * 0.8)] ?? 9).toFixed(2)})  на земле ${(down * 100).toFixed(0)}%  низ стоп ${Math.min(...los).toFixed(2)}…${Math.max(...los).toFixed(2)}`);
      m.dispose?.();
    }
    return out;
  }, only);
  console.log(rows.join('\n'));
  await b.close();
})();
