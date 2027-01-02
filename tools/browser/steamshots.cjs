// Постановочные скриншоты для Steam: node steamshots.cjs <сцена> [WxH]
const { chromium } = require('playwright');
const scene = process.argv[2];
const [W, H] = (process.argv[3] ?? '1920x1080').split('x').map(Number);
const LANG = process.env.LANG_UI ?? 'en';
// Тайм-аут кадра: «ультра» на программной графике снимается долго — TMO=600000
const TMO = Number(process.env.TMO) || 180000;
const ROUND = { island: 9, troll: 19, tavern: 18, duel: 5, lair: 22, dragon: 25, dragon2: 25, lobby: 1, menu: 1, spider: 4, knights: 14, perks: 8 }[scene];
const CLS = {
  island: ['mage', 'warrior', 'archer'],
  troll: ['werewolf', 'dwarf', 'summoner'],
  tavern: ['warrior', 'mage', 'archer'],
  duel: ['hunter', 'mage', 'warrior'],
  lair: ['dwarf', 'warrior', 'mage'],
  dragon: ['archer', 'warrior', 'summoner'],
  dragon2: ['mage', 'werewolf', 'hunter'],
  lobby: ['alchemist', 'warrior', 'umbra'],
  menu: ['warrior', 'mage', 'archer'],
  spider: ['hunter', 'archer', 'dwarf'],
  knights: ['archer', 'hunter', 'warrior'],
  perks: ['dwarf', 'mage', 'archer'],
}[scene];
const NAMES = ['Lyra', 'Bram', 'Kestrel'];

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, locale: LANG });
  await ctx.addInitScript(([lang, name, QUAL]) => {
    localStorage.setItem('three-heroes-settings', JSON.stringify({ name, lang, quality: QUAL, sound: false, music: false, haptics: false }));
  }, [LANG, NAMES[0], process.env.Q ?? 'high']);
  const p = await ctx.newPage();
  p.setDefaultTimeout(TMO);
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  await p.goto(`http://localhost:${process.env.PORT ?? 5173}/?shots=1&round=${ROUND}`, { waitUntil: 'domcontentloaded', timeout: TMO });
  await p.waitForSelector('#solo', { timeout: TMO });
  const wait = (ms) => p.waitForTimeout(ms);
  const shot = async (name) => {
    await p.screenshot({ path: `steam_${name}_${W}x${H}${LANG === 'en' ? '' : '_' + LANG}.png`, timeout: TMO });
    console.log('снято', name);
  };
  // Экран загрузки ушёл; временной кнопки теста на витрине не нужно
  await p.waitForSelector('#boot.hide', { state: 'attached', timeout: TMO });
  await p.addStyleTag({ content: '.test-row { display: none !important; } #boot { display: none; }' });
  if (scene === 'menu') {
    await wait(4000);
    await shot('menu');
    return browser.close();
  }
  await p.click('#solo');
  await wait(1500);
  // Классы: свой и ботов, имена напарников
  await p.evaluate(([cls, names]) => {
    const A = window.__app;
    const g = A.conn.room.game;
    // Сначала освобождаем нужные классы: себе — временный, ботам — их, затем себе нужный
    const spare = ['warrior', 'mage', 'archer', 'hunter', 'summoner', 'werewolf', 'dwarf', 'trader', 'umbra', 'alchemist'].filter((c) => !cls.includes(c));
    A.conn.send({ t: 'pick', cls: spare[0] });
    const bots = [...g.players.values()].filter((q) => q.bot);
    bots.forEach((b, i) => A.conn.send({ t: 'botcls', id: b.id, cls: spare[i + 1] }));
    bots.forEach((b, i) => {
      A.conn.send({ t: 'botcls', id: b.id, cls: cls[i + 1] });
      b.name = names[i + 1];
    });
    A.conn.send({ t: 'pick', cls: cls[0] });
  }, [CLS, NAMES]);
  await wait(800);
  if (scene === 'lobby') {
    await p.evaluate(() => document.querySelector('.cls-card.sel').click()); // описание — о выбранном герое
    await wait(2500);
    await shot('lobby');
    return browser.close();
  }
  await p.click('#ready');
  await wait(300);
  await p.click('#start');
  // Снаряжение под этап игры; герои не умирают во время съёмки
  await p.evaluate(([round]) => {
    const A = window.__app;
    const S = window.__shared;
    const g = A.conn.room.game;
    const weapon = { warrior: 'sword', mage: 'staff', archer: 'bow', hunter: 'warblades', summoner: 'totemstaff', werewolf: 'claws', dwarf: 'blunderbuss', trader: 'steelyard', umbra: 'dirks', alchemist: 'retort' };
    const armor = { warrior: 'plate', mage: 'robe', archer: 'leather', hunter: 'leather', summoner: 'robe', werewolf: 'leather', dwarf: 'plate', trader: 'coat', umbra: 'leather', alchemist: 'leather' };
    const rar = round >= 20 ? ['legendary', 'relic', 'epic'] : round >= 12 ? ['epic', 'legendary', 'rare'] : round >= 6 ? ['rare', 'epic', 'rare'] : ['common', 'rare', 'common'];
    let i = 0;
    for (const q of g.players.values()) {
      const r = rar[i++ % rar.length];
      const set = [weapon[q.cls], armor[q.cls], i % 2 ? 'helm' : 'hood', i % 2 ? 'greaves' : 'boots', 'amulet', 'ring'];
      if (round > 2) for (const t of set) {
        const it = S.makeItem(S.TEMPLATE_BY_ID[t], r, round);
        q.equip[it.slot] = it;
      }
      q.stats = S.computeStats(q.cls, q.equip);
      q.hp = q.stats.maxHp;
      q.gold = 180 + round * 22;
    }
    g.dirty = true;
    setInterval(() => {
      const floor = g.phase === 'duel' ? 0.7 : 0.82;
      for (const q of g.players.values()) if (q.alive) q.hp = Math.max(q.hp, q.stats.maxHp * floor);
    }, g.phase === 'duel' || round === 5 ? 50 : 250);
  }, [ROUND]);
  const phase = () => p.evaluate(() => window.__app.conn.room.game.phase);
  const until = async (f, ms = 60000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await f()) return true;
      await wait(400);
    }
    return false;
  };
  await until(async () => (await phase()) === 'battle' || (await phase()) === 'duel_intro', 30000);
  // Мобы вокруг героя
  const spawnAround = (kinds, r0, r1) =>
    p.evaluate(([kinds, r0, r1]) => {
      const A = window.__app;
      const g = A.conn.room.game;
      const me = g.players.get(A.st.myId);
      kinds.forEach((k, i) => {
        const a = (i / kinds.length) * Math.PI * 2 + 0.3;
        const r = r0 + ((i * 37) % 10) / 10 * (r1 - r0);
        g.spawnMob(k, me.x + Math.sin(a) * r, me.z - Math.cos(a) * r * 0.8 - 1.5);
      });
    }, [kinds, r0, r1]);
  // Умение героя в сторону ближайшей толпы
  const cast = (s, distMul = 1) =>
    p.evaluate(([s, distMul]) => {
      const A = window.__app;
      const g = A.conn.room.game;
      const me = g.players.get(A.st.myId);
      const mobs = [...g.mobs.values()].filter((m) => m.spawnT <= 0);
      let best = null;
      let bd = 1e9;
      for (const m of mobs) {
        const d = Math.hypot(m.x - me.x, m.z - me.z);
        if (d < bd) {
          bd = d;
          best = m;
        }
      }
      if (!best) return A.conn.send({ t: 'cast', s, dx: 0, dz: -1, d: 6 });
      const dx = best.x - me.x;
      const dz = best.z - me.z;
      const d = Math.hypot(dx, dz) || 1;
      A.conn.send({ t: 'cast', s, dx: dx / d, dz: dz / d, d: d * distMul });
    }, [s, distMul]);
  // Мобы живут дольше, чтобы попасть в кадр
  const toughen = (k) => p.evaluate((k) => {
    for (const m of window.__app.conn.room.game.mobs.values()) if (!['troll', 'dragon', 'spider', 'dawn', 'dusk'].includes(m.kind)) {
      m.maxHp *= k;
      m.hp = m.maxHp;
    }
  }, k);
  const clearMobs = () => p.evaluate(() => {
    const g = window.__app.conn.room.game;
    g.spawnQueue = [];
    for (const m of [...g.mobs.values()]) g.mobs.delete(m.id);
  });

  if (scene === 'island') {
    await wait(4000);
    await spawnAround(['orc', 'goblin', 'goblin', 'skeleton', 'orc', 'goblin', 'slime', 'goblin', 'orc', 'skeleton', 'goblin', 'slime'], 6, 9);
    await toughen(4);
    await wait(3500);
    await cast(1);
    await wait(700);
    await cast(0);
    await wait(300);
    await shot('island');
  } else if (scene === 'troll') {
    await p.evaluate(() => {
      const A = window.__app;
      const g = A.conn.room.game;
      const me = g.players.get(A.st.myId);
      // Оба брата — в кадре, по сторонам от героя; крона рощи призывателя их бы закрыла
      for (const q of g.players.values()) {
        if (q.cls === 'summoner') q.path = 'wildcaller';
        if (q !== me) q.cds[4] = 999;
      }
      for (const [i, dx] of [[0, 4.4], [1, -4.6]]) {
        const t = [...g.mobs.values()].filter((m) => m.kind === 'troll')[i] ?? g.spawnMob('troll', me.x + dx, me.z - 4.2) ?? [...g.mobs.values()].filter((m) => m.kind === 'troll')[i];
        t.x = me.x + dx;
        t.z = me.z - 4.2;
        t.spawnT = 0;
      }
      g.spawnQueue = g.spawnQueue.filter((q) => (q.kind ?? q) !== 'troll');
    });
    await spawnAround(['goblin', 'orc', 'goblin', 'slime', 'goblin', 'skeleton'], 7, 10);
    await toughen(3);
    await wait(4000);
    await cast(3);
    await wait(1200);
    await cast(2);
    await wait(600);
    await cast(0);
    await wait(200);
    await shot('troll');
  } else if (scene === 'spider' || scene === 'knights') {
    const kinds = scene === 'spider' ? ['spider'] : ['dawn', 'dusk'];
    // Очередь волны не ждём: босс выходит сразу, свита — вокруг
    await p.evaluate((ks) => {
      const A = window.__app;
      const g = A.conn.room.game;
      const me = g.players.get(A.st.myId);
      g.spawnQueue = g.spawnQueue.filter((k) => !ks.includes(k));
      ks.forEach((k, i) => {
        const b = [...g.mobs.values()].find((m) => m.kind === k) ?? g.spawnMob(k, me.x, me.z - 5);
        b.x = me.x + (ks.length > 1 ? (i ? 3.6 : -3) : 1);
        b.z = me.z - 5;
      });
    }, kinds);
    await wait(3500);
    // Камера успела сдвинуться к боссу — иначе он под табличкой волны
    await p.waitForFunction(() => window.__app.engine.bossCam > 0.9, null, { polling: 300, timeout: TMO });
    await cast(3);
    await wait(900);
    await cast(0);
    await wait(250);
    await shot(scene);
  } else if (scene === 'tavern') {
    await wait(1500);
    await clearMobs();
    // Сразу в таверну; часы стоят на обычных секундах, чтобы она не закрылась до снимка
    await p.evaluate(() => {
      const A = window.__app;
      const S = window.__shared;
      const g = A.conn.room.game;
      g.enterTavern();
      g.shop = S.generateShop(g.rng, 23, [...g.players.values()].map((q) => q.cls));
      g.players.get(A.st.myId).gold = 2600;
      g.dirty = true;
      setInterval(() => { if (g.phase === 'tavern') g.timer = 38; }, 20);
    });
    await wait(16000);
    // Наведение на товар — прогноз характеристик
    await p.hover('.items .item:nth-child(2)');
    await wait(1500);
    await shot('tavern');
  } else if (scene === 'perks') {
    // Окно выбора усиления: предложение и уже взятые карточки — заданные
    await wait(1500);
    await clearMobs();
    await p.waitForFunction(() => window.__app.conn.room.game.phase === 'perk', null, { polling: 300, timeout: TMO });
    await p.evaluate(() => {
      const A = window.__app;
      const g = A.conn.room.game;
      const me = g.players.get(A.st.myId);
      me.perks = { d_shot: 2, d_cluster: 1, d_twin: 1, g_guard: 1 };
      me.offer = ['d_twin', 'd_rocket', 'd_cluster'];
      me.picked = '';
      g.dirty = true;
      setInterval(() => { if (g.phase === 'perk') g.timer = 24; }, 20);
      // Напарники думают до снимка
      for (const q of g.players.values()) if (q.bot) q.ai.tavernT = 1e9;
    });
    await wait(3000);
    await shot('perks');
  } else if (scene === 'duel') {
    // Ждём свою дуэль; чужие заканчиваем быстрее
    await until(async () => {
      return p.evaluate(() => {
        const A = window.__app;
        const g = A.conn.room.game;
        const d = g.duels?.[g.duelIdx];
        const mine = d && d.includes(A.st.myId);
        if (g.phase === 'duel' && !mine) g.endDuel(d[0]);
        return g.phase === 'duel' && mine;
      });
    }, 120000);
    await wait(2500);
    console.log('дуэль', await p.evaluate(() => { const g = window.__app.conn.room.game; return g.duelIdx + ' ' + g.duels[g.duelIdx].join('-') + ' я ' + window.__app.st.myId; }));
    await p.evaluate(() => {
      const A = window.__app;
      const g = A.conn.room.game;
      const d = g.duels[g.duelIdx];
      const me = g.players.get(A.st.myId);
      const foe = g.players.get(d.find((id) => id !== A.st.myId));
      foe.x = me.x + 1.5;
      foe.z = me.z - 4.2;
      // Метеор мага упал бы прямо на героя и закрыл его
      foe.cds[3] = 99;
    });
    // Кадр снимается долго — оба бойца должны дожить до него
    await p.evaluate(() => setInterval(() => {
      const g = window.__app.conn.room.game;
      if (g.phase === 'duel') for (const q of g.players.values()) if (q.hp > 0) q.hp = Math.max(q.hp, q.stats.maxHp * 0.55);
    }, 20));
    const castFoe = (s) => p.evaluate((s) => {
      const A = window.__app;
      const g = A.conn.room.game;
      const d = g.duels[g.duelIdx];
      const me = g.players.get(A.st.myId);
      const foe = g.players.get(d.find((id) => id !== A.st.myId));
      const dx = foe.x - me.x;
      const dz = foe.z - me.z;
      const l = Math.hypot(dx, dz);
      A.conn.send({ t: 'cast', s, dx: dx / l, dz: dz / l, d: l });
    }, s);
    await castFoe(3);
    await wait(600);
    await castFoe(2);
    await wait(700);
    await castFoe(0);
    await wait(150);
    await shot('duel');
    console.log('после снимка', await p.evaluate(() => { const g = window.__app.conn.room.game; return g.phase + ' ' + g.duelIdx; }));
  } else if (scene === 'lair') {
    await wait(1500);
    // Своих мобов ставим раньше, чем убираем волну: на пустом поле игра засчитала бы победу
    const wave = await p.evaluate(() => [...window.__app.conn.room.game.mobs.keys()]);
    await spawnAround(['drake', 'spitter', 'ember', 'drake', 'drake', 'spitter', 'ember', 'drake', 'ember', 'spitter', 'drake'], 7, 10);
    await p.evaluate((ids) => {
      const g = window.__app.conn.room.game;
      g.spawnQueue = [];
      for (const id of ids) g.mobs.delete(id);
    }, wave);
    await toughen(3);
    await wait(4000);
    await cast(1, 1);
    await wait(700);
    await cast(2, 0.5);
    await wait(900);
    await cast(0);
    await wait(250);
    await shot('lair');
  } else if (scene === 'dragon' || scene === 'dragon2') {
    await until(async () => p.evaluate(() => [...window.__app.conn.room.game.mobs.values()].some((m) => m.kind === 'dragon' && m.spawnT <= 0)), 40000);
    await p.evaluate((breath) => {
      const A = window.__app;
      const g = A.conn.room.game;
      const me = g.players.get(A.st.myId);
      const d = [...g.mobs.values()].find((m) => m.kind === 'dragon');
      // Герои — перед мордой дракона, дракон смотрит на них
      d.x = me.x + 0.5;
      d.z = me.z - 6.2;
      d.rot = Math.atan2(me.x - d.x, me.z - d.z);
      d.dcd = { breath: 99, lob: 99, sweep: 99, roar: 99, step: 9 };
      d.skill = null;
      d.windup = -1;
      d.hp = d.maxHp * (breath ? 0.72 : 0.38);
      let i = 0;
      for (const q of g.players.values()) {
        if (q.id === me.id) continue;
        q.x = me.x + (i ? 3.4 : -3.4);
        q.z = me.z + (i ? 0.6 : -0.4);
        i++;
      }
    }, scene === 'dragon');
    if (scene === 'dragon2') {
      await spawnAround(['drake', 'ember', 'drake', 'spitter'], 7, 9);
      await toughen(3);
    }
    await wait(1500);
    // Дракон замирает на месте и начинает умение
    await p.evaluate((breath) => {
      const A = window.__app;
      const g = A.conn.room.game;
      const me = g.players.get(A.st.myId);
      const d = [...g.mobs.values()].find((m) => m.kind === 'dragon');
      d.x = me.x + 0.5;
      d.z = me.z - 6.2;
      d.rot = Math.atan2(me.x - d.x, me.z - d.z);
      d.skill = null;
      d.windup = -1;
      d.dcd = breath ? { breath: 0, lob: 99, sweep: 99, roar: 99, step: 9 } : { breath: 99, lob: 0, sweep: 99, roar: 99, step: 9 };
    }, scene === 'dragon');
    if (scene === 'dragon2') {
      await wait(500);
      await cast(1, 0.9);
    }
    await wait(scene === 'dragon' ? 1600 : 1000);
    await cast(0);
    await wait(150);
    await shot(scene);
  }
  if (errs.length) console.log('ошибки:', errs);
  await browser.close();
})();
