import { PLAYER_RADIUS } from '../constants';
import type { MobKind } from '../types';
import { resolveCollision } from '../world';
import type { Game, Mob, Victim, Zone } from './game';
import { isRoad, offRoad } from './perks';

/**
 * Боссы острова со своими правилами:
 *  - паучиха-матка (4-я волна): вяжет паутиной (её сжигает огонь), прыгает с неба и откладывает кладки — их надо
 *    разбить, пока не вылупились;
 *  - некромант (9-я): поднимает павших врагов; ритуал сбивает оглушение, заморозка или сильный урон;
 *  - рыцари-близнецы (14-я): павшего поднимает брат — добивать надо обоих.
 * Дракон и тролль — в game.ts.
 */

const r2 = (v: number) => Math.round(v * 100) / 100;

export const BOSS_KINDS: readonly MobKind[] = ['spider', 'necro', 'dawn', 'dusk'];
export const isActor = (k: MobKind) => k === 'spider' || k === 'necro' || k === 'dawn' || k === 'dusk';

/** Длительности (с), радиусы и множители урона от базового урона босса. */
export const BOSS = {
  web: { windup: 0.75, flight: 0.8, r: 2.1, dmg: 0.5, dur: 9, slow: 0.55, end: 1.1, cd: 7 },
  eggs: { windup: 1.1, end: 1.6, hatch: 6.5, cd: 14 },
  leap: { climb: 0.9, hang: 1.5, fall: 0.35, end: 3.3, r: 3.6, dmg: 1.5, cd: 12 },
  raise: { dur: 2.6, end: 3.0, r: 18, cd: 13, brk: 0.07 },
  skulls: { windup: 0.7, end: 1.2, dmg: 0.75, cd: 7.5 },
  bones: { windup: 0.6, end: 1.1, delay: 1.0, r: 2.1, dmg: 1.25, cd: 9 },
  blink: { windup: 0.35, end: 0.75, cd: 7 },
  charge: { windup: 0.85, speed: 25, len: 12, w: 1.5, dmg: 1.4, cd: 8.5 },
  waves: { windup: 0.7, end: 1.5, dmg: 0.85, cd: 7 },
  vault: { windup: 0.55, air: 0.75, end: 1.75, r: 3.4, dmg: 1.35, cd: 12 },
  down: 10,
};

type Act = NonNullable<Mob['act']>;

const alive = (g: Game) => [...g.players.values()].filter((p) => p.alive && !p.spectator && (p.connected || p.bot));

/** Начать умение: следующее — не раньше cd. */
function start(g: Game, m: Mob, k: string, cd: number, extra: Partial<Act> = {}): true {
  m.act = { k, t: 0, x: m.x, z: m.z, tx: m.x, tz: m.z, n: 0, ...extra };
  m.bcd[k] = cd;
  m.windup = -1;
  g.events.push({ e: 'matk', id: m.id });
  return true;
}

function ahead(g: Game, p: { x: number; z: number; input: { mx: number; mz: number } }, spd: number, t: number) {
  const pos = { x: p.x + p.input.mx * spd * t, z: p.z + p.input.mz * spd * t };
  resolveCollision(pos, 0.5, [], g.bound - 1);
  return pos;
}

/** Удар по земле: всем вокруг. */
function pound(g: Game, x: number, z: number, r: number, dmg: number, stun: number, k: string, id: number) {
  for (const p of alive(g)) {
    if (Math.hypot(p.x - x, p.z - z) < r + PLAYER_RADIUS) {
      if (g.damagePlayer(p, dmg * g.rng.range(0.9, 1.1), false, null)) p.stunT = Math.max(p.stunT, stun);
    }
  }
  for (const n of [...g.minions.values()]) if (n.kind !== 'totem' && Math.hypot(n.x - x, n.z - z) < r + n.radius) g.damageMinion(n, dmg, false);
  g.events.push({ e: 'fx', k, x: r2(x), z: r2(z), r, id });
}

