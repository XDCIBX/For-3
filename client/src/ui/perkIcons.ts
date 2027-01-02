import type { ComboId, PathId } from '@game/shared';

/**
 * Значки карточек усилений, умений путей и связок. Собираются из общих мотивов (молния, пламя, волк, стрела…), чтобы все
 * шестьдесят выглядели одним набором: плотная заливка, тёмный контур, светлый блик.
 */

const INK = '#24161c';
/** Контур, толщина которого не зависит от масштаба мотива. */
const ol = (s: number, w = 3) => `stroke="${INK}" stroke-width="${(w / s).toFixed(2)}" stroke-linejoin="round" stroke-linecap="round"`;
const at = (x: number, y: number, s: number, r: number, body: string) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${body}</g>`;

// ------------------------------------------------------------------ мотивы (нарисованы вокруг нуля, размах ≈ 20)

const bolt = (x: number, y: number, s = 1, r = 0, c = '#ffe14a') => at(x, y, s, r, `<path d="M4 -20 L-10 3 L-1 3 L-5 20 L11 -5 L2 -5 L8 -20 Z" fill="${c}" ${ol(s)}/><path d="M3 -15 L-5 0" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".85"/>`);
const flame = (x: number, y: number, s = 1, r = 0, a = '#ff6a1a', b = '#ffe27a') =>
  at(x, y, s, r, `<path d="M0 20 C-13 20 -17 8 -11 -2 C-9 4 -5 4 -5 0 C-7 -9 0 -17 8 -21 C6 -11 13 -7 14 2 C16 12 11 20 0 20 Z" fill="${a}" ${ol(s)}/><path d="M0 17 C-7 17 -8 9 -4 4 C-1 9 4 7 3 0 C10 6 9 17 0 17 Z" fill="${b}"/>`);
const drop = (x: number, y: number, s = 1, r = 0, c = '#e2283a') => at(x, y, s, r, `<path d="M0 -20 C7 -8 13 -2 13 7 A13 13 0 0 1 -13 7 C-13 -2 -7 -8 0 -20 Z" fill="${c}" ${ol(s)}/><path d="M-7 7 A7 7 0 0 0 -1 13" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".75"/>`);
const flake = (x: number, y: number, s = 1, c = '#d8f6ff') => {
  const arm = '<path d="M0 0 V-20 M-5 -16 L0 -11 L5 -16"/>';
  const six = [0, 60, 120, 180, 240, 300].map((r) => `<g transform="rotate(${r})">${arm}</g>`).join('');
  return at(x, y, s, 0, `<g fill="none" stroke="${INK}" stroke-width="${6 / s}" stroke-linecap="round" stroke-linejoin="round">${six}</g><g fill="none" stroke="${c}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">${six}</g>`);
};
const star = (x: number, y: number, s = 1, r = 0, c = '#ffd23a') => at(x, y, s, r, `<path d="M0 -20 L5.6 -7 L19 -6 L8.8 3 L12 16.5 L0 9.4 L-12 16.5 L-8.8 3 L-19 -6 L-5.6 -7 Z" fill="${c}" ${ol(s)}/>`);
const burst = (x: number, y: number, s = 1, a = '#ff8a2a', b = '#ffe88a') =>
  at(x, y, s, 0, `<path d="M0 -21 L5 -10 L15 -15 L11 -4 L21 0 L11 5 L15 15 L5 10 L0 21 L-5 10 L-15 15 L-11 5 L-21 0 L-11 -4 L-15 -15 L-5 -10 Z" fill="${a}" ${ol(s)}/><path d="M0 -10 L3 -4 L9 -5 L6 0 L9 6 L3 5 L0 11 L-3 5 L-9 6 L-6 0 L-9 -5 L-3 -4 Z" fill="${b}"/>`);
const shield = (x: number, y: number, s = 1, a = '#5aa8ff', b = '#fff') =>
  at(x, y, s, 0, `<path d="M0 -20 C6 -16 12 -15 17 -15 C18 4 12 14 0 20 C-12 14 -18 4 -17 -15 C-12 -15 -6 -16 0 -20 Z" fill="${a}" ${ol(s)}/><path d="M0 -14 C4 -11 8 -10 12 -10 C12 4 8 10 0 14 Z" fill="${b}" opacity=".35"/>`);
const wolf = (x: number, y: number, s = 1, c = '#8af4ff', e = '#fff', r = 0) =>
  at(x, y, s, r, `<path d="M-17 -20 L-6 -11 H6 L17 -20 L16 -2 L10 8 L4 18 H-4 L-10 8 L-16 -2 Z" fill="${c}" ${ol(s)}/><path d="M-11 -4 L-4 0 L-9 2 Z M11 -4 L4 0 L9 2 Z" fill="${e}" ${ol(s, 1.6)}/><path d="M-4 12 H4 L0 17 Z" fill="${INK}"/>`);
const arrow = (x: number, y: number, s = 1, r = 0, tip = '#eef4fa', fl = '#ff5a48') =>
  at(x, y, s, r, `<path d="M0 20 V-10" ${ol(s, 6)}/><path d="M0 20 V-10" stroke="#d8ac6a" stroke-width="3.4" stroke-linecap="round"/><path d="M0 -22 L8 -8 L0 -11 L-8 -8 Z" fill="${tip}" ${ol(s, 2.6)}/><path d="M0 12 L-7 16 V23 L0 19 L7 23 V16 Z" fill="${fl}" ${ol(s, 2.4)}/>`);
const sword = (x: number, y: number, s = 1, r = 0, c = '#eef4fa', g = '#ffc93c') =>
  at(x, y, s, r, `<path d="M-4.5 8 V-17 L0 -24 L4.5 -17 V8 Z" fill="${c}" ${ol(s)}/><path d="M0 -19 V6" stroke="#8fa8bc" stroke-width="2"/><path d="M-11 8 H11 V12.5 H-11 Z" fill="${g}" ${ol(s, 2.6)}/><path d="M-2.6 12.5 H2.6 V21 H-2.6 Z" fill="#6a3a24" ${ol(s, 2.6)}/>`);
const axe = (x: number, y: number, s = 1, r = 0, c = '#ff5a3a') =>
  at(x, y, s, r, `<path d="M-2.5 -18 H2.5 V22 H-2.5 Z" fill="#7a4a2a" ${ol(s, 2.6)}/><path d="M2 -16 C12 -20 18 -10 16 4 C12 -2 8 -3 2 -3 Z" fill="${c}" ${ol(s)}/><path d="M-2 -16 C-12 -20 -18 -10 -16 4 C-12 -2 -8 -3 -2 -3 Z" fill="${c}" ${ol(s)}/>`);
const skull = (x: number, y: number, s = 1, c = '#f4ead6', e = INK) =>
  at(x, y, s, 0, `<path d="M-15 -2 C-15 -24 15 -24 15 -2 C15 4 12 7 9 8 V16 H-9 V8 C-12 7 -15 4 -15 -2 Z" fill="${c}" ${ol(s)}/><path d="M-9 -4 a4.6 4.6 0 1 0 9.2 0 a4.6 4.6 0 1 0 -9.2 0 M2 -4 a4.6 4.6 0 1 0 9.2 0 a4.6 4.6 0 1 0 -9.2 0" transform="translate(-1 0)" fill="${e}"/><path d="M-4 10 V16 M0 10 V16 M4 10 V16" ${ol(s, 2)}/>`);
const moon = (x: number, y: number, s = 1, r = 0, c = '#e8f0ff') => at(x, y, s, r, `<path d="M6 -19 A20 20 0 1 0 19 8 A15 15 0 0 1 6 -19 Z" fill="${c}" ${ol(s)}/><circle cx="-7" cy="3" r="2.6" fill="#a8bce0"/><circle cx="1" cy="11" r="2" fill="#a8bce0"/>`);
const claws = (x: number, y: number, s = 1, r = 0, c = '#ffb070') => {
  const p = '<path d="M-11 -18 C-6 -4 -5 6 -9 19"/><path d="M0 -20 C5 -5 6 7 2 21"/><path d="M11 -18 C16 -5 17 6 13 18"/>';
  return at(x, y, s, r, `<g fill="none" stroke="${INK}" stroke-width="${8.5 / s}" stroke-linecap="round">${p}</g><g fill="none" stroke="${c}" stroke-width="4.6" stroke-linecap="round">${p}</g>`);
};
const rock = (x: number, y: number, s = 1, r = 0, c = '#a89c8c') => at(x, y, s, r, `<path d="M-16 8 L-12 -8 L-2 -16 L11 -11 L17 3 L10 15 L-8 16 Z" fill="${c}" ${ol(s)}/><path d="M-12 -8 L-1 -4 L11 -11 M-1 -4 L-2 7 L10 15 M-2 7 L-16 8" stroke="${INK}" stroke-width="1.8" fill="none" opacity=".45"/>`);
const bomb = (x: number, y: number, s = 1, c = '#4a4654') =>
  at(x, y, s, 0, `<path d="M8 -12 C10 -18 15 -19 17 -21" fill="none" ${ol(s, 4)}/><circle cx="-2" cy="4" r="16" fill="${c}" ${ol(s)}/><path d="M3 -14 L12 -8 L8 -2 L0 -9 Z" fill="#8a8694" ${ol(s, 2.4)}/><path d="M-12 2 A11 11 0 0 1 -5 -7" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/><circle cx="18" cy="-22" r="4" fill="#ffd23a" ${ol(s, 2)}/>`);
const rocket = (x: number, y: number, s = 1, r = 0) =>
  at(x, y, s, r, `<path d="M-4 14 L0 25 L4 14 Z" fill="#ffd23a" ${ol(s, 2.4)}/><path d="M-6 6 L-13 16 L-5 14 M6 6 L13 16 L5 14" fill="#c8a24a" ${ol(s, 2.6)}/><path d="M-6 14 V-8 C-6 -15 -3 -19 0 -22 C3 -19 6 -15 6 -8 V14 Z" fill="#e6e0d4" ${ol(s)}/><path d="M-6 -8 C-6 -15 -3 -19 0 -22 C3 -19 6 -15 6 -8 Z" fill="#e2402a"/><circle cx="0" cy="0" r="2.8" fill="#5aa8ff" ${ol(s, 2)}/>`);
const spirit = (x: number, y: number, s = 1, r = 0, c = '#6ff0ff') => at(x, y, s, r, `<path d="M0 22 C-4 12 -14 8 -14 -4 A14 14 0 0 1 14 -4 C14 8 4 12 0 22 Z" fill="${c}" ${ol(s)}/><circle cx="-5" cy="-5" r="3" fill="${INK}"/><circle cx="5" cy="-5" r="3" fill="${INK}"/>`);
const heart = (x: number, y: number, s = 1, c = '#ff5a6a') => at(x, y, s, 0, `<path d="M0 18 C-22 4 -18 -16 -7 -15 C-3 -15 0 -11 0 -8 C0 -11 3 -15 7 -15 C18 -16 22 4 0 18 Z" fill="${c}" ${ol(s)}/><path d="M-11 -4 C-11 -8 -9 -10 -6 -10" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/>`);
const orb = (x: number, y: number, s = 1, a = '#8a5cff', b = '#e8d8ff') => at(x, y, s, 0, `<circle r="15" fill="${a}" ${ol(s)}/><circle cx="-4" cy="-4" r="6" fill="${b}" opacity=".9"/>`);
const golem = (x: number, y: number, s = 1, e = '#ffb03a', c = '#7c7068') => at(x, y, s, 0, `<path d="M-15 -8 L-8 -18 H8 L15 -8 L17 8 L9 17 H-9 L-17 8 Z" fill="${c}" ${ol(s)}/><path d="M-9 -3 H-3 M3 -3 H9" stroke="${e}" stroke-width="4.4" stroke-linecap="round"/><path d="M-7 9 L0 5 L7 9" stroke="${INK}" stroke-width="2.6" fill="none"/>`);
const turret = (x: number, y: number, s = 1) => at(x, y, s, 0, `<path d="M-9 18 L-4 4 M9 18 L4 4" ${ol(s, 5)}/><path d="M-11 -8 H7 V6 H-11 Z" fill="#c8a24a" ${ol(s)}/><path d="M6 -5 H20 V2 H6 Z" fill="#9aa2ac" ${ol(s, 2.6)}/><circle cx="-3" cy="-1" r="3.4" fill="#ff7a3a" ${ol(s, 2)}/>`);
const glaive = (x: number, y: number, s = 1, r = 0, c = '#e4eaee') =>
  at(x, y, s, r, `<path d="M0 -20 C13 -18 19 -7 17 1 C13 -6 8 -10 0 -10 Z" fill="${c}" ${ol(s, 2.6)}/><path d="M0 20 C-13 18 -19 7 -17 -1 C-13 6 -8 10 0 10 Z" fill="${c}" ${ol(s, 2.6)}/><path d="M-7 -4 L7 4" ${ol(s, 7)}/><circle r="6" fill="#2c2733" ${ol(s, 2.4)}/><circle r="2.4" fill="#5a92ff"/>`);
const paw = (x: number, y: number, s = 1, c = '#8a5a36', r = 0) => at(x, y, s, r, `<path d="M-13 9 C-13 -2 13 -2 13 9 C13 18 -13 18 -13 9 Z" fill="${c}" ${ol(s)}/><g fill="${c}" ${ol(s, 2.6)}><ellipse cx="-14" cy="-4" rx="4.6" ry="6.4"/><ellipse cx="-5" cy="-12" rx="4.8" ry="7"/><ellipse cx="5" cy="-12" rx="4.8" ry="7"/><ellipse cx="14" cy="-4" rx="4.6" ry="6.4"/></g>`);
const totem = (x: number, y: number, s = 1) => at(x, y, s, 0, `<path d="M-8 -12 H8 V20 H-8 Z" fill="#8a5a2b" ${ol(s)}/><path d="M-8 4 H8" ${ol(s, 2.4)}/><path d="M-17 -9 L-8 -5 M17 -9 L8 -5" stroke="#d9a441" stroke-width="5" stroke-linecap="round"/><path d="M-4 -5 H-1 M1 -5 H4 M-4 11 H-1 M1 11 H4" stroke="#6ff0ff" stroke-width="3"/>`);
const hourglass = (x: number, y: number, s = 1) => at(x, y, s, 0, `<path d="M-11 -16 H11 C11 -6 3 -3 3 0 C3 3 11 6 11 16 H-11 C-11 6 -3 3 -3 0 C-3 -3 -11 -6 -11 -16 Z" fill="#dff4ff" ${ol(s)}/><path d="M-6 -9 H6 L0 -2 Z M-8 14 C-6 7 6 7 8 14 Z" fill="#ffc93c"/><path d="M-13 -17 H13 M-13 17 H13" ${ol(s, 5)}/>`);
const dirkShape = (s: number) => `<path d="M0 -24 L5 -12 L4 3 H-4 L-5 -12 Z" fill="#eef3ff" ${ol(s, 2.6)}/><path d="M0 -19 V1" stroke="#8c9ad8" stroke-width="2"/><path d="M-9 3 H9 V7 H-9 Z" fill="#ffc93c" ${ol(s, 2.4)}/><path d="M-3 7 H3 V16 H-3 Z" fill="#3a4478" ${ol(s, 2.4)}/><circle cy="18.5" r="3.4" fill="none" stroke="${INK}" stroke-width="${(4.6 / s).toFixed(2)}"/><circle cy="18.5" r="3.4" fill="none" stroke="#ffc93c" stroke-width="2.4"/>`;
const dirk = (x: number, y: number, s = 1, r = 0) => at(x, y, s, r, dirkShape(s));
/** Тень: капюшон с кошачьими ушками, из темноты смотрят два глаза. */
const hood = (x: number, y: number, s = 1) =>
  at(x, y, s, 0, `<path d="M-18 20 C-21 4 -20 -8 -15 -14 L-15 -25 L-7 -19 C-3 -21 3 -21 7 -19 L15 -25 L15 -14 C20 -8 21 4 18 20 C8 25 -8 25 -18 20 Z" fill="#3a4478" ${ol(s)}/><path d="M-11 2 C-11 -12 11 -12 11 2 C11 14 -11 14 -11 2 Z" fill="#12142a"/><path d="M-18 13 C-8 19 8 19 18 13 V20 C8 25 -8 25 -18 20 Z" fill="#ffc93c" ${ol(s, 2.4)}/><ellipse cx="-4.6" cy="2" rx="2.6" ry="3.6" fill="#dfe6ff"/><ellipse cx="4.6" cy="2" rx="2.6" ry="3.6" fill="#dfe6ff"/>`);
const catHead = (x: number, y: number, s = 1) =>
  at(x, y, s, 0, `<path d="M-19 -19 L-7 -12 H7 L19 -19 L18 2 C16 14 8 19 0 19 C-8 19 -16 14 -18 2 Z" fill="#241a22" ${ol(s)}/><path d="M-15 -13 L-9 -9 L-14 -5 Z M15 -13 L9 -9 L14 -5 Z" fill="#ff9a3a"/><path d="M-13 -1 C-10 -7 -5 -5 -3 1 C-7 3 -11 2 -13 -1 Z M13 -1 C10 -7 5 -5 3 1 C7 3 11 2 13 -1 Z" fill="#ffc93c"/><path d="M-7.5 -4 V2 M7.5 -4 V2" stroke="#241a22" stroke-width="2.2"/><path d="M-3 7 H3 L0 10 Z" fill="#ff9a3a"/><path d="M-10 9 L-23 7 M-10 12 L-22 14 M10 9 L23 7 M10 12 L22 14" stroke="#ffe3a0" stroke-width="1.8" stroke-linecap="round"/>`);
const puffs = (x: number, y: number, s = 1, a = '#3a4064', b = '#5c668e') =>
  at(x, y, s, 0, `<path d="M-22 12 C-32 8 -28 -8 -18 -7 C-18 -20 -2 -24 4 -14 C14 -20 24 -10 20 -2 C30 2 26 14 17 13 C10 20 -2 18 -6 14 C-12 18 -20 17 -22 12 Z" fill="${a}" ${ol(s)}/><path d="M-17 2 C-16 -4 -11 -5 -8 -2 M-6 -10 C-3 -14 2 -13 4 -8 M9 -4 C13 -8 18 -5 16 0" fill="none" stroke="${b}" stroke-width="3.6" stroke-linecap="round"/>`);
/** Круглый фиал: l — жидкость, d — её тень. */
const phialI = (x: number, y: number, s = 1, r = 0, l = '#4fe0a0', d = '#1f9a70') =>
  at(x, y, s, r, `<path d="M-5 -20 H5 V-8 C16 -4 18 8 13 14 C7 22 -7 22 -13 14 C-18 8 -16 -4 -5 -8 Z" fill="#e6fbf4" ${ol(s)}/><path d="M-13.5 3 C-8 0 -4 6 1 3 C6 0 10 4 13.6 3 C14.5 8 13 12 11.5 14 C6 20 -6 20 -11.5 14 C-13 12 -14.5 8 -13.5 3 Z" fill="${l}"/><path d="M-11.5 14 C-6 20 6 20 11.5 14 C6 16 -6 16 -11.5 14 Z" fill="${d}"/><path d="M-6.5 -25 H6.5 V-19 H-6.5 Z" fill="#a8743e" ${ol(s, 2.6)}/><path d="M-9 -1 C-8 -3 -7 -4 -5 -5" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/>`);
/** Коническая колба с едкой смесью. */
const coneI = (x: number, y: number, s = 1, r = 0, l = '#c0e41c', d = '#7a9a08') =>
  at(x, y, s, r, `<path d="M-5 -20 H5 V-8 L16 14 C17 18 15 20 12 20 H-12 C-15 20 -17 18 -16 14 L-5 -8 Z" fill="#eefbe4" ${ol(s)}/><path d="M-10.5 3 C-6 0 -2 6 3 3 C6 1 8 2 10.5 3 L15 13 C16 17 14 18.4 12 18.4 H-12 C-14 18.4 -16 17 -15 13 Z" fill="${l}"/><path d="M-15 14 C-16 17 -14 18.4 -12 18.4 H12 C14 18.4 16 17 15 14 C8 16 -8 16 -15 14 Z" fill="${d}"/><path d="M-6.5 -25 H6.5 V-19 H-6.5 Z" fill="#a8743e" ${ol(s, 2.6)}/><circle cx="-4" cy="9" r="2.4" fill="#fff" opacity=".7"/><circle cx="5" cy="11" r="1.8" fill="#fff" opacity=".6"/>`);
const bubbleI = (x: number, y: number, r: number, c = '#e6fff2') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" ${ol(1, 2.2)}/><circle cx="${x - r * 0.3}" cy="${y - r * 0.35}" r="${(r * 0.26).toFixed(1)}" fill="#fff"/>`;
const steamI = (x: number, y: number, s = 1, r = 0) => at(x, y, s, r, `<path d="M-4 16 C-12 8 4 2 -3 -6 C-7 -11 -3 -16 2 -18" fill="none" stroke="${INK}" stroke-width="${8 / s}" stroke-linecap="round"/><path d="M-4 16 C-12 8 4 2 -3 -6 C-7 -11 -3 -16 2 -18" fill="none" stroke="#f2fbf8" stroke-width="${4.4 / s}" stroke-linecap="round"/>`);
const coinI = (x: number, y: number, s = 1) => at(x, y, s, 0, `<circle r="17" fill="#ffd23a" ${ol(s)}/><circle r="11.5" fill="none" stroke="#c88a10" stroke-width="2.6"/><path d="M0 -6 V6 M-5 -4 H5 M-4 7 H4" stroke="#c88a10" stroke-width="3" stroke-linecap="round"/><path d="M-12 -5 A13 13 0 0 1 -5 -12" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/>`);
const weightI = (x: number, y: number, s = 1) => at(x, y, s, 0, `<path d="M-6 -12 C-10 -26 10 -26 6 -12" fill="none" ${ol(s, 9)}/><path d="M-6 -12 C-10 -26 10 -26 6 -12" fill="none" stroke="#a8aebc" stroke-width="4"/><path d="M-10 -12 H10 L18 18 H-18 Z" fill="#6a707e" ${ol(s)}/><path d="M-8 -7 L-12 11" stroke="#fff" stroke-width="2.8" stroke-linecap="round" opacity=".45"/><path d="M0 -3 V11 M-6 -1 H6" stroke="#ffd23a" stroke-width="3.2" stroke-linecap="round"/>`);
const barrelI = (x: number, y: number, s = 1, r = 0) => at(x, y, s, r, `<path d="M-13 -18 H13 C19 -6 19 6 13 18 H-13 C-19 6 -19 -6 -13 -18 Z" fill="#a8683a" ${ol(s)}/><path d="M-5 -18 C-7 -6 -7 6 -5 18 M5 -18 C7 -6 7 6 5 18" stroke="${INK}" stroke-width="1.8" fill="none" opacity=".5"/><path d="M-16 -9 H16 M-16 9 H16" ${ol(s, 6)}/><path d="M-15.5 -9 H15.5 M-15.5 9 H15.5" stroke="#aab2bc" stroke-width="3"/>`);
/** Кольца расходящейся волны под мотивом. */
const ground = (y: number, c: string, rx = 25) => `<ellipse cx="32" cy="${y}" rx="${rx}" ry="${rx * 0.3}" fill="${c}" opacity=".35"/><ellipse cx="32" cy="${y}" rx="${rx}" ry="${rx * 0.3}" fill="none" stroke="${INK}" stroke-width="5"/><ellipse cx="32" cy="${y}" rx="${rx}" ry="${rx * 0.3}" fill="none" stroke="${c}" stroke-width="2.6"/>`;
/** Дуга-росчерк с контуром. */
const arc = (d: string, c: string, w = 4) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w + 4}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
/** Стрелки, сходящиеся к центру (притяжение). */
const inward = (c: string, x = 32, y = 32, R = 27, r = 17) =>
  [35, 145, 215, 325].map((a) => at(x, y, 1, a, `<path d="M${R} -5 L${r} 0 L${R} 5 Z" fill="${c}" ${ol(1, 2.4)}/>`)).join('');
