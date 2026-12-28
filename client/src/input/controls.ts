import { CLASSES, PATHS, TWIN_GAP, aimShape, type HeroClass, type PathId, type SkillDef } from '@game/shared';
import { skillIcon } from '../ui/icons';
import { pathIcon } from '../ui/perkIcons';
import type { AimState } from '../render/engine';
import { t } from '../i18n';

export interface ControlHost {
  cast(slot: number, dx: number, dz: number, dist: number): void;
  aim(a: AimState | null): void;
  ready(slot: number): boolean;
  myPos(): { x: number; z: number } | null;
  screenToGround(x: number, y: number): { x: number; z: number } | null;
  /** Кнопка Start на геймпаде: пауза / меню. */
  pause?(): void;
}

/** Мёртвая зона стиков геймпада. */
const PAD_DEAD = 0.22;
const padAxis = (v: number | undefined) => (v === undefined || Math.abs(v) < PAD_DEAD ? 0 : (v - Math.sign(v) * PAD_DEAD) / (1 - PAD_DEAD));
/**
 * Раскладка геймпада (стандартная, как у Xbox): A/RT — атака (удержание — серия),
 * X/LB — умение 1, Y/RB — умение 2, B — умение 3, LT — умение пути, Start — пауза.
 */
const PAD_SKILLS: [number, number][] = [
  [2, 1],
  [4, 1],
  [3, 2],
  [5, 2],
  [1, 3],
  [6, 4],
];

const AIM_COLORS = [0xffffff, 0xffd04a, 0x7ae0ff, 0xff7a5a, 0xffe08a];
const DRAG_DEAD = 14;
const DRAG_MAX = 95;

/** Сенсорное управление: плавающий джойстик + кнопки умений с прицеливанием перетаскиванием. Плюс клавиатура и мышь. */
export class Controls {
  readonly el: HTMLElement;
  move = { x: 0, z: 0 };
  private keys = new Set<string>();
  private joy: HTMLElement;
  private knob: HTMLElement;
  private joyId: number | null = null;
  private joyCenter = { x: 0, y: 0 };
  private joyVec = { x: 0, y: 0 };
  private btns: HTMLElement[] = [];
  private defs: SkillDef[] = [];
  /** Карточки героя: некоторые меняют прицел умения. */
  private perks: Record<string, number> = {};
  private host: ControlHost;
  private holdMain = false;
  private aimSlot = -1;
  private aimVec = { x: 0, y: 0, len: 0 };
  private cancel: HTMLElement;
  private overCancel = false;
  private mouse: { x: number; y: number; t: number } | null = null;
  private wasReady = [true, true, true, true, true];
  private lastP = ['', '', '', '', ''];
  private cls: HeroClass | null = null;
  private path = '';
  private disposers: (() => void)[] = [];
  /** Кнопки геймпада, нажатые в прошлом кадре (для срабатывания по нажатию). */
  private padPrev: boolean[] = [];
  /** Направление правого стика: прицел умений с геймпада. */
  private padAim: { x: number; z: number; m: number } | null = null;
  enabled = true;

