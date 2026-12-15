import { BUILDINGS, BUILDING_DEFS, TOWN_MAX, TOWN_PER_LEVEL, upgradeCost, type BuildingId } from '@game/shared';
import { t, type UiKey } from '../i18n';
import type { ClientState } from '../net/state';
import { sfx } from '../audio/sfx';
import { el, onTap } from './dom';
import { COIN } from './icons';

const ICON: Record<BuildingId, string> = { forge: '⚒️', armory: '🛡️', temple: '⛪', shrine: '🔮', bank: '💰', walls: '🧱', towers: '🏹', trebuchet: '🪨' };
const HOUSES = BUILDINGS.filter((b) => !BUILDING_DEFS[b].fort);
const FORTS = BUILDINGS.filter((b) => BUILDING_DEFS[b].fort);

/** Сколько требушетов стоит на уровне (как в сцене). */
const trebs = (l: number) => (l >= 5 ? 3 : l >= 3 ? 2 : l >= 1 ? 1 : 0);

/** Описание действия дома на уровне l (для «сейчас» и «дальше»). */
function effect(b: BuildingId, l: number): string {
  if (l === 0) return t('town.none');
  const k = TOWN_PER_LEVEL;
  const pct = (x: number) => String(Math.round(x * 100));
  const fx = `b.${b}.fx` as UiKey;
  switch (b) {
    case 'forge':
      return t(fx, { n: pct(k.forge * l) });
    case 'armory':
      return t(fx, { n: pct(k.armoryPct * l), f: k.armoryFlat * l });
    case 'temple':
      return t(fx, { n: pct(k.templePct * l), f: (k.templeFlat * l).toFixed(1) });
    case 'shrine':
      return t(fx, { n: pct(k.shrine * l) });
    case 'bank':
      return t(fx, { n: pct(k.bank * l) });
    case 'towers':
      return t(fx, { n: l });
    case 'trebuchet':
      return t(fx, { n: trebs(l) });
    case 'walls':
      return t(`b.walls.l${Math.min(5, l)}` as UiKey);
    default:
      return t(fx);
  }
}

/** Поселение: минута на улучшение домов и укреплений после таверны. */
export class TownUi {
  readonly el: HTMLElement;
  private onUpgrade: (b: BuildingId) => void;
  private onReady: (v: boolean) => void;
  private onHover: (b: BuildingId | null) => void;
  private cards = new Map<BuildingId, HTMLElement>();
  private lastKey = '';
  private st: ClientState | null = null;

  constructor(onUpgrade: (b: BuildingId) => void, onReady: (v: boolean) => void, onHover: (b: BuildingId | null) => void) {
    this.onUpgrade = onUpgrade;
    this.onReady = onReady;
    this.onHover = onHover;
    this.el = el(`
      <div class="screen town">
        <div class="town-panel">
          <div class="shop-head">
            <div class="shop-title">🏰 ${t('town.title')}</div>
            <div class="timer">60</div>
          </div>
          <div class="town-gold"><span class="coin">${COIN}</span><b>0</b></div>
          <div class="town-list">
            <div class="town-sec">${t('town.houses')}</div>
            ${HOUSES.map((b) => this.cardHtml(b)).join('')}
            <div class="town-sec">${t('town.forts')}<small>${t('town.soon')}</small></div>
            ${FORTS.map((b) => this.cardHtml(b)).join('')}
          </div>
          <button class="btn green" id="townready">${t('town.ready')}</button>
        </div>
      </div>`);
    for (const b of BUILDINGS) {
      const card = this.el.querySelector<HTMLElement>(`[data-b="${b}"]`)!;
      this.cards.set(b, card);
      onTap(card.querySelector<HTMLElement>('.up')!, () => {
        if (card.classList.contains('cant') || card.classList.contains('max')) return;
        sfx.click();
        this.onUpgrade(b);
      });
      card.addEventListener('pointerenter', () => this.onHover(b));
      card.addEventListener('pointerleave', () => this.onHover(null));
    }
    onTap(this.el.querySelector<HTMLElement>('#townready')!, () => {
      const me = this.st?.me;
      if (!me) return;
      sfx.click();
      this.onReady(!me.rdy);
    });
  }