const plus = (x: number, y: number, s = 1, c = '#7dff6a') => at(x, y, s, 0, `<path d="M-4 -12 H4 V-4 H12 V4 H4 V12 H-4 V4 H-12 V-4 H-4 Z" fill="${c}" ${ol(s, 2.8)}/>`);

const PERK_ART: Record<string, string> = {
  // Воин
  w_wave: arc('M40 10 C58 22 58 42 40 54', '#bfe6ff', 6) + arc('M30 16 C42 25 42 39 30 48', '#e8f6ff', 4) + sword(18, 34, 0.95, 24),
  w_bleed: sword(26, 30, 1.05, 32) + drop(47, 42, 0.72) + drop(36, 54, 0.4),
  w_crush: ground(48, '#ffb35a') + arc('M32 48 L22 40 M32 48 L44 40 M32 48 L32 56', '#ffd98a', 2) + shield(32, 25, 1.02, '#d0463a'),
  w_rush: arc('M6 20 H22 M4 32 H18 M6 44 H22', '#ffd23a', 3.4) + shield(41, 32, 0.95, '#d0463a'),
  w_vortex: arc('M32 32 m-3 0 a5 5 0 1 1 9 2 a12 12 0 1 1 -20 -8 a18 18 0 1 1 28 22', '#9fd8ff', 5) + inward('#ffd23a', 32, 32, 30, 22),
  w_fire: arc('M52 20 A24 24 0 1 0 56 36', '#ff9a3a', 5) + flame(32, 32, 0.98),
  w_thunder: at(20, 38, 1, -12, `<path d="M-14 -5 H-4 L10 -15 V15 L-4 5 H-14 Z" fill="#e0533d" ${ol(1)}/>`) + bolt(46, 24, 0.95),
  w_bulwark: shield(16, 36, 0.62, '#ffc93c') + shield(48, 36, 0.62, '#ffc93c') + shield(32, 32, 1.05, '#5aa8ff'),
  // Маг
  m_chain: orb(14, 48, 0.62) + arc('M20 42 L28 30 L34 38 L48 18', '#c9a8ff', 3.6) + bolt(48, 20, 0.72, 12, '#e8d8ff'),
  m_rime: orb(24, 40, 0.85, '#4ab8f0', '#e8fbff') + flake(44, 22, 0.82),
  m_split: flame(32, 42, 0.68) + flame(14, 24, 0.62, -28) + flame(50, 24, 0.62, 28) + arc('M32 30 V22', '#ffd23a', 2.4),
  m_inferno: ground(50, '#ff7a1a', 27) + flame(16, 40, 0.62) + flame(48, 40, 0.62) + flame(32, 30, 0.98),
  m_shatter: at(32, 32, 1, 0, `<path d="M0 -24 L9 -6 L0 4 L-9 -6 Z" fill="#dff8ff" ${ol(1)}/><path d="M-22 -8 L-8 2 L-10 14 L-22 8 Z" fill="#8adcff" ${ol(1)}/><path d="M22 -8 L8 2 L10 14 L22 8 Z" fill="#8adcff" ${ol(1)}/><path d="M0 8 L7 16 L0 26 L-7 16 Z" fill="#b8efff" ${ol(1)}/>`),
  m_wave: ground(46, '#7ae0ff', 28) + ground(46, '#d8f6ff', 16) + flake(32, 26, 0.95),
  m_shower: rock(20, 20, 0.62, 0, '#ff9a4a') + rock(46, 26, 0.5, 30, '#ffb35a') + rock(32, 46, 0.7, 60, '#ff7a3a') + arc('M8 8 L13 13 M37 16 L41 20 M20 34 L25 39', '#ffd23a', 3),
  m_gravity: inward('#ffb35a', 32, 34, 29, 20) + rock(32, 34, 0.86, 0, '#c8582a'),
  // Лучник
  a_pierce: arc('M14 22 A9 9 0 1 0 15 40', '#ff8a7a', 3) + arc('M46 14 A9 9 0 1 0 47 32', '#ff8a7a', 3) + arrow(32, 32, 1.12, 62),
  a_blast: burst(44, 20, 0.82) + arrow(24, 40, 0.95, 45, '#ffb03a'),
  a_fan: arrow(18, 32, 0.8, -32) + arrow(46, 32, 0.8, 32) + arrow(32, 28, 1),
  a_poison: arrow(24, 36, 0.95, 30, '#9aff5a', '#4aa83a') + drop(47, 40, 0.78, 0, '#7ad83a'),
  a_trap: ground(46, '#c0a070', 24) + at(32, 36, 1, 0, `<path d="M-24 6 C-24 -14 24 -14 24 6" fill="none" ${ol(1, 7)}/><path d="M-24 6 C-24 -14 24 -14 24 6" fill="none" stroke="#b8c4ce" stroke-width="3.4"/><g fill="#eef4fa" ${ol(1, 2.4)}><path d="M-22 0 L-16 10 L-13 -5 Z"/><path d="M-11 -6 L-6 6 L-1 -9 Z"/><path d="M1 -9 L6 6 L11 -6 Z"/><path d="M13 -5 L16 10 L22 0 Z"/></g>`),
  a_volley: arc('M12 46 C10 22 34 12 50 24', '#7aff9a', 4.4) + arrow(26, 40, 0.62, 150) + arrow(42, 42, 0.62, 180) + arrow(52, 30, 0.62, 115),
  a_hunt: at(32, 50, 1, 0, `<ellipse rx="22" ry="7" fill="#7aff9a" opacity=".35" ${ol(1, 2.4)}/>`) + arrow(16, 28, 0.78, 180) + arrow(32, 24, 0.9, 180) + arrow(48, 28, 0.78, 180),
  a_storm: arrow(16, 32, 0.85, 180) + arrow(48, 32, 0.85, 180) + bolt(32, 34, 1.15, 0, '#9ad8ff'),
  // Охотник
  h_brand: burst(32, 32, 1.12, '#1c2a7a', '#7aa8ff') + skull(32, 32, 0.52),
  h_rift: arc('M14 8 C34 18 34 42 14 56', '#a45bff', 6) + arc('M34 8 C54 18 54 42 34 56', '#5a92ff', 6),
  h_trail: arc('M5 53 H59', '#4a1a9a', 7) + flame(12, 42, 0.62, -6, '#5a1fc0', '#c08aff') + flame(26, 37, 0.8, 0, '#6a28d8', '#d8b0ff') + flame(41, 39, 0.72, 4, '#5a1fc0', '#c08aff') + flame(53, 31, 0.95, 0, '#7a34ea', '#e8d0ff'),
  h_echo: at(22, 34, 1, 0, `<path d="M0 -22 C10 -22 12 -10 10 -4 C18 2 16 16 14 20 H-14 C-16 16 -18 2 -10 -4 C-12 -10 -10 -22 0 -22 Z" fill="#8a5cff" opacity=".45" ${ol(1, 2.4)}/>`) + at(42, 34, 1, 0, `<path d="M0 -22 C10 -22 12 -10 10 -4 C18 2 16 16 14 20 H-14 C-16 16 -18 2 -10 -4 C-12 -10 -10 -22 0 -22 Z" fill="#2c2733" ${ol(1)}/><path d="M-6 -11 H-1 M2 -11 H7" stroke="#5a92ff" stroke-width="3" stroke-linecap="round"/>`),
  h_twin: glaive(22, 24, 0.86) + glaive(43, 42, 0.86, 90),
  h_bounce: arc('M8 50 L22 24 L36 46 L46 20', '#5a92ff', 3) + glaive(46, 20, 0.74),
  h_soul: spirit(44, 24, 0.72, 30, '#a8c8ff') + at(24, 38, 1, 0, `<path d="M-15 14 C-18 -6 -10 -18 3 -17 C10 -16 13 -11 13 -7 L24 0 L11 4 C10 12 4 18 -15 14 Z" fill="#26335e" ${ol(1)}/><path d="M12 -6 L24 0 L11 4 Z" fill="#c8a24a" ${ol(1, 2.4)}/><circle cx="4" cy="-6" r="3" fill="#5a92ff"/>`),
  h_flame: ground(48, '#5a92ff', 27) + flame(32, 28, 1.15, 0, '#3b74ff', '#e2eeff'),
  // Призыватель
  s_fork: arc('M32 56 V40 L16 26 M32 40 L48 26', '#6ff0ff', 3) + spirit(15, 18, 0.62, 160) + spirit(49, 18, 0.62, 200),
  s_mark: at(32, 32, 1, 0, `<circle r="22" fill="none" stroke="${INK}" stroke-width="7"/><circle r="22" fill="none" stroke="#ff6a5a" stroke-width="3.4"/><path d="M0 -29 V-17 M0 29 V17 M-29 0 H-17 M29 0 H17" ${ol(1, 7)}/><path d="M0 -29 V-17 M0 29 V17 M-29 0 H-17 M29 0 H17" stroke="#ff6a5a" stroke-width="3.4" stroke-linecap="round"/>`) + wolf(32, 33, 0.68),
  s_burst: burst(32, 32, 1.35, '#3ad0e8', '#e8ffff') + wolf(32, 32, 0.72, '#bffaff', '#1a3a44'),
  s_pack: wolf(16, 26, 0.62, '#4ac0d8') + wolf(48, 26, 0.62, '#4ac0d8') + wolf(32, 40, 0.92),
  s_lava: flame(14, 24, 0.55) + flame(50, 24, 0.55) + golem(32, 36, 1.1, '#fff0a0', '#c8421a'),
  s_titan: ground(52, '#ffb35a', 27) + arc('M10 52 L20 46 M54 52 L44 46', '#ffd98a', 2.6) + golem(32, 28, 1.12, '#6ff0ff'),
  s_choir: totem(32, 40, 0.85) + spirit(12, 24, 0.52, -10) + spirit(32, 12, 0.52) + spirit(52, 24, 0.52, 10),
  s_spring: ground(52, '#5ad8ff', 26) + totem(26, 34, 0.9) + plus(48, 26, 0.86),
  // Оборотень
  b_bleed: claws(26, 30, 1.05, 14, '#ff5a5a') + drop(50, 46, 0.6),
  b_spin: arc('M52 14 A25 25 0 1 0 57 34', '#ffb070', 5) + claws(32, 32, 0.72, 10),
  b_crater: ground(48, '#ffb35a', 27) + arc('M32 48 L20 42 M32 48 L45 42 M32 48 L30 56', '#ffd98a', 2) + paw(32, 24, 1.05, '#a86a3a', 180),
  b_leap: arc('M6 50 C10 24 24 24 30 46 C34 20 48 16 56 30', '#ffb070', 3.6) + paw(48, 28, 0.6) + paw(14, 26, 0.42),
  b_ghost: moon(46, 18, 0.62) + wolf(22, 40, 0.72, '#a8d8ff', '#fff') + wolf(44, 44, 0.6, '#a8d8ff', '#fff'),
  b_terror: arc('M10 14 C4 26 4 40 10 52 M54 14 C60 26 60 40 54 52', '#ffd060', 3.6) + skull(32, 32, 1.05, '#d8c8f0'),
  b_feast: at(32, 32, 1, 0, `<path d="M-22 -14 C-14 -22 14 -22 22 -14 C24 4 16 20 0 24 C-16 20 -24 4 -22 -14 Z" fill="#7a1420" ${ol(1)}/><path d="M-20 -13 L-14 0 L-8 -15 L0 0 L8 -15 L14 0 L20 -13" fill="#fff6e0" ${ol(1, 2.4)}/><path d="M-13 14 L-7 4 L0 16 L7 4 L13 14" fill="#fff6e0" ${ol(1, 2.4)}/>`),
  b_moon: moon(30, 22, 0.92) + arc('M44 34 L50 54 M30 42 L32 58 M56 26 L62 40', '#bfe0ff', 3),
  // Гном
  d_shot: at(18, 44, 1.25, -45, `<path d="M-14 -5 H4 V5 H-14 Z" fill="#9aa2ac" ${ol(1.25)}/><path d="M4 -9 L14 -12 V12 L4 9 Z" fill="#c8a24a" ${ol(1.25)}/>`) + [[32, 14], [46, 14], [40, 26], [54, 28], [50, 42]].map(([x, y]) => at(x, y, 0.42, 0, `<circle r="13" fill="#ffe27a" ${ol(0.42, 2.8)}/>`)).join(''),
  d_burn: [[18, 44], [32, 32], [46, 44]].map(([x, y], i) => flame(x, y - 8, i === 1 ? 0.78 : 0.62) + at(x, y + 6, 0.4, 0, `<circle r="14" fill="#e8dcc0" ${ol(0.4, 2.6)}/>`)).join(''),
  d_cluster: bomb(32, 24, 0.82) + bomb(14, 46, 0.46) + bomb(32, 52, 0.46) + bomb(50, 46, 0.46),
  d_magnet: at(32, 40, 1, 0, `<path d="M-18 14 V-2 A18 18 0 0 1 18 -2 V14 H8 V-2 A8 8 0 0 0 -8 -2 V14 Z" fill="#e2402a" ${ol(1)}/><path d="M-18 8 H-8 V15 H-18 Z M8 8 H18 V15 H8 Z" fill="#eef4fa" ${ol(1, 2.6)}/>`) + bomb(32, 14, 0.5) + arc('M12 24 L8 16 M52 24 L56 16', '#ffd23a', 2.6),
  d_twin: turret(20, 40, 0.86) + turret(40, 22, 0.86),
  d_rocket: turret(22, 44, 0.86) + rocket(44, 20, 0.86, 40),
  d_spikes: ground(50, '#d08a2a', 28) + at(32, 50, 1, 0, `<g fill="#b8a890" ${ol(1)}><path d="M-26 2 L-20 -20 L-12 3 Z"/><path d="M26 2 L20 -20 L12 3 Z"/><path d="M-12 4 L0 -38 L12 4 Z"/></g><path d="M0 -34 L-4 2" stroke="#fff" stroke-width="2.4" opacity=".5"/>`),
  d_lava: ground(48, '#ff5a1a', 27) + arc('M14 48 L24 42 L32 50 L42 43 L52 48', '#ffe27a', 3) + flame(24, 28, 0.7) + flame(43, 30, 0.56),
  // Купец
  t_mint: coinI(16, 22, 0.62) + coinI(48, 20, 0.62) + coinI(32, 38, 1) + arc('M8 52 L16 44 M56 52 L48 44', '#ffe9a0', 2.8),
  t_hop: arc('M4 48 C10 22 20 22 26 48 C31 30 38 30 42 46', '#ffe9a0', 3.2) + coinI(48, 28, 0.86) + star(26, 52, 0.34, 0, '#fff2b0') + star(42, 50, 0.28, 0, '#fff2b0'),
  t_barrel: arc('M2 22 H12 M2 36 H9 M2 50 H12', '#ffd98a', 3) + barrelI(38, 34, 1.15, 14),
  t_pie: at(32, 36, 1, 0, `<path d="M-24 2 C-24 -18 24 -18 24 2 Z" fill="#e0a050" ${ol(1)}/><path d="M-26 2 H26 L20 18 H-20 Z" fill="#b87430" ${ol(1)}/><path d="M-17 3 V16 M-8 3 V17 M1 3 V17 M10 3 V17 M18 3 V15" stroke="${INK}" stroke-width="2" opacity=".5"/><path d="M-10 -8 L-6 -4 M0 -11 V-5 M10 -8 L6 -4" stroke="#7a3a14" stroke-width="3" stroke-linecap="round"/>`) + arc('M22 16 C18 12 26 10 22 4 M40 16 C36 12 44 10 40 4', '#fff6e0', 2.4) + plus(50, 48, 0.66),
  t_mimic: at(32, 34, 1, 0, `<path d="M-24 -2 C-26 -26 26 -26 24 -2 L18 4 H-18 Z" fill="#a8623a" ${ol(1)}/><path d="M-24 6 H24 V22 C24 25 22 26 20 26 H-20 C-22 26 -24 25 -24 22 Z" fill="#8a4a2a" ${ol(1)}/><path d="M-22 6 C-16 0 16 0 22 6 Z" fill="#4a0e16"/><g fill="#fff6e0" ${ol(1, 2.2)}><path d="M-20 -2 L-15 7 L-11 -2 Z"/><path d="M-7 -2 L-2 8 L3 -2 Z"/><path d="M8 -2 L13 7 L18 -2 Z"/></g><circle cx="-9" cy="-12" r="3.6" fill="#ffe14a" ${ol(1, 2)}/><circle cx="9" cy="-12" r="3.6" fill="#ffe14a" ${ol(1, 2)}/><path d="M-4 14 C-2 24 10 24 10 16 Z" fill="#e8465a" ${ol(1, 2.2)}/>`),
  t_bottom: at(32, 42, 1, 0, `<path d="M-22 -4 H22 V16 C22 18 20 19 18 19 H-18 C-20 19 -22 18 -22 16 Z" fill="#8a4a2a" ${ol(1)}/><path d="M-13 -4 V19 M13 -4 V19" stroke="#ffc93c" stroke-width="5"/>`) + [[14, 24, 0.44], [32, 12, 0.6], [50, 24, 0.44], [23, 30, 0.4], [41, 30, 0.4]].map(([x, y, s]) => coinI(x, y, s)).join(''),
  t_bunch: weightI(32, 24, 0.9) + weightI(13, 46, 0.5) + weightI(32, 52, 0.44) + weightI(51, 46, 0.5),
  t_gild: ground(50, '#ffd23a', 26) + at(32, 32, 1, 0, `<path d="M0 -24 C9 -24 10 -12 7 -8 C20 -4 18 10 14 20 H-14 C-18 10 -20 -4 -7 -8 C-10 -12 -9 -24 0 -24 Z" fill="#ffd23a" ${ol(1)}/><path d="M-5 -15 H-2 M2 -15 H5" ${ol(1, 2.2)}/><path d="M-9 2 C-8 -2 -6 -4 -3 -5" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".85"/>`) + star(50, 14, 0.42, 0, '#fff') + star(13, 20, 0.32, 0, '#fff'),
  // Тень
  u_sleeve: dirk(20, 40, 1, 20) + dirk(33, 33, 1.06, 42) + dirk(44, 46, 1, 66) + arc('M6 30 L14 24 M12 14 L20 12', '#aebcff', 3),
  u_nerve: at(32, 34, 1, 0, `<circle r="21" fill="#2b3050" ${ol(1)}/><circle r="13" fill="none" stroke="#aebcff" stroke-width="3"/><circle r="5" fill="#ff6a7a" ${ol(1, 2.4)}/>`) + dirk(44, 20, 0.95, 225),
  u_gift: arc('M32 24 C32 14 40 14 42 8', '#8a6a3a', 3) + at(32, 40, 1, 0, `<path d="M-14 -14 H14 V16 C14 20 -14 20 -14 16 Z" fill="#2b3050" ${ol(1)}/><path d="M-14 -4 H14 V3 H-14 Z M-14 9 H14 V14 H-14 Z" fill="#ffc93c"/><path d="M-14 -14 H14" ${ol(1)}/>`) + star(44, 9, 0.5, 10, '#fff2b0'),
  u_cross: arc('M4 50 C10 20 26 20 30 40', '#7f92ff', 5) + arc('M30 40 C34 14 50 10 58 24', '#c8d2ff', 5) + hood(30, 42, 0.56) + hood(53, 30, 0.72),
  u_soot: puffs(32, 38, 1.05, '#3a4064', '#5c668e') + at(32, 34, 1, 0, `<g fill="#ffc93c" ${ol(1, 2)}><path d="M-13 -3 C-9 -8 -5 -6 -3 0 C-8 1 -11 0 -13 -3 Z M13 -3 C9 -8 5 -6 3 0 C8 1 11 0 13 -3 Z"/></g>`) + drop(50, 52, 0.36, 0, '#8fa0ff'),
  u_cloak: moon(44, 18, 0.72) + hood(26, 34, 1.06) + dirk(46, 46, 0.86, 45),
  u_thread: arc('M6 32 C18 24 24 40 34 30 S50 26 52 20', '#ffe9a0', 3) + dirk(48, 22, 1, 45) + at(12, 36, 1, 0, `<path d="M-8 -12 H8 V-8 H5 V8 H8 V12 H-8 V8 H-5 V-8 H-8 Z" fill="#8a5a2b" ${ol(1)}/><path d="M-5 -6 H5 M-5 -1 H5 M-5 4 H5" stroke="#ffe9a0" stroke-width="3.4"/>`),
  u_encore: [0, 60, 120, 180, 240, 300].map((a) => at(32, 32, 1, a, at(0, -19, 0.62, 0, dirkShape(0.62)))).join('') + at(32, 32, 1, 0, `<circle r="7" fill="#2b3050" ${ol(1)}/><circle r="2.6" fill="#ffc93c"/>`),
  // Алхимик
  e_drops: drop(20, 24, 0.9, 0, '#4fe0a0') + drop(45, 20, 0.62, 0, '#8af0c8') + drop(40, 46, 0.8, 0, '#4fe0a0') + plus(20, 28, 0.5, '#fff') + plus(40, 49, 0.44, '#fff'),
  e_spray: drop(18, 46, 0.78, 225, '#4fe0a0') + arc('M26 40 L44 14 M29 43 L54 30 M28 48 L56 50', '#b8ffdc', 3) + drop(47, 11, 0.44, 210, '#8af0c8') + drop(56, 29, 0.44, 245, '#8af0c8') + drop(56, 51, 0.44, 280, '#8af0c8'),
  e_long: phialI(24, 36, 1.02) + hourglass(47, 32, 0.98),
  e_second: phialI(42, 26, 0.8, 16, '#ffd060', '#d09020') + phialI(23, 39, 1, -12) + arc('M50 48 C52 54 46 58 40 56', '#b8ffdc', 3),
  e_pool: ground(50, '#a8d010', 27) + [[16, 42, 6], [32, 32, 9], [47, 40, 7], [24, 20, 4], [42, 20, 5]].map(([x, y, r]) => bubbleI(x, y, r, '#d8f04a')).join(''),
  e_drain: arc('M12 44 C6 22 26 8 44 14', '#4fe0a0', 4) + arc('M52 22 C58 42 40 58 20 52', '#4fe0a0', 4) + skull(20, 38, 0.72) + heart(44, 30, 0.72, '#ff6a7a') + drop(33, 15, 0.36, 90, '#4fe0a0'),
  e_temper: shield(32, 32, 1.2, '#e8b040', '#fff4c8') + drop(32, 32, 0.72, 0, '#4fe0a0'),
  e_steam: ground(54, '#ff8a4a', 24) + steamI(16, 34, 1.1) + steamI(33, 28, 1.35) + steamI(50, 34, 1.1, 8),
  // Общие
  g_nimble: arc('M4 20 H18 M2 32 H14 M6 44 H18', '#d8f0ff', 3.4) + at(38, 36, 1, -8, `<path d="M-12 -20 H4 V0 C10 4 20 4 20 12 V16 H-12 Z" fill="#9a6a3a" ${ol(1)}/><path d="M-12 11 H20 V16 H-12 Z" fill="#5a3a22"/><path d="M-12 -14 H4" stroke="#ffc93c" stroke-width="3.4"/><path d="M-10 -4 C-22 -8 -22 -18 -18 -24 C-15 -17 -8 -14 -4 -12 Z" fill="#eef4fa" ${ol(1, 2.4)}/><path d="M-10 -5 C-16 -9 -18 -13 -18 -17" stroke="#9ab0c8" stroke-width="2" fill="none"/>`),
  g_echo: arc('M12 40 A21 21 0 1 1 26 52', '#ffd23a', 5) + at(12, 42, 1, 0, `<path d="M-9 -4 H9 L0 9 Z" fill="#ffd23a" ${ol(1, 2.6)}/>`) + star(32, 31, 0.6, 0, '#fff2b0'),
  g_guard: shield(32, 32, 1.22, '#8a5cff') + star(32, 31, 0.56, 0, '#e8d8ff'),
  g_bond: at(32, 32, 1, 0, `<circle cx="-9" r="14" fill="none" ${ol(1, 11)}/><circle cx="9" r="14" fill="none" ${ol(1, 11)}/><circle cx="-9" r="14" fill="none" stroke="#5ad8ff" stroke-width="5.4"/><circle cx="9" r="14" fill="none" stroke="#ff9a3a" stroke-width="5.4"/><path d="M-1 -11.5 A14 14 0 0 1 5 0" fill="none" stroke="#5ad8ff" stroke-width="5.4"/>`),
  g_savior: heart(32, 26, 1) + at(32, 48, 1, 0, `<path d="M-24 4 C-16 -6 -8 -4 0 -2 C8 -4 16 -6 24 4 C16 12 -16 12 -24 4 Z" fill="#f0c49a" ${ol(1)}/>`) + plus(32, 25, 0.5, '#fff'),
  p_might: star(32, 32, 1.25) + at(32, 34, 1, 0, `<path d="M0 -13 L10 0 H4 V11 H-4 V0 H-10 Z" fill="#fff" ${ol(1, 2.4)}/>`),
  p_haste: star(24, 26, 0.92) + hourglass(44, 42, 0.78),
};

