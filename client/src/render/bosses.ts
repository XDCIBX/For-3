import { EggModel, SpiderModel } from './spider';
import { NecroModel } from './necromancer';
import { TwinModel } from './twins';
import type { Creature } from './dragons';

/** Боссы волн 4, 9 и 14 и их подручные. */
export function buildBoss(kind: string): Creature | null {
  switch (kind) {
    case 'spider':
      return new SpiderModel();
    case 'spiderling':
      return new SpiderModel(true);
    case 'egg':
      return new EggModel();
    case 'necro':
      return new NecroModel();
    case 'dawn':
    case 'dusk':
      return new TwinModel(kind);
    default:
      return null;
  }
}
