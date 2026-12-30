"""Банк инструментов для музыки: из записей VSCO 2 CE и VCSL (обе — CC0, общественное достояние) выбираем ноты,
точно меряем высоту, делаем бесшовные петли и складываем в две дорожки MP3 — основную и «грозную» (логово, дракон, осада).

  python3 tools/sound/build_music.py ПАПКА_С_ЗАПИСЯМИ [инструмент …]   — собрать всё или показать разбор отдельных инструментов

Пишет client/src/audio/bank/{core,epic}.mp3 и client/src/audio/bank.ts. Где взять записи — tools/sound/README.md.
"""
import glob
import json
import os
import subprocess
import sys
from multiprocessing import Pool

os.environ.setdefault('OPENBLAS_NUM_THREADS', '1')
import numpy as np
from scipy import signal

from dsp import SR, env_db, f0, fade_in, fade_out, hp, load, loop, lp, mean_sq, name_pc, octave, onset, shelf

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'client/src/audio')
RATE = 32000  # инструментам хватает: выше 14 кГц в музыке ничего нет, а память вдвое меньше
S = 'Strings/'
W = 'Woodwinds/'
B = 'Brass/'
AE = 'Aerophones/Edge-blown Aerophones/'
IS = 'Idiophones/Struck Idiophones/'
MS = 'Membranophones/Struck Membranophones/'

# имя: (дорожка, папка/маска, какие высоты взять, секунд, петля, правки)
#   правки: db — громкость, lp/hi — срез и полка верха, n — сколько вариантов одной ноты (для коротких штрихов)
I = {
    'violins': ('core', S + 'Violin Section/susVib/*v1*', [55, 60, 65, 70, 76, 81, 86], 0, 1.5, dict(lp=9000, hi=-2)),
    'celli': ('core', S + 'Cello Section/susvib/*v1*', [36, 43, 50, 57, 62, 67, 74], 0, 1.5, dict(lp=8000)),
    'bass': ('core', S + 'Solo Contrabass/SusVib/*v1*', [31, 34, 38, 44, 50], 0, 1.4, dict(lp=5000)),
    'violin': ('core', S + 'Solo Violin/Arco Vib/*_p.wav', [57, 64, 69, 76, 81, 88], 0, 1.6, dict(lp=9000, hi=-2)),
    'flute': ('core', W + 'Flute/susvib/*', [60, 65, 70, 76, 81, 88], 0, 1.6, dict(lp=9000)),
    'oboe': ('core', W + 'Oboe/Vib/*', [60, 65, 70, 75, 81], 0, 1.5, dict(lp=8000, hi=-3)),
    'clarinet': ('core', W + 'Clarinet/susLong/*', [50, 57, 63, 69, 76, 82], 0, 1.3, dict(lp=8000)),
    'horn': ('core', B + 'F Horn/sus/*v2*', [38, 45, 50, 57, 60, 65], 0, 1.4, dict(lp=6500)),
    'recorder': ('core', AE + 'Baroque Alto Recorder/SusVib/*', [65, 69, 74, 79, 84], 0, 1.4, dict(lp=9000)),
    'harp': ('core', 'Chordophones/Composite Chordophones/Concert Harp/*', [38, 45, 52, 57, 62, 67, 72, 77, 82, 88], 2.4, 0, dict(lp=10000)),
    'pizz': ('core', S + 'Viola Section/pizz/*v1*', [48, 55, 62, 69, 74], 0.9, 0, dict(lp=8000)),
    'pizzlow': ('core', S + 'Cello Section/pizzT/*v1*', [36, 43, 50, 57], 1.0, 0, dict(lp=6000)),
    'spic': ('core', S + 'Cello Section/spic/*v1*', [38, 45, 50, 57, 62], 0.42, 0, dict(lp=7500, n=2)),
    'spichi': ('core', S + 'Violin Section/Spic/*v1*', [57, 62, 69, 74, 81], 0.36, 0, dict(lp=8500, hi=-2, n=2)),
    'lute': ('core', 'Chordophones/Composite Chordophones/Strumstick/Finger/*', [50, 55, 62, 67, 72, 79], 1.6, 0, dict(lp=8000)),
    'kalimba': ('core', 'Idiophones/Plucked Idiophones/Kalimba, Kenya/*', [60, 65, 70, 76, 81], 1.3, 0, dict(lp=8000)),
    'vibes': ('core', IS + 'Vibraphone/Soft Mallets/*', [55, 62, 69, 76, 83], 2.2, 0, dict(lp=9000)),
    'chime': ('core', IS + 'Hand Chimes/*', [60, 67, 74, 81], 2.2, 0, dict(lp=9000)),
    'glock': ('core', IS + 'Glockenspiel/glock_soft*', [79, 84, 91, 96], 1.6, 0, dict(lp=11000)),
    # Грозное: логово, дракон, боссы, осада
    'trombone': ('epic', B + 'Tenor Trombone/sus/*v2*', [34, 41, 46, 53, 60], 0, 1.2, dict(lp=6000)),
    'trumpet': ('epic', B + 'Trumpet/sus/*v1*', [55, 60, 67, 74, 81], 0, 1.3, dict(lp=7500, hi=-3)),
    'tremlow': ('epic', S + 'Cello Section/trem/*v1*', [38, 45, 52, 59], 0, 1.8, dict(lp=7000)),
    'tremhi': ('epic', S + 'Violin Section/Trem/*', [57, 64, 71, 78], 0, 1.8, dict(lp=8500, hi=-2)),
    'glass': ('epic', 'Idiophones/Friction Idiophones/Wine Glasses/Sustains/Slow/*', [], 0, 2.2, dict(lp=8000)),
    'bells': ('epic', IS + 'Tubular Bells 1/*', [60, 66, 72], 3.4, 0, dict(lp=8000)),
    'didge': ('epic', 'Aerophones/Lip Aerophones/Didgeridoo/*', [], 0, 3.2, dict(lp=3000)),
}


