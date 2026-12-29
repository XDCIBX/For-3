import { nextSiege, siegeOut, siegeWinner, type SiegePair, type SiegeResult, type SiegeStep } from '@game/shared';
import type { ClientState } from '../net/state';
import { playerName, t } from '../i18n';
import { CLASS_BG, el, esc, fitText } from './dom';
import { classIcon } from './icons';

/** Название осады турнира: «Осада 1», «Осада 2», «Финал осад». */
export const siegeName = (k: SiegeStep) => (k === 'final' ? t('hud.siegeFinal') : t('hud.siege', { i: k === 'first' ? 1 : 2 }));

const online = (st: ClientState) => [...st.players.values()].filter((p) => p.bot || p.con).map((p) => p.id);

function hero(st: ClientState, id: string, cls = ''): string {
  const p = st.players.get(id);
  if (!p) return `<span class="cn ${cls}">?</span>`;
  return `<span class="cn ${cls}${id === st.myId ? ' me' : ''}"><i style="background:${CLASS_BG[p.c]}">${classIcon(p.c)}</i><b>${esc(playerName(p.n))}</b></span>`;
}

function row(st: ClientState, s: SiegePair & { win?: boolean | null }, state: string): string {
  const done = s.win !== null && s.win !== undefined;
  const won = done ? siegeWinner(s as SiegeResult) : '';
  const side = (id: string) => hero(st, id, done ? (id === won ? 'won' : 'lost') : '');
  return `<div class="cup-row ${state}"><span class="cl">${siegeName(s.k)}</span><span class="cp">${side(s.a)}<span class="cx">${done ? (s.win ? '⚔️' : '🛡️') : '⚔️'}</span>${side(s.d)}</span></div>`;
}

/** Сетка турнира: сыгранные осады, следующая и — если до него ещё далеко — финал с неизвестным соперником. */
export function cupHtml(st: ClientState, list: SiegeResult[], next: SiegePair | null = null): string {
  const out = list.map((s) => row(st, s, s.win === null ? 'now' : 'done'));
  if (next) {
    out.push(row(st, next, 'next'));
    const first = list[0];
    if (next.k === 'second' && first && siegeWinner(first) !== next.a && siegeWinner(first) !== next.d)
      out.push(`<div class="cup-row later"><span class="cl">${siegeName('final')}</span><span class="cp">${hero(st, siegeWinner(first))}<span class="cx">⚔️</span><span class="cn"><b>${t('cup.tbd', { n: 2 })}</b></span></span></div>`);
  }
  return `<div class="cup">${out.join('')}</div>`;
}

/** Следующая пара строкой — в лавке участников осады; кто выбыл, видит своё место. */
export function cupNext(st: ClientState): string {
  const list = st.snap?.sl ?? [];
  if (siegeOut(list, online(st)) === st.myId) return `<div class="cup-next">🥉 ${t('cup.third')}</div>`;
  const n = st.snap?.nx ?? nextSiege(list, online(st));
  const nm = (id: string) => esc(playerName(st.players.get(id)?.n ?? '?'));
  return n ? `<div class="cup-next">▶ <b>${siegeName(n.k)}</b> · ${nm(n.a)} ⚔️ ${nm(n.d)}</div>` : '';
}

/** Места осад с медалями. */
export function placesHtml(st: ClientState, places: string[]): string {
  return `<div class="cup-places">${places.slice(0, 3).map((id, i) => `<div class="cup-place p${i + 1}"><span class="medal">${'🥇🥈🥉'.match(/./gu)![i]}</span>${hero(st, id)}</div>`).join('')}</div>`;
}

/** Третий игрок, пока двое других у торговца: сетка турнира и сколько ждать. */
export class CupWaitUi {
  readonly el: HTMLElement;
  private key = '';

  constructor() {
    this.el = el(`
      <div class="screen cup-wait">
        <div class="panel">
          <div class="cup-head"><h2>🏰 ${t('cup.title')}</h2><div class="timer">45</div></div>
          <div class="cup-box"></div>
          <div class="cup-note">💰 ${t('cup.atShop')}</div>
        </div>
      </div>`);
    fitText(this.el.querySelector<HTMLElement>('h2')!);
  }

  update(st: ClientState) {
    const tm = this.el.querySelector<HTMLElement>('.timer')!;
    const sec = `⏳ ${Math.ceil(st.timer)}`;
    if (tm.textContent !== sec) tm.textContent = sec;
    const html = cupHtml(st, st.snap?.sl ?? [], st.snap?.nx ?? null);
    if (html === this.key) return;
    this.key = html;
    this.el.querySelector('.cup-box')!.innerHTML = html;
  }
}

