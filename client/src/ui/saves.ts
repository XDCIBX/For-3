import { MAX_ROUNDS, isPvpRound, type Phase } from '@game/shared';
import { className, getLang, t, type UiKey } from '../i18n';
import { dropSave, listSaves, type SaveEntry } from '../saves';
import { sfx } from '../audio/sfx';
import { CLASS_BG, el, fitText, onTap } from './dom';
import { classIcon } from './icons';

/** Место в игре словами: «в бою», «таверна», «начало волны»… */
export function placeOf(e: SaveEntry): string {
  const s = e.s;
  // Без точного места продолжаем с контрольной точки
  const ph: Phase = s.live ? s.ph : s.at === 'prep' ? 'siege_prep' : s.at === 'start' ? 'intro' : s.rd >= MAX_ROUNDS ? 'world' : 'perk';
  const k: UiKey =
    ph === 'intro' ? 'save.at.start' : ph === 'battle' ? 'save.at.battle' : ph === 'clear' || ph === 'perk' ? 'save.at.done' : ph === 'tavern' ? 'save.at.tavern' : ph === 'town' ? 'save.at.town'
    : ph === 'world' ? 'save.at.world' : ph.startsWith('siege') ? 'save.at.siege' : 'save.at.duel';
  return t(k);
}

export const saveTitle = (e: SaveEntry) => t('save.wave', { n: e.s.rd, m: MAX_ROUNDS });

function when(ms: number): string {
  try {
    return new Intl.DateTimeFormat(getLang(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ms);
  } catch {
    return new Date(ms).toLocaleString();
  }
}

/** Список сохранений: продолжить одному с ботами, продолжить с друзьями, удалить. */
export function savesModal(act: { play(e: SaveEntry): void; friends?: (e: SaveEntry) => void; empty(): void }): HTMLElement {
  const m = el(`
    <div class="screen modal saves">
      <div class="panel">
        <h2>${t('save.title')}</h2>
        <div class="save-list"></div>
        <button class="btn gold" id="ok">${t('save.back')}</button>
      </div>
    </div>`);
  const box = m.querySelector('.save-list')!;
  m.querySelector('#ok')!.addEventListener('click', () => (sfx.click(), m.remove()));
  for (const e of listSaves()) {
    const s = e.s;
    const card = el(`
      <div class="save-card ${e.auto ? 'auto' : ''}">
        <div class="save-team">${s.H.map((h) => `<div class="save-av ${h.c === e.me ? 'me' : ''}" style="background:${CLASS_BG[h.c]}" title="${className(h.c)}">${classIcon(h.c)}</div>`).join('')}</div>
        <div class="save-info">
          <div class="save-wave">${saveTitle(e)} <span class="save-place">${isPvpRound(s.rd) && s.at === 'start' && !s.live ? t('save.at.duel') : placeOf(e)}</span></div>
          <div class="save-sub"><span class="save-tag">${t(e.auto ? 'save.auto' : 'save.own')}</span> <span>${when(e.t)}</span> <span>· ${t(`diff.${s.df}`)}</span>${e.net ? ` <span>· ${t('save.net')}</span>` : ''}</div>
        </div>
        <div class="save-act">
          <button class="btn small ${e.net && act.friends ? '' : 'green'}" data-a="play">${t('save.play')}</button>
          ${act.friends ? `<button class="btn small ${e.net ? 'green' : ''}" data-a="friends">${t('save.friends')}</button>` : ''}
          <button class="btn small ghost save-del" data-a="del" aria-label="${t('save.delete')}">✕</button>
        </div>
      </div>`);
    const on = (a: string, f: () => void) => {
      const b = card.querySelector<HTMLElement>(`[data-a="${a}"]`);
      if (b) onTap(b, () => (sfx.unlock(), sfx.click(), f()));
    };
    on('play', () => act.play(e));
    on('friends', () => act.friends?.(e));
    let armed = 0;
    on('del', () => {
      const b = card.querySelector<HTMLElement>('[data-a="del"]')!;
      // Удаление — со второго нажатия
      if (performance.now() - armed > 3000) {
        armed = performance.now();
        b.textContent = t('save.deleteSure');
        b.classList.replace('ghost', 'red');
        setTimeout(() => {
          b.textContent = '✕';
          b.classList.replace('red', 'ghost');
        }, 3000);
        return;
      }
      dropSave(e.key);
      card.remove();
      if (!box.children.length) (m.remove(), act.empty());
    });
    for (const b of card.querySelectorAll<HTMLElement>('[data-a="play"],[data-a="friends"]')) fitText(b);
    box.appendChild(card);
  }
  return m;
}
