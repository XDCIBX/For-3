import { Capacitor } from '@capacitor/core';

/**
 * iOS 26: в полноэкранном режиме (ярлык на домашнем экране, приложение) WebKit иногда сообщает высоту окна
 * меньше экрана, и слои с position: fixed не доходят до низа — снизу остаётся полоса фона. Экран целиком наш,
 * поэтому высоту игры берём по размеру экрана: короткая сторона в горизонтальной ориентации, длинная — в
 * вертикальной. В обычном браузере (панели Safari) ничего не трогаем — там хватает 100lvh в CSS.
 */
export function fixIosFullscreenHeight(): void {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!ios) return;
  const standalone =
    Capacitor.isNativePlatform() ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  if (!standalone) return;
  const apply = () => {
    const land = window.innerWidth > window.innerHeight;
    const full = land ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
    const root = document.documentElement.style;
    if (full > window.innerHeight + 1) root.setProperty('--app-h', `${full}px`);
    else root.removeProperty('--app-h');
  };
  apply();
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', () => setTimeout(apply, 250));
  window.visualViewport?.addEventListener('resize', apply);
}
