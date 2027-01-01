// Числом: куда смотрит кромка оружия. Для каждого вида — в покое (угол кромки: вперёд/вниз/вбок) и в касании каждого
// удара (угол между кромкой и ходом острия: 0° — рубит кромкой, 90° — плашмя). Нужен dev-сервер: npm run dev (5173)
// node tools/browser/edgecheck.cjs [редкость]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const W = { warrior: ['sword', 'axe', 'hammer', 'spear'], mage: ['spellblade'], hunter: ['glaives', 'daggers', 'warblades', 'chakrams', 'katars'], werewolf: ['claws', 'knuckles', 'gauntlets', 'sickles'], umbra: ['dirks', 'kukris', 'parriers', 'knitpins', 'shards'] };
  for (const cls of Object.keys(W)) {
    const p = await b.newPage({ viewport: { width: 200, height: 200 } });
    p.on('pageerror', (e) => console.log('ОШИБКА', e.message));
    await p.goto(`http://localhost:5173/dev/preview.html?freeze=1&cls=${cls}&detail=1`);
    await p.waitForFunction('window.ready');
    console.log(await p.evaluate(async ([list, r, repo]) => {
      const S = await import('/@fs' + repo + '/shared/src/index.ts');
      const K = await import('/src/render/strikes.ts');
      const h = window.heroes[0];
      h.root.rotation.set(0, 0, 0);
      const V = h.root.position.constructor;
      const st = { speed: 0, dead: false, stun: false, frozen: false, whirl: false, dash: false, invuln: false, buff: false };
      const out = [];
      for (const w of list) {
        const both = ['sword', 'hammer', 'spear', 'daggers', 'spellblade', 'chakrams', 'katars', 'dirks', 'parriers', 'knitpins'].includes(w) || (w === 'axe' && r !== 'common' && r !== 'rare');
        const palm = ['claws', 'knuckles', 'gauntlets'].includes(w);
        const e = S.emptyEquip();
        e.weapon = S.makeItem(S.TEMPLATE_BY_ID[w], r, 7);
        h.setEquip(e);
        for (let i = 0; i < 90; i++) h.update(1 / 60, st);
        // Кромка: +x модели оружия; у надетого на лапу — ладонь (−z)
        const read = (o) => {
          h.root.updateMatrixWorld(true);
          const m = o.matrixWorld;
          const c = (i) => new V().setFromMatrixColumn(m, i).normalize();
          const tip = o.userData.tip ? o.userData.tip.getWorldPosition(new V()) : new V(0, 0.8, 0).applyMatrix4(m);
          return { e: palm ? c(2).multiplyScalar(-1) : c(0), d: c(1), tip };
        };
        const row = [];
        for (const o of [h.weapon, h.weapon2]) if (o) {
          const q = read(o);
          row.push(`вперёд ${q.e.z.toFixed(2)} вниз ${(-q.e.y).toFixed(2)} вбок ${Math.abs(q.e.x).toFixed(2)}`);
        }
        out.push(`${w}: покой — ${row.join(' | ')}`);
        const vs = K.STRIKES[w] ? K.STRIKES[w].v : [{ t0: 0.28, t1: 0.7, hand: 'R' }, { t0: 0.28, t1: 0.7, hand: 'L' }];
        vs.forEach((v, vi) => {
          for (const c of v.hand) {
            for (let i = 0; i < 120; i++) h.update(1 / 60, st);
            if (K.STRIKES[w]) { h.combo = vi - 1; h.sinceBasic = 1; }
            else h.clawSide = c === 'R' ? -1 : 1;
            h.playCast(0);
            if (!K.STRIKES[w]) { h.clawSide = c === 'R' ? 1 : -1; h.strike = null; h.playCast(0); }
            const hand = K.STRIKES[w] ? c : h.strike.hand;
            const o = hand === 'R' ? h.weapon : h.weapon2;
            const dur = h.castDur;
            const a = [];
            let last = null;
            for (let t = 0; t < v.t1 * dur; t += 0.004) {
              h.update(0.004, st);
              const q = read(o);
              if (last && t / dur > v.t0 + 0.03) {
                const dv = q.tip.clone().sub(last.tip);
                const f = dv.length();
                dv.addScaledVector(q.d, -dv.dot(q.d));
                const s = dv.length();
                let ang = (Math.acos(Math.max(-1, Math.min(1, q.e.dot(dv.normalize())))) * 180) / Math.PI;
                if (both && ang > 90) ang = 180 - ang;
                a.push([s, ang, s / f]);
              }
              last = q;
            }
            const top = Math.max(...a.map((x) => x[0]));
            const hot = a.filter((x) => x[0] > top * 0.5);
            const W = hot.reduce((n, x) => n + x[0], 0);
            const m = hot.reduce((n, x) => n + x[0] * x[1], 0) / W;
            const th = a.reduce((n, x) => n + x[2], 0) / a.length;
            out.push(`   удар ${vi + 1} ${hand}: кромка к ходу ${m.toFixed(0)}°${th < 0.5 ? ' (укол)' : ''}${m > 40 && th >= 0.5 ? '  <<< плашмя' : ''}`);
          }
        });
      }
      return out.join('\n');
    }, [W[cls], process.argv[2] || 'common', require('path').resolve(__dirname, '../..')]));
    await p.close();
  }
  await b.close();
})().catch((e) => { console.log(String(e.message).slice(0, 600)); process.exit(1); });
