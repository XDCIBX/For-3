import { CLASSES, PATHS, PATH_ROUND, PERK_BY_ID, PERK_MAX, PERK_TIME, pathsOf, type HeroClass, type PathId } from '@game/shared';
import { getLang, pathText, perkDesc, perkName, playerName, skillName, t } from '../i18n';
import type { ClientState, PlayerInfo } from '../net/state';
import { sfx } from '../audio/sfx';
import { pathPortrait } from '../render/itemIcons';
import { CLASS_BG, el, esc, fitText, onTap } from './dom';
import { classIcon, skillIcon } from './icons';
import { pathIcon, perkIcon } from './perkIcons';

/** Число с десятичной запятой там, где так принято. */
const num = (v: number) => (getLang() === 'en' ? String(v) : String(v).replace('.', ','));

/** Описание карточки с числом ступени; если ступень растёт — «было → стало». */
export function perkText(id: string, rank: number, grow = false): string {
  const d = PERK_BY_ID[id];
  // Знак «%», «м» и «с» не отрываются от своего числа
  return esc(perkDesc(id)).replace(/(\d|\}) (?=\S{1,2}(?:[\s.,;:]|$))/g, '$1\u00a0').replace(/\{(\d)\}/g, (_m, i: string) => {
    const v = d?.v[Number(i)] ?? [0];
    const at = (r: number) => num(v[Math.min(r, v.length) - 1]);
    return grow && rank > 1 && at(rank - 1) !== at(rank) ? `<s>${at(rank - 1)}</s><b>${at(rank)}</b>` : `<b>${at(rank)}</b>`;
  });
}

const pips = (rank: number, was = rank) => Array.from({ length: PERK_MAX }, (_, i) => `<i class="${i < was ? 'on' : i < rank ? 'on new' : ''}"></i>`).join('');

/** Цвет карточки: свой у класса, золотой у общих, цвет пути — у карточек пути. */
export function perkColor(id: string, cls: HeroClass, path: string): string {
  const d = PERK_BY_ID[id];
  if (id in PATHS) return PATHS[id as PathId].color;
  if (d?.s === 4 && path) return PATHS[path as PathId].color;
  return d?.cls ? CLASSES[cls].color : '#ffc93c';
}

/** Взятые карточки и путь рядом значков (таверна, окно выбора). Нажатие — подпись под рядом. */
export function perkChips(p: PlayerInfo): string {
  const own = Object.entries(p.pk ?? {});
  const path = p.pt ? `<button class="pchip path" data-id="${p.pt}" style="--pc:${PATHS[p.pt as PathId].color}">${pathIcon(p.pt as PathId)}</button>` : '';
  if (!own.length && !path) return '';
  return path + own.map(([id, r]) => `<button class="pchip" data-id="${id}" style="--pc:${perkColor(id, p.c, p.pt)}">${perkIcon(id)}<span class="pp">${pips(r)}</span></button>`).join('');
}

/** Подпись к значку: у карточки — её действие, у пути — черта. */
export function chipNote(p: PlayerInfo, id: string): string {
  if (id in PATHS) {
    const x = pathText(id as PathId);
    return `<b>${esc(x[0])}.</b> ${esc(x[2])}`;
  }
  return `<b>${esc(perkName(id))}.</b> ${perkText(id, p.pk?.[id] ?? 1)}`;
}

/** Нажатия по значкам внутри box показывают подпись в note (второе нажатие — убирает). */
export function wireChips(box: HTMLElement, note: HTMLElement, who: () => PlayerInfo | undefined) {
  box.querySelectorAll<HTMLElement>('.pchip').forEach((c) => {
    const show = (on: boolean) => {
      const p = who();
      box.querySelectorAll('.pchip.sel').forEach((x) => x.classList.remove('sel'));
      note.classList.toggle('show', on && !!p);
      if (!on || !p) return;
      c.classList.add('sel');
      note.innerHTML = chipNote(p, c.dataset.id!);
    };
    onTap(c, () => show(!c.classList.contains('sel')));
    c.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && show(true));
    c.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && show(false));
  });
}

/** Портреты обоих путей — заранее, в передышке после волны: к выбору они уже готовы. */
export function preparePaths(p: PlayerInfo, round: number) {
  if (p.pt || round < PATH_ROUND) return;
  for (const id of pathsOf(p.c)) pathPortrait(id, p.c, p.eq);
}

/** Выбор после волны: три карточки усилений или два пути. Поверх замершего поля боя. */
export class PerkUi {
  readonly el: HTMLElement;
  private onPick: (id: string) => void;
  private key = '';
  private teamKey = '';
  private cards: HTMLElement[] = [];
  private offer: string[] = [];
  private picked = '';
  private st: ClientState | null = null;
  private focus = -1;
  private padPrev = { l: false, r: false, a: true };
  private born = performance.now();
  private keyFn = (e: KeyboardEvent) => this.onKey(e);

