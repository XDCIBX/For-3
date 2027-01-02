import * as THREE from 'three';
import '@fontsource/rubik/500.css';
import '@fontsource/rubik/700.css';
import '@fontsource/rubik/800.css';
import '@fontsource/rubik/900.css';
import './styles.css';
import './perks.css';
import './voyage.css';
import { BODY, HERO_BODY, PUSH } from './render/hitmap';
import {
  ARENA_OBSTACLES,
  ARENA_RADIUS,
  CLASSES,
  PATHS,
  PLAYER_RADIUS,
  MOBS,
  canMovePhase,
  type WorldData as WD,
  isPvpRound,
  isBossRound,
  DRAGON_ROUND,
  LAIR_ROUND,
  isArenaPhase,
  resolveCollision,
  type GameEvent,
  type HeroClass,
  type PathId,
  type SkillDef,
  type Phase,
  type Rarity,
  type S2C,
  type Save,
  type Snapshot,
  type WorldData,
  HERO_CLASSES,
  MERCHANT,
  PLAZA,
  cityMerchant,
  cityPlaza,
} from '@game/shared';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { StatusBar } from '@capacitor/status-bar';
import { App as CapApp } from '@capacitor/app';
import { Engine } from './render/engine';
import { ClientState } from './net/state';
import { LocalConnection, WsConnection, type Connection } from './net/connection';
import { nudge, openServer } from './net/wake';
import { Voyage } from './ui/voyage';
import { Controls } from './input/controls';
import { Hud } from './ui/hud';
import { LobbyScreen, menuScreen, settingsModal } from './ui/menu';
import { placeOf, savesModal } from './ui/saves';
import { dropAuto, listSaves, putSave, rewindAuto, type SaveEntry } from './saves';
import { brokenRun, guardContext, markRun } from './platform/lifeline';
import { CupWaitUi } from './ui/cup';
import { TavernUi } from './ui/tavern';
import { TownUi, townCurtain } from './ui/town';
import { PerkUi, preparePaths } from './ui/perks';
import { overScreen } from './ui/over';
import { el, esc, onTap } from './ui/dom';
import { autoFullscreen } from './ui/fullscreen';
import { cue } from './audio/cues';
import { sfx, type Spot } from './audio/sfx';
import { steam, type JoinInfo } from './platform/steam';
import { reportOnce } from './report';
import { setDetail } from './render/detail';
import { loadFaces } from './render/heads';
import { phaseWorld } from './render/worlds';
import * as Shared from '@game/shared';
import { getLang, itemName, playerName, setLang, t, tIn, tServer, type UiKey } from './i18n';
import { fixIosFullscreenHeight } from './platform/viewport';
import { clearSession, loadSession, loadSettings, saveSession, saveSettings, type Settings } from './settings';

/** Последний выбранный в лобби класс — для кнопки проверки эндгейма. */
const LAST_CLS_KEY = 'w25-last-class';
/** Как часто запоминать место идущей одиночной игры, мс. */
const PLACE_EVERY = 20_000;

/** Заставка волны с боссом: ключ текста и цвет. */
const BOSS_BANNER: Record<number, [string, string]> = { 4: ['spider', '#c58aff'], 9: ['necro', '#6dff9a'], 14: ['twins', '#ffd561'], 19: ['trolls', '#ff7a4a'] };

type Screen = 'menu' | 'lobby' | 'game';

class App {
  private ui = document.getElementById('ui')!;
  private engine: Engine;
  private st = new ClientState();
  private conn: Connection | null = null;
  private settings: Settings = loadSettings();
  private screen: Screen = 'menu';
  private lobby: LobbyScreen | null = null;
  private hud: Hud | null = null;
  private controls: Controls | null = null;
  private tavernUi: TavernUi | null = null;
  /** Открытый мир: лавка торговца в городе. */
  /** Осады: третий игрок ждёт, пока двое других у торговца. */
  private cupWait: CupWaitUi | null = null;
  private shopUi: TavernUi | null = null;
  /** Открытый мир: кнопки «Открыть улучшения» и «Торговец» у площади. */
  private actBox: HTMLElement | null = null;
  private townUi: TownUi | null = null;
  /** Окно выбора усиления или пути после волны. */
  private perkUi: PerkUi | null = null;
  private overEl: HTMLElement | null = null;
  private pauseEl: HTMLElement | null = null;
  /** Последняя команда паузы: пока снимок её не догнал, показываем то, что нажали. */
  private pauseWant = { v: false, t: -1e9 };
  private last = performance.now();
  private world: WorldData | null = null;
  // Предсказание движения своего героя
  private pred: { x: number; z: number; rot: number; moving: number } | null = null;
  private hist: { t: number; x: number; z: number }[] = [];
  /** Насколько расчёт разошёлся с сервером; убирается понемногу каждый кадр (см. settle). */
  private drift = { x: 0, z: 0 };
  /** Сколько поправок уже внесено: история хранит путь без них. */
  private fixed = { x: 0, z: 0 };
  private sentInput = { mx: 0, mz: 0, t: 0 };
  private castGuard = [0, 0, 0, 0, 0];
  private cdLeft = [0, 0, 0, 0, 0];
  private faceT = 0;
  private reconnecting = false;
  /** Экран «сервер просыпается»; сообщения сервера ждут, пока он закроется. */
  private voyage: Voyage | null = null;
  private held: S2C[] = [];
  private joining: AbortController | null = null;

