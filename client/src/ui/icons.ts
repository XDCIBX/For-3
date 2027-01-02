import type { HeroClass, Rarity } from '@game/shared';
import { alchSkillIcon, perkIcon } from './perkIcons';

const O = 'stroke="#2a1b14" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"';

const METAL: Record<Rarity, [string, string]> = {
  common: ['#e4eaee', '#a8b4bd'],
  rare: ['#bfe6ff', '#4aa8ff'],
  epic: ['#ecd4ff', '#a85cff'],
  legendary: ['#fff1b0', '#ffb321'],
  relic: ['#ffb4a8', '#d0141a'],
};
const CLOTH: Record<Rarity, string> = { common: '#a07a52', rare: '#3f78d0', epic: '#7b3fc6', legendary: '#d2493a', relic: '#7a0c14' };

let uid = 0;
function svg(body: string, defs = ''): string {
  return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" class="ico"><defs>${defs}</defs>${body}</svg>`;
}
function grad(id: string, a: string, b: string) {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
}

/** Плоский значок — подмена, пока не готов объёмный: у новых вещей берётся рисунок ближайшей по виду. */
const LIKE: Record<string, string> = {
  spear: 'glaives', flail: 'hammer', spellblade: 'sword', astrolabe: 'orb', harpbow: 'bow', repeater: 'crossbow', chakrams: 'warblades', katars: 'daggers', lantern: 'bell', drum: 'bell',
  gauntlets: 'knuckles', boneclubs: 'hammer', multigun: 'handcannon', harpoon: 'blunderbuss', greathelm: 'helm', hornhelm: 'helm', skullhelm: 'helm', circlet: 'helm', scale: 'plate', coat: 'leather',
  harness: 'leather', furboots: 'boots', spurs: 'boots', torc: 'amulet', vial: 'talisman', signet: 'ring', serpent: 'band', kukris: 'dirks', parriers: 'dirks', knitpins: 'dirks', shards: 'dirks',
  gourd: 'potion', retort: 'potion', ewer: 'potion', mortar: 'potion', atomizer: 'potion',
};

