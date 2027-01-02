import { RARITIES, SHOP_REROLL_COST, SLOTS, computeStats, sellValue, type Item, type StatKey, type Stats } from '@game/shared';
import { className, formatStatL as formatStat, itemName, playerName, rarityName, slotName, statLabel, t } from '../i18n';
import type { ClientState } from '../net/state';
import { sfx } from '../audio/sfx';
import { cupNext } from './cup';
import { perkChips, wireChips } from './perks';
import { $, CLASS_BG, el, esc, fitText, onTap } from './dom';
import { COIN, MUG, classIcon, itemIcon } from './icons';
import { itemIcon3d } from '../render/itemIcons';

const EMPTY_ICON: Record<string, string> = { weapon: 'weapon', helmet: 'helm', armor: 'plate', boots: 'boots', amulet: 'amulet', ring: 'ring', companion: 'companion' };
const DEFAULT_WEAPON: Record<string, string> = { warrior: 'sword', mage: 'staff', archer: 'bow', hunter: 'glaives', summoner: 'totemstaff', werewolf: 'claws', dwarf: 'blunderbuss', trader: 'purse', umbra: 'dirks', alchemist: 'retort' };

const MAIN_STATS: StatKey[] = ['maxHp', 'damage', 'skillPower', 'armor', 'speed', 'attackSpeed', 'crit', 'cdr', 'dodge', 'regen', 'lifesteal'];

/** Таверна: общий магазин, экипировка и готовность. */
export class TavernUi {
  readonly el: HTMLElement;
  private cards = new Map<string, HTMLElement>();
  private onBuy: (id: string) => void;
  private onReady: (v: boolean) => void;
  private lastKey = '';
  private lastEquipKey = '';
  private lastPartyKey = '';
  private lastStatsKey = '';
  private lastPerks = '';
  /** Статы до последней покупки и когда она была — чтобы пару секунд подсвечивать, что изменилось. */
  private prevStats: Stats | null = null;
  private gain: { from: Stats; t: number } | null = null;
  /** Предмет под курсором: показываем, как изменятся статы. */
  private preview: Item | null = null;
  private st: ClientState | null = null;
  /** Открытый вопрос «заменить на вещь ниже редкостью?» и о каком товаре он. */
  private swap: { id: string; el: HTMLElement } | null = null;
  private swapEnd = -1e9;

  /** Торговец в городе открытого мира: та же лавка поверх игры, без готовности — кнопка «Закрыть». */
  private merchant: boolean;
  /** Лавка после осады: торговец, но с готовностью, как в таверне; только для двух участников. */
  private siege: boolean;

  /** onReroll — новый товар за золото (только у торговца). */
  constructor(onBuy: (id: string) => void, onReady: (v: boolean) => void, mode: 'tavern' | 'merchant' | 'siege' = 'tavern', onReroll?: () => void) {
    this.onBuy = onBuy;
    this.onReady = onReady;
    this.merchant = mode === 'merchant';
    this.siege = mode === 'siege';
    this.el = el(`
      <div class="screen tavern${this.merchant ? ' merchant' : this.siege ? ' siege-shop' : ''}">
        <div class="shop">
          <div class="shop-head">
            <div class="shop-title">${this.merchant || this.siege ? `<span class="mug">${COIN}</span> ${t('merchant.title')}` : `<span class="mug">${MUG}</span> ${t('tavern.shop')}`}</div>
            ${this.merchant ? `<button class="btn reroll" id="treroll">${t('merchant.reroll')} <span class="coin">${COIN}</span><b>${SHOP_REROLL_COST}</b></button>` : ''}
            <div class="timer">45</div>
          </div>
          <div class="party"></div>
          <div class="items"></div>
        </div>
        <div class="side">
          <div class="panel equip">
            <div class="row" style="justify-content:space-between;margin-bottom:6px">
              <div class="label fit">${t('tavern.myHero')}</div>
              <div class="gold-box" style="font-size:18px"><span class="coin">${COIN}</span><b>0</b></div>
            </div>
            <div class="equip-grid"></div>
            <div class="tav-perks"></div>
            <div class="tav-note"></div>
            <div class="stats"></div>
          </div>
          <button class="btn green" id="tready">${t('tavern.ready')}</button>
        </div>
      </div>`);
    fitText($(this.el, '.shop-title'));
    fitText($(this.el, '#tready'));
    fitText($(this.el, '.label.fit'));
    onTap(this.el.querySelector<HTMLElement>('#tready')!, () => {
      const me = this.st?.me;
      if (!me) return;
      sfx.click();
      this.onReady(this.merchant ? false : !me.rdy);
    });
    this.wireReroll(onReroll);
  }

