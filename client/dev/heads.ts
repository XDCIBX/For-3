// Варианты лиц для студии и сцен: /dev/heads/<класс>-<номер>.{bin,webp} (собирает tools/art/heads)
import { fitFace } from '../src/render/face';
import { HEADS, readBase, readHead, type Base, type HeadCls, type RealHead } from '../src/render/realhead';

const image = (src: string) =>
  new Promise<HTMLImageElement>((ok, bad) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = bad;
    i.src = src;
  });
let base: Promise<Base> | null = null;
const loadBase = (name: string) => fetch(`/dev/heads/${name}.bin`).then(async (r) => readBase(await r.arrayBuffer()));
const got = new Map<string, RealHead>();
/** Загрузить варианты: ['warrior-1', 'mage-3']. */
export async function loadHeads(ids: string[]) {
  await Promise.all(ids.map(async (id) => {
    const own = id.startsWith('werewolf') && (await fetch(`/dev/heads/${id}-base.bin`, { method: 'HEAD' })).headers.get('content-type') !== 'text/html';
    const [B, bin, map, relief] = await Promise.all([own ? loadBase(`${id}-base`) : (base ??= loadBase('base')), fetch(`/dev/heads/${id}.bin`).then((r) => r.arrayBuffer()), image(`/dev/heads/${id}.webp`), image(`/dev/heads/${id}-n.webp`)]);
    got.set(id, readHead(id, B, bin, map, relief));
  }));
}
/** Дальше герои этого класса собираются с этой головой. */
export function useHead(id: string) {
  const h = got.get(id);
  if (!h) return;
  const cls = id.split('-')[0] as HeadCls;
  HEADS[cls] = h;
  if (cls !== 'werewolf') fitFace(cls, h);
}
