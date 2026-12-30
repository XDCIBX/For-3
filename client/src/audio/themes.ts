import type { Inst, Track } from './bank';
import { section, type Section } from './score';

/**
 * Музыка Triom. Все темы выросли из одного мотива — четыре ноты «ля-ре-ми-фа»: шаг вверх и три ступени, по одной на героя.
 * На загрузке он поёт целиком, в бою скачет, в логове темнеет (ми-бемоль вместо ми), в открытом мире светлеет до мажора,
 * в осаде становится маршем. Тональности родственные (вокруг ре), поэтому любая тема переходит в любую без шва.
 */

export type MusicKind =
  | 'none'
  | 'title'
  | 'camp'
  | 'battle'
  | 'boss'
  | 'tavern'
  | 'town'
  | 'duel'
  | 'lair'
  | 'dragon'
  | 'world'
  | 'prep'
  | 'siege'
  | 'win'
  | 'lose';

export interface Mood {
  /** Который раз тема проходит полный круг: меняются солисты. */
  pass: number;
  /** Глава острова 0..3 по волнам: оркестр растёт. */
  tier: number;
  /** Финальная осада. */
  final: boolean;
}

export interface Theme {
  bpm: number;
  bar: number;
  /** Нужна «грозная» дорожка инструментов. */
  needs?: Track;
  /** Высоты, созвучные теме (пентатоника): в них настроены звоны ударов. */
  scale: number[];
  /** Вступление: играет при входе в тему, затакт — в долях до нуля. */
  enter?: (m: Mood, win: boolean) => Section;
  /** Затакт перед вступлением: доли считаются с начала затакта, lead — его длина. */
  pickup?: { lead: number; make: () => Section };
  order: ((m: Mood) => Section)[];
}

const DM5 = [2, 5, 7, 9, 0]; // ре минор, пять нот
const D5 = [2, 4, 6, 9, 11]; // ре мажор
const F5 = [5, 7, 9, 0, 2]; // фа мажор
const GM5 = [7, 10, 0, 2, 5]; // соль минор

const pick = <T,>(m: Mood, list: T[], add = 0) => list[(m.pass + m.tier + add) % list.length];

// ------------------------------------------------------------------ главная тема

const MAIN = 'A4:1 D5:1.5 E5:.5 F5:1 | F5:1.5 E5:.5 D5:2 | C5:1 F5:1.5 G5:.5 A5:1 | G5:3 E5:1 | Bb5:1.5 A5:.5 G5:1 D5:1 | A5:1.5 G5:.5 F5:1 D5:1 | G5:1 F5:1 E5:1 C5:1 | D5:4';
const MAIN_CH = 'Dm | Bbmaj7 | F | C | Gm | Dm/F | Bb C | Dm';
/** Второй голос: идёт навстречу мелодии. */
const MAIN_2 = 'F4:2 A4:2 | D4:3 C4:1 | A3:2 C4:2 | E4:2 D4:1 C4:1 | Bb3:2 D4:2 | A3:2 D4:2 | D4:2 E4:2 | F4:4';
const BRIDGE = 'D5:1 F5:1 Bb5:2 | A5:.5 G5:1.5 E5:2 | C5:1 E5:1 A5:2 | G5:.5 F5:1.5 D5:2 | D5:1 C5:.5 D5:.5 F5:1 G5:1 | A5:2 C6:1 A5:1 | Bb5:1.5 A5:.5 G5:2 | A5:4';
const BRIDGE_CH = 'Bb | C | Am | Dm | Bb | F/A | Gm | Asus4 A';
const BRIDGE_2 = 'Bb3:2 D4:2 | E4:2 C4:2 | A3:2 C4:2 | D4:2 A3:2 | F4:2 D4:2 | C4:2 F4:2 | D4:2 Bb3:2 | D4:2 C#4:2';

const title: Theme = {
  bpm: 72,
  bar: 4,
  scale: DM5,
  pickup: { lead: 2, make: () => section('Dm', 2).sweep('harp', 2, 2, 50, 9, 0.5) },
  enter: () =>
    section('Dm9 | Bbmaj7/D | Dm9 | Csus2/D', 4, [0.7, 1], 3)
      .arp('harp', 0.5, '0 2 4 6 7 6 4 2', 0.5, 38, { len: 2.4 })
      .pad('celli', 0.4, 45, 62, 2)
      .mel('horn', 'r:4 | r:4 | r:1 A3:1 D4:1 E4:1 | F4:3 E4:1', 0.34, { swell: 1.2, dark: 2600 })
      .one({ i: 'vibes', m: 81, d: 4 }, 0, 0.3)
      .one({ i: 'glock', m: 86, d: 4 }, 4, 0.2),
  order: [
    (m) =>
      section(MAIN_CH, 4, [0.85, 1], 1)
        .mel(pick(m, ['flute', 'clarinet', 'oboe', 'violin'] as Inst[]), MAIN, 0.62)
        .arp('harp', 0.42, '0 2 4 5 7 5 4 2', 0.5, 38, { len: 2 })
        .pad('celli', 0.34, 43, 62, 2)
        .low('bass', 0.3, 'r - - -', 33),
    () =>
      section(MAIN_CH, 4, [0.9, 1.05], 2)
        .mel('violins', MAIN, 0.6, { swell: 1.15 })
        .mel('horn', MAIN_2, 0.36, { dark: 3200 })
        .arp('harp', 0.4, '0 3 5 7 8 7 5 3', 0.5, 38, { len: 2 })
        .pad('celli', 0.36, 45, 62, 2)
        .low('bass', 0.38, 'r - 5 -', 33)
        .one({ i: 'glock', m: 81, d: 3 }, 16, 0.22),
    (m) =>
      section(BRIDGE_CH, 4, [0.8, 1.1], 3)
        .mel(pick(m, ['oboe', 'violin', 'flute'] as Inst[]), BRIDGE, 0.6)
        .mel('clarinet', BRIDGE_2, 0.34)
        .arp('harp', 0.36, '0 . 4 . 6 . 4 .', 0.5, 38, { len: 2.6 })
        .pad('violins', 0.26, 57, 72, 2, { dark: 3600 })
        .low('bass', 0.36, 'r - - -', 33)
        .low('pizzlow', 0.4, 'r . 5 .', 38),
    () =>
      section(MAIN_CH, 4, [1.05, 0.95], 4)
        .mel('violins', MAIN, 0.62, { swell: 1.18 })
        .mel('flute', MAIN, 0.36, { oct: 1 })
        .mel('horn', MAIN_2, 0.46)
        .mel('celli', MAIN_2, 0.4, { oct: -1 })
        .arp('harp', 0.44, '0 2 4 5 7 8 7 5', 0.5, 38, { len: 2 })
        .low('bass', 0.44, 'r - 5 -', 33)
        .one({ hit: 'cymroll' }, -0.01, 0.0)
        .one({ i: 'glock', m: 86, d: 3 }, 0, 0.25)
        .one({ i: 'glock', m: 89, d: 3 }, 8, 0.22),
    () =>
      section('Gm9 | Dm | Bbmaj7 | Asus4 A', 4, [0.9, 0.7], 5)
        .arp('vibes', 0.36, '2 4 5 4 6 5 4 2', 0.5, 55, { len: 2.5 })
        .pad('celli', 0.36, 45, 64, 3)
        .mel('violin', 'r:1 Bb4:1 A4:1 G4:1 | F4:3 A4:1 | D5:2 C5:1 Bb4:1 | D5:2 C#5:2', 0.56)
        .low('bass', 0.32, 'r - - -', 33),
  ],
};

