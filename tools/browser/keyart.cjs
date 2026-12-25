// Ключевой арт (капсулы Steam): [Q=ultra] node keyart.cjs <имя> <WxH> [wide|tall|hero] — dev-сервер на 5173.
// Воин, маг и лучник в боевых позах на дороге, за ними замок, над замком — дракон. Сцена — облёт (render/flight.ts).
// CITY — чей замок (0 красный, 1 сиреневый, 2 зелёный), CAM='назад,вбок,вверх;взгляд вбок,вверх;fov', BACK — далеко ли герои от костра, DR='за героями,вбок,вверх,поворот,фаза взмаха',
// POSE='умение:время;…' — поза каждого из троих.
const { chromium } = require('playwright');
const fs = require('node:fs');
const [name, size, kind = 'wide'] = process.argv.slice(2);
const [W, H] = size.split('x').map(Number);
const PRESET = {
  wide: { cam: '5.2,-1.2,1;-1.35,1.75;44', dr: '12.5,4.4,4.05,-0.75' },
  tall: { cam: '6,0,1.05;-0.1,2.95;61', dr: '10.5,0.9,4.4,-0.45' },
  hero: { cam: '6.6,-0.4,1;-0.4,1.6;34', dr: '13,6.5,3.5,-0.75' },
}[kind];
const cam = (process.env.CAM ?? PRESET.cam).split(';').map((s) => s.split(',').map(Number));
const dr = (process.env.DR ?? PRESET.dr).split(',').map(Number);
const POSE = (process.env.POSE ?? '1:0.16;3:0.3;0:0.05').split(';').map((s) => s.split(':').map(Number));
const CITY = Number(process.env.CITY ?? 1);
const TMO = Number(process.env.TMO) || 240000;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await ctx.addInitScript((q) => localStorage.setItem('three-heroes-settings', JSON.stringify({ name: 'Lyra', lang: 'en', quality: q, sound: false, music: false })), process.env.Q ?? 'high');
  const p = await ctx.newPage();
  p.setDefaultTimeout(TMO);
  p.on('pageerror', (e) => console.log('ОШИБКА СТРАНИЦЫ', e.message));
  await p.goto('http://localhost:5173/?shots=1', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#create', { state: 'attached' });
  const url = await p.evaluate(
    ([cam, dr, CITY, POSE, BACK]) => {
      const S = window.__shared;
      const e = window.__app.engine;
      window.__app.frame = () => {};
      e.startFlight();
      while (!e.buildFlight(500));
      const f = e.flight;
      // Направление от костра к замку; герои стоят на дороге лицом к камере
      const c = f.stage.world.cities[CITY];
      const len = Math.hypot(c.x, c.z);
      const u = { x: c.x / len, z: c.z / len };
      const at = (fwd, side, y) => [u.x * (BACK + fwd) - u.z * side, y, u.z * (BACK + fwd) + u.x * side];
      const face = Math.atan2(-u.x, -u.z);
      const gear = { warrior: ['sword'], mage: ['staff'], archer: ['bow'] };
      const st = { speed: 0, v: 0, dir: 0, dead: false, stun: false, frozen: false, whirl: false, dash: false, invuln: false, buff: false };
      const place = [[0, 0, 0], [0.9, 1.75, -0.3], [0.9, -1.75, 0.3]];
      f.trio.forEach((h, i) => {
        const cls = ['warrior', 'mage', 'archer'][i];
        const eq = {};
        for (const t of gear[cls]) {
          const it = S.makeItem(S.TEMPLATE_BY_ID[t], 'legendary', 20);
          eq[it.slot] = it;
        }
        h.setEquip(eq);
        h.root.visible = true;
        h.root.position.set(...at(place[i][0], place[i][1], 0));
        h.root.rotation.y = face + place[i][2];
        h.aura.visible = false;
        for (let k = 0; k < 40; k++) h.update(0.033, st);
        h.playCast(POSE[i][0]);
        for (let k = 0; k < POSE[i][1] - 1e-6; k += 1 / 120) h.update(1 / 120, st);
        h.aura.visible = false;
      });
      // Кусты, трава и цветы, которые закрыли бы героев, прячем под землю
      const eye = at(-cam[0][0], cam[0][1], 0);
      const M = f.trio[0].root.matrix.clone();
      const gone = [];
      for (const pass of [0, 1])
        f.stage.scene.traverse((o) => {
          if (!o.isInstancedMesh) return;
          o.geometry.computeBoundingSphere();
          const big = o.geometry.boundingSphere.radius > 0.5;
          for (let i = 0; i < o.count; i++) {
            o.getMatrixAt(i, M);
            const x = M.elements[12], z = M.elements[14];
            const d = (x - eye[0]) * u.x + (z - eye[2]) * u.z;
            const near = d > -2 && d < cam[0][0] + 1.6 && Math.abs((x - eye[0]) * -u.z + (z - eye[2]) * u.x) < 7;
            // Второй проход — ягоды и карточки листвы убранных кустов
            if (pass ? gone.some((q) => Math.hypot(q[0] - x, q[1] - z) < 1.5) : near && (big || d < 3.4)) {
              if (!pass && big) gone.push([x, z]);
              M.elements[13] = -50;
              o.setMatrixAt(i, M);
            }
          }
          o.instanceMatrix.needsUpdate = true;
        });
      const g = f.dragon;
      g.root.position.set(...at(dr[0], dr[1], dr[2]));
      g.root.rotation.set(0, face + dr[3], 0);
      const wing = dr[4] ?? 26;
      for (let k = 0; k < wing; k++) g.update(0.033, { moving: false, windup: false, stun: false, frozen: false, burn: false, slow: false, spawning: false, skill: 'F' });
      f.update = () => {
        f.sky.position.set(e.camera.position.x, 0, e.camera.position.z);
        if (!f.sky.parent) f.stage.scene.add(f.sky);
      };
      e.fly();
      e.camera.fov = cam[2][0];
      e.camera.updateProjectionMatrix();
      e.camOverride = { pos: at(-cam[0][0], cam[0][1], cam[0][2]), look: at(0, cam[1][0], cam[1][1]), fov: cam[2][0] };
      e.stage.shadowsDirty = true;
      document.querySelector('#boot').style.display = 'none';
      document.querySelector('#ui').style.display = 'none';
      for (let k = 0; k < 3; k++) e.frame(0.03);
      return document.querySelector('#game').toDataURL('image/png');
    },
    [cam, dr, CITY, POSE, Number(process.env.BACK ?? 13.2)],
  );
  fs.writeFileSync(`${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
  console.log('снято', name);
  await b.close();
})();
