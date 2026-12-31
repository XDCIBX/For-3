// Собирает однофайловую веб-демо (dist-demo/triom.html): JS, CSS, звук и лица встроены в страницу.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = new URL('../dist-demo/', import.meta.url).pathname;
const html = readFileSync(join(dir, 'index.html'), 'utf8');
const js = html.match(/<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/);
const css = html.match(/<link rel="stylesheet" crossorigin href="\.\/(assets\/[^"]+\.css)">/);
const boot = html.match(/<!--boot-->([\s\S]*?)<!--\/boot-->/)?.[1];
if (!js || !css || !boot) throw new Error('Не найдены ассеты в index.html');
const script = readFileSync(join(dir, js[1]), 'utf8').replace(/<\/script/gi, '<\\/script');
const style = readFileSync(join(dir, css[1]), 'utf8');
// Записи звука и лица героев — данными в самой странице: рядом с ней файлов нет (читает src/platform/asset.ts)
const files = readdirSync(join(dir, 'assets'))
  .filter((f) => /\.(mp3|bin)$/.test(f))
  .map((f) => `<script type="text/plain" data-file="${f}">${readFileSync(join(dir, 'assets', f)).toString('base64')}</script>`)
  .join('\n');

const page = `<title>Triom</title>
<meta name="theme-color" content="#1b1330">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Rubik:wght@500;700;800;900&display=swap">
<style>
${style}
html, body { height: 100%; background: #1b1330; color-scheme: dark; }
</style>
<canvas id="game"></canvas>
<div id="ui"></div>
${boot}
${files}
<script type="module">
${script}
</script>
`;
writeFileSync(join(dir, 'triom.html'), page);
console.log(`dist-demo/triom.html: ${(page.length / 1024).toFixed(0)} КБ`);
