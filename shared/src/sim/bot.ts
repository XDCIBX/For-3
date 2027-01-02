import { CLASSES } from '../data/classes';
import { BUILDINGS, BUILDING_DEFS, upgradeCost, type BuildingId } from '../data/town';
import type { Game, Player, Target } from './game';
import { isCombatPhase } from './game';
import { PLAYER_RADIUS, REVIVE_R } from '../constants';
import { PATHS, PERK_BY_ID } from '../data/perks';
import { has, isRoad, onRoad } from './perks';
import { wounded } from './alchemist';
import { behind } from './umbra';
import { navigate, newNav } from '../path';
import { pickPurchase } from './botShop';
import { siegePlan, type SiegePlan } from './siegeBot';

/** Порядок домов для ботов при равной цене. */
const TOWN_PRIORITY: BuildingId[] = ['forge', 'armory', 'temple', 'bank', 'shrine'];
/** Какую долю золота бот готов отдать за один дом. */
const TOWN_SHARE = 0.5;

/** Бот упёрся по дороге к цели — ведём его по найденному пути (проверяется каждый тик). */
function followPath(g: Game, p: Player, dt: number) {
  const goal = p.ai.goal;
  if (!goal) return;
  const w = navigate((p.ai.nav ??= newNav()), p.x, p.z, PLAYER_RADIUS, g.effectiveSpeed(p), goal.x, goal.z, g.obstacles, g.bound, dt);
  if (!w) return;
  const dx = w.x - p.x;
  const dz = w.z - p.z;
  const d = Math.hypot(dx, dz) || 1;
  p.input = { mx: dx / d, mz: dz / d };
}

/** Кого поднимать: ближайший павший, если к нему не идёт другой бот поближе и вокруг не толпа. */
function rescue(g: Game, p: Player): Player | null {
  let best: Player | null = null;
  let bd = g.phase === 'world' ? 30 : 60;
  const dist = (a: Player, b: Player) => Math.hypot(a.x - b.x, a.z - b.z);
  for (const q of g.players.values()) {
    if (q.alive || (!q.bot && !q.connected)) continue;
    const d = dist(p, q);
    // Ближе стоит другой бот — это его дело
    if ([...g.players.values()].some((o) => o !== p && o.bot && o.alive && dist(o, q) < d)) continue;
    if (d < bd) {
      bd = d;
      best = q;
    }
  }
  if (!best) return null;
  const q = best;
  const hot = g.targetsFor(p).filter((t) => Math.hypot(t.x - q.x, t.z - q.z) - t.rad < 4).length;
  return hot <= (p.hp > p.stats.maxHp * 0.5 ? 6 : 2) || q.rv > 0.4 ? q : null;
}

/** Полёт умений для упреждения: скорость снаряда (0 — падает на место) и задержка до удара, с. */
const FLIGHT: Record<string, [number, number]> = {
  'mage:0': [18, 0], 'mage:1': [14, 0], 'mage:3': [0, 0.7],
  'archer:0': [27, 0], 'archer:1': [25, 0], 'archer:3': [0, 0.5],
  'hunter:2': [20, 0], 'summoner:0': [17, 0], 'summoner:3': [0, 0.3],
  'dwarf:0': [24, 0], 'dwarf:1': [0, 0.8],
  'trader:1': [21, 0], 'trader:3': [0, 0.75],
  'alchemist:0': [17, 0], 'alchemist:1': [0, 0.45], 'alchemist:2': [0, 0.45],
  catalyst: [0, 0.7], paladin: [0, 0.8], frost: [0, 0.8], pyro: [14, 0], hawkeye: [62, 0.6], tempest: [0, 0.8], voidlord: [0, 0.6],
  wildcaller: [15, 0.1], grove: [0, 0.5], gunner: [0, 0.9], mountain: [0, 0.5], magnate: [12, 0.1], fairmaster: [0, 0.6], midnight: [0, 0.7], puppeteer: [0, 0.8],
};

