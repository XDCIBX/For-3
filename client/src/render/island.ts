import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CITY_R, MERCHANT, MERCHANT_NPC, Rng, cityRot, cityToWorld, type Obstacle, type Town, type WorldData, type Vec2 } from '@game/shared';
import { CityModel } from './town';
import { MerchantModel } from './soldiers';
import { G, addOutline, faceted, glow, instancedOutline, part, swayToon, toon } from './toon';
import { barkTex, boardTex, clothTex, foliageTex, grassTex, hideTex, leafTex, normalFor, repeated, rockTex, sandTex, stoneTex, thatchTex, woodTex } from './textures';
import { gableGeo, gableRoof, shadeHex as shade, wbox, wcyl } from './architecture';
import { lathe, tube } from './forge';
import { fine } from './details';
import { bakeStatic } from './bake';
import { splitInstanced, splitMesh } from './chunks';
import { DETAIL, count } from './detail';
import { Flame, makeSun, portalMaterial, skyTexture, waterMaterial, type Stage } from './env';
import type { Particles } from './particles';

/** Форма береговой линии (одинаковая для земли, пены и воды). */
export function shoreRadius(a: number): number {
  return 35.4 + 0.9 * Math.sin(3 * a + 1.3) + 0.6 * Math.sin(5 * a + 0.4) + 0.35 * Math.sin(11 * a + 2);
}

function distToSeg(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x;
  const abz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.z - a.z) * abz) / (abx * abx + abz * abz || 1)));
  return Math.hypot(a.x + abx * t - p.x, a.z + abz * t - p.z);
}

function noise2(x: number, z: number): number {
  return (Math.sin(x * 0.31 + z * 0.17) + Math.sin(x * 0.13 - z * 0.29 + 1.7) + Math.sin((x + z) * 0.53 + 0.3) * 0.5) / 2.5;
}

/** Слегка изогнутые «пути» от лагеря к порталам. */
function pathPoints(s: Vec2): Vec2[] {
  const pts: Vec2[] = [];
  const n = 10;
  const len = Math.hypot(s.x, s.z);
  const px = -s.z / len;
  const pz = s.x / len;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const bend = Math.sin(t * Math.PI) * 2.2 * Math.sin(s.x * 0.7 + s.z);
    pts.push({ x: s.x * t + px * bend, z: s.z * t + pz * bend });
  }
  return pts;
}


/** Детерминированный «шум» по координате вершины — швы геометрии не расходятся. */
function vhash(x: number, y: number, z: number): number {
  const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return h - Math.floor(h);
}

/**
 * Делает форму живой: смещает вершины шумом и запекает затенение в цвет вершин
 * (низ и глубина кроны темнее — дешёвая имитация ambient occlusion).
 */
function organic(geo: THREE.BufferGeometry, amp: number, ao: number, droop: boolean): THREE.BufferGeometry {
  const p = geo.attributes.position;
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const maxR = Math.max(bb.max.x, -bb.min.x, bb.max.z, -bb.min.z);
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    const n1 = vhash(x, y, z) - 0.5;
    const n2 = vhash(z + 3.1, x - 1.7, y + 0.3) - 0.5;
    const k = 1 + n1 * amp * 2.2;
    let ny = y + n2 * amp;
    if (droop) ny -= (r / maxR) * (r / maxR) * 0.25 * (0.6 + n2);
    p.setXYZ(i, x * k, ny, z * k);
    const hK = (y - bb.min.y) / Math.max(0.01, bb.max.y - bb.min.y);
    const out = Math.min(1, r / (maxR * 0.85));
    const shade = ao + (1 - ao) * Math.min(1, 0.35 + hK * 0.45 + out * 0.45) + n1 * 0.08;
    col[i * 3] = shade;
    col[i * 3 + 1] = shade;
    col[i * 3 + 2] = shade * 0.96;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Корневое расширение и неровная кора у основания ствола. */
function flare(geo: THREE.BufferGeometry, k: number): THREE.BufferGeometry {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const f = 1 + k * Math.max(0, 1 - y / 0.6) ** 2 * (0.7 + vhash(x, 0, z) * 0.6) + (vhash(x, y, z) - 0.5) * 0.12;
    p.setXYZ(i, x * f, y, z * f);
  }
  geo.computeVertexNormals();
  return geo;
}

export class IslandStage implements Stage {
  readonly name = 'island';
  readonly scene = new THREE.Scene();
  readonly sun: THREE.DirectionalLight;
  shadowsDirty = true;
  private flames: Flame[] = [];
  private fireLight: THREE.PointLight;
  private portals: { x: number; z: number; disc: THREE.Mesh }[] = [];
  private foam: THREE.Mesh;
  private t = 0;
  private emitT = 0;
  private paths: Vec2[][] = [];
  readonly world: WorldData;
  private butterflies: { m: THREE.Group; cx: number; cz: number; ph: number; r: number }[] = [];
  /** Открытый мир после дракона: та же природа, но карта больше и на ней три города героев. */
  readonly open: boolean;
  /** Во сколько раз карта больше острова. */
  private k: number;
  /** Множитель числа мелочей (трава, цветы, кусты) — плотность на большой карте чуть ниже. */
  private dens: number;
  readonly cities: CityModel[] = [];
  /** Торговцы за рыночной лавкой каждого города. */
  private merchants: MerchantModel[] = [];
  private cityObs: Obstacle[] = [];
  private ground!: THREE.Mesh;

  constructor(world: WorldData) {
    this.world = world;
    this.open = world.kind === 'open';
    this.k = this.open ? (world.radius + 2.4) / 35.4 : 1;
    this.dens = this.open ? Math.min(3, this.k * this.k * 0.55) : 1;
    this.cityObs = world.obstacles.filter((o) => o.kind === 'city');
    const scene = this.scene;
    // Воздушная перспектива: даль тонет в дымке
    scene.fog = new THREE.Fog(0xc4d4dc, 55, 170);
    scene.background = skyTexture('#4f86c0', '#a9c8de', '#dce6ea');

    scene.add(new THREE.HemisphereLight(0xd8f0ff, 0x6a7a3a, 0.35));
    this.sun = makeSun(3.0, 0xfff0d2, [-26, 48, 22], 40, 2048);
    scene.add(this.sun, this.sun.target);

    this.paths = this.open ? (world.cities ?? []).map(pathPoints) : world.spawns.map(pathPoints);
    this.buildGround();
    this.buildWater();
    this.foam = this.buildFoam();

    const rng = new Rng(world.seed + 77);
    for (const o of world.obstacles) this.buildObstacle(o, rng);
    this.buildTrees(world.obstacles.filter((o) => o.kind === 'tree'));
    this.buildDecor(rng);
    if (!this.open) for (const s of world.spawns) this.buildPortal(s);
    this.buildCamp(rng);
    if (this.open) this.buildOpenCamps(rng);
    this.buildDistant(rng);

    // Неподвижные декорации склеиваем по участкам карты
    bakeStatic(this.scene, 12);
    if (this.open) {
      // Большая карта: трава, цветы, деревья и земля — по участкам, чтобы в кадр и в тени попадало только ближнее
      for (const o of [...this.scene.children]) if ((o as THREE.InstancedMesh).isInstancedMesh) splitInstanced(o as THREE.InstancedMesh, 16);
      splitMesh(this.ground, 16);
    }
    // Города героев — у каждого своё поселение со всеми улучшениями
    for (const o of this.cityObs) {
      const c = new CityModel({ structures: true, army: true });
      c.root.position.set(o.x, 0, o.z);
      c.root.rotation.y = o.rot;
      this.scene.add(c.root);
      c.root.updateMatrixWorld(true);
      this.cities.push(c);
      // Торговец у левой лавки площади — сбоку от прилавка, не под навесом (иначе сверху его не видно), лицом к площади
      const m = new MerchantModel();
      m.root.position.set(MERCHANT_NPC.x, 0, MERCHANT_NPC.z);
      m.root.rotation.y = MERCHANT.ry;
      c.root.add(m.root);
      this.merchants.push(m);
    }

    this.fireLight = new THREE.PointLight(0xff8a3a, 6, 9, 1.6);
    this.fireLight.position.set(0, 1.2, 0);
    scene.add(this.fireLight);
  }

  /** Береговая линия (на большой карте — растянутая). */
  private shore(a: number): number {
    return shoreRadius(a) * this.k;
  }

  /** Города героев: уровни поселений и цвета хозяев (по порядку игроков). */
  setCities(list: { town: Town | undefined; color: number }[]) {
    this.cities.forEach((c, i) => {
      const it = list[i];
      // В открытом мире у города всегда есть стены (хотя бы частокол): они твёрдые, внутрь — через ворота
      if (it) c.setTown(it.town ? { ...it.town, walls: Math.max(1, it.town.walls) } : it.town, it.color);
      c.root.visible = !!it;
    });
  }

  private isFree(x: number, z: number, pad: number, pathW = 1.6): boolean {
    for (const o of this.world.obstacles) if (Math.hypot(o.x - x, o.z - z) < (o.kind === 'city' ? CITY_R : o.r) + pad) return false;
    for (const p of this.paths) for (let i = 0; i < p.length - 1; i++) if (distToSeg({ x, z }, p[i], p[i + 1]) < pathW) return false;
    return true;
  }

  private pathDist(x: number, z: number): number {
    let d = 99;
    for (const p of this.paths) for (let i = 0; i < p.length - 1; i++) d = Math.min(d, distToSeg({ x, z }, p[i], p[i + 1]));
    return d;
  }