  private cardHtml(b: BuildingId): string {
    return `<div class="bcard ${BUILDING_DEFS[b].fort ? 'fort' : ''}" data-b="${b}">
      <div class="bi">${ICON[b]}</div>
      <div class="bt">
        <div class="bn">${t(`b.${b}` as UiKey)} <span class="lv"></span></div>
        <div class="pips"></div>
        <div class="fx"></div>
        <div class="nx"></div>
      </div>
      <button class="up"><span class="ul"></span><span class="uc"><span class="coin">${COIN}</span><b></b></span></button>
    </div>`;
  }

  /** Меняем DOM только при реальных изменениях — лишние мутации ломают касания на iOS. */
  private setText(n: HTMLElement, text: string) {
    if (n.textContent !== text) n.textContent = text;
  }

  update(st: ClientState) {
    const me = st.me;
    if (!me) return;
    this.st = st;
    const sec = Math.ceil(st.timer);
    const timer = this.el.querySelector<HTMLElement>('.timer')!;
    this.setText(timer, `⏳ ${sec}`);
    if (timer.classList.contains('low') !== sec <= 10) timer.classList.toggle('low', sec <= 10);
    this.setText(this.el.querySelector<HTMLElement>('.town-gold b')!, String(me.g));
    const town = me.town;
    const key = `${me.g}|${town ? BUILDINGS.map((b) => town[b]).join() : '-'}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      for (const b of BUILDINGS) {
        const card = this.cards.get(b)!;
        const l = town?.[b] ?? 0;
        const cost = upgradeCost(b, l);
        this.setText(card.querySelector<HTMLElement>('.lv')!, t('town.level', { n: l }));
        const pips = card.querySelector<HTMLElement>('.pips')!;
        const ph = Array.from({ length: TOWN_MAX }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('');
        if (pips.innerHTML !== ph) pips.innerHTML = ph;
        this.setText(card.querySelector<HTMLElement>('.fx')!, l === 0 ? '' : effect(b, l));
        this.setText(card.querySelector<HTMLElement>('.nx')!, cost === null ? '' : t('town.next', { v: effect(b, l + 1) }));
        this.setText(card.querySelector<HTMLElement>('.ul')!, cost === null ? t('town.max') : l === 0 ? t('town.build') : t('town.upgrade'));
        this.setText(card.querySelector<HTMLElement>('.uc b')!, cost === null ? '' : String(cost));
        const cls = `bcard${BUILDING_DEFS[b].fort ? ' fort' : ''}${cost === null ? ' max' : me.g < cost ? ' cant' : ''}`;
        if (card.className !== cls) card.className = cls;
      }
    }
    const rb = this.el.querySelector<HTMLElement>('#townready')!;
    this.setText(rb, me.rdy ? t('town.stillBuilding') : t('town.ready'));
    const rc = `btn ${me.rdy ? 'ghost' : 'green'}`;
    if (rb.className !== rc) rb.className = rc;
  }

  /** Дом только что улучшен: карточка вспыхивает. */
  flash(b: BuildingId) {
    const card = this.cards.get(b);
    if (!card) return;
    card.classList.remove('flash');
    void card.offsetWidth;
    card.classList.add('flash');
  }
}

/** Переход из таверны в поселение: шторка с названием поверх пролёта камеры. */
export function townCurtain(): HTMLElement {
  const c = el(`<div class="town-curtain"><div class="tc-title stroke">${t('town.banner')}</div><div class="tc-sub">${t('town.bannerSub')}</div></div>`);
  setTimeout(() => c.remove(), 2600);
  return c;
}
