import { assetBytes, embedded } from '../platform/asset';
import { fitFace } from './face';
import facesUrl from './heads/faces.bin?url';
import { HEADS, readBase, readHead, type Base, type HeadCls } from './realhead';

/**
 * Лица героев из одного файла (собирает tools/art/heads/pack.mjs). Загружаются до первой модели героя, пока на экране карта
 * загрузки. Не загрузились за LIMIT — игра идёт с прежними, лепными лицами (face.ts).
 */
const LIMIT = 20000;

type Slot = [at: number, size: number];
type Toc = Record<string, { id: string; base: Slot; bin: Slot; map: Slot; relief: Slot }>;

/** Картинка — ссылкой data: её пускают и однофайловая страница, и приложения. */
const picture = (d: Uint8Array<ArrayBuffer>) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const f = new FileReader();
    f.onerror = no;
    f.onload = () => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = no;
      i.src = f.result as string;
    };
    f.readAsDataURL(new Blob([d], { type: 'image/webp' }));
  });

async function unpack(buf: ArrayBuffer) {
  const n = new DataView(buf).getUint32(0, true);
  const toc = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Toc;
  const cut = ([at, size]: Slot) => buf.slice(4 + n + at, 4 + n + at + size);
  const bases = new Map<number, Base>();
  const heads = await Promise.all(
    Object.entries(toc).map(async ([cls, q]) => {
      const [map, relief] = await Promise.all([picture(new Uint8Array(cut(q.map))), picture(new Uint8Array(cut(q.relief)))]);
      let base = bases.get(q.base[0]);
      if (!base) bases.set(q.base[0], (base = readBase(cut(q.base))));
      return [cls as HeadCls, readHead(q.id, base, cut(q.bin), map, relief)] as const;
    }),
  );
  // Все сразу или ни одной: герой с настоящим лицом рядом с лепным выглядел бы чужим
  for (const [cls, h] of heads) {
    HEADS[cls] = h;
    if (cls !== 'werewolf') fitFace(cls, h);
  }
}

export async function loadFaces(): Promise<void> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), LIMIT);
  try {
    for (let wait = 400; ; wait *= 2) {
      try {
        const buf = await assetBytes(facesUrl, ctl.signal);
        embedded(facesUrl)?.remove();
        return await unpack(buf).catch(() => console.warn('faces: bad file'));
      } catch (e) {
        // Файла нет (4xx) — повторять незачем
        if (ctl.signal.aborted || /^4/.test((e as Error).message)) throw e;
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  } catch {
    console.warn('faces: not loaded');
  } finally {
    clearTimeout(timer);
  }
}
