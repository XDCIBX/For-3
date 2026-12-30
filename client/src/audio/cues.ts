import { DRAGON_ROUND, LAIR_ROUND, isBossRound, isPvpRound, type Phase } from '@game/shared';
import type { Place } from './ambience';
import type { MusicOpt } from './conductor';
import type { MusicKind } from './themes';

/** Что звучит в каждой фазе игры: тема, её условия и шум места. */
export function cue(ph: Phase, round: number, o: { final?: boolean; won?: boolean } = {}): { kind: MusicKind; opt: MusicOpt; place: Place } {
  const c = (kind: MusicKind, place: Place, opt: MusicOpt = {}) => ({ kind, place, opt: { round, ...opt } });
  const land: Place = round >= LAIR_ROUND ? 'lair' : 'island';
  switch (ph) {
    case 'lobby':
      return c('title', 'island');
    case 'intro':
    case 'battle':
      if (isPvpRound(round)) return c('duel', 'arena');
      if (round >= DRAGON_ROUND) return c('dragon', 'lair');
      if (round >= LAIR_ROUND) return c('lair', 'lair');
      return c(isBossRound(round) ? 'boss' : 'battle', 'island');
    case 'clear':
    case 'perk':
      if (round >= DRAGON_ROUND) return c('win', 'lair');
      return c('camp', isPvpRound(round) ? 'arena' : land, { win: ph === 'clear' });
    case 'tavern':
      return c('tavern', 'tavern');
    case 'town':
      return c('town', 'town');
    case 'duel_intro':
    case 'duel':
    case 'duel_end':
      return c('duel', 'arena');
    case 'world':
      return c('world', 'world');
    case 'siege_prep':
      return c('prep', 'town');
    case 'siege_intro':
    case 'siege':
      return c('siege', 'siege', { final: o.final });
    case 'siege_end':
      return c('camp', 'siege', { win: o.won });
    case 'siege_shop':
      return c('tavern', 'town');
    case 'gameover':
      return c(o.won ? 'win' : 'lose', 'none');
  }
}