/** Чужие удары по земле, из которых соперник в дуэли старается выйти: сперва те, что вот-вот ударят. */
const DODGE: Record<string, number> = {
  meteor: 1.7, weight: 1.7, weightlet: 1.3, bomb: 1.7, judge: 1.7, rocketfall: 1.3, lavaball: 1.3, minimeteor: 1.3,
  boulder: 1.6, rain: 1.1, blizzard: 1.1, storm: 1.1, rift: 1.2, grove: 1, holy: 0.7, lava: 0.9, burn: 0.9, duskfire: 0.9, firepath: 0.9, midnight: 1.1, nightcat: 1.5, gift: 1.3, smoke: 0.5,
  phial: 1.5, vitriol: 1.5, acid: 1, spring: 0.9, reaction: 1.3,
};
function dodge(g: Game, p: Player, melee: boolean): { x: number; z: number } {
  const out = { x: 0, z: 0 };
  for (const zn of g.zones.values()) {
    const w = DODGE[zn.kind];
    // Замечает не каждый: примерно два из трёх
    if (!w || zn.owner === p.id || (zn.id * 7919) % 3 === 0) continue;
    let ex = p.x - zn.x;
    let ez = p.z - zn.z;
    if (isRoad(zn.kind)) {
      // Дорога огня: в сторону от неё, а не от её начала
      const q = onRoad(zn, p.x, p.z);
      if (!q) continue;
      ex = p.x - q.x;
      ez = p.z - q.z;
    }
    const d = Math.hypot(ex, ez) || 0.01;
    if (d > zn.r + PLAYER_RADIUS + 0.4) continue;
    const k = melee && w < 1.3 ? w * 0.6 : w;
    out.x += (ex / d) * k;
    out.z += (ez / d) * k;
  }
  return out;
}

/** Ход героя-бота в осаде: к своему месту, на месте — бой, не покидая его; из-под камней и умений — в сторону. */
function siegeMove(g: Game, p: Player, plan: SiegePlan, target: Target | null, melee: boolean, desired: number, dt: number) {
  const gx = plan.x - p.x;
  const gz = plan.z - p.z;
  const gd = Math.hypot(gx, gz) || 0.01;
  let mx = 0;
  let mz = 0;
  let goal = { x: plan.x, z: plan.z };
  let go = gd > plan.hold;
  if (target && melee && plan.chase) {
    const d = Math.hypot(target.x - p.x, target.z - p.z) - target.rad;
    go = d > 0.9;
    goal = { x: target.x, z: target.z };
  }
  if (go) {
    const d = Math.hypot(goal.x - p.x, goal.z - p.z) || 0.01;
    mx = (goal.x - p.x) / d;
    mz = (goal.z - p.z) / d;
  } else if (!melee && target) {
    // Стрелок кружит на своём месте и отступает от тех, кто подошёл вплотную, но с места не сходит
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const d = Math.hypot(dx, dz) || 0.01;
    mx = (-dz / d) * p.ai.strafe * 0.6 + (gx / gd) * (gd / Math.max(0.5, plan.hold));
    mz = (dx / d) * p.ai.strafe * 0.6 + (gz / gd) * (gd / Math.max(0.5, plan.hold));
    if (d < desired - 3) {
      mx -= (dx / d) * 0.7;
      mz -= (dz / d) * 0.7;
    }
    if (Math.random() < 0.04) p.ai.strafe *= -1;
  }
  const e = dodge(g, p, melee);
  mx += e.x;
  mz += e.z;
  const l = Math.hypot(mx, mz);
  p.input = l > 0.05 ? { mx: mx / Math.max(1, l), mz: mz / Math.max(1, l) } : { mx: 0, mz: 0 };
  p.ai.goal = go && !e.x && !e.z ? goal : null;
  if (p.ai.goal) followPath(g, p, dt);
}

/** Соперник в дуэли исчез в дыму: бот бьёт и идёт туда, где видел его в последний раз. */
function lastSeen(g: Game, p: Player): Target | null {
  if (g.phase !== 'duel' || !p.ai.seen) return null;
  const t = g.targetsFor(p).find((q) => q.kind === 'p');
  return t && t.kind === 'p' && t.p.veilT > 0 ? { ...t, x: p.ai.seen.x, z: p.ai.seen.z } : null;
}