/** Ход босса. true — занят умением (не ходит и не бьёт). */
export function updateBoss(g: Game, m: Mob, dt: number, tgt: Victim | null): boolean {
  for (const k in m.bcd) m.bcd[k] -= dt;
  if (m.downT > 0) return true;
  const rage = m.hp < m.maxHp * 0.45;
  if (m.act) {
    m.act.t += dt;
    const busy = m.kind === 'spider' ? spiderAct(g, m, m.act, dt, tgt, rage) : m.kind === 'necro' ? necroAct(g, m, m.act, dt, tgt, rage) : twinAct(g, m, m.act, dt, rage);
    if (!busy) m.act = null;
    return true;
  }
  if (!tgt || m.windup >= 0) return false;
  const d = Math.hypot(tgt.x - m.x, tgt.z - m.z);
  const q = rage ? 0.72 : 1;
  const face = () => (m.rot = Math.atan2(tgt.x - m.x, tgt.z - m.z));
  if (m.kind === 'spider') {
    if (m.bcd.eggs <= 0 && [...g.mobs.values()].filter((x) => x.kind === 'egg' || x.kind === 'spiderling').length < 8) return start(g, m, 'eggs', BOSS.eggs.cd * q);
    if (m.bcd.leap <= 0 && (d > 5 || rage || m.bcd.leap < -3)) return start(g, m, 'leap', BOSS.leap.cd * q);
    if (m.bcd.web <= 0 && d < 15) {
      face();
      return start(g, m, 'web', BOSS.web.cd * q);
    }
  } else if (m.kind === 'necro') {
    if (m.bcd.blink <= 0 && d < 3.4) return start(g, m, 'blink', BOSS.blink.cd * q);
    if (m.bcd.raise <= 0) return start(g, m, 'raise', BOSS.raise.cd * q, { n: m.hp });
    if (m.bcd.bones <= 0 && d < 16) {
      face();
      return start(g, m, 'bones', BOSS.bones.cd * q);
    }
    if (m.bcd.skulls <= 0 && d < 15) {
      face();
      return start(g, m, 'skulls', BOSS.skulls.cd * q);
    }
  } else {
    if (m.bcd.vault <= 0 && d < 15) {
      // Прыгают разом: второй подхватывает, если свободен
      const b = brother(g, m);
      const go = (x: Mob, v: { x: number; z: number }) => {
        x.rot = Math.atan2(v.x - x.x, v.z - x.z);
        start(g, x, 'vault', BOSS.vault.cd * q, { tx: v.x, tz: v.z });
        g.addZone('leapfall', null, v.x, v.z, BOSS.vault.r, 0, BOSS.vault.windup + BOSS.vault.air, 0);
      };
      const at = tgt.p ? ahead(g, tgt.p, g.effectiveSpeed(tgt.p), 0.5) : { x: tgt.x, z: tgt.z };
      go(m, at);
      if (b && !b.act && b.downT <= 0 && b.stunT <= 0 && b.frozenT <= 0 && b.spawnT <= 0) {
        const others = alive(g).filter((p) => p.id !== tgt.id);
        const o = others.length ? others[g.rng.int(0, others.length - 1)] : null;
        const a = g.rng.range(0, Math.PI * 2);
        const v = o ? ahead(g, o, g.effectiveSpeed(o), 0.5) : { x: at.x + Math.cos(a) * 3, z: at.z + Math.sin(a) * 3 };
        if (Math.hypot(v.x - b.x, v.z - b.z) < 18) go(b, v);
      }
      return true;
    }
    if (m.kind === 'dawn' && m.bcd.charge <= 0 && d > 3.5 && d < 13) {
      face();
      const zn = g.addZone('lane', null, m.x, m.z, BOSS.charge.len, BOSS.charge.windup, 0, 0);
      zn.a = m.rot;
      zn.arc = BOSS.charge.w;
      return start(g, m, 'charge', BOSS.charge.cd * q);
    }
    if (m.kind === 'dusk' && m.bcd.waves <= 0 && d > 2.5 && d < 13) {
      face();
      return start(g, m, 'waves', BOSS.waves.cd * q);
    }
  }
  return false;
}

// ------------------------------------------------------------------ паучиха

