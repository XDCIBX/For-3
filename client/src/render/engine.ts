import * as THREE from 'three';
import { BODY, hitKind } from './hitmap';
import { installGrade } from './grade';
import { begin, crafted, inSteps, inUse, freezeScene, releaseBaked, sleep } from './bake';
import { DETAIL, setDetail } from './detail';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import type { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SceneAO, tiltShiftPass } from './postfx';
import { setTextureAnisotropy } from './textures';
import { setCharAnisotropy } from './charAtlas';
import { getLang, playerName } from '../i18n';
import { armyOf, GATE_POS, type BuildingId, MOBS, PLAZA, REVIVE_R, isSiegePhase, type GameEvent, type HeroClass, type MinionKind, type MinionSnap, type MobKind, type MobSnap, type Obstacle, type PathId, type Phase } from '@game/shared';
import type { ClientState, PlayerInfo } from '../net/state';
import { ArenaStage } from './arena';
import { HpBar, nameSprite } from './bars';
import { SHAPE, flow } from './flow';
import { flatGeo } from './fxkit';
import { Effects, ProjView, ZoneView } from './effects';
import { comboFx, mobAura, powerAura, powerFx } from './powerfx';
import type { Prey } from './grove';
import { ReviveView } from './revive';
import { SnapClock, Track } from './motion';
import { MOTE_PX, finishStage, makeEnvironment, type Stage } from './env';
import { HERO_COLORS, HeroModel } from './heroes';
import { WorldFlight } from './flight';
import { IslandStage } from './island';
import { LairStage } from './lair';
import { FxBatch, batchSamples } from './fxbatch';
import { FlatBatch, flatSamples } from './flatbatch';
import { flowSample } from './flowbatch';
import { MinionModel } from './minions';
import { rehearse } from './rehearse';
import { BURST, riteFx } from './rite';
import { looksAhead } from './pathLook';
import { lookSamples } from './lookkit';
import { umbraSamples } from './umbrafx';
import { Blaze } from './fire';
import { spectralAhead } from './spectral';
import { BladeTrail } from './trail';
import { MobModel, forgeMob } from './mobs';
import { Particles } from './particles';
import { TavernStage } from './tavern';
import type { GateEvent } from './gate';
import { SiegeStage, TownStage } from './town';
import { LOOKS, UnitModel, isUnitKind } from './soldiers';
import { CHAR_RIM, FADE_R, FOCUS, TIME, glow } from './toon';
import { DRAGON_ROUND, HERO_CLASSES, LAIR_ROUND, PATH_ROUND, Rng, isPvpRound, roundComposition } from '@game/shared';
import { islandWorld, lairWorld, openWorld } from './worlds';
import { StagePrep, warmScene } from './prep';

const lerpAngle = (a: number, b: number, t: number) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

class HeroView {
  model: HeroModel;
  bar: HpBar;
  label: THREE.Sprite | null = null;
  labelKey = '';
  readonly track = new Track();
  rot = 0;
  trot = 0;
  info!: PlayerInfo;
  whirlT = 0;
  /** Тень в дыму; соперник ли мне этот герой сейчас. */
  gone = false;
  enemy = false;
  constructor(cls: HeroClass, path: PathId | null = null, eq: PlayerInfo['eq'] | null = null) {
    this.model = new HeroModel(cls, false);
    this.model.dress(path, eq);
    this.bar = new HpBar(1.3, 0x5ad04a);
    this.bar.group.position.y = cls === 'umbra' ? 2.15 : cls === 'dwarf' ? 2.25 : cls === 'trader' ? 2.75 : 2.6;
    this.model.root.add(this.bar.group);
  }
}

const BOSS_MID = new THREE.Vector3();
const RITE_EYE = new THREE.Vector3();

class MobView {
  model: MobModel;
  bar: HpBar;
  readonly track = new Track();
  rot = 0;
  trot = 0;
  info: MobSnap;
  lastHp: number;
  constructor(m: MobSnap) {
    this.model = new MobModel(m.k);
    const boss = !!MOBS[m.k].boss;
    this.bar = new HpBar(boss ? 3 : 1.0, boss ? 0xff4a3a : 0xe8463a, boss ? 0.26 : 0.13);
    this.bar.group.position.y = this.model.height + 0.45;
    this.model.root.add(this.bar.group);
    this.info = m;
    this.lastHp = m.hp;
    this.track.reset(-1, m.x, m.z);
    this.rot = this.trot = m.r;
  }
  /** Повторное использование из пула вместо создания новой модели. */
  reuse(m: MobSnap) {
    this.model.reset();
    this.info = m;
    this.lastHp = m.hp;
    this.track.reset(-1, m.x, m.z);
    this.rot = this.trot = m.r;
    this.model.root.position.set(m.x, 0, m.z);
    this.bar.set(1);
  }
}

/** Помощник призывателя. */
/** Как выглядит отряд: цвет и уровень постройки хозяина. */
export interface UnitLook {
  color: number;
  lvl: number;
}

class MinionView {
  model: MinionModel | UnitModel;
  bar: HpBar;
  readonly track = new Track();
  rot = 0;
  trot = 0;
  info: MinionSnap;
  lastHp: number;
  constructor(n: MinionSnap, look?: UnitLook, ready?: MinionModel) {
    const unit = isUnitKind(n.k);
    this.model = unit ? new UnitModel(n.k, look?.color ?? 0xe0533d, look?.lvl ?? 1, n.x, n.z) : (ready ?? new MinionModel(n.k));
    const big = n.k === 'gate' || n.k === 'tower' || n.k === 'treb';
    this.bar = new HpBar(big ? 2.4 : n.k === 'golem' || n.k === 'knight' || n.k === 'catapult' ? 1.4 : 0.9, 0x6ff0ff, big ? 0.16 : 0.11);
    this.bar.group.position.y = this.model.height + 0.35;
    this.model.root.add(this.bar.group);
    this.info = n;
    this.lastHp = n.hp;
    this.track.reset(-1, n.x, n.z);
    this.rot = this.trot = n.r;
    this.model.root.position.set(n.x, 0, n.z);
  }
}

export interface AimState {
  active: boolean;
  aim: 'dir' | 'point' | 'self';
  dx: number;
  dz: number;
  dist: number;
  range: number;
  radius: number;
  /** Две точки бок о бок («Вторая турель»): на сколько каждая отстоит от прицела. */
  twin?: number;
  color: number;
}

const MENU_SEED = 20251;
/** Сколько секунд камера спускается к костру. */
const INTRO_T = 2.8;