def find(base, mask):
    for r in ('vsco-2-ce', 'vcsl'):
        g = sorted(glob.glob(glob.escape(os.path.join(base, r)) + '/' + '/'.join(p if '*' in p else glob.escape(p) for p in mask.split('/'))))
        g = [f for f in g if f.lower().endswith('.wav')]
        if g:
            return g
    return []


def pitched(files):
    """Высота каждой записи: нота по имени, октава и сотые — по звуку. Измеренное запоминаем рядом с записями."""
    if not files:
        return []
    memo = os.path.join(os.path.dirname(files[0]), '.pitch.json')
    known = json.load(open(memo)) if os.path.exists(memo) else {}
    if all(os.path.basename(f) in known for f in files if name_pc(os.path.basename(f))):
        return sorted((known[os.path.basename(f)], f) for f in files if os.path.basename(f) in known)
    out = []
    for f in files:
        pc = name_pc(os.path.basename(f))
        if not pc:
            continue
        x = load(f)
        i = onset(x)
        y = x[i + int(0.08 * SR): i + int(1.1 * SR)]
        if len(y) < SR * 0.12:
            y = x[i: i + int(0.5 * SR)]
        m = octave(y, SR, pc[0])
        f1 = f0(y, SR, 440 * 2 ** ((m - 69) / 12))
        out.append((float(69 + 12 * np.log2(f1 / 440)), f))
    known.update({os.path.basename(f): m for m, f in out})
    json.dump(known, open(memo, 'w'))
    return sorted(out)



# Ударные без высоты. имя: (дорожка, [маски], сколько вариантов, секунд, срез верха, громкость g, место p, зал r)
H = {
    'frame': ('core', [MS + 'Frame Drum/HDrumL_Hit_v2*', MS + 'Frame Drum/HDrumL_Hit_v3*'], 4, 0.9, 5000, 0.62, -0.08, 0.34),
    'shaker': ('core', [IS + 'Shaker, Small/Mid_ShakerLowFaster*'], 4, 0.3, 11000, 0.3, 0.36, 0.24),
    'tamb': ('core', [IS + 'Tambourine 1/Tamb1_Hit_v1*', IS + 'Tambourine 1/Tamb1_Shake*'], 3, 0.5, 11000, 0.34, -0.36, 0.3),
    'clave': ('core', [IS + 'Woodblock/*_v1*', IS + 'Claves/Claves1_Hit_v1*'], 2, 0.3, 8000, 0.3, 0.3, 0.4),
    'cymroll': ('core', [IS + 'Suspended Cymbal 1/susCymb1_cresc_2s*'], 1, 3.6, 9000, 0.34, 0.3, 0.4),
    'cymbal': ('core', [IS + 'Suspended Cymbal 1/susCymb1_hit_f1*'], 1, 3.2, 9000, 0.42, 0.3, 0.4),
    'bassdrum': ('epic', [MS + 'Bass Drum 1/BDrumNew_hit_v3*', MS + 'Bass Drum 1/BDrumNew_hit_v5*'], 3, 1.3, 3500, 0.8, 0.05, 0.3),
    'tom': ('epic', [MS + 'Tom 1/Mallet/TomH_HitM_v3*', MS + 'Tom 1/Mallet/TomH_HitM_v2*'], 3, 1.0, 5000, 0.62, -0.2, 0.36),
    'snare': ('epic', [MS + 'Snare Drum, Rope Tension/Low/RopeSnare_low_sn_Main_vl2*', MS + 'Snare Drum, Rope Tension/Low/RopeSnare_low_sn_Main_vl1*'], 4, 0.42, 7000, 0.42, 0.12, 0.34),
    'gong': ('epic', [IS + 'Gong 1/gong_mf*'], 1, 6.0, 6000, 0.6, -0.1, 0.4),
}