  constructor() {
    setLang(this.settings.lang);
    // Детализация моделей и карт — до постройки первой сцены
    setDetail(this.settings.quality);
    this.engine = new Engine(document.getElementById('game') as HTMLCanvasElement);
    this.engine.setQuality(this.settings.quality);
    this.engine.onGateSound = (e, x, z, big) => {
      sfx.gate(e, this.where(x, z, 24), big);
    };
    this.engine.onRite = (e, path, x, z, own) => {
      sfx.rite(e, path, this.where(x, z), own);
      if (own && e === 'burst') this.haptic(ImpactStyle.Heavy);
    };
    sfx.setVolume(this.settings.sound, this.settings.music);
    // Записи грузятся сразу, а зазвучит музыка с первого касания: раньше браузер не разрешает
    sfx.prepare();
    for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const) document.addEventListener(ev, () => sfx.unlock(), { capture: true, passive: true });
    this.showMenu();
    this.native();
    fixIosFullscreenHeight();
    const rh = el(`<div class="rotate-hint enabled"><div class="phone"></div>${t('app.rotate')}</div>`);
    document.body.appendChild(rh);
    requestAnimationFrame((t) => this.loop(t));
    window.addEventListener('resize', () => {
      this.updateTavernShift();
      this.updateMenuShift();
    });
    this.startPing();
    // E — улучшения на площади, G — лавка торговца. Перехватываем раньше управления: E — ещё и клавиша умения,
    // без этого вместе с окном срабатывало бы умение
    window.addEventListener(
      'keydown',
      (e) => {
        if (this.screen !== 'game' || (e.target as HTMLElement)?.tagName === 'INPUT') return;
        if (this.st.phase !== 'world') return;
        const act = e.code === 'KeyE' ? 'plaza' : e.code === 'KeyG' ? 'shop' : null;
        const btn = act && this.actBox?.querySelector<HTMLElement>(`[data-act="${act}"]:not([hidden])`);
        if (!btn) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) btn.click();
      },
      { capture: true },
    );
    // Esc или P — пауза (хост) / меню (остальные)
    window.addEventListener('keydown', (e) => {
      if (this.screen !== 'game' || e.repeat || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.code === 'Escape' && !this.ui.querySelector('.modal') && (this.shopUi || (this.townUi && this.st.phase === 'world'))) return this.closeWorldUi();
      if (e.code !== 'Escape' && e.code !== 'KeyP') return;
      if (e.code === 'Escape' && this.ui.querySelector('.modal')) this.ui.querySelector('.modal')?.remove();
      else this.togglePause();
    });
    // Свёрнутая игра молчит и не тратит заряд на синтез звука
    document.addEventListener('visibilitychange', () => sfx.setHidden(document.hidden));
    // Одиночная игра сама встаёт на паузу, когда приложение свернули
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.conn?.local && this.screen === 'game' && !this.isPaused() && this.canPause()) this.requestPause(true);
      // Свёрнутую игру телефон может закрыть — запоминаем место
      if (document.hidden) this.keepPlace();
    });
    window.addEventListener('pagehide', () => {
      this.keepPlace();
      markRun(null, true);
    });
    guardContext(this.engine.renderer.domElement, () => this.keepPlace());
    if (import.meta.env.DEV) {
      (window as unknown as { __app: App; __shared: typeof Shared }).__app = this;
      (window as unknown as { __shared: typeof Shared }).__shared = Shared;
      (window as unknown as { __sfx: typeof sfx }).__sfx = sfx;
      // Для поиска утечек видеопамяти (tools/browser/leaks.cjs)
      (window as unknown as { __THREE: typeof THREE }).__THREE = THREE;
      // ?shots=1 — съёмка: постоянное разрешение, без служебных значков
      if (new URLSearchParams(location.search).has('shots')) {
        this.engine.res.lock = true;
        document.body.classList.add('shots');
      }
    }
    // Карту загрузки показываем хотя бы полторы секунды — иначе на быстром компьютере она только мелькнёт. Потом камера
    // спускается с высоты прямо к героям у костра
    setTimeout(() => {
      if (!this.voyage) this.openGame();
    }, Math.max(300, 1900 - performance.now()));
    // Сервер мог уснуть без игроков — будим заранее, пока игрок в меню
    if (!import.meta.env.VITE_DEMO) nudge(this.settings.server);
    void this.initSteam();
    // Попытка вернуться в игру после перезагрузки страницы
    const sess = loadSession();
    // Одиночную игру оборвал вылет — возвращаемся на то же место (на паузе), а не в меню
    const run = brokenRun();
    const e = run && listSaves().find((x) => x.auto && x.s.id === run);
    if (sess) void this.rejoin(sess.code, sess.token, true);
    else if (e) this.resumeSave(e, false);
  }

  private native() {
    if (!Capacitor.isNativePlatform()) return;
    void StatusBar.hide().catch(() => {});
    void CapApp.addListener('backButton', () => {
      if (this.screen === 'game') this.pauseButton();
      else if (this.screen === 'lobby') this.leave();
    });
    void CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive && this.conn === null && this.screen === 'game') {
        const s = loadSession();
        if (s) void this.rejoin(s.code, s.token);
      }
    });
  }

  private haptic(style: ImpactStyle = ImpactStyle.Light) {
    if (!this.settings.haptics) return;
    if (Capacitor.isNativePlatform()) void Haptics.impact({ style }).catch(() => {});
    else navigator.vibrate?.(style === ImpactStyle.Heavy ? 40 : 15);
  }

  // ------------------------------------------------------------------ экраны

  private clearUi() {
    this.enter?.();
    this.controls?.dispose();
    this.controls = null;
    this.perkUi?.dispose();
    this.perkUi = null;
    this.ui.innerHTML = '';
    this.lobby = null;
    this.hud = null;
    this.tavernUi = null;
    this.cupWait = null;
    this.townUi = null;
    this.shopUi = null;
    this.actBox = null;
    this.overEl = null;
  }

  // ------------------------------------------------------------------ Steam

  private async initSteam() {
    const first = await steam.init(
      (j) => this.joinFromSteam(j),
      // Оверлей Steam (Shift+Tab) в одиночной игре ставит паузу, как сворачивание окна
      (active) => {
        if (active && this.conn?.local && this.screen === 'game' && !this.isPaused() && this.canPause()) this.requestPause(true);
      },
    );
    if (!steam.ok) return;
    // Имя по умолчанию — имя игрока в Steam
    if (steam.name && this.settings.name === tIn(this.settings.lang, 'defaultName')) {
      this.settings.name = steam.name.slice(0, 14);
      saveSettings(this.settings);
      if (this.screen === 'menu') this.showMenu();
    }
    this.updatePresence();
    if (first) this.joinFromSteam(first);
  }

  /** Друг пригласил в комнату (или «Присоединиться» в списке друзей Steam). */
  private joinFromSteam(j: JoinInfo) {
    if (j.server && j.server !== this.settings.server) {
      this.settings.server = j.server;
      saveSettings(this.settings);
    }
    if (this.screen !== 'menu') this.leave();
    void this.connect({ t: 'join', code: j.code, name: this.settings.name });
  }

  /** Статус в списке друзей Steam; в лобби сетевой комнаты — кнопка «Присоединиться». */
  private updatePresence() {
    if (!steam.ok) return;
    const st = this.st;
    if (this.screen === 'menu' || st.phase === 'gameover') return steam.presence(null, '', '');
    const code = this.screen === 'lobby' && !this.conn?.local && st.code ? st.code : null;
    const status =
      this.screen === 'lobby'
        ? t('steam.lobby')
        : st.phase === 'perk'
          ? t('steam.perk')
        : st.phase === 'tavern'
          ? t('steam.tavern')
          : st.phase === 'town' || st.phase === 'siege_prep'
            ? t('steam.town')
          : st.phase === 'world'
            ? t('steam.world')
          : st.phase.startsWith('siege')
            ? t('steam.siege')
          : st.round >= DRAGON_ROUND
            ? t('steam.dragon')
            : isPvpRound(st.round)
              ? t('steam.duels')
              : t('steam.wave', { n: st.round });
    steam.presence(code, this.settings.server, status);
  }

  /**
   * Загрузочный экран уходит. Звук браузер разрешает только после касания, поэтому, если музыка включена, а касания ещё не
   * было, карта ждёт его: с ним вступает музыка, и камера спускается к героям.
   */
  private openGame() {
    const boot = document.getElementById('boot');
    const go = () => {
      boot?.classList.add('hide');
      this.engine.swoop();
    };
    const ask = new URLSearchParams(location.search).has('tap');
    // Проверкам в браузере (tools/browser) экран не мешает: они ждут меню сразу
    if (!boot || (sfx.awake && !ask) || !this.settings.music || this.screen !== 'menu' || (navigator.webdriver && !ask)) return go();
    boot.querySelector('.bt-tap')!.textContent = t('boot.tap');
    boot.classList.add('tap');
    const on = (e: Event) => {
      // Касание только открывает игру — кнопка меню под пальцем не нажимается
      e.preventDefault();
      e.stopPropagation();
      sfx.unlock();
      done();
    };
    const done = () => {
      if (!boot.classList.contains('tap')) return;
      for (const ev of ['click', 'keydown'] as const) window.removeEventListener(ev, on, true);
      this.enter = null;
      boot.classList.remove('tap');
      if (!this.voyage) go();
    };
    for (const ev of ['click', 'keydown'] as const) window.addEventListener(ev, on, true);
    this.enter = done;
  }
  /** Убрать приглашение «коснитесь»: игра уже началась сама (вернулись после вылета, вошли по приглашению). */
  private enter: (() => void) | null = null;

  private showMenu(error = '') {
    this.screen = 'menu';
    this.clearUi();
    // Все классы у костра: передний ряд — бойцы, задний — маги и охотник
    const row: HeroClass[] = ['warrior', 'trader', 'alchemist', 'umbra', 'dwarf', 'archer', 'werewolf', 'mage', 'summoner', 'hunter'];
    this.engine.showMenu(row.map((cls) => ({ cls, name: null })));
    this.score('lobby');
    this.ui.appendChild(
      menuScreen(
        this.settings,
        {
          create: () => void this.connect({ t: 'create', name: this.settings.name }),
          join: (code) => void this.connect({ t: 'join', code, name: this.settings.name }),
          solo: () => this.startLocal(),
          resume: () => {
            const e = listSaves()[0];
            if (e) this.resumeSave(e, e.net && !import.meta.env.VITE_DEMO);
          },
          saves: () => this.showSaves(),
          testEndgame: () => this.startLocal({ endgame: true }),
          testPath: () => this.startLocal({ path: true }),
          saveSettings: () => this.applySettings(),
        },
        error,
        listSaves()[0]?.s.rd ?? null,
      ),
    );
    this.updateMenuShift();
    window.requestAnimationFrame(() => this.updateMenuShift());
    this.updatePresence();
  }

  /** Сдвиг сцены меню вправо от панели с кнопками, чтобы герои были видны. */
  private updateMenuShift() {
    const box = this.screen === 'menu' ? this.ui.querySelector('.menu-box') : null;
    if (!box || window.innerWidth < window.innerHeight) {
      this.engine.menuShift = 0;
      return;
    }
    this.engine.menuShift = Math.min(0.62, box.getBoundingClientRect().right / window.innerWidth);
  }


  private applySettings() {
    saveSettings(this.settings);
    sfx.setVolume(this.settings.sound, this.settings.music);
    if (this.engine.quality !== this.settings.quality) this.engine.setQuality(this.settings.quality);
    if (this.settings.lang !== getLang()) this.relocalize();
  }

  /** Сменить язык на лету: текущий экран перерисовывается, игра не прерывается. */
  private relocalize() {
    setLang(this.settings.lang);
    this.engine.relocalize();
    document.querySelector('.rotate-hint')?.replaceChildren(el(`<div class="phone"></div>`), document.createTextNode(t('app.rotate')));
    if (this.screen === 'menu') this.showMenu();
    else if (this.screen === 'lobby') {
      this.showLobby();
      this.lobby?.update(this.st);
    } else if (this.screen === 'game' && this.hud) {
      const old = this.hud.el;
      this.hud = new Hud(this.engine);
      this.hud.onPause = () => this.pauseButton();
      old.replaceWith(this.hud.el);
      this.hud.el.style.display = App.noHud(this.st.phase) ? 'none' : '';
      this.controls?.relocalize();
      if (this.tavernUi) {
        const oldTav = this.tavernUi.el;
        this.tavernUi = this.makeTavern();
        oldTav.replaceWith(this.tavernUi.el);
        this.updateTavernShift();
      }
      if (this.cupWait) {
        const old = this.cupWait.el;
        this.cupWait = new CupWaitUi();
        old.replaceWith(this.cupWait.el);
      }
      if (this.perkUi) this.openPerks();
      if (this.shopUi) this.closeWorldUi();
      this.actBox?.remove();
      this.actBox = null;
      if (this.townUi) {
        const old = this.townUi.el;
        this.townUi = this.makeTownUi();
        old.replaceWith(this.townUi.el);
        this.updateTavernShift();
      }
      this.placeCalmPause();
      this.pauseEl?.remove();
      this.pauseEl = null;
      if (this.overEl) {
        const fresh = this.makeOver();
        this.overEl.replaceWith(fresh);
        this.overEl = fresh;
      }
    }
  }

  private showLobby() {
    this.screen = 'lobby';
    this.clearUi();
    this.engine.menuShift = 0;
    const test = this.conn instanceof LocalConnection && this.conn.testPath;
    this.engine.pathsSoon = test;
    this.lobby = new LobbyScreen(
      {
        pick: (cls: HeroClass) => {
          this.conn?.send({ t: 'pick', cls });
          // Запоминаем класс для кнопки проверки эндгейма (она идёт без лобби)
          try {
            localStorage.setItem(LAST_CLS_KEY, cls);
          } catch {
            /* нет доступа к хранилищу — не страшно */
          }
        },
        ready: (v) => this.conn?.send({ t: 'ready', v }),
        start: () => this.conn?.send({ t: 'start' }),
        addBot: () => this.conn?.send({ t: 'addBot' }),
        kick: (id) => this.conn?.send({ t: 'kick', id }),
        botCls: (id, cls) => this.conn?.send({ t: 'botcls', id, cls }),
        difficulty: (v) => this.conn?.send({ t: 'difficulty', v }),
        leave: () => this.leave(),
        invite: steam.ok ? () => steam.invite(this.st.code, this.settings.server) : undefined,
      },
      !!this.conn?.local,
      test ? t('menu.testPath') : '',
    );
    this.ui.appendChild(this.lobby.el);
    this.updatePresence();
  }

  private showGame() {
    this.screen = 'game';
    this.clearUi();
    this.engine.startGame(this.st.seed, this.st.myId);
    this.world = this.worldNow();
    this.hud = new Hud(this.engine);
    this.hud.onPause = () => this.pauseButton();
    this.ui.appendChild(this.hud.el);
    const me = this.st.me;
    this.controls = new Controls(
      {
        cast: (s, dx, dz, d) => this.cast(s, dx, dz, d),
        aim: (a) => this.engine.setAim(a),
        ready: (s) => this.cdLeft[s] <= 0.02 && this.castGuard[s] <= 0,
        myPos: () => this.engine.heroPos(this.st.myId),
        screenToGround: (x, y) => this.engine.screenToGround(x, y),
        pause: () => this.togglePause(),
      },
      me?.c ?? 'warrior',
    );
    this.controls.setClass(me?.c ?? 'warrior', me?.pt, me?.pk);
    this.ui.appendChild(this.controls.el);
  }

  private pauseMenu() {
    if (this.ui.querySelector('.modal')) return;
    const m = settingsModal(this.settings, () => this.applySettings(), [
      // У хоста эта кнопка — на самой паузе
      ...(this.point && !this.canPause() ? [{ label: t('save.now'), cls: 'green', keep: true, onClick: () => this.saveNow() }] : []),
      { label: t('pause.exit'), cls: 'red', onClick: () => this.leave(true), confirm: t('pause.exitConfirm') },
    ]);
    const paused = this.isPaused();
    const h2 = m.querySelector('h2') as HTMLElement;
    h2.textContent = paused ? t('pause.menuTitlePaused') : this.conn?.local ? t('pause.menuTitle') : t('pause.menuTitleRunning');
    if (!paused && !this.st.me?.host && !this.conn?.local) h2.after(el(`<div class="pause-note">${t('pause.onlyHost')}</div>`));
    this.ui.appendChild(m);
  }

  // ------------------------------------------------------------------ пауза

  /** Можно ли сейчас поставить паузу (хост, идёт игра). */
  private canPause(): boolean {
    return !!this.st.me?.host && this.st.phase !== 'lobby' && this.st.phase !== 'gameover';
  }

  private isPaused(): boolean {
    if (this.screen !== 'game') return false;
    return performance.now() - this.pauseWant.t < 600 ? this.pauseWant.v : this.st.paused;
  }

  private requestPause(v: boolean) {
    this.conn?.send({ t: 'pause', v });
    this.pauseWant = { v, t: performance.now() };
    if (v) this.controls?.release();
    this.updatePauseOverlay();
  }

  /** Esc/P/Start: хост ставит и снимает паузу, остальные открывают меню. */
  private togglePause() {
    if (this.isPaused() && this.st.me?.host && !this.ui.querySelector('.modal')) this.requestPause(false);
    else this.pauseButton();
  }

  /** Кнопка ❚❚: хост замораживает игру для всех, остальные открывают меню. */
  private pauseButton() {
    if (this.canPause() && !this.isPaused()) this.requestPause(true);
    else this.pauseMenu();
  }

  /** Затемнение «Пауза» поверх игры у всех игроков; у хоста — кнопка «Продолжить». */
  private updatePauseOverlay() {
    const show = this.isPaused() && this.st.phase !== 'gameover';
    sfx.muffle(show);
    if (!show) {
      this.pauseEl?.remove();
      this.pauseEl = null;
      return;
    }
    const host = !!this.st.me?.host;
    const key = host ? 'host' : 'guest';
    if (this.pauseEl?.dataset.k === key && this.pauseEl.isConnected) return;
    this.pauseEl?.remove();
    const hostName = playerName([...this.st.players.values()].find((p) => p.host)?.n ?? t('pause.host'));
    const text = host ? (this.conn?.local ? t('pause.stopped') : t('pause.stoppedAll')) : t('pause.byHost', { name: esc(hostName) });
    this.pauseEl = el(`
      <div class="screen pause-ov" data-k="${key}">
        <div class="panel">
          <h2>${t('pause.title')}</h2>
          <div class="pause-note">${text}</div>
          ${host ? `<button class="btn green" id="resume">${t('pause.resume')}</button>` : `<div class="pause-note dim">${t('pause.wait')}</div>`}
          ${this.point ? `<button class="btn" id="psave">${t('save.now')}</button>` : ''}
          <button class="btn ghost" id="pmenu">${t('pause.menu')}</button>
        </div>
      </div>`);
    const psave = this.pauseEl.querySelector<HTMLElement>('#psave');
    if (psave) onTap(psave, () => (psave.textContent = this.saveNow()));
    const resume = this.pauseEl.querySelector<HTMLElement>('#resume');
    if (resume) onTap(resume, () => this.requestPause(false));
    onTap(this.pauseEl.querySelector<HTMLElement>('#pmenu')!, () => this.pauseMenu());
    // Меню настроек — поверх затемнения
    const modal = this.ui.querySelector('.modal');
    if (modal) modal.before(this.pauseEl);
    else this.ui.appendChild(this.pauseEl);
    this.controls?.release();
  }

  // ------------------------------------------------------------------ сеть

  private async connect(msg: { t: 'create'; name: string; save?: Save; cls?: HeroClass } | { t: 'join'; code: string; name: string }) {
    if (this.joining) return;
    const ctl = (this.joining = new AbortController());
    const say = (text: string) => {
      const err = this.ui.querySelector('#err');
      if (err) err.textContent = text;
    };
    say(t('net.connecting'));
    // Сервер ответил сразу — экран ожидания не нужен
    const timer = setTimeout(() => {
      this.enter?.();
      this.voyage = new Voyage(this.engine, () => ctl.abort());
      this.score('world');
    }, 450);
    try {
      const c = await openServer(this.settings.server, ctl.signal);
      clearTimeout(timer);
      await this.voyage?.awake();
      if (ctl.signal.aborted) {
        c.close();
        throw new Error('aborted');
      }
      this.attach(c);
      c.send(msg);
    } catch (e) {
      clearTimeout(timer);
      say(ctl.signal.aborted ? '' : t('net.checkServer', { err: (e as Error).message }));
      this.endVoyage();
    }
    this.joining = null;
  }

  /** Закрыть экран ожидания; задержанные сообщения сервера обрабатываются под облаками. */
  private endVoyage() {
    this.voyage?.close(() => {
      this.voyage = null;
      this.score('lobby');
      this.engine.swoop();
      for (const m of this.held.splice(0)) this.onMessage(m);
    });
  }

  private async rejoin(code: string, token: string, silent = false) {
    if (this.reconnecting) return;
    this.reconnecting = true;
    for (let i = 0; i < (silent ? 3 : 8); i++) {
      try {
        const c = await WsConnection.open(this.settings.server, 6000);
        this.attach(c);
        c.send({ t: 'rejoin', code, token });
        this.reconnecting = false;
        return;
      } catch {
        this.hud?.toast(t('net.reconnecting'), 'bad');
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
    this.reconnecting = false;
    if (!silent) {
      clearSession();
      this.showMenu(t('net.reconnectFail'));
    }
  }

  private startLocal(test: { endgame?: boolean; path?: boolean } = {}) {
    let cls: HeroClass | undefined;
    try {
      const c = localStorage.getItem(LAST_CLS_KEY) as HeroClass | null;
      if (c && HERO_CLASSES.includes(c)) cls = c;
    } catch {
      /* нет доступа к хранилищу — герой по умолчанию */
    }
    this.attach(new LocalConnection(this.settings.name, { ...test, cls }));
  }

  // ------------------------------------------------------------------ сохранения (saves.ts, shared/src/sim/save.ts)

  /** Последняя контрольная точка этой игры. */
  private point: Save | null = null;

  private showSaves() {
    const m = savesModal({
      play: (e) => (m.remove(), autoFullscreen(), this.resumeSave(e, false)),
      // В веб-демо сервера нет — только одному
      friends: import.meta.env.VITE_DEMO ? undefined : (e) => (m.remove(), autoFullscreen(), this.resumeSave(e, true)),
      empty: () => this.showMenu(),
    });
    this.ui.appendChild(m);
  }

  /** Продолжить: одному с ботами — с точного места; с друзьями — новая комната с контрольной точки. */
  private resumeSave(e: SaveEntry, friends: boolean) {
    if (friends) void this.connect({ t: 'create', name: this.settings.name, save: { ...e.s, live: undefined }, cls: e.me });
    else {
      // С экрана поражения — прямо в новую попытку, минуя меню
      if (this.screen === 'game') {
        this.st.reset();
        this.pred = null;
        this.engine.myId = '';
        this.engine.pred = null;
        this.clearUi();
        this.screen = 'menu';
      }
      this.attach(new LocalConnection(this.settings.name, { save: e.s, cls: e.me }));
    }
  }

  /** Своё сохранение: в одиночной игре — точное место, по сети — последняя контрольная точка. Возвращает подпись. */
  private saveNow(): string {
    const s = this.nowSave() ?? this.point;
    const me = this.st.me?.c;
    if (!s || !me) return t('save.fail');
    const ok = putSave(s, me, !this.conn?.local, false);
    sfx.click();
    return ok ? t('save.done', { place: placeOf({ key: '', auto: false, t: 0, net: false, me, s }) }) : t('save.fail');
  }

  private nowSave(): Save | null {
    return this.conn instanceof LocalConnection ? this.conn.save() : null;
  }

  /** Автосохранение места: игру сворачивают, закрывают или выходят из неё. Едва начатую — только при выходе по кнопке. */
  private keepPlace(asked = false) {
    const me = this.st.me?.c;
    if (this.screen !== 'game' || this.st.phase === 'gameover' || !me) return;
    const s = this.nowSave();
    if (!s || !(asked || s.rd > 1 || s.at === 'done')) return;
    this.placeAt = performance.now();
    if (putSave(s, me, false, true)) markRun(s.id);
  }

  /** Когда в последний раз запомнили место одиночной игры. */
  private placeAt = 0;

  /** Контрольная точка от игры: конец волны, начало волны, сборы к осадам. Сохраняем молча — игрока не отвлекаем. */
  private onSave(s: Save) {
    const again = this.point?.id === s.id && this.point.at === s.at && this.point.rd === s.rd;
    this.point = s;
    // Герой в снимке может быть ещё не известен (только вошли) — берём по имени сохранения
    const me = this.st.me?.c ?? s.H.find((h) => !h.b)?.c;
    if (!me || again || (s.rd === 1 && s.at === 'start')) return;
    if (putSave(s, me, !this.conn?.local, true) && this.conn?.local) markRun(s.id);
  }

  private attach(c: Connection) {
    this.point = null;
    this.conn?.close();
    this.conn = c;
    c.onMessage = (m) => {
      if (!this.voyage) return this.onMessage(m);
      this.held.push(m);
      this.endVoyage();
    };
    c.onClose = (reason) => {
      if (this.conn !== c) return;
      this.conn = null;
      this.held = [];
      this.endVoyage();
      const s = loadSession();
      if (this.screen === 'game' && s && this.st.phase !== 'gameover') {
        this.hud?.toast(reason, 'bad');
        void this.rejoin(s.code, s.token);
      } else this.showMenu(reason);
    };
  }

  /** asked — выход из идущей игры по кнопке: место сохраняется. */
  private leave(asked = false) {
    this.keepPlace(asked);
    markRun(null);
    this.point = null;
    this.conn?.close();
    this.conn = null;
    clearSession();
    this.st.reset();
    this.pred = null;
    this.engine.myId = '';
    this.engine.pred = null;
    this.showMenu();
  }

  private onMessage(m: S2C) {
    switch (m.t) {
      case 'welcome':
        this.st.myId = m.id;
        this.st.code = m.code;
        this.st.token = m.token;
        this.st.seed = m.seed;
        if (!this.conn?.local) saveSession(m.code, m.token);
        else {
          // Одиночная игра: сразу два бота-напарника (их можно убрать в лобби)
          this.conn.send({ t: 'addBot' });
          this.conn.send({ t: 'addBot' });
        }
        break;
      case 'err':
        if (this.screen === 'menu') {
          const err = this.ui.querySelector('#err');
          if (err) err.textContent = tServer(m.msg);
          this.conn?.close();
          this.conn = null;
        } else if (m.msg === 'err.session') {
          clearSession();
          this.leave();
        } else this.hud?.toast(tServer(m.msg), 'bad');
        break;
      case 's':
        this.onSnapshot(m);
        break;
      case 'save':
        this.onSave(m.d);
        break;
    }
  }

  private onSnapshot(s: Snapshot) {
    const prev: Phase = this.st.phase;
    const events = this.st.apply(s);
    const ph = s.ph;
    if (ph === 'lobby') {
      if (this.screen !== 'lobby') this.showLobby();
      this.lobby?.update(this.st);
      this.updatePresence();
      const list = this.st.order.map((id) => this.st.players.get(id)!).map((p) => ({ cls: p.c, name: p.n, me: p.id === this.st.myId }));
      this.engine.showMenu(list, this.st.seed);
      return;
    }
    if (this.screen !== 'game') this.showGame();
    this.engine.sync(this.st);
    this.reconcile(s);
    this.engine.onEvents(events);
    this.handleEvents(events);
    if (prev !== ph || !this.phaseShown) this.onPhase(prev, ph);
    this.syncCooldowns();
  }

  private phaseShown = false;

  private onPhase(prev: Phase, ph: Phase) {
    this.phaseShown = true;
    const hud = this.hud;
    if (!hud) return;
    const st = this.st;
    this.cupWait?.el.remove();
    this.cupWait = null;
    if (this.tavernUi) {
      this.tavernUi.el.remove();
      this.tavernUi = null;
      this.engine.tavernLeft = this.engine.tavernRight = 0;
    }
    if (ph !== 'perk' && this.perkUi) {
      this.perkUi.dispose();
      this.perkUi = null;
    }
    // Окно поселения пересоздаётся под каждую фазу (поселение, подготовка; площадь города в открытом мире)
    this.shopUi?.el.remove();
    this.shopUi = null;
    if (this.actBox) this.actBox.style.display = 'none';
    if (this.townUi) {
      this.townUi.el.remove();
      this.townUi = null;
      this.engine.highlightBuilding(null);
      this.engine.tavernLeft = this.engine.tavernRight = 0;
    }
    if (this.controls) {
      // Джойстик отпускаем, только когда управление прячется; при старте волны или дуэли
      // палец, уже лежащий на джойстике, должен продолжать вести героя
      const hide = App.noHud(ph) || ph === 'gameover';
      if (hide) this.controls.release();
      else this.controls.releaseSkills();
      // Сервер обнуляет ввод при расстановке героев — сразу переотправляем текущий
      this.sentInput.t = 0;
      this.controls.el.style.display = hide ? 'none' : '';
    }
    hud.el.style.display = App.noHud(ph) ? 'none' : '';
    if (this.st.me && this.controls) this.controls.setClass(this.st.me.c, this.st.me.pt, this.st.me.pk);
    this.updatePresence();
    this.score(ph);
    switch (ph) {
      case 'intro': {
        const pvp = isPvpRound(st.round);
        const dragon = st.round === DRAGON_ROUND;
        const lair = st.round >= LAIR_ROUND;
        const boss = BOSS_BANNER[st.round];
        if (dragon) hud.showBanner(t('banner.dragon'), t('banner.dragonSub'), '#ff4a2a');
        else if (boss && isBossRound(st.round)) hud.showBanner(t(`banner.${boss[0]}` as UiKey), t(`banner.${boss[0]}Sub` as UiKey), boss[1], true);
        else
          hud.showBanner(
            pvp ? t('banner.pvp') : t('banner.wave', { n: st.round }),
            pvp ? t('banner.pvpSub') : lair ? t('banner.lairSub') : t('banner.islandSub'),
            pvp ? '#ff7a5a' : lair ? '#ff8a4a' : 'var(--gold)',
          );
        sfx.fanfare();
        if (lair) steam.achieve('DRAGON_LAIR');
        break;
      }
      case 'clear':
        if (st.round >= 1) steam.achieve('FIRST_WAVE');
        if (st.round >= 10) steam.achieve('WAVE_10');
        hud.showBanner(isPvpRound(st.round) ? t('banner.duelsOver') : t('banner.waveClear'), t('banner.goldEach', { n: 15 + 5 * st.round }), '#8aff7a');
        sfx.victory();
        if (st.me) preparePaths(st.me, st.round);
        break;
      case 'perk':
        this.openPerks();
        break;
      case 'tavern':
        this.tavernUi = this.makeTavern();
        this.ui.appendChild(this.tavernUi.el);
        this.updateTavernShift();
        sfx.bell();
        break;
      case 'town':
        // Переход из таверны: шторка с названием и пролёт камеры над поселением
        this.townUi = this.makeTownUi();
        this.ui.appendChild(this.townUi.el);
        if (prev === 'tavern') {
          this.ui.appendChild(townCurtain());
          sfx.whoosh();
        }
        requestAnimationFrame(() => this.updateTavernShift());
        break;
      case 'world':
        hud.showBanner(t('world.banner'), t('world.bannerSub'), '#8aff7a');
        window.setTimeout(() => this.hud?.toast(t('world.hint'), 'good'), 3500);
        sfx.fanfare();
        break;
      case 'siege_prep':
        // Последние улучшения поселения и выбор цели осады
        this.townUi = this.makeTownUi(true);
        this.ui.appendChild(this.townUi.el);
        this.ui.appendChild(townCurtain(t('prep.banner'), t('prep.bannerSub')));
        sfx.whoosh();
        requestAnimationFrame(() => this.updateTavernShift());
        break;
      case 'siege_shop': {
        // Участникам осады — лавка торговца, третьему — сетка турнира
        const sg = st.snap?.sg;
        if (sg && (st.myId === sg.a || st.myId === sg.d)) {
          this.tavernUi = this.makeTavern();
          this.ui.appendChild(this.tavernUi.el);
          this.updateTavernShift();
        } else {
          this.cupWait = new CupWaitUi();
          this.ui.appendChild(this.cupWait.el);
        }
        sfx.bell();
        break;
      }
      case 'siege_intro': {
        const sg = st.snap?.sg;
        const a = sg ? st.players.get(sg.a) : null;
        const d = sg ? st.players.get(sg.d) : null;
        const final = sg?.k === 'final';
        hud.showBanner(final ? t('siege.bannerFinal') : t('siege.banner', { n: (sg?.i ?? 0) + 1 }), a && d ? t(final ? 'siege.bannerFinalSub' : 'siege.bannerSub', { a: playerName(a.n), d: playerName(d.n) }) : '', final ? 'var(--gold)' : '#ff8a4a');
        sfx.fanfare();
        break;
      }
      case 'duel_intro': {
        const d = st.duel;
        const a = d ? st.players.get(d.a) : null;
        const b = d ? st.players.get(d.b) : null;
        hud.showBanner(t('banner.duel'), a && b ? t('banner.vs', { a: playerName(a.n), b: playerName(b.n) }) : '', '#ff7a5a');
        sfx.fanfare();
        break;
      }
      case 'gameover':
        if (st.result?.win) {
          sfx.victory();
          steam.achieve('DRAGON_SLAYER');
        } else sfx.defeat();
        clearSession();
        markRun(null);
        // Победа — продолжать нечего; отряд погиб — остаётся начало этой волны
        if (this.point) {
          if (st.result?.win) dropAuto(this.point.id);
          else rewindAuto(this.point.id);
        }
        if (!this.overEl) {
          this.overEl = this.makeOver();
          this.ui.appendChild(this.overEl);
        }
        break;
    }
    this.placeCalmPause();
    void prev;
  }

  private makeOver(): HTMLElement {
    const s = this.point;
    // Одиночная игра: поражение — не конец, волну можно начать заново
    const retry = s && !this.st.result?.win && this.conn?.local ? { round: s.rd, go: () => this.resumeSave({ key: '', auto: true, t: 0, net: false, me: this.st.me?.c ?? s.H[0].c, s }, false) } : null;
    return overScreen(this.st, () => this.leave(), retry);
  }

  /** Экраны без боевого интерфейса и кнопок. */
  private static noHud(ph: Phase): boolean {
    return ph === 'tavern' || ph === 'town' || ph === 'siege_prep' || ph === 'siege_shop' || ph === 'perk';
  }

  private openPerks() {
    this.perkUi?.dispose();
    this.perkUi = new PerkUi((id) => {
      this.conn?.send({ t: 'perk', id });
      this.haptic(ImpactStyle.Medium);
    });
    this.ui.appendChild(this.perkUi.el);
  }

  /** Лавка: в таверне или у торговца после осады. */
  private makeTavern(): TavernUi {
    return new TavernUi((id) => this.conn?.send({ t: 'buy', id }), (v) => this.conn?.send({ t: 'ready', v }), this.st.phase === 'siege_shop' ? 'siege' : 'tavern');
  }

  private makeTownUi(prep = this.st.phase === 'siege_prep'): TownUi {
    const plaza = this.st.phase === 'world';
    return new TownUi(
      (b) => this.conn?.send({ t: 'upgrade', b }),
      (v) => {
        if (!plaza) this.conn?.send({ t: 'ready', v });
        else this.closeWorldUi();
      },
      (b) => this.engine.highlightBuilding(b),
      prep ? 'prep' : plaza ? 'plaza' : 'town',
      (id) => this.conn?.send({ t: 'target', id }),
    );
  }

  /** Закрыть окно улучшений на площади или лавку торговца (открытый мир). */
  private closeWorldUi() {
    if (this.st.phase === 'world' && this.townUi) {
      this.townUi.el.remove();
      this.townUi = null;
      this.engine.highlightBuilding(null);
    }
    this.shopUi?.el.remove();
    this.shopUi = null;
  }

  /**
   * Открытый мир: у площади своего города — кнопка «Открыть улучшения», у рыночной лавки любого города —
   * «Торговец». Окна сами не открываются; ушёл из зоны — окно закрывается.
   */
  private updatePlaza() {
    const st = this.st;
    const me = st.me;
    if (st.phase !== 'world') return;
    const world = this.hud && me?.al ? this.currentWorld() : null;
    let plazaOn = false;
    let shopOn = false;
    if (world && me) {
      const plaza = cityPlaza(world, [...st.players.keys()].indexOf(me.id));
      // Сервер разрешает улучшать в пределах PLAZA.r + 0.6 — кнопку показываем чуть ближе к центру
      plazaOn = !!plaza && Math.hypot(me.x - plaza.x, me.z - plaza.z) <= PLAZA.r;
      for (let i = 0; i < (world.cities?.length ?? 0) && !shopOn; i++) {
        const m = cityMerchant(world, i);
        shopOn = !!m && Math.hypot(me.x - m.x, me.z - m.z) <= MERCHANT.r;
      }
    }
    if (!plazaOn && this.townUi) {
      this.townUi.el.remove();
      this.townUi = null;
      this.engine.highlightBuilding(null);
    }
    if (!shopOn && this.shopUi) {
      this.shopUi.el.remove();
      this.shopUi = null;
    }
    const open = !!this.shopUi || !!this.townUi;
    if (!this.actBox) {
      if (!plazaOn && !shopOn) return;
      this.actBox = el(`<div class="act-box">
        <button class="btn act" data-act="plaza" hidden>🏰 ${t('town.openUpgrades')}<kbd>E</kbd></button>
        <button class="btn act" data-act="shop" hidden>💰 ${t('merchant.open')}<kbd>G</kbd></button>
      </div>`);
      onTap(this.actBox.querySelector<HTMLElement>('[data-act="plaza"]')!, () => {
        if (this.townUi) return;
        this.closeWorldUi();
        this.townUi = this.makeTownUi();
        this.ui.appendChild(this.townUi.el);
        sfx.whoosh();
      });
      onTap(this.actBox.querySelector<HTMLElement>('[data-act="shop"]')!, () => {
        if (this.shopUi) return;
        this.closeWorldUi();
        this.shopUi = new TavernUi((id) => this.conn?.send({ t: 'buy', id }), () => this.closeWorldUi(), 'merchant', () => this.conn?.send({ t: 'reroll' }));
        this.ui.appendChild(this.shopUi.el);
        sfx.bell();
      });
      this.ui.appendChild(this.actBox);
    }
    // Пока открыто окно — управление спрятано (как в таверне), иначе кнопки умений лезут поверх окна
    if (this.controls) {
      const cd = open ? 'none' : '';
      if (this.controls.el.style.display !== cd) {
        if (open) this.controls.release();
        this.controls.el.style.display = cd;
      }
    }
    const disp = (plazaOn || shopOn) && !open ? '' : 'none';
    if (this.actBox.style.display !== disp) this.actBox.style.display = disp;
    const pb = this.actBox.querySelector<HTMLElement>('[data-act="plaza"]')!;
    const sb = this.actBox.querySelector<HTMLElement>('[data-act="shop"]')!;
    if (pb.hidden !== !plazaOn) pb.hidden = !plazaOn;
    if (sb.hidden !== !shopOn) sb.hidden = !shopOn;
  }

  /** Карта текущей фазы (для предсказания движения): волна, открытый мир или поле осады. */
  private worldKey = '';
  private worldNow(): WD {
    const st = this.st;
    const sg = st.snap?.sg;
    const def = sg ? st.players.get(sg.d)?.town : null;
    return phaseWorld(st.seed, st.round, st.phase, def);
  }
  private currentWorld(): WD | null {
    const st = this.st;
    const sg = st.snap?.sg;
    const def = sg ? st.players.get(sg.d)?.town : null;
    const kind = st.phase === 'world' ? 'open' : sg && st.phase.startsWith('siege') && st.phase !== 'siege_prep' ? 'siege' : st.round >= LAIR_ROUND ? 'lair' : 'island';
    const key = `${st.seed}|${kind}|${kind === 'siege' ? `${sg!.d}|${def?.walls}|${def?.towers}|${def?.trebuchet}` : ''}`;
    if (key !== this.worldKey || !this.world) {
      this.worldKey = key;
      this.world = this.worldNow();
    }
    return this.world;
  }

  /** Сдвигаем 3D-сцену таверны так, чтобы герои были видны между лавкой и панелью героя. */
  private updateTavernShift() {
    this.placeCalmPause();
    const panel = this.townUi?.el.querySelector('.town-panel');
    if (panel) {
      const w = window.innerWidth;
      this.engine.tavernLeft = 0;
      this.engine.tavernRight = window.innerWidth < window.innerHeight ? 0 : Math.min(0.55, 1 - panel.getBoundingClientRect().left / w);
      return;
    }
    const shop = this.tavernUi?.el.querySelector('.shop');
    const side = this.tavernUi?.el.querySelector('.side');
    if (!shop || !side || window.innerWidth < window.innerHeight) {
      this.engine.tavernLeft = this.engine.tavernRight = 0;
      return;
    }
    const w = window.innerWidth;
    this.engine.tavernLeft = Math.min(0.7, shop.getBoundingClientRect().right / w);
    this.engine.tavernRight = Math.min(0.4, 1 - side.getBoundingClientRect().left / w);
  }

  /** Таверна, поселение, выбор карточек: боевого интерфейса нет, а пауза, сохранение и выход нужны и здесь. */
  private placeCalmPause() {
    const ph = this.st.phase;
    if (this.screen !== 'game' || !App.noHud(ph)) {
      this.calmPause?.remove();
      this.calmPause = null;
      return;
    }
    if (!this.calmPause?.isConnected) {
      this.calmPause = el(`<div class="icon-btn tap calm-pause" role="button" aria-label="${t('pause.menu')}">❚❚</div>`);
      onTap(this.calmPause, () => this.pauseButton());
    }
    // Под затемнением паузы и меню, но поверх экрана фазы
    const over = this.ui.querySelector('.pause-ov, .modal');
    if (over) over.before(this.calmPause);
    else this.ui.appendChild(this.calmPause);
    // В таверне — рядом с лавкой, в остальных местах свободен угол
    const shop = window.innerWidth > window.innerHeight ? this.tavernUi?.el.querySelector('.shop') : null;
    this.calmPause.style.left = shop ? `${Math.round(shop.getBoundingClientRect().right + 8)}px` : '';
  }
  private calmPause: HTMLElement | null = null;

  /** Музыка и шум места для фазы игры. */
  private score(ph: Phase) {
    const sg = this.st.snap?.sg;
    const me = this.st.myId;
    // Осада кончилась: победителю — победный выход. Третьему, который смотрел, — тоже
    const won = ph === 'siege_end' ? !sg || (me !== sg.a && me !== sg.d) || me === this.siegeWon : !!this.st.result?.win;
    const c = cue(ph, this.st.round, { final: sg?.k === 'final', won });
    sfx.music(c.kind, c.opt);
    sfx.place(c.place);
  }
  /** Кто выиграл последнюю осаду. */
  private siegeWon = '';

  /** Как слышно событие: громкость — по расстоянию до своего героя, сторона — по месту на экране. */
  private where(x: number, z: number, far = 30): Spot {
    const at = this.engine.heroPos(this.st.myId);
    if (!at) return { v: 0.6, p: 0 };
    return { v: Math.max(0, 1 - Math.hypot(at.x - x, at.z - z) / far), p: Math.max(-1, Math.min(1, (x - at.x) / 16)) };
  }

  /** Звук удара: свои — в полную силу, чужие и дальние — тише. У каждого героя — свой голос. */
  private hitSound(e: Extract<GameEvent, { e: 'dmg' }>) {
    const me = this.st.myId;
    const at = this.where(e.x, e.z, 26);
    const hero = e.by ? this.st.players.get(e.by) : undefined;
    if (!hero) return sfx.hit({ v: at.v * (e.tp === 'm' ? 0.2 : 0.45), p: at.p });
    const mob = e.tp === 'm' ? this.engine.mobKind(Number(e.id)) : null;
    const foe = e.tp === 'p' ? this.st.players.get(String(e.id)) : undefined;
    const body = mob ? BODY[mob] : foe ? HERO_BODY[foe.c] : 'armor';
    const mine = e.by === me;
    sfx.strike(hero.c, this.engine.heroHitKind(e.by!), body, e.c, mine, !!e.b, at, !!mob && PUSH[mob] < 0.3);
    if (mob && (e.c || Math.random() < 0.22)) sfx.yelp(mob, { v: at.v * (mine ? 1 : 0.45), p: at.p });
    if (e.c && mine && mob) this.haptic(ImpactStyle.Light);
  }

  private handleEvents(events: GameEvent[]) {
    const hud = this.hud;
    if (!hud) return;
    const me = this.st.myId;
    for (const e of events) {
      switch (e.e) {
        case 'dmg': {
          const mine = e.tp === 'p' && e.id === me;
          // Число и звук — в миг касания клинка, вместе с искрами
          const show = () => {
            hud.float(String(e.v), e.c ? 'crit' : e.tp === 'p' ? 'hurt' : '', e.x, 2.2, e.z, e.c ? 1.0 : 0.8);
            if (mine) {
              sfx.hurt();
              this.haptic(ImpactStyle.Medium);
            } else this.hitSound(e);
          };
          const wait = this.engine.hitDelay(e);
          if (wait > 0.016) window.setTimeout(show, wait * 1000);
          else show();
          break;
        }
        case 'dodge': {
          // Маленькая надпись сбоку от героя — там, где появилось бы число урона, но не поверх других цифр
          const mine = e.id === me;
          const at = this.where(e.x, e.z, 26);
          hud.dodge(e.id, t('hud.dodge'), e.x, e.z, mine);
          sfx.dodge(mine, at);
          break;
        }
        case 'gold':
          if (e.pid === me) {
            const p = this.engine.heroPos(me);
            hud.float(`${e.v > 0 ? '+' : ''}${e.v} 💰`, 'gold', p ? p.x : e.x, 2.8, p ? p.z : e.z, 1.2);
            if (e.why) hud.toast(t('toast.gold', { why: tServer(e.why), v: `${e.v > 0 ? '+' : ''}${e.v}` }), e.v > 0 ? 'gold' : 'bad');
            setTimeout(() => sfx.coin(), e.why ? 0 : 450);
          }
          break;
        case 'msg':
          // Кто с кем бьётся, крупно написано на заставке дуэли — не повторять
          if (e.k !== 'm.duel') hud.toast(tServer(e.k, e.p), e.kind);
          break;
        case 'upgrade':
          if (e.pid === me) {
            sfx.build();
            this.townUi?.flash(e.b);
            this.tavernToast(t('town.upgraded', { b: t(`b.${e.b}` as UiKey), n: e.lvl }));
          }
          break;
        case 'buy': {
          const p = this.st.players.get(e.pid);
          if (e.pid === me) sfx.buy();
          else this.tavernToast(t('toast.bought', { name: playerName(p?.n ?? '?'), item: e.tpl ? itemName(e.tpl, e.rarity as Rarity) : e.name }));
          break;
        }
        case 'cast': {
          const p = this.st.players.get(e.pid);
          if (!p) break;
          const own = e.pid === me;
          const at = own ? { v: 1, p: 0 } : this.where(p.x, p.z, 40);
          if (e.s === 4) {
            sfx.pathCast(p.pt as PathId, { v: own ? 1 : 0.6 * Math.max(0.2, at.v), p: at.p });
            if (own) this.haptic(ImpactStyle.Heavy);
          } else if (e.s === 0) sfx.attack(p.c, this.engine.heroWeapon(e.pid), this.engine.heroHitKind(e.pid), own, at);
          else sfx.skill(CLASSES[p.c].skills[e.s].id, own, at);
          break;
        }
        case 'fx':
          sfx.fxEvent(e.k === 'purse' && e.r ? 'purse3' : e.k, this.where(e.x, e.z, 34), e.k === 'hourblade' || e.k === 'catleap' ? e.r : e.k === 'reaction' ? (e.rot ?? 0) : 1);
          if (e.k === 'meteor' || e.k === 'slam') this.haptic(ImpactStyle.Heavy);
          // Дракона встречает свой баннер на заставке волны
          else if (e.k === 'bossspawn' && this.st.phase === 'world') hud.showBanner(t('banner.boss'), '', '#ff5a3a');
          break;
        case 'mdie':
          sfx.mobDie(this.where(e.x, e.z));
          if (e.k === 'troll') steam.achieve('TROLL_SLAYER');
          if (e.by === me) this.haptic(ImpactStyle.Light);
          break;
        case 'combo': {
          hud.combo(e.k, e.x, e.z);
          const at = this.where(e.x, e.z);
          sfx.combo(e.k, { v: Math.max(at.v, e.a === me || e.b === me ? 0.7 : 0), p: at.p });
          if (e.a === me || e.b === me) this.haptic(ImpactStyle.Medium);
          break;
        }
        case 'raise':
          sfx.raise();
          if (e.pid === me || e.by === me) this.haptic(ImpactStyle.Heavy);
          break;
        case 'perk':
          if (e.pid !== me) sfx.click();
          break;
        case 'pdie':
          if (e.pid === me) {
            this.controls?.releaseSkills();
            sfx.death();
            this.haptic(ImpactStyle.Heavy);
          }
          break;
        case 'respawn':
          if (e.pid === me) sfx.respawn();
          break;
        case 'siege': {
          const a = this.st.players.get(e.a);
          const d = this.st.players.get(e.d);
          const sub = a && d ? (e.win ? t('over.siegeWin', { a: playerName(a.n), d: playerName(d.n) }) : t('over.siegeHeld', { a: playerName(a.n), d: playerName(d.n) })) : '';
          const good = (e.win && e.a === me) || (!e.win && e.d === me);
          hud.showBanner(e.win ? t('siege.won') : t('siege.held'), sub, good ? '#8aff7a' : e.a === me || e.d === me ? '#ff7a6a' : 'var(--gold)');
          this.siegeWon = e.win ? e.a : e.d;
          this.score(this.st.phase);
          if (good) sfx.victory();
          break;
        }
        case 'duel': {
          sfx.cheer();
          const w = e.winner ? this.st.players.get(e.winner) : null;
          if (!w) hud.showBanner(t('banner.draw'), '', '#fff');
          else if (e.winner === me) {
            hud.showBanner(t('banner.win'), t('banner.goldPlus', { n: e.win }), '#8aff7a');
            steam.achieve('DUEL_WINNER');
          }
          else if (e.a === me || e.b === me) hud.showBanner(t('banner.lose'), e.lose ? t('banner.goldMinus', { n: e.lose }) : '', '#ff7a6a');
          else hud.showBanner(t('banner.winner', { name: playerName(w.n) }), '', 'var(--gold)');
          break;
        }
      }
    }
  }

  private tavernToast(text: string) {
    const host = this.tavernUi?.el ?? this.townUi?.el ?? this.cupWait?.el;
    if (!host) return;
    const t = el(`<div class="toast gold" style="position:absolute;left:50%;top:12px;transform:translateX(-50%);z-index:5">${text.replace(/</g, '&lt;')}</div>`);
    host.appendChild(t);
    // Узкий экран: строка — внизу, между лавкой и героем, а не поверх паузы и счёта золота
    const shop = host.querySelector('.shop')?.getBoundingClientRect(), side = host.querySelector('.side')?.getBoundingClientRect();
    if (shop && side && innerHeight < 460 && side.left - shop.right > 90) {
      Object.assign(t.style, { top: 'auto', bottom: '14px', left: `${(shop.right + side.left) / 2 - host.getBoundingClientRect().left}px`, maxWidth: `${side.left - shop.right - 12}px`, fontSize: '11px' });
    }
    setTimeout(() => t.remove(), 3000);
  }

  // ------------------------------------------------------------------ умения и предсказание

  private syncCooldowns() {
    const me = this.st.me;
    if (!me) return;
    for (let i = 0; i < 5; i++) {
      // Учитываем «полёт» сообщения: локальный откат не меньше серверного
      this.cdLeft[i] = Math.max(0, (me.cd[i] ?? 0) - (this.conn?.rtt ?? 0) / 2);
    }
  }

  private cast(s: number, dx: number, dz: number, d: number) {
    const me = this.st.me;
    if (!me || !me.al || this.cdLeft[s] > 0.02 || this.castGuard[s] > 0) return;
    if (!canMovePhase(this.st.phase)) return;
    if (this.isPaused()) return;
    if (me.st.includes('s') || me.st.includes('f')) return;
    const def: SkillDef | undefined = s === 4 ? PATHS[me.pt as PathId]?.skill : CLASSES[me.c].skills[s];
    if (!def) return;
    this.conn?.send({ t: 'cast', s, dx, dz, d });
    this.castGuard[s] = 0.12;
    if ((dx || dz) && this.pred && def.aim !== 'self') {
      this.pred.rot = Math.atan2(dx, dz);
      this.faceT = 0.45;
    }
  }

  private reconcile(s: Snapshot) {
    const me = s.P.find((p) => p.id === this.st.myId);
    // Открытый мир и осада тоже: без предсказания герой двигался бы только по снимкам (20 раз в секунду) — рывками
    const movable = me && me.al && !me.st.includes('d') && !me.st.includes('x') && canMovePhase(s.ph);
    if (!me || !movable) {
      this.pred = null;
      this.engine.pred = null;
      this.hist = [];
      return;
    }
    if (!this.pred) {
      this.pred = { x: me.x, z: me.z, rot: me.r, moving: 0 };
      this.drift.x = this.drift.z = this.fixed.x = this.fixed.z = 0;
      this.hist = [];
      this.engine.pred = this.pred;
      return;
    }
    // Где мы были, когда сервер считал этот тик. Он проходит весь шаг в начале тика, поэтому в среднем на полтика впереди
    const at = this.engine.clock.timeOf(s.tick) - (this.conn?.rtt ?? 0) * 1000 + 25;
    const h = this.hist;
    if (h.length < 2) return;
    let i = h.length - 1;
    while (i > 1 && h[i - 1].t > at) i--;
    const a = h[i - 1];
    const b = h[i];
    const k = Math.max(-1, Math.min(4, (at - a.t) / Math.max(1, b.t - a.t)));
    this.drift.x = me.x - (a.x + (b.x - a.x) * k + this.fixed.x);
    this.drift.z = me.z - (a.z + (b.z - a.z) * k + this.fixed.z);
    if (Math.hypot(this.drift.x, this.drift.z) > 2.5) {
      this.pred.x = me.x;
      this.pred.z = me.z;
      this.hist = [];
      this.drift.x = this.drift.z = 0;
    }
  }

  /**
   * Поправка расчёта к серверу. Мелкие расхождения (до полутика пути) — обычное дело: их не трогаем, иначе бег дрожит.
   * Остальное убираем плавно, добавляя к скорости не больше пятой части; большую ошибку — быстрее.
   */
  private settle(p: { x: number; z: number }, sp: number, ml: number, dt: number) {
    const d = this.drift;
    const err = Math.hypot(d.x, d.z);
    const free = ml > 0.1 ? 0.2 : 0.1;
    if (err <= free) return;
    const v = Math.min((err - free) * 4, sp * 0.2) + Math.max(0, err - 0.8) * 6;
    const m = Math.min(1, (v * dt) / err);
    p.x += d.x * m;
    p.z += d.z * m;
    this.fixed.x += d.x * m;
    this.fixed.z += d.z * m;
    d.x -= d.x * m;
    d.z -= d.z * m;
  }

  private predict(dt: number) {
    const me = this.st.me;
    const p = this.pred;
    if (!me || !p || !this.controls) return;
    const mv = this.controls.move;
    const sp = me.sp;
    const pos = { x: p.x + mv.x * sp * dt, z: p.z + mv.z * sp * dt };
    const arena = isArenaPhase(this.st.phase);
    const world = arena ? null : this.currentWorld();
    let obs = world?.obstacles ?? [];
    // Ворота разбиты — проход открыт (на сервере препятствие уже убрано)
    if (world?.kind === 'siege' && !(this.st.snap?.S ?? []).some((n) => n.k === 'gate')) obs = obs.filter((o) => o.kind !== 'gate');
    resolveCollision(pos, PLAYER_RADIUS, arena ? ARENA_OBSTACLES : obs, arena ? ARENA_RADIUS : world?.radius ?? 33);
    // Боссы — сплошные: сервер не даёт их сдвинуть, предсказание тоже упирается в них
    const bosses = (this.st.snap?.M ?? []).filter((m) => MOBS[m.k]?.boss);
    if (bosses.length) resolveCollision(pos, PLAYER_RADIUS, bosses.map((m) => ({ x: m.x, z: m.z, r: MOBS[m.k].radius - PLAYER_RADIUS * 0.1, kind: 'rock' as const, variant: 0, scale: 1, rot: 0 })), arena ? ARENA_RADIUS : world?.radius ?? 33);
    p.x = pos.x;
    p.z = pos.z;
    const ml = Math.hypot(mv.x, mv.z);
    const now = performance.now();
    this.hist.push({ t: now, x: p.x - this.fixed.x, z: p.z - this.fixed.z });
    while (this.hist.length && this.hist[0].t < now - 1500) this.hist.shift();
    this.settle(p, sp, ml, dt);
    p.moving = sp > 0 ? ml : 0;
    this.faceT -= dt;
    if (ml > 0.1 && sp > 0 && this.faceT <= 0) p.rot = Math.atan2(mv.x, mv.z);
  }

  private sendInput() {
    if (!this.conn || !this.controls) return;
    const mv = this.controls.move;
    const now = performance.now();
    const ago = now - this.sentInput.t;
    // Сервер считает раз в 50 мс — чаще слать незачем. Начало, остановка и резкий поворот уходят сразу, а мелкие
    // повороты джойстика (3–8 градусов) собираются по 100 мс: путь от этого меняется на сантиметры
    const stop = !mv.x && !mv.z;
    const was = !this.sentInput.mx && !this.sentInput.mz;
    const turn = Math.max(Math.abs(mv.x - this.sentInput.mx), Math.abs(mv.z - this.sentInput.mz));
    const changed = stop !== was || this.conn.local ? ago > 33 && (stop !== was || turn > 0.05) : turn > 0.15 ? ago > 49 : turn > 0.05 && ago > 99;
    // Соединение доставляет всё по порядку, поэтому повтор — лишь страховка (в том числе после переподключения)
    const again = ago > (stop ? 5000 : 1000) && canMovePhase(this.st.phase);
    if (changed || again) {
      this.conn.send({ t: 'in', mx: Math.round(mv.x * 100) / 100, mz: Math.round(mv.z * 100) / 100 });
      this.sentInput = { mx: mv.x, mz: mv.z, t: now };
    }
  }

  // ------------------------------------------------------------------ цикл

  /** Крошечный индикатор пинга в левом верхнем углу. */
  private startPing() {
    const badge = el(`<div class="ping"></div>`);
    document.body.appendChild(badge);
    // Трогаем DOM только при изменениях: лишние мутации мешают касаниям на iOS
    const set = (text: string, cls: string, show: boolean) => {
      const d = show ? '' : 'none';
      if (badge.style.display !== d) badge.style.display = d;
      if (badge.textContent !== text) badge.textContent = text;
      if (badge.className !== cls) badge.className = cls;
    };
    const tick = () => {
      const c = this.conn;
      if (!c) return set('', 'ping', false);
      if (c.local) return set(t('ping.solo'), 'ping solo', true);
      const ms = Math.round(c.rtt * 1000);
      set(t('ping.ms', { n: ms }), `ping ${ms < 90 ? '' : ms < 180 ? 'mid' : 'bad'}`, true);
    };
    tick();
    setInterval(tick, 500);
  }

  /** Сколько секунд игра стоит на паузе и когда рисовали последний кадр. */
  private still = 0;
  private drawn = 0;

  private loop(t: number) {
    // Следующий кадр планируем сразу: случайная ошибка в кадре не должна заморозить игру
    requestAnimationFrame((tt) => this.loop(tt));
    try {
      const calm = this.screen !== 'game' || ['perk', 'tavern', 'town', 'siege_prep', 'siege_shop', 'gameover'].includes(this.st.phase);
      if (!this.engine.res.due(t, calm || this.settings.eco)) return;
      this.frame(t);
    } catch (e) {
      reportOnce('кадр', e);
    }
  }

  private frame(t: number) {
    // При съёмке на медленном рендере кадр длинный — эффекты должны успевать за симуляцией
    const realDt = Math.min(this.engine.res.lock ? 0.5 : 0.05, (t - this.last) / 1000);
    const sinceLast = Math.min(1, (t - this.last) / 1000);
    this.last = t;
    // На паузе замирает всё: анимации, эффекты, предсказание движения, перезарядки
    const paused = this.isPaused();
    const dt = paused ? 0 : realDt;
    if (this.voyage) {
      this.voyage.update(sinceLast);
      // Под картой сцену не рисуем: всё время кадра — на сборку мира
      if (this.voyage?.covers) return;
    }
    if (this.screen === 'game') {
      this.updatePauseOverlay();
      this.controls?.update();
      this.predict(dt);
      this.sendInput();
      for (let i = 0; i < 5; i++) {
        this.cdLeft[i] = Math.max(0, this.cdLeft[i] - dt);
        this.castGuard[i] = Math.max(0, this.castGuard[i] - dt);
      }
      const me = this.st.me;
      if (me && this.controls) this.controls.setCooldowns(this.cdLeft, me.cdm);
      this.hud?.update(realDt, this.st, this.cdLeft);
      this.perkUi?.update(this.st);
      this.tavernUi?.update(this.st);
      this.cupWait?.update(this.st);
      this.updatePlaza();
      this.townUi?.update(this.st);
      this.shopUi?.update(this.st);
    }
    // Место одиночной игры запоминаем и по ходу: если телефон закроет страницу, пропадёт не больше PLACE_EVERY
    if (this.conn?.local && !paused && t - this.placeAt > PLACE_EVERY) {
      this.placeAt = t;
      this.keepPlace();
    }
    // На паузе картинка не меняется: последний кадр остаётся на экране, перерисовываем изредка — на случай покупок,
    // смены настроек и размера окна. Экран и так держит кадр, а видеокарта отдыхает.
    this.still = paused && this.screen === 'game' ? this.still + realDt : 0;
    if (this.still > 0.3 && !this.engine.stale && !this.engine.res.lock) {
      if (t - this.drawn < 400) return;
    }
    this.drawn = t;
    // Следующую сцену (таверна, поселение, арена, логово…) готовим понемногу, пока вокруг спокойно
    if (this.screen !== 'menu' && this.conn) this.engine.prepare(this.st);
    this.engine.frame(dt, t);
  }
}

// Лица — до первой модели героя: всё это время на экране карта загрузки
void loadFaces().then(() => new App());
