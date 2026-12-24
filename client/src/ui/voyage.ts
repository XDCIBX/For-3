import type { Engine } from '../render/engine';
import { t } from '../i18n';
import { el, onTap } from './dom';

/**
 * Экран пробуждения сервера. Начинается с той же рисованной карты, что и загрузка игры (boot.html); когда мир собран,
 * карта складывается в угол, и камера летит над настоящими городами и логовами, а отметка ползёт по карте.
 */

// Карта: точка мира (x, z) → (x·5 + 800, z·5 + 560), см. tools/art/worldmap.ts
const MAP_W = 1600;
const MAP_H = 1100;
const mapX = (x: number) => x * 5 + 800;
const mapY = (z: number) => z * 5 + 560;
/** Часть карты, которая видна в углу: остров целиком. */
const VIEW = { x: 800, y: 575, w: 940 };

const TIPS = 8;
/** Не раньше этого карта складывается: иначе её не успеть рассмотреть. */
const MAP_TIME = 2.6;

export class Voyage {
  private readonly boot = document.getElementById('boot')!;
  private readonly cam = this.boot.querySelector<HTMLElement>('.bt-cam')!;
  private readonly tilt = this.boot.querySelector<HTMLElement>('.bt-tilt')!;
  private readonly map = this.boot.querySelector<HTMLElement>('.bt-map')!;
  private readonly panel: HTMLElement;
  private readonly route: HTMLElement;
  private readonly wipe: HTMLElement;
  private readonly pin: SVGGElement;
  private readonly trail: SVGPathElement;
  private readonly bar: HTMLElement;
  private readonly title: HTMLElement;
  private readonly tip: HTMLElement;
  private time = 0;
  private tipN = Math.floor(Math.random() * TIPS);
  private tipT = 0;
  private stage: 'map' | 'fly' = 'map';
  private wokeAt = -1;
  private closed = false;
  private readonly onSize = () => this.stage === 'fly' && this.place();
  private readonly onKey = (e: KeyboardEvent) => {
    if (e.code !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.cancel();
  };

  constructor(
    private readonly engine: Engine,
    private readonly cancel: () => void,
  ) {
    this.panel = el(`
      <div class="vy-panel">
        <div class="vy-title" role="status"></div>
        <div class="vy-bar"><i></i><b></b></div>
        <div class="vy-tip"></div>
        <button class="btn ghost small vy-cancel">${t('wake.cancel')}</button>
      </div>`);
    this.title = this.panel.querySelector('.vy-title')!;
    this.bar = this.panel.querySelector('.vy-bar')!;
    this.tip = this.panel.querySelector('.vy-tip')!;
    onTap(this.panel.querySelector<HTMLElement>('.vy-cancel')!, cancel);
    this.route = el(`
      <div class="vy-route"><svg viewBox="0 0 ${MAP_W} ${MAP_H}">
        <path class="vy-plan" /><path class="vy-trail" pathLength="1" />
        <g class="vy-pin"><path class="vy-cone" d="M0 0L150 -78A170 170 0 0 1 150 78Z" /><circle r="34" /><path d="M24 0L-13 -17L-5 0L-13 17Z" /></g>
      </svg></div>`);
    this.pin = this.route.querySelector('.vy-pin')!;
    this.trail = this.route.querySelector('.vy-trail')!;
    this.wipe = el('<div class="vy-wipe"></div>');
    this.setTitle('wake.connect');
    this.setTip();
    window.addEventListener('resize', this.onSize);
    window.addEventListener('keydown', this.onKey, { capture: true });
    document.body.classList.add('voyage');
    // Карта могла прятаться после загрузки — облёт карты начинается сначала
    this.boot.append(this.panel, this.wipe);
    this.boot.classList.remove('hide', 'flying');
    engine.startFlight();
  }

  /** Карта закрывает весь экран: рисовать сцену под ней незачем. */
  get covers(): boolean {
    return this.stage === 'map' && !this.closed;
  }

  private setTitle(key: Parameters<typeof t>[0]) {
    const s = t(key);
    if (this.title.textContent !== s) this.title.textContent = s;
  }

  private setTip() {
    this.tip.textContent = t(`wake.tip${(this.tipN % TIPS) + 1}` as Parameters<typeof t>[0]);
    this.tip.style.animation = 'none';
    void this.tip.offsetWidth;
    this.tip.style.animation = '';
  }

  /** Каждый кадр, пока экран открыт. */
  update(dt: number) {
    if (this.closed) return;
    this.time += dt;
    // Сколько именно просыпается сервер, неизвестно: полоса идёт всё медленнее и заполняется, когда он ответил
    const k = this.wokeAt >= 0 ? 1 : 0.93 * (1 - Math.exp(-this.time / 24));
    this.bar.style.setProperty('--k', k.toFixed(4));
    if (this.wokeAt < 0) this.setTitle(this.time < 4 ? 'wake.connect' : this.time < 45 ? 'wake.waking' : 'wake.almost');
    this.tipT += dt;
    if (this.tipT > 7) {
      this.tipT = 0;
      this.tipN++;
      this.setTip();
    }
    if (this.stage === 'map') {
      const ready = this.engine.buildFlight(document.hidden ? 4 : 12);
      if (ready && this.time > MAP_TIME && this.wokeAt < 0) this.fly();
      return;
    }
    const s = this.engine.flightSpot;
    if (!s) return;
    this.pin.setAttribute('transform', `translate(${mapX(s.x).toFixed(1)} ${mapY(s.z).toFixed(1)}) rotate(${((s.rot * 180) / Math.PI).toFixed(1)})`);
    this.trail.style.strokeDasharray = `${s.k.toFixed(4)} 1`;
  }

  /** Карта складывается в угол — под ней уже летит камера. */
  private fly() {
    this.stage = 'fly';
    const d = this.engine.flightLine().map((p, i) => `${i ? 'L' : 'M'}${mapX(p.x).toFixed(0)} ${mapY(p.z).toFixed(0)}`).join('');
    for (const p of this.route.querySelectorAll('.vy-plan, .vy-trail')) p.setAttribute('d', d);
    this.map.append(this.route);
    // Из того места, где карта сейчас, — плавно к своему месту в углу
    const from = getComputedStyle(this.map).transform;
    const tilt = getComputedStyle(this.tilt).transform;
    this.boot.classList.add('flying');
    this.map.style.animation = 'none';
    this.place();
    const o: KeyframeAnimationOptions = { duration: 1300, easing: 'cubic-bezier(0.6, 0, 0.2, 1)' };
    const c = this.cam.style;
    this.cam.animate([{ left: '0px', top: '0px', width: `${innerWidth}px`, height: `${this.boot.clientHeight}px`, borderRadius: '0px' }, { left: c.left, top: c.top, width: c.width, height: c.height, borderRadius: '18px' }], o);
    this.map.animate([{ transform: from }, { transform: this.map.style.transform }], o);
    this.tilt.animate([{ transform: tilt }, { transform: 'none' }], o);
    this.engine.fly();
  }

  /** Место карты в углу экрана. */
  private place() {
    const W = this.boot.clientWidth;
    const H = this.boot.clientHeight;
    const s = Math.round(Math.max(118, Math.min(270, Math.min(W, H) * 0.36)));
    const css = getComputedStyle(document.documentElement);
    const safe = (n: string) => parseFloat(css.getPropertyValue(n)) || 0;
    const m = Math.max(12, Math.min(W, H) * 0.028);
    Object.assign(this.cam.style, { left: `${W - s - m - safe('--sar')}px`, top: `${m + safe('--sat')}px`, width: `${s}px`, height: `${s}px` });
    const w0 = this.map.offsetWidth;
    const k = (s / VIEW.w) * (MAP_W / w0);
    this.map.style.transform = `matrix(${k}, 0, 0, ${k}, ${(-VIEW.x / MAP_W) * w0 * k}, ${(-VIEW.y / MAP_W) * w0 * k})`;
  }

  /** Сервер ответил: полоса заполняется; ждём, чтобы экран не мелькнул. */
  async awake(): Promise<void> {
    this.wokeAt = this.time;
    this.setTitle('wake.awake');
    this.panel.classList.add('done');
    await new Promise((r) => setTimeout(r, Math.max(900, 2200 - this.time * 1000)));
  }

  /** Закрыть: облака наплывают, под ними меняется сцена (swap), облака расходятся. */
  close(swap: () => void) {
    if (this.closed) return;
    this.closed = true;
    window.removeEventListener('resize', this.onSize);
    window.removeEventListener('keydown', this.onKey, { capture: true });
    const go = () => {
      this.engine.stopFlight();
      swap();
      document.body.classList.remove('voyage');
      this.panel.remove();
      this.route.remove();
      // Карта — снова во весь экран: до следующего раза её всё равно не видно
      this.boot.classList.remove('flying');
      this.boot.classList.add('hide');
      this.cam.removeAttribute('style');
      this.map.removeAttribute('style');
      setTimeout(() => this.wipe.remove(), 900);
    };
    if (this.stage === 'map') return go();
    this.wipe.classList.add('on');
    setTimeout(go, 450);
  }
}