// ------------------------------------------------------------------ привал: выбор карточек, передышка между волнами

const CAMP_CH = 'Dm7 | G/D | Dm7 | C | Fmaj7 | C/E | Gsus2 | Asus4';
const CAMP = 'r:1 A4:1 D5:1 E5:1 | G5:1.5 E5:.5 D5:2 | F5:1.5 E5:.5 D5:1 A4:1 | C5:4 | A4:1 C5:1 F5:1.5 E5:.5 | G5:2 E5:1 C5:1 | D5:1.5 B4:.5 A4:2 | A4:4';

const camp: Theme = {
  bpm: 76,
  bar: 4,
  scale: DM5,
  // После боя: последний аккорд разрешается в мажор, арфа взлетает
  enter: (_m, win) => {
    const s = section(win ? 'Bbmaj7 C | Dsus4 D' : 'Gm9 | Dsus2', 4, [1, 0.75], 7).pad('violins', 0.44, 57, 76, 3).pad('celli', 0.44, 45, 62, 2).low('bass', 0.42, 'r - r -', 33);
    if (win)
      s.mel('horn', 'F4:1 A4:1 G4:1 C5:1 | D5:4', 0.5)
        .mel('flute', 'r:4 | A5:1 D6:3', 0.36)
        .sweep('harp', 4, 1.5, 50, 9, 0.55)
        .one({ i: 'timp', m: 38, d: 3 }, 4, 0.36)
        .one({ i: 'glock', m: 90, d: 3 }, 4, 0.3)
        .one({ i: 'glock', m: 93, d: 3 }, 5, 0.24);
    return s;
  },
  order: [
    (m) =>
      section(CAMP_CH, 4, [0.85, 0.9], 8)
        .mel(pick(m, ['recorder', 'clarinet', 'flute'] as Inst[]), CAMP, 0.5, { dark: 4200 })
        .arp('kalimba', 0.42, '0 2 4 3 5 4 3 2', 0.5, 57, { len: 1.6 })
        .arp('harp', 0.34, '0 . 3 . 5 . 3 .', 0.5, 38, { len: 2.4 })
        .pad('celli', 0.28, 45, 62, 2, { dark: 2400 }),
    (m) =>
      section(CAMP_CH, 4, [0.9, 0.8], 9)
        .arp('harp', 0.42, '0 2 4 5 7 5 4 2', 0.5, 45, { len: 2.4 })
        .mel(pick(m, ['oboe', 'violin', 'recorder'] as Inst[]), 'A4:3 C5:1 | B4:2 D5:2 | F5:3 D5:1 | E5:4 | r:1 C5:1 E5:1 A5:1 | G5:3 E5:1 | D5:1 A4:3 | E5:2 D5:2', 0.44)
        .pad('violins', 0.24, 55, 71, 3, { dark: 2600 })
        .low('pizzlow', 0.4, 'r . . 5', 38),
  ],
};

// ------------------------------------------------------------------ бой на острове

const HERO = 'D5:1.5 A4:.5 D5:1 E5:1 | F5:1.5 E5:.5 D5:2 | D5:1.5 F5:.5 Bb5:1 A5:1 | G5:2 E5:1 C5:1 | F5:1.5 E5:.5 F5:1 A5:1 | C6:1.5 A5:.5 F5:2 | Bb5:1 A5:1 G5:1 F5:1 | E5:2 C#5:2';
const HERO_CH = 'Dm | Dm/C | Bb | C | Dm | F | Gm | A';
const HERO_2 = 'F4:2 D4:2 | A3:2 D4:2 | F4:2 D4:2 | E4:2 G4:2 | A4:2 D4:2 | A4:2 C5:2 | D4:2 Bb3:2 | A3:2 E4:2';
const LYRIC = 'F5:1 Bb5:1.5 A5:.5 F5:1 | G5:3 E5:1 | F5:1 A5:1.5 G5:.5 F5:1 | E5:3 C5:1 | D5:1 F5:1 Bb5:1 C6:1 | A5:3 F5:1 | G5:1.5 A5:.5 Bb5:1 G5:1 | A5:4';
const LYRIC_CH = 'Bb | C | Dm | Am | Bb | F | Gm | Asus4 A';
const LYRIC_2 = 'D4:2 F4:2 | E4:2 G4:2 | A4:2 F4:2 | E4:2 C4:2 | F4:2 D4:2 | C4:2 A3:2 | Bb3:2 D4:2 | D4:2 C#4:2';
/** Живое «скачущее» сопровождение: виолончели и альты вместо барабанной сетки. */
const drive = (s: Section, m: Mood, k = 1) => {
  s.arp('spic', 0.42 * k, "0' . 2 0 . 2 3' 2", 0.5, 38, { len: 0.4 }).low('pizzlow', 0.5 * k, 'r . 5 .', 38);
  if (m.tier >= 1) s.arp('spichi', 0.28 * k, '. 2 . 3 . 2 . 4', 0.5, 57, { len: 0.35, h: 0.25 });
  s.perc('frame', 0.4 * k, 'X..o x..o', 0.5, { h: 0.2 }).perc('shaker', 0.16 * k, 'o x o x o x o x', 0.5, { h: 0.35 });
  return s;
};