/** Рендер-движок: сцены, сущности, камера, интерполяция. */
export type Quality = 'low' | 'high' | 'ultra';

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly fx = new Particles();
  readonly effects: Effects;
  stage!: Stage;
  private islands = new Map<number, IslandStage>();
  private tavernStage: TavernStage | null = null;
  private townStage: TownStage | null = null;
  private siegeStage: SiegeStage | null = null;
  /** Открытый мир после дракона (строится один раз на игру). */
  private openStage: IslandStage | null = null;
  /** Секунды с прихода в поселение — для пролёта камеры. */
  private townT = 0;
  /** Язык, на котором подписаны герои у костра. */
  private lairStage: LairStage | null = null;
  private arenaStage: ArenaStage | null = null;
  heroes = new Map<string, HeroView>();
  mobs = new Map<number, MobView>();
  private dying: MobView[] = [];
  /** Пул моделей мобов по видам — без рывков при появлении новой волны. */
  private mobPool = new Map<string, MobView[]>();
  private envs = new Map<string, THREE.Texture>();
  minions = new Map<number, MinionView>();
  private tmpV = new THREE.Vector3();
  private fading: MinionView[] = [];
  projs = new Map<number, ProjView>();
  zones = new Map<number, ZoneView>();
  /** Кончившиеся зоны: тают. */
  private fadingZones: ZoneView[] = [];
  /** Знаки над павшими. */
  private revives = new Map<string, ReviveView>();
  myId = '';
  /** Предсказанная позиция своего героя (задаётся контроллером). */
  pred: { x: number; z: number; rot: number; moving: number } | null = null;
  private camPos = new THREE.Vector3(0, 20, 20);
  private camLook = new THREE.Vector3();
  mode: 'menu' | 'game' = 'menu';
  private menuHeroes: { model: HeroModel; label: THREE.Sprite | null }[] = [];
  private menuT = 0;
  /** Ровные часы показа: всё, что движется по снимкам, рисуется по ним. */
  readonly clock = new SnapClock();
  /** Свой герой: где он на экране относительно расчёта — сглаживает переход между предсказанием и снимками (рывок, оживление). */
  private slip = { x: 0, z: 0, pred: false };
  private aim: AimState | null = null;
  private aimGroup = new THREE.Group();
  private aimArrow: THREE.Mesh;
  private aimCircle: THREE.Mesh;
  private aimTwin: THREE.Mesh;
  private aimRange: THREE.Mesh;
  private selfRing: THREE.Mesh;
  /** Доли экрана слева (лавка) и справа (панель героя), закрытые интерфейсом таверны. */
  /** 0…1 — насколько камера таверны отъехала ради спутника. */
  private tavernPet = 0;
  tavernLeft = 0;
  tavernRight = 0;
  /** Сдвиг картинки вправо, чтобы освободить место под панель меню. */
  menuShift = 0;
  private phase: Phase = 'lobby';
  /** Насколько камера отошла ради босса, 0..1. */
  private bossCam = 0;
  private seed = 0;
  quality: Quality = 'high';
  /** Ультра (ПК): живые тени героев и мобов, свечение огня и магии, сглаживание постобработки. */
  private composer: EffectComposer | null = null;
  private renderPass: RenderPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  private ao: SceneAO | null = null;
  private tilt: ShaderPass[] = [];
  /** Исходные параметры солнца сцены: в ультра его тени ездят за камерой. */
  private sunHome = new WeakMap<THREE.DirectionalLight, { pos: THREE.Vector3; target: THREE.Vector3; extent: number; size: number; intensity: number }>();
  private casterT = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    // В релизе не ждём журнал компиляции шейдеров: синхронный запрос останавливает кадр до конца компиляции
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    // Кинематографичная тональная кривая: мягкие света, насыщенные тени
    installGrade();
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400);
    this.effects = new Effects(this.fx);
    this.fx.group.add(this.batch.group, this.flats.group);

    // Индикаторы прицеливания
    this.aimArrow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), glow(0xffffff, 0.25));
    this.aimCircle = new THREE.Mesh(new THREE.RingGeometry(0.955, 1, 64).rotateX(-Math.PI / 2), glow(0xffffff, 0.4));
    this.aimRange = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 72).rotateX(-Math.PI / 2), glow(0xffffff, 0.2));
    this.aimTwin = new THREE.Mesh(this.aimCircle.geometry, this.aimCircle.material);
    this.aimGroup.add(this.aimArrow, this.aimCircle, this.aimTwin, this.aimRange);
    this.aimGroup.position.y = 0.1;
    this.aimGroup.visible = false;
    this.selfRing = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 32).rotateX(-Math.PI / 2), glow(0x5aff7a, 0.6));
    this.selfRing.position.y = 0.06;

    this.setStage(this.island(MENU_SEED));
    this.resize();
    window.addEventListener('resize', () => this.resize());
    // iOS: после поворота и скрытия панелей размер холста меняется без события resize окна
    window.visualViewport?.addEventListener('resize', () => this.resize());
    if (typeof ResizeObserver !== 'undefined') {
      let w = 0, h = 0;
      new ResizeObserver(() => {
        if (canvas.clientWidth === w && canvas.clientHeight === h) return;
        w = canvas.clientWidth;
        h = canvas.clientHeight;
        this.resize();
      }).observe(canvas);
    }
  }

  /**
   * Размер области игры в CSS-пикселях — по самому холсту, а не по window.innerHeight: в iOS 26 окно сообщает
   * высоту без зоны у нижнего края, а холст растянут на весь экран (100lvh).
   */
  viewW = 1;
  viewH = 1;
  private measure() {
    // Запоминаем: чтение размера у страницы на каждый кадр заставляет браузер пересчитывать вёрстку
    this.viewW = this.renderer.domElement.clientWidth || window.innerWidth;
    this.viewH = this.renderer.domElement.clientHeight || window.innerHeight;
  }

  /** Картинку надо обновить, даже если игра стоит на паузе. */
  stale = true;

  setQuality(q: Quality) {
    const prev = this.quality;
    this.quality = q;
    // Новые сцены и модели строятся с новой детализацией; готовые карты пересоберутся при следующем входе
    if (DETAIL.level !== (q === 'low' ? 1 : q === 'high' ? 2 : 3)) {
      setDetail(q);
      this.dropCachedStages();
    }
    this.effects.setQuality(q);
    CHAR_RIM.value = q === 'low' ? 0 : q === 'high' ? 0.24 : 0.32;
    this.renderer.shadowMap.enabled = q !== 'low';
    // Ультра: тени — мягкие с большим ядром; «высокое» — статичная карта как раньше
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    setTextureAnisotropy(q === 'ultra' ? this.renderer.capabilities.getMaxAnisotropy() : 4);
    setCharAnisotropy(q === 'ultra' ? this.renderer.capabilities.getMaxAnisotropy() : 4);
    if (prev === 'ultra' && q !== 'ultra') this.restoreSun(this.stage.sun);
    this.casterT = 0;
    this.applyCasters(q === 'ultra');
    this.resize();
    this.stage.shadowsDirty = true;
    // Материалам нужно перекомпилироваться после смены теней
    this.stage.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m && 'needsUpdate' in m) m.needsUpdate = true;
    });
  }

  resize() {
    this.measure();
    this.stale = true;
    const w = this.viewW;
    const h = this.viewH;
    // Таверна и поселение — почти неподвижная картинка, которую разглядывают: она всегда рисуется чётко (своё
    // разрешение), даже если в бою его пришлось снизить ради плавности
    const show = (this.wasShow = this.showcase);
    const cap = this.quality === 'low' ? (show ? 1.75 : 1.25) : show && this.quality === 'high' ? 2.5 : 2;
    const dpr = Math.max(0.6, Math.min(window.devicePixelRatio, cap) * (show ? this.showScale : this.resScale));
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fx.setScale((h * dpr) / (2 * Math.tan((this.camera.fov * Math.PI) / 360)));
    MOTE_PX.value = (h * dpr) / 2;
    for (const t of this.tilt) t.uniforms.texel.value.set(1 / (w * dpr), 1 / (h * dpr));
  }

  private island(seed: number, lazy = false): IslandStage {
    let s = this.islands.get(seed);
    if (!s) {
      s = new IslandStage(islandWorld(seed), lazy);
      this.islands.set(seed, s);
      if (this.islands.size > 2) {
        const first = [...this.islands.keys()].find((k) => k !== seed && k !== MENU_SEED && k !== this.seed && this.islands.get(k) !== this.stage);
        if (first !== undefined) {
          this.disposeStage(this.islands.get(first)!);
          this.islands.delete(first);
        }
      }
    }
    return this.ready(s, lazy);
  }

  /**
   * Сцена больше не понадобится (остров или логово прошлой игры, сцена со старой детализацией):
   * освобождаем её геометрии в видеопамяти — иначе с каждой новой игрой их копится на сотни больше.
   * Общие геометрии из кэшей при этом не теряются: понадобятся снова — загрузятся заново.
   */
  private disposeStage(st: Stage) {
    if (st === this.stage) return;
    // Герои, эффекты и прицел переезжают из сцены в сцену — их не трогаем
    for (const o of [this.fx.group, this.aimGroup, ...[...this.heroes.values()].map((h) => h.model.root)]) if (o.parent === st.scene) o.removeFromParent();
    releaseBaked(st.scene);
    st.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      // Метка baked бывает и у лент дорог (чтобы их не склеили) — смотрим на счётчик ссылок, а не на неё
      if (m.geometry && !inUse(m.geometry)) m.geometry.dispose();
    });
    st.scene.environment = null;
    // Карта теней и фон у каждой сцены свои
    st.scene.traverse((o) => (o as THREE.DirectionalLight).isDirectionalLight && (o as THREE.DirectionalLight).dispose());
    if (st.scene.background instanceof THREE.Texture) st.scene.background.dispose();
  }

  /** Карта теней (32 МБ на «высоком», 128 на «ультра») нужна только показанной сцене: при возвращении всё равно рисуется заново. */
  private dropShadow(s: Stage) {
    if (!s.sun?.shadow.map) return;
    s.sun.shadow.map.dispose();
    s.sun.shadow.map = null;
  }

  /**
   * Сцены, которые в этой игре уже не понадобятся (остров — с логова, логово — после дракона, арена — между дуэлями), и модели
   * мобов прошедших волн освобождаются. Раньше к логову и открытому миру их держалось шесть разом, и телефон закрывал игру:
   * не хватало памяти. Зовётся при каждой смене сцены, когда нужная уже показана.
   */
  private trimStages(st: ClientState) {
    const r = st.round;
    const ph = st.phase;
    // Волна позади: впереди таверна, поселение и следующая
    const past = ph === 'clear' || ph === 'perk' || ph === 'tavern' || ph === 'town';
    const next = past ? r + 1 : r;
    const after = past && r >= DRAGON_ROUND;
    const end = ph === 'world' || ph === 'siege_prep' || isSiegePhase(ph);
    const gone = (s: Stage | null): s is Stage => !!s && s !== this.stage && s !== (this.flight?.stage as Stage | undefined);
    const drop = (s: Stage) => {
      const key = this.stageKey(s);
      if (this.prep.key?.endsWith(key)) this.prep.cancel();
      this.prep.forget(key);
      this.disposeStage(s);
    };
    for (const [k, s] of [...this.islands]) if (gone(s) && (end || next >= LAIR_ROUND || (k !== this.seed && k !== MENU_SEED))) {
      drop(s);
      this.islands.delete(k);
    }
    if (gone(this.arenaStage) && (end || after || !(isPvpRound(next) || isPvpRound(next + 1)))) {
      drop(this.arenaStage);
      this.arenaStage = null;
    }
    if (gone(this.lairStage) && (end || after || next < LAIR_ROUND - 1)) {
      drop(this.lairStage);
      this.lairStage = null;
    }
    if (gone(this.tavernStage) && end) {
      drop(this.tavernStage);
      this.tavernStage = null;
    }
    if (gone(this.townStage) && isSiegePhase(ph)) {
      drop(this.townStage);
      this.townStage = null;
    }
    if (gone(this.openStage) && (ph === 'siege_prep' || isSiegePhase(ph) || (!end && !after))) {
      drop(this.openStage);
      this.openStage = null;
    }
    if (gone(this.siegeStage) && !end) {
      drop(this.siegeStage);
      this.siegeStage = null;
    }
    // Мобы: оставляем тех, кто ещё выйдет (состав волн известен заранее), и подмогу боссов
    if (this.mobPool.size) {
      const keep = new Set<string>();
      if (!end) for (let q = next; q <= Math.min(DRAGON_ROUND, next + 3); q++) for (const k of roundComposition(q, Math.max(1, st.players.size), new Rng(this.seed + q))) keep.add(k);
      if (keep.has('spider')) keep.add('spiderling').add('egg');
      if (after || ph === 'world') for (const k of this.campMobs().keys()) keep.add(k);
      if (next >= LAIR_ROUND - 1 && !end && !after) for (const k of ['drake', 'spitter', 'ember']) keep.add(k);
      for (const [k, pool] of [...this.mobPool]) {
        if (keep.has(k)) continue;
        for (const v of pool) v.model.dispose();
        this.mobPool.delete(k);
      }
    }
  }

  /** Сцена достроена: небо для отражений, неподвижные матрицы (один раз). */
  private dressStage(s: Stage) {
    finishStage(s);
    if (!s.scene.userData.dressed) {
      s.scene.userData.dressed = true;
      freezeScene(s.scene);
    }
    if (!s.scene.environment) {
      // Небо для отражений — одно на вид сцены (остров, таверна, арена, логово): строится один раз
      const env = this.envs.get(s.name) ?? (
        s.name === 'tavern'
          ? makeEnvironment(this.renderer, '#7a5a3a', '#e0a868', '#4a3020', 'rgba(255,220,160,1)', [0.5, 0.45])
          : s.name === 'arena'
            ? makeEnvironment(this.renderer, '#3a4a7a', '#f0b080', '#5a4030', 'rgba(255,210,150,0.95)')
            : s.name === 'lair'
              ? makeEnvironment(this.renderer, '#3a1810', '#c05a2a', '#6a2a14', 'rgba(255,170,90,1)', [0.3, 0.6])
            : makeEnvironment(this.renderer, '#4a8ad0', '#d8ecf6', '#5a6a3a', 'rgba(255,250,230,1)'));
      this.envs.set(s.name, env);
      s.scene.environment = env;
    }
  }

  private setStage(s: Stage) {
    if (this.stage === s) return;
    const left = this.stage as Stage | undefined;
    this.stage = s;
    if (left) this.dropShadow(left);
    this.dressStage(s);
    s.scene.add(this.fx.group, this.aimGroup);
    s.scene.onBeforeRender = this.gather;
    this.effects.attachLights(s.scene);
    // Сцену не успели подготовить заранее — хотя бы шейдеры собираем в фоне, без рывка при первом взгляде на объект
    if (!this.prep.done.has(this.stageKey(s))) {
      const rt = this.renderer.getRenderTarget();
      this.renderer.setRenderTarget(this.drawTarget());
      // Не compileAsync: он опрашивает готовность каждого материала и падает, если тот за это время освобождён
      this.renderer.compile(s.scene, this.camera);
      this.renderer.setRenderTarget(rt);
    }
    this.fx.clear();
    this.effects.clear();
    this.effects.scene = s.scene;
    s.shadowsDirty = true;
    for (const h of this.heroes.values()) s.scene.add(h.model.root);
    for (const m of this.mobs.values()) {
      m.model.root.removeFromParent();
      this.releaseMob(m);
    }
    this.mobs.clear();
    for (const v of [...this.projs.values(), ...this.zones.values(), ...this.fadingZones]) {
      v.obj.removeFromParent();
      releaseBaked(v.obj);
      v.dispose();
    }
    this.projs.clear();
    this.zones.clear();
    this.fadingZones = [];
    for (const n of [...this.minions.values(), ...this.fading]) n.model.dispose();
    this.minions.clear();
    this.fading = [];
    for (const d of this.dying) {
      d.model.root.removeFromParent();
      this.releaseMob(d);
    }
    this.dying = [];
  }

  // ----------------------------------------------------------------- меню

  /** Герои у костра в меню/лобби. */
  showMenu(list: { cls: HeroClass; name: string | null; me?: boolean }[], seed = MENU_SEED) {
    this.mode = 'menu';
    // В лобби остаёмся у того же костра, что и в меню, а остров игры собирается тем временем порциями: раньше его строили
    // тут же целиком, и после «Играть одному» всё замирало
    if (seed === MENU_SEED || !(this.stage instanceof IslandStage) || (this.stage as Stage) === this.openStage) this.setStage(this.island(MENU_SEED));
    for (const h of this.heroes.values()) {
      h.model.dispose();
      disposeLabel(h.label);
    }
    this.heroes.clear();
    const key = list.map((l) => `${l.cls}|${l.name}|${l.me}`).join(';') + `|${getLang()}`;
    if (this.menuKey === key && this.menuHeroes[0]?.model.root.parent === this.stage.scene) return;
    const first = !this.menuKey;
    this.menuKey = key;
    this.menuSize = list.length;
    // Кто остался, того не пересобираем
    for (const m of this.menuHeroes) {
      disposeLabel(m.label);
      this.bench.push(m.model);
    }
    this.menuHeroes = [];
    // Сменилось качество — герои нужны с новой детализацией
    if (this.menuStale) this.clearBench();
    this.menuStale = false;
    const place = (l: (typeof list)[number], i: number, model: HeroModel) => {
      const off = i - (list.length - 1) / 2;
      const meIdx = list.findIndex((x) => x.me);
      if (meIdx < 0 && list.length > 3) {
        // Главное меню: все классы у костра в два ряда, задний — в просветах переднего; каждый ряд стоит по центру
        const front = i < 4;
        const j = front ? i - 1.5 : i - 4 - (list.length - 5) / 2;
        model.root.position.set(j * 2.05, 0, front ? 3.0 : 1.2);
      } else if (meIdx >= 0) {
        // В лобби свой герой — в центре, союзники чуть позади
        const others = list.map((_, j) => j).filter((j) => j !== meIdx);
        if (i === meIdx) model.root.position.set(0, 0, 3.4);
        else model.root.position.set(others.indexOf(i) === 0 ? -1.7 : 1.7, 0, 1.5);
      } else model.root.position.set(off * 2.3, 0, 2.6 - Math.abs(off) * 0.6);
      model.root.rotation.y = Math.atan2(-model.root.position.x * 0.5, 10 - model.root.position.z);
      let label: THREE.Sprite | null = null;
      // На телефоне герои стоят за окнами лобби, а имена и так в списке
      if (l.name && this.viewW > 900) {
        label = nameSprite(playerName(l.name), l.me ? '#ffe14a' : '#ffffff');
        label.position.y = l.cls === 'umbra' ? 2.12 : l.cls === 'dwarf' ? 2.2 : l.cls === 'trader' ? 2.75 : 2.6;
        model.root.add(label);
      }
      this.stage.scene.add(model.root);
      this.menuHeroes.push({ model, label });
    };
    const fresh: number[] = [];
    list.forEach((l, i) => {
      const at = this.bench.findIndex((m) => m.cls === l.cls);
      if (at >= 0) place(l, i, this.bench.splice(at, 1)[0]);
      else if (first) place(l, i, new HeroModel(l.cls));
      else fresh.push(i);
    });
    // Лишние уходят в запас (в лобби сменить класс можно без ожидания); новых собираем между кадрами, прежний герой
    // стоит на месте, пока новый не готов
    const away = () => {
      for (const m of this.bench) m.root.removeFromParent();
    };
    if (!fresh.length) return away();
    const self = this;
    this.rest.push(
      (function* () {
        for (const i of fresh) {
          const model = yield* crafted(() => new HeroModel(list[i].cls));
          if (self.mode !== 'menu' || self.menuKey !== key) {
            model.dispose();
            return;
          }
          place(list[i], i, model);
          yield;
        }
        away();
      })(),
    );
  }

  private menuKey = '';
  private menuSize = 0;
  private menuStale = false;
  /** Готовые герои без места: в меню и лобби ждут смены, после старта их формы берут герои игры. */
  private bench: HeroModel[] = [];
  private clearBench() {
    for (const m of this.bench.splice(0)) m.dispose();
  }

  // ----------------------------------------------------------------- облёт мира (экран загрузки)

  private flight: WorldFlight | null = null;
  private flightPrep: StagePrep | null = null;
  /** Камера спускается с высоты к костру: сколько секунд уже летит (больше INTRO_T — на месте). */
  private introT = 99;

  /** Начать собирать мир для облёта; строит его buildFlight, порциями. */
  startFlight() {
    if (this.flight) return;
    const f = (this.flight = new WorldFlight());
    this.flightPrep = new StagePrep();
    this.flightPrep.start('flight', this.flightSteps(f));
  }

  private *flightSteps(f: WorldFlight): Generator<void> {
    yield* f.steps();
    this.dressStage(f.stage);
    yield;
    yield* warmScene(f.stage.scene, {
      renderer: this.renderer,
      target: () => this.drawTarget(),
      lend: (scene) => {
        const back = this.stage.scene;
        this.effects.attachLights(scene);
        scene.add(this.fx.group, this.aimGroup);
        return () => {
          this.effects.attachLights(back);
          back.add(this.fx.group, this.aimGroup);
        };
      },
      at: new THREE.Vector3(0, 0, 40),
      radius: 62,
    });
  }

  /** Порция сборки, не дольше budget мс; true — мир готов, можно лететь. */
  buildFlight(budget: number): boolean {
    this.flightPrep?.run(budget);
    return !!this.flight && !this.flightPrep?.key;
  }

  /** Камера полетела над миром. */
  fly() {
    const f = this.flight;
    if (!f) return;
    this.mode = 'menu';
    this.setStage(f.stage);
    this.casterT = 0;
    this.camera.clearViewOffset();
    this.camera.fov = 48;
    this.camera.far = f.far;
    this.camera.updateProjectionMatrix();
  }

  /** Где сейчас камера облёта — для отметки на карте. */
  get flightSpot(): { x: number; z: number; rot: number; k: number } | null {
    return this.flight && this.stage === this.flight.stage ? this.flight.spot() : null;
  }

  /** Весь путь облёта — линия на карте. */
  flightLine(): { x: number; z: number }[] {
    return this.flight?.curve.getSpacedPoints(120) ?? [];
  }

  /** Ещё раз спуститься с высоты к героям у костра (после загрузки и облёта). */
  swoop() {
    if (!this.lockRes) this.introT = 0;
  }

  stopFlight() {
    const f = this.flight;
    if (!f) return;
    this.flightPrep?.cancel();
    this.flightPrep = null;
    this.flight = null;
    if (this.stage === f.stage) {
      this.camera.fov = 38;
      this.camera.far = 400;
      this.camera.updateProjectionMatrix();
      this.setStage(this.island(MENU_SEED));
    }
    f.dispose();
    this.disposeStage(f.stage);
  }

  private clearMenu() {
    for (const m of this.menuHeroes) {
      m.model.root.removeFromParent();
      disposeLabel(m.label);
      this.bench.push(m.model);
    }
    this.menuHeroes = [];
    this.menuKey = ' ';
  }

  // ----------------------------------------------------------------- синхронизация

  startGame(seed: number, myId: string) {
    this.seed = seed;
    this.myId = myId;
    this.mode = 'game';
    this.clearMenu();
  }

  /** Смена языка: вывеска таверны; подписи героев перерисуются сами (ключ включает язык). */
  relocalize() {
    this.tavernStage?.setSignText();
  }

  /** Забыть готовые сцены (кроме текущей): при следующем входе соберутся с новой детализацией. */
  private dropCachedStages() {
    this.prep.reset();
    this.clearBench();
    this.menuStale = true;
    if (this.extraGroup) releaseBaked(this.extraGroup);
    this.extraGroup = null;
    this.dropSpare();
    for (const [k, st] of this.islands) {
      if (st === this.stage) continue;
      this.disposeStage(st);
      this.islands.delete(k);
    }
    if (this.lairStage && this.lairStage !== this.stage) {
      this.disposeStage(this.lairStage);
      this.lairStage = null;
    }
    if (this.tavernStage && this.tavernStage !== (this.stage as unknown)) {
      this.disposeStage(this.tavernStage as unknown as Stage);
      this.tavernStage = null;
    }
    if (this.arenaStage && this.arenaStage !== (this.stage as unknown)) {
      this.disposeStage(this.arenaStage as unknown as Stage);
      this.arenaStage = null;
    }
    if (this.townStage && this.townStage !== (this.stage as unknown)) {
      this.disposeStage(this.townStage as unknown as Stage);
      this.townStage = null;
    }
    if (this.siegeStage && this.siegeStage !== (this.stage as unknown)) {
      this.disposeStage(this.siegeStage as unknown as Stage);
      this.siegeStage = null;
    }
    if (this.openStage && this.openStage !== this.stage) {
      this.disposeStage(this.openStage);
      this.openStage = null;
    }
  }

  /** Сцена фазы. lazy — можно вернуть недостроенную (готовим заранее); иначе достраивает setStage. */
  stageForPhase(ph: Phase, round = 1, lazy = false): Stage {
    // Итоги показываются там же, где кончилась игра
    if (ph === 'gameover' && this.mode === 'game' && this.stage.name !== 'tavern') return this.stage;
    if (ph === 'tavern') return this.ready((this.tavernStage ??= new TavernStage(lazy)), lazy);
    if (ph === 'town' || ph === 'siege_prep') return this.ready((this.townStage ??= new TownStage(lazy)), lazy);
    if (ph === 'world') {
      if (!this.openStage || this.openStage.world.seed !== this.seed) {
        if (this.openStage && this.stage !== this.openStage) this.disposeStage(this.openStage);
        this.openStage = new IslandStage(openWorld(this.seed), lazy);
      }
      return this.ready(this.openStage, lazy);
    }
    if (isSiegePhase(ph)) return this.ready((this.siegeStage ??= new SiegeStage(lazy)), lazy);
    if (ph === 'duel_intro' || ph === 'duel' || ph === 'duel_end') return this.ready((this.arenaStage ??= new ArenaStage(lazy)), lazy);
    if (round >= LAIR_ROUND) {
      // Логово строится один раз на игру
      if (!this.lairStage || this.lairStage.world.seed !== this.seed) {
        // Логово прошлой игры больше не понадобится
        if (this.lairStage && this.stage !== this.lairStage) this.disposeStage(this.lairStage);
        this.lairStage = new LairStage(lairWorld(this.seed), lazy);
      }
      return this.ready(this.lairStage, lazy);
    }
    return this.island(this.seed, lazy);
  }

  private ready<T extends Stage>(s: T, lazy: boolean): T {
    if (!lazy) finishStage(s);
    return s;
  }

  // ------------------------------------------------------------ подготовка следующих сцен

  private prep = new StagePrep();
  private prepAt = 0;
  /** Для проверки (dev): готовить ли сцены заранее. */
  prepOn = true;

  private stageKey(s: Stage): string {
    const seed = s.name === 'lair' || s === this.openStage ? this.seed : s instanceof IslandStage ? s.world.seed : '';
    return `${s.name}|${seed}|${s === this.openStage}|${this.quality}`;
  }

  /** Куда рисуется сцена: на экран или в буфер постобработки («ультра»). */
  private drawTarget(): THREE.WebGLRenderTarget | null {
    if (this.quality !== 'ultra') return null;
    this.ensureComposer();
    return this.composer!.renderTarget1;
  }

  /**
   * Что понадобится дальше. Готовим только в спокойных фазах: в лобби — таверну и поселение, перед волнами дуэлей —
   * арену, к 21-й волне — логово, после дракона — открытый мир, во время сборов — поле осады.
   */
  private wanted(st: ClientState): [Phase, number][] {
    const r = st.round;
    switch (st.phase) {
      case 'lobby':
        return [['intro', Math.max(1, r)], ['tavern', 1], ['town', 1]];
      case 'intro':
      case 'clear':
      case 'tavern':
      case 'town': {
        const next = st.phase === 'intro' ? r : r + 1;
        const out: [Phase, number][] = [['tavern', 1], ['town', 1]];
        // После дракона таверны нет — сразу открытый мир, а он самый большой
        if (r >= DRAGON_ROUND) return [['world', r], ['town', 1]];
        // Дуэли идут после волны: на заставке этой же волны арена уже нужна
        if (isPvpRound(next) || isPvpRound(next + 1)) out.push(['duel', next]);
        if (next >= LAIR_ROUND - 1) out.push(['battle', LAIR_ROUND]);
        return out;
      }
      // Паузы после дракона (4 с) на открытый мир не хватает: собираем его понемногу, пока идёт бой
      case 'battle':
        return r >= DRAGON_ROUND ? [['world', r], ['town', 1]] : [];
      case 'world':
        return [['town', 1]];
      case 'siege_prep':
        return [['siege', r]];
      default:
        return [];
    }
  }

  private *prepMenu(): Generator<void> {
    const s = new IslandStage(islandWorld(MENU_SEED), true);
    while (s.building) {
      if (s.building.next().done) s.building = null;
      yield;
    }
    if (!this.islands.has(MENU_SEED)) this.islands.set(MENU_SEED, s);
    // И герои у костра: вход в меню — без остановки
    for (const cls of HERO_CLASSES) {
      if (this.bench.some((m) => m.cls === cls)) continue;
      this.bench.push(yield* crafted(() => new HeroModel(cls)));
      yield;
    }
  }

  private *prepStage(ph: Phase, round: number, st: ClientState): Generator<void> {
    const s = this.stageForPhase(ph, round, true);
    while (s.building) {
      if (s.building.next().done) s.building = null;
      yield;
    }
    let at: THREE.Vector3 | undefined;
    if (s === this.openStage) {
      yield* this.openStage.citySteps(this.cityList(st));
      // Стаи лагерей появляются все разом: раньше их лепка (волки, кабаны, огр, древень) останавливала игру на входе на 1–2 секунды
      yield* this.fillPool(this.campMobs(), Infinity);
      // Игра начнётся в своём городе — в видеопамять загружаем его окрестности
      const mine = this.openStage.cities[[...st.players.keys()].indexOf(st.myId)];
      at = mine?.root.position.clone();
    } else if (s === this.townStage) {
      const me = st.players.get(st.myId);
      if (me) yield* this.townStage.city.setTownSteps(me.town ?? undefined, HERO_COLORS[me.c]);
    } else if (s === this.siegeStage) yield* this.siegeStage.prepare([...st.players].map(([id, p]) => ({ key: String(id), town: p.town ?? undefined, color: HERO_COLORS[p.c] })));
    this.dressStage(s);
    yield;
    yield* this.makeExtras();
    yield* warmScene(s.scene, {
      renderer: this.renderer,
      target: () => this.drawTarget(),
      lend: (scene) => {
        // Шейдер зависит от числа и вида источников света сцены, поэтому и герои, мобы, полоски здоровья и эффекты
        // «примеряются» к ней заранее
        const guests = [this.fx.group, this.aimGroup, this.extraGroup!];
        this.effects.attachLights(scene);
        for (const g of guests) scene.add(g);
        return () => {
          this.effects.attachLights(this.stage.scene);
          this.stage.scene.add(guests[0], guests[1]);
          guests[2].removeFromParent();
        };
      },
      at,
      radius: 62,
    });
  }

  /** Одинаковые детали умений рисуются одной командой. */
  private batch = new FxBatch();
  private *fxRoots(): Generator<THREE.Object3D> {
    yield* this.effects.roots();
    for (const z of this.zones.values()) yield z.obj;
    for (const z of this.fadingZones) yield z.obj;
    for (const p of this.projs.values()) yield p.obj;
    // Частицы и вспышки: пачки слоёв не должны перескочить через них
    yield this.fx.group;
    // У путей и спутников тоже есть одинаковые самоцветы, осколки, листья
    for (const h of this.heroes.values()) yield h.model.root;
  }

  /** Полоски здоровья, тени под ногами и ореолы всех персонажей — тоже одной командой. */
  private flats = new FlatBatch();
  private *figures(): Generator<THREE.Object3D> {
    for (const m of [this.heroes, this.mobs, this.minions]) for (const v of m.values()) if (v.model.root.parent) yield v.model.root;
    for (const l of [this.dying, this.fading]) for (const v of l) if (v.model.root.parent) yield v.model.root;
  }
  private frameN = 0;
  private gathered = -1;
  /** Перед отрисовкой сцены, когда матрицы кадра уже посчитаны: складываем одинаковое. Проходов в кадре бывает несколько — собираем раз. */
  private gather = () => {
    if (this.gathered === this.frameN) return;
    this.gathered = this.frameN;
    this.batch.run(this.fxRoots(), this.camera);
    this.flats.run(this.figures(), this.camera);
  };

  private extraGroup: THREE.Group | null = null;
  /** По одному герою и мобу для подготовки шейдеров (в игре не показываются). */
  private *makeExtras(): Generator<void> {
    if (!this.extraGroup) {
      const extra = new THREE.Group();
      yield* forgeMob('goblin');
      const mob = yield* inSteps(() => new MobView({ id: 0, k: 'goblin', x: 0, z: 0, r: 0, hp: 1, mhp: 1, st: '' } as MobSnap));
      yield;
      const hero = yield* crafted(() => new HeroView('warrior'));
      yield;
      extra.add(hero.model.root, mob.model.root, nameSprite('-', '#ffffff'), flow(flatGeo, { shape: SHAPE.disc, pal: 'fire' }), new BladeTrail().mesh, ...batchSamples(), ...flatSamples(), flowSample(), ...lookSamples(), ...umbraSamples(), new Blaze(1, 'fire').mesh);
      this.extraGroup = extra;
    }
  }

  /** Готовые помощники (турель, голем, волки, тотем): призыв берёт модель отсюда, а замена собирается позже, в спокойный кадр. */
  private spare = new Map<string, MinionModel[]>();
  private refill: { t: number; k: MinionKind }[] = [];

  /** Модели, которые собрали прямо сейчас, а склейку доделываем в ближайшие кадры. */
  private rest: Generator<void>[] = [];
  /** Модель нужна сейчас, а заранее её не приготовили: собираем, а самое долгое — порциями, без остановки игры. */
  private soon<T>(make: () => T): T {
    const [made, steps] = begin(make);
    this.rest.push(steps);
    return made;
  }

  private finishAt = 0;
  /** Доделать начатое: новые модели и переодевание героев. */
  private finishModels() {
    const t0 = performance.now();
    // На медленной машине кадр длинный — доля та же, а порция больше: новый наряд не должен ждать секундами
    const share = Math.min(60, (t0 - this.finishAt) * 0.15);
    this.finishAt = t0;
    const most = Math.max(this.fighting ? 5 : 8, share);
    const left = () => most - (performance.now() - t0);
    while (this.rest.length && left() > 0) if (this.rest[0].next().done) this.rest.shift();
    let more = this.rest.length > 0;
    for (const v of this.heroes.values()) {
      if (left() > 0) v.model.changeStep(left());
      more ||= v.model.busy;
    }
    // На паузе кадры редкие, а недособранное должно появиться сразу (игра, продолженная из сохранения, стоит на паузе)
    if (more) this.stale = true;
  }

  private get fighting(): boolean {
    return this.phase === 'battle' || this.phase === 'duel' || this.phase === 'world' || this.phase === 'siege';
  }

  /** Виды помощников, которых уже лепили: следующий такой же собирается быстро. */
  private known = new Set<MinionKind>();
  private coming = new Set<MinionKind>();
  /** Репетиция не успела, а помощника уже призвали: лепим его порциями и выпускаем, как будет готов (доли секунды), а не держим кадр. */
  private minionReady(k: MinionKind): boolean {
    if (this.known.has(k) || this.spare.get(k)?.length) return true;
    if (!this.coming.has(k)) {
      this.coming.add(k);
      this.rest.push(this.makeSpare(k));
    }
    return false;
  }

  private *makeSpare(k: MinionKind): Generator<void> {
    const m = yield* crafted(() => new MinionModel(k));
    this.coming.delete(k);
    this.known.add(k);
    this.spare.set(k, [...(this.spare.get(k) ?? []), m]);
  }

  /** Мобы, которых не хватило в запасе: собираются порциями по одному; вид остаётся в очереди, пока его просят. */
  private late = new Set<MobKind>();
  private lateJob = false;
  private lateMob(k: MobKind) {
    this.late.add(k);
    if (this.lateJob) return;
    this.lateJob = true;
    this.rest.push(this.makeLate());
  }

  private *makeLate(): Generator<void> {
    for (const k of this.late) {
      this.late.delete(k);
      yield* this.fillPool(new Map([[k, 1]]), 1);
    }
    this.lateJob = false;
  }

  private takeSpare(k: string): MinionModel | undefined {
    const m = this.spare.get(k)?.pop();
    if (m) this.refill.push({ t: 1.5 + this.refill.length * 0.25, k: m.kind });
    return m;
  }

  private refillSpare(dt: number) {
    for (const r of this.refill) r.t -= dt;
    if (this.refill.length && this.refill[0].t <= 0) {
      const { k } = this.refill.shift()!;
      this.spare.get(k)?.push(this.soon(() => new MinionModel(k)));
    }
  }

  private dropSpare() {
    for (const l of this.spare.values()) for (const m of l) m.dispose();
    this.spare.clear();
    this.known.clear();
    this.refill = [];
  }

  /** Репетиция умений: рисунки, формы и шейдеры попадают в видеопамять до боя, а не в миг первого залпа. */
  private *prepSkills(s: Stage, who: { cls: HeroClass; path: PathId | null }[]): Generator<void> {
    const r = yield* rehearse(who, new Particles());
    // Второй облик героев (ворон, зверь) спрятан до первого превращения: показываем прогреву его двойников
    for (const v of this.heroes.values())
      for (const o of v.model.formParts()) {
        const c = o.clone(false);
        c.visible = true;
        r.group.add(c);
      }
    try {
      yield* warmScene(s.scene, {
        renderer: this.renderer,
        target: () => this.drawTarget(),
        lend: (scene) => {
          this.effects.attachLights(scene);
          scene.add(r.group);
          return () => {
            this.effects.attachLights(this.stage.scene);
            r.group.removeFromParent();
          };
        },
        only: r.group,
        radius: 20,
      });
    } finally {
      r.dispose();
      const had = new Set(this.spare.keys());
      for (const m of r.keep) {
        this.known.add(m.kind);
        if (had.has(m.kind)) m.dispose();
        else this.spare.set(m.kind, [...(this.spare.get(m.kind) ?? []), m]);
      }
    }
  }

  /** Модели мобов следующей волны — в пул, по нескольку каждого вида: бой начнётся без сборки моделей. */
  private *prepMobs(round: number, players: number): Generator<void> {
    const need = new Map<MobKind, number>();
    for (const k of roundComposition(round, players, new Rng(this.seed + round))) need.set(k, (need.get(k) ?? 0) + 1);
    // Кого зовёт босс волны: иначе модель собиралась бы посреди боя
    if (need.has('spider')) need.set('spiderling', 8).set('egg', 3);
    yield* this.fillPool(need, 8);
  }

  /** Обитатели лагерей открытого мира: сколько каких. */
  private campMobs(): Map<MobKind, number> {
    const need = new Map<MobKind, number>();
    for (const c of this.openStage?.world.camps ?? []) for (const k of c.pack) need.set(k, (need.get(k) ?? 0) + 1);
    return need;
  }

  private *fillPool(need: Map<MobKind, number>, most: number): Generator<void> {
    for (const [k, count] of need) {
      const n = Math.min(count, most);
      let pool = this.mobPool.get(k);
      if (!pool) this.mobPool.set(k, (pool = []));
      if (pool.length < n) yield* forgeMob(k);
      while (pool.length < n) {
        const v = yield* inSteps(() => new MobView({ id: 0, k, x: 0, z: 0, r: 0, hp: 1, mhp: 1, st: '' } as MobSnap));
        pool.push(v);
        yield;
      }
    }
  }

  /** Какие отряды и сооружения выйдут на осады: вид, цвет хозяина, уровень, облик. */
  private armyLooks(st: ClientState): [MinionKind, number, number, number][] {
    const out: [MinionKind, number, number, number][] = [];
    for (const { town, c } of st.players.values()) {
      if (!town) continue;
      for (const q of armyOf(town)) if (q.n > 0) for (let look = 0; look < (q.kind === 'catapult' ? 1 : LOOKS); look++) out.push([q.kind, HERO_COLORS[c], 1, look]);
      for (const [k, lvl] of [['gate', town.walls], ['tower', town.towers], ['treb', town.trebuchet]] as const) if (lvl > 0) out.push([k, HERO_COLORS[c], lvl, 0]);
    }
    return out;
  }

  /**
   * По образцу каждого бойца — в саму сцену осады, невидимыми: формы у одинаковых общие, и войска встанут на поле без сборки.
   * Войска покупают во время сборов, поэтому образцы добавляются по мере покупок; освободятся вместе со сценой.
   */
  private *prepArmy(s: Stage, looks: [MinionKind, number, number, number][]): Generator<void> {
    const box = new THREE.Group();
    box.visible = false;
    box.userData.dynamic = true;
    s.scene.add(box);
    for (const l of looks) {
      const id = `army|${l.join()}|${this.stageKey(s)}`;
      if (this.prep.done.has(id)) continue;
      box.add((yield* crafted(() => new UnitModel(l[0], l[1], l[2], 0, 0, l[3]))).root);
      this.prep.done.add(id);
      yield;
    }
  }

  private cityList(st: ClientState) {
    return [...st.players.values()].map((p) => ({ town: p.town ?? undefined, color: HERO_COLORS[p.c] }));
  }

  /** Готово ли всё, что просили (для проверки). */
  get prepared(): boolean {
    return !this.prep.key;
  }

  /** «Тест: выбор пути» — пути выбирают сразу из лобби: облики готовим уже там. */
  pathsSoon = false;

  /** Порция подготовки между кадрами (зовёт main перед кадром — в лобби и в игре). */
  prepare(st: ClientState) {
    // Игра окончена — впереди меню: его остров к логову уже освобождён, собираем снова, пока игрок смотрит итоги
    if (st.phase === 'gameover' && this.prepOn) {
      if (!this.prep.key && !this.islands.has(MENU_SEED)) this.prep.start('menu', this.prepMenu());
      return this.prep.run(4);
    }
    const want = this.wanted(st);
    if (!want.length || !this.prepOn || !st.myId) return;
    this.seed = st.seed;
    if (!this.prep.key) {
      // Мобы — для следующей волны; на заставке — для этой, если в лобби не успели (сразу нажали «Старт»)
      const calm = st.phase !== 'intro';
      const next = st.phase === 'lobby' ? (this.pathsSoon ? PATH_ROUND + 1 : 1) : calm ? st.round + 1 : st.round;
      const mk = `mobs|${this.seed}|${next}|${this.quality}`;
      const mobs = () => {
        if (!this.prep.key && next <= DRAGON_ROUND && !this.prep.done.has(mk)) this.prep.start(mk, this.prepMobs(next, Math.max(1, st.players.size)));
      };
      if (!calm) mobs();
      for (const [ph, round] of want) {
        if (this.prep.key) break;
        const s = this.stageForPhase(ph, round, true);
        const key = this.stageKey(s);
        if (this.prep.done.has(key) || s === this.stage) continue;
        this.prep.start(key, this.prepStage(ph, round, st));
        break;
      }
      if (calm) mobs();
      if (!this.prep.key && st.phase === 'siege_prep' && this.siegeStage) {
        const looks = this.armyLooks(st);
        if (looks.some((l) => !this.prep.done.has(`army|${l.join()}|${this.stageKey(this.siegeStage!)}`))) this.prep.start('army', this.prepArmy(this.siegeStage, looks));
      }
      // Призыватель скоро выберет путь: волка духов лепим заранее, а не в миг показа карточек
      const gh = `ghost|${this.quality}`;
      if (!this.prep.key && calm && (this.pathsSoon || st.round >= PATH_ROUND - 3) && !this.prep.done.has(gh) && [...st.players.values()].some((p) => p.c === 'summoner')) this.prep.start(gh, spectralAhead('hunt'));
      // Облики путей этих героев — тоже до выбора: в миг превращения собирать их поздно
      const classes = [...new Set([...st.players.values()].filter((p) => !p.pt).map((p) => p.c))].sort();
      const lk = `looks|${this.quality}|${classes.join()}`;
      if (!this.prep.key && calm && classes.length && (this.pathsSoon || st.round >= PATH_ROUND - 2) && !this.prep.done.has(lk)) this.prep.start(lk, looksAhead(classes));
      // Умения этих героев: для острова — на заставке волны, для арены — как только она готова
      const arena = this.arenaStage && this.prep.done.has(this.stageKey(this.arenaStage)) ? this.arenaStage : null;
      const isle = st.phase === 'lobby' ? this.islands.get(this.seed) : null;
      const field = st.phase === 'intro' || st.phase === 'clear' ? this.stage : isle && this.prep.done.has(this.stageKey(isle)) ? isle : null;
      const who = [...st.players.values()].map((p) => ({ cls: p.c, path: (p.pt || null) as PathId | null }));
      const names = who.map((w) => `${w.cls}:${w.path ?? ''}`).sort().join();
      for (const s of [field, arena]) {
        if (!s || this.prep.key) continue;
        const sk = `skills|${names}|${this.stageKey(s)}`;
        if (!this.prep.done.has(sk)) this.prep.start(sk, this.prepSkills(s, who));
      }
    }
    // Порция — малая доля кадра: в покое до 5 мс, в бою — до 2 мс, чтобы бег не дёргался; на медленной машине чуть больше,
    // чтобы успеть к переходу
    const busy = st.phase === 'battle' || st.phase === 'duel' || st.phase === 'world' || st.phase === 'siege';
    const now = performance.now();
    const gap = Math.min(300, now - this.prepAt);
    this.prepAt = now;
    this.prep.run(busy ? Math.max(2, gap * 0.1) : Math.max(5, gap * 0.15));
  }

  sync(st: ClientState) {
    const tick = st.snap?.tick ?? 0;
    this.clock.push(tick, performance.now());
    this.phase = st.phase;
    if (this.mode !== 'game') return;
    const prevStage = this.stage;
    const stage = this.stageForPhase(st.phase, st.round);
    // Сцена понадобилась раньше, чем её закончили готовить
    if (stage !== this.stage && this.prep.key === this.stageKey(stage)) this.prep.cancel();
    this.setStage(stage);
    if (prevStage !== stage) this.trimStages(st);
    const townish = st.phase === 'town' || st.phase === 'siege_prep';
    if (townish && prevStage !== this.stage) {
      this.townT = this.pickK = 0;
      this.pick = null;
    }
    // Поселение — своё у каждого игрока: уровни домов и цвет знамён своего героя
    const meInfo = st.players.get(this.myId);
    if (townish && this.townStage && meInfo) {
      this.townStage.setTown(meInfo.town ?? undefined, meInfo.c, HERO_COLORS[meInfo.c]);
      // Улучшили — показываем, как дом растёт
      const up = this.townStage.city.takeRaised();
      if (up) {
        this.pick = { b: up, from: 0, until: performance.now() + 3000 };
      }
      if (prevStage !== this.stage) {
        this.townStage.onGate = this.gateEvent;
        this.townStage.welcome();
      }
    }
    // Открытый мир: три города героев (по порядку игроков)
    if (st.phase === 'world' && this.openStage) {
      this.openStage.setCities(this.cityList(st));
      this.openStage.onGate = this.gateEvent;
    }
    // Осада: город защитника и лагерь штурмующих
    const sg = st.snap?.sg;
    const siege = isSiegePhase(st.phase) && sg ? sg : null;
    if (siege && this.siegeStage) {
      const a = st.players.get(siege.a);
      const d = st.players.get(siege.d);
      if (a && d) this.siegeStage.setSiege(String(siege.d), d.town ?? undefined, HERO_COLORS[d.c], HERO_COLORS[a.c]);
      this.siegeStage.trade(st.phase === 'siege_shop');
    }
    // В таверне и поселении — только свой герой крупным планом
    const inTavern = st.phase === 'tavern' || townish || st.phase === 'siege_shop';
    // Лавка после осады: третий игрок видит у прилавка обоих участников
    const guest = st.phase === 'siege_shop' && !!siege && this.myId !== siege.a && this.myId !== siege.d;

    // Герои
    let dressed = false;
    for (const [id, p] of st.players) {
      let v = this.heroes.get(id);
      if (!v || v.model.cls !== p.c) {
        if (v) {
          v.model.dispose();
          disposeLabel(v.label);
        }
        const born = () => new HeroView(p.c, (p.pt || null) as PathId | null, p.eq ?? null);
        v = id === this.myId ? born() : this.soon(born);
        v.rot = v.trot = p.r;
        this.heroes.set(id, v);
        this.stage.scene.add(v.model.root);
      }
      v.info = p;
      // Боты закупаются разом — переодеваем по одному герою за снимок, своего — сразу
      if (p.eq && (id === this.myId || !dressed)) dressed = v.model.change(p.eq, (p.pt || null) as PathId | null, st.phase === 'perk' && !v.model.path) || dressed;
      v.track.push(tick, p.x, p.z);
      v.trot = p.r;
      const isMe = id === this.myId;
      const labelKey = `${p.n}|${isMe}|${inTavern}|${getLang()}`;
      if (labelKey !== v.labelKey) {
        // Текстура подписи своя у каждой — освобождаем, иначе копятся каждую волну
        disposeLabel(v.label);
        v.label = nameSprite(playerName(p.n), isMe ? '#ffe14a' : '#ffffff');
        v.label.position.y = p.c === 'umbra' ? 2.85 : p.c === 'dwarf' ? 2.95 : p.c === 'trader' ? 3.45 : 3.3;
        v.model.root.add(v.label);
        v.labelKey = labelKey;
      }
      const enemy = (st.phase.startsWith('duel') || (siege !== null && st.phase === 'siege' && (this.myId === siege.a || this.myId === siege.d))) && !isMe;
      v.enemy = enemy;
      v.bar.setColor(isMe ? 0x5ad04a : enemy ? 0xe8463a : 0x4aa8ff);
      v.bar.set(p.hp / Math.max(1, p.mhp), p.shm ? p.sh / p.mhp : 0);
      const hidden = (!p.con && !p.bot) || p.st.includes('x');
      // В таверне крупным планом показываем только своего героя
      v.model.root.visible = !hidden && (!inTavern || isMe || guest) && !(p.st.includes('n') && p.al && enemy);
      if (v.label) v.label.visible = !inTavern && this.phase !== 'perk' && !this.cleanShot;
      v.bar.group.visible = !inTavern && this.phase !== 'perk' && p.al && !this.cleanShot;
      if (isMe) {
        if (this.selfRing.parent !== v.model.root) v.model.root.add(this.selfRing);
        this.selfRing.visible = !inTavern && this.phase !== 'perk' && !this.cleanShot;
      }
    }
    for (const [id, v] of this.heroes) {
      if (!st.players.has(id)) {
        v.model.dispose();
        disposeLabel(v.label);
        this.heroes.delete(id);
      }
    }
    if (this.heroes.size && this.bench.length && st.phase !== 'gameover') this.clearBench();

    const s = st.snap!;
    // Мобы
    const seen = new Set<number>();
    for (const m of s.M) {
      seen.add(m.id);
      let v = this.mobs.get(m.id);
      if (!v) {
        const pooled = this.mobPool.get(m.k)?.pop();
        // Открытый мир: стаи стоят далеко от своего города — если запас не успели собрать, они выйдут чуть позже, а игра не замрёт
        if (!pooled && st.phase === 'world') {
          this.lateMob(m.k);
          continue;
        }
        if (pooled) pooled.reuse(m);
        v = pooled ?? this.soon(() => new MobView(m));
        this.mobs.set(m.id, v);
        this.stage.scene.add(v.model.root);
      }
      v.track.push(tick, m.x, m.z);
      v.trot = m.r;
      v.lastHp = m.hp;
      v.info = m;
      v.bar.set(m.hp / m.mhp);
      // У босса полоса — вверху экрана (ui/hud.ts)
      v.bar.group.visible = m.hp < m.mhp && !MOBS[m.k].boss && !this.cleanShot;
    }
    for (const [id, v] of this.mobs) {
      if (!seen.has(id)) {
        this.mobs.delete(id);
        sleep(v.model.root, false);
        v.model.dying = 0.001;
        v.bar.group.visible = false;
        this.dying.push(v);
      }
    }
    // Помощники
    const nseen = new Set<number>();
    for (const n of s.S ?? []) {
      nseen.add(n.id);
      let v = this.minions.get(n.id);
      if (!v) {
        if (!isUnitKind(n.k) && !this.minionReady(n.k)) continue;
        // Отряд или сооружение — в цвет хозяина и по уровню его постройки
        const own = st.players.get(n.o);
        const lvlOf: Record<string, number> = { tower: own?.town?.towers ?? 1, gate: own?.town?.walls ?? 1, treb: own?.town?.trebuchet ?? 1 };
        v = this.soon(() => new MinionView(n, { color: own ? HERO_COLORS[own.c] : 0xe0533d, lvl: lvlOf[n.k] ?? 1 }, this.takeSpare(n.k)));
        this.minions.set(n.id, v);
        this.stage.scene.add(v.model.root);
      }
      v.track.push(tick, n.x, n.z);
      v.trot = n.r;
      if (n.hp < v.lastHp) v.model.pop();
      // «Кусачий сундук» купца: у приманки прорезались зубы
      if (n.k === 'chest' && v.model instanceof MinionModel && st.players.get(n.o)?.pk?.t_mimic) v.model.wake();
      v.lastHp = n.hp;
      v.info = n;
      const mine = n.o === this.myId;
      // В осаде: участнику враги — чужие отряды; зрителю — защитники
      const inSiege = !!siege && isUnitKind(n.k);
      const enemy = inSiege ? (this.myId === siege!.a || this.myId === siege!.d ? !mine : n.o === siege!.d) : st.phase.startsWith('duel') && !mine;
      v.bar.setColor(enemy ? 0xe8463a : mine ? (inSiege ? 0x5ad04a : 0x6ff0ff) : 0x4aa8ff);
      v.bar.set(n.hp / Math.max(1, n.mhp));
      v.bar.group.visible = n.k !== 'totem' && (n.hp < n.mhp || n.k === 'gate') && !this.cleanShot;
    }
    for (const [id, v] of this.minions) {
      if (!nseen.has(id)) {
        this.minions.delete(id);
        v.model.dying = 0.001;
        v.bar.group.visible = false;
        this.fading.push(v);
      }
    }
    // Снаряды
    const pseen = new Set<number>();
    for (const p of s.R) {
      pseen.add(p.id);
      let v = this.projs.get(p.id);
      if (!v) {
        v = new ProjView(p.k);
        this.projs.set(p.id, v);
        this.stage.scene.add(v.obj);
      }
      v.x = p.x;
      v.z = p.z;
      v.vx = p.vx;
      v.vz = p.vz;
      v.t0 = this.clock.timeOf(tick);
    }
    for (const [id, v] of this.projs) {
      if (!pseen.has(id)) {
        v.obj.removeFromParent();
        releaseBaked(v.obj);
        v.dispose();
        this.projs.delete(id);
      }
    }
    // Зоны
    const zseen = new Set<number>();
    for (const z of s.Z) {
      zseen.add(z.id);
      let v = this.zones.get(z.id);
      if (!v) {
        v = new ZoneView(z);
        // Луна, луч и ножи на нитках привязаны к герою: ведём их за моделью, а не рывками по снимкам
        if (z.k === 'moon' || z.k === 'beam' || z.k === 'threads') {
          let bd = 2;
          for (const h of this.heroes.values()) {
            const d = Math.hypot(h.info.x - z.x, h.info.z - z.z);
            if (h.info.al && d < bd) {
              bd = d;
              v.anchor = () => (h.model.root.parent ? { x: h.model.root.position.x, z: h.model.root.position.z, rot: h.model.root.rotation.y } : null);
            }
          }
        }
        this.zones.set(z.id, v);
        this.stage.scene.add(v.obj);
      }
      v.data = z;
      if (Math.abs(v.localT - z.t) > 0.25) v.localT = z.t;
    }
    for (const [id, v] of this.zones) {
      if (!zseen.has(id)) {
        this.zones.delete(id);
        this.fadingZones.push(v);
      }
    }
  }

  /** Знаки над павшими: зовут на помощь, показывают ход подъёма. */
  private updateRevives(dt: number) {
    const fight = this.phase === 'battle' || this.phase === 'world';
    for (const [id, h] of this.heroes) {
      const p = h.info;
      const on = fight && !p.al && !p.st.includes('x') && (p.con || p.bot) && this.heroes.size > 1 && !this.cleanShot;
      let v = this.revives.get(id);
      if (!v) {
        if (!on) continue;
        this.revives.set(id, (v = new ReviveView(REVIVE_R)));
      }
      if (v.obj.parent !== this.stage.scene) this.stage.scene.add(v.obj);
      v.obj.position.copy(h.model.root.position);
      v.update(dt, on, p.rv, this.fx);
    }
    for (const [id, v] of this.revives) {
      if (this.heroes.has(id)) continue;
      v.dispose();
      this.revives.delete(id);
    }
  }

  /** Магическая цепь, по которой молот возвращается к боссу. */
  private tethers: THREE.Mesh[] = [];
  private updateTethers() {
    let n = 0;
    const hand = new THREE.Vector3();
    for (const p of this.projs.values()) {
      if (p.kind !== 'hammer') continue;
      let boss: MobView | null = null;
      let bd = Infinity;
      for (const m of this.mobs.values()) {
        if (!m.info.st.includes('h')) continue;
        const d = Math.hypot(m.model.root.position.x - p.x, m.model.root.position.z - p.z);
        if (d < bd) {
          bd = d;
          boss = m;
        }
      }
      if (!boss) continue;
      // Цепь видна, только когда молот летит обратно
      const bp = boss.model.root.position;
      if (p.vx * (bp.x - p.x) + p.vz * (bp.z - p.z) <= 0) continue;
      let t = this.tethers[n];
      if (!t) {
        t = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2), glow(0xffc040, 0.55));
        this.tethers.push(t);
      }
      if (t.parent !== this.stage.scene) this.stage.scene.add(t);
      t.visible = true;
      boss.model.handWorld(hand);
      const to = p.obj.position;
      t.position.copy(hand);
      const len = hand.distanceTo(to);
      t.scale.set(0.06 + Math.sin(performance.now() / 40) * 0.02, 0.06, Math.max(0.01, len));
      t.lookAt(to);
      if (Math.random() < 0.5) {
        const k = Math.random();
        this.fx.glow({ x: hand.x + (to.x - hand.x) * k, y: hand.y + (to.y - hand.y) * k, z: hand.z + (to.z - hand.z) * k, vy: 0.3, life: 0.3, size: 0.18, color: 0xffd060 });
      }
      n++;
    }
    for (let i = n; i < this.tethers.length; i++) this.tethers[i].visible = false;
  }

  /** Жар в пасти дракона и огнеплюя: искры при замахе, струя огня при дыхании. */
  private mouthFire(v: MobView, st: string) {
    const m = v.model.mouthWorld(this.tmpV);
    if (!m) return;
    const dragon = v.info.k === 'dragon';
    const breath = dragon && st.includes('B');
    const charge = st.includes('L') || st.includes('R') || (!dragon && st.includes('w'));
    if (breath) {
      const a = v.model.root.rotation.y;
      for (let i = 0; i < 3; i++) {
        const sp = 9 + Math.random() * 5;
        const da = (Math.random() - 0.5) * 0.9;
        this.fx.glow({ x: m.x, y: m.y, z: m.z, vx: Math.sin(a + da) * sp, vy: -m.y * 0.9 + Math.random(), vz: Math.cos(a + da) * sp, life: 0.75, size: 0.6, grow: 2.2, color: Math.random() < 0.5 ? 0xff6a10 : 0xffc040, drag: 1.2 });
      }
    } else if (charge && Math.random() < 0.5) {
      this.fx.glow({ x: m.x + (Math.random() - 0.5) * 0.3, y: m.y, z: m.z + (Math.random() - 0.5) * 0.3, vy: 0.8, life: 0.35, size: dragon ? 0.45 : 0.18, grow: -0.5, color: Math.random() < 0.5 ? 0xff7a20 : 0xffd060 });
    } else if (dragon && Math.random() < 0.08) {
      this.fx.puff({ x: m.x, y: m.y, z: m.z, vy: 0.6, life: 1.2, size: 0.4, grow: 0.8, color: 0x4a3a36, alpha: 0.35 });
    }
  }

  private releaseMob(v: MobView) {
    let pool = this.mobPool.get(v.info.k);
    if (!pool) this.mobPool.set(v.info.k, (pool = []));
    sleep(v.model.root, false);
    if (pool.length < 40) pool.push(v);
    else {
      // Пул полон — модель больше не нужна: освобождаем склейку и скелет
      v.model.dispose();
    }
  }

  /** Подсветить дом поселения (карточка под курсором). */
  highlightBuilding(b: BuildingId | null) {
    this.townStage?.highlight(b);
    const now = performance.now();
    // Подъезжаем ненадолго: курсор обычно так и лежит на какой-то карточке, а город хочется видеть целиком
    if (b && this.pick?.b !== b) this.pick = { b, from: now + 260, until: now + 3000 };
    else if (!b && this.pick) this.pick.until = Math.min(this.pick.until, now + 900);
  }

  /** Поселение: к какому дому подъехала камера (карточка под курсором или только что улучшенный дом). */
  private pick: { b: BuildingId; from: number; until: number } | null = null;
  private pickK = 0;
  private pickAt = new THREE.Vector3();

  /** Превращение своего героя: насколько камера спустилась к нему, с какой стороны смотрит и сколько секунд прошло. */
  private riteK = 0;
  private riteA = 0;
  private riteT = 99;
  /** Темнота вокруг, пока герой собирает силу. */
  private riteDark = 0;
  /** Звук превращения — его играет клиент. */
  onRite: ((e: 'gather' | 'burst', path: PathId, x: number, z: number, own: boolean) => void) | null = null;
  private startRite(v: HeroView, own: boolean) {
    v.model.riteBorn = false;
    const path = v.model.path;
    if (!path) return;
    const at = v.model.root.position;
    if (own) {
      this.riteT = 0;
      this.riteK = Math.max(this.riteK, 0.001);
      this.riteA = this.clearSide(at);
    }
    this.onRite?.('gather', path, at.x, at.z, own);
    riteFx(this.effects, v.model.cls, path, () => (v.model.root.parent ? v.model.root.position : null), own, () => this.onRite?.('burst', path, at.x, at.z, own));
  }
  /** Сторона, с которой героя не заслоняют деревья и камни (ближе к обычному виду — лучше). */
  private clearSide(at: THREE.Vector3): number {
    const world = (this.stage as { world?: { obstacles: Obstacle[] } } | null)?.world;
    // Крона шире ствола; низкое (костёр, пруд) не мешает
    const tall = (world?.obstacles ?? []).filter((o) => !o.low && o.r > 0 && Math.hypot(o.x - at.x, o.z - at.z) < 12).map((o) => ({ x: o.x - at.x, z: o.z - at.z, r: o.kind === 'tree' ? 2.3 * o.scale : o.r + 0.6 }));
    for (const v of this.heroes.values()) {
      const q = v.model.root.position;
      if (v.model.root.visible && q.distanceToSquared(at) > 0.3) tall.push({ x: q.x - at.x, z: q.z - at.z, r: 1.2 });
    }
    let best = 0;
    let least = Infinity;
    for (let i = 0; i <= 24; i++) {
      const a = Math.ceil(i / 2) * (i % 2 ? 0.26 : -0.26);
      let bad = Math.abs(a) * 0.22;
      // Камера за время превращения проходит дугу — смотрим её всю
      for (const [turn, k] of [[0.42, 0.7], [0.12, 1], [-0.15, 1]]) {
        const [dx, dz] = [Math.sin(a + turn), Math.cos(a + turn)];
        for (const o of tall) {
          const along = Math.max(0, Math.min(8.2, o.x * dx + o.z * dz));
          if (along > 0.4) bad += Math.max(0, o.r + 0.5 - Math.hypot(o.x - dx * along, o.z - dz * along)) * k;
        }
      }
      if (bad < least) [best, least] = [a, bad];
    }
    return best;
  }

  /** Звук ворот — его играет клиент (громкость по расстоянию до своего героя). */
  onGateSound: ((e: GateEvent, x: number, z: number, big: boolean) => void) | null = null;
  /** Ворота города пошли, сошлись или упала решётка: пыль из-под створок и звук. */
  private gateEvent = (e: GateEvent, x: number, z: number, lvl: number) => {
    if (e === 'open') this.effects.dust(x, z, 5);
    else this.effects.thud(x, z, e === 'grate' ? 0.9 : 0.6 + lvl * 0.12);
    this.onGateSound?.(e, x, z, lvl >= 3);
  };

  /** Кто ходит по открытому миру — для ворот городов. */
  private setWalkers(s: IslandStage) {
    const w = s.walkers;
    let n = 0;
    const add = (at: THREE.Vector3, hero: boolean) => {
      const q = (w[n++] ??= { at, hero });
      q.at = at;
      q.hero = hero;
    };
    for (const v of this.heroes.values()) if (v.info.al && v.model.root.visible) add(v.model.root.position, true);
    for (const v of this.mobs.values()) add(v.model.root.position, false);
    w.length = n;
  }

  /** Цель корней древа: где она сейчас, её радиус и рост. Погибла или ушла — null. */
  private preyOf(e: { id?: number; to?: string; r?: number }): () => Prey | null {
    const out: Prey = { x: 0, z: 0, r: e.r ?? 0.5, h: 1.5 };
    return () => {
      const m = e.id !== undefined ? this.mobs.get(e.id) : undefined, h = e.to ? this.heroes.get(e.to) : undefined;
      const p = m ? m.model.root.position : h?.info.al ? h.model.root.position : null;
      if (!p) return null;
      out.x = p.x;
      out.z = p.z;
      out.h = m ? m.model.height : 1.7;
      return out;
    };
  }

  heroPos(id: string): THREE.Vector3 | null {
    const v = this.heroes.get(id);
    return v ? v.model.root.position : null;
  }

  /** Визуальные реакции на игровые события. */
  /** Вид моба по номеру (и среди падающих) и способ удара героя — для звука. */
  mobKind(id: number): MobKind | undefined {
    return (this.mobs.get(id) ?? this.dying.find((d) => d.info.id === id))?.info.k;
  }
  heroHitKind(pid: string) {
    const m = this.heroes.get(pid)?.model;
    return hitKind(m?.cls, m?.weaponTpl ?? '');
  }

  heroWeapon(pid: string): string {
    return this.heroes.get(pid)?.model.weaponTpl ?? '';
  }

  /** Удары, которые клинок ещё не донёс до цели. */
  private pendingHits: { t: number; e: Extract<GameEvent, { e: 'dmg' }>; nth: number }[] = [];
  /** Задержка показа удара: обычная атака вблизи ждёт касания клинка. */
  hitDelay(e: Extract<GameEvent, { e: 'dmg' }>): number {
    const h = e.b && e.by ? this.heroes.get(e.by) : undefined;
    if (!h) return 0;
    const p = h.model.root.position;
    return Math.hypot(e.x - p.x, e.z - p.z) < 5 ? h.model.contactIn() : 0;
  }

  /** Удар по мобу: вспышка, отдача от бьющего, искры и крошка по оружию и телу, миг замирания у бойца. */
  private mobHit(e: Extract<GameEvent, { e: 'dmg' }>, nth: number) {
    const id = Number(e.id);
    // Добитый моб уже среди падающих — последний удар виден на нём
    const v = this.mobs.get(id) ?? this.dying.find((d) => d.info.id === id);
    if (!v) return;
    const kind = v.info.k;
    const hero = e.by ? this.heroes.get(e.by) : undefined;
    if (!hero) {
      // Горение и прочий урон без удара — только лёгкий пых
      v.model.tick();
      this.effects.blood(e.x, e.z, kind);
      return;
    }
    const at = hero.model.root.position;
    let [dx, dz] = [e.x - at.x, e.z - at.z];
    const d = Math.hypot(dx, dz);
    if (d > 0.01) [dx, dz] = [dx / d, dz / d];
    else [dx, dz] = [Math.sin(hero.rot), Math.cos(hero.rot)];
    const how = hitKind(hero.model.cls, hero.model.weaponTpl);
    v.model.strike(dx, dz, e.c, how === 'blunt');
    const r = MOBS[kind].radius;
    const p = v.model.root.position;
    // Великану бьют по груди и ногам — на высоте оружия, а не посередине роста
    const y = Math.min(v.model.height * 0.58, 1.35);
    this.effects.impact(p.x - dx * r * 0.75, y, p.z - dz * r * 0.75, dx, dz, how, BODY[kind], { crit: e.c, k: Math.min(1.7, 0.8 + r * 0.45), full: nth <= 5, near: !!e.b && d < 5, color: HERO_COLORS[hero.model.cls] });
    if (e.b && d < 4.5) hero.model.hitStop(e.c ? 0.09 : 0.05);
    if (e.by === this.myId && (e.b || e.c)) this.shake(e.c ? 0.16 : how === 'blunt' ? 0.14 : 0.05);
  }

  onEvents(events: GameEvent[]) {
    let hits = 0;
    for (const e of events) {
      switch (e.e) {
        case 'cast': {
          const h = this.heroes.get(e.pid);
          if (!h) break;
          h.model.playCast(e.s);
          if (e.pid !== this.myId || !this.pred) h.rot = e.r;
          const hp = h.model.root.position;
          this.effects.cast(h.model.cls, e.s, hp.x, hp.z, e.r);
          break;
        }
        case 'fx': {
          const hv = e.pid ? this.heroes.get(e.pid) : null;
          switch (e.k) {
            case 'slash':
              this.effects.slash(e.x, e.z, e.rot ?? 0, hv?.model.weaponTpl === 'axe' ? 0xffd0a0 : 0xffffff);
              break;
            case 'charge':
              this.effects.charge(e.x, e.z, e.rot ?? 0);
              break;
            case 'whirl':
              if (hv) {
                hv.whirlT = 2;
                this.effects.whirl(() => (hv.info.st.includes('w') && hv.model.root.parent ? hv.model.root.position : null));
              }
              break;
            case 'warcry':
              this.effects.warcry(e.x, e.z, e.r ?? 9);
              if (this.arenaStage) this.arenaStage.excitement = 1;
              break;
            case 'nova':
              this.effects.nova(e.x, e.z, e.r ?? 5);
              break;
            case 'explode':
              this.effects.explosion(e.x, e.z, e.r ?? 2.8);
              break;
            case 'meteor':
              this.effects.meteor(e.x, e.z, e.r ?? 3.5);
              break;
            case 'slam':
              this.effects.slam(e.x, e.z, e.r ?? 4.5);
              break;
            case 'gatefall':
            case 'collapse':
              // Ворота разбиты, башня или требушет рушатся: летят доски и камни, клубится пыль (удар о землю —
              // когда модель упадёт, см. impact)
              this.effects.debris(e.x, e.z, e.k === 'gatefall' ? { kind: 'wood', n: 22, h: 2.4, spread: 4, up: 4 } : { kind: 'stone', n: 26, h: 4.5, spread: 3.5, up: 3 });
              if (e.k === 'collapse') this.effects.debris(e.x, e.z, { kind: 'wood', n: 8, h: 4, spread: 3, up: 3 });
              this.effects.dust(e.x, e.z, e.k === 'gatefall' ? 18 : 14);
              this.effects.rattle(0.35, e.x, e.z);
              break;
            case 'lance':
              // Рыцарь с разгона: удар копытами и клинком — пыль и короткая волна
              this.effects.dust(e.x, e.z, 8);
              this.effects.ring(e.x, e.z, 1.8, 0xfff0c0, 0.3, 0.08, 0.3, 0.6);
              break;
            case 'roll':
              this.effects.roll(e.x, e.z, e.rot ?? 0);
              break;
            case 'twin':
              this.effects.twin(e.x, e.z, e.rot ?? 0);
              break;
            case 'shadow':
              this.effects.shadowDash(e.x, e.z, e.rot ?? 0);
              break;
            case 'demon':
              this.effects.demon(e.x, e.z, e.r ?? 3);
              if (this.arenaStage) this.arenaStage.excitement = 1;
              break;
            case 'hwind':
              this.effects.hammerLane(e.x, e.z, e.rot ?? 0, e.r ?? 10, 0.9);
              break;
            case 'hthrow':
              this.effects.hammerThrow(e.x, e.z, e.rot ?? 0);
              break;
            case 'hturn':
              this.effects.hammerTurn(e.x, e.z);
              break;
            case 'hcatch': {
              const mv = e.id !== undefined ? this.mobs.get(e.id) : undefined;
              const hp = mv ? mv.model.handWorld(new THREE.Vector3()) : new THREE.Vector3(e.x, 3, e.z);
              this.effects.hammerCatch(hp.x, hp.y, hp.z);
              break;
            }
            case 'rend':
              this.effects.rend(e.x, e.z, e.rot ?? 0);
              break;
            case 'pounce':
              this.effects.pounce(e.x, e.z);
              break;
            case 'pland':
              this.effects.pounceLand(e.x, e.z, e.r ?? 2.6);
              break;
            case 'howl':
              this.effects.howl(e.x, e.z, e.r ?? 6);
              break;
            case 'beast':
              this.effects.beast(e.x, e.z);
              if (this.arenaStage) this.arenaStage.excitement = 1;
              break;
            case 'blast':
              this.effects.muzzle(e.x, e.z, e.rot ?? 0);
              break;
            case 'quake':
              this.effects.quake(e.x, e.z, e.r ?? 5);
              break;
            case 'tpulse':
              this.effects.totemPulse(e.x, e.z, e.r ?? 5.5);
              if (e.id !== undefined) this.minions.get(e.id)?.model.playAttack();
              break;
            case 'gslam':
              this.effects.golemSlam(e.x, e.z, e.r ?? 2.2);
              break;
            case 'spawn':
              this.effects.spawn(e.x, e.z);
              break;
            case 'bossspawn':
              this.effects.spawn(e.x, e.z, true);
              break;
            case 'dlob': {
              // Шар летит из пасти дракона к отметке на земле
              const mv = e.id !== undefined ? this.mobs.get(e.id) : undefined;
              const from = mv?.model.mouthWorld(new THREE.Vector3()) ?? new THREE.Vector3(e.x, 6, e.z - 6);
              this.effects.dragonLob(from, e.x, e.z, 1.15);
              break;
            }
            case 'droar':
              this.effects.dragonRoar(e.x, e.z);
              break;
            default: {
              const mv = e.id !== undefined ? this.mobs.get(e.id) : undefined;
              const pid = e.pid;
              const y = mv ? mv.model.height * (e.k === 'webshot' ? 0.45 : 0.8) : undefined;
              if (e.k === 'massacre' && pid) this.heroes.get(pid)?.model.playCast(0);
              const prey = e.k !== 'lash' && e.k !== 'rootgrip' ? undefined : this.preyOf(e);
              const show = () => powerFx(this.effects, e, { y, prey, follow: () => (pid && this.heroes.get(pid)?.info.al && this.heroes.get(pid)!.model.root.parent ? this.heroes.get(pid)!.model.root.position : null) });
              const me = (e.k === 'purse' || e.k === 'stab') && pid ? this.heroes.get(pid)?.model : undefined;
              if (me) {
                // Мах мошны и укол Тени видны в миг касания, как и сам удар
                if (e.k === 'purse') me.finisher(!!e.r);
                this.effects.later(Math.max(0, me.contactIn() - 0.1), show);
              } else show();
              if (this.arenaStage && /^(judge|bloodstorm|phoenix|dawnshot|riftend|wildhunt|grove|bloodmark|barrage|volcano|goldrush|fair|midnight|catland)$/.test(e.k)) this.arenaStage.excitement = 1;
            }
          }
          break;
        }
        case 'combo':
          comboFx(this.effects, e.k, e.x, e.z);
          break;
        case 'raise': {
          const p = this.heroPos(e.pid);
          if (p) {
            this.effects.respawn(p.x, p.z);
            this.effects.ring(p.x, p.z, 3, 0xffd870, 0.7);
          }
          this.heroes.get(e.by)?.model.cheer();
          break;
        }
        case 'matk':
          this.mobs.get(e.id)?.model.playAttack();
          break;
        case 'natk': {
          const mv = this.minions.get(e.id);
          mv?.model.playAttack();
          if (mv?.info.k === 'turret') this.effects.muzzle(mv.model.root.position.x, mv.model.root.position.z, mv.model.root.rotation.y, false);
          break;
        }
        case 'summon':
          if (e.k === 'turret') this.effects.turretUp(e.x, e.z);
          else if (e.k === 'chest') this.effects.chestDown(e.x, e.z);
          else if (e.k === 'double') this.effects.doubleUp(e.x, e.z);
          else this.effects.summon(e.x, e.z, e.k !== 'wolf');
          break;
        case 'ndie':
          this.effects.unsummon(e.x, e.z);
          break;
        case 'hit':
          this.effects.hit(e.x, e.z, e.k);
          break;
        case 'dmg':
          if (e.tp === 'p') {
            this.heroes.get(String(e.id))?.model.pop();
            this.effects.blood(e.x, e.z, 'hero');
          } else if (e.tp === 'n') {
            this.minions.get(Number(e.id))?.model.pop();
          } else {
            const wait = this.hitDelay(e);
            if (wait > 0.016) this.pendingHits.push({ t: wait, e, nth: ++hits });
            else this.mobHit(e, ++hits);
          }
          break;
        case 'dodge':
          this.heroes.get(e.id)?.model.sidestep();
          break;
        case 'mdie': {
          this.effects.death(e.x, e.z, e.k);
          const killer = e.by;
          const n = e.k === 'dragon' ? 40 : MOBS[e.k].boss ? 14 : e.k === 'orc' ? 5 : e.k === 'spiderling' || e.k === 'egg' ? 1 : 3;
          if (killer) this.effects.coins(e.x, e.z, n, () => this.heroPos(killer));
          break;
        }
        case 'respawn': {
          const p = this.heroPos(e.pid);
          if (p) this.effects.respawn(p.x, p.z);
          break;
        }
        case 'pdie': {
          const p = this.heroPos(e.pid);
          if (p) this.fx.burst(p.x, 1, p.z, { n: 20, speed: 2, up: 3, life: 1, size: 0.3, colors: [0xffffff, 0xd8d0c8], alpha: 0.7 }, false);
          if (this.arenaStage && this.phase.startsWith('duel')) this.arenaStage.excitement = 1.5;
          break;
        }
        case 'buy': {
          const h = this.heroes.get(e.pid);
          if (h) {
            h.model.cheer();
            const p = h.model.root.position;
            const col = { common: 0xc9d3da, rare: 0x47a8ff, epic: 0xbe6bff, legendary: 0xffb321, relic: 0xff3b3b }[e.rarity] ?? 0xffffff;
            this.effects.sparkle(p.x, 1.2, p.z, col);
          }
          break;
        }
        case 'duel':
          if (this.arenaStage) this.arenaStage.excitement = 2;
          break;
        case 'upgrade': {
          // Свой герой радуется стройке; сам дом «подпрыгивает» в TownStage.setTown
          if (e.pid === this.myId) this.heroes.get(e.pid)?.model.cheer();
          break;
        }
      }
    }
  }

  setAim(a: AimState | null) {
    this.aim = a;
  }

  shake(v: number) {
    this.effects.shake = Math.max(this.effects.shake, v);
  }

  worldToScreen(x: number, y: number, z: number, out: { x: number; y: number; vis: boolean }) {
    const v = this.tmpP.set(x, y, z).project(this.camera);
    out.x = (v.x * 0.5 + 0.5) * this.viewW;
    out.y = (-v.y * 0.5 + 0.5) * this.viewH;
    out.vis = v.z < 1 && v.z > -1;
    return out;
  }

  private tmpP = new THREE.Vector3();

  /** Перевод точки экрана в точку на земле (для мыши). */
  screenToGround(sx: number, sy: number): THREE.Vector3 | null {
    const ndc = new THREE.Vector2((sx / this.viewW) * 2 - 1, -(sy / this.viewH) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const p = new THREE.Vector3();
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p);
  }

  // ----------------------------------------------------------------- кадр

  /**
   * Динамическое разрешение под частоту экрана. Цель — частота дисплея (60/90/120/144/240 Гц, определяется
   * по самым коротким интервалам кадров). Не успеваем за дисплеем — понемногу снижаем разрешение (не ниже 0,8:
   * чёткость важнее лишних кадров), а ниже ~55 FPS — решительно, до 0,5. Если снижение не ускорило кадр
   * (упор в процессор, а не в видеокарту), разрешение возвращается и попытки на время прекращаются.
   */
  resScale = 1;
  private perf = { last: 0, ema: 16, t: 0, vs: 0, vt: 0, win: [Infinity, Infinity], mins: [] as number[], refresh: 16.7, every: 1, good: 0, tryT: 0, tryEma: 0, lockUntil: 0, raised: -1e9, hold: 0, wait: 5000 };

  /** Не менять разрешение под FPS (съёмка скриншотов). */
  lockRes = false;

  /** Оценка частоты экрана, Гц (для отладки и проверки). */
  get displayHz() {
    return Math.round(1000 / this.perf.refresh);
  }

  /** Обновление экрана (каждый requestAnimationFrame, даже если кадр не рисуем) — по ним узнаём частоту дисплея. */
  private vsync(now: number) {
    const p = this.perf;
    const real = p.vs ? now - p.vs : 16;
    p.vs = now;
    if (real > 250 || real < 1) return; // вкладка была в фоне
    // Два самых коротких интервала за секунду (второй — защита от одиночного выброса)
    if (real < p.win[0]) p.win = [real, p.win[0]];
    else if (real < p.win[1]) p.win[1] = real;
    p.vt += real;
    if (p.vt < 1000) return;
    p.vt = 0;
    // Частота экрана — по самым быстрым кадрам за последние 30 с: когда игра не успевает за экраном
    // 120 Гц, кадр длится ровно два периода, и настоящий период виден только в лёгкие моменты (меню, лобби)
    p.mins.push(Math.min(33.4, Math.max(1000 / 360, p.win[1])));
    if (p.mins.length > 30) p.mins.shift();
    p.win = [Infinity, Infinity];
    p.refresh = Math.min(16.7, ...p.mins);
  }

  /**
   * Рисовать ли этот кадр. В бою — каждый кадр экрана. В спокойных экранах (меню, лобби, таверна, поселение), где
   * герои почти стоят, и при включённой экономии заряда экран 120–240 Гц обновляем через раз и реже, но не реже
   * 60 раз в секунду: глазу разницы нет, а телефон греется вдвое меньше.
   */
  due(now: number, calm: boolean): boolean {
    const p = this.perf;
    this.vsync(now);
    p.every = calm ? Math.max(1, Math.floor(1000 / p.refresh / 60 + 0.15)) : 1;
    return p.every === 1 || !p.last || now - p.last >= (p.every - 0.5) * p.refresh;
  }

  /** Сцена-витрина: таверна или поселение. */
  private get showcase(): boolean {
    return this.mode === 'game' && (this.phase === 'tavern' || this.phase === 'town' || this.phase === 'siege_prep' || this.phase === 'siege_shop');
  }
  private wasShow = false;
  /** Разрешение витрины: снижается только при настоящих тормозах (меньше ~28 кадров в секунду) и не ниже ×0,7. */
  private showScale = 1;
  private showSlow = 0;

  adaptResolution(now: number) {
    const p = this.perf;
    if (this.showcase !== this.wasShow) {
      // Вошли или вышли: у боя и витрины разрешение своё, прежние замеры не годятся
      p.ema = 16;
      p.t = p.good = p.tryT = this.showSlow = 0;
      this.resize();
    }
    if (this.lockRes) {
      p.last = now;
      return;
    }
    const real = p.last ? now - p.last : 16;
    p.last = now;
    if (real > 250) return; // вкладка была в фоне
    p.ema = p.ema * 0.9 + real * 0.1;
    p.t += real;
    if (p.t < 1000) return;
    p.t = 0;
    if (this.wasShow) {
      // Пока сцена входит в кадр, кадры длинные из-за сборки — ждём три медленные секунды подряд
      this.showSlow = p.ema > 36 ? this.showSlow + 1 : 0;
      if (this.showSlow >= 3 && this.showScale > 0.7) {
        this.showSlow = 0;
        this.showScale = Math.max(0.7, this.showScale - 0.15);
        this.resize();
      }
      return;
    }
    const target = p.refresh * p.every;
    const prev = this.resScale;
    // Подняли разрешение и сразу перестали успевать — значит, прежнее и было верным: следующую попытку откладываем, каждый раз
    // дольше. Иначе картинка раз в несколько секунд перестраивалась бы туда-обратно, и бег подёргивался
    if (p.ema > Math.min(18.5, target * 1.2) && now - p.raised < 6000) {
      p.wait = Math.min(300000, p.wait * 3);
      p.hold = now + p.wait;
      p.raised = -1e9;
    }
    if (p.ema > 18.5) {
      // Меньше ~55 FPS — снижаем решительно
      this.resScale = Math.max(0.5, this.resScale - 0.15);
      p.good = 0;
    } else if (p.ema > target * 1.2 && this.resScale > 0.8 && now > p.lockUntil) {
      // Не успеваем за частотой экрана — снижаем понемногу и проверяем, помогло ли
      this.resScale = Math.max(0.8, this.resScale - 0.08);
      if (!p.tryT) {
        p.tryT = now;
        p.tryEma = p.ema;
      }
      p.good = 0;
    } else if (p.ema < target * 1.06 && this.resScale < 1 && now > p.hold) {
      // Есть запас: повышаем после трёх спокойных секунд подряд
      if (++p.good >= 3) {
        this.resScale = Math.min(1, this.resScale + 0.05);
        p.raised = now;
        p.good = 0;
      }
    } else p.good = 0;
    if (p.tryT && now - p.tryT > 2500) {
      if (p.ema > p.tryEma * 0.93 && p.ema <= 18.5) {
        // Разрешение не влияет на скорость — упор в процессор: возвращаем чёткость, не пытаемся 20 с
        this.resScale = 1;
        p.lockUntil = now + 20000;
      }
      p.tryT = 0;
    }
    if (prev !== this.resScale) this.resize();
  }

  /** Поставить своего героя: при смене источника (предсказание ↔ снимки) он не прыгает, а плавно сходится. */
  private placeMe(root: THREE.Object3D, x: number, z: number, pred: boolean, dt: number) {
    const s = this.slip;
    if (pred !== s.pred) {
      s.pred = pred;
      s.x = root.position.x - x;
      s.z = root.position.z - z;
      if (Math.hypot(s.x, s.z) > 3) s.x = s.z = 0;
    }
    const f = Math.exp(-dt * 11);
    s.x *= f;
    s.z *= f;
    root.position.set(x + s.x, 0, z + s.z);
  }

  /** t — время кадра от requestAnimationFrame (ровное, без дрожания); для частоты кадров нужно оно. */
  frame(dt: number, t = performance.now()) {
    const now = performance.now();
    this.stale = false;
    this.adaptResolution(t);
    TIME.value += dt;
    for (let i = this.pendingHits.length - 1; i >= 0; i--) {
      const h = this.pendingHits[i];
      h.t -= dt;
      if (h.t > 0) continue;
      this.pendingHits.splice(i, 1);
      this.mobHit(h.e, h.nth);
    }
    this.clock.frame(t, dt <= 0);
    const tick = this.clock.now;
    const inTown = this.mode === 'game' && (this.phase === 'town' || this.phase === 'siege_prep') && !!this.townStage;
    const atStall = this.mode === 'game' && this.phase === 'siege_shop' && !!this.siegeStage;
    const inTavern = (this.mode === 'game' && this.phase === 'tavern') || inTown || atStall;
    if (inTown) this.townT += dt;

    if (this.mode === 'menu') {
      this.menuT += dt;
      for (const m of this.menuHeroes) m.model.update(dt, { speed: 0, dead: false, stun: false, frozen: false, whirl: false, dash: false, invuln: false, buff: false });
    }

    // Герои (в таверне свой герой — в центре)
    let slotN = 0;
    for (const [id, v] of this.heroes) {
      const p = v.info;
      const root = v.model.root;
      const isMe = id === this.myId;
      const was = v.rot;
      let speed = 0;
      if (inTown) {
        // Поселение: свой герой стоит на площади у знамени и смотрит на свои дома
        root.position.copy(this.townStage!.heroSpot);
        v.rot = isMe ? Math.PI + Math.sin((now / 1000) * 0.35) * 0.5 : 0;
        speed = 0;
      } else if (atStall) {
        // У лавки торговца: свой герой перед прилавком (третьему игроку видны оба участника осады)
        const at = isMe || p.st.includes('x') ? 0 : slotN++;
        root.position.copy(this.siegeStage!.shopSpots[Math.min(1, at)]);
        v.rot = STALL_YAW + Math.sin((now / 1000) * 0.45 + at * 2) * 0.35;
        speed = 0;
      } else if (inTavern) {
        const ts = (this.tavernStage as TavernStage).slots[isMe ? 1 : slotN++ === 0 ? 0 : 2];
        root.position.copy(ts);
        // Медленно поворачивается, показывая экипировку с разных сторон
        v.rot = isMe ? Math.sin((now / 1000) * 0.45) * 0.4 : 0;
        speed = 0;
      } else if (isMe && this.pred && p.al) {
        this.placeMe(root, this.pred.x, this.pred.z, true, dt);
        v.rot = lerpAngle(v.rot, this.pred.rot, 1 - Math.exp(-dt * 18));
        speed = this.pred.moving;
      } else {
        v.track.sample(tick);
        if (isMe) this.placeMe(root, v.track.x, v.track.z, false, dt);
        else root.position.set(v.track.x, 0, v.track.z);
        v.rot = lerpAngle(v.rot, v.trot, 1 - Math.exp(-dt * 14));
        speed = v.track.v < 0.3 ? 0 : v.track.v / Math.max(1, p.stats?.speed ?? 5.5);
      }
      if (v.model.riteBorn) this.startRite(v, isMe);
      // Выбор пути: герой оборачивается к камере
      if (this.phase === 'perk' && (isMe ? this.riteK > 0 : v.model.riteT < 9)) v.rot = lerpAngle(was, this.riteA, 1 - Math.exp(-dt * 6));
      root.rotation.y = v.rot;
      v.bar.group.rotation.y = -v.rot;
      // В таверне боевые состояния не показываем, даже если снимок запоздал
      const fst = inTavern ? '' : p.st;
      v.whirlT = fst.includes('w') ? Math.max(v.whirlT, 0.1) : 0;
      v.model.update(dt, {
        speed,
        dead: !p.al,
        stun: fst.includes('s'),
        frozen: fst.includes('f'),
        whirl: fst.includes('w'),
        dash: fst.includes('d'),
        invuln: fst.includes('i'),
        buff: fst.includes('c') || fst.includes('r'),
        demon: fst.includes('m'),
        beast: fst.includes('v'),
      });
      // Тень: в дыму — прозрачный силуэт (сопернику не видна вовсе, лишь след темноты), в шаге сквозь тень — чернила
      if (p.c === 'umbra') {
        const gone = fst.includes('n') && p.al;
        const foe = gone && v.enemy;
        v.model.setVeil(gone ? 'veil' : fst.includes('d') ? 'ink' : null);
        if (gone !== v.gone) {
          v.gone = gone;
          if (foe || !gone) v.model.root.visible = !foe;
        }
        if (foe && Math.random() < dt * 5) this.fx.puff({ x: root.position.x + (Math.random() - 0.5) * 0.4, y: 0.12, z: root.position.z + (Math.random() - 0.5) * 0.4, vy: 0.35, life: 0.55, size: 0.24, grow: 0.3, color: 0x2b2d4c, alpha: 0.35 });
      }
      if (v.model.impact) {
        if (root.visible) this.effects.thud(root.position.x, root.position.z, 1);
        v.model.impact = 0;
      }
      // Пыль из-под ног на бегу (на высоком качестве и выше)
      if (v.model.step) {
        if (root.visible && DETAIL.level >= 2) {
          const yaw = root.rotation.y;
          const sx = v.model.step * 0.13;
          this.effects.footDust(root.position.x + Math.cos(yaw) * sx - Math.sin(yaw) * 0.1, root.position.z - Math.sin(yaw) * sx - Math.cos(yaw) * 0.1);
        }
        v.model.step = 0;
      }
      // Искры с кончика редкого и магического оружия
      if (v.model.weaponSparkle > 0 && root.visible && p.al && Math.random() < dt * 2.2 * v.model.weaponSparkle) {
        const tp = v.model.weaponTip(this.tmpV);
        if (tp) this.fx.glow({ x: tp.x + (Math.random() - 0.5) * 0.2, y: tp.y, z: tp.z + (Math.random() - 0.5) * 0.2, vy: 0.6, life: 0.6, size: 0.13, grow: -0.15, color: v.model.weaponSparkleColor });
      }
      if (root.visible && p.al && !inTavern) v.model.emitPath(this.fx, dt);
      v.bar.update(dt);
      if (p.st.includes('h') && Math.random() < dt * 20) this.fx.glow({ x: root.position.x, y: 0.3 + Math.random(), z: root.position.z, vy: 1.5, life: 0.4, size: 0.15, color: 0x7aff9a });
      if (p.st.includes('l') && Math.random() < dt * 12) this.fx.glow({ x: root.position.x + (Math.random() - 0.5), y: 0.2, z: root.position.z + (Math.random() - 0.5), vy: 0.5, life: 0.5, size: 0.15, color: 0x7ac8ff });
      if (fst && root.visible) {
        this.effects.aura(v.model.cls, fst, root.position.x, root.position.z, dt);
        powerAura(this.effects, fst, root.position.x, root.position.z, dt);
      }
    }
    // Мобы
    for (const v of this.mobs.values()) {
      const root = v.model.root;
      v.track.sample(tick);
      root.position.set(v.track.x, 0, v.track.z);
      v.rot = lerpAngle(v.rot, v.trot, 1 - Math.exp(-dt * 10));
      root.rotation.y = v.rot;
      // Стая за краем кадра (открытый мир, дальний угол острова): модель спит, пока камера далеко
      const far = !MOBS[v.info.k].boss && Math.hypot(root.position.x - this.camLook.x, root.position.z - this.camLook.z) > 44;
      sleep(root, far);
      if (far) continue;
      v.bar.group.rotation.y = -v.rot;
      const st = v.info.st;
      const moving = v.track.v > 0.4;
      v.model.update(dt, {
        moving,
        windup: st.includes('w'),
        throwWind: st.includes('t'),
        hammerOut: st.includes('h'),
        stun: st.includes('s'),
        frozen: st.includes('f'),
        burn: st.includes('b'),
        slow: st.includes('l'),
        spawning: st.includes('p'),
        skill: /[BLSR]/.exec(st)?.[0] ?? '',
        act: v.info.a ?? '',
        down: st.includes('k'),
      });
      v.bar.update(dt);
      // Босс под потолком или в прыжке: полоса над пустым местом только мешает
      if (v.model.lift > 2.5) v.bar.group.visible = false;
      if (/[eovz]/.test(st)) mobAura(this.effects, st, root.position.x, root.position.z, MOBS[v.info.k].radius, v.model.height, dt);
      if (v.info.k === 'dragon' || v.info.k === 'spitter') this.mouthFire(v, st);
      if (st.includes('b') && Math.random() < dt * 25) this.fx.glow({ x: root.position.x + (Math.random() - 0.5) * 0.6, y: 0.4 + Math.random() * v.model.height * 0.6, z: root.position.z + (Math.random() - 0.5) * 0.6, vy: 1.5, life: 0.5, size: 0.3, grow: -0.4, color: 0xff7020 });
      if (st.includes('l') && Math.random() < dt * 8) this.fx.glow({ x: root.position.x, y: 0.2, z: root.position.z, vy: 0.4, life: 0.5, size: 0.15, color: 0x7ac8ff });
      if (MOBS[v.info.k].boss && moving && Math.random() < dt * 6) this.effects.dust(root.position.x, root.position.z, 2);
    }
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const v = this.dying[i];
      v.model.update(dt, { moving: false, windup: false, stun: false, frozen: false, burn: false, slow: false, spawning: false });
      if (v.model.impact) {
        this.effects.thud(v.model.root.position.x, v.model.root.position.z, v.model.impact);
        v.model.impact = 0;
      }
      if (v.model.dying > v.model.deathTime) {
        v.model.root.removeFromParent();
        this.dying.splice(i, 1);
        this.releaseMob(v);
      }
    }
    // Помощники
    for (const v of this.minions.values()) {
      const root = v.model.root;
      v.track.sample(tick);
      root.position.set(v.track.x, 0, v.track.z);
      v.rot = lerpAngle(v.rot, v.trot, 1 - Math.exp(-dt * 12));
      if (v.model instanceof UnitModel && v.model.fixed) {
        // Сооружение стоит на месте — целится только стрелок или рычаг
        root.rotation.y = 0;
        v.model.aim(v.rot);
        v.bar.group.rotation.y = 0;
      } else {
        root.rotation.y = v.rot;
        v.bar.group.rotation.y = -v.rot;
      }
      const moving = v.track.v > 0.4;
      v.model.update(dt, moving, moving ? v.track.v : 0);
      v.bar.update(dt);
      if (v.info.k === 'wolf' && Math.random() < dt * 6) this.fx.glow({ x: root.position.x + (Math.random() - 0.5) * 0.5, y: 0.4 + Math.random() * 0.5, z: root.position.z + (Math.random() - 0.5) * 0.5, vy: 0.8, life: 0.6, size: 0.14, color: 0x6ff0ff });
      if (v.info.k === 'totem' && Math.random() < dt * 5) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.random() * 5;
        this.fx.glow({ x: root.position.x + Math.cos(a) * d, y: 0.15, z: root.position.z + Math.sin(a) * d, vy: 1.4, life: 0.8, size: 0.16, color: 0x7aff9a });
      }
    }
    for (let i = this.fading.length - 1; i >= 0; i--) {
      const v = this.fading[i];
      v.model.update(dt, false);
      if (v.model instanceof UnitModel && v.model.impact) {
        // Тело или сооружение ударилось о землю
        const r = v.model.root.position;
        this.effects.thud(r.x, r.z, v.model.impact);
        if (v.model.kind === 'tower') this.effects.debris(r.x, r.z, { kind: 'stone', n: 30, h: 2, spread: 4.5, up: 2.5 });
        v.model.impact = 0;
      }
      if (v.model.dying > (v.model instanceof UnitModel ? v.model.deathTime : 0.45)) {
        v.model.dispose();
        this.fading.splice(i, 1);
      }
    }
    for (const p of this.projs.values()) p.update(dt, t, this.fx);
    this.updateTethers();
    for (const z of this.zones.values()) z.update(dt, this.fx);
    for (let i = this.fadingZones.length - 1; i >= 0; i--) {
      const z = this.fadingZones[i];
      if (z.leave(dt, this.fx)) continue;
      z.obj.removeFromParent();
      releaseBaked(z.obj);
      z.dispose();
      this.fadingZones.splice(i, 1);
    }
    this.updateRevives(dt);

    if (this.stage === this.openStage && this.openStage) this.setWalkers(this.openStage);
    this.stage.update(dt, this.fx);
    this.fx.update(dt);
    this.effects.update(dt);
    this.updateAim();
    this.updateCamera(dt);

    this.refillSpare(dt);
    this.finishModels();
    this.frameN++;

    // Вспышка экспозиции от тяжёлых ударов
    this.renderer.toneMappingExposure = 0.95 * (1 + this.effects.exposure) * (1 - 0.42 * this.riteDark);
    if (this.quality === 'ultra') {
      this.followSun(this.stage.sun);
      this.casterT -= dt;
      if (this.casterT <= 0) {
        // Новые модели (мобы, смена снаряжения) тоже отбрасывают тени
        this.casterT = 0.5;
        this.applyCasters(true);
      }
      this.renderer.shadowMap.needsUpdate = true;
      this.stage.shadowsDirty = false;
      this.renderUltra();
      return;
    }
    // Большая карта: статичная карта теней покрывает лишь окрестность — переносим её вслед за камерой
    if (this.stage instanceof IslandStage && this.stage.open && this.renderer.shadowMap.enabled) this.followCoarse(this.stage.sun);
    if (this.stage.shadowsDirty && this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
      this.stage.shadowsDirty = false;
    }
    this.renderer.render(this.stage.scene, this.camera);
  }

  /** Свечение ярких мест (огонь, лава, магия) и сглаживание MSAA в постобработке. */
  private ensureComposer() {
    if (!this.composer) {
      const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, rt);
      this.renderPass = new RenderPass(this.stage.scene, this.camera);
      // Порог выше 1: светятся только по-настоящему яркие места, а не небо и трава
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.32, 0.38, 1.6);
      this.composer.addPass(this.renderPass);
      this.ao = new SceneAO(this.stage.scene, this.camera, size.x, size.y);
      this.composer.addPass(this.ao);
      this.composer.addPass(this.bloom);
      this.tilt = [tiltShiftPass('h'), tiltShiftPass('v')];
      for (const t of this.tilt) this.composer.addPass(t);
      this.composer.addPass(new OutputPass());
      this.resize();
    }
  }

  private renderUltra() {
    this.ensureComposer();
    this.renderPass!.scene = this.stage.scene;
    this.renderPass!.camera = this.camera;
    this.ao!.scene = this.stage.scene;
    this.ao!.camera = this.camera;
    // В меню камера близко к героям — размытие краёв слабее; таверну и поселение разглядывают — там его нет
    for (const t of this.tilt) {
      t.uniforms.amount.value = this.mode === 'menu' ? 0.5 : 1.1;
      t.enabled = !this.showcase;
    }
    this.composer!.render();
  }

  /**
   * Тени в ультра: камера теней солнца едет за точкой, куда смотрит камера, и охватывает
   * только видимую область — карта получается чёткой, а герои и мобы отбрасывают тени.
   */
  private followSun(sun: THREE.DirectionalLight | null) {
    if (!sun) return;
    let home = this.sunHome.get(sun);
    if (!home) {
      const cam = sun.shadow.camera;
      home = { pos: sun.position.clone(), target: sun.target.position.clone(), extent: cam.right, size: sun.shadow.mapSize.x, intensity: sun.intensity };
      this.sunHome.set(sun, home);
    }
    // Контраст света и тени: рассеянный свет неба слабее, солнце чуть ярче — тени читаются
    sun.intensity = home.intensity * 1.15;
    this.stage.scene.environmentIntensity = 0.62;
    const extent = this.flight && this.stage === this.flight.stage ? 40 : this.mode === 'menu' ? Math.min(home.extent, 18) : Math.min(home.extent, 24);
    const size = 4096;
    const cam = sun.shadow.camera;
    if (cam.right !== extent || sun.shadow.mapSize.x !== size) {
      cam.left = cam.bottom = -extent;
      cam.right = cam.top = extent;
      cam.updateProjectionMatrix();
      sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.normalBias = 0.02;
    }
    const at = this.camLook;
    const dir = home.pos.clone().sub(home.target);
    // Шаг сетки теневой карты: без него тени «дрожат» при движении камеры
    const texel = (extent * 2) / size;
    const tx = Math.round(at.x / texel) * texel;
    const tz = Math.round(at.z / texel) * texel;
    sun.target.position.set(tx, 0, tz);
    sun.position.set(tx + dir.x, dir.y, tz + dir.z);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
  }

  /** Тени открытого мира в «высоком» качестве: перерисовываются, когда камера ушла далеко от прошлой точки. */
  private followCoarse(sun: THREE.DirectionalLight) {
    const at = this.camLook;
    const tgt = sun.target.position;
    if (Math.hypot(at.x - tgt.x, at.z - tgt.z) < 14 && !this.stage.shadowsDirty) return;
    let home = this.sunHome.get(sun);
    if (!home) {
      home = { pos: sun.position.clone(), target: tgt.clone(), extent: sun.shadow.camera.right, size: sun.shadow.mapSize.x, intensity: sun.intensity };
      this.sunHome.set(sun, home);
    }
    const dir = home.pos.clone().sub(home.target);
    tgt.set(at.x, 0, at.z);
    sun.position.set(at.x + dir.x, dir.y, at.z + dir.z);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
    this.stage.shadowsDirty = true;
  }

  private restoreSun(sun: THREE.DirectionalLight | null) {
    const home = sun && this.sunHome.get(sun);
    if (!sun || !home) return;
    const cam = sun.shadow.camera;
    cam.left = cam.bottom = -home.extent;
    cam.right = cam.top = home.extent;
    cam.updateProjectionMatrix();
    sun.shadow.mapSize.set(home.size, home.size);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    sun.shadow.normalBias = 0.03;
    sun.intensity = home.intensity;
    this.stage.scene.environmentIntensity = 1;
    sun.position.copy(home.pos);
    sun.target.position.copy(home.target);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
  }

  /** Герои, мобы и помощники отбрасывают настоящие тени; круглая тень под ногами — лишь лёгкий контакт. */
  private applyCasters(on: boolean) {
    const mark = (root: THREE.Object3D) =>
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (m.name === 'blob') {
          (m.material as THREE.MeshBasicMaterial).opacity = on ? 0.45 : 1;
          return;
        }
        const mat = m.material as THREE.Material;
        if (m.name === 'outline' || !mat || mat.transparent || (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) return;
        m.castShadow = on;
      });
    for (const v of this.heroes.values()) mark(v.model.root);
    for (const v of this.mobs.values()) mark(v.model.root);
    for (const m of this.menuHeroes) mark(m.model.root);
    if (this.flight) for (const o of this.flight.actors) mark(o);
    for (const v of this.minions.values()) mark(v.model.root);
  }

  private updateAim() {
    const a = this.aim;
    const me = this.heroes.get(this.myId);
    if (!a || !a.active || !me) {
      this.aimGroup.visible = false;
      return;
    }
    this.aimGroup.visible = true;
    const p = me.model.root.position;
    this.aimGroup.position.set(p.x, 0.1, p.z);
    for (const m of [this.aimArrow, this.aimCircle, this.aimRange]) (m.material as THREE.MeshBasicMaterial).color.setHex(a.color);
    this.aimTwin.visible = a.aim === 'point' && !!a.twin;
    this.aimRange.visible = a.range > 0;
    this.aimRange.scale.setScalar(Math.max(0.01, a.range));
    if (a.aim === 'dir') {
      this.aimArrow.visible = true;
      this.aimCircle.visible = false;
      this.aimArrow.scale.set(0.7, 1, Math.max(1, a.range));
      this.aimArrow.rotation.y = Math.atan2(a.dx, a.dz);
    } else if (a.aim === 'point') {
      this.aimArrow.visible = false;
      this.aimCircle.visible = true;
      const k = a.twin ?? 0;
      this.aimCircle.position.set(a.dx * a.dist + a.dz * k, 0, a.dz * a.dist - a.dx * k);
      this.aimCircle.scale.setScalar(a.radius);
      this.aimTwin.position.set(a.dx * a.dist - a.dz * k, 0, a.dz * a.dist + a.dx * k);
      this.aimTwin.scale.setScalar(a.radius);
    } else {
      this.aimArrow.visible = false;
      this.aimCircle.visible = true;
      this.aimCircle.position.set(0, 0, 0);
      this.aimCircle.scale.setScalar(a.radius);
      this.aimRange.visible = false;
    }
  }

  /** Постановочный кадр (dev): без подписей, полосок здоровья и колец под ногами. */
  cleanShot = false;

  /** Неподвижная камера для постановочных кадров (dev, ?shots=1). */
  camOverride: { pos: [number, number, number]; look: [number, number, number]; fov?: number } | null = null;

  /** Путь выбран: камера спускается к своему герою, подаётся вперёд, пока он собирает силу, отлетает в миг вспышки и медленно обходит его. */
  private riteShot(dt: number, offset: THREE.Vector3, zoom: number) {
    const on = this.phase === 'perk' && this.riteT < 90;
    if (!on) {
      if (this.phase !== 'perk') this.riteT = 99;
      this.riteK = this.phase === 'perk' ? this.riteK : 0;
      this.riteDark = 0;
      return;
    }
    this.riteT += dt;
    const t = this.riteT;
    this.riteK += (1 - this.riteK) * (1 - Math.exp(-dt * 7));
    const dark = t < BURST ? Math.min(1, t / 0.5) : 0;
    this.riteDark += (dark - this.riteDark) * (1 - Math.exp(-dt * (dark ? 7 : 16)));
    const k = Math.min(1, t / BURST);
    const back = t < BURST ? 0 : 1 - Math.exp(-(t - BURST) * 5);
    const d = (6.6 - 1.2 * k * k + 1.5 * back) * Math.max(zoom, 0.9);
    const a = this.riteA + 0.42 - 0.3 * k - Math.max(0, t - BURST) * 0.09;
    RITE_EYE.set(Math.sin(a) * d, 2.1 + 0.5 * back, Math.cos(a) * d);
    offset.lerp(RITE_EYE, this.riteK);
  }

  private updateCamera(dt: number) {
    if (this.camOverride) {
      const o = this.camOverride;
      this.camera.clearViewOffset();
      if (o.fov && this.camera.fov !== o.fov) {
        this.camera.fov = o.fov;
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.set(...o.pos);
      this.camera.lookAt(...o.look);
      FOCUS.value.set(o.look[0], 1.2, o.look[2]);
      FADE_R.value = 0;
      return;
    }
    if (this.flight && this.stage === this.flight.stage) {
      this.flight.update(dt, this.camera);
      this.camLook.copy(this.flight.look);
      FOCUS.value.set(this.camLook.x, 1.2, this.camLook.z);
      FADE_R.value = 0;
      return;
    }
    const cam = this.camera;
    const aspect = cam.aspect;
    const zoom = Math.min(1.9, Math.max(1, Math.pow(1.75 / aspect, 0.7)));
    const target = new THREE.Vector3();
    let offset: THREE.Vector3;
    cam.clearViewOffset();
    FADE_R.value = 0;
    if (this.mode === 'menu') {
      if (this.menuSize > 3) {
        // Вся линейка героев должна поместиться в свободную от меню часть экрана
        const vis = Math.max(0.3, 1 - this.menuShift);
        const need = 9.2 / (2 * Math.tan((cam.fov * Math.PI) / 360) * aspect * vis);
        const d = Math.max(7.6 * zoom, need);
        const sway = Math.sin(this.menuT * 0.15) * 0.8;
        cam.position.set(sway, 1.6 + d * 0.33, 2.2 + d);
        cam.lookAt(sway * 0.3, 1.1, 1.9);
      } else {
        const sway = Math.sin(this.menuT * 0.15) * 1.6;
        cam.position.set(sway, 3.4 * zoom, 2.6 + 7.6 * zoom);
        cam.lookAt(sway * 0.3, 1.25, 1.6);
      }
      if (this.introT < INTRO_T) {
        // Спуск с высоты птичьего полёта: по дуге вокруг острова прямо к костру
        this.introT += dt;
        const e = Math.pow(1 - Math.min(1, this.introT / INTRO_T), 3);
        const a = e * 1.5;
        const { x, y, z } = cam.position;
        const r = z + e * 26;
        cam.position.set(x + Math.sin(a) * r, y + e * 24, Math.cos(a) * r);
        cam.lookAt(0, 1.1 * (1 - e), 1.75 * (1 - e));
      }
      if (this.menuShift > 0) {
        const w = this.viewW;
        const h = this.viewH;
        cam.setViewOffset(w, h, -w * this.menuShift * 0.5, 0, w, h);
      }
      return;
    }
    if ((this.phase === 'town' || this.phase === 'siege_prep') && this.townStage) {
      // Поселение сверху-спереди: дома и задняя стена крупно; при входе — пролёт с высоты (переход из таверны)
      const tan = Math.tan((cam.fov * Math.PI) / 360);
      const side = tan * aspect * Math.max(0.3, 1 - this.tavernLeft - this.tavernRight);
      const dist = Math.max(9.2 / tan, 12.8 / side);
      const pos = new THREE.Vector3(Math.sin(this.townT * 0.12) * 1.1, dist * 0.68, -4.6 + dist * 0.733);
      const look = new THREE.Vector3(0, 0, -4.6);
      // К выбранному или улучшенному дому камера плавно подъезжает и опускается ниже
      const now = performance.now();
      const on = this.pick && now > this.pick.from && now < this.pick.until && this.townT > 2.4;
      this.pickK += ((on ? 1 : 0) - this.pickK) * (1 - Math.exp(-dt * (on ? 2.8 : 2.2)));
      if (this.pickK > 0.002 && this.pick) {
        const sp = this.townStage.spot(this.pick.b);
        const wide = this.pick.b === 'walls' ? 10 : this.pick.b === 'trebuchet' ? 9 : this.pick.b === 'towers' ? 5.6 : 4.3;
        if (this.pickK < 0.02) this.pickAt.copy(sp);
        else this.pickAt.lerp(sp, 1 - Math.exp(-dt * 4));
        const d = Math.max(wide / tan, (wide * 1.05) / side);
        const k = this.pickK * this.pickK * (3 - 2 * this.pickK);
        pos.lerp(this.tmpV.set(this.pickAt.x * 0.86, 1.4 + d * 0.56, this.pickAt.z + d * 0.83), k);
        look.lerp(this.tmpV.set(this.pickAt.x, 1.5, this.pickAt.z), k);
      }
      const e = Math.min(1, this.townT / 2.4);
      const k = e < 0.5 ? 4 * e * e * e : 1 - Math.pow(-2 * e + 2, 3) / 2;
      const from = new THREE.Vector3(-10, dist * 1.6, -3 + dist * 0.3);
      cam.position.lerpVectors(from, pos, k);
      cam.lookAt(look);
      FOCUS.value.set(look.x, 1.2, look.z);
      if (this.tavernLeft > 0 || this.tavernRight > 0) {
        const w = this.viewW;
        const h = this.viewH;
        const cx = (this.tavernLeft + 1 - this.tavernRight) / 2;
        cam.setViewOffset(w, h, -w * (cx - 0.5), 0, w, h);
      }
      return;
    }
    if (this.phase === 'siege_shop' && this.siegeStage) {
      // Лавка торговца на площади: свой герой крупно, за его плечом — торговец у прилавка; третьему — все трое пошире
      const visible = Math.max(0.2, 1 - this.tavernLeft - this.tavernRight);
      const guest = !this.heroes.get(this.myId)?.model.root.visible;
      const tan = Math.tan((cam.fov * Math.PI) / 360);
      const [a, b] = this.siegeStage.shopSpots;
      const d = Math.max((guest ? 1.9 : 1.55) / tan, (guest ? 2.1 : 0.98) / (tan * aspect * visible));
      const at = guest ? this.tmpV.copy(a).add(b).multiplyScalar(0.5) : this.tmpV.copy(a).lerp(b, 0.22);
      const yaw = STALL_YAW + Math.sin(TIME.value * 0.13) * 0.05;
      cam.position.set(at.x + Math.sin(yaw) * d, 1.5 + d * 0.1, at.z + Math.cos(yaw) * d);
      cam.lookAt(at.x, guest ? 1.15 : 1.05, at.z);
      FOCUS.value.set(at.x, 1.2, at.z);
      const w = this.viewW, h = this.viewH;
      const cx = (this.tavernLeft + 1 - this.tavernRight) / 2;
      // Третьему игроку низ экрана занимает сетка турнира
      if (guest) cam.setViewOffset(w, h, 0, h * 0.2, w, h);
      else if (this.tavernLeft > 0 || this.tavernRight > 0) cam.setViewOffset(w, h, -w * (cx - 0.5), h * 0.04, w, h);
      return;
    }
    if (this.phase === 'tavern') {
      // Крупный план своего героя: целиком по высоте и по ширине свободного промежутка
      const visible = Math.max(0.2, 1 - this.tavernLeft - this.tavernRight);
      const tan = Math.tan((cam.fov * Math.PI) / 360);
      const spot = (this.tavernStage as TavernStage).slots[1];
      // Со спутником — шире и дальше: он тоже должен быть виден между панелями
      const goal = this.heroes.get(this.myId)?.model.hasCompanion ? 1 : 0;
      this.tavernPet += (goal - this.tavernPet) * Math.min(1, dt * 3);
      const pet = this.tavernPet;
      const d = Math.max((1.45 + 0.17 * pet) / tan, (0.85 + 0.45 * pet) / (tan * aspect * visible));
      cam.position.set(spot.x + d * 0.12, 1.25 + d * 0.1, spot.z + d);
      cam.lookAt(spot.x, 1.0, spot.z);
      if (this.tavernLeft > 0 || this.tavernRight > 0) {
        // Центрируем сцену в свободном промежутке между панелями
        const w = this.viewW;
        const h = this.viewH;
        const cx = (this.tavernLeft + 1 - this.tavernRight) / 2;
        cam.setViewOffset(w, h, -w * (cx - 0.5), h * 0.04, w, h);
      }
      return;
    }
    const me = this.heroes.get(this.myId);
    // Зритель осады смотрит на поле боя между воротами и площадью
    const siegeWatch = isSiegePhase(this.phase) && (!me || me.info.st.includes('x'));
    if (siegeWatch) target.set(GATE_POS.x, 0, (GATE_POS.z * 2 + PLAZA.z) / 3);
    const duelists = this.phase.startsWith('duel') ? [...this.heroes.values()].filter((h) => !h.info.st.includes('x')) : [];
    if (me && !me.info.st.includes('x')) target.copy(me.model.root.position);
    else if (duelists.length) {
      for (const d of duelists) target.add(d.model.root.position);
      target.multiplyScalar(1 / duelists.length);
    }
    if (siegeWatch) {
      offset = new THREE.Vector3(0, 24, 19).multiplyScalar(zoom);
    } else if (this.phase.startsWith('duel')) {
      offset = new THREE.Vector3(0, 18, 13).multiplyScalar(zoom);
      target.lerp(new THREE.Vector3(0, 0, 0), 0.35);
    } else {
      offset = new THREE.Vector3(0, 14.5, 12).multiplyScalar(zoom);
      // Выбор усиления: камера спускается к герою и медленно обходит его
      if (this.phase === 'perk') offset.set(Math.sin(TIME.value * 0.07) * 5, 6.4, 9.5).multiplyScalar(zoom);
      this.riteShot(dt, offset, zoom);
      // Бой с драконом: камера выше и захватывает дракона
      const dragon = [...this.mobs.values()].find((m) => m.info.k === 'dragon');
      if (dragon) {
        offset.multiplyScalar(1.3);
        const dp = dragon.model.root.position;
        if (dp.distanceTo(target) < 22) target.lerp(new THREE.Vector3(dp.x, 0, dp.z), 0.3);
      }
      // Босс рядом: камера чуть выше и подаётся к нему — его умения видны целиком
      let near = 0;
      const mid = BOSS_MID.set(0, 0, 0);
      if (!dragon && this.phase === 'battle')
        for (const m of this.mobs.values()) {
          const bp = m.model.root.position;
          const w = MOBS[m.info.k].boss ? Math.max(0, 1 - bp.distanceTo(target) / 17) : 0;
          near = Math.max(near, w);
          mid.addScaledVector(bp, w);
          mid.y += w;
        }
      this.bossCam += (Math.min(1, near * 2) - this.bossCam) * (1 - Math.exp(-dt * 2));
      offset.multiplyScalar(1 + 0.14 * this.bossCam);
      if (mid.y > 0) target.lerp(mid.set(mid.x / mid.y, 0, mid.z / mid.y), 0.24 * this.bossCam);
      // Верх экрана занят полосой босса — поле боя чуть ниже середины
      target.z -= 1.3 * this.bossCam;
    }
    const want = target.clone().add(offset);
    const kk = 1 - Math.exp(-dt * 6);
    if (this.camPos.distanceTo(want) > 30) this.camPos.copy(want);
    else this.camPos.lerp(want, kk);
    this.camLook.lerp(target.clone().setY(0.8 + this.riteK * 0.42), this.camLook.distanceTo(target) > 30 ? 1 : kk);
    cam.position.copy(this.camPos);
    const sh = this.effects.shake;
    if (sh > 0) {
      // Плавные колебания, а не случайный скачок каждый кадр: иначе в бою кажется, что рвётся сам бег
      const t = TIME.value;
      cam.position.x += (Math.sin(t * 57) + Math.sin(t * 83 + 1.3) * 0.6) * sh * 0.17;
      cam.position.y += (Math.sin(t * 67 + 2.1) + Math.sin(t * 91) * 0.6) * sh * 0.17;
    }
    cam.lookAt(this.camLook);
    FOCUS.value.set(target.x, 1.2, target.z);
    FADE_R.value = 2.6;
  }
}

/** Куда смотрят герои у лавки торговца после осады (и откуда глядит камера). */
const STALL_YAW = 0.55;

/** Убрать подпись над героем вместе с её текстурой. */
function disposeLabel(label: THREE.Sprite | null | undefined) {
  if (!label) return;
  label.removeFromParent();
  label.material.map?.dispose();
  label.material.dispose();
}
