// Картинки с названием из векторных логотипа и карты (client/src/ui/logo.svg, worldmap.svg): node brand.cjs [папка для логотипа]
// Пишет logo_1280x720.png (прозрачный, для capsules.py) в указанную папку (по умолчанию — текущую) и заставки приложений:
// client/assets/splash*.png, все размеры для Android и iOS.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
let sharp = null;
try {
  sharp = require('sharp');
} catch {
  console.log('sharp не найден — заставки останутся несжатыми');
}
const root = path.join(__dirname, '../..');
const svg = (n) => fs.readFileSync(path.join(root, 'client/src/ui', n), 'utf8');
const out = process.argv[2] ?? '.';
const page = (body, css) => `<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}${css}</style>${body}`;
// Та же карта, те же тона, что на экране загрузки (client/boot.html): система сменяет заставку игрой без скачка
const splash = (dark) =>
  page(
    `<div class="m">${svg('worldmap.svg')}</div><div class="s"></div><div class="l">${svg('logo.svg')}</div>`,
    `body{background:#8d6a3c}.m{position:absolute;left:50%;top:50%;width:max(190vw,215vh);aspect-ratio:1600/1100;transform:translate(-50%,-47%)}.m svg,.l svg{display:block;width:100%;height:auto}
     .s{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 50%,rgba(38,18,10,${dark ? 0.35 : 0.05}) 20%,rgba(38,18,10,${dark ? 0.85 : 0.6}) 100%)}
     .l{position:absolute;left:50%;top:50%;width:min(80vw,76vh);transform:translate(-50%,-50%) rotate(-3deg);filter:drop-shadow(0 1.2vmin 2.4vmin rgba(0,0,0,.45))}`,
  );
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const shot = async (html, w, h, file, transparent = false) => {
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(html);
    let png = await p.screenshot({ omitBackground: transparent });
    // Заставки — в 256 цветов (1 МБ вместо 7), если рядом есть sharp (npm i sharp в папке из NODE_PATH)
    if (sharp && !transparent) png = await sharp(png).png({ palette: true, colours: 256, dither: 1, quality: 100, effort: 8, compressionLevel: 9 }).toBuffer();
    fs.writeFileSync(file, png);
  };
  await shot(page(`<div style="position:absolute;left:3%;top:50%;width:94%;transform:translateY(-50%) rotate(-3deg);filter:drop-shadow(0 12px 0 rgba(0,0,0,.45))">${svg('logo.svg').replace('<svg', '<svg style="display:block;width:100%;height:auto"')}</div>`, 'html,body{background:transparent}'), 1280, 720, path.join(out, 'logo_1280x720.png'), true);
  // Квадратные заставки обрезаются под экран: логотип держим в средней части (телефон стоя показывает ~45 % ширины)
  const square = (dark) => splash(dark).replace('width:min(80vw,76vh)', 'width:40vw');
  const files = [
    ['client/assets/splash.png', false],
    ['client/assets/splash-dark.png', true],
    ...['', '-1', '-2'].map((n) => [`client/ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732${n}.png`, false]),
  ];
  for (const [f, dark] of files) await shot(square(dark), 2732, 2732, path.join(root, f));
  const res = path.join(root, 'client/android/app/src/main/res');
  for (const d of fs.readdirSync(res)) {
    const f = path.join(res, d, 'splash.png');
    if (!fs.existsSync(f)) continue;
    const head = fs.readFileSync(f).subarray(16, 24);
    await shot(splash(d.includes('night')), head.readUInt32BE(0), head.readUInt32BE(4), f);
  }
  await b.close();
  console.log('готово');
})();