export function itemIcon(id: string, rarity: Rarity): string {
  const tpl = LIKE[id] ?? id;
  const g = `g${uid++}`;
  const [m1, m2] = METAL[rarity];
  const defs = grad(g, m1, m2);
  const M = `url(#${g})`;
  const cloth = CLOTH[rarity];
  const wood = '#9a6a3a';
  const gold = '#ffc93c';
  switch (tpl) {
    case 'sword':
      return svg(
        `<g transform="rotate(45 32 32)"><path d="M27 42 V12 L32 4 L37 12 V42 Z" fill="${M}" ${O}/><path d="M32 8 V40" stroke="#fff" stroke-opacity=".6" stroke-width="2"/><rect x="17" y="41" width="30" height="6" rx="3" fill="${gold}" ${O}/><rect x="29" y="47" width="6" height="10" fill="#6a4024" ${O}/><circle cx="32" cy="60" r="3.5" fill="${gold}" ${O}/></g>`,
        defs,
      );
    case 'axe':
      return svg(
        `<g transform="rotate(30 32 32)"><rect x="29" y="6" width="6" height="54" rx="3" fill="${wood}" ${O}/><path d="M33 10 C48 6 56 14 54 30 C48 26 40 26 33 28 Z" fill="${M}" ${O}/><path d="M31 12 C22 12 18 18 18 24 C22 22 27 22 31 24 Z" fill="${M}" ${O}/></g>`,
        defs,
      );
    case 'hammer':
      return svg(`<g transform="rotate(35 32 32)"><rect x="29" y="18" width="6" height="42" rx="3" fill="${wood}" ${O}/><rect x="14" y="6" width="36" height="18" rx="4" fill="${M}" ${O}/><rect x="14" y="12" width="36" height="5" fill="${gold}"/></g>`, defs);
    case 'staff':
      return svg(
        `<rect x="29" y="18" width="6" height="44" rx="3" fill="${wood}" ${O} transform="rotate(20 32 40)"/><circle cx="40" cy="14" r="10" fill="${M}" ${O}/><circle cx="37" cy="11" r="3" fill="#fff" opacity=".8"/><path d="M30 20 L33 14 M50 20 L46 14" ${O} fill="none"/>`,
        defs,
      );
    case 'wand':
      return svg(
        `<rect x="29" y="22" width="5" height="36" rx="2.5" fill="#efe2c2" ${O} transform="rotate(35 32 40)"/><path d="M42 6 L45 14 L54 15 L47 20 L49 29 L42 24 L35 29 L37 20 L30 15 L39 14 Z" fill="${M}" ${O}/>`,
        defs,
      );
    // Спутники (и силуэт лапы для пустой ячейки)
    case 'companion':
    case 'hound':
      return svg(
        `<ellipse cx="32" cy="42" rx="14" ry="12" fill="${tpl === 'hound' ? '#a86f3c' : M}" ${O}/><ellipse cx="14" cy="28" rx="6" ry="8" fill="${tpl === 'hound' ? '#a86f3c' : M}" ${O}/><ellipse cx="25" cy="17" rx="6" ry="8.5" fill="${tpl === 'hound' ? '#a86f3c' : M}" ${O}/><ellipse cx="39" cy="17" rx="6" ry="8.5" fill="${tpl === 'hound' ? '#a86f3c' : M}" ${O}/><ellipse cx="50" cy="28" rx="6" ry="8" fill="${tpl === 'hound' ? '#a86f3c' : M}" ${O}/>`,
        defs,
      );
    case 'livingbook':
      return svg(`<path d="M32 18 C24 11 12 11 6 14 V48 C12 45 24 45 32 52 C40 45 52 45 58 48 V14 C52 11 40 11 32 18 Z" fill="#f6ead0" ${O}/><path d="M32 18 V52 M13 23 H25 M13 31 H25 M39 23 H51 M39 31 H51" stroke="#6a2ec0" stroke-width="3" fill="none"/>`, defs);
    case 'falcon':
      return svg(`<path d="M32 26 C24 10 10 8 3 12 C8 18 10 28 22 34 L26 50 L32 58 L38 50 L42 34 C54 28 56 18 61 12 C54 8 40 10 32 26 Z" fill="#c8502c" ${O}/><circle cx="32" cy="24" r="6" fill="#4a1c18" ${O}/>`, defs);
    case 'abyssaura':
      return svg(`<ellipse cx="32" cy="48" rx="25" ry="9" fill="none" stroke="#3cff7c" stroke-width="5"/><path d="M12 46 C8 30 18 28 18 14 C28 24 26 30 32 8 C40 24 38 28 48 18 C46 30 56 32 52 46 C46 52 18 52 12 46 Z" fill="#1fe06a" fill-opacity=".85" ${O}/>`, defs);
    case 'ancestors':
      return svg(`<path d="M18 22 L10 4 M18 22 L4 14 M46 22 L54 4 M46 22 L60 14" fill="none" stroke="#c8a878" stroke-width="5" stroke-linecap="round"/><path d="M14 24 C14 14 50 14 50 24 C50 44 42 58 32 60 C22 58 14 44 14 24 Z" fill="#eee0c4" ${O}/><circle cx="24" cy="32" r="5" fill="#2ab8e0" ${O}/><circle cx="40" cy="32" r="5" fill="#2ab8e0" ${O}/>`, defs);
    case 'bloodmoon':
      return svg(`<circle cx="32" cy="32" r="22" fill="#c8382a" ${O}/><circle cx="24" cy="25" r="5" fill="#7a1418"/><circle cx="40" cy="36" r="6" fill="#7a1418"/><circle cx="28" cy="43" r="3" fill="#7a1418"/><ellipse cx="32" cy="34" rx="30" ry="8" fill="none" stroke="#ff9a70" stroke-width="3" transform="rotate(-18 32 32)"/>`, defs);
    case 'copperbot':
      return svg(`<path d="M10 10 H54 M32 10 V20" stroke="#8a8e96" stroke-width="5" stroke-linecap="round"/><circle cx="32" cy="38" r="19" fill="#d07a44" ${O}/><circle cx="32" cy="36" r="10" fill="#ffc93c" ${O}/><circle cx="32" cy="36" r="4" fill="#2a1b14"/>`, defs);
    case 'orb':
      return svg(
        `<path d="M20 56 H44 L40 48 H24 Z" fill="${wood}" ${O}/><circle cx="32" cy="28" r="19" fill="${M}" ${O}/><path d="M22 30 C26 18 40 18 42 28 C40 36 30 36 32 28" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="3"/><circle cx="25" cy="20" r="4" fill="#fff" opacity=".85"/>`,
        defs,
      );
    case 'glaives':
      return svg(
        `<g transform="rotate(-20 32 32)"><path d="M30 44 V12 L36 4 L37 14 V44 Z" fill="${M}" ${O}/><path d="M30 40 C14 38 10 24 16 14 C18 24 24 30 30 30 Z" fill="${M}" ${O}/><path d="M17 16 C16 26 22 34 30 36" fill="none" stroke="#5a92ff" stroke-width="2.5"/><rect x="27" y="44" width="12" height="5" rx="2" fill="${gold}" ${O}/><rect x="30" y="49" width="6" height="10" fill="#2c2733" ${O}/></g>`,
        defs,
      );
    case 'daggers':
      return svg(
        `<g transform="rotate(35 32 32)"><path d="M23 38 V14 L26 8 L29 14 V38 Z" fill="${M}" ${O}/><rect x="18" y="37" width="16" height="4" rx="2" fill="${gold}" ${O}/><rect x="24" y="41" width="4" height="10" fill="#4a3020" ${O}/></g><g transform="rotate(-35 32 32)"><path d="M35 38 V14 L38 8 L41 14 V38 Z" fill="${M}" ${O}/><rect x="30" y="37" width="16" height="4" rx="2" fill="${gold}" ${O}/><rect x="36" y="41" width="4" height="10" fill="#4a3020" ${O}/></g>`,
        defs,
      );
    case 'warblades':
      return svg(
        `<g transform="rotate(30 32 32)"><path d="M29 44 C28 30 30 18 40 6 C42 18 38 30 36 44 Z" fill="${M}" ${O}/><path d="M30 34 L25 32 M30 26 L25 23 M32 18 L27 15" ${O}/><rect x="24" y="43" width="18" height="5" rx="2" fill="${gold}" ${O}/><rect x="30" y="48" width="6" height="11" fill="#5a2a2a" ${O}/></g>`,
        defs,
      );
    case 'tome':
      return svg(
        `<rect x="12" y="10" width="38" height="46" rx="4" fill="${M}" ${O}/><rect x="46" y="13" width="7" height="40" fill="#f3ead2" ${O}/><rect x="12" y="10" width="7" height="46" fill="#2a1b14" opacity=".35"/><circle cx="32" cy="32" r="9" fill="none" stroke="#6ff0ff" stroke-width="3.5"/><circle cx="32" cy="32" r="3.5" fill="#6ff0ff"/><rect x="46" y="28" width="9" height="8" rx="2" fill="${gold}" ${O}/>`,
        defs,
      );
    case 'totemstaff':
      return svg(
        `<rect x="29" y="26" width="6" height="36" rx="3" fill="${wood}" ${O}/><rect x="23" y="16" width="18" height="14" rx="3" fill="#8a5a2b" ${O}/><circle cx="28" cy="22" r="2" fill="#c9343a"/><circle cx="36" cy="22" r="2" fill="#c9343a"/><path d="M22 10 C22 0 42 0 42 10 C42 16 22 16 22 10 Z" fill="#f3ead2" ${O}/><circle cx="28" cy="9" r="2.5" fill="${M}"/><circle cx="36" cy="9" r="2.5" fill="${M}"/><path d="M20 6 L12 2 M44 6 L52 2" ${O}/><path d="M24 30 L18 44" stroke="#e94b3c" stroke-width="4" stroke-linecap="round"/><path d="M40 30 L46 44" stroke="#2ab8c8" stroke-width="4" stroke-linecap="round"/>`,
        defs,
      );
    case 'bell':
      return svg(
        `<rect x="29" y="40" width="6" height="20" rx="3" fill="#5a3a22" ${O}/><path d="M18 40 C18 22 24 12 32 12 C40 12 46 22 46 40 Z" fill="${M}" ${O}/><rect x="14" y="38" width="36" height="6" rx="3" fill="${gold}" ${O}/><circle cx="32" cy="47" r="4" fill="#6ff0ff" ${O}/><circle cx="32" cy="9" r="4" fill="${gold}" ${O}/><path d="M24 22 C26 18 28 17 30 16" stroke="#fff" stroke-opacity=".7" stroke-width="3" fill="none"/>`,
        defs,
      );
    case 'dirks':
      return svg(
        [[-38, 24], [38, 40]].map(([r, x]) => `<g transform="translate(${x} 32) rotate(${r})"><path d="M0 -27 L6 -13 L5 7 H-5 L-6 -13 Z" fill="${M}" ${O}/><path d="M0 -21 V5" stroke="#fff" stroke-opacity=".6" stroke-width="2"/><rect x="-11" y="6" width="22" height="5" rx="2" fill="${gold}" ${O}/><rect x="-3.5" y="11" width="7" height="12" fill="#3a4478" ${O}/><circle cy="27" r="4" fill="none" ${O}/></g>`).join(''),
        defs,
      );
    case 'claws':
      return svg(
        `<rect x="18" y="38" width="28" height="18" rx="5" fill="#5a3a24" ${O}/><rect x="18" y="38" width="28" height="5" fill="${gold}"/><path d="M22 38 C18 26 18 14 24 6 C26 16 28 26 28 38 Z" fill="${M}" ${O}/><path d="M30 38 C28 24 30 12 36 4 C37 16 37 26 36 38 Z" fill="${M}" ${O}/><path d="M38 38 C38 26 40 16 46 10 C46 20 44 30 44 38 Z" fill="${M}" ${O}/>`,
        defs,
      );
    case 'knuckles':
      return svg(
        `<rect x="10" y="28" width="44" height="16" rx="8" fill="${M}" ${O}/><circle cx="18" cy="36" r="4" fill="#2a1b14"/><circle cx="28" cy="36" r="4" fill="#2a1b14"/><circle cx="38" cy="36" r="4" fill="#2a1b14"/><circle cx="48" cy="36" r="4" fill="#2a1b14"/><g fill="#fff6e0" ${O}><path d="M14 28 L18 12 L22 28 Z"/><path d="M25 28 L28 8 L32 28 Z"/><path d="M35 28 L38 12 L41 28 Z"/><path d="M45 28 L48 16 L51 28 Z"/></g><rect x="18" y="44" width="28" height="12" rx="4" fill="#5a3a24" ${O}/>`,
        defs,
      );
    case 'sickles':
      return svg(
        `<rect x="28" y="38" width="7" height="22" rx="3" fill="#5a3a24" ${O}/><path d="M32 40 C14 38 8 18 22 6 C20 20 28 30 46 30 C42 36 38 40 32 40 Z" fill="${M}" ${O}/><path d="M22 10 C20 22 28 30 42 31" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2.5"/>`,
        defs,
      );
    case 'blunderbuss':
    case 'handcannon':
    case 'runerifle': {
      const flare = tpl === 'blunderbuss' ? `<path d="M50 10 L60 4 L60 20 Z" fill="${gold}" ${O}/>` : tpl === 'handcannon' ? `<rect x="46" y="8" width="10" height="14" rx="3" fill="${gold}" ${O}/>` : `<path d="M24 22 H44" stroke="#7ae0ff" stroke-width="3"/>`;
      const bw = tpl === 'handcannon' ? 12 : 7;
      return svg(
        `<g transform="rotate(-30 32 32)"><path d="M6 40 L22 34 L24 46 L10 54 Z" fill="${wood}" ${O}/><rect x="18" y="${16 - bw / 2 + 12}" width="38" height="${bw}" rx="3" fill="${M}" ${O}/>${flare}<rect x="20" y="32" width="18" height="6" fill="${wood}" ${O}/><path d="M26 40 C26 46 32 46 32 40" fill="none" ${O}/></g>`,
        defs,
      );
    }
    case 'bow':
    case 'recurve':
      return svg(
        tpl === 'bow'
          ? `<path d="M20 6 C50 14 50 50 20 58" fill="none" stroke="#2a1b14" stroke-width="9" stroke-linecap="round"/><path d="M20 6 C50 14 50 50 20 58" fill="none" stroke="${M}" stroke-width="5" stroke-linecap="round"/><path d="M20 6 V58" stroke="#f5f0e0" stroke-width="2"/><path d="M12 32 H54" ${O}/><path d="M54 32 L46 27 M54 32 L46 37" ${O} fill="none"/>`
          : `<path d="M22 6 C14 12 38 14 40 32 C38 50 14 52 22 58" fill="none" stroke="#2a1b14" stroke-width="9" stroke-linecap="round"/><path d="M22 6 C14 12 38 14 40 32 C38 50 14 52 22 58" fill="none" stroke="${M}" stroke-width="5" stroke-linecap="round"/><path d="M22 6 L22 58" stroke="#f5f0e0" stroke-width="2"/>`,
        defs,
      );
    case 'crossbow':
      return svg(
        `<rect x="28" y="16" width="8" height="44" rx="3" fill="${wood}" ${O}/><path d="M8 26 C20 12 44 12 56 26" fill="none" stroke="#2a1b14" stroke-width="9" stroke-linecap="round"/><path d="M8 26 C20 12 44 12 56 26" fill="none" stroke="${M}" stroke-width="5" stroke-linecap="round"/><path d="M8 26 L32 32 L56 26" stroke="#f5f0e0" stroke-width="2" fill="none"/><path d="M32 4 V30" ${O}/><path d="M32 4 L28 10 M32 4 L36 10" ${O} fill="none"/>`,
        defs,
      );
    case 'helm':
      return svg(
        `<path d="M10 40 C10 16 54 16 54 40 L54 46 L10 46 Z" fill="${M}" ${O}/><rect x="8" y="42" width="48" height="8" rx="3" fill="${gold}" ${O}/><rect x="29" y="30" width="6" height="22" fill="${M}" ${O}/><path d="M10 32 C2 26 4 14 8 10 C10 18 14 22 16 24" fill="#fff2d6" ${O}/><path d="M54 32 C62 26 60 14 56 10 C54 18 50 22 48 24" fill="#fff2d6" ${O}/>`,
        defs,
      );
    case 'hood':
      return svg(`<path d="M32 4 C14 6 8 22 10 40 L16 58 H48 L54 40 C56 22 50 6 32 4 Z" fill="${cloth}" ${O}/><path d="M32 18 C22 18 18 28 20 40 C24 46 40 46 44 40 C46 28 42 18 32 18 Z" fill="#3a2418" ${O}/><circle cx="27" cy="34" r="2.5" fill="#ffe14a"/><circle cx="37" cy="34" r="2.5" fill="#ffe14a"/>`);
    case 'plate':
      return svg(
        `<path d="M14 12 L24 8 C26 14 38 14 40 8 L50 12 L58 24 L50 30 L48 56 H16 L14 30 L6 24 Z" fill="${M}" ${O}/><path d="M32 16 V54" stroke="#2a1b14" stroke-width="2.5"/><path d="M20 36 H44" stroke="${gold}" stroke-width="4"/>`,
        defs,
      );
    case 'robe':
      return svg(`<path d="M22 6 H42 L46 22 L56 58 H8 L18 22 Z" fill="${cloth}" ${O}/><rect x="17" y="24" width="30" height="6" fill="${gold}" ${O}/><path d="M32 6 V22" stroke="#2a1b14" stroke-width="2.5"/><path d="M14 54 H50" stroke="${gold}" stroke-width="3"/>`);
    case 'leather':
      return svg(`<path d="M16 10 L26 6 L32 14 L38 6 L48 10 L56 24 L48 28 L48 56 H16 L16 28 L8 24 Z" fill="${cloth}" ${O}/><path d="M32 14 V56" stroke="#2a1b14" stroke-width="2.5"/><circle cx="28" cy="24" r="2" fill="${gold}"/><circle cx="28" cy="34" r="2" fill="${gold}"/><circle cx="28" cy="44" r="2" fill="${gold}"/><rect x="16" y="40" width="32" height="5" fill="#5a3a22"/>`);
    case 'boots':
      return svg(`<path d="M20 6 H38 V36 L54 42 C58 46 56 54 50 54 H16 C14 46 18 40 20 36 Z" fill="${cloth}" ${O}/><rect x="18" y="12" width="22" height="6" fill="${gold}" ${O}/><path d="M14 54 H54" ${O}/>${rarity === 'legendary' || rarity === 'epic' ? `<path d="M20 14 C10 8 6 16 8 22 C12 20 16 20 20 22 Z" fill="#fff" ${O}/>` : ''}`);
    case 'greaves':
      return svg(`<path d="M20 6 H40 V38 L54 44 C58 48 56 56 50 56 H14 C12 48 16 42 20 38 Z" fill="${M}" ${O}/><path d="M20 18 H40 M20 28 H40" stroke="#2a1b14" stroke-width="2.5"/><circle cx="30" cy="46" r="4" fill="${gold}" ${O}/>`, defs);
    case 'amulet':
      return svg(`<path d="M14 8 C14 26 22 32 32 34 C42 32 50 26 50 8" fill="none" stroke="${gold}" stroke-width="4"/><path d="M32 30 L44 42 L32 58 L20 42 Z" fill="${M}" ${O}/><path d="M32 34 L38 42 L32 50" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2"/>`, defs);
    case 'potion':
      return svg(`<path d="M25 6 H39 V12 H36 V23 C48 27 54 36 54 44 C54 54 45 59 32 59 C19 59 10 54 10 44 C10 36 16 27 28 23 V12 H25 Z" fill="#e6fbf6" ${O}/><path d="M14 41 C20 37 26 44 33 41 C40 38 45 42 50 40 C52 51 44 55 32 55 C20 55 12 51 14 41 Z" fill="${M}"/><circle cx="26" cy="48" r="2.6" fill="#fff" opacity=".85"/><circle cx="37" cy="46" r="1.9" fill="#fff" opacity=".85"/><path d="M26 15 H38" stroke="${gold}" stroke-width="4"/>`, defs);
    case 'axolotl':
      return svg(`<circle cx="32" cy="32" r="27" fill="#a8ece0" ${O}/><path d="M12 24 L4 16 M11 31 L2 30 M13 38 L5 44 M52 24 L60 16 M53 31 L62 30 M51 38 L59 44" stroke="#e8506a" stroke-width="5" stroke-linecap="round"/><path d="M12 32 C12 20 22 17 32 17 C42 17 52 20 52 32 C52 43 42 46 32 46 C22 46 12 43 12 32 Z" fill="#f8c8cc" ${O}/><circle cx="21" cy="30" r="3" fill="#1a1420"/><circle cx="43" cy="30" r="3" fill="#1a1420"/><path d="M22 37 C27 42 37 42 42 37" fill="none" stroke="#a8455a" stroke-width="2.6" stroke-linecap="round"/><path d="M15 15 C19 10 25 8 30 8" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" opacity=".9"/>`);
    case 'talisman':
      return svg(`<path d="M14 8 C16 22 24 28 32 30" fill="none" stroke="#7a4a26" stroke-width="4"/><path d="M50 8 C48 22 40 28 32 30" fill="none" stroke="#7a4a26" stroke-width="4"/><path d="M26 28 C26 44 30 54 34 60 C40 50 40 40 38 28 Z" fill="#fff6e0" ${O}/><circle cx="32" cy="30" r="5" fill="${M}" ${O}/>`, defs);
    case 'ring':
      return svg(`<circle cx="32" cy="38" r="17" fill="none" stroke="#2a1b14" stroke-width="10"/><circle cx="32" cy="38" r="17" fill="none" stroke="${gold}" stroke-width="6"/><path d="M32 8 L42 18 L32 28 L22 18 Z" fill="${M}" ${O}/>`, defs);
    case 'band':
      return svg(`<circle cx="32" cy="36" r="18" fill="none" stroke="#2a1b14" stroke-width="10"/><circle cx="32" cy="36" r="18" fill="none" stroke="${M}" stroke-width="6"/><circle cx="32" cy="16" r="8" fill="#d0203a" ${O}/><circle cx="29" cy="13" r="2.5" fill="#fff" opacity=".8"/>`, defs);
  }
  return svg(`<circle cx="32" cy="32" r="20" fill="${M}" ${O}/>`, defs);
}