/** Простой ИИ для ботов — заполняют пустые места в команде. */
export function updateBot(g: Game, p: Player, dt: number) {
  if (g.phase === 'lobby') {
    p.ready = true;
    return;
  }
  if (g.phase === 'perk') {
    p.ai.tavernT -= dt;
    if (p.ai.tavernT > 0 || p.picked || !p.offer.length) return;
    // Чаще усиливает начатое, но не всегда — отряды выходят разными
    const w = p.offer.map((id) => (PERK_BY_ID[id]?.cls ? 1 : 0.7) * (p.perks[id] ? 1.6 : 1) * (0.5 + Math.random()));
    g.takePerk(p, p.offer[w.indexOf(Math.max(...w))]);
    return;
  }
  if (g.phase === 'tavern' || g.phase === 'siege_shop') {
    if (g.phase === 'siege_shop' && !g.atMerchant(p)) return;
    p.ai.tavernT -= dt;
    if (p.ai.tavernT > 0 || p.ready) return;
    // Самое нужное своему классу и сейчас — по одной вещи, с раздумьем
    const it = pickPurchase(g, p);
    if (it) {
      g.buy(p, it.id);
      p.ai.tavernT = 1 + Math.random() * 2;
    } else p.ready = true;
    return;
  }
  if (g.phase === 'siege_prep') {
    p.ai.tavernT -= dt;
    if (p.ai.tavernT > 0 || p.ready) return;
    // Цель — город с самыми слабыми укреплениями
    if (!g.siegeTargets.has(p.id)) {
      const others = g.active().filter((q) => q.id !== p.id);
      const fort = (q: typeof p) => q.town.walls * 2 + q.town.towers + q.town.trebuchet;
      others.sort((a, b) => fort(a) - fort(b) + (Math.random() - 0.5));
      if (others[0]) g.handle(p.id, { t: 'target', id: others[0].id });
    }
    // Последнее золото — на армию и укрепления, всегда в самое дешёвое
    let best: BuildingId | null = null;
    let bestCost = Infinity;
    for (const b of BUILDINGS) {
      if (BUILDING_DEFS[b].group === 'house') continue;
      const c = upgradeCost(b, p.town[b]);
      if (c !== null && c < bestCost) {
        best = b;
        bestCost = c;
      }
    }
    if (best && bestCost <= p.gold) {
      g.upgrade(p, best);
      p.ai.tavernT = 0.4 + Math.random() * 0.6;
    } else p.ready = true;
    return;
  }
  if (g.phase === 'town') {
    p.ai.tavernT -= dt;
    if (p.ai.tavernT > 0 || p.ready) return;
    // Улучшаем самый дешёвый полезный дом, пока он стоит не больше половины золота — остальное на вещи.
    // Укрепления боты не строят: пока они ни на что не влияют.
    let best: BuildingId | null = null;
    let bestCost = Infinity;
    for (const b of TOWN_PRIORITY) {
      const c = upgradeCost(b, p.town[b]);
      if (c !== null && c < bestCost) {
        best = b;
        bestCost = c;
      }
    }
    if (best && bestCost <= p.gold * TOWN_SHARE) {
      g.upgrade(p, best);
      p.ai.tavernT = 0.8 + Math.random() * 1.5;
    } else p.ready = true;
    return;
  }
  // Насколько туго пришлось в этой волне — в таверне бот решит, чего ему не хватает
  if (g.phase === 'battle') p.ai.low = Math.min(p.ai.low ?? 1, p.alive ? p.hp / p.stats.maxHp : 0);
  if (!p.alive || p.spectator) {
    p.input = { mx: 0, mz: 0 };
    return;
  }
  p.ai.think -= dt;
  if (p.ai.think > 0) {
    followPath(g, p, dt);
    return;
  }
  p.ai.goal = null;
  p.ai.think = 0.12 + Math.random() * 0.08;

  if (!isCombatPhase(g.phase)) {
    // Возвращаемся к лагерю
    const d = Math.hypot(p.x, p.z);
    p.input = d > 4 ? { mx: -p.x / d, mz: -p.z / d } : { mx: 0, mz: 0 };
    return;
  }

  const melee = p.cls === 'warrior' || p.cls === 'hunter' || p.cls === 'werewolf' || p.cls === 'trader' || p.cls === 'umbra';
  const desired = melee ? 1.4 : p.cls === 'dwarf' ? 5 : p.cls === 'mage' || p.cls === 'summoner' || p.cls === 'alchemist' ? 7.5 : 9;
  // Осада: своя тактика — цель и место в бою выбирает она
  const plan = g.phase === 'siege' ? siegePlan(g, p, melee, desired + 2) : null;
  // В открытом мире мобы в лагерях по всей карте — ищем дальше
  const target = plan ? plan.target : (g.nearestTarget(p, g.phase === 'world' ? 250 : 60) ?? lastSeen(g, p));
  if (g.phase === 'duel' && target?.kind === 'p' && target.p.veilT <= 0) p.ai.seen = { x: target.x, z: target.z };
  // Павший товарищ: идём поднимать, если рядом не слишком жарко (или спасать больше некому)
  const fallen = g.phase === 'battle' || g.phase === 'world' ? rescue(g, p) : null;
  if (fallen) {
    const fx = fallen.x - p.x;
    const fz = fallen.z - p.z;
    const d = Math.hypot(fx, fz) || 0.01;
    if (d > REVIVE_R * 0.7) {
      p.input = { mx: fx / d, mz: fz / d };
      p.ai.goal = { x: fallen.x, z: fallen.z };
      followPath(g, p, dt);
      if (d > 5) return;
    } else p.input = { mx: 0, mz: 0 };
  }
  if (plan && !target) {
    siegeMove(g, p, plan, null, melee, desired, dt);
    return;
  }
  if (!target) {
    if (fallen) return;
    const d = Math.hypot(p.x, p.z);
    p.input = d > 5 ? { mx: -p.x / d, mz: -p.z / d } : { mx: 0, mz: 0 };
    return;
  }
  const dx = target.x - p.x;
  const dz = target.z - p.z;
  const dist = Math.hypot(dx, dz) || 0.01;
  const nx = dx / dist;
  const nz = dz / dist;

  // Опасность рядом: сколько врагов близко
  const all = g.targetsFor(p);
  const near = (r: number) => all.filter((t) => Math.hypot(t.x - p.x, t.z - p.z) - t.rad < r).length;

  if (plan) siegeMove(g, p, plan, target, melee, desired, dt);
  else {
    let mx = 0;
    let mz = 0;
    if (p.cls === 'umbra' && dist < 4.5 && !behind(p, target)) {
      // Тень заходит за спину: по дуге вокруг врага, а не сквозь него
      const rot = target.kind === 'm' ? target.m.rot : target.kind === 'p' ? target.p.rot : target.n.rot;
      const side = Math.sin(rot) * (p.z - target.z) - Math.cos(rot) * (p.x - target.x) >= 0 ? 1 : -1;
      mx = nz * side + nx * (dist - target.rad > 1.5 ? 0.7 : -0.1);
      mz = -nx * side + nz * (dist - target.rad > 1.5 ? 0.7 : -0.1);
    } else if (dist > desired + 1) {
      mx = nx;
      mz = nz;
    } else if (dist < desired - 2 && !melee) {
      mx = -nx;
      mz = -nz;
    }
    if (!melee && dist < desired + 1.5) {
      // кружим вокруг цели
      mx += -nz * p.ai.strafe * 0.7;
      mz += nx * p.ai.strafe * 0.7;
      if (Math.random() < 0.03) p.ai.strafe *= -1;
    }
    // Лекарь держится своих: дальше восьми шагов от самого раненого (или ближайшего) товарища не уходит
    if (p.cls === 'alchemist' && (g.phase === 'battle' || g.phase === 'world')) {
      const q = wounded(g, p, 40, 0.9) ?? wounded(g, p, 40, 2);
      const d = q ? Math.hypot(q.x - p.x, q.z - p.z) : 0;
      if (q && d > 8) {
        mx += ((q.x - p.x) / d) * 1.3;
        mz += ((q.z - p.z) / d) * 1.3;
      }
    }
    // Не уходим к краю острова
    const dc = Math.hypot(p.x, p.z);
    if (dc > g.bound - 4) {
      mx -= (p.x / dc) * 1.2;
      mz -= (p.z / dc) * 1.2;
    }
    // Уклонение от вражеских зон: удар босса, огненные шары и горящая земля, дыхание дракона
    for (const zn of g.zones.values()) {
      if (zn.owner !== null || zn.kind === 'grave' || zn.kind === 'web' || zn.kind === 'rime') continue;
      const ex = p.x - zn.x;
      const ez = p.z - zn.z;
      const d = Math.hypot(ex, ez) || 0.01;
      if (zn.kind === 'lane') {
        // Полоса рывка рыцаря Зари: в сторону от неё
        const ax = Math.sin(zn.a ?? 0);
        const az = Math.cos(zn.a ?? 0);
        const along = ex * ax + ez * az;
        const lat = ex * az - ez * ax;
        if (along < -1 || along > zn.r + 1 || Math.abs(lat) > (zn.arc ?? 1) + 0.9) continue;
        const side = lat >= 0 ? 1 : -1;
        mx += az * side * 2.4;
        mz -= ax * side * 2.4;
      } else if (zn.kind === 'breath') {
        if (d > zn.r + 1) continue;
        let da = Math.atan2(ex, ez) - (zn.a ?? 0);
        da = Math.atan2(Math.sin(da), Math.cos(da));
        if (Math.abs(da) > (zn.arc ?? 0.6) + 0.45) continue;
        const a = (zn.a ?? 0) + (da >= 0 ? 1 : -1) * (Math.PI / 2);
        mx += Math.sin(a) * 2.4;
        mz += Math.cos(a) * 2.4;
      } else if (d < zn.r + 1.1) {
        mx += (ex / d) * 2.2;
        mz += (ez / d) * 2.2;
      }
    }
    if (g.phase === 'duel') {
      const e = dodge(g, p, melee);
      mx += e.x;
      mz += e.z;
    }
    // Рядом с павшим не уходим — только уклоняемся от ударов по земле
    if (fallen && Math.hypot(mx, mz) < 2) {
      const fx = fallen.x - p.x;
      const fz = fallen.z - p.z;
      const d = Math.hypot(fx, fz);
      mx = d > REVIVE_R * 0.7 ? fx / d : 0;
      mz = d > REVIVE_R * 0.7 ? fz / d : 0;
    }
    const l = Math.hypot(mx, mz);
    p.input = l > 0.05 ? { mx: mx / Math.max(1, l), mz: mz / Math.max(1, l) } : { mx: 0, mz: 0 };
    // Идём к цели, а не уклоняемся: упёрлись в камень или стену — обойдём
    if (!fallen && l > 0.05 && dist > desired + 1 && mx * nx + mz * nz > 0.8) p.ai.goal = { x: target.x, z: target.z };
    followPath(g, p, dt);
  }

  const aim = (spread = 0.12) => {
    const a = Math.atan2(nx, nz) + (Math.random() - 0.5) * spread;
    return { dx: Math.sin(a), dz: Math.cos(a) };
  };
  const sk = CLASSES[p.cls].skills;
  const ready = (i: number) => p.cds[i] <= 0;
  // Против героя — с упреждением: стреляет и бросает туда, куда он бежит (но не безошибочно)
  const foe = target.kind === 'p' && g.phase === 'duel' ? target.p : null;
  const cast = (i: number, a = aim(), d = dist) => {
    const [speed, delay] = (foe && FLIGHT[i === 4 ? p.path! : `${p.cls}:${i}`]) || [0, 0];
    if (foe && (speed || delay)) {
      const v = foe.dash ? 0 : g.effectiveSpeed(foe);
      const t = (delay + (speed ? dist / speed : 0)) * (0.35 + Math.random() * 0.75);
      const ex = dx + foe.input.mx * v * t;
      const ez = dz + foe.input.mz * v * t;
      const l = Math.hypot(ex, ez) || 0.01;
      const off = Math.atan2(a.dx, a.dz) - Math.atan2(nx, nz);
      const b = Math.atan2(ex, ez) + off;
      return g.castSkill(p, i, Math.sin(b), Math.cos(b), l);
    }
    g.castSkill(p, i, a.dx, a.dz, d);
  };

  // Лекарь: сначала — кому плохо, потом — бой
  if (p.cls === 'alchemist') {
    const mine = p.hp / p.stats.maxHp;
    const q = wounded(g, p, sk[1].range + 1, 0.999);
    const worst = Math.min(mine, q ? q.hp / q.stats.maxHp : 1);
    const R = sk[3].radius!;
    if (ready(3)) {
      const close = [...g.players.values()].filter((o) => !o.spectator && (o === p || (!foe && g.phase !== 'siege' && (o.bot || o.connected) && Math.hypot(o.x - p.x, o.z - p.z) < R)));
      const weak = close.filter((o) => o.hp < o.stats.maxHp * 0.5).length;
      if ((g.phase !== 'duel' && close.some((o) => !o.alive)) || weak >= 2 || close.some((o) => o.hp < o.stats.maxHp * (close.length > 1 ? 0.32 : 0.5))) return cast(3);
    }
    if (p.path === 'lifespring' && ready(4) && worst < 0.5) return g.castSkill(p, 4, 0, 0, 0);
    if (ready(1)) {
      if (foe) {
        if (dist < sk[1].range && mine < 0.9) return cast(1, aim(0.05), dist);
      } else if (worst < 0.78) return g.castSkill(p, 1, 0, 0, 0);
    }
  }

  // Умение пути — по толпе, боссу или сопернику
  if (p.path && p.path !== 'lifespring' && ready(4)) {
    const ps = PATHS[p.path].skill;
    const R = ps.radius && ps.aim !== 'dir' ? ps.radius : 5;
    const big = target.kind === 'p' || (target.kind === 'm' && target.m.hp > p.stats.skillPower * 12);
    const reach = ps.aim === 'self' ? R : ps.range;
    const crowd = ps.aim === 'self' ? near(R) : all.filter((t) => Math.hypot(t.x - target.x, t.z - target.z) < R).length;
    if (dist - target.rad < reach && (big || crowd >= 4)) return cast(4, aim(0.04), dist);
  }

  // Карточки меняют привычки: рывком и кувырком бот бьёт, а не только сближается или убегает
  const press = (...ids: string[]) => p.habits || ids.some((id) => has(p, id));
  switch (p.cls) {
    case 'warrior':
      if (ready(3) && (near(8) >= 4 || (target.kind === 'p' && dist < 6))) cast(3);
      else if (ready(2) && (near(3.2) >= 2 || (target.kind === 'p' && dist < 3))) cast(2);
      else if (ready(1) && ((dist > 3 && dist < 7.5) || (press('w_crush', 'w_rush') && near(3) >= 2))) cast(1);
      else if (ready(0) && dist - target.rad < sk[0].range) cast(0);
      break;
    case 'mage':
      if (ready(2) && (near(4.5) >= 2 || (target.kind === 'p' && dist < 4.5))) cast(2);
      else if (ready(3) && dist < sk[3].range && (near(10) >= 3 || target.kind === 'p')) cast(3, aim(0.05), dist);
      else if (ready(1) && dist < sk[1].range) cast(1);
      else if (ready(0) && dist < sk[0].range) cast(0);
      break;
    case 'archer':
      if (ready(2) && near(press('a_trap') ? 4.5 : press('a_volley') ? 9 : 2.6) >= 1) {
        const a = Math.atan2(-nx, -nz) + (Math.random() - 0.5) * 1.2;
        cast(2, { dx: Math.sin(a), dz: Math.cos(a) });
      } else if (ready(3) && dist < sk[3].range && (near(12) >= 3 || target.kind === 'p')) cast(3, aim(0.05), dist);
      else if (ready(1) && dist < sk[1].range) cast(1);
      else if (ready(0) && dist < sk[0].range) cast(0);
      break;
    case 'hunter':
      if (ready(3) && (near(5) >= 3 || target.kind === 'p')) cast(3);
      else if (ready(1) && ((dist > 3 && dist < 7) || (press('h_echo', 'h_trail') && near(2.8) >= (target.kind === 'p' ? 1 : 2)))) cast(1);
      else if (ready(2) && dist < sk[2].range) cast(2);
      else if (ready(0) && dist - target.rad < sk[0].range) cast(0);
      break;
    case 'werewolf':
      if (ready(3) && (near(5) >= 3 || target.kind === 'p')) cast(3);
      else if (ready(2) && (near(6) >= 3 || (target.kind === 'p' && dist < 5))) cast(2);
      else if (ready(1) && dist < sk[1].range && (dist > 3 || (press('b_crater', 'b_leap') && near(3) >= 2))) cast(1, aim(0.05), dist);
      else if (ready(0) && dist - target.rad < sk[0].range) cast(0);
      break;
    case 'dwarf': {
      const turret = [...g.minions.values()].some((n) => n.owner === p.id && n.kind === 'turret');
      if (ready(3) && (near(press('d_spikes') ? 7.5 : 5) >= 3 || (target.kind === 'p' && dist < (press('d_spikes') ? 7 : 4.5)))) cast(3);
      else if (ready(2) && !turret && dist < 12) cast(2, aim(0.05), Math.min(dist, 4));
      else if (ready(1) && dist < sk[1].range && (near(9) >= 2 || target.kind === 'p')) cast(1, aim(0.05), dist);
      else if (ready(0) && dist < sk[0].range) cast(0);
      break;
    }
    case 'trader': {
      const chest = [...g.minions.values()].some((n) => n.owner === p.id && n.kind === 'chest');
      const foeNear = target.kind === 'p';
      if (ready(3) && dist < sk[3].range && (near(8) >= 3 || foeNear)) cast(3, aim(0.05), dist);
      else if (ready(2) && !chest && dist < 8 && (near(8) >= 3 || (foeNear && dist < 5))) cast(2, aim(0.05), Math.min(dist, 5));
      else if (ready(1) && ((dist > 3 && dist < 7) || (press('t_barrel', 't_pie') && near(3) >= (foeNear ? 1 : 2)) || near(3) >= 4)) cast(1);
      else if (ready(0) && dist - target.rad < sk[0].range) cast(0);
      break;
    }
    case 'alchemist': {
      const crowd = all.filter((t) => Math.hypot(t.x - target.x, t.z - target.z) < sk[2].radius! + 0.5).length;
      const big = target.kind === 'p' || (target.kind === 'm' && target.m.hp > p.stats.skillPower * 8);
      if (ready(3) && press('e_steam') && near(6) >= 4) cast(3);
      else if (ready(2) && dist < sk[2].range && (big || crowd >= 2)) cast(2, aim(0.04), dist);
      else if (ready(1) && dist < sk[1].range && (target.kind === 'p' || crowd >= 4)) cast(1, aim(0.04), dist);
      else if (ready(0) && dist < sk[0].range) cast(0);
      break;
    }
    case 'umbra': {
      const foeNear = target.kind === 'p';
      const weak = p.hp < p.stats.maxHp * 0.45;
      const hidden = p.veilT > 0;
      if (ready(2) && !hidden && (near(3.6) >= 3 || (weak && near(4) >= 1) || (foeNear && dist < 3.8))) cast(2);
      else if (ready(3) && !hidden && (near(6) >= 3 || (foeNear && dist < 5.5))) cast(3);
      else if (ready(1) && dist < sk[1].range && (dist > 2.8 || hidden || !behind(p, target) || press('u_gift', 'u_cross'))) cast(1, aim(0.03), dist);
      else if (ready(0) && dist - target.rad < sk[0].range) cast(0);
      break;
    }
    case 'summoner': {
      const mine = [...g.minions.values()].filter((n) => n.owner === p.id);
      if (ready(1) && (press('s_burst') || !mine.some((n) => n.kind === 'wolf'))) cast(1);
      else if (ready(2) && !mine.some((n) => n.kind === 'golem') && (near(10) >= 2 || target.kind === 'p')) cast(2);
      else if (ready(3) && dist < sk[3].range && (near(9) >= 2 || target.kind === 'p')) cast(3, aim(0.05), dist);
      else if (ready(0) && dist < sk[0].range) cast(0);
      break;
    }
  }
}