  constructor(onPick: (id: string) => void) {
    this.onPick = onPick;
    this.el = el(`
      <div class="screen perk-screen">
        <div class="perk-head">
          <div class="ph-text"><h2></h2><p></p></div>
          <div class="ph-timer"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="18"/><circle class="run" cx="22" cy="22" r="18" pathLength="100"/></svg><b></b></div>
        </div>
        <div class="perk-cards"></div>
        <div class="perk-foot">
          <div class="perk-mine"><div class="lbl">${t('perk.mine')}</div><div class="chips"></div></div>
          <div class="perk-team"></div>
          <div class="perk-note"></div>
        </div>
      </div>`);
    window.addEventListener('keydown', this.keyFn, true);
  }

  dispose() {
    window.removeEventListener('keydown', this.keyFn, true);
    this.el.remove();
  }

  private $(sel: string): HTMLElement {
    return this.el.querySelector(sel)!;
  }

  update(st: ClientState) {
    this.st = st;
    const me = st.me;
    if (!me) return;
    // Предложение приходит в полном снимке — первый кадр фазы может быть ещё без него
    const key = (me.of ?? []).join();
    if (key && key !== this.key) {
      this.key = key;
      this.build(me);
    }
    if (me.pi && !this.picked) this.settle(me.pi);
    const sec = Math.max(0, Math.ceil(st.timer));
    const tb = this.$('.ph-timer b');
    if (tb.textContent !== String(sec)) {
      tb.textContent = String(sec);
      this.$('.ph-timer').classList.toggle('low', sec <= 5);
      this.$('.ph-timer .run').style.strokeDashoffset = String(100 - (Math.min(PERK_TIME, st.timer) / PERK_TIME) * 100);
      if (sec <= 5 && sec > 0 && !this.picked) sfx.click();
    }
    const team = st.order.map((id) => st.players.get(id)!).filter(Boolean);
    const tk = team.map((p) => `${p.id}${p.pi}${p.con}`).join();
    if (tk !== this.teamKey) {
      this.teamKey = tk;
      this.el.classList.toggle('all', team.every((p) => p.pi || (!p.con && !p.bot)));
      this.$('.perk-team').innerHTML = team
        .map((p) => {
          const pick = p.pi ? `<span class="pick" style="--pc:${perkColor(p.pi, p.c, p.pt)}">${perkIcon(p.pi)}</span><span class="pw">${esc(perkName(p.pi))}</span>` : `<span class="dots"><i></i><i></i><i></i></span>`;
          return `<div class="pt ${p.id === me.id ? 'me' : ''} ${p.pi ? 'done' : ''}"><div class="pi" style="background:${CLASS_BG[p.c]}">${classIcon(p.c)}</div><span class="pn">${esc(playerName(p.n))}</span>${pick}</div>`;
        })
        .join('');
    }
    this.pollPad();
  }

  private build(me: PlayerInfo) {
    this.offer = me.of ?? [];
    const path = this.offer[0] in PATHS;
    this.el.classList.toggle('paths', path);
    this.$('.ph-text h2').textContent = t(path ? 'path.title' : 'perk.title');
    this.$('.ph-text p').textContent = t(path ? 'path.sub' : 'perk.sub');
    const box = this.$('.perk-cards');
    box.innerHTML = '';
    this.cards = this.offer.map((id, i) => {
      const c = path ? this.pathCard(id as PathId, me, i) : this.perkCard(id, me, i);
      c.style.setProperty('--i', String(i));
      onTap(c, () => this.pick(id));
      box.appendChild(c);
      return c;
    });
    const chips = this.$('.perk-mine .chips');
    chips.innerHTML = perkChips(me) || `<span class="none">${t('perk.mineNone')}</span>`;
    wireChips(chips, this.$('.perk-note'), () => this.st?.me);
    if (path) sfx.pathway();
    else sfx.cards();
  }

