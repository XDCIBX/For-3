"""Общие приёмы обработки звука для сборки банка: чтение, высота, петли, шум, резонаторы."""
import re
import numpy as np
import soundfile as sf
from scipy import signal

SR = 44100
NAMES = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}


def load(path, sr=SR):
    """Запись одним каналом с частотой sr. Каналы складываем с учётом фазы: разнесённые микрофоны иначе гасят друг друга."""
    x, r = sf.read(path, always_2d=True, dtype='float64')
    if x.shape[1] > 1:
        a, b = x[:, 0], x[:, 1]
        c = np.dot(a, b) / (np.sqrt(np.dot(a, a) * np.dot(b, b)) + 1e-12)
        m = (a + b) / 2 if c > 0.35 else (a if np.dot(a, a) > np.dot(b, b) else b)
    else:
        m = x[:, 0]
    if r != sr:
        g = np.gcd(r, sr)
        m = signal.resample_poly(m, sr // g, r // g)
    return m


def hp(x, f, sr=SR, n=2):
    return signal.sosfilt(signal.butter(n, f, 'hp', fs=sr, output='sos'), x)


def lp(x, f, sr=SR, n=2):
    return signal.sosfilt(signal.butter(n, min(f, sr * 0.48), 'lp', fs=sr, output='sos'), x)


def bp(x, lo, hi, sr=SR, n=2):
    return signal.sosfilt(signal.butter(n, [lo, min(hi, sr * 0.48)], 'bp', fs=sr, output='sos'), x)


def shelf(x, f, db, sr=SR, high=True):
    """Полка: поднять или опустить верх (high) либо низ."""
    A = 10 ** (db / 40)
    w = 2 * np.pi * f / sr
    c, al = np.cos(w), np.sin(w) / 2 * np.sqrt(2)
    s = 1 if high else -1
    b = [A * ((A + 1) + s * (A - 1) * c + 2 * np.sqrt(A) * al), -2 * s * A * ((A - 1) + s * (A + 1) * c), A * ((A + 1) + s * (A - 1) * c - 2 * np.sqrt(A) * al)]
    a = [(A + 1) - s * (A - 1) * c + 2 * np.sqrt(A) * al, 2 * s * ((A - 1) - s * (A + 1) * c), (A + 1) - s * (A - 1) * c - 2 * np.sqrt(A) * al]
    return signal.lfilter(np.array(b) / a[0], np.array(a) / a[0], x)


def mean_sq(x, n, same=False):
    """Средняя мощность в скользящем окне из n отсчётов (накопленной суммой — быстро при любом окне)."""
    if same:
        x = np.concatenate([np.zeros(n // 2), x, np.zeros(n - 1 - n // 2)])
    c = np.concatenate([[0.0], np.cumsum(x * x)])
    return np.maximum(c[n:] - c[:-n], 0) / n


def env_db(x, sr=SR, win=0.01):
    p = mean_sq(x, max(1, int(sr * win)), True)
    return 10 * np.log10(p + 1e-12)


def onset(x, sr=SR, thr=-32):
    """Начало звука: первый миг, когда огибающая поднялась до thr дБ от пика."""
    e = env_db(x, sr, 0.004)
    i = int(np.argmax(e > e.max() + thr))
    return max(0, i - int(0.004 * sr))


def f0(x, sr, near):
    """Точная высота около near Гц: автокорреляция с дробным уточнением."""
    n = min(len(x), int(sr * 0.6))
    y = x[:n] * np.hanning(n)
    m = 1 << int(np.ceil(np.log2(2 * n)))
    ac = np.fft.irfft(np.abs(np.fft.rfft(y, m)) ** 2)
    lo, hi = int(sr / near / 1.04), int(np.ceil(sr / near * 1.04)) + 1
    # Берём пик через несколько периодов — точнее
    best = near
    for k in (1, 2, 4):
        a, b = int(k * sr / best / (1 + 0.04 / k)), int(np.ceil(k * sr / best * (1 + 0.04 / k))) + 1
        if b + 1 >= n // 2:
            break
        i = a + int(np.argmax(ac[a:b]))
        p, q, r = ac[i - 1], ac[i], ac[i + 1]
        d = (p - r) / (2 * (p - 2 * q + r) + 1e-12)
        best = k * sr / (i + np.clip(d, -0.5, 0.5))
    del lo, hi
    return best


def name_pc(s):
    m = re.search(r'(?:^|_|-)([A-G](?:#|b)?)(-?\d)(?=_|-|\.|$)', s)
    return (NAMES[m[1]], int(m[2])) if m else None


def octave(x, sr, pc, lo=24, hi=100):
    """Настоящая октава ноты: в именах файлов отсчёт октав у инструментов разный."""
    n = min(len(x), int(sr * 0.8))
    sp = np.abs(np.fft.rfft(x[:n] * np.hanning(n), 1 << 17)) ** 2
    fr = sr / (1 << 17)
    def peak(f):
        a, b = int(f * 0.975 / fr), int(f * 1.025 / fr) + 2
        return sp[a:b].max() if b < len(sp) else 0
    best, bs = None, -1
    for m in range(lo, hi):
        if m % 12 != pc:
            continue
        f = 440 * 2 ** ((m - 69) / 12)
        # Сумма гармоник минус энергия между ними: на октаву ниже настоящей половина гармоник пуста
        h = [peak(f * k) for k in range(1, 9)]
        odd = [np.sqrt(v) for v in h[0::2]]
        ev = [np.sqrt(v) for v in h[1::2]]
        s = np.sqrt(h[0]) * 1.4 + sum(odd[1:]) + sum(ev) * 0.6 - 1.2 * (np.sqrt(peak(f * 0.5)) + np.sqrt(peak(f * 1.5)))
        if s > bs:
            best, bs = m, s
    return best


def loop(x, sr, f, start=0.7, want=1.6, xf=0.09):
    for k in (1, 0.8, 0.6, 0.45, 0.3):
        try:
            return _loop(x, sr, start * max(k, 0.6), want * k, min(xf, want * k * 0.35))
        except ValueError:
            pass
    raise ValueError('нет места для петли')


def _loop(x, sr, start, want, xf):
    """Петля для тянущейся ноты: ищем два похожих места через целое число качаний и сшиваем их плавно.
    Возвращает (обрезанный звук, начало петли, конец петли) в отсчётах."""
    n = len(x)
    a = int(start * sr)
    w = int(0.05 * sr)
    k = int(xf * sr)
    e = env_db(x, sr, 0.12)
    lvl = np.median(e[a: a + int(1.0 * sr)])
    # Хвост записи тише — туда петля не заходит
    ok = np.nonzero(e[a:] < lvl - 5)[0]
    end = a + ok[0] if len(ok) else n
    end = min(end, n - k - w - 10)
    best = None
    lo, hi = int(want * 0.6 * sr), min(int(want * 1.45 * sr), end - a - 2)
    if hi < lo:
        lo = max(int(0.35 * sr), hi - int(0.3 * sr))
    for s0 in range(a, a + int(0.35 * sr), int(0.05 * sr)):
        ref = x[s0 - w: s0 + w]
        seg = x[s0 + lo - w: min(s0 + hi, end) + w]
        if len(seg) < len(ref) + 10:
            continue
        num = signal.fftconvolve(seg, ref[::-1], 'valid')
        den = np.sqrt(mean_sq(seg, len(ref)) * len(ref) * np.dot(ref, ref)) + 1e-12
        c = num / den
        d = np.abs(e[s0 + lo: s0 + lo + len(c)] - e[s0])[: len(c)]
        sc = c[: len(d)] - d * 0.03
        i = int(np.argmax(sc))
        if best is None or sc[i] > best[0]:
            best = (sc[i], s0, s0 + lo + i)
    if best is None:
        raise ValueError('нет места для петли')
    q, s, t = best
    y = x[: t + 1].copy()
    # Перед концом петли звук плавно переходит в то, что было перед её началом
    fade = np.linspace(0, 1, k)
    y[t - k: t] = y[t - k: t] * np.sqrt(1 - fade) ** (2 if q > 0.8 else 1) + x[s - k: s] * np.sqrt(fade) ** (2 if q > 0.8 else 1)
    pad = x[s: s + int(0.02 * sr)]
    y = np.concatenate([y[:t], pad])
    return y, s, t, q


def fade_out(x, sr, t):
    n = min(len(x), int(t * sr))
    y = x.copy()
    y[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    return y


def fade_in(x, sr, t):
    n = max(1, int(t * sr))
    y = x.copy()
    y[:n] *= np.linspace(0, 1, n)
    return y


def rms_db(x):
    return 10 * np.log10(np.mean(x * x) + 1e-15)
