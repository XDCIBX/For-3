import { BUILDINGS, BUILDING_DEFS, SIEGE_GOLD, TOWN_MAX, TOWN_PER_LEVEL, armyOf, trebCount, upgradeCost, type BuildingId } from '@game/shared';
import { playerName, t, type UiKey } from '../i18n';
import { HERO_COLORS } from '../render/heroes';
import type { ClientState } from '../net/state';
import { sfx } from '../audio/sfx';
import { $, el, fitText, onTap } from './dom';
import { COIN } from './icons';

const ICON: Record<BuildingId, string> = { forge: '⚒️', armory: '🛡️', temple: '⛪', shrine: '🔮', bank: '💰', walls: '🧱', towers: '🏹', trebuchet: '🪨', spearmen: '🔱', bowmen: '🎯', knights: '🐎', catapults: '☄️' };
const HOUSES = BUILDINGS.filter((b) => BUILDING_DEFS[b].group === 'house');
const FORTS = BUILDINGS.filter((b) => BUILDING_DEFS[b].group === 'fort');
const ARMY = BUILDINGS.filter((b) => BUILDING_DEFS[b].group === 'army');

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
      return t(fx, { n: trebCount(l) });
    case 'walls':
      return t(`b.walls.l${Math.min(5, l)}` as UiKey) + (l > 1 ? ` · ${t('b.walls.gate', { n: Math.round(30 * (l - 1)) })}` : '');
    case 'spearmen':
    case 'bowmen':
      return t(fx, { n: l * 2 });
    case 'knights':
      return t(fx, { n: l });
    case 'catapults':
      return t(fx, { n: trebCount(l) });
    default:
      return t(fx);
  }
}

/**
 * Поселение: минута на улучшение домов, укреплений и войск после таверны.
 * Перед осадой (prep) — то же плюс выбор, чей город штурмовать.
 */
export class TownUi {
  readonly el: HTMLElement;
  private onUpgrade: (b: BuildingId) => void;
  private onReady: (v: boolean) => void;
  private onHover: (b: BuildingId | null) => void;
  private onTarget: (id: string) => void;
  private prep: boolean;
  /** Окно на площади своего города в открытом мире: без таймера, вместо «Готов» — «Закрыть». */
  private plaza: boolean;
  private cards = new Map<BuildingId, HTMLElement>();
  private lastKey = '';
  private hoverT = 0;
  private lastTargets = '';
  private st: ClientState | null = null;

