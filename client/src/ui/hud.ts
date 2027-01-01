import { CLASSES, DRAGON_ROUND, GATE_ARC, MAX_ROUNDS, MOBS, PATHS, PLAZA, REVIVE_R, WALL_C, WALL_R, isPvpRound, isSiegePhase, roundsToPvp, type ComboId, type MobKind, type MobSnap, type PathId, type WorldData } from '@game/shared';
import { siegeName } from './cup';
import { phaseWorld } from '../render/worlds';
import type { ClientState } from '../net/state';
import type { Engine } from '../render/engine';
import { CLASS_BG, el, esc } from './dom';
import { mobName, playerName, t, type UiKey } from '../i18n';
import { COIN, SWORDS, classIcon } from './icons';
import { comboIcon, pathIcon } from './perkIcons';
import { fullscreenButton } from './fullscreen';

interface Floater {
  el: HTMLElement;
  x: number;
  y: number;
  z: number;
  t: number;
  dur: number;
  vx: number;
  big?: boolean; row?: number;
}

/** Цвет полосы босса; кого здесь нет — полосы не получает. */
const BOSS_COLOR: Partial<Record<MobKind, string>> = { spider: '#b45cff', necro: '#3fe07a', dawn: '#ffc23a', dusk: '#7d6bff', troll: '#ff5a3a', ogre: '#ff8a3a', treant: '#7ac83a', dragon: '#ff3a2a' };
const COMBO_COLOR: Record<ComboId, string> = { shatter: '#9fe8ff', steam: '#eaf4f8', wildfire: '#ff9a3a', arc: '#ffe14a', hunt: '#ffb070' };
/** Сколько рыцарь-близнец стоит на колене (BOSS.down на сервере). */
const DOWN_TIME = 10;

interface BossBar {
  el: HTMLElement;
  key: string;
  downAt: number;
}

/** Игровой интерфейс поверх 3D: здоровье, золото, раунд, команда, мини-карта, сообщения. */
export class Hud {
  readonly el: HTMLElement;
  private engine: Engine;
  private floaters: Floater[] = [];
  private pool: HTMLElement[] = [];
  private flBox: HTMLElement;
  private toastBox: HTMLElement;
  private banner: HTMLElement;
  private mini: HTMLCanvasElement;
  private miniCtx: CanvasRenderingContext2D;
  private world: WorldData | null = null;
  private worldSeed = "";
  private lastGold = -1;
  private teamKey = '';
  private scr = { x: 0, y: 0, vis: false };
  /** Статичный слой мини-карты (остров, деревья) рисуется один раз. */
  private miniBase: HTMLCanvasElement | null = null;
  private miniT = 0;
  private qCache = new Map<string, HTMLElement>();
  private lastVals = new Map<string, string>();
  private bars = new Map<number, BossBar>();
  private tips = new Map<string, HTMLElement>();