const PATH_ART: Record<PathId, string> = {
  paladin: `<path d="M22 2 H42 L50 52 H14 Z" fill="#fff2b0" opacity=".45"/>` + ground(52, '#ffd561', 26) + sword(32, 28, 1.22, 180, '#fffbe6'),
  berserker: arc('M54 18 A26 26 0 1 0 58 38', '#ff3a2a', 5) + axe(32, 32, 1.05, 24, '#ff5a3a'),
  frost: arc('M8 20 C20 12 28 26 40 18 S56 18 58 22 M6 50 C18 42 28 56 42 48 S56 46 60 50', '#a8ecff', 3.4) + flake(32, 33, 1.05),
  pyro: at(32, 32, 1, 0, `<path d="M0 24 C-6 14 -4 8 -10 4 C-18 4 -26 -4 -28 -18 C-18 -10 -12 -12 -6 -8 C-6 -16 -2 -20 4 -22 C3 -18 6 -16 9 -15 L4 -11 C8 -10 16 -10 28 -18 C26 -4 18 4 10 4 C4 8 6 14 0 24 Z" fill="#ff7a1f" ${ol(1)}/><path d="M0 16 C-4 8 -2 4 -6 0 C-12 -1 -18 -6 -20 -10 C-12 -5 -6 -8 0 -3 C6 -8 12 -5 20 -10 C18 -6 12 -1 6 0 C2 4 4 8 0 16 Z" fill="#ffe27a"/><circle cx="3" cy="-16" r="1.8" fill="${INK}"/>`),
  hawkeye: `<g stroke="#fff2b0" stroke-width="3" stroke-linecap="round" opacity=".85"><path d="M32 4 V10 M52 12 L47 17 M60 32 H54 M12 12 L17 17 M4 32 H10"/></g>` + arc('M10 40 C16 10 48 10 54 40 L10 40', '#c8f06a', 3.4) + arrow(32, 32, 1.12, 0, '#fff2b0', '#c8f06a'),
  tempest: at(32, 20, 1, 0, `<path d="M-22 8 C-30 6 -28 -6 -18 -6 C-16 -16 0 -18 4 -9 C12 -15 24 -8 20 0 C28 2 26 10 20 10 H-18 Z" fill="#7a94c0" ${ol(1)}/><path d="M-16 -1 C-14 -8 -4 -10 0 -4" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".6"/>`) + bolt(20, 46, 0.66, 0, '#9ad8ff') + bolt(42, 46, 0.78, 0, '#e8f8ff'),
  voidlord: arc('M58 20 A28 28 0 0 0 14 12 M6 44 A28 28 0 0 0 50 52', '#a45bff', 4) + at(32, 32, 1, 28, `<ellipse rx="11" ry="21" fill="#12061e" ${ol(1)}/><ellipse rx="11" ry="21" fill="none" stroke="#c88aff" stroke-width="3"/><ellipse rx="4.5" ry="12" fill="#6a2ad0"/>`),
  avenger: flame(32, 24, 1.05, 0, '#3b74ff', '#e2eeff') + sword(25, 40, 0.85, 42, '#e4eaf6') + sword(39, 40, 0.85, -42, '#e4eaf6'),
  wildcaller: arc('M4 18 H16 M2 32 H10 M4 46 H16', '#6af0d2', 3) + wolf(24, 22, 0.66, '#3ac0a8') + wolf(26, 46, 0.62, '#3ac0a8') + wolf(44, 33, 0.95, '#a8fff0', '#1a3a34'),
  grove: ground(54, '#8ee05a', 26) + at(32, 32, 1, 0, `<path d="M-5 22 C-3 8 -8 2 -14 -4 H14 C8 2 3 8 5 22 L13 26 H-13 Z" fill="#8a5a2b" ${ol(1)}/><path d="M-24 -4 C-28 -18 -12 -22 -10 -20 C-4 -32 14 -30 14 -20 C26 -22 28 -8 22 -3 C14 4 -16 4 -24 -4 Z" fill="#6ac83a" ${ol(1)}/><path d="M-16 -10 C-14 -16 -8 -16 -6 -14" stroke="#d8ffa0" stroke-width="3" fill="none" stroke-linecap="round"/>`) + heart(32, 38, 0.36, '#ffd23a'),
  alpha: `<path d="M20 30 L12 60 H52 L44 30 Z" fill="#bfe0ff" opacity=".4"/>` + moon(32, 20, 0.92, -10) + wolf(32, 48, 0.62, '#dbe8ff', INK),
  bloodfang: claws(22, 32, 0.9, 22, '#ff3b52') + claws(42, 32, 0.9, -22, '#ff8a9a'),
  gunner: ground(54, '#ff8a2a', 26) + rocket(14, 26, 0.72, 168) + rocket(50, 24, 0.72, 192) + rocket(32, 32, 0.95, 180),
  magnate: `<path d="M2 50 C4 22 24 4 44 10 C58 14 60 28 50 32 C50 24 40 22 36 30 C34 38 44 46 62 44 V58 H2 Z" fill="#ffc02a" ${ol(1)}/><path d="M8 50 C10 30 24 14 40 15" fill="none" stroke="#fff2b0" stroke-width="4" stroke-linecap="round"/>` + coinI(20, 42, 0.5) + coinI(36, 50, 0.46) + coinI(53, 18, 0.46) + coinI(54, 51, 0.36),
  fairmaster: `<path d="M2 12 C18 26 46 26 62 12" fill="none" ${ol(1)}/>` + [[9, 17, '#ff5a7a', -24], [20, 22, '#ffd23a', -12], [32, 23.5, '#4ad0c0', 0], [44, 22, '#ffd23a', 12], [55, 17, '#ff5a7a', 24]].map(([x, y, c, r]) => at(x as number, y as number, 1, r as number, `<path d="M-5 0 H5 L0 12 Z" fill="${c}" ${ol(1, 2.4)}/>`)).join('') + at(32, 46, 1, 0, `<path d="M-20 -2 C-14 -14 14 -14 20 -2 Z" fill="#ff6fa8" ${ol(1)}/><path d="M-7 -2 C-5 -10 5 -10 7 -2 Z" fill="#fff6e0"/><path d="M-17 -2 H17 V15 H-17 Z" fill="#fff0d0" ${ol(1)}/><path d="M-5 15 V5 H5 V15" fill="#9a3a5a" ${ol(1, 2.4)}/>`) + star(32, 8, 0.4, 0, '#fff2b0'),
  midnight: at(32, 32, 1, 0, `<circle r="25" fill="#1c2142" ${ol(1)}/><circle r="21" fill="none" stroke="#aebcff" stroke-width="2.4"/>`) + moon(27, 33, 0.62, 0, '#dfe6ff') + Array.from({ length: 12 }, (_, i) => `<path d="M32 ${i % 3 ? 12.5 : 12} V${i % 3 ? 15.5 : 18}" stroke="${i ? '#dfe6ff' : '#ffc93c'}" stroke-width="${i % 3 ? 2 : 3.4}" stroke-linecap="round" transform="rotate(${i * 30} 32 32)"/>`).join('') + dirk(32, 24, 0.9, 0),
  puppeteer: arc('M14 10 L20 34 M32 12 V28 M50 10 L44 34', '#ffe9a0', 2.6) + at(32, 10, 1, 0, `<path d="M-24 -3 H24 V3 H-24 Z" fill="#a8622a" ${ol(1)}/><path d="M-3 -6 H3 V8 H-3 Z" fill="#a8622a" ${ol(1, 2.4)}/>`) + catHead(32, 42, 1),
  lifespring: ground(52, '#3ab4de', 28) + arc('M32 48 C32 20 14 14 10 36 M32 48 C32 20 50 14 54 36 M32 48 C32 24 23 20 20 38 M32 48 C32 24 41 20 44 38', '#8ae4ff', 4) + drop(32, 14, 0.66, 0, '#e8fdff') + plus(32, 44, 0.66, '#fff'),
  catalyst: arc('M32 32 L32 12 M32 32 L52 26 M32 32 L45 50 M32 32 L19 50 M32 32 L12 26', '#ffd890', 2.6) + ([[32, 11, '#ff7a1c', '#c04a08'], [53, 25, '#8adcff', '#3a8ac8'], [45, 51, '#8a9cff', '#4a58d0'], [19, 51, '#c0e41c', '#7a9a08'], [11, 25, '#ffc838', '#c88a10']] as const).map(([x, y, a, b]) => phialI(x, y, 0.5, 0, a, b)).join('') + burst(32, 33, 0.66, '#ffb02a', '#fff2b0'),
  mountain: at(32, 36, 1, 0, `<path d="M-27 22 L-9 -10 H9 L27 22 Z" fill="#6a5a58" ${ol(1)}/><path d="M-9 -10 H9 L12 0 L6 -3 L4 12 L-1 0 L-6 6 L-12 -2 Z" fill="#ff7a2a" ${ol(1, 2)}/>`) + rock(14, 16, 0.4, 20, '#ff9a4a') + rock(50, 14, 0.46, 60, '#ff9a4a') + flame(32, 14, 0.6),
};