  constructor(
    onUpgrade: (b: BuildingId) => void,
    onReady: (v: boolean) => void,
    onHover: (b: BuildingId | null) => void,
    mode: 'town' | 'prep' | 'plaza' = 'town',
    onTarget: (id: string) => void = () => {},
  ) {
    this.onUpgrade = onUpgrade;
    this.onReady = onReady;
    this.onHover = onHover;
    this.onTarget = onTarget;
    const prep = mode === 'prep';
    this.prep = prep;
    this.plaza = mode === 'plaza';
    this.el = el(`
      <div class="screen town${prep ? ' prep' : ''}${this.plaza ? ' plaza' : ''}">
        <div class="town-panel">
          <div class="shop-head">
            <div class="shop-title">${prep ? `⚔️ ${t('prep.title')}` : this.plaza ? `🏰 ${t('town.plazaTitle')}` : `🏰 ${t('town.title')}`}</div>
            ${this.plaza ? '' : '<div class="timer">60</div>'}
          </div>
          <div class="town-gold"><span class="coin">${COIN}</span><b>0</b></div>
          <div class="town-list">
            ${prep ? `<div class="town-sec">${t('prep.pick')}<small class="threat"></small></div><div class="targets"></div><div class="cup-how">🏆 ${t('cup.how')} 💰 ${t('cup.gold', { w: SIEGE_GOLD.win, l: SIEGE_GOLD.lose })}</div>` : ''}
            <div class="town-sec">${t('town.army')}<small>${t('town.armySub')}</small></div>
            ${ARMY.map((b) => this.cardHtml(b)).join('')}
            <div class="town-sec">${t('town.forts')}<small>${t('town.soon')}</small></div>
            ${FORTS.map((b) => this.cardHtml(b)).join('')}
            <div class="town-sec">${t('town.houses')}</div>
            ${HOUSES.map((b) => this.cardHtml(b)).join('')}
          </div>
          <button class="btn ${this.plaza ? 'ghost' : 'green'}" id="townready">${this.plaza ? t('town.close') : t('town.ready')}</button>
        </div>
      </div>`);
    fitText($(this.el, '.shop-title'));
    fitText($(this.el, '#townready'));
    for (const b of BUILDINGS) {
      const card = this.el.querySelector<HTMLElement>(`[data-b="${b}"]`)!;
      this.cards.set(b, card);
      onTap(card.querySelector<HTMLElement>('.up')!, () => {
        if (card.classList.contains('max')) return;
        if (card.classList.contains('cant')) return sfx.deny();
        sfx.click();
        this.onUpgrade(b);
      });
      // Мышь: карточка под курсором. Палец: касание карточки (не прокрутка списка) — камера подъезжает к дому на пару секунд
      card.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && this.onHover(b));
      card.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && this.onHover(null));
      let touch = false;
      card.addEventListener('pointerdown', (e) => (touch = e.pointerType !== 'mouse'));
      onTap(card, () => {
        if (!touch) return;
        this.onHover(b);
        window.clearTimeout(this.hoverT);
        this.hoverT = window.setTimeout(() => this.el.isConnected && this.onHover(null), 2600);
      });
    }
    onTap(this.el.querySelector<HTMLElement>('#townready')!, () => {
      const me = this.st?.me;
      if (!me) return;
      sfx.click();
      // На площади кнопка закрывает окно (onReady(false))
      this.onReady(this.plaza ? false : !me.rdy);
    });
  }

  private cardHtml(b: BuildingId): string {
    return `<div class="bcard ${BUILDING_DEFS[b].group === 'house' ? '' : BUILDING_DEFS[b].group}" data-b="${b}">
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
    const timer = this.el.querySelector<HTMLElement>('.timer');
    if (timer) {
      this.setText(timer, `⏳ ${sec}`);
      if (timer.classList.contains('low') !== sec <= 10) timer.classList.toggle('low', sec <= 10);
    }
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
        const grp = BUILDING_DEFS[b].group;
        const cls = `bcard${grp === 'house' ? '' : ` ${grp}`}${cost === null ? ' max' : me.g < cost ? ' cant' : ''}`;
        if (card.className !== cls) card.className = cls;
      }
    }
    if (this.prep) this.updateTargets(st);
    if (this.plaza) return;
    const rb = this.el.querySelector<HTMLElement>('#townready')!;
    this.setText(rb, me.rdy ? t('town.stillBuilding') : t('town.ready'));
    const rc = `btn ${me.rdy ? 'ghost' : 'green'}`;
    if (rb.className !== rc) rb.className = rc;
  }

  /** Выбор цели осады: города других героев с их укреплениями и войском. */
  private updateTargets(st: ClientState) {
    const me = st.me!;
    const tg = st.snap?.tg ?? {};
    const others = [...st.players.values()].filter((p) => p.id !== me.id);
    const key = JSON.stringify([tg, others.map((p) => [p.id, p.n, p.c, p.town])]);
    if (key === this.lastTargets) return;
    this.lastTargets = key;
    // Турнир втроём; вдвоём — просто до двух побед
    this.el.querySelector<HTMLElement>('.cup-how')!.hidden = others.length < 2;
    const box = this.el.querySelector<HTMLElement>('.targets')!;
    box.innerHTML = others
      .map((p) => {
        const tw = p.town;
        const army = armyOf(tw ?? undefined).reduce((s, a) => s + a.n, 0);
        const on = tg[me.id] === p.id;
        const col = `#${HERO_COLORS[p.c].toString(16).padStart(6, '0')}`;
        return `<div class="tcard${on ? ' on' : ''}" data-id="${p.id}">
          <div class="tc-flag" style="background:${col}"></div>
          <div class="bt"><div class="bn">${playerName(p.n)}</div>
            <div class="fx">${t('prep.forts', { w: tw?.walls ?? 0, t: tw?.towers ?? 0, b: tw?.trebuchet ?? 0 })} · ${t('prep.army', { n: army })}</div></div>
          <button class="up">${on ? t('prep.chosen') : t('prep.choose')}</button>
        </div>`;
      })
      .join('');
    for (const c of box.querySelectorAll<HTMLElement>('.tcard')) {
      onTap(c.querySelector<HTMLElement>('.up')!, () => {
        sfx.click();
        this.onTarget(c.dataset.id!);
      });
    }
    const threats = Object.entries(tg)
      .filter(([, d]) => d === me.id)
      .map(([a]) => playerName(st.players.get(a)?.n ?? '?'));
    this.el.querySelector<HTMLElement>('.threat')!.textContent = threats.length ? t('prep.threat', { names: threats.join(', ') }) : t('prep.nobody');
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
export function townCurtain(title = t('town.banner'), sub = t('town.bannerSub')): HTMLElement {
  const c = el(`<div class="town-curtain"><div class="tc-title stroke">${title}</div><div class="tc-sub">${sub}</div></div>`);
  setTimeout(() => c.remove(), 2600);
  return c;
}