def to_rate(x):
    return signal.resample_poly(x, RATE, SR) if RATE == 44100 else signal.resample_poly(x, 320, 441)


def tone(x, o):
    x = hp(x, 28)
    if 'lp' in o:
        x = lp(x, o['lp'], n=2)
    if 'hi' in o:
        x = shelf(x, 3200, o['hi'])
    return x


def loud(x, sr, win):
    """Громкость самого громкого куска длиной win — с поправкой на слух: низ слышен хуже."""
    y = hp(x, 130, sr, 1)
    n = max(8, int(sr * win))
    p = mean_sq(y, n) if len(y) > n else np.array([np.mean(y * y)])
    return 10 * np.log10(p.max() + 1e-12)


def zone(job):
    """Одна нота инструмента: обрезка, тон, громкость, петля."""
    k, m, f = job
    _, _, _, secs, want, o = I[k]
    x = load(f)
    x = x[onset(x):]
    if want:
        x = level(to_rate(tone(x[: int(7 * SR)], o)), RATE, 0.45)
        try:
            y, a, b, q = loop(x, RATE, 0, start=0.5, want=want)
        except ValueError:
            print('!! нет петли:', k, round(m), os.path.basename(f), '%.1f с' % (len(x) / RATE))
            return k, None
        lvl = loud(y[a:b], RATE, 0.4)
        y = fade_in(y * 10 ** ((-19 - lvl) / 20), RATE, 0.004)
        return k, dict(m=round(m, 3), y=y, a=a / RATE, b=b / RATE, q=q, f=f)
    x = to_rate(tone(x[: int((secs + 0.1) * SR)], o))[: int(secs * RATE)]
    lvl = loud(x, RATE, 0.12)
    y = fade_out(fade_in(x * 10 ** ((-16 - lvl) / 20), RATE, 0.0015), RATE, min(0.5, secs * 0.4))
    return k, dict(m=round(m, 3), y=y, f=f)


def choose(k, files):
    """Из всех записей — те, что ближе к нужным высотам; n — по несколько вариантов ноты."""
    _, _, want, _, _, o = I[k]
    ps = pitched(files)
    if not want:
        return [(k, m, f) for m, f in ps]
    out, used = [], set()
    for t in want:
        near = sorted((abs(m - t), m, f) for m, f in ps if f not in used)
        if not near:
            continue
        base = near[0][1]
        for d, m, f in [z for z in near if abs(z[1] - base) < 0.6][: o.get('n', 1)]:
            used.add(f)
            out.append((k, m, f))
    return out


# Главный тон литавр (снят по спектру: тон, его квинта и октава); разные литавры чуть отзываются друг другу, поэтому автомату не верим
TIMP = {1: 41.5, 2: 46.8, 4: 52.4}


def level(x, sr, frm):
    """Тянущаяся запись то тише, то громче — выравниваем медленные волны громкости, чтобы петля не «качалась»."""
    e = env_db(x, sr, 0.35)
    a = int(frm * sr)
    ref = np.median(e[a: a + int(1.5 * sr)])
    g = np.clip(ref - e, -9, 9)
    g[:a] = g[a] * np.linspace(0, 1, a)
    return x * 10 ** (g / 20)


def low_pitch(x, lo, hi):
    """Высота гулкого звука (литавра, диджериду): самый сильный низкий тон."""
    n = min(len(x), SR)
    sp = np.abs(np.fft.rfft(x[:n] * np.hanning(n), 1 << 18))
    fr = SR / (1 << 18)
    a, b = int(lo / fr), int(hi / fr)
    i = a + int(np.argmax(sp[a:b]))
    return 69 + 12 * np.log2(i * fr / 440)


