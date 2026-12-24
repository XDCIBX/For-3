import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Экран загрузки (boot.html) с картой и логотипом — прямо в страницу: виден до скриптов. */
const file = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const boot = () => ({
  name: 'boot-screen',
  transformIndexHtml: (html: string) =>
    html.replace('<!--boot-->', () => {
      const page = file('./boot.html').replace(/^<!--[\s\S]*?-->\s*/, '');
      const svg = (p: string) => file(p).trim().replace(/>\n+</g, '><');
      return `<!--boot-->${page.replace('<!--map-->', () => svg('./src/ui/worldmap.svg')).replace('<!--logo-->', () => svg('./src/ui/logo.svg'))}<!--/boot-->`;
    }),
});

// mode "demo" — однофайловая веб-демо (одиночная игра с ботами), шрифт из Google Fonts
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  return {
    base: './',
    plugins: [boot()],
    server: { port: 5173 },
    resolve: {
      alias: demo ? [{ find: /^@fontsource\/rubik\/.*\.css$/, replacement: fileURLToPath(new URL('./src/empty.css', import.meta.url)) }] : [],
    },
    build: {
      target: 'es2020',
      chunkSizeWarningLimit: 1500,
      assetsInlineLimit: 0,
      outDir: demo ? 'dist-demo' : 'dist',
      rollupOptions: demo ? { output: { inlineDynamicImports: true } } : {},
    },
  };
});