const battle: Theme = {
  bpm: 100,
  bar: 4,
  scale: DM5,
  pickup: { lead: 2, make: () => section('A', 2).sweep('harp', 2, 1, 57, 6, 0.4).one({ i: 'timproll', m: 45, d: 1.8, swell: 1.5 }, 0.1, 0.32) },
  // Рог зовёт в бой: мотив трёх героев
  enter: (m) => {
    const s = section('Dm | C | Dm', 4, [0.9, 1], 11);
    s.mel('horn', 'A3:.5 D4:1 E4:.5 F4:2 | E4:1 G4:1 E4:1 C4:1 | D4:4', 0.62).pad('celli', 0.4, 43, 60, 2).one({ i: 'timp', m: 38, d: 3 }, 0, 0.5).one({ i: 'timp', m: 38, d: 2 }, 8, 0.36);
    return drive(s, m, 0.85);
  },
  order: [
    (m) =>
      drive(section(HERO_CH, 4, [0.92, 1], 12), m)
        .mel(pick(m, ['violins', 'horn', 'violins', 'trumpet'] as Inst[]), HERO, 0.56, { oct: pick(m, [0, -1, 0, -1]) })
        .pad('celli', 0.32, 43, 60, 2)
        .low('bass', 0.34, 'r - - -', 33),
    (m) =>
      drive(section(LYRIC_CH, 4, [0.85, 1.05], 13), m, 0.8)
        .mel(pick(m, ['flute', 'oboe', 'recorder', 'violin'] as Inst[]), LYRIC, 0.6)
        .mel('clarinet', LYRIC_2, 0.34)
        .pad('violins', 0.26, 55, 70, 2, { dark: 3400 })
        .low('bass', 0.36, 'r - - -', 33),
    (m) =>
      drive(section(HERO_CH, 4, [1, 1.05], 14), m)
        .mel('violins', HERO, 0.54)
        .mel('horn', HERO_2, 0.46)
        .low('bass', 0.4, 'r - 5 -', 33)
        .one({ i: 'timp', m: 38, d: 3 }, 0, 0.36)
        .one({ i: 'timp', m: 45, d: 3 }, 28, 0.32),
    // Передышка внутри боя: низкие струнные говорят вполголоса
    (m) =>
      section('Dm | Gm/D | Bb/D | A/C#', 4, [0.8, 1], 15)
        .arp('spic', 0.36, '0 . . 2 . . 3 .', 0.5, 38, { len: 0.4 })
        .mel('celli', 'A3:1 D4:1 E4:1 F4:1 | G4:2 D4:2 | F4:1.5 E4:.5 D4:2 | E4:2 C#4:2', 0.56)
        .arp('harp', 0.34, '. 4 . 5 . 6 . 5', 0.5, 50, { len: 1.6 })
        .perc('frame', 0.34, 'x... o...', 0.5)
        .low('bass', 0.34, 'r - - -', 33)
        .pad(m.tier > 1 ? 'violin' : 'clarinet', 0.2, 62, 76, 1),
    // Главная тема поверх боя
    (m) =>
      drive(section(MAIN_CH, 4, [0.95, 1.08], 16), m)
        .mel('violins', MAIN, 0.56)
        .mel(pick(m, ['flute', 'violin', 'oboe'] as Inst[]), MAIN, 0.34, { oct: 0 })
        .mel('horn', MAIN_2, 0.46)
        .low('bass', 0.4, 'r - 5 -', 33)
        .one({ i: 'glock', m: 86, d: 2 }, 0, 0.22)
        .one({ i: 'timp', m: 38, d: 3 }, 28, 0.38),
    (m) =>
      drive(section(LYRIC_CH, 4, [0.9, 1.05], 17), m, 0.85)
        .mel(pick(m, ['violin', 'flute', 'horn'] as Inst[]), LYRIC, 0.54, { oct: pick(m, [0, 0, -1]) })
        .mel('celli', LYRIC_2, 0.42, { oct: -1 })
        .arp('harp', 0.3, '3 . 5 . 7 . 5 .', 0.5, 45, { len: 1.6 })
        .low('bass', 0.34, 'r - - -', 33),
  ],
};

// ------------------------------------------------------------------ боссы острова

const BOSS_CH = 'Dm | Eb/D | Dm | Bdim/D | Bb | Gm | A | A';
const BOSS = 'D4:2 A3:1 D4:1 | Eb4:1.5 D4:.5 Bb3:2 | F4:1.5 E4:.5 D4:1 F4:1 | Ab4:2 F4:2 | Bb4:1.5 A4:.5 F4:2 | G4:1 Bb4:1 D5:2 | C#5:2 A4:2 | E4:2 A3:2';
const boss: Theme = {
  bpm: 92,
  bar: 4,
  needs: 'epic',
  scale: DM5,
  pickup: { lead: 2, make: () => section('Dm', 2).one({ i: 'timproll', m: 38, d: 1.9, swell: 1.7 }, 0, 0.5).one({ hit: 'cymroll' }, 0.1, 0.3) },
  enter: () =>
    section('Dm | Eb/D | Dm', 4, [1, 0.95], 21)
      .mel('trombone', 'D3:3 A2:1 | Eb3:2 Bb2:2 | D3:4', 0.56)
      .mel('horn', 'D4:3 A3:1 | Eb4:2 Bb3:2 | D4:4', 0.5)
      .pad('tremlow', 0.4, 45, 62, 2)
      .one({ hit: 'gong' }, 0, 0.42)
      .one({ i: 'timp', m: 38, d: 3 }, 0, 0.6)
      .one({ i: 'timp', m: 38, d: 3 }, 8, 0.45)
      .arp('spic', 0.4, "0' 0 . 0 0 . 1 .", 0.5, 38, { len: 0.4 }),
  order: [
    () =>
      section(BOSS_CH, 4, [0.95, 1.05], 22)
        .mel('horn', BOSS, 0.56)
        .mel('trombone', BOSS, 0.36, { oct: -1 })
        .pad('tremhi', 0.3, 62, 78, 2)
        .arp('spic', 0.42, "0' 0 2 0 . 0 3 2", 0.5, 38, { len: 0.4 })
        .low('bass', 0.46, 'r - - -', 33)
        .perc('bassdrum', 0.42, 'X....... ........', 0.5)
        .perc('frame', 0.34, '. . x . x . . o', 0.5, { h: 0.2 }),
    () =>
      section(HERO_CH, 4, [0.95, 1.08], 23)
        .mel('violins', HERO, 0.58)
        .mel('horn', HERO_2, 0.5)
        .arp('spic', 0.42, "0' 0 2 0 3' 0 2 0", 0.5, 38, { len: 0.4 })
        .pad('celli', 0.34, 43, 60, 2)
        .low('bass', 0.46, 'r - 5 -', 33)
        .perc('bassdrum', 0.36, 'X... .... x... ....', 0.5)
        .perc('frame', 0.34, 'x..o x.xo', 0.5, { h: 0.2 }),
    () =>
      section('Dm | Dm | Eb/D | Eb/D | Gm/D | Gm/D | A | A', 4, [0.7, 1.15], 24)
        .pad('tremlow', 0.28, 45, 62, 3)
        .mel('clarinet', 'r:2 A3:1 Bb3:1 | A3:4 | r:2 Bb3:1 C4:1 | Bb3:4 | D4:2 Eb4:1 D4:1 | G4:4 | E4:2 F4:1 E4:1 | C#4:4', 0.5)
        .arp('pizzlow', 0.5, '0 . . . 1 . . .', 0.5, 38)
        .perc('bassdrum', 0.34, 'X....... ........', 0.5)
        .one({ hit: 'cymroll' }, 28, 0.42),
  ],
};

// ------------------------------------------------------------------ таверна

const JIG = 'D5:.5 E5:.5 F5:.5 A5:1 G5:.5 | E5:1 C5:.5 E5:1 G5:.5 | F5:.5 E5:.5 D5:.5 A4:1 D5:.5 | E5:1.5 C5:1.5 | D5:.5 E5:.5 F5:.5 A5:1 C6:.5 | G5:1 E5:.5 C5:1 D5:.5 | E5:.5 F5:.5 E5:.5 C5:1 A4:.5 | D5:3';
const JIG_CH = 'Dm | C | Dm | Am | Dm | C | Am | Dm';
const JIG2 = 'A5:1 G5:.5 F5:1 C5:.5 | G5:1 E5:.5 C5:1.5 | B4:.5 D5:.5 G5:.5 B5:1 A5:.5 | A5:1.5 F5:1.5 | A5:1 C6:.5 A5:1 F5:.5 | G5:1 A5:.5 G5:1 E5:.5 | C5:.5 D5:.5 E5:.5 C5:1 A4:.5 | D5:3';
const JIG2_CH = 'F | C | G | Dm | F | C | Am | Dm';
const strumJig = (s: Section, k = 1) => s.low('pizzlow', 0.5 * k, 'r . . 5 . .', 38).strum('lute', 0.27 * k, '. x o . x o', 0.5, 57, 3, { roll: 0.035, len: 0.8 });