  constructor(host: ControlHost, cls: HeroClass) {
    this.host = host;
    this.el = document.createElement('div');
    this.el.className = 'controls';
    this.el.innerHTML = `
      <div class="joy-zone"></div>
      <div class="joy"><div class="knob"></div></div>
      <div class="cancel-zone">✕</div>
      <div class="skills">
        <div class="sk main" data-s="0"><div class="si"></div><div class="cd"></div><div class="cdt"></div><div class="key">${t('controls.space')}</div></div>
        <div class="sk s1" data-s="1"><div class="si"></div><div class="cd"></div><div class="cdt"></div><div class="key">1</div></div>
        <div class="sk s2" data-s="2"><div class="si"></div><div class="cd"></div><div class="cdt"></div><div class="key">2</div></div>
        <div class="sk s3" data-s="3"><div class="si"></div><div class="cd"></div><div class="cdt"></div><div class="key">3</div></div>
        <div class="sk s4" data-s="4" hidden><div class="si"></div><div class="cd"></div><div class="cdt"></div><div class="key">4</div></div>
      </div>`;
    this.joy = this.el.querySelector('.joy')!;
    this.knob = this.el.querySelector('.knob')!;
    this.cancel = this.el.querySelector('.cancel-zone')!;
    this.btns = [...this.el.querySelectorAll<HTMLElement>('.sk')];
    this.setClass(cls);
    this.resetJoy();

    const zone = this.el.querySelector<HTMLElement>('.joy-zone')!;
    zone.addEventListener('pointerdown', (e) => this.joyStart(e));
    zone.addEventListener('pointermove', (e) => this.joyMove(e));
    zone.addEventListener('pointerup', (e) => this.joyEnd(e));
    zone.addEventListener('pointercancel', (e) => this.joyEnd(e));
    // iOS может «потерять» отпускание пальца (системный жест, скрытие кнопок) — тогда захват всё равно снимается
    zone.addEventListener('lostpointercapture', (e) => this.joyEnd(e));

    this.btns.forEach((b, i) => {
      b.addEventListener('pointerdown', (e) => this.skillDown(e, i));
      b.addEventListener('pointermove', (e) => this.skillMove(e, i));
      b.addEventListener('pointerup', (e) => this.skillUp(e, i));
      b.addEventListener('pointercancel', () => this.skillCancel(i));
      b.addEventListener('lostpointercapture', () => {
        if (this.aimSlot === i || this.btns[i].classList.contains('pressed')) this.skillCancel(i);
      });
    });
    // Ни одного пальца на экране — значит, ничего не может быть зажато
    // Проверяем с задержкой: pointerup обычной кнопки должен успеть сработать первым
    let touches = 0;
    const touchStart = (e: TouchEvent) => (touches = e.touches.length);
    const touchEnd = (e: TouchEvent) => {
      touches = e.touches.length;
      if (touches === 0)
        setTimeout(() => {
          if (touches === 0 && (this.joyId !== null || this.holdMain || this.aimSlot >= 0)) this.release();
        }, 250);
    };
    const hidden = () => {
      if (document.hidden) this.release();
    };

    const kd = (e: KeyboardEvent) => this.keyDown(e);
    const ku = (e: KeyboardEvent) => this.keys.delete(e.code);
    const mm = (e: MouseEvent) => (this.mouse = { x: e.clientX, y: e.clientY, t: performance.now() });
    const md = (e: MouseEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).id !== 'game') return;
      this.mouse = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.castToMouse(0);
    };
    const blur = () => this.release();
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('mousemove', mm);
    window.addEventListener('mousedown', md);
    window.addEventListener('blur', blur);
    window.addEventListener('touchstart', touchStart, { passive: true });
    window.addEventListener('touchend', touchEnd, { passive: true });
    window.addEventListener('touchcancel', touchEnd, { passive: true });
    document.addEventListener('visibilitychange', hidden);
    this.disposers.push(() => {
      window.removeEventListener('touchstart', touchStart);
      window.removeEventListener('touchend', touchEnd);
      window.removeEventListener('touchcancel', touchEnd);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('mousemove', mm);
      window.removeEventListener('mousedown', md);
      window.removeEventListener('blur', blur);
    });
  }

  setClass(cls: HeroClass, path = '', perks: Record<string, number> = {}) {
    this.perks = perks;
    this.setPath(path, cls !== this.cls);
    // Иконки перерисовываем только при смене класса — иначе кнопки мигают на каждой смене фазы
    if (cls === this.cls) return;
    this.cls = cls;
    this.defs = [...CLASSES[cls].skills, ...this.defs.slice(4)];
    this.btns.slice(0, 4).forEach((b, i) => (b.querySelector('.si')!.innerHTML = skillIcon(this.defs[i].id)));
  }

  /** Пятая кнопка — умение пути: появляется, когда путь выбран. */
  private setPath(path: string, force: boolean) {
    if (path === this.path && !force) return;
    this.path = path;
    const def = path ? PATHS[path as PathId] : null;
    const b = this.btns[4];
    b.hidden = !def;
    if (!def) {
      this.defs.length = Math.min(this.defs.length, 4);
      return;
    }
    while (this.defs.length < 4) this.defs.push(def.skill);
    this.defs[4] = def.skill;
    b.style.setProperty('--pc', def.color);
    b.querySelector('.si')!.innerHTML = pathIcon(def.id);
  }

  /**
   * Отпустить все кнопки: при гибели героя и смене фазы. Иначе удержание атаки
   * «залипает» (палец ушёл с экрана, пока кнопки были скрыты) и герой сам машет оружием.
   */
  release() {
    this.joyId = null;
    this.resetJoy();
    this.keys.clear();
    this.releaseSkills();
  }

  /** Отпустить только кнопки умений и атаки; джойстик (если палец на нём) продолжает вести героя. */
  releaseSkills() {
    this.holdMain = false;
    if (this.aimSlot >= 0) this.skillCancel(this.aimSlot);
    for (const b of this.btns) b.classList.remove('pressed');
  }

  /** Подписи на кнопках на текущем языке. */
  relocalize() {
    const k = this.el.querySelector('.sk.main .key');
    if (k) k.textContent = t('controls.space');
  }

  dispose() {
    this.disposers.forEach((d) => d());
    this.el.remove();
    this.host.aim(null);
  }

  private resetJoy() {
    this.joy.classList.remove('on');
    this.joy.style.left = `calc(110px + var(--sal))`;
    this.joy.style.top = `calc(100% - 120px - var(--sab))`;
    this.knob.style.transform = '';
    this.joyVec = { x: 0, y: 0 };
  }

  private joyStart(e: PointerEvent) {
    // Новое касание джойстика всегда главнее: если старое «зависло», забираем управление
    if (this.joyId !== null && this.joyId !== e.pointerId) this.resetJoy();
    this.joyId = e.pointerId;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    this.joyCenter = { x: e.clientX, y: e.clientY };
    this.joy.style.left = `${e.clientX}px`;
    this.joy.style.top = `${e.clientY}px`;
    this.joy.classList.add('on');
  }
  private joyMove(e: PointerEvent) {
    if (e.pointerId !== this.joyId) return;
    const dx = e.clientX - this.joyCenter.x;
    const dy = e.clientY - this.joyCenter.y;
    const max = 52;
    const l = Math.hypot(dx, dy);
    const k = l > max ? max / l : 1;
    this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    const m = Math.min(1, l / max);
    this.joyVec = l > 6 ? { x: (dx / l) * m, y: (dy / l) * m } : { x: 0, y: 0 };
  }
  private joyEnd(e: PointerEvent) {
    if (e.pointerId !== this.joyId) return;
    this.joyId = null;
    this.resetJoy();
  }

  private skillDown(e: PointerEvent, i: number) {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.btns[i].classList.add('pressed');
    this.aimSlot = i;
    this.aimVec = { x: 0, y: 0, len: 0 };
    if (i === 0) {
      this.holdMain = true;
      this.host.cast(0, 0, 0, 0);
    }
  }
  private skillMove(e: PointerEvent, i: number) {
    if (this.aimSlot !== i) return;
    const r = this.btns[i].getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const len = Math.hypot(dx, dy);
    this.aimVec = { x: dx, y: dy, len };
    if (len > DRAG_DEAD) {
      this.holdMain = false;
      this.cancel.classList.add('show');
      const cr = this.cancel.getBoundingClientRect();
      this.overCancel = e.clientX > cr.left - 10 && e.clientX < cr.right + 10 && e.clientY > cr.top - 10 && e.clientY < cr.bottom + 10;
      this.cancel.classList.toggle('hot', this.overCancel);
      this.showAim(i);
    } else if (this.defs[i].aim === 'self') this.showAim(i);
  }
  private skillUp(_e: PointerEvent, i: number) {
    if (this.aimSlot !== i) return;
    this.btns[i].classList.remove('pressed');
    const v = this.aimVec;
    if (!this.overCancel) {
      if (v.len > DRAG_DEAD) {
        const def = this.defs[i];
        const dist = def.aim === 'point' ? def.range * Math.min(1, v.len / DRAG_MAX) : def.range;
        this.host.cast(i, v.x / v.len, v.y / v.len, dist);
      } else if (i !== 0) this.host.cast(i, 0, 0, 0);
    }
    this.skillCancel(i);
  }
  private skillCancel(i: number) {
    this.btns[i].classList.remove('pressed');
    if (i === 0) this.holdMain = false;
    this.aimSlot = -1;
    this.overCancel = false;
    this.cancel.classList.remove('show', 'hot');
    this.host.aim(null);
  }

  private showAim(i: number) {
    const def = this.defs[i];
    const v = this.aimVec;
    const l = v.len || 1;
    const shape = aimShape(this.cls ?? 'warrior', i, def.radius ?? 1, this.perks, this.path);
    this.host.aim({
      active: true,
      aim: def.aim,
      dx: v.len > DRAG_DEAD ? v.x / l : 0,
      dz: v.len > DRAG_DEAD ? v.y / l : 1,
      dist: def.aim === 'point' ? def.range * Math.min(1, v.len / DRAG_MAX) : def.range,
      range: def.range,
      radius: shape.radius,
      twin: shape.twin ? TWIN_GAP : 0,
      color: this.overCancel ? 0xff4a3a : AIM_COLORS[i],
    });
  }

  private keyDown(e: KeyboardEvent) {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    this.keys.add(e.code);
    if (e.repeat) return;
    const map: Record<string, number> = { Space: 0, KeyJ: 0, Digit1: 1, KeyQ: 1, KeyK: 1, Digit2: 2, KeyE: 2, KeyL: 2, Digit3: 3, KeyR: 3, Semicolon: 3, Digit4: 4, KeyF: 4 };
    if (e.code in map) {
      e.preventDefault();
      if (!this.defs[map[e.code]]) return;
      this.castToMouse(map[e.code]);
    }
  }

  /** Каст в сторону курсора (если мышь недавно двигалась), иначе — автоприцел. */
  private castToMouse(i: number) {
    const def = this.defs[i];
    const me = this.host.myPos();
    if (this.mouse && me && performance.now() - this.mouse.t < 4000 && def.aim !== 'self') {
      const g = this.host.screenToGround(this.mouse.x, this.mouse.y);
      if (g) {
        const dx = g.x - me.x;
        const dz = g.z - me.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.3) {
          this.host.cast(i, dx / d, dz / d, Math.min(def.range, d));
          return;
        }
      }
    }
    this.host.cast(i, 0, 0, 0);
  }

  /** Вызывается каждый кадр: движение и автоатака при удержании. */
  update() {
    let x = this.joyVec.x;
    let z = this.joyVec.y;
    const k = this.keys;
    const pad = this.pollPad();
    if (pad) {
      x += pad.x;
      z += pad.z;
    }
    if (k.has('KeyW') || k.has('ArrowUp')) z -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) z += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    const l = Math.hypot(x, z);
    if (l > 1) {
      x /= l;
      z /= l;
    }
    this.move = this.enabled ? { x, z } : { x: 0, z: 0 };
    if (this.enabled && this.holdMain && this.host.ready(0)) this.host.cast(0, 0, 0, 0);
    if (this.enabled && (k.has('Space') || k.has('KeyJ')) && this.host.ready(0)) this.castToMouse(0);
    if (this.enabled && pad?.attack && this.host.ready(0)) this.castPad(0);
  }

  /** Опрос геймпада: движение, прицел, нажатия умений и паузы. */
  private pollPad(): { x: number; z: number; attack: boolean } | null {
    const pads = navigator.getGamepads?.() ?? [];
    const gp = [...pads].find((g) => g && g.connected && g.mapping === 'standard') ?? [...pads].find((g) => g && g.connected);
    if (!gp) return null;
    const btn = (i: number) => !!gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5);
    const pressed = (i: number) => btn(i) && !this.padPrev[i];
    let x = padAxis(gp.axes[0]);
    let z = padAxis(gp.axes[1]);
    // Крестовина — тоже движение
    if (btn(12)) z -= 1;
    if (btn(13)) z += 1;
    if (btn(14)) x -= 1;
    if (btn(15)) x += 1;
    const rx = padAxis(gp.axes[2]);
    const rz = padAxis(gp.axes[3]);
    const rm = Math.hypot(rx, rz);
    this.padAim = rm > 0.3 ? { x: rx / rm, z: rz / rm, m: Math.min(1, rm) } : null;
    if (this.enabled) {
      for (const [b, slot] of PAD_SKILLS) if (pressed(b) && this.defs[slot] && this.host.ready(slot)) this.castPad(slot);
    }
    if (pressed(9)) this.host.pause?.();
    this.padPrev = gp.buttons.map((_, i) => btn(i));
    return { x, z, attack: btn(0) || btn(7) };
  }

  /** Умение с геймпада: по правому стику, иначе — автоприцел. */
  private castPad(i: number) {
    const def = this.defs[i];
    const a = this.padAim;
    if (a && def.aim !== 'self') this.host.cast(i, a.x, a.z, def.aim === 'point' ? Math.max(1.5, def.range * a.m) : def.range);
    else this.host.cast(i, 0, 0, 0);
  }

  private cdEls: { cd: HTMLElement; cdt: HTMLElement; txt: string }[] = [];

  setCooldowns(cd: number[], cdm: number[]) {
    for (let i = 0; i < this.defs.length; i++) {
      const b = this.btns[i];
      const el = (this.cdEls[i] ??= { cd: b.querySelector('.cd')!, cdt: b.querySelector('.cdt')!, txt: '' });
      const frac = cdm[i] > 0 ? Math.max(0, Math.min(1, cd[i] / cdm[i])) : 0;
      const pv = `${(frac * 100).toFixed(0)}%`;
      if (pv !== this.lastP[i]) {
        this.lastP[i] = pv;
        el.cd.style.setProperty('--p', pv);
      }
      const txt = i > 0 && cd[i] > 0.05 ? (cd[i] < 1 ? cd[i].toFixed(1) : Math.ceil(cd[i]).toString()) : '';
      if (el.txt !== txt) el.cdt.textContent = el.txt = txt;
      const ready = cd[i] <= 0.05;
      if (ready && !this.wasReady[i] && i > 0) {
        b.classList.remove('ready');
        void b.offsetWidth;
        b.classList.add('ready');
      }
      if (i === 4 && b.classList.contains('up') !== ready) b.classList.toggle('up', ready);
      this.wasReady[i] = ready;
    }
  }
}
