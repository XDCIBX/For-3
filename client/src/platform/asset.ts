/** Файл в самой странице: в однофайловой версии (scripts/build-demo.mjs) рядом с ней ничего нет. */
export const embedded = (url: string) => document.querySelector<HTMLScriptElement>(`script[data-file="${url.split('/').pop()}"]`);

/** Файл игры целиком: из страницы или по сети. */
export async function assetBytes(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const tag = embedded(url);
  if (tag) {
    const s = atob(tag.textContent!.trim());
    const u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u.buffer;
  }
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.arrayBuffer();
}
