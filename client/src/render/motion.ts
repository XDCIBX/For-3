/**
 * Плавное движение по снимкам. Симуляция идёт ровными тиками по 50 мс, а снимки приходят неровно: таймер браузера,
 * сеть, тяжёлый тик. Если растягивать путь от снимка до снимка по времени прихода, скорость на экране «дышит», а при
 * опоздании герой на миг замирает. Поэтому у экрана свои ровные часы в тиках сервера, и всё движется по ним.
 */

export const TICK_MS = 50;

export class SnapClock {
  /** Момент (мс), когда приходит нулевой тик, — сглаженный по всем снимкам. */
  private base = 0;
  /** Обычный разброс прихода снимков, мс. */
  private jitter = 4;
  private last = -1;
  private at = 0;
  /** Тик (дробный), который сейчас на экране. */
  now = 0;

  /** Пришёл снимок тика tick. */
  push(tick: number, t: number) {
    const est = t - tick * TICK_MS;
    if (this.last < 0 || tick < this.last || Math.abs(est - this.base) > 400) {
      // Первый снимок, новая игра или долгая остановка (пауза, свёрнутая вкладка)
      this.base = est;
      this.jitter = 4;
    } else {
      const d = est - this.base;
      this.base += d * 0.05;
      this.jitter += (Math.abs(d) - this.jitter) * (Math.abs(d) > this.jitter ? 0.2 : 0.02);
    }
    this.last = tick;
  }

  /** Когда по ровным часам случился тик, мс. */
  timeOf(tick: number): number {
    return this.base + tick * TICK_MS;
  }

  /** Новый кадр. Часы идут вместе с экраном и лишь слегка подстраиваются — без скачков. */
  frame(t: number, paused: boolean) {
    const dt = Math.min(250, Math.max(0, t - this.at));
    this.at = t;
    if (paused || this.last < 0) return;
    // Запас: один тик на путь между снимками и разброс их прихода
    const want = (t - this.base - TICK_MS - Math.min(100, 6 + this.jitter * 2)) / TICK_MS;
    const step = dt / TICK_MS;
    const err = want - (this.now + step);
    if (Math.abs(err) > 5) this.now = want;
    else this.now += step + Math.max(-0.12 * step, Math.min(0.12 * step, err * 0.08));
  }
}

interface Sample {
  t: number;
  x: number;
  z: number;
}

/** Путь одного объекта: последние положения по тикам. */
export class Track {
  private s: Sample[] = [];
  x = 0;
  z = 0;
  /** Скорость на экране, м/с. */
  v = 0;

  reset(t: number, x: number, z: number) {
    this.s = [{ t, x, z }];
    this.x = x;
    this.z = z;
    this.v = 0;
  }

  /** Положение на тике; прыжок дальше jump метров — телепорт, путь начинается заново. */
  push(t: number, x: number, z: number, jump = 6) {
    const s = this.s;
    const l = s[s.length - 1];
    if (!l || t < l.t || Math.hypot(x - l.x, z - l.z) > jump * Math.max(1, t - l.t)) return this.reset(t, x, z);
    if (t === l.t) {
      l.x = x;
      l.z = z;
      return;
    }
    // Стоял и снимков не было — путь начинается с прошлого тика, а не растягивается на всю паузу
    if (t - l.t > 6) l.t = t - 1;
    s.push({ t, x, z });
    if (s.length > 8) s.shift();
  }

  /** Где объект на тике t; снимок опоздал — ещё немного движется по инерции, а не замирает. */
  sample(t: number) {
    const s = this.s;
    if (!s.length) return;
    let i = s.length - 1;
    while (i > 0 && s[i - 1].t > t) i--;
    const b = s[i];
    const a = s[i - 1];
    if (!a || t <= a.t) {
      this.x = (a ?? b).x;
      this.z = (a ?? b).z;
      this.v = 0;
      return;
    }
    const span = b.t - a.t;
    const k = Math.min((t - a.t) / span, 1 + 1 / span);
    this.x = a.x + (b.x - a.x) * k;
    this.z = a.z + (b.z - a.z) * k;
    this.v = t > b.t + 3 ? 0 : (Math.hypot(b.x - a.x, b.z - a.z) / span) * (1000 / TICK_MS);
  }
}