function spiderAct(g: Game, m: Mob, a: Act, dt: number, tgt: Victim | null, rage: boolean): boolean {
  if (a.k === 'web') {
    if (tgt && a.t < 0.5) m.rot = Math.atan2(tgt.x - m.x, tgt.z - m.z);
    if (a.t >= BOSS.web.windup && !a.fired) {
      a.fired = true;
      for (const p of alive(g)) {
        const at = ahead(g, p, g.effectiveSpeed(p), 0.35);
        const spots = [at];
        if (rage) spots.push({ x: at.x + g.rng.range(-4, 4), z: at.z + g.rng.range(-4, 4) });
        for (const s of spots) {
          g.addZone('webfall', null, s.x, s.z, BOSS.web.r, 0, BOSS.web.flight, m.dmg * BOSS.web.dmg);
          g.events.push({ e: 'fx', k: 'webshot', fx: r2(m.x), fz: r2(m.z), x: r2(s.x), z: r2(s.z), id: m.id });
        }
      }
    }
    return a.t < BOSS.web.end;
  }
  if (a.k === 'eggs') {
    if (a.t >= BOSS.eggs.windup && !a.fired) {
      a.fired = true;
      const n = Math.min(4, 1 + g.active().length + (rage ? 1 : 0));
      for (let i = 0; i < n; i++) {
        const w = m.rot + Math.PI + (i - (n - 1) / 2) * 0.75;
        const pos = { x: m.x + Math.sin(w) * 2.7, z: m.z + Math.cos(w) * 2.7 };
        resolveCollision(pos, 0.7, g.obstacles, g.bound);
        const e = g.spawnMob('egg', pos.x, pos.z);
        e.spawnT = 0.35;
        e.hatchT = BOSS.eggs.hatch + i * 0.3;
      }
    }
    return a.t < BOSS.eggs.end;
  }
  // Прыжок: вверх по нити, тень ползёт за целью, удар
  const L = BOSS.leap;
  if (a.t < L.climb) return true;
  if (!a.fired) {
    a.fired = true;
    m.away = true;
  }
  const down = L.climb + L.hang;
  if (a.t < down) {
    if (tgt) {
      const dx = tgt.x - m.x;
      const dz = tgt.z - m.z;
      const d = Math.hypot(dx, dz) || 1;
      const st = Math.min(d, 7.5 * dt);
      m.x += (dx / d) * st;
      m.z += (dz / d) * st;
    }
    // Последние мгновения тень замирает — есть куда уйти
    return true;
  }
  if (a.n === 0) {
    a.n = 1;
    const pos = { x: m.x, z: m.z };
    resolveCollision(pos, m.radius, g.obstacles, g.bound);
    m.x = pos.x;
    m.z = pos.z;
    g.addZone('leapfall', null, m.x, m.z, L.r, 0, L.fall + 0.35, 0);
  }
  if (a.t >= down + L.fall + 0.35 && a.n === 1) {
    a.n = 2;
    m.away = false;
    pound(g, m.x, m.z, L.r, m.dmg * L.dmg, 0.5, 'spiderland', m.id);
    web(g, m.x, m.z, 2.8);
  }
  return a.t < L.end;
}

/** Паутина на земле: вяжет ноги героям; огонь героев её сжигает (см. updateBossZone). */
function web(g: Game, x: number, z: number, r: number) {
  const mine = [...g.zones.values()].filter((q) => q.kind === 'web');
  if (mine.length > 12) g.zones.delete(mine[0].id);
  g.addZone('web', null, x, z, r, BOSS.web.dur, 0, 0);
}

// ------------------------------------------------------------------ некромант