const tavern: Theme = {
  bpm: 104,
  bar: 3,
  scale: DM5,
  pickup: { lead: 1.5, make: () => section('Am', 1.5).arp('lute', 0.46, '1 2 3', 0.5, 57, { len: 1 }) },
  enter: () => strumJig(section('Dm | C', 3, [0.85, 1], 31)).one({ i: 'lute', m: 74, d: 2 }, 0, 0.4),
  order: [
    (m) => strumJig(section(JIG_CH, 3, [0.95, 1], 32)).mel(pick(m, ['recorder', 'lute', 'clarinet'] as Inst[]), JIG, 0.52),
    (m) =>
      strumJig(section(JIG2_CH, 3, [0.95, 1], 33))
        .mel(pick(m, ['clarinet', 'recorder', 'oboe'] as Inst[]), JIG2, 0.5)
        .pad('celli', 0.26, 45, 62, 2, { dark: 2600 })
        .perc('tamb', 0.12, '. . o . . x', 0.5),
    (m) =>
      strumJig(section(JIG_CH, 3, [1, 1], 34))
        .mel(pick(m, ['violin', 'recorder', 'violin'] as Inst[]), JIG, 0.46)
        .mel('lute', JIG, 0.34, { apart: true })
        .perc('tamb', 0.13, 'o . x o . x', 0.5)
        .perc('frame', 0.2, 'x . . o . .', 0.5),
    () =>
      strumJig(section('Bbmaj7 | F/A | Gm7 | Dm | Bbmaj7 | F/A | Gm7 | Asus4', 3, [0.8, 0.95], 35), 0.8)
        .mel('oboe', 'D5:2 F5:1 | C5:2 A4:1 | Bb4:1.5 D5:.5 G5:1 | F5:3 | D5:2 F5:1 | A5:2 F5:1 | G5:1.5 F5:.5 D5:1 | E5:3', 0.44)
        .pad('celli', 0.3, 45, 62, 2),
  ],
};

// ------------------------------------------------------------------ поселение

const TOWN = 'C5:1 F5:1.5 G5:.5 A5:1 | G5:2 E5:1 C5:1 | D5:1 F5:1 A5:1.5 G5:.5 | F5:3 D5:1 | C5:1 A5:1.5 G5:.5 F5:1 | D5:1 Bb5:1 A5:1 F5:1 | G5:1.5 F5:.5 D5:1 Bb4:1 | C5:4';
const TOWN_CH = 'F | C/E | Dm | Bb | F/A | Bb | Gm7 | Csus4 C';
const town: Theme = {
  bpm: 82,
  bar: 4,
  scale: F5,
  pickup: { lead: 1.5, make: () => section('C', 1.5).sweep('harp', 1.5, 1.4, 53, 7, 0.42) },
  enter: () =>
    section('Fadd9 | Bbmaj7', 4, [0.85, 0.9], 41)
      .arp('harp', 0.42, '0 2 4 5 6 5 4 2', 0.5, 41, { len: 2 })
      .pad('celli', 0.3, 45, 62, 2)
      .one({ i: 'glock', m: 84, d: 3 }, 0, 0.24)
      .one({ i: 'glock', m: 89, d: 3 }, 1, 0.18),
  order: [
    (m) =>
      section(TOWN_CH, 4, [0.9, 1], 42)
        .mel(pick(m, ['clarinet', 'flute', 'oboe'] as Inst[]), TOWN, 0.56)
        .arp('pizz', 0.4, '. 2 . 3 . 2 . 3', 0.5, 53)
        .low('pizzlow', 0.48, 'r . 5 .', 36)
        .pad('celli', 0.26, 48, 62, 2, { dark: 2800 }),
    (m) =>
      section('Dm | Am | Bb | F/A | Gm | Dm | Bb | Csus4 C', 4, [0.85, 1], 43)
        .mel(pick(m, ['oboe', 'violin', 'clarinet'] as Inst[]), 'A4:1 D5:1 F5:1.5 E5:.5 | E5:2 C5:2 | D5:1 F5:1 Bb5:1.5 A5:.5 | A5:3 F5:1 | G5:1 Bb5:1 A5:1 G5:1 | F5:2 D5:2 | D5:1 F5:1 G5:1 Bb5:1 | A5:2 G5:2', 0.52)
        .arp('harp', 0.38, '0 2 4 5 7 5 4 2', 0.5, 41, { len: 2 })
        .pad('violins', 0.24, 57, 72, 2, { dark: 3000 })
        .low('bass', 0.3, 'r - - -', 29),
    () =>
      section(TOWN_CH, 4, [1, 0.95], 44)
        .mel('violins', TOWN, 0.5)
        .mel('flute', TOWN, 0.34)
        .mel('horn', 'A3:2 C4:2 | C4:2 G3:2 | A3:2 D4:2 | D4:2 F4:2 | F4:2 C4:2 | D4:2 F4:2 | D4:2 Bb3:2 | F4:2 E4:2', 0.36)
        .arp('pizz', 0.36, '. 2 . 3 . 2 . 3', 0.5, 53)
        .low('pizzlow', 0.48, 'r . 5 .', 36)
        .perc('tamb', 0.08, '..o. ..o.', 0.5),
  ],
};

// ------------------------------------------------------------------ дуэль

const DUEL_CH = 'Dm | Dm/F | Gm | A | Bb | Gm | A | Dm';
const DUEL = 'A5:1.5 G#5:.25 A5:.25 F5:1 D5:1 | E5:.5 F5:.5 E5:.5 D5:.5 A4:2 | Bb4:1 D5:1 G5:1.5 F5:.5 | E5:1.5 F5:.25 E5:.25 C#5:2 | D5:1 F5:1 Bb5:1.5 A5:.5 | G5:.5 A5:.5 G5:.5 F5:.5 D5:2 | C#5:1 E5:1 A5:1 G5:1 | F5:1 E5:1 D5:2';
const step = (s: Section, k = 1) =>
  s.low('pizzlow', 0.55 * k, 'r . . 5 r . 5 .', 38).strum('pizz', 0.3 * k, '. . x . . . x .', 0.5, 57, 3, { roll: 0.02 }).perc('frame', 0.32 * k, 'X..o x.o.', 0.5).perc('clave', 0.1 * k, '...x ..x.', 0.5, { h: 0.2 });