def partials(x, sr, m, top=9000):
    """Сила обертонов ноты по частотам, дБ: «тембровая маска» инструмента."""
    f = 440 * 2 ** ((m - 69) / 12)
    n = 1 << 16
    y = np.resize(x, n) * np.hanning(n)
    sp = np.abs(np.fft.rfft(y)) ** 2
    out = []
    k = 1
    while f * k < top:
        a, b = int(f * k * 0.97 * n / sr), int(f * k * 1.03 * n / sr) + 2
        out.append((f * k, 10 * np.log10(sp[a:b].max() + 1e-12)))
        k += 1
    return np.array(out)


def high_horn(base, horn):
    """Записей валторны выше до первой октавы нет: берём мягкую трубу и надеваем на неё тембр валторны (по обертонам)."""
    ref = max(horn, key=lambda z: z['m'])
    a, b = int(ref['a'] * RATE), int(ref['b'] * RATE)
    h = partials(ref['y'][a:b], RATE, ref['m'])
    out = []
    ps = pitched(find(base, B + 'Trumpet/sus/*v1*'))
    for t in (67, 74):
        m, f = min(ps, key=lambda z: abs(z[0] - t))
        _, z = zone(('trumpet', m, f))
        a, b = int(z['a'] * RATE), int(z['b'] * RATE)
        p = partials(z['y'][a:b], RATE, m)
        fr = np.linspace(0, RATE / 2, 257)
        g = np.interp(fr, h[:, 0], h[:, 1]) - np.interp(fr, p[:, 0], p[:, 1])
        g = np.clip(g - g[np.argmin(abs(fr - p[0, 0]))], -34, 6)
        g[fr < p[0, 0]] = 0
        k = signal.firwin2(513, fr, 10 ** (g / 20), fs=RATE)
        y = signal.fftconvolve(z['y'], k)[256: 256 + len(z['y'])]
        y *= 10 ** ((-19 - loud(y[a:b], RATE, 0.4)) / 20)
        out.append(dict(z, y=fade_in(y, RATE, 0.02), f=f))
    return out


def timpani(base):
    hits, rolls = [], []
    for n, m in TIMP.items():
        for f in find(base, 'Percussion/Timpani/Timpani%d_Hit_v3_rr1*' % n):
            x = load(f)
            y = to_rate(lp(hp(x[onset(x):][: int(2.3 * SR)], 35), 5000))[: int(2.1 * RATE)]
            y = fade_out(fade_in(y * 10 ** ((-15 - loud(y, RATE, 0.15)) / 20), RATE, 0.001), RATE, 0.9)
            hits.append(dict(m=m, y=y, f=f))
        if n == 4:
            continue
        for f in find(base, 'Percussion/Timpani/Rolls/Timpani%d_Roll_v3*' % n):
            x = load(f)
            x = to_rate(lp(hp(x[onset(x): int(8 * SR)], 35), 4500))
            y, a, b, q = loop(level(x, RATE, 0.4), RATE, 0, start=0.4, want=1.5)
            y = fade_in(y * 10 ** ((-18 - loud(y[a:b], RATE, 0.4)) / 20), RATE, 0.02)
            rolls.append(dict(m=m, y=y, a=a / RATE, b=b / RATE, q=q, f=f))
    return hits, rolls


def didge(files):
    best = []
    for f in files:
        if 'Sus' not in f:
            continue
        x = load(f)
        x = x[onset(x):]
        if len(x) < 3.2 * SR:
            continue
        m = low_pitch(x[int(0.8 * SR):], 45, 120)
        z = to_rate(lp(hp(x[: int(10 * SR)], 40), 3000))
        y, a, b, q = loop(z, RATE, 0, start=0.6, want=2.4, xf=0.2)
        best.append((q, dict(m=round(m, 3), y=y * 10 ** ((-19 - loud(y[a:b], RATE, 0.4)) / 20), a=a / RATE, b=b / RATE, q=q, f=f)))
    best.sort(key=lambda z: -z[0])
    return [best[0][1]] if best else []