const COMBO_ART: Record<ComboId, string> = {
  shatter: PERK_ART.m_shatter,
  steam: flame(20, 40, 0.8) + flake(44, 40, 0.7) + at(32, 16, 1, 0, `<path d="M-14 6 C-20 4 -16 -6 -8 -4 C-6 -12 6 -12 8 -4 C16 -6 20 4 14 6 Z" fill="#eef6fa" ${ol(1)}/>`),
  wildfire: arc('M8 46 C20 58 48 56 56 38 M10 20 C22 6 46 8 54 22', '#c8f0ff', 3.4) + flame(32, 32, 1.05),
  arc: PERK_ART.m_chain,
  hunt: wolf(22, 36, 0.85, '#d8945a') + claws(46, 28, 0.72, 10, '#ffd0a0'),
};

/** Умения алхимика на кнопках боя — тем же набором. */
export const alchSkillIcon = (id: 'splash' | 'phial' | 'vitriol' | 'panacea'): string =>
  wrap(
    id === 'splash' ? arc('M4 20 H16 M2 32 H12 M6 44 H16', '#b8ffdc', 3) + drop(38, 32, 1.1, 270, '#4fe0a0') + drop(22, 16, 0.36, 250, '#8af0c8') + drop(22, 50, 0.36, 290, '#8af0c8')
    : id === 'phial' ? phialI(28, 36, 1.2, -10) + plus(50, 18, 0.95, '#ff6a7a')
    : id === 'vitriol' ? coneI(32, 33, 1.22, 12) + bubbleI(12, 18, 4, '#d8f04a') + bubbleI(54, 44, 4.5, '#d8f04a')
    : inward('#8af0c8') + steamI(14, 24, 0.7) + steamI(50, 24, 0.7) + phialI(32, 36, 0.98, 0, '#ffe27a', '#4fe0a0') + plus(32, 41, 0.6, '#fff'),
  );

const wrap = (body: string) => `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" class="ico">${body}</svg>`;

export const perkIcon = (id: string): string => wrap(PERK_ART[id] ?? PATH_ART[id as PathId] ?? star(32, 32, 1.2));
export const pathIcon = (id: PathId): string => wrap(PATH_ART[id]);
export const comboIcon = (id: ComboId): string => wrap(COMBO_ART[id]);
