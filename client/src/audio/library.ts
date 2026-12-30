import { CLICK, RATE, type Track } from './bank';
import coreUrl from './bank/core.mp3?url';
import epicUrl from './bank/epic.mp3?url';
import fxUrl from './bank/fx.mp3?url';

/** Дорожки с записями: загрузка, распаковка, выравнивание по метке. */

export type Tape = Track | 'fx';

export interface Reel {
  b: AudioBuffer;
  /** На сколько браузер сдвинул звук при распаковке MP3, с. */
  off: number;
}

const URLS: Record<Tape, string> = { core: coreUrl, epic: epicUrl, fx: fxUrl };
/** Частота распакованной дорожки: хватает 32 кГц — памяти уходит на треть меньше. */
const RATES: Record<Tape, number> = { core: RATE, epic: RATE, fx: RATE };

/** Однофайловая версия: записи лежат в самой странице. */
const embedded = (url: string) => document.querySelector<HTMLScriptElement>(`script[data-snd="${url.split('/').pop()}"]`);

async function bytes(url: string): Promise<ArrayBuffer> {
  const tag = embedded(url);
  if (tag) {
    const s = atob(tag.textContent!.trim());
    const u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u.buffer;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status}`);
  return r.arrayBuffer();
}

function decode(data: ArrayBuffer, rate: number, main: BaseAudioContext): Promise<AudioBuffer> {
  const run = (c: BaseAudioContext, d: ArrayBuffer) =>
    new Promise<AudioBuffer>((ok, no) => {
      // Старый Safari понимает только обратные вызовы
      const p = c.decodeAudioData(d, ok, () => no(new Error('decode')));
      p?.then?.(ok, no);
    });
  const OC = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  try {
    return run(new OC(1, 1, rate), data.slice(0)).catch(() => run(main, data));
  } catch {
    return run(main, data);
  }
}

/** Браузеры по-разному срезают начало MP3: находим метку-щелчок и меряем сдвиг. */
function shift(b: AudioBuffer): number {
  const d = b.getChannelData(0);
  const n = Math.min(d.length, Math.floor(b.sampleRate * 0.2));
  let k = 0;
  for (let i = 1; i < n; i++) if (Math.abs(d[i]) > Math.abs(d[k])) k = i;
  return Math.abs(d[k]) > 0.2 ? k / b.sampleRate - CLICK : 0;
}

const jobs = new Map<Tape, Promise<Reel>>();

/** Дорожка целиком; второй раз — та же. Связь оборвалась — пробуем снова, всё реже: игра тем временем идёт без этих звуков. */
export function tape(t: Tape, main: BaseAudioContext): Promise<Reel> {
  let j = jobs.get(t);
  if (!j) {
    const go = async (): Promise<Reel> => {
      for (let wait = 3; ; wait = Math.min(60, wait * 2)) {
        try {
          const b = await decode(await bytes(URLS[t]), RATES[t], main);
          embedded(URLS[t])?.remove(); // текст записи больше не нужен
          return { b, off: shift(b) };
        } catch {
          await new Promise((ok) => setTimeout(ok, wait * 1000));
        }
      }
    };
    jobs.set(t, (j = go()));
  }
  return j;
}