  private perkCard(id: string, me: PlayerInfo, i: number): HTMLElement {
    const d = PERK_BY_ID[id];
    const own = me.pk?.[id] ?? 0;
    const rank = own + 1;
    const s = d?.s ?? -1;
    const sk = s === 4 && me.pt ? me.pt : s >= 0 && s < 4 ? CLASSES[me.c].skills[s].id : '';
    const what = s === 4 && me.pt ? pathText(me.pt as PathId)[3] : sk ? skillName(sk) : t('perk.common');
    const icon = s === 4 && me.pt ? pathIcon(me.pt as PathId) : sk ? skillIcon(sk) : perkIcon('g_echo');
    return el(`
      <div class="pcard r${rank}" style="--pc:${perkColor(id, me.c, me.pt)}">
        <div class="pc-in">
          <div class="pc-tag"><span>${icon}</span>${esc(what)}</div>
          <div class="pc-art"><div class="rays"></div><div class="ico-box">${perkIcon(id)}</div></div>
          <div class="pc-name">${esc(perkName(id))}</div>
          <div class="pc-desc">${perkText(id, rank, true)}</div>
          <div class="pc-foot"><span class="pp">${pips(rank, own)}</span><em>${own ? t('perk.rank', { n: rank }) : t('perk.new')}</em></div>
        </div>
        <kbd>${i + 1}</kbd>
      </div>`);
  }

  private pathCard(id: PathId, me: PlayerInfo, i: number): HTMLElement {
    const [name, who, trait, skill, desc] = pathText(id);
    return el(`
      <div class="pcard path" style="--pc:${PATHS[id].color}">
        <div class="pc-in">
          <div class="pp-hero"><div class="rays"></div>${pathPortrait(id, me.c, me.eq, pathIcon(id))}</div>
          <div class="pp-text">
            <div class="pc-name">${esc(name)}</div>
            <div class="pp-who">${esc(who)}</div>
            <div class="pp-skill"><div class="ico-box">${pathIcon(id)}</div><div><small>${t('path.skill')}</small><b>${esc(skill)}</b><span>${esc(desc)}</span></div></div>
            <div class="pp-trait"><small>${t('path.trait')}</small><span>${esc(trait)}</span></div>
          </div>
        </div>
        <kbd>${i + 1}</kbd>
      </div>`);
  }

  private pick(id: string) {
    // Полсекунды после появления не считаем: палец мог остаться на кнопке атаки
    if (this.picked || performance.now() - this.born < 500) return;
    this.onPick(id);
    this.settle(id);
  }

  /** Карточка взята: она вспыхивает, остальные гаснут. */
  private settle(id: string) {
    this.picked = id;
    this.el.classList.add('picked');
    this.cards.forEach((c, i) => c.classList.add(this.offer[i] === id ? 'chosen' : 'lost'));
    const path = id in PATHS;
    if (this.offer.length && !path) sfx.perk();
    this.$('.ph-text p').textContent = t('perk.wait');
    if (!path) return;
    // Путь: карточки уходят, и видно, как герой превращается; в миг вспышки — его новое имя
    if (this.offer.length) sfx.card();
    const [name, who, , skill] = pathText(id as PathId);
    const box = this.$('.perk-cards');
    const r = box.getBoundingClientRect();
    // Карточки гаснут там, где были, пока остальное перестраивается
    Object.assign(box.style, { position: 'absolute', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px` });
    this.el.classList.add('rite');
    this.el.style.setProperty('--pc', PATHS[id as PathId].color);
    const title = el(`<div class="rite-name"><b>${esc(name)}</b><i>${esc(who)}</i><span>${pathIcon(id as PathId)}${esc(skill)}</span></div>`);
    this.el.appendChild(title);
    fitText(title.querySelector('b')!);
  }

  private setFocus(i: number) {
    if (!this.cards.length || this.picked) return;
    this.focus = (i + this.cards.length) % this.cards.length;
    this.cards.forEach((c, k) => c.classList.toggle('focus', k === this.focus));
    sfx.click();
  }

  private onKey(e: KeyboardEvent) {
    if (e.repeat || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
    if (n >= 0 && n < this.offer.length) this.pick(this.offer[n]);
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.setFocus(this.focus < 0 ? 0 : this.focus - 1);
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') this.setFocus(this.focus + 1);
    else if ((e.code === 'Enter' || e.code === 'Space') && this.focus >= 0) this.pick(this.offer[this.focus]);
    else return;
    e.preventDefault();
  }

  /** Геймпад: крестовина или стик — выбор, A — взять. */
  private pollPad() {
    const gp = [...(navigator.getGamepads?.() ?? [])].find((g) => g && g.connected);
    if (!gp) return;
    const on = (i: number) => !!gp.buttons[i]?.pressed;
    const now = { l: on(14) || (gp.axes[0] ?? 0) < -0.5, r: on(15) || (gp.axes[0] ?? 0) > 0.5, a: on(0) };
    if (now.l && !this.padPrev.l) this.setFocus(this.focus < 0 ? 0 : this.focus - 1);
    if (now.r && !this.padPrev.r) this.setFocus(this.focus + 1);
    if (now.a && !this.padPrev.a && this.focus >= 0) this.pick(this.offer[this.focus]);
    this.padPrev = now;
  }
}
