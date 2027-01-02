/**
 * Разрешение картинки под частоту экрана. Чёткость важнее лишних кадров: разрешение снижается, только когда от этого
 * и правда становится плавнее, и не ниже пола, за которым видны квадраты.
 *
 * Раньше любые медленные кадры считались слабой видеокартой, и картинка съезжала до половины — навсегда. А кадр бывает
 * медленным по другим причинам, и мелкая картинка его не ускорит:
 *  — телефон сам держит 30 кадров (энергосбережение, страница внутри другой страницы) — это проверяет `probe`;
 *  — занят процессор (собирается мир, толпа мобов) — тогда на полу кадр не ускорился, и чёткость возвращается.
 */
export interface Limits {
  /** Пол обычный и при настоящих тормозах — меньше 30 кадров в секунду (доли полного разрешения). */
  floor: number;
  hard: number;
}

/** Сцену, которую разглядывают (меню, лобби, таверна, поселение), снижаем позже и меньше, чем бой: там важнее чёткость. */
class Governor {
  scale = 1;
  lim: Limits = { floor: 0.75, hard: 0.5 };
  private ema = 16;
  private t = 0;
  private slow = 0;
  private good = 0;
  /** Сколько секунд стоим на полу. */
  private low = 0;
  /** С чего начали снижать: помогло ли, видно только на полу (кадр ждёт экран и ускоряется скачком). */
  private trial: { ema: number; scale: number; seen?: boolean } | null = null;
  /** Вернули чёткость, решив, что дело не в видеокарте: если кадр от этого стал длиннее — ошиблись, обратно на пол. */
  private back: { ema: number; scale: number; at: number } | null = null;
  /** Когда снова можно снижать и на сколько откладываем: [не успеваем за быстрым экраном, настоящие тормоза]. */
  private hold = [0, 0];
  private wait = [120000, 120000];
  /** Последнее повышение: когда и откуда. */
  private raised = { at: -1e9, from: 1 };
  private upHold = 0;
  private upWait = 5000;

  constructor(private calm: boolean) {}

  /** Вошли в сцену: прежние замеры не годятся. */
  enter() {
    this.ema = 16;
    this.t = this.slow = this.good = this.low = 0;
    this.trial = this.back = null;
  }

  reset() {
    this.enter();
    this.scale = 1;
    this.hold = [0, 0];
    this.upHold = 0;
  }

  /** Кадр длиной real мс, экран ждёт target. ask — пора проверить, не держит ли телефон 30 кадров сам (true — проверяем, подожди). */
  step(now: number, real: number, target: number, ask: () => boolean) {
    this.ema = this.ema * 0.9 + real * 0.1;
    this.t += real;
    if (this.t < 1000) return;
    this.t = 0;
    const { ema, scale: prev } = this;
    const bad = Math.max(this.calm ? 24 : 18.5, target * 1.12);
    const soft = this.calm ? Infinity : target * 1.2;
    // Подняли — и сразу перестали успевать: прежнее было верным. Следующая попытка — каждый раз позже, иначе картинка перестраивалась бы туда-обратно
    if (ema > Math.min(bad, soft) && now - this.raised.at < 6000) {
      this.scale = this.raised.from;
      this.upWait = Math.min(300000, this.upWait * 3);
      this.upHold = now + this.upWait;
      this.raised.at = -1e9;
      this.ema = target;
      return;
    }
    if (ema > Math.min(bad, soft)) {
      const hurry = ema > bad;
      const w = +hurry;
      this.good = 0;
      if (this.back && now - this.back.at > 2500) {
        if (ema > this.back.ema * 1.15) {
          this.scale = this.back.scale;
          this.hold[w] = 0;
          this.trial = { ema, scale: prev, seen: true };
        }
        this.back = null;
        return;
      }
      if (now < this.hold[w] || ++this.slow < 2 || (!this.trial && ask())) return;
      this.trial ??= { ema, scale: prev };
      const lo = !hurry ? Math.max(0.85, this.lim.floor) : ema > (this.calm ? 36 : 30) ? this.lim.hard : this.lim.floor;
      if (prev > lo + 0.005) {
        this.low = 0;
        this.scale = Math.max(lo, prev - (hurry ? 0.12 : 0.08));
      } else if (!this.trial.seen && ++this.low >= 2) {
        this.trial.seen = true;
        if (ema > this.trial.ema * (hurry ? 0.88 : 0.93)) {
          // Мельче некуда, а быстрее не стало: дело не в видеокарте. Возвращаем чёткость и долго не пробуем
          this.back = { ema, scale: prev, at: now };
          this.scale = this.trial.scale;
          this.hold[w] = now + this.wait[w];
          this.wait[w] = Math.min(1800000, this.wait[w] * 4);
          this.trial = null;
          this.slow = this.low = 0;
        }
      }
    } else {
      this.slow = this.low = 0;
      this.back = null;
      if (this.trial && ema < target * 1.06) this.trial = null;
      if (prev < 1 && ema < Math.max(target * 1.06, this.calm ? 19 : 0) && now > this.upHold) {
        if (++this.good >= 3) {
          this.good = 0;
          this.raised = { at: now, from: prev };
          this.scale = Math.min(1, prev + 0.1);
        }
      } else this.good = 0;
    }
  }
}

/** Самая низкая частота, которую считаем решением телефона, а не нехваткой сил: 30 кадров в секунду. */
const CAPPED = 33.4;

