// Подходящие комплекты снаряжения для каждого класса и пути: первый — лучший в прогонах (duel-builds.ts), второй —
// разумная другая сборка. Порядок: оружие, голова, доспех, обувь, амулет, кольцо.
import type { Build, Spec } from './duel-lab';

const W: Build[] = [['axe', 'helm', 'plate', 'greaves', 'talisman', 'band'], ['sword', 'hornhelm', 'harness', 'spurs', 'amulet', 'ring']];
const M: Build[] = [['staff', 'circlet', 'robe', 'boots', 'vial', 'serpent'], ['orb', 'hood', 'coat', 'boots', 'amulet', 'ring']];
const A: Build[] = [['recurve', 'hornhelm', 'leather', 'spurs', 'amulet', 'ring'], ['bow', 'hood', 'coat', 'boots', 'amulet', 'ring']];
const H: Build[] = [['warblades', 'skullhelm', 'harness', 'spurs', 'amulet', 'band'], ['glaives', 'hornhelm', 'leather', 'boots', 'amulet', 'ring']];
const S: Build[] = [['totemstaff', 'circlet', 'robe', 'greaves', 'talisman', 'serpent'], ['tome', 'helm', 'plate', 'boots', 'vial', 'signet']];
const B: Build[] = [['claws', 'skullhelm', 'harness', 'spurs', 'amulet', 'band'], ['boneclubs', 'helm', 'scale', 'greaves', 'talisman', 'ring']];
const D: Build[] = [['blunderbuss', 'hornhelm', 'harness', 'greaves', 'amulet', 'ring'], ['handcannon', 'helm', 'plate', 'boots', 'talisman', 'signet']];
const T: Build[] = [['steelyard', 'hornhelm', 'harness', 'greaves', 'amulet', 'band'], ['purse', 'helm', 'plate', 'boots', 'talisman', 'ring']];
const U: Build[] = [['dirks', 'hood', 'leather', 'boots', 'amulet', 'ring'], ['kukris', 'circlet', 'harness', 'spurs', 'talisman', 'band']];
const E: Build[] = [['retort', 'circlet', 'coat', 'boots', 'amulet', 'ring'], ['mortar', 'helm', 'plate', 'greaves', 'talisman', 'band']];

export const BUILDS: Record<Spec, Build[]> = {
  warrior: W, paladin: W, berserker: W,
  mage: M, frost: M, pyro: M,
  archer: A, hawkeye: A, tempest: A,
  hunter: H, voidlord: H, avenger: H,
  summoner: S, wildcaller: S, grove: S,
  werewolf: B, alpha: B, bloodfang: B,
  dwarf: D, gunner: D, mountain: D,
  trader: T, magnate: T, fairmaster: T,
  umbra: U, midnight: U, puppeteer: U,
  alchemist: E, lifespring: E, catalyst: E,
};
