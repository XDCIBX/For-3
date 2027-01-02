import type { HeroClass, MobKind } from '@game/shared';

/** Чем ударили: лезвие, тяжёлое, укол или стрела, когти, магия, пуля. */
export type HitKind = 'blade' | 'blunt' | 'pierce' | 'claw' | 'magic' | 'bullet';
/** По чему попали. */
export type BodyMat = 'flesh' | 'bone' | 'slime' | 'fire' | 'scale' | 'wood' | 'fur' | 'armor';

const BY_WEAPON: Record<string, HitKind> = {
  sword: 'blade', axe: 'blade', glaives: 'blade', daggers: 'blade', warblades: 'blade', sickles: 'blade', chakrams: 'blade',
  hammer: 'blunt', purse: 'blunt', steelyard: 'blunt', cane: 'blunt', abacus: 'blunt', stamp: 'blunt', flail: 'blunt', gauntlets: 'blunt', knuckles: 'blunt', boneclubs: 'blunt',
  spear: 'pierce', bow: 'pierce', crossbow: 'pierce', recurve: 'pierce', harpbow: 'pierce', repeater: 'pierce', harpoon: 'pierce', katars: 'pierce',
  dirks: 'blade', kukris: 'blade', shards: 'blade', parriers: 'pierce', knitpins: 'pierce',
  claws: 'claw',
  // Посудины алхимика плещут эликсиром
  gourd: 'magic', retort: 'magic', ewer: 'magic', mortar: 'magic', atomizer: 'magic',
  // Чародейский клинок стреляет зарядами
  spellblade: 'magic', staff: 'magic', wand: 'magic', orb: 'magic', astrolabe: 'magic', totemstaff: 'magic', tome: 'magic', bell: 'magic', lantern: 'magic', drum: 'magic',
  blunderbuss: 'bullet', handcannon: 'bullet', runerifle: 'bullet', multigun: 'bullet',
};
const BY_CLASS: Record<HeroClass, HitKind> = { warrior: 'blade', mage: 'magic', archer: 'pierce', hunter: 'blade', summoner: 'magic', werewolf: 'claw', dwarf: 'bullet', trader: 'blunt', umbra: 'blade', alchemist: 'magic' };

/** Чем бьёт герой: по оружию в руках, без него — по классу. */
export function hitKind(cls: HeroClass | undefined, weapon: string): HitKind {
  return BY_WEAPON[weapon] ?? (cls ? BY_CLASS[cls] : 'magic');
}

export const BODY: Record<MobKind, BodyMat> = {
  slime: 'slime', goblin: 'flesh', skeleton: 'bone', orc: 'armor', troll: 'flesh', ember: 'fire', drake: 'scale', spitter: 'scale', dragon: 'scale',
  direwolf: 'fur', bandit: 'flesh', boar: 'fur', ogre: 'flesh', treant: 'wood',
  spider: 'fur', spiderling: 'fur', egg: 'slime', necro: 'bone', dawn: 'armor', dusk: 'armor',
};

/** Из чего герой, когда бьют его. */
export const HERO_BODY: Record<HeroClass, BodyMat> = { warrior: 'armor', dwarf: 'armor', hunter: 'armor', archer: 'flesh', mage: 'flesh', summoner: 'flesh', werewolf: 'fur', trader: 'flesh', umbra: 'flesh', alchemist: 'flesh' };

/** Насколько моба сносит ударом: лёгкие отлетают, великаны едва вздрагивают. */
export const PUSH: Record<MobKind, number> = {
  slime: 1.15, goblin: 1.1, skeleton: 1, orc: 0.55, troll: 0.16, ember: 1.1, drake: 0.8, spitter: 0.7, dragon: 0.05, direwolf: 0.8, bandit: 0.95, boar: 0.6, ogre: 0.18, treant: 0.12,
  spider: 0.12, spiderling: 1.2, egg: 0.1, necro: 0.2, dawn: 0.16, dusk: 0.16,
};