const duel: Theme = {
  bpm: 106,
  bar: 4,
  scale: DM5,
  pickup: { lead: 2, make: () => section('A', 2).one({ i: 'timproll', m: 45, d: 1.8, swell: 1.6 }, 0.1, 0.42) },
  enter: () => step(section('Dm | A | Dm', 4, [0.9, 1], 51)).mel('horn', 'D4:1 A4:1 F4:1 D4:1 | E4:2 A3:2 | D4:4', 0.5).one({ i: 'timp', m: 38, d: 2 }, 0, 0.5),
  order: [
    (m) => step(section(DUEL_CH, 4, [0.95, 1.05], 52)).mel(pick(m, ['violin', 'oboe', 'violin'] as Inst[]), DUEL, 0.58).pad('celli', 0.26, 45, 60, 2),
    (m) =>
      step(section('F | C/E | Gm/D | Dm | Bb | F/A | Gm | A', 4, [0.85, 1.1], 53), 0.85)
        .mel(pick(m, ['clarinet', 'flute', 'horn'] as Inst[]), 'A4:1 C5:1 F5:2 | E5:1.5 D5:.5 C5:2 | D5:1 G5:1 Bb5:1 A5:1 | F5:3 D5:1 | F5:1 D5:1 Bb4:2 | C5:1 F5:1 A5:2 | G5:1 Bb5:1 A5:1 G5:1 | E5:2 C#5:2', 0.52, { oct: pick(m, [0, 0, -1]) })
        .pad('violins', 0.26, 57, 72, 2, { dark: 3400 })
        .low('bass', 0.3, 'r - - -', 33),
    () =>
      step(section(DUEL_CH, 4, [1, 1.05], 54), 1.05)
        .mel('violins', DUEL, 0.5)
        .mel('celli', 'D4:2 A3:2 | F3:2 A3:2 | G3:2 Bb3:2 | A3:2 E4:2 | F4:2 D4:2 | D4:2 Bb3:2 | A3:2 C#4:2 | D4:4', 0.5)
        .low('bass', 0.36, 'r - 5 -', 33),
  ],
};

// ------------------------------------------------------------------ логово

const LAIR_CH = 'Dm | Eb/D | Dm | Cm/D | Gm/D | Eb/D | Asus4 A | Dm';
const LAIR = 'A3:1 D4:2 Eb4:1 | F4:1.5 Eb4:.5 D4:2 | A3:1 D4:1.5 Eb4:.5 F4:1 | G4:3 Eb4:1 | Bb4:1.5 A4:.5 G4:1 D4:1 | G4:1.5 F4:.5 Eb4:2 | E4:2 C#4:1 Bb3:1 | A3:4';
/** Пещера дышит: низкий гул, далёкие удары сердца, стекло в темноте. */
const cave = (s: Section, k = 1) => {
  const beats = s.beats;
  for (let b = 0; b < beats; b += 8) s.one({ i: 'didge', m: 38, d: 7.6 }, b, 0.36 * k);
  for (let b = 2; b < beats; b += 16) s.one({ i: 'glass', m: 74, d: 5 }, b, 0.26 * k);
  return s.perc('bassdrum', 0.4 * k, 'X.o..... ........', 0.5).perc('frame', 0.26 * k, '..... .x. ...o ....', 0.5, { h: 0.2 });
};
const lair: Theme = {
  bpm: 72,
  bar: 4,
  needs: 'epic',
  scale: DM5,
  pickup: { lead: 2, make: () => section('Dm', 2).one({ i: 'tremlow', m: 38, d: 1.9, swell: 1.6 }, 0, 0.42).one({ hit: 'cymroll' }, 0.2, 0.16) },
  enter: () =>
    cave(section('Dm | Eb/D | Dm | Eb/D', 4, [1, 0.9], 61))
      .one({ hit: 'gong' }, 0, 0.4)
      .pad('tremlow', 0.32, 45, 60, 2)
      .mel('horn', 'r:4 | r:4 | r:1 A3:1 D4:1 Eb4:1 | F4:2 Eb4:2', 0.4, { dark: 1800 })
      .one({ i: 'bells', m: 62, d: 6 }, 4, 0.24),
  order: [
    () =>
      cave(section(LAIR_CH, 4, [0.9, 1], 62))
        .mel('celli', LAIR, 0.62, { swell: 1.18 })
        .pad('choir', 0.24, 50, 65, 3)
        .arp('harp', 0.32, '. . . 5 . 6 . 7', 0.5, 50, { len: 2.4 })
        .arp('spic', 0.24, '0 . 0 0 . 0 1 .', 0.5, 38, { len: 0.4, h: 0.3 }),
    () =>
      cave(section(LAIR_CH, 4, [0.95, 1.05], 63))
        .mel('violin', LAIR, 0.5, { oct: 1, swell: 1.15 })
        .mel('clarinet', LAIR, 0.34)
        .pad('tremlow', 0.3, 45, 62, 3)
        .arp('spic', 0.28, "0' . 0 0 . 0 1 .", 0.5, 38, { len: 0.4, h: 0.2 })
        .low('bass', 0.4, 'r - - -', 33),
    () =>
      cave(section('Gm/D | Dm | Eb | Bb/D | Cm | Gm/Bb | Asus4 | A', 4, [0.8, 1.1], 64), 0.9)
        .mel('oboe', 'D5:2 Bb4:1 G4:1 | A4:3 F4:1 | G4:1 Bb4:1 Eb5:2 | D5:3 Bb4:1 | C5:1 Eb5:1 D5:1 C5:1 | Bb4:2 G4:2 | A4:2 D5:2 | C#5:4', 0.48)
        .pad('choir', 0.26, 50, 67, 3)
        .arp('vibes', 0.3, '. . 4 . . 5 . .', 0.5, 55, { len: 2.4 })
        .low('bass', 0.4, 'r - - -', 33),
    () =>
      cave(section(LAIR_CH, 4, [1, 1.1], 65), 1.05)
        .mel('horn', LAIR, 0.56)
        .mel('violins', LAIR, 0.4, { oct: 1 })
        .mel('trombone', 'D3:4 | Eb3:2 D3:2 | D3:4 | C3:4 | G3:2 D3:2 | Eb3:4 | A2:4 | D3:4', 0.4)
        .arp('spic', 0.34, "0' . 0 0 3 0 1 .", 0.5, 38, { len: 0.4 })
        .low('bass', 0.44, 'r - - -', 33),
  ],
};

// ------------------------------------------------------------------ дракон

const DRAGON_CH = 'Dm | Eb | Dm | C | Bb | Gm | Eb | A';
/** Голос дракона: тяжёлый шаг вниз; герои отвечают сверху. */
const DRAKE = 'D3:1.5 Eb3:.5 D3:1 A2:1 | G3:1.5 F3:.5 Eb3:2 | D3:1.5 Eb3:.5 F3:1 D3:1 | E3:2 C3:2 | D4:1.5 C4:.5 Bb3:2 | G3:1 Bb3:1 D4:2 | Eb4:1.5 D4:.5 Bb3:2 | C#4:2 A3:2';
const REPLY = 'r:4 | r:2 Bb4:1 D5:1 | A5:1.5 G5:.5 F5:1 D5:1 | G5:2 E5:2 | F5:1 D5:1 F5:1 Bb5:1 | Bb5:1.5 A5:.5 G5:2 | G5:1 Bb5:1 A5:1 G5:1 | A5:4';
const wrath = (s: Section, k = 1) =>
  s
    .arp('spic', 0.42 * k, "0' 0 2 0 3' 0 2 0", 0.5, 38, { len: 0.4 })
    .low('bass', 0.5 * k, 'r - 5 -', 33)
    .perc('bassdrum', 0.5 * k, 'X... ..x. x... ....', 0.5)
    .perc('tom', 0.3 * k, '.... x.o. ..x. x.xx', 0.5, { h: 0.2 });