export function skillIcon(id: string): string {
  const g = `s${uid++}`;
  switch (id) {
    case 'slash':
      return svg(`<path d="M8 50 C20 20 40 10 58 8 C44 18 30 34 22 56 Z" fill="url(#${g})" ${O}/><path d="M18 46 C26 30 38 20 50 14" stroke="#fff" stroke-width="3" fill="none" opacity=".8"/>`, grad(g, '#ffffff', '#9fc4e0'));
    case 'charge':
      return svg(`<path d="M6 18 H22 M2 32 H18 M6 46 H22" ${O}/><circle cx="40" cy="32" r="20" fill="#c8412f" ${O}/><circle cx="40" cy="32" r="12" fill="url(#${g})" ${O}/><circle cx="40" cy="32" r="4" fill="#ffc93c" ${O}/>`, grad(g, '#e4eaee', '#8e9aa6'));
    case 'whirl':
      return svg(`<path d="M32 32 m-4 0 a4 4 0 1 1 8 0 a10 10 0 1 1 -20 0 a16 16 0 1 1 32 0 a22 22 0 1 1 -44 0" fill="none" stroke="#2a1b14" stroke-width="8" stroke-linecap="round"/><path d="M32 32 m-4 0 a4 4 0 1 1 8 0 a10 10 0 1 1 -20 0 a16 16 0 1 1 32 0 a22 22 0 1 1 -44 0" fill="none" stroke="url(#${g})" stroke-width="4" stroke-linecap="round"/>`, grad(g, '#ffffff', '#7ab8e0'));
    case 'warcry':
      return svg(`<path d="M10 22 L26 22 L40 10 V54 L26 42 H10 Z" fill="#e0533d" ${O}/><path d="M46 20 C52 26 52 38 46 44 M52 12 C62 22 62 42 52 52" fill="none" ${O} stroke="#ffc93c"/>`);
    case 'bolt':
      return svg(`<circle cx="34" cy="30" r="16" fill="url(#${g})" ${O}/><circle cx="29" cy="25" r="5" fill="#fff" opacity=".85"/><path d="M8 54 L20 42 M14 58 L22 50 M4 46 L14 40" ${O} stroke="#b08aff"/>`, grad(g, '#e8d8ff', '#7a4aff'));
    case 'fireball':
      return svg(`<path d="M30 58 C14 58 8 44 14 32 C18 40 22 40 22 36 C20 26 28 14 40 8 C36 20 46 24 48 34 C52 30 52 26 50 22 C58 32 56 58 30 58 Z" fill="url(#${g})" ${O}/><path d="M30 52 C22 52 20 44 24 38 C28 44 36 42 34 34 C42 40 40 52 30 52 Z" fill="#fff0a0"/>`, grad(g, '#ffd04a', '#ff4a1a'));
    case 'nova':
      return svg(`<g ${O} stroke="#2a1b14"><path d="M32 4 V60 M8 18 L56 46 M8 46 L56 18"/></g><g stroke="#bff4ff" stroke-width="3.5" stroke-linecap="round"><path d="M32 4 V60 M8 18 L56 46 M8 46 L56 18 M26 8 L32 14 L38 8 M26 56 L32 50 L38 56"/></g><circle cx="32" cy="32" r="7" fill="#7ae0ff" ${O}/>`);
    case 'meteor':
      return svg(`<path d="M6 6 L30 24 M14 4 L34 20 M4 16 L26 30" stroke="#ff8a30" stroke-width="5" stroke-linecap="round"/><circle cx="40" cy="40" r="16" fill="url(#${g})" ${O}/><circle cx="36" cy="36" r="4" fill="#3a2418"/><circle cx="46" cy="46" r="3" fill="#3a2418"/>`, grad(g, '#ffb04a', '#8a3a1a'));
    case 'shot':
      return svg(`<path d="M8 56 L52 12" ${O} stroke-width="5"/><path d="M8 56 L52 12" stroke="#c9a36a" stroke-width="3"/><path d="M58 6 L44 12 L52 20 Z" fill="#e0e8f0" ${O}/><path d="M8 56 L6 46 L12 50 Z M8 56 L18 58 L14 52 Z" fill="#e94b3c" ${O}/>`);
    case 'multishot':
      return svg(`<g ${O}><path d="M10 54 L50 8"/><path d="M10 54 L58 26"/><path d="M10 54 L32 4"/></g><g fill="#e0e8f0" ${O}><path d="M54 4 L44 8 L50 14 Z"/><path d="M60 24 L50 22 L52 30 Z"/><path d="M34 0 L26 6 L34 10 Z"/></g>`);
    case 'roll':
      return svg(`<path d="M50 30 A18 18 0 1 1 38 14" fill="none" stroke="#2a1b14" stroke-width="9" stroke-linecap="round"/><path d="M50 30 A18 18 0 1 1 38 14" fill="none" stroke="#7aff9a" stroke-width="5" stroke-linecap="round"/><path d="M34 6 L46 12 L36 22 Z" fill="#7aff9a" ${O}/>`);
    case 'twin':
      return svg(`<g transform="rotate(40 32 32)"><path d="M29 44 V10 L32 4 L35 10 V44 Z" fill="#e4eaee" ${O}/><rect x="25" y="44" width="14" height="5" fill="#2c2733" ${O}/></g><g transform="rotate(-40 32 32)"><path d="M29 44 V10 L32 4 L35 10 V44 Z" fill="#e4eaee" ${O}/><rect x="25" y="44" width="14" height="5" fill="#2c2733" ${O}/></g><path d="M10 30 C20 20 44 20 54 30" fill="none" stroke="#5a92ff" stroke-width="4" stroke-linecap="round"/>`);
    case 'shadowdash':
      return svg(`<path d="M6 22 H30 M4 34 H26 M8 46 H30" stroke="#7a3aff" stroke-width="5" stroke-linecap="round"/><path d="M30 14 C44 14 56 24 58 32 C56 40 44 50 30 50 C38 42 38 22 30 14 Z" fill="#2c2733" ${O}/><circle cx="44" cy="30" r="3.5" fill="#5a92ff"/>`);
    case 'glaive':
      return svg(`<circle cx="32" cy="32" r="22" fill="none" stroke="#5a92ff" stroke-width="3" stroke-dasharray="6 6" opacity=".7"/><path d="M32 12 C46 14 52 26 50 34 C46 26 40 22 32 22 Z" fill="#e4eaee" ${O}/><path d="M32 52 C18 50 12 38 14 30 C18 38 24 42 32 42 Z" fill="#e4eaee" ${O}/><circle cx="32" cy="32" r="7" fill="#2c2733" ${O}/><circle cx="32" cy="32" r="2.5" fill="#5a92ff"/>`);
    case 'demon':
      return svg(`<path d="M30 30 C22 12 10 8 2 10 L8 17 L3 20 L11 26 L7 31 L16 34 L14 40 L28 42 Z M34 30 C42 12 54 8 62 10 L56 17 L61 20 L53 26 L57 31 L48 34 L50 40 L36 42 Z" fill="#26335e" ${O}/><path d="M32 16 C39 16 41 23 39 28 L41 46 L36 58 L32 52 L28 58 L23 46 L25 28 C23 23 25 16 32 16 Z" fill="#1b2136" ${O}/><path d="M29 27 H35 L32 38 Z" fill="#c8a24a" ${O}/><circle cx="28.5" cy="24" r="2.2" fill="#5a92ff"/><circle cx="35.5" cy="24" r="2.2" fill="#5a92ff"/>`);
    case 'spiritbolt':
      return svg(`<path d="M8 56 C18 46 22 40 30 34" stroke="#6ff0ff" stroke-width="5" stroke-linecap="round" opacity=".6"/><circle cx="40" cy="24" r="14" fill="#6ff0ff" ${O}/><circle cx="40" cy="24" r="7" fill="#e8ffff"/><circle cx="36" cy="20" r="3" fill="#fff"/>`);
    case 'wolves':
      return svg(`<path d="M10 52 L14 22 L24 32 L32 26 L40 32 L50 22 L54 52 C46 60 18 60 10 52 Z" fill="#8af4ff" ${O}/><path d="M32 44 L26 50 H38 Z" fill="#1a3a44"/><circle cx="24" cy="40" r="3" fill="#fff" ${O}/><circle cx="40" cy="40" r="3" fill="#fff" ${O}/><path d="M16 26 L18 8 L26 22 M48 26 L46 8 L38 22" fill="#4ad0e0" ${O}/>`);
    case 'golem':
      return svg(`<path d="M14 24 L22 10 H42 L50 24 L54 46 L42 58 H22 L10 46 Z" fill="#8a8478" ${O}/><path d="M22 30 H30 M34 30 H42" stroke="#6ff0ff" stroke-width="4.5" stroke-linecap="round"/><path d="M24 44 L32 40 L40 44" stroke="#2a1b14" stroke-width="3" fill="none"/><path d="M18 14 L26 18 M46 14 L38 18" stroke="#5aa04a" stroke-width="4" stroke-linecap="round"/>`);
    case 'totem':
      return svg(`<rect x="22" y="18" width="20" height="42" rx="3" fill="#8a5a2b" ${O}/><path d="M22 38 H42" ${O}/><rect x="26" y="24" width="4" height="4" fill="#c9343a"/><rect x="34" y="24" width="4" height="4" fill="#c9343a"/><rect x="26" y="44" width="4" height="4" fill="#2ab8c8"/><rect x="34" y="44" width="4" height="4" fill="#2ab8c8"/><path d="M8 22 L22 26 M56 22 L42 26" stroke="#d9a441" stroke-width="6" stroke-linecap="round"/><circle cx="32" cy="10" r="7" fill="#6ff0ff" ${O}/>`);
    case 'rend':
      return svg(`<g stroke-linecap="round"><path d="M14 10 L34 52" stroke="#2a1b14" stroke-width="9"/><path d="M26 8 L44 50" stroke="#2a1b14" stroke-width="9"/><path d="M38 8 L54 46" stroke="#2a1b14" stroke-width="9"/><path d="M14 10 L34 52" stroke="#ffb070" stroke-width="5"/><path d="M26 8 L44 50" stroke="#ffd0a0" stroke-width="5"/><path d="M38 8 L54 46" stroke="#ffb070" stroke-width="5"/></g>`);
    case 'pounce':
      return svg(`<path d="M8 50 C18 14 42 10 56 24" fill="none" stroke="#c27a3a" stroke-width="4" stroke-dasharray="5 5"/><path d="M40 34 C40 24 54 22 56 30 L60 26 L58 36 C54 42 44 42 40 34 Z" fill="#8a5a36" ${O}/><path d="M46 26 L48 18 L52 25 Z" fill="#8a5a36" ${O}/><ellipse cx="14" cy="54" rx="10" ry="4" fill="#d8c8a8" ${O}/>`);
    case 'howl':
      return svg(`<path d="M20 58 C18 40 22 26 34 22 L40 8 L44 22 C50 26 50 36 46 42 L40 58 Z" fill="#8a5a36" ${O}/><path d="M36 28 L44 22" ${O}/><g fill="none" stroke="#ffd060" stroke-width="3.5" stroke-linecap="round"><path d="M50 10 C56 14 58 20 56 26"/><path d="M54 4 C62 10 64 20 60 30"/><path d="M14 18 C10 22 10 28 12 32"/></g>`);
    case 'beast':
      return svg(`<path d="M10 54 C8 34 18 16 32 14 C46 16 56 34 54 54 Z" fill="#4a2a1a" ${O}/><path d="M18 20 L14 4 L26 16 M46 20 L50 4 L38 16" fill="#4a2a1a" ${O}/><circle cx="24" cy="32" r="4.5" fill="#ff3a1a"/><circle cx="40" cy="32" r="4.5" fill="#ff3a1a"/><path d="M22 44 L26 50 L30 44 L34 50 L38 44 L42 50" fill="none" stroke="#fff6e0" stroke-width="3" stroke-linejoin="round"/>`);
    case 'blast':
      return svg(`<g transform="rotate(-20 32 32)"><rect x="6" y="30" width="30" height="9" rx="3" fill="#8a8e96" ${O}/><path d="M36 26 L46 22 L46 46 L36 42 Z" fill="#c8a24a" ${O}/></g><g fill="#ffd060" ${O}><circle cx="54" cy="12" r="4"/><circle cx="58" cy="26" r="4"/><circle cx="50" cy="38" r="4"/></g>`);
    case 'bomb':
      return svg(`<rect x="12" y="20" width="34" height="36" rx="10" fill="#8a5a2b" ${O}/><path d="M12 30 H46 M12 46 H46" stroke="#4a4a52" stroke-width="4"/><path d="M30 20 C32 12 40 10 44 6" fill="none" ${O}/><circle cx="46" cy="6" r="5" fill="#ffb030" ${O}/><path d="M52 2 L56 0 M54 10 L60 10" stroke="#ffd060" stroke-width="3" stroke-linecap="round"/>`);
    case 'turret':
      return svg(`<path d="M14 58 L24 38 M50 58 L40 38 M32 58 V40" ${O} stroke-width="5"/><rect x="18" y="20" width="28" height="20" rx="6" fill="#c8a24a" ${O}/><rect x="40" y="25" width="20" height="8" rx="3" fill="#8a8e96" ${O}/><circle cx="28" cy="30" r="5" fill="#ff7a3a" ${O}/>`);
    case 'quake':
      return svg(`<path d="M4 50 H60" ${O} stroke-width="5"/><path d="M32 50 L26 40 L34 34 L28 24 M32 50 L42 42 L38 32" fill="none" stroke="#2a1b14" stroke-width="4" stroke-linejoin="round"/><path d="M8 40 C12 32 18 32 20 40 M44 40 C46 32 52 32 56 40" fill="none" stroke="#d08a2a" stroke-width="4" stroke-linecap="round"/><rect x="24" y="4" width="16" height="18" rx="4" fill="#8a8e96" ${O}/>`);
    case 'purse':
      return svg(`<g fill="#ffd23a" ${O}><circle cx="50" cy="18" r="7"/><circle cx="56" cy="36" r="5"/><circle cx="38" cy="8" r="5"/></g><path d="M4 12 C10 6 16 8 20 18" fill="none" ${O} stroke="#2a1b14" stroke-width="7"/><path d="M4 12 C10 6 16 8 20 18" fill="none" stroke="#d8a840" stroke-width="3.4" stroke-linecap="round"/><path d="M18 22 L26 16 L34 22 C46 30 48 58 26 59 C4 58 6 30 18 22 Z" fill="url(#${g})" ${O}/><path d="M16 23 C22 27 30 27 36 23" fill="none" stroke="#ffd35a" stroke-width="5" stroke-linecap="round"/><circle cx="26" cy="42" r="9" fill="#ffd23a" ${O} stroke-width="2.4"/><path d="M26 36 V48 M21 39 H31 M22 48 H30" stroke="#b87a10" stroke-width="2.4" stroke-linecap="round"/>`, grad(g, '#c8563e', '#7a2234'));
    case 'belly':
      return svg(`<g fill="none" stroke="#ffd98a" stroke-width="4" stroke-linecap="round"><path d="M4 20 H16"/><path d="M2 34 H12"/><path d="M4 48 H16"/></g><path d="M22 8 C40 6 58 18 58 34 C58 50 42 60 22 57 C18 44 18 22 22 8 Z" fill="url(#${g})" ${O}/><path d="M24 38 C38 44 50 42 57 37 L55 46 C46 52 34 52 22 48 Z" fill="#e0a83a" ${O} stroke-width="2.4"/><g fill="#ffd23a" stroke="#2a1b14" stroke-width="2"><circle cx="48" cy="18" r="3.6"/><circle cx="53" cy="29" r="3.6"/></g><path d="M30 14 C38 14 44 17 48 23" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".55"/>`, grad(g, '#3ab0a8', '#14585e'));
    case 'chest':
      return svg(`<g fill="#ffd23a" ${O} stroke-width="2.4"><circle cx="20" cy="22" r="7"/><circle cx="33" cy="17" r="8"/><circle cx="46" cy="22" r="7"/></g><path d="M8 20 C8 4 56 4 56 20 L52 24 C48 12 16 12 12 24 Z" fill="#a8623a" ${O}/><path d="M8 28 H56 V54 C56 57 54 58 52 58 H12 C10 58 8 57 8 54 Z" fill="url(#${g})" ${O}/><path d="M17 28 V58 M47 28 V58" stroke="#ffc93c" stroke-width="5"/><path d="M8 34 H56" ${O} stroke-width="2.4"/><rect x="26" y="30" width="12" height="14" rx="3" fill="#ffc93c" ${O} stroke-width="2.6"/><circle cx="32" cy="36" r="2.4" fill="#2a1b14"/>`, grad(g, '#b8703e', '#6a3420'));
    case 'weight':
      return svg(`<path d="M6 56 H58" ${O} stroke-width="5"/><path d="M12 54 L6 46 M52 54 L58 46 M20 56 L16 62 M44 56 L48 62" stroke="#ffb35a" stroke-width="3" stroke-linecap="round"/><path d="M24 16 C20 2 44 2 40 16" fill="none" ${O} stroke-width="10"/><path d="M24 16 C20 2 44 2 40 16" fill="none" stroke="#9aa0ac" stroke-width="5"/><path d="M20 16 H44 L54 54 H10 Z" fill="url(#${g})" ${O}/><path d="M22 22 L16 46" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".4"/><path d="M32 26 V44 M24 29 H40 M24 29 L21 37 H27 Z M40 29 L37 37 H43 Z M27 45 H37" fill="#ffd23a" stroke="#ffd23a" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`, grad(g, '#7c8290', '#3c3f4a'));
    case 'stab':
      return svg(`<path d="M6 40 C16 22 34 12 58 10" fill="none" stroke="#aebcff" stroke-width="4" stroke-linecap="round" opacity=".8"/><path d="M8 54 C22 40 38 34 58 34" fill="none" stroke="#6a78d8" stroke-width="4" stroke-linecap="round" opacity=".8"/>${[[36, 22, 62], [34, 44, 84]].map(([x, y, r]) => `<g transform="translate(${x} ${y}) rotate(${r})"><path d="M0 -25 L5.5 -12 L4.5 5 H-4.5 L-5.5 -12 Z" fill="url(#${g})" ${O}/><path d="M0 -19 V3" stroke="#7f8fd8" stroke-width="2"/><rect x="-10" y="4" width="20" height="5" rx="2" fill="#ffc93c" ${O} stroke-width="2.6"/><path d="M-3.4 9 H3.4 V20 H-3.4 Z" fill="#3a4478" ${O} stroke-width="2.6"/></g>`).join('')}`, grad(g, '#ffffff', '#b4c2ee'));
    case 'blink':
      return svg(`<ellipse cx="14" cy="53" rx="12" ry="5" fill="#2b3050" ${O}/><path d="M14 52 C10 34 18 20 30 18" fill="none" stroke="#7f92ff" stroke-width="5" stroke-linecap="round" stroke-dasharray="7 7"/><ellipse cx="44" cy="56" rx="17" ry="5" fill="#2b3050" ${O}/><path d="M29 54 C26 38 27 26 32 20 L32 8 L40 14 C43 13 46 13 48 14 L56 8 L56 20 C61 26 62 38 59 54 C50 59 38 59 29 54 Z" fill="url(#${g})" ${O}/><path d="M35 30 C35 20 53 20 53 30 C53 41 35 41 35 30 Z" fill="#12142a"/><ellipse cx="40" cy="30" rx="2.4" ry="3.4" fill="#dfe6ff"/><ellipse cx="48" cy="30" rx="2.4" ry="3.4" fill="#dfe6ff"/><path d="M28 43 C36 48 52 48 60 43" fill="none" stroke="#ffc93c" stroke-width="4.5"/>`, grad(g, '#5664a8', '#262c54'));
    case 'smoke':
      return svg(`<path d="M10 52 C-2 48 2 30 14 31 C12 14 32 8 39 20 C50 12 64 24 58 35 C66 40 62 54 51 53 C43 62 28 60 24 55 C18 59 11 57 10 52 Z" fill="url(#${g})" ${O}/><path d="M14 42 C15 35 21 34 25 38 M25 27 C28 21 35 22 37 28 M43 39 C47 33 54 36 52 42" fill="none" stroke="#a8b4ec" stroke-width="3.6" stroke-linecap="round" opacity=".8"/><path d="M23 44 C27 38 31 40 32 46 C28 48 25 47 23 44 Z M45 44 C41 38 37 40 36 46 C40 48 43 47 45 44 Z" fill="#ffc93c" ${O} stroke-width="2.2"/><path d="M52 4 A9 9 0 1 0 60 15 A7.4 7.4 0 0 1 52 4 Z" fill="#eef2ff" ${O} stroke-width="2.4"/>`, grad(g, '#59648f', '#262b48'));
    case 'threads':
      return svg(`<g stroke="#ffe9a0" stroke-width="2.4">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path d="M32 32 V14" transform="rotate(${a} 32 32)"/>`).join('')}</g>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<g transform="rotate(${a} 32 32)"><path d="M32 0.5 L36 9 L34.8 15 H29.2 L28 9 Z" fill="url(#${g})" ${O} stroke-width="2.4"/><path d="M28 15 H36 V18 H28 Z" fill="#ffc93c" ${O} stroke-width="1.8"/></g>`).join('')}<circle cx="32" cy="32" r="8.5" fill="#3a4478" ${O}/><circle cx="32" cy="32" r="3.4" fill="#ffc93c"/>`, grad(g, '#ffffff', '#b4c2ee'));
    case 'splash':
    case 'phial':
    case 'vitriol':
    case 'panacea':
      return alchSkillIcon(id);
    case 'spring':
    case 'reaction':
      return perkIcon(id === 'spring' ? 'lifespring' : 'catalyst');
    case 'goldrush':
    case 'fair':
      return perkIcon(id === 'fair' ? 'fairmaster' : 'magnate');
    case 'rain':
      return svg(`<path d="M8 8 H56" stroke="#8ad0ff" stroke-width="5" stroke-linecap="round"/><g ${O}><path d="M14 16 V46 M30 14 V52 M46 16 V44"/></g><g fill="#e0e8f0" ${O}><path d="M10 44 L14 54 L18 44 Z"/><path d="M26 50 L30 60 L34 50 Z"/><path d="M42 42 L46 52 L50 42 Z"/></g>`);
  }
  return svg(`<circle cx="32" cy="32" r="20" fill="#fff" ${O}/>`);
}

