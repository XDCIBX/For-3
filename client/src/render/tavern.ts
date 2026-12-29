import * as THREE from 'three';
import { Rng } from '@game/shared';
import { G, part, toon } from './toon';
import { ashlarTex, boardTex, clothTex, plasterTex, repeated, rockTex, rugTex, woodTex } from './textures';
import { fine } from './details';
import { wbox } from './architecture';
import { lathe, plate, tube } from './forge';
import { barrelProp, crateProp, logProp } from './props';
import { DARK, OAK, STAR8, bottle, candle, dinner, hanging, hangingCloak, innDoor, jug, keg, leadedWindow, lute, mug, noticeBoard, pan, purse, put, roundTable, sleepingCat, stool, trophy, wheelLamp } from './innprops';
import { bakeStaticSteps, crafted } from './bake';
import { paced, pacedInto } from './pace';
import { KeeperModel } from './soldiers';
import { canvasLabel, finishStage, makeSun, type Stage } from './env';
import { FireField, Flame } from './fire';
import type { Particles } from './particles';
import { t } from '../i18n';

/** Таверна «Три кружки»: зал без передней стены. Утварь — `innprops.ts`. */
export class TavernStage implements Stage {
  /** Вывеска таверны: надпись перерисовывается при смене языка. */
  private sign: THREE.Mesh | null = null;

  setSignText() {
    if (!this.sign) return;
    const mat = this.sign.material as THREE.MeshBasicMaterial;
    mat.map?.dispose();
    mat.map = canvasLabel(t('tavern.sign'), { color: '#ffd54a', stroke: '#3a1a0a', w: 1024, h: 160 });
    mat.needsUpdate = true;
  }

  readonly name = 'tavern';
  readonly scene = new THREE.Scene();
  sun!: THREE.DirectionalLight;
  shadowsDirty = true;
  private flames: Flame[] = [];
  private lights: THREE.PointLight[] = [];
  private spots: { x: number; y: number; z: number; s: number }[] = [];
  private wicks: FireField | null = null;
  private keeper!: KeeperModel;
  private cat = new THREE.Group();
  private t = 0;
  private emitT = 0;
  /** Позиции героев перед стойкой. */
  readonly slots = [new THREE.Vector3(-2.3, 0, 1.6), new THREE.Vector3(0, 0, 2.2), new THREE.Vector3(2.3, 0, 1.6)];

  /** Стройка по частям (см. Stage.building). */
  building: Generator<void> | null;

  constructor(lazy = false) {
    this.building = this.build();
    if (!lazy) finishStage(this);
  }