  /** querySelector с кэшем — update() вызывается каждый кадр. */
  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    let e = this.qCache.get(sel);
    if (!e || !e.isConnected) {
      e = this.el.querySelector(sel) as HTMLElement;
      this.qCache.set(sel, e);
    }
    return e as T;
  }

  /** Пишем в DOM только при изменении значения (меньше перерисовок). */
  private set(key: string, val: string, apply: (v: string) => void) {
    if (this.lastVals.get(key) === val) return;
    this.lastVals.set(key, val);
    apply(val);
  }
  onPause: () => void = () => {};

  constructor(engine: Engine) {
    this.engine = engine;
    this.el = el(`
      <div class="hud">
        <div class="floaters"></div>
        <div class="me-box">
          <div class="portrait"></div>
          <div class="bars">
            <div class="bar"><i class="lag"></i><i class="hp"></i><i class="sh"></i><span></span></div>
            <div class="gold-box"><span class="coin">${COIN}</span><b>0</b></div>
          </div>
        </div>
        <div class="panel round-box">
          <div class="rt"></div>
          <div class="rs"></div>
          <div class="mobbar"><i></i></div>
        </div>
        <div class="team">
          <div class="row" style="gap:6px">
            <canvas class="minimap" width="160" height="160"></canvas>
            <div class="icon-btn tap" id="pause">❚❚</div>
          </div>
          <div class="mates" style="display:flex;flex-direction:column;gap:5px;align-items:flex-end"></div>
        </div>
        <div class="boss-bars"></div>
        <div class="raise-tips"></div>
        <div class="toasts"></div>
        <div class="banner"></div>
        <div class="respawn" style="display:none"></div>
        <div class="duel-vs" style="display:none"></div>
        <div class="panel spectate" style="display:none">${t('hud.spectate')}</div>
      </div>`);
    this.flBox = this.el.querySelector('.floaters')!;
    this.toastBox = this.el.querySelector('.toasts')!;
    this.banner = this.el.querySelector('.banner')!;
    this.mini = this.el.querySelector('.minimap')!;
    this.miniCtx = this.mini.getContext('2d')!;
    this.el.querySelector('#pause')!.addEventListener('click', () => this.onPause());
    const fs = fullscreenButton('icon-btn tap', true, (t) => this.toast(t, 'info'));
    if (fs) this.el.querySelector('#pause')!.before(fs);
  }

  /** long — заставка босса: правило надо успеть прочитать. */
  showBanner(text: string, sub = '', color = 'var(--gold)', long = false) {
    this.banner.innerHTML = `${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
    this.banner.style.color = color;
    this.banner.classList.remove('show');
    this.banner.classList.toggle('long', long);
    void this.banner.offsetWidth;
    this.banner.classList.add('show');
  }

  toast(text: string, kind = 'info') {
    const t = el(`<div class="toast ${kind}">${esc(text)}</div>`);
    this.toastBox.appendChild(t);
    while (this.toastBox.children.length > 4) this.toastBox.firstElementChild!.remove();
    setTimeout(() => t.remove(), 3300);
  }

  /** Всплывающее число/текст над точкой мира. */
  float(text: string, cls: string, x: number, y: number, z: number, dur = 0.9) {
    if (this.floaters.length > 40) return;
    // Цифры урона за пределами экрана не создаём
    this.engine.worldToScreen(x, y, z, this.scr);
    if (!this.scr.vis || this.scr.x < -40 || this.scr.y < -40 || this.scr.x > this.engine.viewW + 40 || this.scr.y > this.engine.viewH + 40) return;
    const e = this.pool.pop() ?? document.createElement('div');
    e.className = `fl ${cls}`;
    e.textContent = text;
    e.style.opacity = '1';
    this.flBox.appendChild(e);
    // Место найдёт ближайший кадр; до него — за краем, а не в углу экрана
    e.style.transform = 'translate(-999px, 0)';
    this.floaters.push({ el: e, x, y, z, t: 0, dur, vx: (Math.random() - 0.5) * 30 });
  }

  /** Увернулся: маленькое слово сбоку от героя. Под числами урона и не чаще двух раз в секунду на героя — чтобы ничего не закрывать. */
  dodge(id: string, text: string, x: number, z: number, mine: boolean) {
    const now = performance.now();
    if (now - (this.dodgeAt.get(id) ?? -1e9) < 450) return;
    this.dodgeAt.set(id, now);
    const n = this.floaters.length;
    this.float(text, mine ? 'dodge' : 'dodge far', x, 1.5, z, 0.65);
    const f = this.floaters[n];
    if (!f) return;
    this.dodgeSide = -this.dodgeSide;
    f.vx = this.dodgeSide * 46;
    this.flBox.prepend(f.el);
  }
  private dodgeAt = new Map<string, number>();
  private dodgeSide = 1;

  /** Связка двух героев: маленькая строка «значок + название» над местом удара. */
  combo(k: ComboId, x: number, z: number) {
    this.float('', 'combo', x, 2.6, z, 1.2);
    const f = this.floaters[this.floaters.length - 1];
    if (!f?.el.classList.contains('combo') || f.t > 0) return;
    f.vx = 0;
    f.big = true;
    // Несколько связок подряд встают строками, а не друг на друга
    const live = this.floaters.filter((o) => o !== f && o.big && o.t < o.dur);
    f.row = live.some((o) => o.row === 0) ? 1 : 0;
    // Обе строки заняты — новая встаёт на место старшей
    if (live.length > 1) f.row = live[0].row;
    for (const o of live) if (o.row === f.row) o.t = o.dur;
    f.el.style.setProperty('--pc', COMBO_COLOR[k]);
    f.el.innerHTML = `<span class="cb">${comboIcon(k)}</span>${t(`combo.${k}` as UiKey)}`;
  }

  /** Полосы боссов: у близнецов — две, у павшего на колено — отсчёт. */
  private bossBars(st: ClientState) {
    const box = this.q('.boss-bars');
    const list: MobSnap[] = [];
    if (st.phase === 'battle' || st.phase === 'intro' || st.phase === 'world') {
      const me = st.me;
      for (const m of st.snap?.M ?? []) {
        if (!BOSS_COLOR[m.k] || m.st.includes('z')) continue;
        // В открытом мире — только тот босс, что рядом
        if (st.phase === 'world' && (!me || Math.hypot(m.x - me.x, m.z - me.z) > 20)) continue;
        list.push(m);
      }
    }
    const has = list.length > 0;
    if (this.el.classList.contains('boss') !== has) this.el.classList.toggle('boss', has);
    for (const [id, b] of this.bars)
      if (!list.some((m) => m.id === id)) {
        b.el.remove();
        this.bars.delete(id);
      }
    for (const m of list) {
      let b = this.bars.get(m.id);
      if (!b) {
        b = { el: el(`<div class="boss-bar" style="--pc:${BOSS_COLOR[m.k]}"><div class="bn"><span>${esc(mobName(m.k))}</span><span></span></div><div class="bh"><i class="lag"></i><i class="hp"></i></div><div class="bd"></div></div>`), key: '', downAt: 0 };
        this.bars.set(m.id, b);
        box.appendChild(b.el);
      }
      const down = m.a === 'down';
      if (!down) b.downAt = 0;
      else if (!b.downAt) b.downAt = performance.now();
      const left = down ? Math.max(0, DOWN_TIME - (performance.now() - b.downAt) / 1000) : 0;
      const w = down ? (left / DOWN_TIME) * 100 : Math.max(0, (m.hp / m.mhp) * 100);
      const note = down ? t('hud.down', { n: Math.ceil(left) }) : '';
      const key = `${w.toFixed(1)}|${note}`;
      if (key === b.key) continue;
      b.key = key;
      b.el.classList.toggle('down', down);
      (b.el.querySelector('.bn span:last-child') as HTMLElement).textContent = down ? '' : `${Math.ceil(w)}%`;
      b.el.querySelector('.bd')!.textContent = note;
      for (const i of b.el.querySelectorAll<HTMLElement>('.bh i')) i.style.width = `${w.toFixed(1)}%`;
    }
  }

  /** Кольцо над павшим товарищем: можно поднять. Место обновляется каждый кадр. */
  private raiseTips(st: ClientState) {
    const me = st.me;
    const on = !!me && me.al && (st.phase === 'battle' || st.phase === 'world');
    const seen = new Set<string>();
    if (on)
      for (const p of st.players.values()) {
        if (p.id === me!.id || p.al || p.st.includes('x') || (!p.con && !p.bot)) continue;
        const at = this.engine.heroPos(p.id) ?? p;
        this.engine.worldToScreen(at.x, 1.9, at.z, this.scr);
        const W = this.engine.viewW;
        const H = this.engine.viewH;
        if (!this.scr.vis || this.scr.x < 0 || this.scr.y < 0 || this.scr.x > W || this.scr.y > H) continue;
        seen.add(p.id);
        let tip = this.tips.get(p.id);
        if (!tip) {
          tip = el(`<div class="raise-tip"><svg viewBox="0 0 48 48"><circle class="bg" cx="24" cy="24" r="18"/><circle class="run" cx="24" cy="24" r="18" pathLength="100"/><path d="M24 34 C10 25 13 14 20 15 C22 15 24 17 24 19 C24 17 26 15 28 15 C35 14 38 25 24 34 Z" fill="#ff6a7a" stroke="#24161c" stroke-width="2.4"/></svg><span></span></div>`);
          this.tips.set(p.id, tip);
          this.q('.raise-tips').appendChild(tip);
        }
        const my = this.engine.heroPos(me!.id) ?? me!;
        const d = Math.hypot(my.x - at.x, my.z - at.z);
        tip.classList.toggle('idle', p.rv <= 0.01);
        (tip.querySelector('.run') as SVGElement).style.strokeDashoffset = String(100 - p.rv * 100);
        const txt = p.rv > 0.01 || d <= REVIVE_R ? '' : d < 9 ? t('hud.raiseGo') : playerName(p.n);
        const sp = tip.querySelector('span')!;
        if (sp.textContent !== txt) sp.textContent = txt;
        tip.style.transform = `translate(${this.scr.x}px, ${this.scr.y}px) translate(-50%, -100%)`;
      }
    for (const [id, tip] of this.tips)
      if (!seen.has(id)) {
        tip.remove();
        this.tips.delete(id);
      }
  }

  bumpGold() {
    const g = this.el.querySelector('.gold-box')!;
    g.classList.remove('bump');
    void (g as HTMLElement).offsetWidth;
    g.classList.add('bump');
  }

  /** Снимок, по которому интерфейс уже обновлён. */
  private seen: ClientState['snap'] = null;

  update(dt: number, st: ClientState, cdLeft: number[]) {
    void cdLeft;
    const me = st.me;
    // Плавающие числа
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.t += dt;
      const k = f.t / f.dur;
      if (k >= 1) {
        f.el.remove();
        this.pool.push(f.el);
        this.floaters.splice(i, 1);
        continue;
      }
      this.engine.worldToScreen(f.x, f.y, f.z, this.scr);
      const rise = k * 50;
      const s = k < 0.15 ? 0.6 + (k / 0.15) * 0.6 : 1.2 - Math.min(0.2, (k - 0.15) * 0.5);
      let y = this.scr.y - rise;
      let x = this.scr.x + f.vx * k;
      // Надпись связки не прячется под полосой босса и за краем
      if (f.big) {
        y = Math.max(y, Math.min(165, this.engine.viewH * 0.3)) + (f.row ?? 0) * 24;
        x = Math.max(110, Math.min(this.engine.viewW - 110, x));
      }
      f.el.style.transform = `translate(${x}px, ${y}px) translate(-50%,-50%) scale(${s})`;
      f.el.style.opacity = k > 0.7 ? String(1 - (k - 0.7) / 0.3) : '1';
    }
    this.raiseTips(st);
    // Остальное меняется только с приходом снимка (20 раз в секунду) — между ними кадры интерфейс не трогают
    this.miniT -= dt;
    if (!me || st.snap === this.seen) return;
    this.seen = st.snap;

    // Портрет и здоровье
    const portrait = this.q('.portrait')!;
    if (portrait.dataset.c !== me.c + me.pt) {
      portrait.dataset.c = me.c + me.pt;
      portrait.style.background = CLASS_BG[me.c];
      portrait.innerHTML = classIcon(me.c) + (me.pt ? `<span class="pbadge" style="--pc:${PATHS[me.pt as PathId].color}">${pathIcon(me.pt as PathId)}</span>` : '');
    }
    const hpFrac = Math.max(0, me.hp / Math.max(1, me.mhp));
    this.set('hp', `${(hpFrac * 100).toFixed(1)}%`, (v) => (this.q('.bar .hp').style.width = v));
    this.set('lag', `${(hpFrac * 100).toFixed(1)}%`, (v) => (this.q('.bar .lag').style.width = v));
    this.set('sh', `${me.sh > 0 ? (Math.min(1, me.sh / me.mhp) * 100).toFixed(1) : 0}%`, (v) => (this.q('.bar .sh').style.width = v));
    this.set('hpt', `${Math.max(0, Math.ceil(me.hp))} / ${me.mhp}`, (v) => (this.q('.bar span').textContent = v));
    if (me.g !== this.lastGold) {
      this.q('.gold-box b').textContent = String(me.g);
      if (this.lastGold >= 0 && me.g > this.lastGold) this.bumpGold();
      this.lastGold = me.g;
    }

    this.bossBars(st);

    // Раунд
    const rt = this.q('.rt')!;
    const rs = this.q('.rs')!;
    const mobbar = this.q('.mobbar')!;
    const pvp = isPvpRound(st.round);
    const sg = st.snap?.sg;
    if (st.phase === 'world' || (isSiegePhase(st.phase) && sg)) {
      // Эндгейм: таймер открытого мира или ход осады (кто кого штурмует, захват площади, время)
      const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
      if (st.phase === 'world') {
        this.set('rt', t('hud.world'), (v) => (rt.textContent = v));
        this.set('rs', t('hud.toSiege', { t: mmss(Math.max(0, st.timer)) }), (v) => (rs.textContent = v));
        this.set('mbd', 'none', (v) => (mobbar.style.display = v));
      } else {
        const a = st.players.get(sg!.a);
        const d = st.players.get(sg!.d);
        this.set('rt', siegeName(sg!.k), (v) => (rt.textContent = v));
        const role = me.id === sg!.a ? t('hud.youAttack') : me.id === sg!.d ? t('hud.youDefend') : '';
        const names = a && d ? `${playerName(a.n)} ⚔ ${playerName(d.n)}` : '';
        this.set('rs', `${role || names}${st.phase === 'siege' ? ` · ${mmss(Math.max(0, st.timer))}` : ''}`, (v) => (rs.textContent = v));
        this.set('mbd', '', (v) => (mobbar.style.display = v));
        this.set('mbw', `${(sg!.cap * 100).toFixed(1)}%`, (v) => ((mobbar.firstElementChild as HTMLElement).style.width = v));
      }
      this.set('mbc', st.phase === 'world' ? '' : 'cap', (v) => (mobbar.className = `mobbar ${v}`));
    } else {
    this.set('mbc', '', (v) => (mobbar.className = `mobbar ${v}`));
    this.set('rt', t('hud.wave', { n: st.round, max: MAX_ROUNDS }) + (pvp ? t('hud.pvp') : st.round === DRAGON_ROUND ? t('hud.dragon') : ''), (v) => (rt.textContent = v));
    // DOM трогаем только при изменениях: перерисовка каждый кадр тормозит телефон и мигает кнопками
    if (st.phase === 'battle') {
      this.set('rs', t('hud.enemiesLeft', { n: st.mobsLeft }), (v) => (rs.textContent = v));
      this.set('mbd', '', (v) => (mobbar.style.display = v));
      this.set('mbw', `${(st.mobsTotal ? (st.mobsLeft / st.mobsTotal) * 100 : 0).toFixed(1)}%`, (v) => ((mobbar.firstElementChild as HTMLElement).style.width = v));
    } else {
      this.set('mbd', 'none', (v) => (mobbar.style.display = v));
      const nextPvp = roundsToPvp(st.round + 1) + 1;
      const txt =
        st.phase === 'intro'
          ? t('hud.getReady')
          : st.phase.startsWith('duel')
            ? t('hud.duelOf', { i: (st.duel?.idx ?? 0) + 1, n: st.duel?.total ?? 0 }) + (st.phase === 'duel' ? ` · ${t('hud.sec', { n: Math.ceil(st.timer) })}` : '')
            : st.phase === 'clear'
              ? t('hud.cleared')
              : pvp || st.round >= DRAGON_ROUND - 1
                ? ''
                : t('hud.toPvp', { n: nextPvp });
      this.set('rs', txt, (v) => (rs.textContent = v));
    }
    }

    // Команда
    const mates = [...st.players.values()].filter((p) => p.id !== me.id);
    const tk = mates.map((p) => `${p.id}${p.c}${p.n}`).join();
    const matesBox = this.el.querySelector('.mates')!;
    if (tk !== this.teamKey) {
      this.teamKey = tk;
      matesBox.innerHTML = mates
        .map(
          (p) => `<div class="mate" data-id="${p.id}"><div class="mi" style="background:${CLASS_BG[p.c]}">${classIcon(p.c)}</div>
          <div style="flex:1"><div class="mn"><span>${esc(playerName(p.n))}</span><span class="g"></span></div><div class="mb"><i></i></div></div></div>`,
        )
        .join('');
    }
    for (const p of mates) {
      const m = matesBox.querySelector<HTMLElement>(`[data-id="${p.id}"]`);
      if (!m) continue;
      this.set(`mw${p.id}`, `${(p.al ? Math.max(0, (p.hp / p.mhp) * 100) : p.rv * 100).toFixed(1)}%`, (v) => ((m.querySelector('.mb i') as HTMLElement).style.width = v));
      this.set(`mg${p.id}`, `${p.g}💰`, (v) => ((m.querySelector('.g') as HTMLElement).textContent = v));
      const dead = !p.al || (!p.con && !p.bot);
      if (m.classList.contains('dead') !== dead) m.classList.toggle('dead', dead);
    }

    // Возрождение
    const resp = this.el.querySelector<HTMLElement>('.respawn')!;
    if (!me.al && (st.phase === 'battle' || st.phase === 'world' || st.phase === 'siege')) {
      this.set('respd', '', (v) => (resp.style.display = v));
      const mates = st.phase !== 'siege' && [...st.players.values()].some((p) => p.id !== me.id && p.al && (p.con || p.bot));
      const up = me.rv > 0.01;
      this.set('resp', `${Math.ceil(me.rs)}|${up}|${mates}`, () => {
        const hint = up ? `<small>${t('hud.raising')}</small><span class="rz"><i></i></span>` : mates ? `<small>${t('hud.mateFallen')}</small>` : '';
        resp.innerHTML = `${t('hud.dead')}<br><span style="font-size:20px">${t('hud.respawn', { n: Math.ceil(me.rs) })}</span>${hint}`;
      });
      if (up) {
        const bar = resp.querySelector<HTMLElement>('.rz i');
        if (bar) bar.style.width = `${Math.round(me.rv * 100)}%`;
      }
    } else this.set('respd', 'none', (v) => (resp.style.display = v));

    // Дуэль
    const spect = this.el.querySelector<HTMLElement>('.spectate')!;
    const watching = (st.phase.startsWith('duel') || isSiegePhase(st.phase)) && me.st.includes('x');
    this.set('spect', watching ? '' : 'none', (v) => (spect.style.display = v));
    this.set('spectT', isSiegePhase(st.phase) ? t('hud.siegeSpectate') : t('hud.spectate'), (v) => (spect.textContent = v));
    const vs = this.el.querySelector<HTMLElement>('.duel-vs')!;
    if (st.duel && st.phase.startsWith('duel')) {
      const a = st.players.get(st.duel.a);
      const b = st.players.get(st.duel.b);
      if (a && b) {
        const key = `${a.id}${b.id}`;
        if (vs.dataset.k !== key) {
          vs.dataset.k = key;
          vs.innerHTML = `<span class="stroke" style="color:${CLASSES[a.c].color}">${esc(playerName(a.n))}</span><span class="vs">${SWORDS}</span><span class="stroke" style="color:${CLASSES[b.c].color}">${esc(playerName(b.n))}</span>`;
        }
        this.set('vs', 'flex', (v) => (vs.style.display = v));
      }
    } else this.set('vs', 'none', (v) => (vs.style.display = v));

    // Мини-карту обновляем 10 раз в секунду — этого достаточно
    if (this.miniT <= 0) {
      this.miniT = 0.1;
      this.drawMinimap(st);
    }
  }

  private drawMiniBase(world: WorldData, W: number, sc: number): HTMLCanvasElement {
    const cv = document.createElement('canvas');
    cv.width = cv.height = W;
    const c = cv.getContext('2d')!;
    const lair = world.kind === 'lair';
    const siege = world.kind === 'siege';
    c.fillStyle = lair ? '#1a0e0c' : siege ? '#5a9a3a' : '#3a8ac0';
    c.fillRect(0, 0, W, W);
    c.translate(W / 2, W / 2);
    const R = world.kind === 'open' ? world.radius + 2.4 : 35.5;
    c.fillStyle = lair ? '#3a2a24' : '#f0dca0';
    c.beginPath();
    c.arc(0, 0, R * sc, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = lair ? '#4a3a32' : '#6fbf4a';
    c.beginPath();
    c.arc(0, 0, (R - 2) * sc, 0, Math.PI * 2);
    c.fill();
    if (siege) {
      // Площадь и кольцо стен с воротами
      c.fillStyle = '#d8c08a';
      c.beginPath();
      c.arc(PLAZA.x * sc, PLAZA.z * sc, PLAZA.r * sc, 0, Math.PI * 2);
      c.fill();
      if (world.obstacles.some((o) => o.kind === 'wall')) {
        c.strokeStyle = '#8a8078';
        c.lineWidth = 4;
        c.beginPath();
        c.arc(WALL_C.x * sc, WALL_C.z * sc, WALL_R * sc, GATE_ARC[1], GATE_ARC[0] + Math.PI * 2);
        c.stroke();
      }
    }
    for (const o of world.obstacles) {
      if (o.kind === 'city' || o.kind === 'wall' || o.kind === 'gate') continue;
      c.fillStyle =
        o.kind === 'tree' ? '#2f7a3a' : o.kind === 'pond' ? '#3a9ad0' : o.kind === 'tent' ? '#d05a3a' : o.kind === 'lava' ? '#ff6a1a' : o.kind === 'hoard' ? '#ffc93c' : o.kind === 'stalagmite' ? '#6a5a50' : '#9a9a9a';
      c.beginPath();
      c.arc(o.x * sc, o.z * sc, Math.max(1.5, o.r * sc), 0, Math.PI * 2);
      c.fill();
    }
    if (world.kind === 'open') {
      // Лагеря мобов и логова боссов
      for (const cp of world.camps ?? []) {
        c.fillStyle = cp.boss ? '#8a1a10' : '#a08050';
        c.beginPath();
        c.arc(cp.x * sc, cp.z * sc, cp.boss ? 5 : 2.5, 0, Math.PI * 2);
        c.fill();
      }
      return cv;
    }
    if (siege) return cv;
    c.fillStyle = '#b06aff';
    for (const s of world.spawns) {
      c.beginPath();
      c.arc(s.x * sc, s.z * sc, 4, 0, Math.PI * 2);
      c.fill();
    }
    return cv;
  }

  private drawMinimap(st: ClientState) {
    const c = this.miniCtx;
    const W = this.mini.width;
    const arena = st.phase.startsWith('duel');
    const sg = st.snap?.sg;
    const def = sg && isSiegePhase(st.phase) ? st.players.get(sg.d)?.town : null;
    const kind = st.phase === 'world' ? 'open' : def !== null && def !== undefined ? 'siege' : st.round >= 21 ? 'lair' : 'island';
    const R = arena ? 14 : kind === 'open' ? 84 : 36;
    const sc = W / 2 / R;
    const wk = `${st.seed}|${kind}|${kind === 'siege' ? `${sg!.d}${def!.walls}${def!.towers}${def!.trebuchet}` : ''}`;
    if (!arena && wk !== this.worldSeed) {
      this.world = phaseWorld(st.seed, st.round, st.phase, def);
      this.worldSeed = wk;
      this.miniBase = null;
    }
    c.clearRect(0, 0, W, W);
    c.save();
    c.beginPath();
    c.arc(W / 2, W / 2, W / 2, 0, Math.PI * 2);
    c.clip();
    if (!arena && this.world) {
      if (!this.miniBase) this.miniBase = this.drawMiniBase(this.world, W, sc);
      c.drawImage(this.miniBase, 0, 0);
      c.translate(W / 2, W / 2);
    } else {
      c.fillStyle = arena ? '#c8a060' : '#3a8ac0';
      c.fillRect(0, 0, W, W);
      c.translate(W / 2, W / 2);
      if (arena) {
        c.strokeStyle = '#8a7a6a';
        c.lineWidth = 6;
        c.beginPath();
        c.arc(0, 0, 12.6 * sc, 0, Math.PI * 2);
        c.stroke();
      }
    }
    const snap = st.snap;
    if (snap && this.world?.kind === 'open') {
      // Города героев в цветах хозяев
      const ps = [...st.players.values()];
      (this.world.cities ?? []).forEach((cty, i) => {
        const p = ps[i];
        if (!p) return;
        c.fillStyle = CLASSES[p.c].color;
        c.strokeStyle = '#1a1210';
        c.lineWidth = 2;
        c.beginPath();
        c.rect(cty.x * sc - 6, cty.z * sc - 6, 12, 12);
        c.fill();
        c.stroke();
      });
    }
    if (snap && !arena) {
      // Отряды и сооружения осады — в цветах хозяев
      for (const n of snap.S) {
        const owner = st.players.get(n.o);
        if (!owner || n.k === 'wolf' || n.k === 'golem' || n.k === 'totem' || n.k === 'turret' || n.k === 'chest') continue;
        c.fillStyle = CLASSES[owner.c].color;
        const big = n.k === 'tower' || n.k === 'gate' || n.k === 'treb';
        if (big) c.fillRect(n.x * sc - 3.5, n.z * sc - 3.5, 7, 7);
        else {
          c.beginPath();
          c.arc(n.x * sc, n.z * sc, 2.2, 0, Math.PI * 2);
          c.fill();
        }
      }
    }
    if (snap) {
      for (const m of snap.M) {
        const boss = MOBS[m.k]?.boss;
        c.fillStyle = m.k === 'egg' ? '#ffd23a' : boss ? '#ff2a1a' : '#e8463a';
        const r = m.k === 'dragon' ? 8 : boss ? 5 : m.k === 'spiderling' ? 1.8 : 2.5;
        c.beginPath();
        c.arc(m.x * sc, m.z * sc, r, 0, Math.PI * 2);
        c.fill();
      }
    }
    for (const p of st.players.values()) {
      if (!p.al || p.st.includes('x') || (!p.con && !p.bot)) continue;
      const pos = p.id === st.myId ? this.engine.heroPos(p.id) : null;
      const x = (pos ? pos.x : p.x) * sc;
      const z = (pos ? pos.z : p.z) * sc;
      c.fillStyle = CLASSES[p.c].color;
      c.strokeStyle = p.id === st.myId ? '#ffe14a' : '#1a1210';
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(x, z, p.id === st.myId ? 6 : 5, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    c.restore();
  }
}