const dragon: Theme = {
  bpm: 96,
  bar: 4,
  needs: 'epic',
  scale: DM5,
  pickup: { lead: 3, make: () => section('Dm', 3).one({ i: 'timproll', m: 38, d: 2.9, swell: 1.9 }, 0, 0.6).one({ hit: 'cymroll' }, 0, 0.46).one({ i: 'tremlow', m: 38, d: 2.9, swell: 1.8 }, 0, 0.44) },
  // Появление: удар гонга, хор, медь называет дракона
  enter: () =>
    section('Dm | Eb/D | Dm | Eb | Dm | A', 4, [1, 1], 71)
      .one({ hit: 'gong' }, 0, 0.62)
      .one({ hit: 'cymbal' }, 0, 0.4)
      .one({ i: 'timp', m: 38, d: 4 }, 0, 0.8)
      .one({ i: 'timp', m: 38, d: 3 }, 8, 0.7)
      .one({ i: 'timp', m: 38, d: 3 }, 16, 0.7)
      .one({ i: 'timproll', m: 45, d: 3.8, swell: 1.8 }, 20, 0.6)
      .mel('trombone', 'D3:3 A2:1 | Eb3:2 Bb2:2 | D3:1.5 Eb3:.5 F3:1 D3:1 | G3:2 Eb3:2 | D3:4 | C#3:2 A2:2', 0.66)
      .mel('horn', 'D4:3 A3:1 | Eb4:2 Bb3:2 | D4:1.5 Eb4:.5 F4:1 D4:1 | G4:2 Eb4:2 | F4:4 | E4:2 C#4:2', 0.56)
      .pad('choir', 0.46, 50, 69, 3, { swell: 1.25 })
      .pad('tremhi', 0.32, 62, 78, 2)
      .low('bass', 0.5, 'r - - -', 33)
      .one({ i: 'bells', m: 62, d: 6 }, 0, 0.36)
      .one({ i: 'bells', m: 62, d: 6 }, 8, 0.3),
  order: [
    () =>
      wrath(section(DRAGON_CH, 4, [0.98, 1.05], 72))
        .mel('trombone', DRAKE, 0.6)
        .mel('horn', DRAKE, 0.36)
        .mel('violins', REPLY, 0.52)
        .pad('choir', 0.32, 50, 67, 3)
        .one({ i: 'timp', m: 38, d: 3 }, 0, 0.5),
    () =>
      wrath(section(MAIN_CH, 4, [1, 1.1], 73))
        .mel('horn', MAIN, 0.6, { oct: -1 })
        .mel('violins', MAIN, 0.56)
        .mel('trombone', MAIN_2, 0.4, { oct: -1 })
        .pad('choir', 0.36, 53, 70, 3)
        .one({ i: 'timp', m: 38, d: 3 }, 0, 0.5)
        .one({ i: 'timp', m: 45, d: 3 }, 24, 0.42),
    // Затишье: дракон кружит
    () =>
      section('Dm | Dm/C | Bb | A | Dm | Gm/D | Eb | A', 4, [0.65, 1.2], 74)
        .pad('tremhi', 0.3, 62, 78, 3)
        .mel('celli', 'A3:1 D4:2 Eb4:1 | F4:1.5 Eb4:.5 D4:2 | D4:1 F4:1.5 G4:.5 Bb4:1 | A4:2 G4:1 E4:1 | F4:1 A4:2 D5:1 | D5:1.5 C5:.5 Bb4:2 | Bb4:1 G4:1 Eb4:2 | E4:2 C#4:2', 0.6)
        .arp('harp', 0.36, '0 3 5 7 8 7 5 3', 0.5, 38, { len: 1.4 })
        .pad('choir', 0.24, 50, 65, 2)
        .perc('bassdrum', 0.36, 'X....... ........', 0.5)
        .one({ hit: 'cymroll' }, 28, 0.4)
        .one({ i: 'timproll', m: 45, d: 3.8, swell: 1.7 }, 28, 0.42),
    () =>
      wrath(section(DRAGON_CH, 4, [1.02, 1.1], 75), 1.05)
        .mel('trombone', DRAKE, 0.6)
        .mel('trumpet', REPLY, 0.44)
        .mel('violins', REPLY, 0.46)
        .mel('horn', 'A3:4 | G4:2 Bb3:2 | D4:4 | C4:2 G4:2 | F4:4 | D4:2 G4:2 | Bb4:2 G4:2 | E4:2 A4:2', 0.44)
        .pad('choir', 0.34, 50, 67, 3)
        .one({ hit: 'cymbal' }, 0, 0.3)
        .one({ i: 'timp', m: 38, d: 3 }, 0, 0.55),
  ],
};

// ------------------------------------------------------------------ открытый мир

const WORLD_CH = 'D | A/C# | Bm | G | D/F# | G | Em7 | Asus4 A';
const WORLD = 'A4:1 D5:1.5 E5:.5 F#5:1 | E5:3 C#5:1 | D5:1 F#5:1.5 G5:.5 A5:1 | B5:2 A5:1 G5:1 | A5:1.5 G5:.5 F#5:1 D5:1 | G5:1 F#5:1 E5:1 D5:1 | E5:1.5 F#5:.5 G5:1 B4:1 | D5:2 C#5:2';
const WORLD_2 = 'F#4:2 A4:2 | E4:2 A3:2 | B3:2 D4:2 | D4:2 G4:2 | F#4:2 A4:2 | B4:2 G4:2 | G4:2 E4:2 | D4:2 E4:2';
const FAR_CH = 'D | C | G/B | D/A | Bm | F#m | G | Asus4 A';
const FAR = 'D5:2 A4:1 D5:1 | E5:1.5 D5:.5 C5:2 | B4:1 D5:1 G5:2 | F#5:3 E5:1 | D5:1 F#5:1 B5:2 | A5:2 F#5:1 C#5:1 | D5:1 G5:1 B5:1 A5:1 | E5:2 A5:2';
/** Дорога: шаг пиццикато; рядом стая — вступают барабан и низкие струнные. */
const road = (s: Section, k = 1) =>
  s
    .low('pizzlow', 0.46 * k, 'r . 5 .', 38)
    .arp('spic', 0.34 * k, "0' . 2 0 . 2 3 2", 0.5, 38, { len: 0.4, h: 0.45 })
    .perc('frame', 0.4 * k, 'X..o x.oo', 0.5, { h: 0.4 })
    .perc('shaker', 0.12 * k, 'o.x. o.x.', 0.5, { h: 0.15 });