  private buildGround() {
    // На высоких уровнях сетка гуще: края троп и пятна травы мягче
    const rings = Math.round([0, 70, 92, 120][DETAIL.level] * (this.open ? 1.6 : 1));
    const segs = Math.round([0, 160, 220, 300][DETAIL.level] * (this.open ? 1.5 : 1));
    // Контактные тени: под кронами, у камней, палаток и пней земля темнее (запечённое затенение)
    const occluders = this.world.obstacles
      .filter((o) => o.kind !== 'pond' && o.kind !== 'campfire' && o.kind !== 'city')
      .map((o) => ({ x: o.x, z: o.z, r: o.kind === 'tree' ? 1.7 * o.scale : o.r, soft: o.kind === 'tree' ? 1.6 * o.scale : 0.9, k: o.kind === 'tree' ? 0.34 : 0.42 }));
    const maxR = 40 * this.k;
    // Сетка тенеотбрасывателей: каждой вершине — только соседи (на большой карте их сотни)
    const CELL = 6;
    const occGrid = new Map<string, typeof occluders>();
    for (const o of occluders) {
      const ext = o.r * 0.55 + o.soft;
      for (let gx = Math.floor((o.x - ext) / CELL); gx <= Math.floor((o.x + ext) / CELL); gx++)
        for (let gz = Math.floor((o.z - ext) / CELL); gz <= Math.floor((o.z + ext) / CELL); gz++) {
          const key = `${gx},${gz}`;
          let l = occGrid.get(key);
          if (!l) occGrid.set(key, (l = []));
          l.push(o);
        }
    }
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const uvs: number[] = [];
    // 1 — трава (текстура травинок), 0 — песок/тропа/камень (текстура песка)
    const detail: number[] = [];
    const c = new THREE.Color();
    const grassA = new THREE.Color(0x6a9a48);
    const grassB = new THREE.Color(0x557f3a);
    const grassC = new THREE.Color(0x7fa456);
    const dirt = new THREE.Color(0xa0835a);
    const dirtEdge = new THREE.Color(0x86683f);
    const sand = new THREE.Color(0xd8c79a);
    const wet = new THREE.Color(0xb09a70);
    const corrupt = new THREE.Color(0x6a4f86);
    const stone = new THREE.Color(0xa29c8e);
    const { pond, ruins, spawns } = this.world;
    pos.push(0, 0, 0);
    col.push(dirt.r, dirt.g, dirt.b);
    uvs.push(0, 0);
    detail.push(0);
    for (let i = 1; i <= rings; i++) {
      const rr = Math.pow(i / rings, 0.85) * maxR;
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2;
        const jitter = (Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1;
        const r = rr + (i < rings ? jitter * 0.12 : 0);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        const sr = this.shore(a);
        let y = 0;
        if (r > sr - 0.3) y = -Math.min(1.6, Math.pow((r - sr + 0.3) / 2.2, 1.4) * 1.6);
        y += noise2(x * 2, z * 2) * 0.05;
        // Под городами земля ровная — площадь и дорожки лежат без провалов
        for (const o of this.cityObs) {
          const dc = Math.hypot(x - o.x, z - o.z);
          if (dc < CITY_R + 2) y *= Math.max(0, (dc - CITY_R) / 2);
        }
        pos.push(x, y, z);
        uvs.push(x / 3.2, z / 3.2);
        let grassy = 1;
        // Цвет
        const n = noise2(x, z);
        c.copy(grassA).lerp(n > 0 ? grassC : grassB, Math.abs(n) * 0.8);
        const pd = this.pathDist(x, z);
        if (pd < 1.5) c.lerp(pd < 1.1 ? dirt : dirtEdge, pd < 1.1 ? 1 : 0.6);
        if (pd < 1.5) grassy = Math.min(grassy, Math.max(0, (pd - 0.9) / 0.6));
        const cd = Math.hypot(x, z);
        if (cd < 3.6) c.lerp(dirt, Math.min(1, (3.6 - cd) / 0.8));
        if (cd < 3.6) grassy = Math.min(grassy, Math.max(0, (cd - 2.8) / 0.8));
        if (!this.open) {
          for (const s of spawns) {
            const d = Math.hypot(x - s.x, z - s.z);
            if (d < 3.6) c.lerp(corrupt, Math.min(1, (3.6 - d) / 1.4) * 0.85);
          }
        } else {
          // Вытоптанные стоянки мобов и логова боссов
          for (const cp of this.world.camps ?? []) {
            const cr = cp.boss ? 6 : 3.2;
            const d = Math.hypot(x - cp.x, z - cp.z);
            if (d < cr) {
              c.lerp(cp.boss ? dirtEdge : dirt, Math.min(1, (cr - d) / 1.5) * (cp.boss ? 0.9 : 0.6));
              grassy = Math.min(grassy, Math.max(0, (d - cr + 1.5) / 1.5));
            }
          }
          // Луга вокруг городов светлее и ровнее
          for (const o of this.cityObs) {
            const d = Math.hypot(x - o.x, z - o.z);
            if (d < CITY_R + 1) c.lerp(grassC, 0.35);
          }
        }
        const rd = this.open ? 99 : Math.hypot(x - ruins.x, z - ruins.z);
        if (rd < 4.6) {
          c.lerp(stone, (Math.floor(x * 1.2) + Math.floor(z * 1.2)) % 2 === 0 ? 0.85 : 0.7);
          grassy = 0;
        }
        const pdd = Math.hypot(x - pond.x, z - pond.z);
        if (pdd < pond.r + 0.9) c.lerp(new THREE.Color(0x456f34), 0.5);
        if (r > sr - 2.4) c.lerp(sand, Math.min(1, (r - sr + 2.4) / 1.2));
        if (r > sr + 0.2) c.lerp(wet, Math.min(1, (r - sr - 0.2) / 1.5));
        if (r > sr - 2.4) grassy = Math.min(grassy, Math.max(0, 1 - (r - sr + 2.4) / 1.2));
        let ao = 0;
        for (const o of occGrid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
          const dd = Math.hypot(x - o.x, z - o.z) - o.r * 0.55;
          if (dd < o.soft) ao = Math.max(ao, o.k * (1 - Math.max(0, dd) / o.soft) ** 1.6);
        }
        if (ao > 0) c.multiplyScalar(1 - ao);
        col.push(c.r, c.g, c.b);
        detail.push(grassy);
      }
    }
    for (let j = 0; j < segs; j++) idx.push(0, 1 + ((j + 1) % segs), 1 + j);
    for (let i = 1; i < rings; i++) {
      for (let j = 0; j < segs; j++) {
        const a = 1 + (i - 1) * segs + j;
        const b = 1 + (i - 1) * segs + ((j + 1) % segs);
        const c2 = 1 + i * segs + j;
        const d = 1 + i * segs + ((j + 1) % segs);
        idx.push(a, b, c2, b, d, c2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('detail', new THREE.Float32BufferAttribute(detail, 1));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // Трава и песок смешиваются по атрибуту detail
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: grassTex(), roughness: 0.95, metalness: 0, envMapIntensity: 0.6, normalMap: normalFor(grassTex(), 3), normalScale: new THREE.Vector2(0.7, 0.7) });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.sandMap = { value: sandTex() };
      sh.vertexShader = 'attribute float detail;\nvarying float vDetail;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDetail = detail;');
      sh.fragmentShader =
        'uniform sampler2D sandMap;\nvarying float vDetail;\n' +
        sh.fragmentShader.replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
            float gTex = texture2D(map, vMapUv).r;
            float sTex = texture2D(sandMap, vMapUv * 1.6).r;
            // Крупные пятна поверх мелкого узора: повтор плитки не виден, луг живой и вдали
            float macro = texture2D(map, vMapUv * 0.137 + vec2(0.31, 0.17)).r * 0.6 + texture2D(sandMap, vMapUv * 0.061).r * 0.4;
            diffuseColor.rgb *= mix(sTex, gTex, vDetail) * mix(0.84, 1.12, smoothstep(0.55, 0.95, macro));
          #endif`,
        );
    };
    mat.customProgramCacheKey = () => 'ground';
    const ground = new THREE.Mesh(geo, mat);
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.ground = ground;
  }

  private buildWater() {
    const water = new THREE.Mesh(new THREE.CircleGeometry(220, 64).rotateX(-Math.PI / 2), waterMaterial(0x1a4560, 0x3a7f86, 34 * this.k, 52 * this.k));
    water.position.y = -0.45;
    this.scene.add(water);
    // Пруд
    const p = this.world.pond;
    if (p.r <= 0) return;
    const pondM = new THREE.Mesh(new THREE.CircleGeometry(p.r, 40).rotateX(-Math.PI / 2), waterMaterial(0x24526a, 0x4a8a88, 0, p.r * 1.5));
    pondM.position.set(p.x, 0.04, p.z);
    this.scene.add(pondM);
    const rim = new THREE.Mesh(new THREE.RingGeometry(p.r - 0.1, p.r + 0.35, 40).rotateX(-Math.PI / 2), toon(0x8a6a3a));
    rim.position.set(p.x, 0.03, p.z);
    this.scene.add(rim);
    const rng = new Rng(this.world.seed + 5);
    // Кувшинки
    for (let i = 0; i < 6; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(0.5, p.r - 0.6);
      const pad = new THREE.Mesh(new THREE.CircleGeometry(0.35, 12, 0.3, Math.PI * 2 - 0.6).rotateX(-Math.PI / 2), toon(0x3a6a30, { side: THREE.DoubleSide }));
      pad.position.set(p.x + Math.cos(a) * d, 0.07, p.z + Math.sin(a) * d);
      pad.rotation.y = rng.range(0, 6);
      this.scene.add(pad);
      if (i % 2 === 0) {
        const fl = part(G.sphere(0.1, 8, 6), 0xff9ad0, { pos: [pad.position.x, 0.14, pad.position.z], scale: [1, 0.6, 1], outline: 0.015 });
        this.scene.add(fl);
      }
    }
    // Камыши
    for (let i = 0; i < 14; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = p.r + rng.range(-0.2, 0.3);
      const g = new THREE.Group();
      g.add(part(G.cyl(0.025, 0.035, 1.1, 5), 0x5a9a3a, { pos: [0, 0.55, 0], outline: false }));
      g.add(part(G.capsule(0.06, 0.18), 0x7a4a26, { pos: [0, 1.05, 0], outline: 0.015 }));
      g.position.set(p.x + Math.cos(a) * d, 0, p.z + Math.sin(a) * d);
      g.rotation.set(rng.range(-0.15, 0.15), 0, rng.range(-0.15, 0.15));
      this.scene.add(g);
    }
  }

  private buildFoam(): THREE.Mesh {
    const segs = 200;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const r = this.shore(a) + 1.9;
      for (const [k, dr] of [
        [0, -0.5],
        [1, 0.7],
      ] as const) {
        pos.push(Math.cos(a) * (r + dr), 0, Math.sin(a) * (r + dr));
        uv.push(j / segs, k);
      }
    }
    for (let j = 0; j < segs; j++) {
      const a = j * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float time; varying vec2 vUv;
        void main(){
          float w = sin(vUv.x * 600.0 + time * 2.0) * 0.5 + 0.5;
          float edge = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.45, vUv.y);
          float pulse = 0.55 + 0.45 * sin(time * 1.4 + vUv.x * 40.0);
          gl_FragColor = vec4(1.0, 1.0, 1.0, edge * (0.45 + 0.35 * w) * pulse);
        }`,
      transparent: true,
      depthWrite: false,
    });
    const foam = new THREE.Mesh(geo, mat);
    foam.position.y = -0.4;
    this.scene.add(foam);
    return foam;
  }

  private buildObstacle(o: Obstacle, rng: Rng) {
    const s = this.scene;
    switch (o.kind) {
      case 'rock': {
        const g = new THREE.Group();
        const geo = faceted(new THREE.DodecahedronGeometry(1, 0));
        const m = new THREE.Mesh(geo, toon(rng.pick([0x9ea3a8, 0x8f959b, 0xa9a59a]), { map: rockTex() }));
        m.scale.set(o.r * 1.1, o.r * rng.range(0.7, 1.05), o.r * 1.0);
        m.position.y = o.r * 0.35;
        m.rotation.set(rng.range(0, 1), o.rot, rng.range(0, 0.5));
        m.castShadow = m.receiveShadow = true;
        addOutline(m, 0.04);
        g.add(m);
        const moss = new THREE.Mesh(geo, toon(0x5a8a3e, { map: leafTex() }));
        moss.scale.set(o.r * 0.85, o.r * 0.3, o.r * 0.8);
        moss.position.y = o.r * 0.75;
        moss.rotation.copy(m.rotation);
        if (rng.chance(0.6)) g.add(moss);
        if (rng.chance(0.5)) {
          const small = new THREE.Mesh(geo, toon(0x9ea3a8, { map: rockTex() }));
          small.scale.setScalar(o.r * 0.35);
          small.position.set(o.r * 0.9, o.r * 0.12, o.r * 0.4);
          addOutline(small, 0.03);
          g.add(small);
        }
        g.position.set(o.x, 0, o.z);
        s.add(g);
        break;
      }
      case 'stump': {
        const g = new THREE.Group();
        const st = part(G.cyl(0.42, 0.5, 0.5, 12), 0x7a4a26, { pos: [0, 0.25, 0], outline: 0.035, map: barkTex() });
        st.castShadow = true;
        g.add(st);
        g.add(part(G.cyl(0.38, 0.38, 0.02, 12), 0xe0b77a, { pos: [0, 0.51, 0], outline: false }));
        g.add(part(G.torus(0.22, 0.02, Math.PI * 2, 4, 16), 0xb3884f, { pos: [0, 0.52, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
        if (rng.chance(0.6)) {
          g.add(part(G.cyl(0.03, 0.03, 0.12, 6), 0xfff2d6, { pos: [0.35, 0.06, 0.2], outline: false }));
          g.add(part(G.halfSphere(0.09), 0xe0453a, { pos: [0.35, 0.12, 0.2], outline: 0.015 }));
        }
        g.position.set(o.x, 0, o.z);
        g.rotation.y = o.rot;
        s.add(g);
        break;
      }
      case 'pillar': {
        const g = new THREE.Group();
        const h = 2.6 * o.scale;
        const broken = o.variant === 1;
        const col = 0xd9d0bd;
        g.add(part(G.box(1.1, 0.3, 1.1), 0xc4baa6, { pos: [0, 0.15, 0], outline: 0.03, map: stoneTex() }));
        const shaft = part(new THREE.CylinderGeometry(0.42, 0.48, broken ? h * 0.55 : h, 12), col, { pos: [0, (broken ? h * 0.55 : h) / 2 + 0.3, 0], outline: 0.035, map: stoneTex() });
        shaft.castShadow = true;
        g.add(shaft);
        if (!broken) {
          g.add(part(G.box(1.05, 0.28, 1.05), 0xc4baa6, { pos: [0, h + 0.44, 0], outline: 0.03, map: stoneTex() }));
          if (o.variant === 2) g.add(part(G.box(1.2, 0.16, 0.5), 0x7bb04a, { pos: [0, h + 0.62, 0.1], outline: 0.02 }));
        } else {
          g.add(part(G.cone(0.42, 0.5, 12), col, { pos: [0, h * 0.55 + 0.55, 0], rot: [0.2, 0, 0.3], outline: 0.03 }));
          // Упавший обломок
          const piece = part(new THREE.CylinderGeometry(0.4, 0.4, 1.2, 12), col, { map: stoneTex(), pos: [1.2, 0.4, 0.3], rot: [0, 0.6, Math.PI / 2], outline: 0.035 });
          piece.castShadow = true;
          g.add(piece);
        }
        // Плющ
        const ivy = part(G.capsule(0.08, 0.9), 0x4f9a3a, { pos: [0.42, 0.9, 0], rot: [0, 0, 0.1], outline: false });
        g.add(ivy);
        g.position.set(o.x, 0, o.z);
        g.rotation.y = o.rot;
        s.add(g);
        break;
      }
      case 'tent': {
        const g = new THREE.Group();
        const col = o.variant === 0 ? 0xa84a3a : 0x3a5a8a;
        const tent = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.0, 4, 1), toon(col, { map: clothTex() }));
        tent.position.y = 1.0;
        tent.rotation.y = Math.PI / 4;
        tent.castShadow = true;
        addOutline(tent, 0.04);
        g.add(tent);
        const stripe = new THREE.Mesh(new THREE.ConeGeometry(1.52, 0.5, 4, 1, true), toon(0xfff2d6));
        stripe.position.y = 0.55;
        stripe.rotation.y = Math.PI / 4;
        g.add(stripe);
        const door = new THREE.Mesh(new THREE.CircleGeometry(0.55, 3), toon(0x3a2418));
        door.position.set(0, 0.5, 1.07);
        door.rotation.set(-0.47, 0, Math.PI / 2 + Math.PI);
        door.rotation.z = Math.PI / 2;
        g.add(door);
        g.add(part(G.cyl(0.04, 0.04, 0.6, 5), 0x7a4a26, { pos: [0, 2.2, 0], outline: false }));
        const flag = part(G.box(0.4, 0.25, 0.02), 0xffd54a, { pos: [0.2, 2.35, 0], outline: 0.015 });
        g.add(flag);
        g.position.set(o.x, 0, o.z);
        g.rotation.y = Math.atan2(-o.x, -o.z);
        s.add(g);
        break;
      }
      default:
        break;
    }
  }

  private buildTrees(trees: Obstacle[]) {
    const byVar = [0, 1, 2].map((v) => trees.filter((t) => t.variant === v));
    const dummy = new THREE.Object3D();
    // Хвоя ярусами с рваными, чуть провисшими краями
    const pineFoliage = organic(
      mergeGeometries(
        [0, 1, 2, 3, 4, 5].map((i) => new THREE.ConeGeometry(1.65 - i * 0.24, 1.25 - i * 0.05, 14, 2).translate(0, 1.55 + i * 0.5, 0).rotateY(i * 0.7)),
      )!,
      0.16,
      0.5,
      true,
    );
    // Лиственные кроны — много неровных комков разного размера
    const lumps = (n: number, r: number, h: number, cy: number, seed: number) => {
      const rr = new Rng(seed);
      const parts: THREE.BufferGeometry[] = [new THREE.IcosahedronGeometry(r * 0.75, 1).translate(0, cy, 0)];
      for (let i = 0; i < n; i++) {
        const a = rr.range(0, Math.PI * 2);
        const d = rr.range(0.35, 0.85) * r;
        parts.push(new THREE.IcosahedronGeometry(r * rr.range(0.38, 0.6), 1).translate(Math.cos(a) * d, cy + rr.range(-0.45, 0.6) * h, Math.sin(a) * d));
      }
      return mergeGeometries(parts)!;
    };
    const oakFoliage = organic(lumps(11, 1.6, 1.2, 2.75, 7), 0.12, 0.42, false);
    const birchFoliage = organic(lumps(8, 1.15, 1.3, 3.05, 11), 0.1, 0.48, false);
    // Нормали — наполовину «облаком»: крона читается объёмом, но комки видны
    for (const g of [oakFoliage, birchFoliage]) {
      const p = g.attributes.position;
      const n = g.attributes.normal;
      const v = new THREE.Vector3();
      const m = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.set(p.getX(i), p.getY(i) - 2.8, p.getZ(i)).normalize();
        m.set(n.getX(i), n.getY(i), n.getZ(i)).lerp(v, 0.55).normalize();
        n.setXYZ(i, m.x, m.y, m.z);
      }
    }
    // Ствол с корневым расширением и парой сучьев в крону
    const trunkGeo = mergeGeometries([
      flare(new THREE.CylinderGeometry(0.17, 0.3, 2.2, 10, 4).translate(0, 1.1, 0), 0.45),
      new THREE.CylinderGeometry(0.05, 0.1, 1.1, 6).rotateZ(-0.8).translate(0.4, 2.0, 0),
      new THREE.CylinderGeometry(0.04, 0.09, 1.0, 6).rotateZ(0.9).rotateY(1.2).translate(-0.12, 2.15, -0.35),
    ])!;
    const birchTrunk = mergeGeometries([
      flare(new THREE.CylinderGeometry(0.13, 0.2, 2.8, 10, 4).translate(0, 1.4, 0), 0.3),
      new THREE.CylinderGeometry(0.035, 0.07, 0.9, 6).rotateZ(-0.7).translate(0.3, 2.3, 0),
    ])!;
    const defs = [
      { trees: byVar[0], foliage: pineFoliage, trunk: trunkGeo, fcol: [0x2a5a3a, 0x30663f, 0x264f34], tcol: 0x7a4a26 },
      { trees: byVar[1], foliage: oakFoliage, trunk: trunkGeo, fcol: [0x4a7a35, 0x568a3c, 0x3f6c30, 0x6a8a3c], tcol: 0x80522a },
      { trees: byVar[2], foliage: birchFoliage, trunk: birchTrunk, fcol: [0x7a9038, 0x8f923a, 0x6a8636], tcol: 0xf2efe6 },
    ];
    const c = new THREE.Color();
    for (const d of defs) {
      if (d.trees.length === 0) continue;
      const fMat = swayToon(0xffffff, 0.035, { map: repeated(foliageTex(), 2, 2), vertexColors: true }, true);
      const foliage = new THREE.InstancedMesh(d.foliage, fMat, d.trees.length);
      const trunk = new THREE.InstancedMesh(d.trunk, toon(d.tcol, { map: barkTex() }), d.trees.length);
      d.trees.forEach((t, i) => {
        dummy.position.set(t.x, 0, t.z);
        dummy.rotation.set(0, t.rot, 0);
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        foliage.setMatrixAt(i, dummy.matrix);
        trunk.setMatrixAt(i, dummy.matrix);
        foliage.setColorAt(i, c.set(d.fcol[i % d.fcol.length]));
      });
      foliage.castShadow = trunk.castShadow = true;
      foliage.receiveShadow = trunk.receiveShadow = true;
      this.scene.add(foliage, trunk, instancedOutline(foliage, 0.05, 0.035, true), instancedOutline(trunk, 0.04));
      if (d.tcol === 0xf2efe6) {
        // Тёмные полоски берёзы
        const stripes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.06, 0.42), toon(0x2a2420), d.trees.length * 3);
        let k = 0;
        d.trees.forEach((t) => {
          for (let j = 0; j < 3; j++) {
            dummy.position.set(t.x, (0.5 + j * 0.65) * t.scale, t.z);
            dummy.rotation.set(0, t.rot + j, 0);
            dummy.scale.set(t.scale * 0.95, t.scale, t.scale * 0.2);
            dummy.updateMatrix();
            stripes.setMatrixAt(k++, dummy.matrix);
          }
        });
        this.scene.add(stripes);
      }
    }
  }

  private buildDecor(rng: Rng) {
    const dummy = new THREE.Object3D();
    const R = this.world.radius;
    // Трава
    // Пучок тонких изогнутых травинок: тёмные у земли, светлые на концах
    const blades: THREE.BufferGeometry[] = [];
    const bladesN = [0, 7, 8, 10][DETAIL.level];
    for (let i = 0; i < bladesN; i++) {
      const a = i * 2.4;
      const h = 0.32 + ((i * 37) % 10) * 0.025;
      const tilt = 0.15 + ((i * 53) % 7) * 0.05;
      blades.push(new THREE.ConeGeometry(0.028, h, 3, 1, true).translate(0, h / 2, 0).rotateZ(tilt).rotateY(a).translate(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05));
    }
    const tuft = mergeGeometries(blades)!;
    {
      const p = tuft.attributes.position;
      const col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const k = 0.45 + 0.6 * Math.min(1, p.getY(i) / 0.45);
        col[i * 3] = col[i * 3 + 1] = k;
        col[i * 3 + 2] = k * 0.9;
      }
      tuft.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    // Трава — самая «дорогая» мелочь (по 6 треугольников на травинку), поэтому своя шкала
    const grassN = Math.round([0, 2600, 3700, 6000][DETAIL.level] * this.dens);
    const grass = new THREE.InstancedMesh(tuft, swayToon(0xffffff, 0.25, { vertexColors: true, side: THREE.DoubleSide }), grassN);
    const gc = new THREE.Color();
    let n = 0;
    for (let tries = 0; tries < grassN * 3 && n < grassN; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const d = Math.sqrt(rng.next()) * (R + 0.5);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (d > this.shore(a) - 2.6) continue;
      if (!this.isFree(x, z, 0.3, 1.2)) continue;
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, rng.range(0, 6.28), 0);
      dummy.scale.setScalar(rng.range(0.7, 1.4));
      dummy.updateMatrix();
      grass.setMatrixAt(n, dummy.matrix);
      grass.setColorAt(n, gc.set(rng.pick([0x557f3a, 0x648c44, 0x76994e, 0x4a7535])));
      n++;
    }
    grass.count = n;
    grass.receiveShadow = true;
    this.scene.add(grass);

    // Цветы
    const flowerN = Math.round(count(420) * this.dens);
    const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.015, 0.02, 0.35, 4).translate(0, 0.17, 0), toon(0x4f9a3a), flowerN);
    const heads = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.065, 1).translate(0, 0.37, 0), toon(0xffffff), flowerN);
    const centers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.028, 6, 4).translate(0, 0.4, 0.03), toon(0xffd54a), flowerN);
    const fcolors = [0xc85a6a, 0xe0c040, 0xeeeee6, 0x9a6ad0, 0x5a90d0, 0xd08a3a];
    n = 0;
    for (let tries = 0; tries < flowerN * 4 && n < flowerN; tries++) {
      // Цветы растут полянками
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(5, R - 2);
      const cx = Math.cos(a) * d;
      const cz = Math.sin(a) * d;
      const col = rng.pick(fcolors);
      for (let k = 0; k < 7 && n < flowerN; k++) {
        const x = cx + rng.range(-1.4, 1.4);
        const z = cz + rng.range(-1.4, 1.4);
        if (!this.isFree(x, z, 0.4, 1.3)) continue;
        dummy.position.set(x, 0, z);
        dummy.rotation.set(rng.range(-0.15, 0.15), rng.range(0, 6.28), rng.range(-0.15, 0.15));
        dummy.scale.setScalar(rng.range(0.8, 1.3));
        dummy.updateMatrix();
        stems.setMatrixAt(n, dummy.matrix);
        heads.setMatrixAt(n, dummy.matrix);
        centers.setMatrixAt(n, dummy.matrix);
        heads.setColorAt(n, gc.set(col));
        n++;
      }
    }
    stems.count = heads.count = centers.count = n;
    this.scene.add(stems, heads, centers);

    // Кусты
    const bushGeo = mergeGeometries([
      new THREE.IcosahedronGeometry(0.6, 1).translate(0, 0.45, 0),
      new THREE.IcosahedronGeometry(0.45, 1).translate(0.5, 0.35, 0.1),
      new THREE.IcosahedronGeometry(0.42, 1).translate(-0.45, 0.32, -0.1),
    ])!;
    const bushN = Math.round(count(55) * this.dens);
    const bushes = new THREE.InstancedMesh(bushGeo, swayToon(0xffffff, 0.04, { map: repeated(foliageTex(), 1.5, 1.5) }), bushN);
    const berries = new THREE.InstancedMesh(
      mergeGeometries([
        new THREE.SphereGeometry(0.07, 6, 4).translate(0.3, 0.7, 0.4),
        new THREE.SphereGeometry(0.07, 6, 4).translate(-0.2, 0.8, 0.45),
        new THREE.SphereGeometry(0.07, 6, 4).translate(0.55, 0.45, 0.35),
      ])!,
      toon(0xe0303a),
      bushN,
    );
    n = 0;
    let nb = 0;
    for (let tries = 0; tries < 600 * this.dens && n < bushN; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(7, R - 1);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (d > this.shore(a) - 2.5 || !this.isFree(x, z, 1.0, 1.8)) continue;
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, rng.range(0, 6.28), 0);
      dummy.scale.setScalar(rng.range(0.7, 1.2));
      dummy.updateMatrix();
      bushes.setMatrixAt(n, dummy.matrix);
      bushes.setColorAt(n, gc.set(rng.pick([0x3a6a30, 0x447a36, 0x335f2c])));
      if (rng.chance(0.35)) berries.setMatrixAt(nb++, dummy.matrix);
      n++;
    }
    bushes.count = n;
    berries.count = nb;
    bushes.castShadow = true;
    this.scene.add(bushes, berries, instancedOutline(bushes, 0.035, 0));

    // Грибы и камешки
    const mushN = Math.round(count(50) * this.dens);
    const caps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.17, 0), toon(0xffffff), mushN);
    const mstems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.07, 0.18, 6).translate(0, 0.09, 0), toon(0xfff2d6), mushN);
    n = 0;
    for (let tries = 0; tries < 400 && n < mushN; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(6, R - 2);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (!this.isFree(x, z, 0.3, 1.3)) continue;
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(rng.range(0.7, 1.5));
      dummy.updateMatrix();
      caps.setMatrixAt(n, dummy.matrix);
      mstems.setMatrixAt(n, dummy.matrix);
      caps.setColorAt(n, gc.set(rng.pick([0xb8453a, 0xb8453a, 0xb07a40, 0x8a6a5a])));
      n++;
    }
    caps.count = mstems.count = n;
    this.scene.add(caps, mstems);

    const pebN = 160;
    const pebbles = new THREE.InstancedMesh(faceted(new THREE.DodecahedronGeometry(0.14, 0)), toon(0xb0aca4), pebN);
    n = 0;
    for (let tries = 0; tries < 800 && n < pebN; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(2, R + 1);
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (!this.isFree(x, z, 0.2, 0.3)) continue;
      dummy.position.set(x, 0.03, z);
      dummy.rotation.set(rng.range(0, 3), rng.range(0, 3), 0);
      dummy.scale.set(rng.range(0.6, 1.6), rng.range(0.4, 0.8), rng.range(0.6, 1.4));
      dummy.updateMatrix();
      pebbles.setMatrixAt(n++, dummy.matrix);
    }
    pebbles.count = n;
    this.scene.add(pebbles);

    // Камни по краям троп: тропа читается утоптанной дорожкой, а не пятном цвета
    const edgeN = count(110);
    const edge = new THREE.InstancedMesh(faceted(new THREE.DodecahedronGeometry(0.16, 0)), toon(0x9c958a, { map: stoneTex() }), edgeN);
    n = 0;
    for (const p of this.paths) {
      for (let i = 0; i < p.length - 1 && n < edgeN; i++) {
        const a = p[i];
        const b = p[i + 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const steps = Math.ceil(len / 0.9);
        for (let k = 0; k < steps && n < edgeN; k++) {
          if (!rng.chance(0.55)) continue;
          const t = (k + rng.next()) / steps;
          const side = rng.chance(0.5) ? 1 : -1;
          const off = rng.range(0.95, 1.35) * side;
          const x = a.x + (b.x - a.x) * t + (-(b.z - a.z) / len) * off;
          const z = a.z + (b.z - a.z) * t + ((b.x - a.x) / len) * off;
          let hit = false;
          for (const o of this.world.obstacles) if (Math.hypot(o.x - x, o.z - z) < (o.kind === 'city' ? CITY_R : o.r) + 0.2) hit = true;
          if (hit) continue;
          dummy.position.set(x, 0.02, z);
          dummy.rotation.set(rng.range(0, 3), rng.range(0, 3), 0);
          dummy.scale.set(rng.range(0.6, 1.5), rng.range(0.35, 0.7), rng.range(0.6, 1.3));
          dummy.updateMatrix();
          edge.setMatrixAt(n, dummy.matrix);
          edge.setColorAt(n, gc.set(rng.pick([0xffffff, 0xe8e2d8, 0xd4ccbe])));
          n++;
        }
      }
    }
    edge.count = n;
    edge.receiveShadow = true;
    this.scene.add(edge);

    // Опавшие листья и хвоя под деревьями
    const trees = this.world.obstacles.filter((o) => o.kind === 'tree');
    const litterN = count(trees.length * 9);
    const leaf = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.1).rotateX(-Math.PI / 2), toon(0xffffff, { side: THREE.DoubleSide }), litterN);
    n = 0;
    for (const t of trees) {
      const per = Math.round(litterN / Math.max(1, trees.length));
      for (let k = 0; k < per && n < litterN; k++) {
        const a = rng.range(0, Math.PI * 2);
        const d = rng.range(0.5, 1.9) * t.scale;
        const x = t.x + Math.cos(a) * d;
        const z = t.z + Math.sin(a) * d;
        dummy.position.set(x, 0.025, z);
        dummy.rotation.set(rng.range(-0.2, 0.2), rng.range(0, 6.28), rng.range(-0.2, 0.2));
        dummy.scale.setScalar(rng.range(0.7, 1.5));
        dummy.updateMatrix();
        leaf.setMatrixAt(n, dummy.matrix);
        const pal = t.variant === 0 ? [0x5a4a2a, 0x6a5430, 0x4a3e24] : t.variant === 2 ? [0xc8a83a, 0xb89a34, 0x9a8a3a] : [0x8a6a30, 0x6a7a34, 0xa07a3a, 0x5a6a2c];
        leaf.setColorAt(n, gc.set(rng.pick(pal)));
        n++;
      }
    }
    leaf.count = n;
    leaf.receiveShadow = true;
    this.scene.add(leaf);

    // Фонари вдоль тропинок
    for (const p of this.paths) {
      for (const i of [4, 7]) {
        const a = p[i];
        const b = p[i + 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const x = a.x + (-(b.z - a.z) / len) * 1.7;
        const z = a.z + ((b.x - a.x) / len) * 1.7;
        if (!this.isFree(x, z, 0.5, 1.4)) continue;
        const g = new THREE.Group();
        g.add(part(G.cyl(0.06, 0.08, 1.6, 6), 0x5a3a22, { pos: [0, 0.8, 0], outline: 0.02 }));
        g.add(part(G.box(0.5, 0.06, 0.06), 0x5a3a22, { pos: [0.2, 1.55, 0], outline: 0.015 }));
        const lamp = new THREE.Mesh(G.box(0.22, 0.28, 0.22), toon(0xffe08a, { emissive: 0xffb84a, emissiveIntensity: 0.9 }));
        lamp.position.set(0.4, 1.35, 0);
        addOutline(lamp, 0.02);
        g.add(lamp);
        const halo = new THREE.Mesh(G.sphere(0.35, 10, 8), glow(0xffc35a, 0.25));
        halo.position.copy(lamp.position);
        g.add(halo);
        g.position.set(x, 0, z);
        g.rotation.y = rng.range(0, 6);
        this.scene.add(g);
      }
    }

    // Бабочки
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Group();
      const col = rng.pick([0xffe14a, 0xff7ab0, 0x7ad0ff, 0xffffff]);
      for (const s of [-1, 1]) {
        const w = new THREE.Mesh(new THREE.CircleGeometry(0.12, 6), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
        w.position.x = s * 0.1;
        w.name = s < 0 ? 'wl' : 'wr';
        m.add(w);
      }
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(6, 28 * this.k);
      this.butterflies.push({ m, cx: Math.cos(a) * d, cz: Math.sin(a) * d, ph: rng.range(0, 10), r: rng.range(1.5, 3.5) });
      this.scene.add(m);
    }
  }

  private buildPortal(s: Vec2) {
    const g = new THREE.Group();
    const a = Math.atan2(-s.x, -s.z);
    const ringGeo = faceted(new THREE.TorusGeometry(1.5, 0.28, 6, 14));
    const ring = new THREE.Mesh(ringGeo, toon(0x6f6a7a, { map: stoneTex() }));
    ring.position.y = 1.75;
    addOutline(ring, 0.04);
    ring.castShadow = true;
    g.add(ring);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const rune = new THREE.Mesh(G.box(0.18, 0.24, 0.08), toon(0xc07aff, { emissive: 0x9a4aff, emissiveIntensity: 1 }));
      rune.position.set(Math.cos(ang) * 1.5, 1.75 + Math.sin(ang) * 1.5, 0.25);
      g.add(rune);
    }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.35, 40), portalMaterial(0x6a2ad0, 0xd05aff));
    disc.position.y = 1.75;
    g.add(disc);
    g.add(part(G.box(1.2, 0.4, 0.8), 0x5f5a6a, { pos: [-1.3, 0.2, 0], outline: 0.03 }));
    g.add(part(G.box(1.2, 0.4, 0.8), 0x5f5a6a, { pos: [1.3, 0.2, 0], outline: 0.03 }));
    // Кристаллы вокруг
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.4;
      const cr = new THREE.Mesh(faceted(new THREE.OctahedronGeometry(0.3, 0)), toon(0xb06aff, { emissive: 0x7a2ad0, emissiveIntensity: 0.7 }));
      cr.position.set(Math.cos(ang) * 2.4, 0.35, Math.sin(ang) * 1.6);
      cr.scale.set(0.7, 1.6, 0.7);
      cr.rotation.z = Math.cos(ang) * 0.4;
      addOutline(cr, 0.025);
      g.add(cr);
    }
    g.position.set(s.x, 0, s.z);
    g.rotation.y = a;
    this.scene.add(g);
    this.portals.push({ x: s.x, z: s.z, disc });
  }

  private buildCamp(rng: Rng) {
    const s = this.scene;
    // Костёр
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const st = new THREE.Mesh(G.dodeca(0.2), toon(0x8f8a84));
      st.position.set(Math.cos(a) * 0.65, 0.1, Math.sin(a) * 0.65);
      st.scale.set(1, 0.7, 1);
      addOutline(st, 0.025);
      s.add(st);
    }
    for (let i = 0; i < 3; i++) {
      const log = part(G.cyl(0.08, 0.08, 0.9, 6), 0x6a4024, { pos: [0, 0.12, 0], rot: [Math.PI / 2, (i / 3) * Math.PI, 0.25], outline: 0.02 });
      s.add(log);
    }
    const flame = new Flame(1);
    flame.group.position.y = 0.1;
    s.add(flame.group);
    this.flames.push(flame);
    // Брёвна-скамейки
    for (const a of [0.3, 2.3, 4.3]) {
      const log = part(G.cyl(0.22, 0.22, 1.6, 10), 0x7a4a26, { map: barkTex(), pos: [Math.cos(a) * 2.1, 0.22, Math.sin(a) * 2.1], rot: [Math.PI / 2, 0, 0], outline: 0.03 });
      log.rotation.set(Math.PI / 2, 0, a + Math.PI / 2);
      log.rotation.order = 'YXZ';
      log.rotation.set(Math.PI / 2, a, 0);
      log.castShadow = true;
      s.add(log);
    }
    // Указатель
    const sign = new THREE.Group();
    sign.add(part(G.cyl(0.07, 0.08, 1.8, 6), 0x6a4024, { pos: [0, 0.9, 0], outline: 0.02 }));
    sign.add(part(G.box(0.9, 0.25, 0.06), 0xc79a5a, { pos: [0.3, 1.5, 0], rot: [0, 0, 0.08], outline: 0.02, map: woodTex() }));
    sign.add(part(G.box(0.8, 0.22, 0.06), 0xc79a5a, { pos: [-0.25, 1.15, 0.02], rot: [0, 0.3, -0.06], outline: 0.02, map: woodTex() }));
    sign.position.set(2.0, 0, -2.3);
    s.add(sign);
    // Бочки и ящики у палаток
    for (const [x, z] of [
      [-5.6, -1.8],
      [6.1, -1.6],
    ]) {
      const b = part(G.cyl(0.35, 0.3, 0.8, 12), 0x8a5a2b, { pos: [x, 0.4, z], outline: 0.03, map: woodTex() });
      b.castShadow = true;
      s.add(b, part(G.torus(0.34, 0.025, Math.PI * 2, 4, 16), 0x5a5a5a, { pos: [x, 0.62, z], rot: [Math.PI / 2, 0, 0], outline: false }));
      const crate = part(G.box(0.6, 0.6, 0.6), 0xb07a3a, { map: woodTex(), pos: [x + 0.8 * Math.sign(x), 0.3, z + 0.4], rot: [0, rng.range(0, 1), 0], outline: 0.03 });
      crate.castShadow = true;
      s.add(crate);
    }
  }

  // ------------------------------------------------------------------ открытый мир: лагеря, логова, поля

  /** Обустройство лагерей стай и логов боссов (без столкновений — только вид, середина лагеря свободна). */
  private buildOpenCamps(rng: Rng) {
    const s = this.scene;
    for (const cp of this.world.camps ?? []) {
      const g = new THREE.Group();
      g.position.set(cp.x, 0, cp.z);
      // Лицом к центру карты: вещи — на дальней стороне
      g.rotation.y = Math.atan2(-cp.x, -cp.z) + Math.PI;
      const kind = cp.pack[0];
      if (kind === 'bandit') this.banditCamp(g, rng);
      else if (kind === 'direwolf') this.wolfDen(g, rng);
      else if (kind === 'boar') this.boarWallow(g, rng);
      else if (kind === 'ogre') this.ogreLair(g, rng);
      else if (kind === 'treant') this.treantGrove(g, rng);
      g.traverse((o) => ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
      s.add(g);
      bakeStatic(g, 40, true);
    }
    for (const c of this.world.cities ?? []) this.buildFarms(c, rng);
    // Указатели на дорогах от перекрёстка к городам
    for (const p of this.paths) {
      const m = p[Math.floor(p.length * 0.5)];
      const n = p[Math.floor(p.length * 0.5) + 1] ?? m;
      const dx = n.x - m.x, dz = n.z - m.z;
      const l = Math.hypot(dx, dz) || 1;
      const sign = new THREE.Group();
      sign.add(part(G.cyl(0.07, 0.09, 1.9, 7), 0x5a3a22, { pos: [0, 0.95, 0], map: barkTex(), outline: false }));
      sign.add(part(wbox(0.95, 0.24, 0.06, 0.8), 0xc79a5a, { pos: [0.35, 1.55, 0], rot: [0, 0, 0.06], map: woodTex(), outline: false }));
      sign.add(part(G.cone(0.14, 0.2, 3), 0xc79a5a, { pos: [0.88, 1.55, 0], rot: [0, 0, -Math.PI / 2], scale: [1, 1, 0.25], outline: false }));
      sign.add(part(wbox(0.8, 0.22, 0.06, 0.8), 0xb88a4a, { pos: [-0.3, 1.2, 0], rot: [0, 0.4, -0.05], map: woodTex(), outline: false }));
      for (let i = 0; i < 3; i++) sign.add(part(G.dodeca(0.16), 0x8f8a84, { pos: [Math.cos(i * 2.1) * 0.2, 0.08, Math.sin(i * 2.1) * 0.2], map: rockTex(), outline: false }));
      sign.position.set(m.x - (dz / l) * 1.9, 0, m.z + (dx / l) * 1.9);
      sign.rotation.y = Math.atan2(dx, dz) - Math.PI / 2;
      s.add(sign);
      bakeStatic(sign, 40, true);
    }
  }

  /** Стоянка разбойников: палатки, костёр с котелком, ящики, стойка с оружием, колья. */
  private banditCamp(g: THREE.Group, rng: Rng) {
    for (const [a, col] of [[-0.6, 0xc8a878], [0.7, 0xa8784e]] as const) {
      const t = new THREE.Group();
      const r = gableRoof(1.8, 1.25, 2.0, { color: col, map: clothTex(), ov: 0.05, thick: 0.03, tile: 0.8 });
      t.add(r);
      t.add(part(gableGeo(1.8, 1.25, 0.04, 1), shade(col, 0.7), { pos: [0, 0, -1.0], map: clothTex(), outline: false }));
      for (const z of [-1.05, 1.05]) t.add(part(G.cyl(0.04, 0.04, 1.45, 5), 0x5a3a22, { pos: [0, 0.72, z], outline: false }));
      for (const sx of [-1, 1]) t.add(part(G.cyl(0.015, 0.015, 0.9, 3), 0xd8c8a0, { pos: [sx * 1.25, 0.35, 1.15], rot: [0.5, 0, sx * 0.9], outline: false }));
      t.position.set(Math.sin(a) * 3.4, 0, Math.cos(a) * 3.4);
      t.rotation.y = a + Math.PI;
      g.add(t);
    }
    // Костёр с котелком на треноге
    const fx = 0, fz = -1.6;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.add(part(G.dodeca(0.16), 0x8f8a84, { pos: [fx + Math.cos(a) * 0.5, 0.08, fz + Math.sin(a) * 0.5], scale: [1, 0.7, 1], map: rockTex(), outline: false }));
    }
    for (let i = 0; i < 3; i++) g.add(part(G.cyl(0.06, 0.06, 0.7, 6), 0x5a3a22, { pos: [fx, 0.1, fz], rot: [Math.PI / 2, (i / 3) * Math.PI, 0.2], map: barkTex(), outline: false }));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      g.add(part(G.cyl(0.025, 0.025, 1.3, 4), 0x3a2a1e, { pos: [fx + Math.cos(a) * 0.35, 0.6, fz + Math.sin(a) * 0.35], rot: [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35], outline: false }));
    }
    g.add(part(lathe('pot', [[0.0, -0.18], [0.16, -0.16], [0.22, -0.02], [0.2, 0.12], [0.17, 0.14]], 12), 0x2a2a2e, { pos: [fx, 0.62, fz], metal: 0.6, outline: false }));
    const f = new Flame(0.55);
    f.group.position.set(fx, 0.08, fz);
    g.add(f.group);
    this.flames.push(f);
    // Ящики, бочка, мешки
    for (let i = 0; i < 3; i++) g.add(part(wbox(0.55, 0.5, 0.55, 0.8), 0xa0743e, { pos: [2.6 + (i % 2) * 0.6, 0.25 + Math.floor(i / 2) * 0.5, -2.1 + (i % 2) * 0.1], rot: [0, rng.range(-0.3, 0.3), 0], map: boardTex(), outline: false }));
    g.add(part(wcyl(0.28, 0.25, 0.7, 12, 1), 0x8a5a2b, { pos: [-2.6, 0.35, -2.2], map: woodTex(), outline: false }));
    for (let i = 0; i < 2; i++) g.add(part(G.sphere(0.28, 10, 8), 0xc8b088, { pos: [-2.1 + i * 0.45, 0.22, -2.6], scale: [1, 0.8, 0.9], map: clothTex(), outline: false }));
    // Стойка с оружием
    const rack = new THREE.Group();
    rack.add(part(wbox(1.2, 0.07, 0.1, 1), 0x5a3a22, { pos: [0, 0.9, 0], map: woodTex(), outline: false }));
    for (const x of [-0.55, 0.55]) rack.add(part(G.cyl(0.04, 0.05, 1.0, 5), 0x5a3a22, { pos: [x, 0.5, 0], outline: false }));
    for (let i = 0; i < 3; i++) {
      rack.add(part(G.cyl(0.02, 0.02, 1.3, 4), 0x8a6a3a, { pos: [-0.3 + i * 0.3, 0.7, 0.07], rot: [0.1, 0, 0], outline: false }));
      rack.add(part(G.cone(0.05, 0.18, 4), 0xb8c0c8, { pos: [-0.3 + i * 0.3, 1.42, 0.14], metal: 0.85, outline: false }));
    }
    rack.position.set(-3.4, 0, -0.6);
    rack.rotation.y = 1.2;
    g.add(rack);
    // Колья полукругом с тыла
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * 0.65 + (i / 8) * Math.PI * 0.7;
      g.add(part(G.cone(0.1, 1.2 + rng.range(0, 0.4), 6), 0x6a4628, { pos: [Math.sin(a) * 4.6, 0.6, Math.cos(a) * 4.6], rot: [Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4], map: barkTex(), outline: false }));
    }
  }

  /** Логово волков: валуны, кости и черепа, сухое дерево. */
  private wolfDen(g: THREE.Group, rng: Rng) {
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * 0.55 + (i / 4) * Math.PI * 0.9;
      const r = rng.range(0.6, 1.1);
      g.add(part(G.dodeca(r), 0x7a7670, { pos: [Math.sin(a) * 3.3, r * 0.45, Math.cos(a) * 3.3], rot: [rng.range(0, 3), rng.range(0, 3), 0], scale: [1.2, 0.75, 1], map: rockTex(), outline: false }));
    }
    for (let i = 0; i < 7; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(1.6, 3.0);
      g.add(part(G.cyl(0.035, 0.035, rng.range(0.4, 0.7), 5), 0xe8dcc0, { pos: [Math.cos(a) * d, 0.04, Math.sin(a) * d], rot: [Math.PI / 2, 0, rng.range(0, 3)], outline: false }));
    }
    for (let i = 0; i < 2; i++) {
      const sk = new THREE.Group();
      sk.add(part(G.sphere(0.14, 8, 6), 0xe8dcc0, { scale: [0.9, 0.8, 1.2], outline: false }));
      for (const s of [-1, 1]) sk.add(part(G.sphere(0.035, 5, 4), 0x1a1410, { pos: [s * 0.05, 0.03, 0.12], outline: false }));
      sk.position.set(-1.8 + i * 3.2, 0.1, -2.2);
      sk.rotation.y = rng.range(-1, 1);
      g.add(sk);
    }
    // Сухое дерево
    const tr = new THREE.Group();
    tr.add(part(G.cyl(0.12, 0.22, 2.4, 7), 0x5a4a3a, { pos: [0, 1.2, 0], rot: [0, 0, 0.1], map: barkTex(), outline: false }));
    for (const [a, h] of [[0.8, 1.6], [-0.9, 2.0], [2.4, 1.3]] as const) tr.add(part(G.cyl(0.03, 0.07, 1.0, 5), 0x5a4a3a, { pos: [Math.cos(a) * 0.35, h + 0.3, Math.sin(a) * 0.35], rot: [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9], map: barkTex(), outline: false }));
    tr.position.set(2.8, 0, -1.4);
    g.add(tr);
  }

  /** Лёжка кабанов: грязевая лужа, поваленное бревно, грибы и папоротник. */
  private boarWallow(g: THREE.Group, rng: Rng) {
    const mud = new THREE.Mesh(new THREE.CircleGeometry(1.4, 20).rotateX(-Math.PI / 2), toon(0x4a3626, { rough: 0.35 }));
    mud.position.set(-2.4, 0.03, -1.2);
    mud.scale.set(1.3, 1, 0.9);
    mud.receiveShadow = true;
    g.add(mud);
    g.add(part(G.cyl(0.32, 0.36, 3.2, 10), 0x6a4a32, { pos: [2.2, 0.32, -1.8], rot: [Math.PI / 2, 0, 0.9], map: barkTex(), outline: false }));
    g.add(part(G.cyl(0.3, 0.3, 0.04, 10), 0xc8a070, { pos: [2.2 + Math.sin(0.9) * 1.6, 0.32, -1.8 - Math.cos(0.9) * 1.6], rot: [Math.PI / 2, 0, 0.9], outline: false }));
    for (let i = 0; i < 6; i++) {
      const x = rng.range(1, 3.4), z = rng.range(-3, -0.8);
      g.add(part(G.cyl(0.025, 0.03, 0.14, 5), 0xf0e8d8, { pos: [x, 0.07, z], outline: false }));
      g.add(part(G.halfSphere(0.08), i % 2 ? 0xc83a2a : 0xb07a4a, { pos: [x, 0.13, z], outline: false }));
    }
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * 0.6 + i * 0.4;
      g.add(part(G.cone(0.5, 0.7, 6), 0x3e7a34, { pos: [Math.sin(a) * 3.8, 0.35, Math.cos(a) * 3.8], scale: [1, 1, 0.6], map: leafTex(), outline: false }));
    }
  }

  /** Логово огра: шатёр из шкур, котёл на огне, тотемы с черепами, кучи костей, частокол. */
  private ogreLair(g: THREE.Group, rng: Rng) {
    const tent = new THREE.Group();
    tent.add(part(G.cone(2.6, 3.4, 9), 0x8a6a48, { pos: [0, 1.7, 0], map: hideTex(), outline: false }));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      tent.add(part(G.cyl(0.06, 0.08, 1.4, 5), 0x5a3a22, { pos: [Math.cos(a) * 0.25, 3.5, Math.sin(a) * 0.25], rot: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4], outline: false }));
    }
    tent.add(part(G.box(1.1, 1.5, 0.06), 0x2a1a10, { pos: [0, 0.75, 2.05], rot: [-0.6, 0, 0], outline: false }));
    tent.position.set(0, 0, -6.2);
    g.add(tent);
    // Котёл
    const cx = 2.6, cz = -3.4;
    g.add(part(lathe('cauldron', [[0, -0.5], [0.45, -0.45], [0.66, -0.15], [0.68, 0.15], [0.55, 0.38], [0.6, 0.42]], 14), 0x2a2a2e, { pos: [cx, 0.62, cz], metal: 0.6, outline: false }));
    g.add(part(G.cyl(0.54, 0.54, 0.03, 14), 0x6a8a2a, { pos: [cx, 1.0, cz], outline: false }));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      g.add(part(G.dodeca(0.25), 0x6a6460, { pos: [cx + Math.cos(a) * 0.55, 0.1, cz + Math.sin(a) * 0.55], map: rockTex(), outline: false }));
    }
    const f = new Flame(0.7);
    f.group.position.set(cx, 0.05, cz);
    g.add(f.group);
    this.flames.push(f);
    // Тотемы
    for (const x of [-3.8, 3.8]) {
      const t = new THREE.Group();
      t.add(part(G.cyl(0.1, 0.13, 3.0, 7), 0x5a3a22, { pos: [0, 1.5, 0], map: barkTex(), outline: false }));
      t.add(part(G.sphere(0.3, 10, 8), 0xe8dcc0, { pos: [0, 3.1, 0.05], scale: [1, 0.9, 1.1], outline: false }));
      for (const s of [-1, 1]) {
        t.add(part(G.sphere(0.07, 6, 4), 0x1a1410, { pos: [s * 0.11, 3.15, 0.33], outline: false }));
        t.add(part(tube(`horn${s}`, [[s * 0.2, 3.2, 0], [s * 0.45, 3.35, -0.05], [s * 0.55, 3.65, -0.1]], 0.07, 0.015, 6, 8), 0xd8c8a0, { outline: false }));
      }
      t.add(part(G.box(0.8, 0.5, 0.03), 0x8a2a1a, { pos: [0, 2.4, 0.12], map: clothTex(), outline: false }));
      t.position.set(x, 0, -2.8);
      g.add(t);
    }
    // Кости
    for (let i = 0; i < 14; i++) {
      const a = rng.range(Math.PI * 0.6, Math.PI * 1.4);
      const d = rng.range(2.5, 5);
      g.add(part(G.cyl(0.05, 0.06, rng.range(0.5, 1.1), 5), 0xe8dcc0, { pos: [Math.sin(a) * d, 0.06, Math.cos(a) * d], rot: [Math.PI / 2, 0, rng.range(0, 3)], outline: false }));
    }
    // Частокол за логовом
    for (let i = 0; i < 16; i++) {
      const a = Math.PI * 0.6 + (i / 15) * Math.PI * 0.8;
      const h = 1.8 + rng.range(0, 0.6);
      g.add(part(G.cyl(0.17, 0.2, h, 7), 0x6a4628, { pos: [Math.sin(a) * 8, h / 2, Math.cos(a) * 8], map: barkTex(), outline: false }));
      g.add(part(G.cone(0.17, 0.35, 7), 0xa87a48, { pos: [Math.sin(a) * 8, h + 0.17, Math.cos(a) * 8], outline: false }));
    }
  }

  /** Роща древня: кольцо замшелых камней, огромные корни, светящиеся грибы. */
  private treantGrove(g: THREE.Group, rng: Rng) {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const h = 1.8 + rng.range(0, 0.9);
      const st = new THREE.Group();
      st.add(part(wbox(0.6, h, 0.4, 1.5), 0x8a8a80, { pos: [0, h / 2, 0], map: rockTex(), outline: false }));
      st.add(part(G.sphere(0.36, 8, 6), 0x4e7a34, { pos: [0, h, 0], scale: [1, 0.35, 0.8], map: leafTex(), outline: false }));
      st.add(part(G.sphere(0.3, 8, 6), 0x4e7a34, { pos: [0.1, 0.15, 0.15], scale: [1.2, 0.45, 1], map: leafTex(), outline: false }));
      st.position.set(Math.sin(a) * 6.6, 0, Math.cos(a) * 6.6);
      st.rotation.set(0, a, rng.range(-0.08, 0.08));
      g.add(st);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      g.add(part(tube(`root${i}`, [[Math.sin(a) * 1.5, 0.3, Math.cos(a) * 1.5], [Math.sin(a) * 2.6, 0.45, Math.cos(a) * 2.6], [Math.sin(a + 0.2) * 3.8, 0.15, Math.cos(a + 0.2) * 3.8], [Math.sin(a + 0.3) * 4.6, -0.1, Math.cos(a + 0.3) * 4.6]], 0.28, 0.06, 7, 12), 0x5a4632, { map: barkTex(), outline: false }));
    }
    const shroom = toon(0x9affd0, { emissive: 0x3affb0, emissiveIntensity: 1.3 });
    for (let i = 0; i < 12; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(3, 6);
      const k = rng.range(0.7, 1.4);
      g.add(part(G.cyl(0.03 * k, 0.04 * k, 0.2 * k, 5), 0xe8f0e0, { pos: [Math.cos(a) * d, 0.1 * k, Math.sin(a) * d], outline: false }));
      const cap = new THREE.Mesh(G.halfSphere(0.1 * k), shroom);
      cap.position.set(Math.cos(a) * d, 0.2 * k, Math.sin(a) * d);
      g.add(cap);
    }
  }

  /** Поля и изгороди у города: пашня с рядами колосьев, огород, загон. */
  private buildFarms(c: Vec2, rng: Rng) {
    const rot = cityRot(c);
    const spots: [number, number, number][] = [[-19.5, 1, 0.1], [19.5, 1, -0.1], [-12, -18.5, 0.5], [12, -18.5, -0.5]];
    for (const [lx, lz, lr] of spots) {
      const p = cityToWorld(c, rot, lx, lz);
      if (Math.hypot(p.x, p.z) > this.world.radius - 6) continue;
      let blocked = false;
      for (const o of this.world.obstacles) if (o.kind !== 'city' && o.kind !== 'tree' && Math.hypot(o.x - p.x, o.z - p.z) < o.r + 3.5) blocked = true;
      for (const q of this.paths) for (let i = 0; i < q.length - 1; i++) if (distToSeg(p, q[i], q[i + 1]) < 4.5) blocked = true;
      if (blocked) continue;
      const g = new THREE.Group();
      const wheat = rng.chance(0.6);
      const W = 4.6, L = 6.2;
      const soil = new THREE.Mesh(new THREE.PlaneGeometry(W, L).rotateX(-Math.PI / 2), toon(0x7a5a3a, { map: repeated(sandTex(), 2, 3) }));
      soil.position.y = 0.04;
      soil.receiveShadow = true;
      g.add(soil);
      const rows = 7;
      for (let i = 0; i < rows; i++) {
        const x = -W / 2 + 0.35 + (i * (W - 0.7)) / (rows - 1);
        g.add(part(wbox(0.28, 0.1, L - 0.3, 1), 0x6a4a2e, { pos: [x, 0.07, 0], map: sandTex(), outline: false }));
        const n = fine() ? 11 : 6;
        for (let k = 0; k < n; k++) {
          const z = -L / 2 + 0.4 + (k * (L - 0.8)) / (n - 1);
          if (wheat) g.add(part(G.cone(0.13, 0.55, 5), k % 2 ? 0xd8b048 : 0xc8a040, { pos: [x + rng.range(-0.05, 0.05), 0.38, z], map: thatchTex(), outline: false }));
          else g.add(part(G.ico(0.14, 0), k % 3 ? 0x5a9a3a : 0x6aaa44, { pos: [x, 0.2, z], scale: [1, 0.7, 1], map: leafTex(), outline: false }));
        }
      }
      // Изгородь из жердей
      const posts: [number, number][] = [];
      for (let i = 0; i <= 4; i++) posts.push([-W / 2 - 0.3 + (i * (W + 0.6)) / 4, -L / 2 - 0.3], [-W / 2 - 0.3 + (i * (W + 0.6)) / 4, L / 2 + 0.3]);
      for (let i = 1; i < 5; i++) posts.push([-W / 2 - 0.3, -L / 2 - 0.3 + (i * (L + 0.6)) / 5], [W / 2 + 0.3, -L / 2 - 0.3 + (i * (L + 0.6)) / 5]);
      for (const [x, z] of posts) g.add(part(G.cyl(0.05, 0.06, 1.0, 5), 0x6a4a32, { pos: [x, 0.5, z], map: barkTex(), outline: false }));
      for (const s of [-1, 1]) for (const y of [0.45, 0.82]) {
        g.add(part(G.cyl(0.03, 0.03, W + 0.6, 4), 0x8a6a42, { pos: [0, y, s * (L / 2 + 0.3)], rot: [0, 0, Math.PI / 2], outline: false }));
        g.add(part(G.cyl(0.03, 0.03, L + 0.6, 4), 0x8a6a42, { pos: [s * (W / 2 + 0.3), y, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
      }
      // Пугало или стог
      if (wheat) {
        const sc = new THREE.Group();
        sc.add(part(G.cyl(0.04, 0.04, 1.9, 5), 0x6a4a32, { pos: [0, 0.95, 0], outline: false }));
        sc.add(part(G.cyl(0.03, 0.03, 1.1, 5), 0x6a4a32, { pos: [0, 1.45, 0], rot: [0, 0, Math.PI / 2], outline: false }));
        sc.add(part(G.capsule(0.18, 0.35), 0x7a5a8a, { pos: [0, 1.35, 0], map: clothTex(), outline: false }));
        sc.add(part(G.sphere(0.16, 8, 6), 0xd8c8a0, { pos: [0, 1.82, 0], map: clothTex(), outline: false }));
        sc.add(part(G.cone(0.28, 0.25, 8), 0xc8a040, { pos: [0, 1.98, 0], map: thatchTex(), outline: false }));
        sc.position.set(0, 0, 0.2);
        g.add(sc);
      } else g.add(part(G.sphere(0.9, 12, 8), 0xd8b860, { pos: [W / 2 + 1.4, 0.55, 0], scale: [1, 0.85, 1], map: thatchTex(), outline: false }));
      g.position.set(p.x, 0, p.z);
      g.rotation.y = rot + lr;
      g.traverse((o) => ((o as THREE.Mesh).isMesh && (o.castShadow = true)));
      this.scene.add(g);
      bakeStatic(g, 40, true);
    }
  }

  private buildDistant(rng: Rng) {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + rng.range(-0.3, 0.3);
      const d = rng.range(55, 75) * this.k;
      const g = new THREE.Group();
      const r = rng.range(3, 7);
      const isle = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.3, 1.6, 12), toon(0x5a8a40));
      isle.position.y = -0.3;
      g.add(isle);
      const sand = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.3, r * 1.45, 0.4, 12), toon(0xd8c79a));
      sand.position.y = -0.95;
      g.add(sand);
      for (let k = 0; k < Math.round(r); k++) {
        const t = new THREE.Mesh(G.cone(0.9, 2.4, 7), toon(0x2a5a3a));
        t.position.set(rng.range(-r * 0.6, r * 0.6), 1.5, rng.range(-r * 0.6, r * 0.6));
        g.add(t);
      }
      g.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
      this.scene.add(g);
    }
  }

  update(dt: number, fx: Particles) {
    this.t += dt;
    for (const c of this.cities) {
      if (!c.root.visible) continue;
      c.update(dt, fx);
      if (c.dirty) {
        c.dirty = false;
        this.shadowsDirty = true;
      }
    }
    this.cities.forEach((c, i) => c.root.visible && this.merchants[i]?.update(dt));
    for (const f of this.flames) f.update(dt);
    this.fireLight.intensity = 6 + Math.sin(this.t * 13) * 0.8 + Math.sin(this.t * 31) * 0.5;
    (this.foam.material as THREE.ShaderMaterial).uniforms.time.value = this.t;
    this.emitT -= dt;
    if (this.emitT <= 0) {
      this.emitT = 0.06;
      // Искры костра
      fx.glow({ x: (Math.random() - 0.5) * 0.4, y: 0.6, z: (Math.random() - 0.5) * 0.4, vx: (Math.random() - 0.5) * 0.4, vy: 1.5 + Math.random(), vz: (Math.random() - 0.5) * 0.4, life: 1.2, size: 0.12, color: 0xffa040 });
      if (Math.random() < 0.3) fx.puff({ x: 0, y: 1.2, z: 0, vx: 0.2, vy: 0.8, vz: 0.1, life: 2.2, size: 0.4, grow: 0.5, color: 0x7a7a7a, alpha: 0.3 });
      // Частицы порталов
      for (const p of this.portals) {
        if (Math.random() < 0.5) {
          const a = Math.random() * Math.PI * 2;
          fx.glow({ x: p.x + Math.cos(a) * 1.4, y: 0.2, z: p.z + Math.sin(a) * 1.4, vy: 1.2 + Math.random(), life: 1.4, size: 0.18, color: Math.random() < 0.5 ? 0xb06aff : 0xff7aff });
        }
      }
      // Пыльца
      if (Math.random() < 0.5) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.random() * 30 * this.k;
        fx.glow({ x: Math.cos(a) * d, y: 0.5 + Math.random() * 2, z: Math.sin(a) * d, vx: 0.3, vy: 0.1, vz: 0.1, life: 3, size: 0.08, color: 0xfff6b0, alpha: 0.7 });
      }
    }
    for (const p of this.portals) p.disc.rotation.z += dt * 0.5;
    for (const b of this.butterflies) {
      const tt = this.t * 0.6 + b.ph;
      b.m.position.set(b.cx + Math.cos(tt) * b.r, 1.0 + Math.sin(tt * 3) * 0.4, b.cz + Math.sin(tt * 1.3) * b.r);
      b.m.rotation.y = -tt;
      const flap = Math.sin(this.t * 18 + b.ph) * 1.1;
      b.m.children[0].rotation.y = flap;
      b.m.children[1].rotation.y = -flap;
    }
  }
}