function necroAct(g: Game, m: Mob, a: Act, dt: number, tgt: Victim | null, rage: boolean): boolean {
  if (a.k === 'raise') {
    // Сильный урон срывает ритуал так же, как оглушение
    if (!a.fired && a.n - m.hp > m.maxHp * BOSS.raise.brk) {
      ritualBroken(g, m);
      return false;
    }
    if (a.t >= BOSS.raise.dur && !a.fired) {
      a.fired = true;
      raiseDead(g, m, rage);
    }
    return a.t < BOSS.raise.end;
  }
  if (a.k === 'skulls') {
    if (tgt && a.t < 0.5) m.rot = Math.atan2(tgt.x - m.x, tgt.z - m.z);
    if (a.t >= BOSS.skulls.windup && !a.fired) {
      a.fired = true;
      const n = rage ? 5 : 3;
      const ps = alive(g);
      for (let i = 0; i < n; i++) {
        const w = m.rot + (i - (n - 1) / 2) * 0.5;
        const pr = g.mobProj(m, 'skull', Math.sin(w), Math.cos(w), 6.8, 5, m.dmg * BOSS.skulls.dmg, 0.4);
        if (ps.length) pr.seek = ps[i % ps.length].id;
      }
    }
    return a.t < BOSS.skulls.end;
  }
  if (a.k === 'bones') {
    if (a.t >= BOSS.bones.windup && !a.fired) {
      a.fired = true;
      const put = (k: number) => {
        for (const p of alive(g)) {
          const at = ahead(g, p, g.effectiveSpeed(p), 0.25);
          g.addZone('bones', null, at.x, at.z, BOSS.bones.r, 0, BOSS.bones.delay, m.dmg * BOSS.bones.dmg * k);
        }
      };
      put(1);
      if (rage) g.after(0.7, () => g.mobs.has(m.id) && put(0.8));
    }
    return a.t < BOSS.bones.end;
  }
  // Туманный шаг: исчезает и встаёт в стороне
  if (a.t >= BOSS.blink.windup && !a.fired) {
    a.fired = true;
    g.events.push({ e: 'fx', k: 'mist', x: r2(m.x), z: r2(m.z), id: m.id });
    let best = { x: m.x, z: m.z };
    let bs = -1;
    for (let i = 0; i < 10; i++) {
      const w = g.rng.range(0, Math.PI * 2);
      const pos = { x: m.x + Math.sin(w) * 9, z: m.z + Math.cos(w) * 9 };
      resolveCollision(pos, m.radius, g.obstacles, g.bound - 2);
      const near = Math.min(30, ...alive(g).map((p) => Math.hypot(p.x - pos.x, p.z - pos.z)));
      if (near > bs) {
        bs = near;
        best = pos;
      }
    }
    m.x = best.x;
    m.z = best.z;
    if (tgt) m.rot = Math.atan2(tgt.x - m.x, tgt.z - m.z);
    g.events.push({ e: 'fx', k: 'mist', x: r2(m.x), z: r2(m.z), id: m.id });
  }
  return a.t < BOSS.blink.end;
}

/** Ритуал сорван: некромант ошеломлён и не скоро попробует снова. */
export function ritualBroken(g: Game, m: Mob) {
  m.act = null;
  m.bcd.raise = Math.max(m.bcd.raise, 9);
  m.stunT = Math.max(m.stunT, 2.2);
  m.ccT = 4;
  g.events.push({ e: 'fx', k: 'ritebreak', x: r2(m.x), z: r2(m.z), r: 3, id: m.id });
  g.msg('m.riteBroken', null, 'good');
}

/** Павшие встают: из могил поблизости, а если их нет — пара скелетов из-под земли. */
function raiseDead(g: Game, m: Mob, rage: boolean) {
  const graves = [...g.zones.values()].filter((z) => z.kind === 'grave' && Math.hypot(z.x - m.x, z.z - m.z) < BOSS.raise.r);
  const room = 14 - [...g.mobs.values()].filter((x) => x.risen).length;
  const n = Math.min(room, (rage ? 4 : 2) + g.active().length);
  const up = (k: MobKind, x: number, z: number) => {
    const r = g.spawnMob(k, x, z);
    r.risen = true;
    r.hp = r.maxHp = Math.round(r.maxHp * 0.55);
    r.gold *= 0.2;
    g.events.push({ e: 'fx', k: 'arise', x: r2(x), z: r2(z), fx: r2(m.x), fz: r2(m.z), id: r.id });
  };
  graves.slice(-n).forEach((z) => {
    up((z.mob ?? 'skeleton') as MobKind, z.x, z.z);
    g.zones.delete(z.id);
  });
  for (let i = graves.length; i < Math.min(n, 2); i++) {
    const w = m.rot + (i ? 0.7 : -0.7);
    up('skeleton', m.x + Math.sin(w) * 2.5, m.z + Math.cos(w) * 2.5);
  }
  g.events.push({ e: 'fx', k: 'raisedead', x: r2(m.x), z: r2(m.z), r: 6, id: m.id });
}

// ------------------------------------------------------------------ рыцари-близнецы

export function brother(g: Game, m: Mob): Mob | null {
  const k = m.kind === 'dawn' ? 'dusk' : 'dawn';
  for (const x of g.mobs.values()) if (x.kind === k) return x;
  return null;
}