const world: Theme = {
  bpm: 86,
  bar: 4,
  scale: D5,
  pickup: { lead: 2, make: () => section('A', 2).sweep('harp', 2, 2, 45, 11, 0.5) },
  // Рассвет: ре минор поднимается в мажор
  enter: () =>
    section('Dsus2 | G/D | Dsus2 | A/D', 4, [0.75, 1], 81)
      .pad('violins', 0.34, 57, 76, 3)
      .pad('celli', 0.36, 45, 60, 2)
      .arp('harp', 0.42, '0 2 4 5 7 5 4 2', 0.5, 38, { len: 2 })
      .mel('horn', 'A3:1 D4:3 | B3:1 D4:1 G4:2 | A3:1 D4:1 E4:1 F#4:1 | E4:4', 0.46)
      .one({ i: 'glock', m: 90, d: 3 }, 0, 0.2),
  order: [
    (m) =>
      road(section(WORLD_CH, 4, [0.9, 1], 82))
        .mel(pick(m, ['flute', 'recorder', 'oboe'] as Inst[]), WORLD, 0.6)
        .arp('harp', 0.38, '0 2 4 5 7 5 4 2', 0.5, 38, { len: 2 })
        .pad('celli', 0.32, 45, 62, 2)
        .low('bass', 0.3, 'r - - -', 33),
    (m) =>
      road(section(FAR_CH, 4, [0.9, 1.05], 83))
        .mel(pick(m, ['horn', 'violin', 'clarinet'] as Inst[]), FAR, 0.54, { oct: pick(m, [-1, 0, 0]) })
        .pad('violins', 0.32, 57, 76, 3)
        .arp('harp', 0.36, '0 3 5 7 8 7 5 3', 0.5, 38, { len: 2 })
        .low('bass', 0.36, 'r - - -', 33),
    () =>
      road(section(WORLD_CH, 4, [1, 1.08], 84))
        .mel('violins', WORLD, 0.6, { swell: 1.18 })
        .mel('horn', WORLD_2, 0.44)
        .mel('flute', WORLD, 0.26, { oct: 1 })
        .arp('harp', 0.4, '0 2 4 5 7 8 7 5', 0.5, 38, { len: 2 })
        .low('bass', 0.4, 'r - 5 -', 33)
        .one({ i: 'glock', m: 86, d: 3 }, 0, 0.22)
        .one({ i: 'timp', m: 38, d: 3 }, 0, 0.26),
    // Вечер в пути: просторно и тихо
    (m) =>
      section('Gmaj7 | D/F# | Em7 | D | Gmaj7 | A | Bm | Asus4 A', 4, [0.8, 0.85], 85)
        .arp('vibes', 0.34, '2 4 5 4 6 5 4 2', 0.5, 55, { len: 2.4 })
        .mel(pick(m, ['oboe', 'recorder', 'violin'] as Inst[]), 'r:1 B4:1 D5:1 F#5:1 | A5:3 F#5:1 | G5:1.5 F#5:.5 E5:1 B4:1 | D5:4 | r:1 D5:1 F#5:1 B5:1 | A5:2 E5:2 | F#5:1.5 E5:.5 D5:2 | E5:4', 0.58)
        .pad('celli', 0.34, 45, 64, 3)
        .low('bass', 0.3, 'r - - -', 33)
        .perc('frame', 0.3, 'x..o x.o.', 0.5, { h: 0.45 })
        .arp('spic', 0.3, '0 . 2 0 . 2 3 2', 0.5, 38, { len: 0.4, h: 0.5 }),
  ],
};

// ------------------------------------------------------------------ вечер перед осадой

const PREP_CH = 'Gm | Dm/F | Eb | Bb/D | Cm | Gm/Bb | Dsus4 | D';
const PREP = 'D4:1 G4:1.5 A4:.5 Bb4:1 | A4:3 F4:1 | G4:1 Bb4:1.5 C5:.5 D5:1 | F5:2 D5:2 | Eb5:1.5 D5:.5 C5:1 G4:1 | Bb4:1.5 A4:.5 G4:2 | A4:2 G4:2 | F#4:4';
const prep: Theme = {
  bpm: 74,
  bar: 4,
  scale: GM5,
  pickup: { lead: 1, make: () => section('D', 1).sweep('harp', 1, 1, 50, 5, 0.36) },
  enter: () => section('Gm | Ebmaj7/G', 4, [0.8, 0.9], 91).pad('celli', 0.42, 43, 62, 3).arp('harp', 0.36, '0 . 4 . 5 . 4 .', 0.5, 43, { len: 2.4 }).perc('frame', 0.24, 'x....... o...o...', 0.5),
  order: [
    () =>
      section(PREP_CH, 4, [0.9, 1], 92)
        .mel('horn', PREP, 0.54, { dark: 3400 })
        .pad('celli', 0.36, 43, 60, 2)
        .arp('harp', 0.36, '0 2 4 5 7 5 4 2', 0.5, 43, { len: 2 })
        .low('bass', 0.36, 'r - - -', 33)
        .perc('snare', 0.1, 'o....... ....oo.o', 0.5),
    () =>
      section(PREP_CH, 4, [0.9, 1.08], 93)
        .mel('violin', PREP, 0.5, { oct: 1 })
        .mel('clarinet', 'Bb3:2 D4:2 | D4:2 A3:2 | Bb3:2 G3:2 | D4:2 F4:2 | G4:2 Eb4:2 | D4:2 Bb3:2 | D4:2 D4:2 | D4:4', 0.36)
        .pad('violins', 0.24, 57, 72, 2, { dark: 2800 })
        .low('pizzlow', 0.5, 'r . 5 .', 36)
        .low('bass', 0.36, 'r - - -', 33)
        .perc('snare', 0.12, 'x...o... x..ox.oo', 0.5)
        .perc('frame', 0.26, 'x....... x.......', 0.5),
  ],
};

// ------------------------------------------------------------------ осада

const MARCH_CH = 'Dm | C | Dm | G/D | Bb | F/A | Gm | A';
const MARCH = 'D4:1 A4:1 A4:.667 G4:.333 F4:1 | G4:1 E4:1 C4:2 | D4:1 F4:1 A4:.667 B4:.333 C5:1 | B4:2 G4:2 | D5:1.667 C5:.333 Bb4:1 F4:1 | C5:1.667 Bb4:.333 A4:2 | Bb4:1 A4:1 G4:1 D4:1 | E4:2 A4:2';
/** Марш триолями: сапоги, знамёна, строевой барабан вполголоса. */
const march = (s: Section, k = 1) =>
  s
    .perc('snare', 0.2 * k, 'X..x.o X..x.. X..x.o x.xx.x', 1 / 3)
    .perc('bassdrum', 0.42 * k, 'X.....x.....', 1 / 3)
    .arp('spic', 0.38 * k, "0' . 0 2 . 0 3' . 2 2 . 0", 1 / 3, 38, { len: 0.3 })
    .low('bass', 0.44 * k, 'r - 5 -', 33);