def choir(m, seed):
    """Хор на «о-а»: дюжина голосов, у каждого свои дрожание, дыхание и чуть иная высота; тембр лепят форманты."""
    rnd = np.random.default_rng(seed)
    sr = RATE
    n = int(3.6 * sr)
    t = np.arange(n) / sr
    base = 440 * 2 ** ((m - 69) / 12)
    man = m < 60
    # Форманты «о» с открытием к «а» (Гц, ширина, сила)
    form = [(430 if man else 470, 90, 1.0), (820 if man else 900, 110, 0.55), (2500 if man else 2800, 220, 0.09), (3100 if man else 3500, 300, 0.05)]
    out = np.zeros(n)
    for v in range(12):
        slow = np.interp(t, np.linspace(0, t[-1], 9), rnd.normal(0, 7, 9))
        vib = rnd.uniform(9, 22) * np.sin(2 * np.pi * rnd.uniform(4.6, 5.9) * t + rnd.uniform(0, 6.28)) * np.clip((t - rnd.uniform(0.1, 0.5)) / 0.7, 0, 1)
        cents = rnd.normal(0, 8) + slow + vib
        ph = 2 * np.pi * np.cumsum(base * 2 ** (cents / 1200)) / sr + rnd.uniform(0, 6.28)
        shift = rnd.uniform(0.95, 1.06)
        y = np.zeros(n)
        h = 1
        while base * h < 5200:
            f = base * h
            a = 0.0
            for c, w, g in form:
                a += g / (1 + ((f - c * shift) / w) ** 2)
            # Голосовые связки: верх тише на 9 дБ с каждой октавой, но между формантами голос не пропадает
            a = (a + 0.05) * h ** -0.55
            y += a * np.sin(h * ph + rnd.uniform(0, 6.28))
            h += 1
        breath = lp(hp(rnd.normal(0, 1, n), 900, sr), 3800, sr) * 0.012
        late = np.clip((t - rnd.uniform(0, 0.1)) / 0.25, 0, 1)
        am = 1 + 0.12 * np.interp(t, np.linspace(0, t[-1], 14), rnd.normal(0, 1, 14))
        out += (y * am + breath) * late
    y, a, b, q = loop(out, sr, 0, start=0.6, want=2.0, xf=0.45)
    y *= 10 ** ((-19 - loud(y[a:b], sr, 0.4)) / 20)
    return dict(m=float(m), y=y, a=a / sr, b=b / sr, q=q, f='choir')


def hits(base, k):
    _, masks, n, secs, cut, *_ = H[k]
    fs = []
    for mask in masks:
        fs += [f for f in find(base, mask) if f not in fs]
    out = []
    for f in fs[:n]:
        x = load(f)
        i = onset(x, thr=-46 if k == 'cymroll' else -30)
        y = to_rate(lp(hp(x[i: i + int((secs + 0.1) * SR)], 32), cut))[: int(secs * RATE)]
        y *= 10 ** ((-15 - loud(y, RATE, 0.1)) / 20)
        y = np.clip(y, -0.95, 0.95) if np.abs(y).max() < 1.1 else y * 0.95 / np.abs(y).max()
        out.append(dict(y=fade_out(fade_in(y, RATE, 0.001), RATE, secs * 0.45), f=f))
    return out


CLICK = 0.05
HEAD = 0.25
GAP = 0.03


def sprite(parts):
    """Одна дорожка: щелчок-метка для выравнивания, затем все звуки подряд. Проставляет каждому место o."""
    buf = [np.zeros(int(HEAD * RATE))]
    c = int(CLICK * RATE)
    buf[0][c - 6: c + 7] = 0.85 * (1 - np.abs(np.arange(-6, 7)) / 7)
    pos = len(buf[0])
    for z in parts:
        z['o'] = pos / RATE
        z['d'] = len(z['y']) / RATE
        y = z['y']
        pk = np.abs(y).max()
        if pk > 0.97:
            y = np.tanh(y / pk * 1.2) / np.tanh(1.2) * 0.96  # редкий острый пик — мягко
        buf += [y, np.zeros(int(GAP * RATE))]
        pos += len(y) + int(GAP * RATE)
    buf.append(np.zeros(int(0.2 * RATE)))
    return np.concatenate(buf)