function twinAct(g: Game, m: Mob, a: Act, dt: number, rage: boolean): boolean {
  if (a.k === 'charge') {
    const C = BOSS.charge;
    if (a.t < C.windup) return true;
    const run = C.len / C.speed;
    if (a.t < C.windup + run) {
      const pos = { x: m.x + Math.sin(m.rot) * C.speed * dt, z: m.z + Math.cos(m.rot) * C.speed * dt };
      resolveCollision(pos, m.radius, g.obstacles, g.bound);
      m.x = pos.x;
      m.z = pos.z;
      const seen = (a.hit ??= new Set<string>());
      for (const p of alive(g)) {
        if (seen.has(p.id) || Math.hypot(p.x - m.x, p.z - m.z) > C.w + PLAYER_RADIUS) continue;
        seen.add(p.id);
        if (!g.damagePlayer(p, m.dmg * C.dmg, false, null)) continue;
        p.stunT = Math.max(p.stunT, 0.6);
        g.events.push({ e: 'hit', x: r2(p.x), z: r2(p.z), k: 'dawn' });
      }
      for (const n of [...g.minions.values()]) {
        const id = `n${n.id}`;
        if (n.kind === 'totem' || seen.has(id) || Math.hypot(n.x - m.x, n.z - m.z) > C.w + n.radius) continue;
        seen.add(id);
        g.damageMinion(n, m.dmg * C.dmg, false);
      }
      // За рыцарем Зари горит земля
      if (Math.floor(a.t / 0.12) !== Math.floor((a.t - dt) / 0.12)) g.addZone('dfire', null, m.x, m.z, 1.3, 3, 0.15, m.dmg * 0.13);
      return true;
    }
    return a.t < C.windup + run + 0.45;
  }
  if (a.k === 'waves') {
    const W = BOSS.waves;
    const shoot = (off: number) => {
      for (let i = -1; i <= 1; i++) {
        const w = m.rot + off + i * 0.42;
        g.mobProj(m, 'crescent', Math.sin(w), Math.cos(w), 12.5, 13 / 12.5, m.dmg * W.dmg, 0.75);
      }
      g.events.push({ e: 'fx', k: 'crescents', x: r2(m.x), z: r2(m.z), rot: r2(m.rot + off), id: m.id });
    };
    if (a.t >= W.windup && a.n === 0) {
      a.n = 1;
      shoot(0);
    }
    // Второй взмах — в промежутки первого
    if (rage && a.t >= W.windup + 0.4 && a.n === 1) {
      a.n = 2;
      shoot(0.21);
    }
    return a.t < W.end;
  }
  // Прыжок с ударом о землю
  const V = BOSS.vault;
  if (a.t >= V.windup && a.t < V.windup + V.air) {
    const k = Math.min(1, dt / Math.max(dt, V.windup + V.air - a.t + dt));
    m.x += (a.tx - m.x) * k;
    m.z += (a.tz - m.z) * k;
    m.away = true;
  } else if (a.t >= V.windup + V.air && !a.fired) {
    a.fired = true;
    m.away = false;
    const pos = { x: a.tx, z: a.tz };
    resolveCollision(pos, m.radius, g.obstacles, g.bound);
    m.x = pos.x;
    m.z = pos.z;
    pound(g, m.x, m.z, V.r, m.dmg * V.dmg, 0.45, m.kind === 'dawn' ? 'dawnland' : 'duskland', m.id);
    if (m.kind === 'dawn') g.addZone('dfire', null, m.x, m.z, 2.4, 3.5, 0.2, m.dmg * 0.13);
    else g.addZone('rime', null, m.x, m.z, 3, 4, 0.2, 0);
  }
  return a.t < V.end;
}

/** Рыцарь пал: если брат ещё держится — на колено, и через BOSS.down секунд брат его поднимет. true — не умер. */
export function twinFalls(g: Game, m: Mob): boolean {
  const b = brother(g, m);
  if (!b || b.downT > 0 || b.hp <= 0) {
    // Пали оба — клятва разбита
    if (b) {
      b.downT = 0;
      b.hp = 0;
      g.finishMob(b, m.lastHit);
    }
    return false;
  }
  m.downT = BOSS.down;
  m.hp = 0;
  m.act = null;
  m.away = false;
  m.stunT = m.frozenT = m.slowT = m.burnT = m.bleedT = m.poisonT = 0;
  m.windup = -1;
  g.events.push({ e: 'fx', k: 'twindown', x: r2(m.x), z: r2(m.z), id: m.id });
  g.msg('m.twinDown', { mob: m.kind, mob2: b.kind, n: BOSS.down }, 'gold');
  return true;
}