export class Resolution {
  /** Не менять разрешение под частоту кадров (съёмка снимков). */
  lock = false;
  private play = new Governor(false);
  private show = new Governor(true);
  private calm = true;
  private last = 0;
  /** Обновления экрана: прошлое, время с начала секунды, два самых коротких промежутка за неё, итоги последних 30 с. */
  private vs = 0;
  private vt = 0;
  private win = [Infinity, Infinity];
  private mins: number[] = [];
  private refresh = 16.7;
  private every = 1;
  /** Телефон сам держит 30 кадров; снимает отметку только целая секунда частых обновлений: после рывка два кадра подряд бывают и на 30. */
  private capped = false;
  private quick = 0;
  /** Проверка: несколько обновлений экрана ничего не рисуем и смотрим, как часто они приходят — [редких, частых]. */
  private idle: [number, number] | null = null;
  private probed = -1e9;
  /** С каким разрешением нарисован прошлый кадр. */
  private shown = 1;

  private get gov() {
    return this.calm ? this.show : this.play;
  }

  get scale() {
    return this.gov.scale;
  }

  /** Частота экрана, Гц (для отладки и проверки). */
  get hz() {
    return Math.round(1000 / this.refresh);
  }

  set limits(l: Limits) {
    this.gov.lim = l;
  }

  /** Сцену сменили: у боя и у спокойных экранов разрешение своё. */
  enter(calm: boolean) {
    this.calm = calm;
    this.gov.enter();
    this.shown = this.scale;
  }

  /** Сменилось качество — прежний опыт не годится. */
  reset() {
    this.play.reset();
    this.show.reset();
  }

  /** Обновление экрана (каждый requestAnimationFrame, даже если кадр не рисуем) — по ним узнаём частоту. */
  private vsync(now: number) {
    const real = this.vs ? now - this.vs : 16;
    this.vs = now;
    if (real > 250 || real < 1) return; // вкладка была в фоне
    if (this.idle) this.probe(real, now);
    // Два самых коротких промежутка за секунду (второй — защита от одиночного выброса)
    if (real < this.win[0]) this.win = [real, this.win[0]];
    else if (real < this.win[1]) this.win[1] = real;
    if (real < 25) this.quick++;
    this.vt += real;
    if (this.vt < 1000) return;
    this.vt = 0;
    // Частота экрана — по самым быстрым кадрам за последние 30 с: когда игра не успевает за экраном
    // 120 Гц, кадр длится ровно два периода, и настоящий период виден только в лёгкие моменты (меню, лобби)
    this.mins.push(Math.min(CAPPED, Math.max(1000 / 360, this.win[1])));
    if (this.mins.length > 30) this.mins.shift();
    if (this.capped && this.quick >= 12) {
      this.capped = false;
      this.mins = this.mins.slice(-1);
    }
    this.quick = 0;
    this.win = [Infinity, Infinity];
    this.refresh = this.capped ? CAPPED : Math.min(16.7, ...this.mins);
  }

  /** Кадры не рисуем, а обновления всё равно идут раз в 33 мс — телефон держит 30 кадров сам: чёткость ни при чём. */
  private probe(real: number, now: number) {
    const n = this.idle!;
    n[+(real < 28)]++;
    // Один частый — не в счёт: так экран навёрстывает задержавшийся кадр
    if (n[1] < 2 && n[0] < 5) return;
    this.idle = null;
    this.last = now;
    if (n[1] >= 2) return;
    this.capped = true;
    this.quick = 0;
    this.refresh = CAPPED;
    this.reset();
  }

  /**
   * Рисовать ли этот кадр. В бою — каждый кадр экрана. В спокойных экранах (меню, лобби, таверна, поселение), где
   * герои почти стоят, и при включённой экономии заряда экран 120–240 Гц обновляем через раз и реже, но не реже
   * 60 раз в секунду: глазу разницы нет, а телефон греется вдвое меньше.
   */
  due(now: number, calm: boolean): boolean {
    this.vsync(now);
    if (this.idle) return false;
    this.every = calm ? Math.max(1, Math.floor(1000 / this.refresh / 60 + 0.15)) : 1;
    return this.every === 1 || !this.last || now - this.last >= (this.every - 0.5) * this.refresh;
  }

  /** Рисуем кадр. true — разрешение с прошлого изменилось. */
  drawn(now: number): boolean {
    const real = this.last ? now - this.last : 16;
    this.last = now;
    if (this.lock) return false;
    if (real <= 250)
      this.gov.step(now, real, this.refresh * this.every, () => {
        if (this.capped || now - this.probed < 5000) return false;
        this.probed = now;
        this.idle = [0, 0];
        return true;
      });
    const was = this.shown;
    this.shown = this.scale;
    return was !== this.shown;
  }
}

/**
 * Полное разрешение (точек картинки на точку CSS) и пол. Телефонные экраны — 3 точки на точку CSS; 2,5 глазу уже не отличить от
 * полных, а меню, лобби, таверну и поселение разглядывают вблизи — им полные 3. Ниже полутора видны квадраты. У «ультра» каждая точка
 * занимает втрое больше памяти (сглаживание, свечение, тени в углах), поэтому там поменьше.
 */
export function density(quality: 'low' | 'high' | 'ultra', calm: boolean, screen: number): { base: number; limits: Limits } {
  const cap = quality === 'low' ? (calm ? 2 : 1.75) : quality === 'high' ? (calm ? 3 : 2.5) : calm ? 2.5 : 2;
  const base = Math.min(screen, cap);
  const k = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v / base));
  const limits = screen < 1.5 ? { floor: 0.75, hard: 0.55 } : calm ? { floor: k(2.25, 0.75, 0.85), hard: k(1.5, 0.5, 0.75) } : { floor: k(1.5, 0.6, 0.85), hard: k(quality === 'low' ? 1 : 1.25, 0.5, 0.75) };
  return { base, limits };
}
