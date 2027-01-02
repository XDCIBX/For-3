export type HeroClass = 'warrior' | 'mage' | 'archer' | 'hunter' | 'summoner' | 'werewolf' | 'dwarf' | 'trader' | 'umbra' | 'alchemist';
/** Герои, которых можно выбрать. */
export const HERO_CLASSES: HeroClass[] = ['warrior', 'mage', 'archer', 'hunter', 'summoner', 'werewolf', 'dwarf', 'trader', 'umbra', 'alchemist'];

/** companion — спутник класса (питомец, духи, аура): только реликвия, прибавляет характеристики, сам в бою не участвует. */
export type Slot = 'weapon' | 'helmet' | 'armor' | 'boots' | 'amulet' | 'ring' | 'companion';
export const SLOTS: Slot[] = ['weapon', 'helmet', 'armor', 'boots', 'amulet', 'ring', 'companion'];

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'relic';
export const RARITIES: Rarity[] = ['common', 'rare', 'epic', 'legendary', 'relic'];

export interface Stats {
  maxHp: number;
  damage: number;
  armor: number;
  speed: number;
  attackSpeed: number;
  crit: number;
  cdr: number;
  regen: number;
  lifesteal: number;
  /** Сила умений: от неё считается урон умений, зон и помощников (обычная атака — от damage). */
  skillPower: number;
  /** Уклонение: вероятность, что удар или чужое умение пройдёт мимо — без урона и без холода, оглушения, яда. */
  dodge: number;
}
export type StatKey = keyof Stats;

export interface Item {
  id: string;
  tpl: string;
  name: string;
  slot: Slot;
  rarity: Rarity;
  cls: HeroClass | null;
  stats: Partial<Stats>;
  price: number;
}

export type Equip = Record<Slot, Item | null>;

export type Phase =
  | 'lobby'
  | 'intro'
  | 'battle'
  | 'clear'
  | 'perk'
  | 'tavern'
  /** Поселение: минута на улучшение домов после таверны. */
  | 'town'
  | 'duel_intro'
  | 'duel'
  | 'duel_end'
  /** После дракона: открытый мир на 5 минут — фарм мобов и боссов. */
  | 'world'
  /** Последние улучшения поселения и выбор, чей город штурмовать. */
  | 'siege_prep'
  | 'siege_intro'
  | 'siege'
  | 'siege_end'
  /** После осады — лавка торговца для её участников. */
  | 'siege_shop'
  | 'gameover';

/** Мобы острова, обитатели логова (21–23 волны) и финальный босс — дракон. */
export type MobKind = 'slime' | 'goblin' | 'skeleton' | 'orc' | 'troll' | 'ember' | 'drake' | 'spitter' | 'dragon' | 'direwolf' | 'bandit' | 'boar' | 'ogre' | 'treant'
  /** Боссы острова и их подручные: паучиха (4), некромант (9), рыцари-близнецы (14). */
  | 'spider' | 'spiderling' | 'egg' | 'necro' | 'dawn' | 'dusk';

export type ProjKind = 'arrow' | 'bolt' | 'fireball' | 'earrow' | 'rock' | 'glaive' | 'spirit' | 'hammer' | 'pellet' | 'flame'
  /** Усиления и пути героев. */
  | 'steel' | 'dark' | 'phoenix' | 'dawnarrow' | 'hunt' | 'rocket' | 'blastarrow' | 'firelet'
  /** Купец: монеты, бочка, вал золота. */
  | 'coin' | 'barrel' | 'goldwave'
  /** Тень: нож из рукава. */
  | 'knife'
  /** Алхимик: сгусток эликсира, живая вода (каждый третий бросок), капля «Веера брызг». */
  | 'glob' | 'vitaglob' | 'drop'
  /** Боссы: сгусток и череп некроманта, серпы рыцаря Сумрака. */
  | 'gbolt' | 'skull' | 'crescent';

/** Призванные помощники: призывателя (волк, голем, тотем), гнома (турель) купца (сундук-приманка) и Тени (двойник). */
export type MinionKind = 'wolf' | 'golem' | 'totem' | 'turret' | 'chest' | 'double' | 'spearman' | 'bowman' | 'knight' | 'catapult' | 'tower' | 'gate' | 'treb';
/** dball — огненный шар дракона (падает с неба), dfire — горящий след, breath — конус дыхания. */
/** boulder — камень катапульты или требушета в осаде. */
export type ZoneKind = 'rain' | 'meteor' | 'burn' | 'slam' | 'bomb' | 'dball' | 'dfire' | 'breath' | 'boulder'
  /** Умения путей и усилений. */
  | 'judge' | 'holy' | 'blizzard' | 'storm' | 'rift' | 'beam' | 'grove' | 'moon' | 'volcano' | 'lavaball' | 'rocketfall' | 'trap' | 'minimeteor' | 'lava' | 'duskfire' | 'firepath' | 'weight' | 'weightlet' | 'fair'
  /** Тень: дым, хлопушка с сажей, ножи на нитках, часы полуночи, ночной зверь. */
  | 'smoke' | 'gift' | 'threads' | 'midnight' | 'nightcat'
  /** Алхимик: склянка в полёте — фиал жизни и едкая, кипящая кислота, источник, цепная реакция. */
  | 'phial' | 'vitriol' | 'acid' | 'spring' | 'reaction'
  /** Боссы: летящий комок паутины и сама паутина, могила, костяные шипы, полоса рывка, прыжок, изморозь. */
  | 'webfall' | 'web' | 'grave' | 'bones' | 'lane' | 'leapfall' | 'rime';