  private *build(): Generator<void> {
    const s = this.scene;
    s.background = new THREE.Color(0x1e1420);
    s.add(new THREE.HemisphereLight(0xffd8a8, 0x3a2418, 0.3));
    this.sun = makeSun(0.9, 0xffc890, [6, 14, 10], 14, 1024);
    s.add(this.sun, this.sun.target);
    // Студийный свет на героя у стойки: тёплый ключевой спереди и холодный контровой сзади
    const key = new THREE.DirectionalLight(0xffe0b8, 1.6);
    key.position.set(-2.5, 4, 8);
    key.target.position.copy(this.slots[1]);
    const rim = new THREE.DirectionalLight(0x9ab8ff, 1.3);
    rim.position.set(2.5, 3.5, -2);
    rim.target.position.copy(this.slots[1]);
    s.add(key, key.target, rim, rim.target);

    const [wood, plaster, ash, board] = yield* paced(() => [woodTex(), plasterTex(), ashlarTex(), boardTex()]);
    const add = (o: THREE.Object3D, x: number, y: number, z: number, ry = 0) => {
      s.add(put(o, x, y, z, ry));
      return o;
    };
    // Доска вдоль x: волокна идут по длине
    const plank = (len: number, h: number, d: number, col: number, x: number, y: number, z: number, map: THREE.Texture = wood, rough?: number) =>
      part(wbox(h, +len.toFixed(2), d, 1.4), col, { pos: [x, y, z], rot: [0, 0, Math.PI / 2], map, rough, outline: false });
    const rnd = new Rng(41);
    const GLASS = [0x2f8a50, 0x9a2f4a, 0x2f558f, 0xc88a2a, 0x7a35b0, 0x4a7a6a];
    yield* pacedInto(s, () => {
      // Пол из широких досок, у каждой свой тон; гвозди по концам
      const boards = fine() ? 16 : 8, bw = 12 / boards;
      for (let i = 0; i < boards; i++) {
        let x = -8;
        while (x < 8) {
          const len = Math.min(8 - x, i % 2 && x === -8 ? 2.6 : rnd.range(3.4, 5.6));
          s.add(plank(len - 0.02, 0.1, bw - 0.02, [0xa06c38, 0x946030, 0xa8743e, 0x9a6634][rnd.int(0, 3)], x + len / 2, -0.05, -6 + (i + 0.5) * bw, wood, 0.6));
          if (fine()) for (const e of [0.12, len - 0.12]) for (const q of [-0.22, 0.22]) s.add(part(G.cyl(0.016, 0.016, 0.006, 6), 0x4a4038, { pos: [x + e, 0.002, -6 + (i + 0.5) * bw + q * bw], metal: 0.5, outline: false }));
          x += len;
        }
      }
      s.add(part(G.box(16, 0.04, 12), 0x2a1a10, { pos: [0, -0.12, 0], outline: false }));
    }, this.spots, this.flames, rnd);
    yield;

    yield* pacedInto(s, () => {
      // Ковёр с узором; на краях — бахрома из кисточек
      const rug = new THREE.Mesh(new THREE.CircleGeometry(2.6, 64).rotateX(-Math.PI / 2), toon(0xffffff, { map: rugTex(), rough: 0.95 }));
      rug.scale.set(1.5, 1, 0.8);
      rug.position.set(0, 0.02, 1.8);
      rug.receiveShadow = true;
      s.add(rug);
      if (fine()) {
        const tassel = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.012, 0.02, 0.16, 4).rotateZ(Math.PI / 2).translate(0.08, 0, 0), toon(0xd8c8a0), 150);
        const dm = new THREE.Object3D();
        for (let i = 0; i < 150; i++) {
          const a = (i / 150) * Math.PI * 2;
          dm.position.set(Math.cos(a) * 2.6 * 1.5, 0.025, 1.8 + Math.sin(a) * 2.6 * 0.8);
          dm.rotation.set(0, -Math.atan2(Math.sin(a) / 0.8, Math.cos(a) / 1.5) + Math.sin(i * 7.3) * 0.12, 0);
          dm.updateMatrix();
          tassel.setMatrixAt(i, dm.matrix);
        }
        tassel.receiveShadow = true;
        s.add(tassel);
      }

      // Стены: штукатурка в фахверке, понизу — дощатая обшивка на каменном цоколе
      const WALL = 0xd9bf98;
      s.add(part(wbox(16, 7, 0.4, 4.6), WALL, { pos: [0, 3.5, -6], map: plaster, outline: false }));
      for (const sd of [-1, 1]) s.add(part(wbox(0.4, 7, 12, 4.6), sd < 0 ? 0xcdb18a : 0xc6aa84, { pos: [sd * 8, 3.5, 0], map: plaster, outline: false }));
      const panel = (len: number, x: number, z: number, ry: number) => {
        const g = new THREE.Group();
        g.add(part(wbox(len, 0.34, 0.26, 1.6), 0x978d82, { pos: [0, 0.17, 0.02], map: ash, outline: false }));
        const n = Math.round(len / 0.42);
        for (let i = 0; i < n; i++) g.add(part(wbox(+(len / n - 0.014).toFixed(3), 1.02, 0.07, 1.1), i % 3 ? 0x7d5029 : 0x724722, { pos: [-len / 2 + (i + 0.5) * (len / n), 0.84, 0.04 + (i % 2) * 0.008], map: wood, outline: false }));
        g.add(plank(len, 0.13, 0.2, DARK, 0, 1.4, 0.06), plank(len, 0.05, 0.26, OAK, 0, 1.48, 0.07));
        add(g, x, 0, z, ry);
      };
      panel(16, 0, -5.8, 0);
      panel(12, -7.8, 0, Math.PI / 2);
      panel(7.1, 7.8, 2.45, -Math.PI / 2);
      panel(2.9, 7.8, -4.55, -Math.PI / 2);
      const beam = (w: number, h: number, d: number, x: number, y: number, z: number, rz = 0, col = DARK) => s.add(part(wbox(w, h, d, 1.1), col, { pos: [x, y, z], rot: [0, 0, rz], map: wood, outline: false }));
      for (const x of [-7.6, -2.3, 4.7, 7.6]) beam(0.36, 7, 0.36, x, 3.5, -5.7);
      s.add(plank(16.4, 0.36, 0.4, DARK, 0, 5.5, -5.7));
      // Подкосы фахверка
      for (const [x, sd] of [[-2.3, -1], [-7.6, 1], [4.7, 1], [7.6, -1]] as const) beam(0.22, 1.7, 0.24, x + sd * 0.62, 4.85, -5.72, sd * -0.82, 0x5e3a20);
      for (const sd of [-1, 1]) {
        const b = plank(12, 0.36, 0.4, DARK, sd * 7.7, 5.5, 0);
        b.rotation.set(0, Math.PI / 2, Math.PI / 2, 'YXZ');
        s.add(b);
        for (const z of [-3.6, 1.2, 5.6]) s.add(part(wbox(0.36, 7, 0.36, 1.1), DARK, { pos: [sd * 7.7, 3.5, z], map: wood, outline: false }));
      }
      // Потолочные балки с подпорками
      for (const z of [-4, -0.6, 3.4]) {
        s.add(plank(16, 0.36, 0.34, 0x4c2f1b, 0, 6.45, z));
        for (const sd of [-1, 1]) beam(0.2, 1.5, 0.22, sd * 7.05, 5.85, z, sd * 0.78, 0x4c2f1b);
      }
    }, this.spots, this.flames, rnd);
    yield;

    yield* pacedInto(s, () => {
      // Окно в свинцовом переплёте
      add(leadedWindow(), -5, 3.55, -5.8);

      // Вывеска: резная доска на цепях, по сторонам — кружки
      const signTex = canvasLabel(t('tavern.sign'), { color: '#ffd54a', stroke: '#3a1a0a', w: 1024, h: 160 });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 0.6), new THREE.MeshBasicMaterial({ map: signTex, transparent: true }));
      this.sign = sign;
      const signG = new THREE.Group();
      const curl: [number, number][] = [[-2.45, 0], [-2.3, 0.2], [-2.12, 0.2], [-2.0, 0.4], [0, 0.5], [2.0, 0.4], [2.12, 0.2], [2.3, 0.2], [2.45, 0], [2.3, -0.2], [2.12, -0.2], [2.0, -0.4], [0, -0.44], [-2.0, -0.4], [-2.12, -0.2], [-2.3, -0.2]];
      signG.add(part(plate('innSign', curl, 0.12, 0.03), 0x6a3f22, { pos: [0, 0, -0.09], map: wood, outline: false }));
      signG.add(part(plate('innSign2', curl.map(([x, y]) => [x * 0.955, y * 0.84]), 0.04, 0.012), 0x3c2314, { pos: [0, 0, -0.02], map: wood, outline: false }));
      sign.position.z = 0.03;
      signG.add(sign);
      for (const sd of [-1, 1]) {
        for (let k = 0; k < 9; k++) signG.add(part(G.torus(0.04, 0.011, Math.PI * 2, 5, 12), 0x4a4a52, { pos: [sd * 1.6, 0.5 + k * 0.058, -0.06], rot: [0, (k % 2) * (Math.PI / 2), 0], metal: 0.65, outline: false }));
        signG.add(part(G.sphere(0.05, 10, 8), 0xd8ac4c, { pos: [sd * 2.2, 0, 0.0], metal: 0.8, rough: 0.3, outline: false }));
      }
      signG.position.set(1.2, 4.66, -5.42);
      s.add(signG);
      add(trophy(), 6.15, 3.85, -5.72);
    }, this.spots, this.flames, rnd);
    yield;

    yield* pacedInto(s, () => {
      // Камин слева: кладка, арка из клинчатых камней, полка на кронштейнах, дымоход сужается кверху
      const fp = new THREE.Group();
      const STONE = 0x9a9086;
      fp.add(part(wbox(1.1, 0.16, 3.7, 1.4), 0x877d72, { pos: [0.35, 0.08, 0], map: ash, outline: false }));
      for (const sd of [-1, 1]) fp.add(part(wbox(0.9, 2.55, 0.72, 1.6), STONE, { pos: [0, 1.27, sd * 1.25], map: ash, outline: false }));
      fp.add(part(wbox(0.86, 0.72, 1.9, 1.6), STONE, { pos: [-0.02, 2.36, 0], map: ash, outline: false }));
      fp.add(part(wbox(0.2, 2.2, 1.9, 1.6), 0x2a1d16, { pos: [-0.2, 1.1, 0], map: ash, outline: false }));
      // Клинчатая арка
      const vn = 9;
      for (let i = 0; i < vn; i++) {
        const a0 = (i / vn) * Math.PI + 0.012, a1 = ((i + 1) / vn) * Math.PI - 0.012;
        const ring = (r: number, a: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];
        const key = i === (vn - 1) / 2;
        const r1 = key ? 1.36 : 1.2;
        fp.add(part(plate(`fpArch${i}`, [ring(0.88, a0), ring(r1, a0), ring(r1, (a0 + a1) / 2), ring(r1, a1), ring(0.88, a1), ring(0.88, (a0 + a1) / 2)], key ? 0.36 : 0.3, 0.02), key ? 0xb8ac9c : i % 2 ? 0xa69a8c : 0x8e8478, { pos: [0.42, 1.12, 0], rot: [0, Math.PI / 2, 0], map: rockTex(), outline: false }));
      }
      for (const sd of [-1, 1]) {
        fp.add(part(wbox(0.3, 0.94, 0.32, 1.1), 0xa69a8c, { pos: [0.42, 0.63, sd * 1.04], map: rockTex(), outline: false }));
        fp.add(part(wbox(0.38, 0.12, 0.42, 1.1), 0xb8ac9c, { pos: [0.42, 1.08, sd * 1.04], map: rockTex(), outline: false }));
      }
      fp.add(part(wbox(0.2, 3.5, 1.2, 1.2), 0x5e3a20, { pos: [0.12, 2.86, 0], rot: [Math.PI / 2, Math.PI / 2, 0], map: wood, outline: false }));
      for (const sd of [-1, 1]) fp.add(part(plate('fpBr', [[0, 0], [0.55, 0], [0.5, -0.12], [0.2, -0.3], [0.12, -0.5], [0, -0.52]], 0.2, 0.03), 0x5e3a20, { pos: [0.12, 2.77, sd * 1.25], map: wood, outline: false }));
      fp.add(part(lathe('flue', [[1.72, 0], [1.4, 0.5], [1.15, 1.2], [1.05, 4.2]], 4, Math.PI / 4), STONE, { pos: [-0.35, 2.95, 0], scale: [0.4, 1, 1.0], map: repeated(ash, 5, 4), outline: false }));
      // Решётка для дров, поленья, угли, котелок на крюке
      for (const sd of [-1, 1]) {
        fp.add(part(G.box(0.72, 0.045, 0.045), 0x3a3a42, { pos: [0.25, 0.32, sd * 0.42], metal: 0.6, outline: false }));
        for (const x of [-0.05, 0.56]) fp.add(part(G.box(0.045, 0.24, 0.045), 0x3a3a42, { pos: [x, 0.24, sd * 0.42], metal: 0.6, outline: false }));
        fp.add(part(G.sphere(0.06, 10, 8), 0xc99a3c, { pos: [0.6, 0.42, sd * 0.42], metal: 0.8, rough: 0.3, outline: false }));
      }
      for (let i = 0; i < 4; i++) {
        const l = logProp(0.085, 1.15, i + 1);
        l.position.set(0.12 + (i % 3) * 0.17, 0.36 + (i > 2 ? 0.17 : 0), 0);
        l.rotation.set(Math.PI / 2, 0, (i - 1.5) * 0.12);
        fp.add(l);
      }
      for (let i = 0; i < 12; i++) fp.add(part(G.dodeca(0.05), i % 2 ? 0x2a1712 : 0x7a2a10, { pos: [0.0 + rnd.range(0, 0.55), 0.19, rnd.range(-0.45, 0.45)], emissive: i % 2 ? 0 : 0xff5210, emissiveIntensity: i % 2 ? 0 : 1.1, outline: false }));
      fp.position.set(-7.42, 0, -1.5);
      s.add(fp);
      const fire = new Flame(0.95);
      fire.group.position.set(-7.12, 0.38, -1.5);
      s.add(fire.group);
      this.flames.push(fire);
      // На полке: кружки, свеча, кувшин; над полкой — лютня
      add(mug(), -6.98, 2.96, -2.75, 0.6);
      add(jug(), -7.0, 2.96, -0.4, 1.2);
      add(mug(false), -6.95, 2.96, -2.4, 2.2);
      this.light(candle(0.2), -6.92, 2.96, -0.85);
      const lt = lute();
      lt.rotation.set(0, Math.PI / 2, 0.5, 'YXZ');
      lt.position.set(-7.55, 3.5, 2.9);
      s.add(lt);
      // Поленница у камина
      for (let i = 0; i < 9; i++) {
        const row = i < 4 ? 0 : i < 7 ? 1 : 2, k = i - (row === 0 ? 0 : row === 1 ? 4 : 7);
        const l = logProp(0.12, 0.62, i + 5);
        l.position.set(-7.25, 0.13 + row * 0.21, 0.95 + (k + row * 0.5) * 0.25);
        l.rotation.set(0, (i % 2) * 0.1, Math.PI / 2);
        s.add(l);
      }
    }, this.spots, this.flames, rnd);
    yield;

    yield* pacedInto(s, () => {
      // Стойка: филёнки в рамах, толстая столешница, латунная подножка, краны
      const counter = new THREE.Group();
      counter.add(part(wbox(7, 1.2, 0.96, 1.4), 0x6a4022, { pos: [0, 0.6, 0], map: board, outline: false }));
      for (let i = 0; i < 3; i++) counter.add(plank(7.36, 0.13, 0.43, [0x8f5c30, 0x865428, 0x966236][i], 0, 1.31, -0.434 + i * 0.434, wood, 0.35));
      counter.add(plank(7.26, 0.07, 1.2, DARK, 0, 1.215, 0), plank(7.14, 0.2, 1.06, DARK, 0, 0.1, 0));
      for (let i = 0; i < 6; i++) {
        const x = -2.92 + i * 1.168;
        counter.add(part(wbox(0.94, 0.78, 0.04, 1), i % 2 ? 0x8a5a30 : 0x80522a, { pos: [x, 0.71, 0.49], map: wood, outline: false }));
        counter.add(part(plate('cpanel', [[-0.33, -0.25], [0.33, -0.25], [0.33, 0.16], [0.2, 0.25], [-0.2, 0.25], [-0.33, 0.16]], 0.05, 0.02), 0x9a673a, { pos: [x, 0.71, 0.52], map: wood, outline: false }));
        counter.add(part(plate('cstar', STAR8(0.1, 0.045), 0.03, 0.01), 0xc99a3c, { pos: [x, 0.71, 0.555], metal: 0.75, rough: 0.35, outline: false }));
      }
      for (let i = 0; i < 7; i++) counter.add(part(lathe('cpil', [[0.05, 0.2], [0.075, 0.24], [0.05, 0.32], [0.065, 0.7], [0.05, 1.05], [0.08, 1.12], [0.08, 1.19]], 12), DARK, { pos: [-3.5 + i * 1.168, 0, 0.5], map: wood, outline: false }));
      counter.add(part(G.cyl(0.035, 0.035, 6.9, 10), 0xc99a3c, { pos: [0, 0.27, 0.74], rot: [0, 0, Math.PI / 2], metal: 0.8, rough: 0.28, outline: false }));
      for (let i = 0; i < 5; i++) counter.add(part(tube('crail', [[0, 0.27, 0.74], [0, 0.22, 0.62], [0, 0.2, 0.5]], 0.022, 0.022, 6, 6), 0xc99a3c, { pos: [-3.2 + i * 1.6, 0, 0], metal: 0.8, rough: 0.3, outline: false }));
      counter.position.set(1.4, 0, -2.6);
      counter.traverse((o) => (o.castShadow = true));
      s.add(counter);
      const top = 1.375;
      add(mug(), -1.2, top, -2.35, 0.4);
      add(mug(), 2.55, top, -2.25, 2.6);
      add(mug(), 2.85, top, -2.5, 1.2);
      add(bottle(0, 0x2f8a50, 0), 0.05, top, -2.62);
      add(bottle(1, 0x9a2f4a, 2), 3.75, top, -2.55);
      add(jug(0x7a6a8a), 4.35, top, -2.7, 0.8);
      add(dinner(2), 3.25, top, -2.2);
      add(purse(), -0.55, top, -2.25, 0.5);
      this.light(candle(0.24), -1.75, top, -2.6);
      this.light(candle(0.16), 4.75, top, -2.3);
      // Полотенце через край стойки
      s.add(part(wbox(0.42, 0.02, 1.1, 1), 0xe8dcc4, { pos: [1.55, top + 0.012, -2.55], map: clothTex(), outline: false }));
      s.add(part(wbox(0.42, 0.42, 0.02, 1), 0xe8dcc4, { pos: [1.55, top - 0.2, -1.94], map: clothTex(), outline: false }));
    }, this.spots, this.flames, rnd);
    yield;

    yield* pacedInto(s, () => {
      // Полки: бутыли разных форм, кувшины, стопка тарелок
      for (const [r, y] of [[0, 2.55], [1, 3.4]] as const) {
        s.add(plank(5.7, 0.1, 0.6, OAK, 1.2, y, -5.5));
        for (const x of [-1.35, 0.35, 2.05, 3.75]) s.add(part(plate('shBr', [[0, 0], [0.5, 0], [0.42, -0.08], [0.14, -0.2], [0.08, -0.34], [0, -0.36]], 0.07, 0.015), DARK, { pos: [x, y - 0.05, -5.78], rot: [0, -Math.PI / 2, 0], map: wood, outline: false }));
        let x = -1.42;
        for (let i = 0; i < 13; i++) {
          const k = (i * 5 + r * 3) % 8;
          if (k === 6) add(jug([0x9a5a34, 0x7a6a5a][r]), x, y + 0.05, -5.5, i);
          else if (k === 7) add(mug(false), x, y + 0.05, -5.48, i * 1.3);
          else add(bottle((i + r) % 4, GLASS[(i * 3 + r * 2) % 6], i + r), x, y + 0.05, -5.5 + (i % 2) * 0.06, i * 0.7);
          x += 0.42 + (k === 6 ? 0.04 : 0) + (i % 3) * 0.015;
        }
      }
    }, this.spots, this.flames, rnd);
    yield;

    yield* pacedInto(s, () => {
      // Бочонки с кранами на козлах, бочки
      for (const [x, y] of [[5.75, 0.78], [6.95, 0.78], [6.35, 1.72]] as const) add(keg(0.52, 1.05), x, y, -4.85);
      for (const z of [-5.15, -4.55]) s.add(plank(2.5, 0.16, 0.16, DARK, 6.35, 0.2, z));
      for (const x of [5.2, 6.35, 7.5]) s.add(part(wbox(0.16, 0.34, 0.9, 1), OAK, { pos: [x, 0.17, -4.85], map: wood, outline: false }));
      add(barrelProp(1.05), 7.1, 0, 4.4, 0.5);
      add(barrelProp(1.0), 6.35, 0, 4.95, 2);
      add(barrelProp(1.15), -6.5, 0, 4.0, 1);
      add(crateProp(1.0), -7.1, 0, 5.1, 0.2);

      // Правая стена: дверь, доска объявлений, плащи на крючках
      add(innDoor(), 7.78, 0, -2.1, -Math.PI / 2);
      add(noticeBoard(), 7.74, 2.75, 2.5, -Math.PI / 2);
      s.add(part(wbox(1.9, 0.16, 0.08, 1), DARK, { pos: [7.74, 2.62, 4.5], rot: [0, Math.PI / 2, 0], map: wood, outline: false }));
      [0x3a5a7a, 0x6a2f2a, 0x4a5a34].forEach((c, i) => add(hangingCloak(c, 1.2 + (i % 2) * 0.2), 7.7, 2.6, 3.95 + i * 0.55, -Math.PI / 2));

      // Столы: еда, кружки, свечи, табуреты
      for (const [i, x, z] of [[0, -5, 1.6], [1, 5.4, 1.3]] as const) {
        const tb = roundTable();
        tb.traverse((o) => (o.castShadow = true));
        add(tb, x, 0, z, i);
        for (const a of [0.5, 2.6, 4.4]) {
          const st = stool(a);
          st.traverse((o) => (o.castShadow = true));
          add(st, x + Math.cos(a) * 1.65, 0, z + Math.sin(a) * 1.65);
        }
        this.light(candle(0.26), x, 1.075, z + 0.05);
        add(dinner(i), x - 0.15, 1.075, z - 0.55, 0.4 + i);
        add(dinner(1 - i), x + 0.6, 1.075, z + 0.25, 2 + i);
        add(mug(), x - 0.6, 1.075, z + 0.15, 2.5);
        add(mug(i === 0), x + 0.1, 1.075, z + 0.7, 0.8);
        add(bottle(i + 1, GLASS[i + 1], 3 * i), x + 0.62, 1.075, z - 0.38);
      }
    }, this.spots, this.flames, rnd);
    yield;

    yield* pacedInto(s, () => {
      // Припасы под балками, медь над стойкой
      ([[-3.6, 0], [-3.1, 1], [-2.75, 2], [4.9, 3], [5.5, 0], [6.1, 1], [3.3, 2]] as const).forEach(([x, k]) => add(hanging(k), x, 6.28, -4, x));
      [0, 1, 1, 0].forEach((k, i) => add(pan(k), 3.66 + i * 0.32, 6.28, -4, i * 0.4));

      // Люстра-колесо
      const ch = wheelLamp(1.1);
      ch.position.set(0, 4.7, 0.5);
      s.add(ch);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.39;
        this.light(candle(0.19), Math.cos(a) * 1.1, 4.76, 0.5 + Math.sin(a) * 1.1);
      }
      this.wicks = new FireField(this.spots);
      s.add(this.wicks.mesh);
    }, this.spots, this.flames, rnd);
    yield;

    // Хозяин за стойкой
    this.keeper = yield* crafted(() => new KeeperModel());
    this.keeper.root.position.set(1.2, 0, -3.75);
    s.add(this.keeper.root);

    // Кот спит на бочке
    this.cat.add(sleepingCat());
    this.cat.position.set(-6.5, 1.0, 4.0);
    this.cat.rotation.y = 0.9;
    s.add(this.cat);

    yield;
    // Свет
    const fireL = new THREE.PointLight(0xff7a2a, 14, 10, 1.5);
    fireL.position.set(-6.2, 1.2, -1.5);
    const chL = new THREE.PointLight(0xffc070, 12, 14, 1.4);
    chL.position.set(0, 4.2, 0.5);
    this.lights.push(fireL, chL);
    s.add(fireL, chL);
    s.traverse((o) => ((o as THREE.Mesh).isMesh && (o.receiveShadow = true)));
    this.keeper.root.userData.dynamic = true;
    this.cat.userData.dynamic = true;
    yield;
    yield* bakeStaticSteps(s, 6);
  }

  /** Поставить свечу; её огонёк рисует общий FireField. */
  private light(c: THREE.Group, x: number, y: number, z: number) {
    this.scene.add(put(c, x, y, z));
    this.spots.push({ x, y: y + c.userData.wick - 0.02, z, s: 0.13 });
  }

  update(dt: number, fx: Particles) {
    this.t += dt;
    for (const f of this.flames) f.update(dt);
    this.wicks?.update();
    this.lights[0].intensity = 14 + Math.sin(this.t * 11) * 2 + Math.sin(this.t * 27) * 1;
    this.lights[1].intensity = 12 + Math.sin(this.t * 7) * 0.6;
    this.keeper.update(dt);
    this.cat.scale.y = 1 + Math.sin(this.t * 1.8) * 0.04;
    this.emitT -= dt;
    if (this.emitT <= 0) {
      this.emitT = 0.08;
      fx.glow({ x: -6.9 + (Math.random() - 0.5) * 0.6, y: 0.6, z: -1.5 + (Math.random() - 0.5) * 0.8, vx: 0.2, vy: 1.2, vz: 0, life: 0.9, size: 0.1, color: 0xffa040 });
      // Пылинки в свете
      fx.glow({ x: (Math.random() - 0.5) * 12, y: Math.random() * 4, z: (Math.random() - 0.5) * 6, vx: (Math.random() - 0.5) * 0.1, vy: 0.05, vz: 0, life: 4, size: 0.06, color: 0xffe0a0, alpha: 0.6 });
    }
  }
}