  /** Кнопка «Новый товар»: не хватает золота — встряхивается, как карточка. */
  private wireReroll(onReroll?: () => void) {
    const b = this.el.querySelector<HTMLElement>('#treroll');
    if (!b) return;
    onTap(b, () => {
      if ((this.st?.me?.g ?? 0) < SHOP_REROLL_COST) {
        sfx.deny();
        b.animate([{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 200 });
        return;
      }
      sfx.bell();
      this.setPreview(null);
      onReroll?.();
    });
  }

  /** Меняем DOM только при реальных изменениях — лишние мутации ломают касания на iOS. */
  private setText(sel: string, text: string) {
    const n = this.el.querySelector<HTMLElement>(sel)!;
    if (n.textContent !== text) n.textContent = text;
    return n;
  }

  update(st: ClientState) {
    const me = st.me;
    if (!me) return;
    this.st = st;
    if (this.merchant) {
      // До нового товара (не дольше, чем осталось открытого мира)
      const left = Math.max(0, Math.min(st.restock, Math.ceil(st.timer)));
      const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      this.setText('.timer', st.restock > 0 ? `⏳ ${t('merchant.restock', { t: clock })}` : `⚔️ ${t('merchant.last')}`);
      const rr = this.el.querySelector('#treroll')!;
      if (rr.classList.contains('off') !== me.g < SHOP_REROLL_COST) rr.classList.toggle('off');
    } else {
      const sec = Math.ceil(st.timer);
      const timer = this.setText('.timer', `⏳ ${sec}`);
      if (timer.classList.contains('low') !== sec <= 10) timer.classList.toggle('low', sec <= 10);
    }
    this.setText('.equip .gold-box b', String(me.g));

    // Товары
    const box = this.el.querySelector('.items')!;
    const ids = new Set(st.shop.map((i) => i.id));
    // Вещь из вопроса купил другой (или окно закрыли клавишей) — вопроса больше нет
    if (this.swap && (!ids.has(this.swap.id) || !this.swap.el.isConnected)) this.closeSwap();
    for (const [id, card] of this.cards) {
      if (!ids.has(id)) {
        this.cards.delete(id);
        card.classList.add('sold');
        setTimeout(() => card.remove(), 400);
      }
    }
    st.shop.forEach((it, idx) => {
      let card = this.cards.get(it.id);
      if (!card) {
        card = this.makeCard(it);
        card.style.animationDelay = `${idx * 0.04}s`;
        this.cards.set(it.id, card);
        box.appendChild(card);
      }
    });
    if (st.shop.length === 0 && !box.querySelector('.empty-shop')) box.appendChild(el(`<div class="empty-shop">${t('tavern.soldOut')}</div>`));
    if (st.shop.length > 0) box.querySelector('.empty-shop')?.remove();

    const key = `${me.g}|${me.c}|${me.eq ? SLOTS.map((s) => me.eq![s]?.id ?? '-').join() : ''}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      for (const it of st.shop) this.fillCard(this.cards.get(it.id)!, it, st);
    }

    // Экипировка
    const ek = me.eq ? SLOTS.map((s) => me.eq![s]?.id ?? '-').join() : '';
    if (ek !== this.lastEquipKey && me.stats) {
      this.lastEquipKey = ek;
      const grid = this.el.querySelector('.equip-grid')!;
      grid.innerHTML = SLOTS.map((s) => {
        const it = me.eq?.[s];
        return it
          ? `<div class="eslot es-${s} r-${it.rarity}" title="${esc(itemName(it.tpl, it.rarity))}">${itemIcon3d(it.tpl, it.rarity, me.c, itemIcon(it.tpl, it.rarity))}</div>`
          : `<div class="eslot es-${s} empty" title="${slotName(s)}">${itemIcon(EMPTY_ICON[s] === 'weapon' ? DEFAULT_WEAPON[me.c] : EMPTY_ICON[s], 'common')}</div>`;
      }).join('');
    }
    if (this.gain && performance.now() - this.gain.t > 2400) {
      // Подсветка покупки погасла — перерисовываем без неё
      this.gain = null;
      this.lastStatsKey = '';
    }
    if (me.stats) {
      const sk = MAIN_STATS.map((k) => me.stats![k].toFixed(3)).join() + `|${this.preview?.id ?? ''}|${ek}`;
      if (sk !== this.lastStatsKey) {
        this.lastStatsKey = sk;
        this.renderStats(me.stats);
      }
    }

    // Усиления и путь
    const perks = perkChips(me);
    if (perks !== this.lastPerks) {
      this.lastPerks = perks;
      const row = this.el.querySelector<HTMLElement>('.tav-perks')!;
      row.innerHTML = perks;
      wireChips(row, this.el.querySelector<HTMLElement>('.tav-note')!, () => this.st?.me);
    }

    // Отряд
    const sg = this.siege ? st.snap?.sg : null;
    const players = st.order.map((id) => st.players.get(id)!).filter((p) => p && (!sg || p.id === sg.a || p.id === sg.d));
    const next = this.siege ? cupNext(st) : '';
    const pk = players.map((p) => `${p.id}${p.g}${p.rdy}${p.con}`).join() + next;
    if (pk !== this.lastPartyKey) {
      this.lastPartyKey = pk;
      this.el.querySelector('.party')!.innerHTML = players
        .map(
          (p) => `<div class="pl ${p.id === me.id ? 'me' : ''}"><div class="pi" style="background:${CLASS_BG[p.c]}">${classIcon(p.c)}</div>
            <span class="pn">${esc(playerName(p.n))}</span>
            <span class="pg">${p.g}💰</span>
            <span class="tag ${p.rdy ? 'ready' : 'wait'}">${p.rdy ? '✔' : '…'}</span></div>`,
        )
        .join('') + next;
    }
    const rb = this.setText('#tready', this.merchant ? t('town.close') : me.rdy ? t('tavern.stillBuying') : t('tavern.ready'));
    const rc = this.merchant ? 'btn' : `btn ${me.rdy ? 'ghost' : 'green'}`;
    if (rb.className !== rc) rb.className = rc;
  }

  /** Характеристики героя: после покупки выросшие значения подсвечиваются, при наведении на товар — прогноз. */
  private renderStats(cur: Stats) {
    const me = this.st?.me;
    const box = this.el.querySelector('.stats')!;
    if (this.prevStats && MAIN_STATS.some((k) => Math.abs(this.prevStats![k] - cur[k]) > 1e-6)) this.gain = { from: this.prevStats, t: performance.now() };
    this.prevStats = { ...cur };
    const changed = this.gain && performance.now() - this.gain.t < 2400 ? this.gain.from : null;
    const it = this.preview;
    const pv = it && me?.eq && (!it.cls || it.cls === me.c) ? computeStats(me.c, { ...me.eq, [it.slot]: it }, me.town) : null;
    box.innerHTML = MAIN_STATS.map((k) => {
      let cls = '';
      let extra = '';
      if (pv && Math.abs(pv[k] - cur[k]) > 1e-6) {
        const up = pv[k] > cur[k];
        cls = up ? 'pv-up' : 'pv-down';
        extra = `<i>→ ${formatStat(k, pv[k], false)}</i>`;
      } else if (changed && Math.abs(changed[k] - cur[k]) > 1e-6) {
        // Анимацию запускаем один раз, при повторной отрисовке просто держим цвет
        if (performance.now() - this.gain!.t > 100) cls = 'kept';
        const d = cur[k] - changed[k];
        cls += d > 0 ? ' got-up' : ' got-down';
        extra = `<i>(${formatStat(k, d)})</i>`;
      }
      return `<div class="${cls}"><span>${statLabel(k)}</span><b>${formatStat(k, cur[k], false)}${extra}</b></div>`;
    }).join('');
  }

  private setPreview(it: Item | null) {
    this.preview = it;
    const me = this.st?.me;
    if (me?.stats) {
      this.lastStatsKey = '';
      this.renderStats(me.stats);
    }
  }

  private makeCard(it: Item): HTMLElement {
    const card = el(`<div class="item r-${it.rarity}${it.slot === 'companion' ? ' companion' : ''}"></div>`);
    card.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') this.setPreview(it);
    });
    card.addEventListener('pointerleave', () => {
      if (this.preview === it) this.setPreview(null);
    });
    onTap(card, () => {
      // Запоздалый клик от нажатия на кнопку только что закрытого вопроса попадает в карточку под ним
      if (performance.now() - this.swapEnd < 450) return;
      if (card.classList.contains('cant') || card.classList.contains('wrong')) {
        sfx.deny();
        card.animate([{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 200 });
        return;
      }
      const cur = this.st?.me?.eq?.[it.slot];
      // Промах пальцем не должен стоить хорошей вещи: взамен более редкой — только с подтверждением
      if (cur && RARITIES.indexOf(it.rarity) < RARITIES.indexOf(cur.rarity)) return this.askSwap(it, cur);
      this.buy(it);
    });
    return card;
  }

  private buy(it: Item) {
    this.preview = null;
    this.onBuy(it.id);
  }

  /** «Заменить на вещь ниже редкостью?»: что надето, что станет и как изменится герой. */
  private askSwap(it: Item, cur: Item) {
    const me = this.st?.me;
    if (!me?.eq || this.swap) return;
    const was = computeStats(me.c, me.eq, me.town);
    const will = computeStats(me.c, { ...me.eq, [it.slot]: it }, me.town);
    const diff = MAIN_STATS.filter((k) => Math.abs(will[k] - was[k]) > 1e-6)
      .map((k) => `<span class="${will[k] > was[k] ? 'up' : 'down'}">${statLabel(k)} <b>${formatStat(k, will[k] - was[k])}</b></span>`)
      .join('');
    const side = (i: Item, label: string) => `
      <div class="sw-item r-${i.rarity}">
        <div class="sw-l">${label}</div>
        <div class="ii">${itemIcon3d(i.tpl, i.rarity, me.c, itemIcon(i.tpl, i.rarity))}</div>
        <div class="sw-r">${rarityName(i.rarity)}</div>
        <div class="sw-n">${esc(itemName(i.tpl, i.rarity))}</div>
      </div>`;
    const m = el(`
      <div class="screen modal swap">
        <div class="panel">
          <h2>${t('swap.title')}</h2>
          <div class="sw-pair">${side(cur, t('swap.now'))}<div class="sw-arrow">➜</div>${side(it, t('swap.new'))}</div>
          <div class="sw-diff">${diff}</div>
          <div class="sw-btns">
            <button class="btn green" data-a="keep">${t('swap.keep')}</button>
            <button class="btn red" data-a="ok">${t('swap.ok')}</button>
          </div>
        </div>
      </div>`);
    for (const b of m.querySelectorAll<HTMLElement>('.btn, h2')) fitText(b);
    // Окно открылось под тем же пальцем: двойное нажатие по карточке не должно нажать и кнопку
    const born = performance.now();
    const tap = (sel: string, fn?: () => void) =>
      onTap($(m, sel), () => {
        if (performance.now() - born < 350) return;
        sfx.click();
        this.closeSwap();
        fn?.();
      });
    tap('[data-a=keep]');
    tap('[data-a=ok]', () => this.buy(it));
    m.addEventListener('click', (e) => {
      if (e.target === m && performance.now() - born > 350) this.closeSwap();
    });
    this.swap = { id: it.id, el: m };
    this.el.appendChild(m);
  }

  private closeSwap() {
    if (this.swap) this.swapEnd = performance.now();
    this.swap?.el.remove();
    this.swap = null;
  }

  private fillCard(card: HTMLElement, it: Item, st: ClientState) {
    const me = st.me!;
    const cur = me.eq?.[it.slot] ?? null;
    const wrong = !!it.cls && it.cls !== me.c;
    const refund = cur ? sellValue(cur, me.c) : 0;
    const cant = me.g + refund < it.price;
    card.classList.toggle('wrong', wrong);
    card.classList.toggle('cant', !wrong && cant);
    const keys = new Set<StatKey>([...(Object.keys(it.stats) as StatKey[]), ...(cur ? (Object.keys(cur.stats) as StatKey[]) : [])]);
    const lines = [...keys]
      .map((k) => {
        const has = it.stats[k] ?? 0;
        const was = cur?.stats[k] ?? 0;
        const v = has - was;
        // Своя характеристика вещи — всегда (стрелка, если отличается от надетой); пропадающая — «−столько»
        if (Math.abs(has) < 0.001) return Math.abs(was) < 0.001 ? '' : `<div class="worse">${statLabel(k)} ${formatStat(k, -was)}</div>`;
        const arrow = cur && Math.abs(v) >= 0.001 ? ` <small>(${v > 0 ? '▲' : '▼'})</small>` : '';
        return `<div class="${v < -0.001 ? 'worse' : ''}">${statLabel(k)} ${formatStat(k, has)}${arrow}</div>`;
      })
      .join('');
    card.innerHTML = `
      <div class="rar">${rarityName(it.rarity)}</div>
      <div class="slot-tag">${slotName(it.slot)}</div>
      <div class="ii">${itemIcon3d(it.tpl, it.rarity, me.c, itemIcon(it.tpl, it.rarity))}</div>
      <div class="in">${esc(itemName(it.tpl, it.rarity))}</div>
      <div class="st">${lines}</div>
      ${wrong ? `<div class="who">${t('tavern.only', { cls: className(it.cls!) })}</div>` : cur ? `<div class="who" style="color:#5a4a3a">${t('tavern.sellOld', { n: refund })}</div>` : ''}
      <div class="price"><span class="coin">${COIN}</span>${it.price}</div>`;
  }
}
