// События настоящего боя — планом для проверки звука (tools/browser/sound.cjs, имя fx…). Из shared/:
//   ROUND=6 CLS=warrior,mage,archer LEN=40 npx tsx ../tools/sim/battle-sound.ts > план.json     «Свой» герой — первый в списке.
import { Game, type Player } from '../../shared/src/sim/game';
import { DT } from '../../shared/src/constants';
import { CLASSES } from '../../shared/src/data/classes';
import type { HeroClass, PathId } from '../../shared/src/types';

import { BODY, HERO_BODY, PUSH, hitKind } from '../../client/src/render/hitmap';
import { cue } from '../../client/src/audio/cues';

const round = +(process.env.ROUND ?? 6);
const LEN = +(process.env.LEN ?? 40);
const cls = (process.env.CLS ?? 'warrior,mage,archer').split(',') as HeroClass[];
const g = new Game(+(process.env.SEED ?? 5100));
const ps = cls.map((c) => {
  const p = g.addBot() as Player;
  p.cls = c;
  return p;
});
// До нужной волны герои не гибнут: проверяем звук, а не баланс
const hurt = g.damagePlayer.bind(g);
g.damagePlayer = (...a) => (g.round < round && g.phase === 'battle' ? 0 : hurt(...a));
g.startGame();
let t = 0;
while (g.round < round || g.phase !== 'intro') {
  g.update(DT);
  g.snapshot();
  if ((t += DT) > 9000 || g.phase === 'gameover') {
    console.error('до волны не дошли');
    process.exit(1);
  }
}
const me = ps[0];
const out: [number, string, ...unknown[]][] = [];
const c0 = cue('intro', round);
const where = (x: number, z: number, far = 30) => ({ v: +Math.max(0, 1 - Math.hypot(me.x - x, me.z - z) / far).toFixed(3), p: +Math.max(-1, Math.min(1, (x - me.x) / 16)).toFixed(3) });
let ph = g.phase;
const add = (at: number, m: string, ...a: unknown[]) => out.push([+at.toFixed(3), m, ...a]);
for (t = 0; t < LEN; t += DT) {
  g.update(DT);
  const s = g.snapshot();
  if (g.phase !== ph) {
    ph = g.phase;
    const c = cue(ph, g.round);
    add(t, 'music', c.kind, c.opt);
    add(t, 'place', c.place);
  }
  const kind = (id: string) => {
    const p = g.players.get(id)!;
    return hitKind(p.cls, p.equip.weapon?.tpl ?? '');
  };
  for (const e of s.E) {
    if (e.e === 'dmg') {
      const w = where(e.x, e.z, 26);
      const p = e.by ? g.players.get(e.by) : undefined;
      if (e.tp === 'p' && e.id === me.id) add(t, 'hurt');
      else if (!p) add(t, 'hit', { v: w.v * (e.tp === 'm' ? 0.2 : 0.45), p: w.p });
      else {
        const m = e.tp === 'm' ? s.M.find((x) => x.id === e.id)?.k : undefined;
        const foe = e.tp === 'p' ? g.players.get(String(e.id)) : undefined;
        const mine = p.id === me.id;
        add(t + 0.1, 'strike', p.cls, kind(p.id), m ? BODY[m] : foe ? HERO_BODY[foe.cls] : 'armor', e.c, mine, !!e.b, w, !!m && PUSH[m] < 0.3);
        if (m && (e.c || Math.random() < 0.22)) add(t + 0.1, 'yelp', m, { v: w.v * (mine ? 1 : 0.45), p: w.p });
      }
    } else if (e.e === 'cast') {
      const p = g.players.get(e.pid)!;
      const own = p.id === me.id;
      const w = own ? { v: 1, p: 0 } : where(p.x, p.z, 40);
      if (e.s === 4) add(t, 'pathCast', p.path as PathId, { v: own ? 1 : 0.6 * Math.max(0.2, w.v), p: w.p });
      else if (e.s === 0) add(t, 'attack', p.cls, p.equip.weapon?.tpl ?? '', kind(p.id), own, w);
      else add(t, 'skill', CLASSES[p.cls].skills[e.s].id, own, w);
    } else if (e.e === 'fx') add(t, 'fxEvent', e.k === 'purse' && e.r ? 'purse3' : e.k, where(e.x, e.z, 34));
    else if (e.e === 'mdie') add(t, 'mobDie', where(e.x, e.z));
    else if (e.e === 'gold' && e.pid === me.id) add(t + 0.45, 'coin');
    else if (e.e === 'combo') add(t, 'combo', e.k, where(e.x, e.z));
    else if (e.e === 'raise') add(t, 'raise');
    else if (e.e === 'pdie' && e.pid === me.id) add(t, 'death');
    else if (e.e === 'respawn' && e.pid === me.id) add(t, 'respawn');
    else if (e.e === 'duel') add(t, 'cheer');
  }
}
console.log(JSON.stringify({ len: LEN, music: c0.kind, place: c0.place, do: out }));