/** Колено: срок вышел — брат поднимает павшего. */
export function updateDown(g: Game, m: Mob, dt: number) {
  m.downT -= dt;
  if (m.downT > 0) return;
  m.downT = 0;
  m.hp = Math.round(m.maxHp * 0.4);
  const b = brother(g, m);
  g.events.push({ e: 'fx', k: 'oath', x: r2(m.x), z: r2(m.z), fx: r2(b?.x ?? m.x), fz: r2(b?.z ?? m.z), id: m.id });
  g.msg('m.twinUp', { mob: m.kind }, 'bad');
}

/** Кладка: дозрела — из неё лезут паучки. */
export function updateEgg(g: Game, m: Mob, dt: number) {
  m.hatchT -= dt;
  if (m.hatchT > 0) return;
  g.mobs.delete(m.id);
  g.events.push({ e: 'mdie', id: m.id, k: 'egg', by: null, x: r2(m.x), z: r2(m.z) });
  g.events.push({ e: 'fx', k: 'hatch', x: r2(m.x), z: r2(m.z) });
  for (let i = 0; i < 3; i++) {
    const w = (i / 3) * Math.PI * 2 + g.rng.range(0, 1);
    const s = g.spawnMob('spiderling', m.x + Math.cos(w) * 0.6, m.z + Math.sin(w) * 0.6);
    s.spawnT = 0.25;
  }
}

/** Зоны боссов. true — вид зоны наш и уже обработан. */
export function updateBossZone(g: Game, zn: Zone, dt: number): boolean {
  switch (zn.kind) {
    case 'webfall':
      for (const p of alive(g)) {
        if (Math.hypot(p.x - zn.x, p.z - zn.z) < zn.r + PLAYER_RADIUS * 0.5) {
          if (!g.damagePlayer(p, zn.dmg, false, null)) continue;
          p.slowT = Math.max(p.slowT, 1.1);
          p.slowAmt = Math.max(p.slowAmt, 0.85);
          g.events.push({ e: 'fx', k: 'webbed', x: r2(p.x), z: r2(p.z), pid: p.id });
        }
      }
      web(g, zn.x, zn.z, zn.r + 0.3);
      g.zones.delete(zn.id);
      return true;
    case 'web':
    case 'rime': {
      for (const p of alive(g)) {
        if (Math.hypot(p.x - zn.x, p.z - zn.z) < zn.r) {
          p.slowT = Math.max(p.slowT, 0.2);
          p.slowAmt = Math.max(p.slowAmt, zn.kind === 'web' ? BOSS.web.slow : 0.4);
        }
      }
      if (zn.kind === 'web') {
        // Огонь героев выжигает паутину
        for (const q of g.zones.values()) {
          if (q.owner && isRoad(q.kind) && offRoad(q, zn.x, zn.z) < zn.r + q.r * 0.8) {
            burnWeb(g, zn);
            return true;
          }
          if (!q.owner || (q.kind !== 'burn' && q.kind !== 'lava' && q.kind !== 'beam' && q.kind !== 'volcano')) continue;
          if (Math.hypot(q.x - zn.x, q.z - zn.z) < zn.r + (q.kind === 'beam' ? 4 : q.r) * 0.8) {
            burnWeb(g, zn);
            return true;
          }
        }
      }
      if (zn.t >= zn.dur) g.zones.delete(zn.id);
      return true;
    }
    case 'bones':
      for (const p of alive(g)) {
        if (Math.hypot(p.x - zn.x, p.z - zn.z) < zn.r + PLAYER_RADIUS * 0.6) {
          if (!g.damagePlayer(p, zn.dmg * g.rng.range(0.9, 1.1), false, null)) continue;
          p.slowT = Math.max(p.slowT, 1.2);
          p.slowAmt = Math.max(p.slowAmt, 0.4);
        }
      }
      for (const n of [...g.minions.values()]) if (n.kind !== 'totem' && Math.hypot(n.x - zn.x, n.z - zn.z) < zn.r + n.radius) g.damageMinion(n, zn.dmg, false);
      g.events.push({ e: 'fx', k: 'bones', x: r2(zn.x), z: r2(zn.z), r: zn.r });
      g.zones.delete(zn.id);
      return true;
    case 'grave':
    case 'lane':
    case 'leapfall':
      if (zn.t >= Math.max(zn.dur, zn.delay)) g.zones.delete(zn.id);
      return true;
  }
  return false;
}

export function burnWeb(g: Game, zn: Zone) {
  g.zones.delete(zn.id);
  g.events.push({ e: 'fx', k: 'webburn', x: r2(zn.x), z: r2(zn.z), r: zn.r });
}