export function classIcon(cls: HeroClass): string {
  switch (cls) {
    case 'warrior':
      return svg(`<path d="M12 40 C12 18 52 18 52 40 V48 H12 Z" fill="#b8c4ce" ${O}/><rect x="10" y="42" width="44" height="8" rx="3" fill="#ffc93c" ${O}/><rect x="29" y="30" width="6" height="22" fill="#b8c4ce" ${O}/><path d="M12 32 C4 26 6 14 10 8 C12 18 16 22 18 24" fill="#fff2d6" ${O}/><path d="M52 32 C60 26 58 14 54 8 C52 18 48 22 46 24" fill="#fff2d6" ${O}/>`);
    case 'mage':
      return svg(`<path d="M6 50 C20 44 44 44 58 50 C50 56 14 56 6 50 Z" fill="#6b3fc4" ${O}/><path d="M18 48 L30 6 C36 10 40 12 46 12 L44 48 Z" fill="#7b4fd4" ${O}/><path d="M19 42 H45" stroke="#ffc93c" stroke-width="5"/><path d="M34 22 L36 27 L41 27 L37 30 L39 35 L34 32 L30 35 L31 30 L27 27 L32 27 Z" fill="#ffe14a"/>`);
    case 'hunter':
      return svg(`<g transform="rotate(35 32 32)"><path d="M29 46 V10 L32 3 L35 10 V46 Z" fill="#d8e8e0" ${O}/><rect x="26" y="46" width="12" height="10" fill="#2c2733" ${O}/></g><g transform="rotate(-35 32 32)"><path d="M29 46 V10 L32 3 L35 10 V46 Z" fill="#d8e8e0" ${O}/><rect x="26" y="46" width="12" height="10" fill="#2c2733" ${O}/></g><path d="M20 30 H44" stroke="#5a92ff" stroke-width="4" stroke-linecap="round"/>`);
    case 'werewolf':
      return svg(`<path d="M10 56 C8 36 16 22 32 20 C48 22 56 36 54 56 Z" fill="#8a5a36" ${O}/><path d="M16 26 L12 4 L28 20 M48 26 L52 4 L36 20" fill="#8a5a36" ${O}/><path d="M22 42 C22 34 42 34 42 42 C42 52 22 52 22 42 Z" fill="#d8b088" ${O}/><ellipse cx="32" cy="40" rx="5" ry="3.5" fill="#1a1210"/><circle cx="23" cy="32" r="3.5" fill="#ffd060" ${O}/><circle cx="41" cy="32" r="3.5" fill="#ffd060" ${O}/>`);
    case 'dwarf':
      return svg(`<path d="M10 30 C10 12 54 12 54 30 Z" fill="#c8a24a" ${O}/><rect x="8" y="28" width="48" height="6" rx="3" fill="#a8822a" ${O}/><circle cx="32" cy="20" r="5" fill="#fff2b0" ${O}/><path d="M12 36 C12 62 52 62 52 36 C44 44 20 44 12 36 Z" fill="#d8742a" ${O}/><circle cx="32" cy="40" r="5" fill="#f5b98f" ${O}/>`);
    case 'summoner':
      return svg(`<path d="M14 52 C14 30 50 30 50 52 Z" fill="#2a8f9a" ${O}/><path d="M16 26 L12 6 L22 22 M26 22 L26 2 L32 20 M38 20 L42 2 L42 22 M48 22 L54 6 L50 26" fill="#fff" ${O}/><rect x="14" y="22" width="36" height="7" rx="3" fill="#c9343a" ${O}/><circle cx="32" cy="42" r="6" fill="#6ff0ff" ${O}/>`);
    case 'umbra':
      return svg(`<path d="M8 58 C6 40 6 26 13 18 L11 3 L24 10 C29 8 35 8 40 10 L53 3 L51 18 C58 26 58 40 56 58 Z" fill="#3a4478" ${O}/><path d="M17 32 C17 14 47 14 47 32 C47 50 17 50 17 32 Z" fill="#f2c6a4" ${O}/><path d="M17 31 C18 17 29 16 33 17 C31 22 25 27 17 31 Z M47 31 C46 20 40 17 33 17 C37 23 41 28 47 31 Z" fill="#aeb8dc" ${O} stroke-width="2.4"/><path d="M14 38 C24 45 40 45 50 38 L53 52 C40 60 24 60 11 52 Z" fill="#e0a83a" ${O}/><circle cx="25.5" cy="33" r="3.3" fill="#2a2f58"/><circle cx="38.5" cy="33" r="3.3" fill="#2a2f58"/><circle cx="24.6" cy="31.8" r="1.1" fill="#fff"/><circle cx="37.6" cy="31.8" r="1.1" fill="#fff"/>`);
    case 'alchemist':
      return svg(`<path d="M12 50 C6 24 18 10 32 10 C46 10 58 24 52 50 C50 58 44 60 42 54 L22 54 C20 60 14 58 12 50 Z" fill="#a8502a" ${O}/><path d="M17 34 C17 16 47 16 47 34 C47 52 17 52 17 34 Z" fill="#f4c8a4" ${O}/><path d="M16 34 C18 22 27 20 31 19 C29 26 23 32 16 34 Z M48 34 C47 24 39 20 31 19 C36 26 42 31 48 34 Z" fill="#c4683a" ${O} stroke-width="2.4"/><path d="M10 17 H54 V23 H10 Z" fill="#6a4024" ${O}/><circle cx="23" cy="19" r="8" fill="#d6a848" ${O}/><circle cx="41" cy="19" r="8" fill="#d6a848" ${O}/><circle cx="23" cy="19" r="4.6" fill="#8af0c8" ${O} stroke-width="2"/><circle cx="41" cy="19" r="4.6" fill="#8af0c8" ${O} stroke-width="2"/><circle cx="25.5" cy="36" r="2.8" fill="#2a5a44"/><circle cx="38.5" cy="36" r="2.8" fill="#2a5a44"/><path d="M28 44 C31 46 33 46 36 44" ${O} stroke-width="2.4" fill="none"/>`);
    case 'trader':
      return svg(`<path d="M9 30 C4 14 20 4 32 5 C50 5 60 16 54 30 Z" fill="#c23a58" ${O}/><path d="M6 30 C6 24 58 24 58 30 C60 38 4 38 6 30 Z" fill="#8a5f3c" ${O}/><circle cx="32" cy="29" r="6" fill="#ffd23a" ${O} stroke-width="2.6"/><path d="M14 36 H50 V46 C50 62 14 62 14 46 Z" fill="#f0b48c" ${O}/><path d="M32 42 C24 38 10 40 6 52 C16 56 26 54 32 48 C38 54 48 56 58 52 C54 40 40 38 32 42 Z" fill="#8a4a20" ${O}/><circle cx="32" cy="41" r="5" fill="#f59a7a" ${O} stroke-width="2.4"/>`);
    case 'archer':
      return svg(`<path d="M18 4 C52 12 52 52 18 60" fill="none" stroke="#2a1b14" stroke-width="9" stroke-linecap="round"/><path d="M18 4 C52 12 52 52 18 60" fill="none" stroke="#9a6a3a" stroke-width="5" stroke-linecap="round"/><path d="M18 4 V60" stroke="#f5f0e0" stroke-width="2"/><path d="M8 32 H58" ${O}/><path d="M58 32 L50 26 M58 32 L50 38" ${O} fill="none"/><path d="M8 32 L4 26 M8 32 L4 38" stroke="#e94b3c" stroke-width="3" stroke-linecap="round"/>`);
  }
}

