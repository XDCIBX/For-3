// Просмотр 3D-иконок предметов: /dev/items.html?r=epic (&ids=hound,falcon — только эти; &paths=dwarf — портреты путей этого класса)
import { ITEM_TEMPLATES, PATHS, type HeroClass, type Rarity } from '@game/shared';
import { itemIcon3d, pathPortrait } from '../src/render/itemIcons';
import { loadFaces } from '../src/render/heads';
import { itemIcon } from '../src/ui/icons';

await loadFaces();

const q = new URLSearchParams(location.search);
const r = (q.get('r') ?? 'epic') as Rarity;
const g = document.getElementById('g')!;
const ids = q.get('ids')?.split(',');
g.innerHTML = ITEM_TEMPLATES.filter((t) => (!ids || ids.includes(t.id)) && (!q.get('slot') || q.get('slot') === t.slot)).map((t) => `<div class="c" title="${t.id}">${itemIcon3d(t.id, r, (q.get('cls') ?? 'warrior') as 'warrior', itemIcon(t.id, r))}</div>`).join('');
const who = q.get('paths');
if (who) g.innerHTML = Object.values(PATHS).filter((p) => who === 'all' || who.split(',').includes(p.cls)).map((p) => `<div class="c" style="height:120px">${pathPortrait(p.id, p.cls as HeroClass, null)}</div>`).join('');