const siege: Theme = {
  bpm: 96,
  bar: 4,
  needs: 'epic',
  scale: DM5,
  pickup: { lead: 2, make: () => section('A', 2).one({ i: 'timproll', m: 45, d: 1.9, swell: 1.7 }, 0, 0.5).perc('snare', 0.24, 'o.oo.oxxxxxx', 1 / 6) },
  enter: (m) => {
    const s = march(section('Dm | C | Dm | A', 4, [0.95, 1], 101))
      .mel('trumpet', 'A4:.667 A4:.333 D5:2 A4:1 | G4:1 E4:1 G4:2 | A4:.667 A4:.333 D5:1 E5:1 F5:1 | E5:4', 0.5)
      .mel('horn', 'F4:1 A4:2 F4:1 | E4:2 C4:2 | F4:2 A4:2 | A4:4', 0.46)
      .one({ i: 'timp', m: 38, d: 3 }, 0, 0.6)
      .one({ i: 'timp', m: 45, d: 3 }, 12, 0.5)
      .one({ hit: 'cymbal' }, 0, 0.34);
    if (m.final) s.pad('choir', 0.4, 50, 69, 3).one({ hit: 'gong' }, 0, 0.4);
    return s;
  },
  order: [
    (m) => {
      const s = march(section(MARCH_CH, 4, [0.95, 1.02], 102)).mel('horn', MARCH, 0.6).mel('celli', MARCH, 0.46, { oct: -1 }).pad('violins', 0.26, 57, 74, 2);
      return m.final ? s.pad('choir', 0.3, 50, 67, 3) : s;
    },
    (m) =>
      march(section(MAIN_CH, 4, [0.98, 1.08], 103))
        .mel('violins', MAIN, 0.58)
        .mel(m.final ? 'trumpet' : 'horn', MAIN, 0.42, { oct: -1 })
        .mel('trombone', MAIN_2, 0.34, { oct: -1 })
        .pad('choir', m.final ? 0.36 : 0.24, 53, 70, 3)
        .one({ i: 'timp', m: 38, d: 3 }, 0, 0.44),
    () =>
      section('Dm | Gm/D | Eb | Bb/D | Gm | Dm/F | Asus4 | A', 4, [0.7, 1.15], 104)
        .mel('oboe', 'A4:1 D5:1.5 E5:.5 F5:1 | D5:3 Bb4:1 | G4:1 Bb4:1 Eb5:2 | D5:2 F5:2 | G5:1.5 F5:.5 D5:2 | F5:1 E5:1 D5:1 A4:1 | D5:2 E5:2 | C#5:4', 0.5)
        .pad('tremlow', 0.34, 45, 62, 3)
        .perc('snare', 0.12, 'o..o.o o..o.. o..o.o o.oo.o', 1 / 3)
        .perc('bassdrum', 0.3, 'X...........', 1 / 3)
        .low('pizzlow', 0.5, 'r . 5 .', 38)
        .one({ hit: 'cymroll' }, 28, 0.36),
    (m) => {
      const s = march(section(MARCH_CH, 4, [1.02, 1.08], 105), 1.05).mel('trumpet', MARCH, 0.46).mel('horn', MARCH, 0.5).mel('violins', 'A5:2 D5:2 | E5:2 G5:2 | F5:2 A5:2 | G5:2 D5:2 | F5:2 D5:2 | C5:2 F5:2 | D5:2 G5:2 | E5:2 C#5:2', 0.3).one({ hit: 'cymbal' }, 0, 0.28);
      return m.final ? s.pad('choir', 0.36, 50, 67, 3) : s;
    },
  ],
};

// ------------------------------------------------------------------ итоги

const win: Theme = {
  bpm: 76,
  bar: 4,
  scale: D5,
  pickup: { lead: 2, make: () => section('A', 2).sweep('harp', 2, 2, 45, 11, 0.55).one({ i: 'timproll', m: 45, d: 1.8, swell: 1.8 }, 0.1, 0.4) },
  enter: () =>
    section('D | G/D | A/D | D', 4, [1.1, 1], 111)
      .mel('horn', 'A3:1 D4:1.5 E4:.5 F#4:1 | G4:1.5 A4:.5 B4:2 | A4:1 C#5:1 E5:2 | D5:4', 0.6)
      .mel('violins', 'A4:1 D5:1.5 E5:.5 F#5:1 | G5:1.5 A5:.5 B5:2 | A5:3 G5:1 | F#5:4', 0.56)
      .pad('celli', 0.46, 45, 62, 3)
      .low('bass', 0.48, 'r - r -', 33)
      .arp('harp', 0.44, '0 2 4 5 7 8 7 5', 0.5, 38, { len: 2 })
      .one({ i: 'timp', m: 38, d: 3 }, 0, 0.6)
      .one({ i: 'timp', m: 38, d: 3 }, 12, 0.5)
      .one({ hit: 'cymbal' }, 0, 0.36)
      .one({ i: 'glock', m: 90, d: 3 }, 0, 0.3)
      .one({ i: 'glock', m: 93, d: 3 }, 12, 0.28),
  order: [
    () =>
      section(WORLD_CH, 4, [1, 1.05], 112)
        .mel('violins', WORLD, 0.58, { swell: 1.18 })
        .mel('horn', WORLD_2, 0.46)
        .mel('flute', WORLD, 0.3, { oct: 1 })
        .arp('harp', 0.42, '0 2 4 5 7 8 7 5', 0.5, 38, { len: 2 })
        .low('bass', 0.42, 'r - 5 -', 33),
    () =>
      section('Gmaj7 | D/F# | Em7 | D | Gmaj7 | A | Bm | Asus4 A', 4, [0.85, 0.85], 113)
        .arp('harp', 0.42, '0 2 4 5 7 5 4 2', 0.5, 38, { len: 2.4 })
        .mel('oboe', 'r:1 B4:1 D5:1 F#5:1 | A5:3 F#5:1 | G5:1.5 F#5:.5 E5:1 B4:1 | D5:4 | r:1 D5:1 F#5:1 B5:1 | A5:2 E5:2 | F#5:1.5 E5:.5 D5:2 | E5:4', 0.58)
        .pad('celli', 0.36, 45, 64, 3)
        .low('bass', 0.32, 'r - - -', 33),
  ],
};

const lose: Theme = {
  bpm: 60,
  bar: 4,
  scale: DM5,
  enter: () => section('Dm | Am/C', 4, [0.9, 0.9], 121).pad('celli', 0.44, 45, 62, 3).arp('harp', 0.4, '0 . 4 . 5 . 4 .', 0.5, 38, { len: 3 }).one({ i: 'timp', m: 38, d: 4 }, 0, 0.36),
  order: [
    () =>
      section(MAIN_CH, 4, [0.85, 0.9], 122)
        .mel('celli', MAIN, 0.58, { oct: -1, swell: 1.2 })
        .arp('harp', 0.38, '0 . 4 . 7 . 4 .', 0.5, 38, { len: 3 })
        .pad('violins', 0.24, 57, 72, 2, { dark: 2400 })
        .low('bass', 0.32, 'r - - -', 33),
    () =>
      section(BRIDGE_CH, 4, [0.8, 0.95], 123)
        .mel('violin', BRIDGE, 0.44)
        .mel('celli', BRIDGE_2, 0.4)
        .arp('harp', 0.36, '0 . 4 . 6 . 4 .', 0.5, 38, { len: 3 })
        .low('bass', 0.32, 'r - - -', 33),
  ],
};

export const THEMES: Record<Exclude<MusicKind, 'none'>, Theme> = { title, camp, battle, boss, tavern, town, duel, lair, dragon, world, prep, siege, win, lose };