export const COIN = svg(`<circle cx="32" cy="32" r="24" fill="#ffd23a" ${O}/><circle cx="32" cy="32" r="16" fill="none" stroke="#c88a10" stroke-width="3"/><path d="M28 22 H36 M32 22 V42 M26 42 H38" stroke="#c88a10" stroke-width="4" stroke-linecap="round"/><circle cx="24" cy="22" r="4" fill="#fff6c0"/>`);
export const SKULL = svg(`<path d="M32 6 C16 6 10 18 12 30 C13 36 18 38 18 44 V52 H46 V44 C46 38 51 36 52 30 C54 18 48 6 32 6 Z" fill="#f2ebd6" ${O}/><circle cx="24" cy="30" r="6" fill="#2a1b14"/><circle cx="40" cy="30" r="6" fill="#2a1b14"/><path d="M32 36 L28 42 H36 Z" fill="#2a1b14"/><path d="M26 52 V46 M32 52 V46 M38 52 V46" stroke="#2a1b14" stroke-width="2.5"/>`);
export const SWORDS = svg(`<g transform="rotate(45 32 32)"><path d="M29 40 V8 L32 2 L35 8 V40 Z" fill="#e4eaee" ${O}/><rect x="22" y="40" width="20" height="5" rx="2" fill="#ffc93c" ${O}/><rect x="30" y="45" width="4" height="12" fill="#6a4024" ${O}/></g><g transform="rotate(-45 32 32)"><path d="M29 40 V8 L32 2 L35 8 V40 Z" fill="#e4eaee" ${O}/><rect x="22" y="40" width="20" height="5" rx="2" fill="#ffc93c" ${O}/><rect x="30" y="45" width="4" height="12" fill="#6a4024" ${O}/></g>`);
export const HEART = svg(`<path d="M32 56 C10 40 4 28 10 18 C16 8 28 10 32 20 C36 10 48 8 54 18 C60 28 54 40 32 56 Z" fill="#e8463a" ${O}/><circle cx="20" cy="22" r="4" fill="#fff" opacity=".7"/>`);
export const MUG = svg(`<rect x="12" y="16" width="30" height="40" rx="4" fill="#9a6a3a" ${O}/><path d="M42 24 C54 24 54 46 42 46" fill="none" ${O} stroke-width="6"/><path d="M42 24 C54 24 54 46 42 46" fill="none" stroke="#9a6a3a" stroke-width="3"/><path d="M10 18 C10 8 22 6 26 12 C30 4 44 8 44 18 Z" fill="#fff6e0" ${O}/>`);
