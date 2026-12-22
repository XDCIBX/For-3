// Просмотр 3D-иконок предметов: /dev/items.html?r=epic (&ids=hound,falcon — только эти)
import { ITEM_TEMPLATES, type Rarity } from '@game/shared';
import { itemIcon3d } from '../src/render/itemIcons';
import { itemIcon } from '../src/ui/icons';

const q = new URLSearchParams(location.search);
const r = (q.get('r') ?? 'epic') as Rarity;
const g = document.getElementById('g')!;
const ids = q.get('ids')?.split(',');
g.innerHTML = ITEM_TEMPLATES.filter((t) => (!ids || ids.includes(t.id)) && (!q.get('slot') || q.get('slot') === t.slot)).map((t) => `<div class="c" title="${t.id}">${itemIcon3d(t.id, r, (q.get('cls') ?? 'warrior') as 'warrior', itemIcon(t.id, r))}</div>`).join('');