def encode(x, path, rate, kbps):
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
    subprocess.run(['/usr/bin/ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(rate), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '%dk' % kbps, path], input=pcm, check=True)


def job_find(a):
    base, k = a
    return k, choose(k, find(base, I[k][1]))


def build(base):
    names = [k for k in I if k != 'didge']
    inst = {k: [] for k in I}
    with Pool(4) as p:
        jobs = []
        for k, js in p.imap_unordered(job_find, [(base, k) for k in names]):
            if not js:
                print('!! нет записей:', k)
            jobs += js
        for k, z in p.imap_unordered(zone, jobs):
            if z:
                inst[k].append(z)
        inst['choir'] = p.starmap(choir, [(m, 90 + m) for m in (50, 57, 62, 67, 72)])
    inst['horn'] += high_horn(base, inst['horn'])
    inst['didge'] = didge(find(base, I['didge'][1]))
    inst['timp'], inst['timproll'] = timpani(base)
    track = {k: v[0] for k, v in I.items()}
    track.update(choir='epic', timp='core', timproll='core')
    hs = {k: hits(base, k) for k in H}
    for k in hs:
        if not hs[k]:
            print('!! нет записей:', k)
    lines = []
    for t in ('core', 'epic'):
        parts = [z for k in inst if track[k] == t for z in sorted(inst[k], key=lambda z: z['m'])] + [z for k in hs if H[k][0] == t for z in hs[k]]
        x = sprite(parts)
        os.makedirs(os.path.join(OUT, 'bank'), exist_ok=True)
        path = os.path.join(OUT, 'bank', t + '.mp3')
        encode(x, path, RATE, 64)
        print('%s: %.0f с, %d КБ, в памяти %.1f МБ' % (t, len(x) / RATE, os.path.getsize(path) // 1024, len(x) * 4 / 1e6))
    for k in inst:
        qs = ' '.join('%.0f%s' % (z['m'], '(%.2f)' % z['q'] if 'q' in z else '') for z in sorted(inst[k], key=lambda z: z['m']))
        print('  %-9s %s' % (k, qs))
    num = lambda v: ('%.4f' % v).rstrip('0').rstrip('.')
    lines.append('// Собрано tools/sound/build_music.py — руками не править.\n')
    lines.append("export type Track = 'core' | 'epic';")
    lines.append('/** Записанный звук: m — высота, o — где лежит в дорожке, d — сколько длится, a..b — петля (от начала звука), с. */')
    lines.append('export interface Zone {\n  m: number;\n  o: number;\n  d: number;\n  a?: number;\n  b?: number;\n}')
    lines.append('/** Метка-щелчок в начале каждой дорожки, с: по ней выравниваем место после распаковки. */\nexport const CLICK = %s;\nexport const RATE = %d;' % (CLICK, RATE))
    lines.append('export type Inst = ' + ' | '.join("'%s'" % k for k in inst) + ';')
    lines.append('export type Hit = ' + ' | '.join("'%s'" % k for k in hs) + ';')
    lines.append('export const BANK: Record<Inst, { f: Track; z: Zone[][] }> = {')
    for k, zs in inst.items():
        groups = []
        for z in sorted(zs, key=lambda z: z['m']):
            if groups and abs(groups[-1][0]['m'] - z['m']) < 0.6:
                groups[-1].append(z)
            else:
                groups.append([z])
        def one(z):
            s = 'm: %s, o: %s, d: %s' % (num(z['m']), num(z['o']), num(z['d']))
            if 'a' in z:
                s += ', a: %s, b: %s' % ('%.6f' % z['a'], '%.6f' % z['b'])
            return '{ ' + s + ' }'
        lines.append("  %s: { f: '%s', z: [%s] }," % (k, track[k], ', '.join('[' + ', '.join(one(z) for z in g) + ']' for g in groups)))
    lines.append('};')
    lines.append('/** Ударные: g — громкость, p — место, r — доля зала. */')
    lines.append('export const HITS: Record<Hit, { f: Track; g: number; p: number; r: number; z: Zone[] }> = {')
    for k, zs in hs.items():
        t, _, _, _, _, g, p, r = H[k]
        lines.append("  %s: { f: '%s', g: %s, p: %s, r: %s, z: [%s] }," % (k, t, num(g), num(p), num(r), ', '.join('{ m: 0, o: %s, d: %s }' % (num(z['o']), num(z['d'])) for z in zs)))
    lines.append('};\n')
    open(os.path.join(OUT, 'bank.ts'), 'w').write('\n'.join(lines))


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    if len(sys.argv) == 2:
        build(sys.argv[1])
    for k in sys.argv[2:]:
        fs = find(sys.argv[1], I[k][1])
        print(k, len(fs))
        for m, f in pitched(fs):
            print('  %.2f %s' % (m, os.path.basename(f)))
