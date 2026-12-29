/**
 * Игру могло закрыть без спроса: телефону не хватило памяти, система отобрала видеопамять. Тогда, вернувшись, игрок
 * должен оказаться там же, где был, а не в меню. Пока игра идёт, в памяти вкладки лежит отметка «играем»; при обычном
 * выходе она снимается, а если при запуске она на месте — прошлый раз кончился вылетом.
 */
const RUN = 'triom-run';
const FALLS = 'triom-falls';
/** Столько вылетов подряд за FALL_TIME — больше не возвращаем сами: пусть игрок решит в меню. */
const FALL_MAX = 3;
const FALL_TIME = 4 * 60_000;

const store = {
  get(k: string): string | null {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string | null) {
    try {
      if (v === null) sessionStorage.removeItem(k);
      else sessionStorage.setItem(k, v);
    } catch {
      /* хранилище закрыто — останется кнопка «Продолжить» в меню */
    }
  },
};

/** Отметка окончательная: страница закрывается или перезагружается (после pagehide браузер ещё раз сообщает «свёрнуто»). */
let sealed = false;
addEventListener('pageshow', (e) => {
  if (e.persisted) sealed = false;
});

/** Одиночная игра идёт, её место сохранено под этим номером; null — вышли как положено. */
export function markRun(id: string | null, last = false) {
  if (!sealed) store.set(RUN, id);
  sealed ||= last;
}

/** При запуске: номер игры, которую оборвал вылет. */
export function brokenRun(): string | null {
  const id = store.get(RUN);
  store.set(RUN, null);
  if (!id) return null;
  const now = Date.now();
  const falls = [...(store.get(FALLS) ?? '').split(',').map(Number).filter((t) => t > now - FALL_TIME), now];
  store.set(FALLS, falls.join());
  return falls.length <= FALL_MAX ? id : null;
}

/**
 * Система отобрала видеоконтекст (мало памяти, долго свёрнутая игра). На месте его не вернуть: копии форм из памяти
 * страницы отпущены (bake.ts, slim). Запоминаем место и открываем страницу заново — она вернёт в игру сама.
 */
export function guardContext(canvas: HTMLCanvasElement, keep: () => void) {
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (sealed) return;
    keep();
    sealed = true;
    const go = () => location.reload();
    // Свёрнутую игру перезагружать рано: контекст могут отобрать снова — ждём, пока игрок вернётся
    if (document.hidden) document.addEventListener('visibilitychange', go, { once: true });
    else setTimeout(go, 60);
  });
}
