import { DEFAULT_PORT } from '@game/shared';
import { systemLang, tIn, type Lang } from './i18n';

export interface Settings {
  name: string;
  server: string;
  /** Громкость звуков и музыки: 0 (выключено) … 1. */
  sound: number;
  music: number;
  /** Графика: низкая (слабые телефоны), высокая, ультра (ПК: живые тени, свечение). */
  quality: 'low' | 'high' | 'ultra';
  haptics: boolean;
  /** Беречь заряд: на экранах 90–240 Гц и в бою рисовать около 60 кадров в секунду. */
  eco: boolean;
  /** Язык интерфейса; по умолчанию — язык системы. */
  lang: Lang;
}

const KEY = 'three-heroes-settings';

/**
 * Адрес сервера по умолчанию. Для релиза его зашивают при сборке:
 * VITE_SERVER_URL=wss://game.example.com npm run build. Иначе: если страница отдана
 * игровым сервером — он же; в приложении — адрес в локальной сети.
 */
export function defaultServer(): string {
  const baked = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (baked) return baked;
  const { protocol, hostname, port } = window.location;
  // app: — десктопная сборка (Electron, Steam)
  const isNative = protocol === 'capacitor:' || protocol === 'ionic:' || protocol === 'app:' || ((hostname === 'localhost' || hostname === '127.0.0.1') && !port);
  if (isNative) return `ws://192.168.0.10:${DEFAULT_PORT}`;
  const ws = protocol === 'https:' ? 'wss:' : 'ws:';
  // Dev-сервер Vite (5173) → игровой сервер на стандартном порту
  if (port === '5173' || port === '4173') return `${ws}//${hostname}:${DEFAULT_PORT}`;
  return `${ws}//${window.location.host}`;
}

export function loadSettings(): Settings {
  // ПК (в том числе десктопная сборка для Steam) — ультра; слабый телефон — низкая
  const cores = navigator.hardwareConcurrency ?? 8;
  const touch = window.matchMedia?.('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
  // Айфоны и айпады называют 4 ядра, сколько бы их ни было: судим по экрану — с 812 точек (с 2017 года) они сильные
  const apple = touch && /iPhone|iPad|Macintosh/i.test(navigator.userAgent) && Math.max(screen.width, screen.height) >= 812;
  const quality: Settings['quality'] = window.location.protocol === 'app:' || (!touch && cores >= 4) ? 'ultra' : touch && cores <= 4 && !apple ? 'low' : 'high';
  const lang = systemLang();
  const def: Settings = { name: tIn(lang, 'defaultName'), server: defaultServer(), sound: 1, music: 1, quality, haptics: true, eco: false, lang };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = { ...def, ...JSON.parse(raw) };
      // Раньше были галочки, и «Звуки» выключали всё сразу: кто играл в тишине, пусть в ней и остаётся
      const old = s as unknown as { sound: unknown; music: unknown };
      if (old.sound === false) s.music = 0;
      for (const k of ['sound', 'music'] as const) if (!Number.isFinite(s[k]) || typeof s[k] !== 'number') s[k] = old[k] === false || (k === 'music' && s.music === 0) ? 0 : 1;
      return s;
    }
  } catch {
    /* хранилище недоступно */
  }
  return def;
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* хранилище недоступно */
  }
}

/** Данные для переподключения (живут в рамках сессии). */
export function saveSession(code: string, token: string) {
  try {
    sessionStorage.setItem('th-session', JSON.stringify({ code, token, t: Date.now() }));
  } catch {
    /* ignore */
  }
}
export function loadSession(): { code: string; token: string } | null {
  try {
    const s = JSON.parse(sessionStorage.getItem('th-session') ?? 'null');
    if (s && Date.now() - s.t < 5 * 60_000) return s;
  } catch {
    /* ignore */
  }
  return null;
}
export function clearSession() {
  try {
    sessionStorage.removeItem('th-session');
  } catch {
    /* ignore */
  }
}
