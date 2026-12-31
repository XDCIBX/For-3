// Кладёт головы в файл игры (client/src/render/heads/faces.bin): node tools/art/heads/pack.mjs warrior-4 mage-3 …
// Названные классы заменяются, остальные остаются, какими были. Формат (читает client/src/render/heads.ts): длина оглавления
// u32, оглавление JSON { класс: { id, base, bin, map, relief } } — [начало, длина] от начала данных, — затем сами файлы,
// каждый с границы в 4 байта.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const from = new URL('../../../client/dev/heads/', import.meta.url).pathname;
const dir = new URL('../../../client/src/render/heads/', import.meta.url).pathname;
const file = `${dir}faces.bin`;
const heads = {};
if (existsSync(file)) {
  const d = readFileSync(file);
  const n = d.readUInt32LE(0);
  const cut = ([at, size]) => d.subarray(4 + n + at, 4 + n + at + size);
  for (const [cls, { id, ...q }] of Object.entries(JSON.parse(d.toString('utf8', 4, 4 + n)))) heads[cls] = { id, ...Object.fromEntries(Object.entries(q).map(([k, v]) => [k, cut(v)])) };
}
for (const id of process.argv.slice(2)) {
  const get = (name) => readFileSync(from + name);
  heads[id.split('-')[0]] = { id, base: get(existsSync(`${from}${id}-base.bin`) ? `${id}-base.bin` : 'base.bin'), bin: get(`${id}.bin`), map: get(`${id}.webp`), relief: get(`${id}-n.webp`) };
}
const parts = [];
const seen = new Map();
let at = 0;
const put = (d) => {
  // Сетка человеческих голов общая: кладётся один раз
  const key = d.toString('base64');
  if (!seen.has(key)) {
    const pad = Buffer.alloc((4 - (d.length % 4)) % 4);
    parts.push(d, pad);
    seen.set(key, [at, d.length]);
    at += d.length + pad.length;
  }
  return seen.get(key);
};
const index = Object.fromEntries(Object.entries(heads).map(([cls, { id, ...q }]) => [cls, { id, ...Object.fromEntries(Object.entries(q).map(([k, v]) => [k, put(v)])) }]));
let toc = JSON.stringify(index);
while (toc.length % 4) toc += ' ';
const head = Buffer.alloc(4);
head.writeUInt32LE(toc.length);
mkdirSync(dir, { recursive: true });
const out = Buffer.concat([head, Buffer.from(toc), ...parts]);
writeFileSync(file, out);
console.log(`${Object.values(index).map((q) => q.id).join(', ')}: ${(out.length / 1024).toFixed(0)} КБ`);
