// node rigcheck.cjs [detail=3] [фильтр] — у всех ли движутся кости: каждая модель идёт, бьёт, применяет умения, а мы смотрим,
// какие группы поворачиваются, и есть ли на них видимые вершины. «Пустая» кость = анимация есть, а картинка стоит.
const { chromium } = require('playwright');
(async () => {
  const [detail = '3', only = ''] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await (await b.newContext({ viewport: { width: 300, height: 200 } })).newPage();
  p.setDefaultTimeout(600000);
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  p.on('console', (m) => m.text().startsWith('>>') && console.log(m.text().slice(2)));
  await p.goto(`http://localhost:${process.env.PORT ?? 5173}/dev/studio.html?detail=${detail}&m=n-totem&rots=0&view=full`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(2500);
  const bad = await p.evaluate(async (only) => {
    const I = (f) => import(`/src/render/${f}.ts`);
    const [H, M, N, U, C, F] = await Promise.all(['heroes', 'mobs', 'minions', 'soldiers', 'companions', 'farmfolk'].map(I));
    const DT = 1 / 30;
    const hero = { speed: 0, dead: false, stun: false, frozen: false, whirl: false, dash: false, invuln: false, buff: false, demon: false, beast: false };
    const mob = { moving: false, windup: false, stun: false, frozen: false, burn: false, slow: false, spawning: false, throwWind: false, hammerOut: false, skill: '', act: '' };
    const list = [];
    const step = (m, fn) => (i) => { m.root.position.z += 4 * DT; fn(i); };
    for (const c of ['warrior', 'mage', 'archer', 'hunter', 'summoner', 'werewolf', 'dwarf', 'trader', 'umbra', 'alchemist'])
      for (const form of c === 'hunter' ? ['', 'demon'] : c === 'werewolf' ? ['', 'beast'] : [''])
        list.push([`герой ${c}${form && ' ' + form}`, () => { const m = new H.HeroModel(c); return [m, step(m, (i) => { if (i % 40 === 10) m.playAttack?.(); m.update(DT, { ...hero, speed: 1, ...(form ? { [form]: true } : {}) }); })]; }]);
    for (const k of ['slime', 'goblin', 'skeleton', 'orc', 'troll', 'ember', 'drake', 'spitter', 'dragon', 'direwolf', 'bandit', 'boar', 'ogre', 'treant', 'spider', 'spiderling', 'egg', 'necro', 'dawn', 'dusk'])
      list.push([`моб ${k}`, () => { const m = new M.MobModel(k); return [m, step(m, (i) => { if (i % 50 === 20) m.playAttack(); m.update(DT, { ...mob, moving: i % 50 < 30, windup: i % 50 > 40, skill: k === 'dragon' && i > 90 ? 'BLSR'[Math.floor(i / 20) % 4] : '' }); })]; }]);
    for (const k of ['wolf', 'golem', 'totem', 'turret', 'chest']) list.push([`помощник ${k}`, () => { const m = new N.MinionModel(k); return [m, step(m, (i) => { if (i % 50 === 20) m.playAttack(); m.update(DT, i % 50 < 40); })]; }]);
    for (const k of ['spearman', 'bowman', 'knight', 'catapult', 'tower', 'gate', 'treb']) for (const lvl of [1, 5]) list.push([`войско ${k} ${lvl}`, () => { const m = new U.UnitModel(k, 0xe0533d, lvl, 10, 10); return [m, (i) => { if (!m.fixed) m.root.position.z += 4 * DT; if (i % 50 === 20) m.playAttack(); m.aim(i / 30); m.update(DT, true, i < 60 ? 2 : 6); }]; }]);
    for (const k of ['hoe', 'water', 'chop']) for (const v of [0.2, 0.8]) list.push([`крестьянин ${k} ${v}`, () => { const m = new F.PeasantModel(k, v, [0, 0, 5, 5]); return [m, () => m.update(DT)]; }]);
    list.push(['курица', () => { const m = new F.ChickenModel(0, 0, 3, 0.4); return [m, () => m.update(DT)]; }]);
    list.push(['торговец', () => { const m = new U.MerchantModel(); return [m, () => m.update(DT)]; }]);
    list.push(['хозяин', () => { const m = new U.KeeperModel(); return [m, () => m.update(DT)]; }]);
    for (const k of ['hound', 'livingbook', 'falcon', 'abyssaura', 'ancestors', 'bloodmoon', 'copperbot', 'goldpig']) list.push([`спутник ${k}`, () => {
      if (!C.CompanionModel.has(k)) throw new Error('нет такого шаблона ' + k);
      const m = new C.CompanionModel(k); const root = m.root = m.group.parent ?? new m.group.constructor(); root.add(m.group);
      return [m, (i) => { root.position.z += 4 * DT; root.updateMatrixWorld(true); m.update(root, { dt: DT, speed: 1, dead: false, cast: (i % 40) / 30 }); }];
    }]);
    const bad = [];
    for (const [name, make] of list) {
      if (only && !name.includes(only)) continue;
      await new Promise((r) => setTimeout(r));
      let m, tick;
      try { [m, tick] = make(); } catch (e) { bad.push(`${name}: ОШИБКА ${e.message}`); continue; }
      const root = m.root;
      const first = new Map(), span = new Map();
      const names = new Map();
      const nameAll = (o, path, d) => { if (!o || typeof o !== 'object' || d > 3) return; for (const [k, v] of Object.entries(o)) { if (v?.isObject3D) names.has(v) || names.set(v, `${path}${k}`); else if (Array.isArray(v)) v.forEach((x, i) => (x?.isObject3D ? names.has(x) || names.set(x, `${path}${k}[${i}]`) : nameAll(x, `${path}${k}[${i}].`, d + 1))); else if (v && typeof v === 'object' && !v.isMaterial && !v.isBufferGeometry && !(v instanceof Map)) nameAll(v, `${path}${k}.`, d + 1); } };
      nameAll(m, '', 0);
      // Деталь ушла в склейку, а код продолжает её крутить, прятать или показывать — на картинке этого уже не видно
      const inBake = [], lost = new Map();
      root.traverse((o) => o.isMesh && o.userData.hiddenByBake && !o.userData.anim && inBake.push([o, o.position.toArray().concat(o.quaternion.toArray(), o.scale.toArray()), o.material]));
      for (let i = 0; i < 150; i++) {
        tick(i);
        for (const [o, was, mat] of inBake) {
          const now = o.position.toArray().concat(o.quaternion.toArray(), o.scale.toArray());
          let d = 0;
          for (let k = 0; k < 10; k++) d = Math.max(d, Math.abs(now[k] - was[k]));
          if (o.visible) lost.set(o, 'показана');
          else if (d > 0.02) lost.set(o, `движется ${d.toFixed(2)}`);
          else if (o.material !== mat) lost.set(o, 'сменила материал');
        }
        root.traverse((o) => {
          if (o === root) return;
          const q = [o.position.x, o.position.y, o.position.z, o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w];
          const f = first.get(o);
          if (!f) return first.set(o, q);
          let d = 0;
          for (let k = 0; k < 7; k++) d = Math.max(d, Math.abs(q[k] - f[k]));
          span.set(o, Math.max(span.get(o) ?? 0, d));
        });
      }
      // Кому принадлежат видимые вершины
      const fed = new Set();
      const feed = (o) => { for (; o && o !== root; o = o.parent) fed.add(o); };
      const stiff = [];
      let draws = 0, glow = 0;
      const seen = (o) => { for (let q = o; q && q !== root; q = q.parent) if (!q.visible) return false; return o.layers.mask !== 0 && !o.userData.hiddenByBake; };
      root.traverse((o) => {
        if (!(o.isMesh || o.isPoints || o.isSprite || o.isLine)) return;
        if (!seen(o)) return;
        draws++;
        if (o.isMesh && !o.material.transparent && o.material.emissive?.getHex()) glow++;
        if (o.isSkinnedMesh) {
          const I = o.geometry.attributes.skinIndex, W = o.geometry.attributes.skinWeight, used = new Set();
          for (let i = 0; i < I.count; i++) for (let k = 0; k < 4; k++) if (W.getComponent(i, k) > 0.05) used.add(I.getComponent(i, k));
          for (const i of used) feed(o.skeleton.bones[i]);
        } else {
          feed(o);
          const u = o.userData;
          if (o.name !== 'outline' && (u.bones || u.chain || u.cling || o.geometry?.attributes.skinIndex)) stiff.push(`${u.bones ? 'bones' : u.chain ? 'chain' : u.cling ? 'cling' : 'skin'} ${o.geometry.attributes.position.count} вершин`);
        }
      });
      const dead = [...span].filter(([o, d]) => d > 0.02 && !fed.has(o) && !o.isLight).map(([o, d]) => {
        let v = true; for (let q = o; q && q !== root; q = q.parent) if (!q.visible) v = false;
        return v && !o.userData.hiddenByBake ? `${names.get(o) ?? (o.name || o.type)}(${d.toFixed(2)})` : '';
      }).filter(Boolean);
      const gone = [...lost].map(([o, w]) => `${names.get(o) ?? o.geometry.type} ${w}`);
      const msg = [gone.length && `В СКЛЕЙКЕ, НО ЖИВЁТ: ${gone.slice(0, 8).join(', ')}`, stiff.length && `НЕ ГНЁТСЯ: ${stiff.join(', ')}`, dead.length && `пустые кости: ${dead.slice(0, 14).join(' ')}${dead.length > 14 ? ` …ещё ${dead.length - 14}` : ''}`].filter(Boolean).join('; ');
      const alive = [...span].filter(([o, d]) => d > 0.02 && fed.has(o)).length;
      console.log(`>>${name.padEnd(26)} живых костей ${String(alive).padStart(3)}  отрисовок ${String(draws).padStart(3)} (светящихся ${glow})  ${msg}`);
      if (msg) bad.push(name);
      m.dispose?.();
    }
    return bad;
  }, only);
  console.log(`\nс замечаниями: ${bad.length}`, bad.join(' | '));
  await b.close();
})();
