"""Звуки игры: удары героев, оружие, стихии, голоса мобов, интерфейс, природа. Собираются из записей VSCO 2 CE и VCSL (CC0)
и мягкого синтеза (шорохи, голоса, звон) — всё, что звучит часто, без резкого верха и без жёсткого начала.

  python3 tools/sound/build_sfx.py ПАПКА_С_ЗАПИСЯМИ

Пишет client/src/audio/bank/fx.mp3 и client/src/audio/fxbank.ts. Новый звук: функция в SOUNDS и вызов sfx.play('имя').
"""
import os
import sys

os.environ.setdefault('OPENBLAS_NUM_THREADS', '1')
import numpy as np
from scipy import signal

from build_music import CLICK, GAP, HEAD, OUT, encode, find
from dsp import SR, bp, fade_in, fade_out, hp, load, lp, mean_sq, onset, shelf

RATE = 32000
BASE = sys.argv[1] if len(sys.argv) > 1 else ''
IS = 'Idiophones/Struck Idiophones/'
MS = 'Membranophones/Struck Membranophones/'
M1 = 'Miscellania Raw/Misc 1/'
MET = 'VSCO 1 Percussion/varMetal/various/'
WOO = 'VSCO 1 Percussion/varWood/'
DID = 'Aerophones/Lip Aerophones/Didgeridoo/'
R = np.random.default_rng(3)
_memo = {}


# ------------------------------------------------------------------ сырьё

def rec(mask, rate=1.0, sec=1.0, k=0, thr=-30):
    """Запись по маске: k — которая, rate — быстрее и выше (>1) или медленнее и ниже, sec — сколько взять."""
    key = (mask, k)
    if key not in _memo:
        fs = find(BASE, mask)
        if not fs:
            raise FileNotFoundError('нет записи: ' + mask)
        x = load(fs[k % len(fs)])
        _memo[key] = x[onset(x, thr=thr):]
    x = _memo[key][: int((sec * rate + 0.05) * SR)]
    if rate != 1:
        x = np.interp(np.arange(0, len(x) - 1, rate), np.arange(len(x)), x)
    x = x[: int(sec * SR)]
    pk = np.sqrt(mean_sq(x, int(0.03 * SR)).max() + 1e-12)
    return fade_out(x / pk * 0.3, SR, min(0.12, sec * 0.35))


def t_(sec):
    return np.arange(int(sec * SR)) / SR


def bell(sec, peak=0.4, k=2.0):
    """Плавный холм: набегает к доле peak и спадает."""
    x = np.linspace(0, 1, int(sec * SR))
    return np.maximum(np.where(x < peak, np.sin(np.pi / 2 * x / peak), np.cos(np.pi / 2 * (x - peak) / (1 - peak))), 0) ** k


def dec(sec, tau, a=0.002):
    t = t_(sec)
    return np.exp(-t / tau) * np.clip(t / a, 0, 1)


def air(sec, pts, width=0.5, seed=0):
    """Шорох воздуха: шум, у которого полоса плавно идёт по точкам [(доля, Гц), …]. width — ширина полосы в октавах."""
    rnd = np.random.default_rng(seed + 11)
    n = int(sec * SR)
    f, t, s = signal.stft(rnd.normal(0, 1, n + 4096), SR, nperseg=1024, noverlap=768)
    c = np.interp(np.linspace(0, 1, s.shape[1]), [p[0] for p in pts], [np.log2(p[1]) for p in pts])
    d = np.log2(np.maximum(f, 20))[:, None] - c[None, :]
    g = np.exp(-0.5 * (d / width) ** 2) / np.sqrt(np.maximum(2 ** c, 100) / 1000)[None, :]
    _, y = signal.istft(s * g, SR, nperseg=1024, noverlap=768)
    y = y[:n]
    return y / (np.sqrt(np.mean(y * y)) + 1e-9) * 0.2


def ring(freqs, taus, amps, sec, seed=0):
    """Звон: собственные тоны тела, у каждого своё затухание."""
    rnd = np.random.default_rng(seed)
    t = t_(sec)
    y = sum(a * np.exp(-t / tau) * np.sin(2 * np.pi * f * t + rnd.uniform(0, 6.28)) for f, tau, a in zip(freqs, taus, amps))
    return y * np.clip(t / 0.0015, 0, 1) * 0.3


def drop(f0, f1, sec, tau):
    """Мягкий толчок: тон падает от f0 к f1."""
    t = t_(sec)
    f = f1 + (f0 - f1) * np.exp(-t / (sec * 0.18))
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / tau) * np.clip(t / 0.003, 0, 1) * 0.5


def voice(sec, pitch, form, rough=0.0, breath=0.1, env=None, seed=0, tilt=1.1, vib=0.0):
    """Голос: гортань (гармоники) сквозь форманты. pitch — [(доля, Гц)], rough — хрип, breath — дыхание."""
    rnd = np.random.default_rng(seed + 5)
    n = int(sec * SR)
    x = np.linspace(0, 1, n)
    f = 2 ** np.interp(x, [p[0] for p in pitch], [np.log2(p[1]) for p in pitch])
    f *= 1 + 0.012 * np.interp(x, np.linspace(0, 1, 12), rnd.normal(0, 1, 12)) + vib * np.sin(2 * np.pi * 5.3 * x * sec)
    if rough:
        # Хрип: каждый второй удар связок слабее и дрожит
        f *= 1 + rough * 0.06 * lp(rnd.normal(0, 1, n), 60) * 30
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.zeros(n)
    h = 1
    top = 5000
    while h * f.min() < top and h < 90:
        fr = f * h
        a = np.zeros(n) + 0.02
        for c, w, g in form:
            a += g / (1 + ((fr - c) / w) ** 2)
        y += a * h ** -tilt * np.sin(h * ph + rnd.uniform(0, 0.6)) * (fr < top)
        h += 1
    if rough:
        sub = 0.5 + 0.5 * np.sin(ph / 2)
        y *= 1 - rough * 0.7 * sub
        y += rough * 0.25 * np.abs(y).max() * lp(rnd.normal(0, 1, n), 2200) * np.abs(np.sin(ph / 2))
    if breath:
        b = sum(bp(rnd.normal(0, 1, n), max(80, c - w * 1.6), c + w * 1.6) * g for c, w, g in form)
        y = y / (np.abs(y).max() + 1e-9) + breath * b / (np.abs(b).max() + 1e-9)
    y = y * (env if env is not None else bell(sec, 0.25, 1.2))
    return y / (np.abs(y).max() + 1e-9) * 0.7


def sparkle(sec, n, lo, hi, seed, tau=0.08, up=0):
    """Искры: россыпь крошечных звонов. up > 0 — поднимаются, < 0 — опускаются."""
    rnd = np.random.default_rng(seed)
    y = np.zeros(int((sec + 0.4) * SR))
    for k in range(n):
        at = rnd.uniform(0, 1) if not up else (k + rnd.uniform(0, 0.7)) / n
        c = rnd.uniform(0, 1) if not up else (at if up > 0 else 1 - at) * 0.8 + rnd.uniform(0, 0.2)
        f = lo * (hi / lo) ** c
        z = ring([f, f * 2.76], [tau, tau * 0.4], [1, 0.2], 0.3, seed + k) * rnd.uniform(0.35, 1) * (1 - 0.5 * at)
        i = int(at * sec * SR)
        y[i: i + len(z)] += z[: len(y) - i]
    return y * 0.7


def crackle(sec, rate, lo, hi, seed, tau=0.004):
    """Треск углей: редкие короткие щелчки разной силы."""
    rnd = np.random.default_rng(seed)
    n = int(sec * SR)
    y = np.zeros(n)
    for _ in range(int(sec * rate)):
        i = rnd.integers(0, n - 800)
        m = int(rnd.uniform(0.5, 3) * tau * SR)
        y[i: i + m] += rnd.normal(0, 1, m) * np.exp(-np.arange(m) / (m * 0.3)) * min(rnd.pareto(2.2), 1.6) * 0.12
    return np.tanh(bp(y, lo, hi) * 1.2)


def chorus(notes, sec, a=0.15, rel=0.6, seed=0, man=False):
    """Короткое «а» маленького хора."""
    y = np.zeros(int(sec * SR))
    env = np.clip(t_(sec) / a, 0, 1) * np.clip((sec - t_(sec)) / rel, 0, 1) ** 1.5
    for i, m in enumerate(notes):
        for v in range(4):
            f = 440 * 2 ** ((m - 69) / 12) * 2 ** (np.random.default_rng(seed + i * 9 + v).normal(0, 9) / 1200)
            y += voice(sec, [(0, f), (1, f)], [(620, 110, 1), (1050, 130, 0.5), (2700, 250, 0.08)], breath=0.06, env=env, seed=seed + i * 9 + v, vib=0.006)
    return y / np.abs(y).max() * 0.5


def mix(*parts, tail=0.0):
    """Сложить слои: (звук, сила[, когда])."""
    end = max(int((p[2] if len(p) > 2 else 0) * SR) + len(p[0]) for p in parts)
    y = np.zeros(end + int(tail * SR))
    for p in parts:
        i = int((p[2] if len(p) > 2 else 0) * SR)
        y[i: i + len(p[0])] += p[0] * p[1]
    return y


def cut(x, sec, out=0.4):
    return fade_out(x[: int(sec * SR)], SR, sec * out)


def rev(x):
    return x[::-1].copy()


# ------------------------------------------------------------------ удары героев: у каждого свой голос
# Общий замысел: мягкое тёплое тело (кожа, дерево), а сверху — свой характер. Поверх игра добавит тихую ноту в тональности музыки.

FD = MS + 'Frame Drum/'
STEEL = [(IS + 'Brake Drum/BrakeDrum1_YarnM_v1*', 1.0), (IS + 'Brake Drum/BrakeDrum2_Susp_v1*', 1.34), (IS + 'Brake Drum/BrakeDrum1_YarnM_v2*', 1.19), (IS + 'Brake Drum/BrakeDrum2_Susp_v2*', 1.12)]


def steel(i, sec=0.4):
    m, r = STEEL[i % 4]
    return lp(hp(rec(m, r, sec), 420), 5200) * dec(sec, 0.13)


def war_blade(i):
    # Воин, меч и топор: удар по щиту, обтянутому кожей, и тёплый призвук стали
    return mix((lp(rec(FD + 'HDrumL_HitMuted_v2*', 1.12 + 0.07 * i, 0.3, i), 1100), 1.0), (air(0.1, [(0, 3000), (1, 1300)], 0.5, i) * dec(0.1, 0.03), 0.4), (steel(i), 0.42, 0.004))


def war_blunt(i):
    # Молот и кистень: глубоко и кругло
    return mix((lp(rec(MS + 'Tom 1/Mallet/TomH_HitM_v2*', 0.92 + 0.06 * i, 0.42, i), 900), 1.0), (lp(rec(IS + 'Cajon/Cajon_hit1_mp*', 1.0, 0.2, i), 1800), 0.5), (steel(i + 1), 0.22, 0.006))


def war_pierce(i):
    # Копьё: короткий плотный укол
    return mix((lp(rec(FD + 'HDrumS_HitMuted_v2*', 0.86 + 0.06 * i, 0.22, i), 1500), 0.9), (lp(rec(IS + 'Woodblock/wood_click_pp*', 0.62 + 0.05 * i, 0.14, i), 2600), 0.42), (steel(i + 2, 0.3), 0.26, 0.005))


def mage_hit(i):
    # Маг: хлопок тёплого воздуха, и рассыпается стеклянная пыль
    return mix((lp(air(0.24, [(0, 700), (0.3, 420), (1, 200)], 0.7, i), 1600) * dec(0.24, 0.06), 1.0), (drop(210, 95, 0.2, 0.06), 0.5), (sparkle(0.16, 7, 1900, 4600, 40 + i, 0.07), 0.34, 0.012), (lp(rec(IS + 'Finger Cymbals/*', 1.0 + 0.12 * i, 0.4), 6500) * dec(0.4, 0.09), 0.07))


def archer_hit(i):
    # Лучник: свист стрелы и сухое «тук» в дерево
    return mix((air(0.04, [(0, 2300), (1, 1300)], 0.35, i) * bell(0.04, 0.6), 0.35), (lp(rec(IS + 'Woodblock/wood_click_pp*', 0.55 + 0.05 * i, 0.18, i), 2400), 0.62, 0.02), (lp(rec(IS + 'Cajon/Cajon_hit3_p*', 1.2 + 0.08 * i, 0.2, i), 1500), 0.75, 0.02), (rec(IS + 'Slit Drum/LogDrumLo_MedM_v1*', 1.5 + 0.1 * i, 0.2) * dec(0.2, 0.02), 0.3, 0.02))


def raven_hit(i):
    # Вороний клинок: два взмаха пера, вслед — короткий тёмный звон
    a = air(0.075, [(0, 1500), (0.5, 3300), (1, 2200)], 0.42, i) * bell(0.075, 0.45)
    b = air(0.085, [(0, 1300), (0.5, 2800), (1, 1700)], 0.42, i + 9) * bell(0.085, 0.45)
    return mix((a, 0.6), (b, 0.75, 0.062), (lp(rec(MS + 'Bongos/BongoL_HitMuted2_v1*', 0.86 + 0.05 * i, 0.18, i), 1000), 0.7, 0.066), (lp(rec(IS + 'Triangles/Triangle6_HitFM_v1*', 0.62 + 0.05 * i, 0.22, i), 5200) * dec(0.22, 0.05), 0.2, 0.066))


def summon_hit(i):
    # Призыватель: выдох духа и тихий круговой звон бокала
    f = [587, 659, 523, 698][i % 4]
    o = voice(0.36, [(0, 300), (0.3, 250), (1, 190)], [(380, 80, 1), (760, 100, 0.35)], breath=0.9, env=bell(0.36, 0.18, 1.3), seed=i, tilt=1.5)
    return mix((lp(o, 1800), 0.62), (ring([f, f * 2.32, f * 4.2], [0.16, 0.08, 0.04], [1, 0.3, 0.08], 0.5, i) * np.clip(t_(0.5) / 0.018, 0, 1), 0.36, 0.015), (drop(170, 85, 0.22, 0.07), 0.55))


def wolf_claw(i):
    # Оборотень: три мягких росчерка когтей и глухая лапа
    y = [(lp(rec(FD + 'HDrumL_HitMuted_v2*', 0.92 + 0.05 * i, 0.26, i), 900), 0.8, 0.012)]
    for k in range(3):
        s = 0.058 + 0.008 * k
        z = air(s, [(0, 2300 - 250 * k), (1, 900)], 0.55, i * 7 + k)
        z = z * bell(s, 0.2, 1.2) * (0.72 + 0.28 * np.sin(2 * np.pi * (78 + 9 * k) * t_(s)))
        y.append((lp(z, 3800), 0.85 - 0.12 * k, 0.05 * k))
    return mix(*y)


def wolf_fist(i):
    return mix((lp(rec(IS + 'Cajon/Cajon_hit1_mp*', 0.9 + 0.06 * i, 0.26, i), 1300), 0.9), (lp(rec(FD + 'HDrumL_Hit_v2*', 1.05 + 0.05 * i, 0.3, i), 700) * dec(0.3, 0.09), 0.8), (lp(rec(DID + 'Didgeridoo1_Tap1*', 1.1 + 0.08 * i, 0.16), 900), 0.35))


def dwarf_hit(i):
    # Гном: круглое «пум» и далёкая искорка наковальни
    return mix((lp(rec(MS + 'Conga/Tumba_HitN_v2*', 0.84 + 0.05 * i, 0.32, i), 900), 0.8), (lp(rec(MS + 'Darbuka/Darbuka_3_hit_vl1*', 0.78 + 0.05 * i, 0.2, i), 1700), 0.55), (lp(air(0.12, [(0, 900), (1, 300)], 0.7, i), 1500) * dec(0.12, 0.035), 0.5), (lp(rec(IS + 'Anvil/Anvil_Hit2_v1*', 0.62 + 0.05 * i, 0.35), 4200) * dec(0.35, 0.08), 0.16, 0.012))


def purse_hit(i):
    # Купец: тугой кожаный мешок — «бумф», и внутри глухо пересыпаются монеты
    y = [(lp(rec(IS + 'Cajon/Cajon_hit1_mp*', 0.8 + 0.05 * i, 0.3, i), 1100), 0.85), (lp(rec(MS + 'Conga/Tumba_HitN_v2*', 0.7 + 0.04 * i, 0.3, i), 700) * dec(0.3, 0.08), 0.6), (lp(rec(IS + 'Shaker, Small/Mid_ShakerLowFaster_Down*', 0.62 + 0.04 * i, 0.18), 2600), 0.2, 0.012)]
    rnd = np.random.default_rng(70 + i)
    for k in range(5):
        f = 1120 * 2 ** (rnd.integers(0, 9) / 12)
        y.append((lp(ring([f, f * 1.53, f * 2.37], [0.07, 0.04, 0.02], [1, 0.45, 0.15], 0.22, i * 9 + k), 4200), rnd.uniform(0.1, 0.19), 0.016 + 0.021 * k + rnd.uniform(0, 0.012)))
    return mix(*y)


def belly_bump(i):
    # Удар животом: упругий надутый бурдюк
    t = t_(0.34)
    f = 92 + 10 * i + 46 * np.exp(-t / 0.05) + 9 * np.sin(2 * np.pi * 13 * t) * np.exp(-t / 0.12)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * dec(0.34, 0.1, 0.006)
    return mix((np.tanh(y * 1.8), 0.55), (lp(rec(DID + 'Didgeridoo1_Tap1*', 0.72 + 0.06 * i, 0.24), 800), 0.5), (lp(rec(IS + 'Cajon/Cajon_hit1_mp*', 0.68 + 0.05 * i, 0.26, i), 900), 0.7))


def shadow_hit(i):
    # Тень: два быстрых укола — шёлк, сухое «тк-тк» и щипок тонкой струны
    y = []
    for k, (t, a) in enumerate([(0.0, 0.8), (0.055, 1.0)]):
        y += [(air(0.045, [(0, 2100), (0.5, 3400 + 160 * i), (1, 1900)], 0.4, i * 3 + k) * bell(0.045, 0.4), 0.4 * a, t),
              (lp(rec(MS + 'Bongos/BongoH_HitMuted1_v1*', 0.8 + 0.05 * i + 0.06 * k, 0.14, i), 1500), 0.62 * a, t + 0.008)]
    f = [740, 831, 880, 988][i % 4]
    y.append((lp(ring([f, f * 2.01, f * 3.02], [0.09, 0.045, 0.02], [1, 0.35, 0.12], 0.26, i), 4200), 0.3, 0.066))
    return mix(*y)


def strings(i):
    # Рывок нитей: дюжина тонких струн щёлкает волной, воздух уходит к рукам
    y = [(air(0.34, [(0, 700), (0.7, 2600), (1, 3200)], 0.5, i) * bell(0.34, 0.75, 1.6), 0.5)]
    for k in range(9):
        f = (494 + 30 * i) * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19][k] / 12)
        y.append((lp(ring([f, f * 2.0, f * 3.01], [0.13, 0.06, 0.03], [1, 0.4, 0.15], 0.34, 30 * i + k), 4800), 0.34 - 0.018 * k, 0.03 * k))
    return mix(*y)


def tick(i):
    # Ночные часы: сухой деревянный ход с латунным отзвуком
    return mix((lp(rec(IS + 'Woodblock/wood_click_pp*', 0.72 - 0.14 * i, 0.12), 2600), 0.8), (ring([1480 - 260 * i, 2310 - 380 * i], [0.05, 0.03], [1, 0.4], 0.16, i), 0.3, 0.002), (drop(240, 150, 0.1, 0.03), 0.35))


def cat_cry(i):
    # Ночной зверь: низкое мурчащее «р-рау»
    k = 1 - 0.14 * i
    cry = voice(0.62, [(0, 200 * k), (0.3, 430 * k), (0.55, 390 * k), (1, 210 * k)], [(620, 150, 1), (1180, 190, 0.6), (2500, 300, 0.16)], rough=0.5, breath=0.14, env=bell(0.62, 0.36, 1.3), seed=240 + i, tilt=1.2)
    purr = voice(0.7, [(0, 78 * k), (1, 62 * k)], [(280, 90, 1), (560, 120, 0.5)], rough=0.9, breath=0.2, env=bell(0.7, 0.3, 1.1), seed=250 + i, tilt=1.1)
    return mix((lp(cry, 3000), 0.6, 0.05), (lp(purr, 1500), 0.55))


def soft_steel(i):
    return steel(i, 0.35)


# ------------------------------------------------------------------ замахи и выстрелы

def swing(i):
    return air(0.2, [(0, 420), (0.55, 1250 + 120 * i), (1, 560)], 0.5, i) * bell(0.2, 0.55, 1.6)


def swing_big(i):
    return mix((air(0.3, [(0, 220), (0.55, 700 + 70 * i), (1, 260)], 0.55, i) * bell(0.3, 0.55, 1.6), 1), (air(0.26, [(0, 900), (0.6, 1700), (1, 900)], 0.4, i + 5) * bell(0.26, 0.6, 2), 0.25))


def swing_light(i):
    return air(0.13, [(0, 1000), (0.5, 2500 + 200 * i), (1, 1500)], 0.42, i) * bell(0.13, 0.5, 1.6)


def bow(i):
    s = lp(rec('Strings/Viola Section/pizz/ViolaEns_pizz_D3_v1*', 0.92 + 0.07 * i, 0.22), 2600) * dec(0.22, 0.05)
    return mix((s, 0.7), (lp(rec(IS + 'Woodblock/wood_click_pp*', 0.8, 0.08, i), 2200), 0.2), (air(0.16, [(0, 900), (0.4, 2300), (1, 1300)], 0.4, i) * bell(0.16, 0.3), 0.45, 0.012))


def crossbow(i):
    return mix((lp(rec(IS + 'Woodblock/wood_click2_mp*', 0.52 + 0.05 * i, 0.12), 2600), 0.6), (lp(rec('Strings/Cello Section/pizzT/pizzT_D2_v1*', 1.2, 0.2, i), 1800) * dec(0.2, 0.04), 0.7), (air(0.14, [(0, 1100), (0.4, 2000), (1, 1000)], 0.4, i) * bell(0.14, 0.3), 0.35, 0.015))


def gun(i):
    # Без оглушающего хлопка: дышащий «пум» с тёплым хвостом
    return mix((lp(rec(MS + 'Bass Drum 1/BDrumNew_hit_v3*', 1.5 + 0.08 * i, 0.3, i), 700) * dec(0.3, 0.09), 1.0), (lp(air(0.3, [(0, 1500), (0.2, 700), (1, 260)], 0.8, i), 2600) * dec(0.3, 0.06), 0.85), (lp(rec(IS + 'Woodblock/wood_click_pp*', 0.7, 0.06), 2400), 0.2))


def gun_big(i):
    return mix((lp(rec(MS + 'Bass Drum 1/BDrumNew_hit_v5*', 1.2 + 0.06 * i, 0.45, i), 600) * dec(0.45, 0.13), 1.0), (lp(air(0.45, [(0, 1300), (0.2, 520), (1, 180)], 0.8, i), 2200) * dec(0.45, 0.1), 0.9))


def bolt(i):
    # Чары мага: воздух втягивается и вспыхивает
    return mix((air(0.2, [(0, 500), (0.6, 1500), (1, 1100)], 0.5, i) * bell(0.2, 0.6), 0.5), (sparkle(0.14, 5, 1500, 3400, 70 + i, 0.08, 1), 0.32, 0.03), (drop(300, 160, 0.16, 0.05), 0.35, 0.04))


def spirit(i):
    f = [440, 494, 392][i % 3]
    return mix((lp(voice(0.32, [(0, f * 0.8), (0.4, f), (1, f * 0.9)], [(420, 90, 1), (850, 110, 0.3)], breath=0.8, env=bell(0.32, 0.4, 1.4), seed=20 + i, tilt=1.6), 2000), 0.6), (sparkle(0.12, 3, 1200, 2200, 90 + i, 0.1), 0.2, 0.05))


# ------------------------------------------------------------------ по чему попали

def on_flesh(i):
    return lp(rec(MS + 'Bongos/BongoL_HitMuted2_v2*', 0.62 + 0.07 * i, 0.16, i), 700) * dec(0.16, 0.05)


def on_bone(i):
    return mix(*[(lp(rec(IS + 'Claves/Claves1_Hit_v1*', r * (1 + 0.06 * i), 0.12), 3000), g, a) for r, g, a in [(0.52, 0.8, 0), (0.66, 0.5, 0.045), (0.45, 0.4, 0.085)]])


def on_slime(i):
    t = t_(0.17)
    f = 160 + (420 + 60 * i) * (t / 0.17) ** 1.6
    return mix((np.sin(2 * np.pi * np.cumsum(f) / SR) * bell(0.17, 0.25, 1.2) * 0.4, 1), (lp(air(0.12, [(0, 600), (1, 300)], 0.5, i), 1200) * dec(0.12, 0.04), 0.7))


def on_metal(i):
    return mix((steel(i + 1, 0.3), 0.6), (lp(rec(M1 + 'chain_grind*', 0.8 + 0.1 * i, 0.18), 5000) * dec(0.18, 0.05), 0.18))


def on_wood(i):
    return mix((rec(IS + 'Slit Drum/LogDrumHi_MedM_v1*', 1.0 + 0.12 * i, 0.26) * dec(0.26, 0.08), 0.7), (lp(rec(WOO + 'guiro_short.wav', 0.6 + 0.1 * i, 0.12), 2400), 0.2))


def on_fire(i):
    return mix((air(0.3, [(0, 900), (0.3, 1500), (1, 600)], 0.7, i) * dec(0.3, 0.08, 0.01), 0.6), (crackle(0.3, 60, 900, 5000, i), 0.35))


def crit(i):
    return mix((lp(rec(MS + 'Bass Drum 1/BDrumNew_hit_v3*', 1.1, 0.4, i), 300), 0.9), (lp(rec(IS + 'Bell Tree/Stroke/BellTree_Stroke_1_*', 0.62 + 0.09 * i, 0.7), 6500) * dec(0.7, 0.2), 0.2, 0.01), (sparkle(0.2, 6, 1600, 3600, 200 + i, 0.12, 1), 0.3, 0.02))


# ------------------------------------------------------------------ голоса

def v_goblin(i):
    f = [350, 310, 390][i % 3]
    return lp(voice(0.17, [(0, f), (0.3, f * 1.12), (1, f * 0.7)], [(750, 130, 1), (1650, 180, 0.6), (2700, 250, 0.15)], rough=0.2, breath=0.25, seed=i), 4200)


def v_orc(i):
    f = [120, 104, 136][i % 3]
    return lp(voice(0.24, [(0, f), (0.25, f * 1.12), (1, f * 0.72)], [(480, 100, 1), (980, 130, 0.5), (2200, 250, 0.1)], rough=0.45, breath=0.25, seed=10 + i), 3000)


def v_beast(i):
    return lp(mix((rec(DID + 'Didgeridoo1_Bark1*', 1.25 + 0.2 * i, 0.24), 0.8), (voice(0.24, [(0, 230 + 40 * i), (0.3, 300 + 40 * i), (1, 170)], [(600, 130, 1), (1300, 180, 0.4)], rough=0.5, breath=0.3, seed=30 + i), 0.35)), 3200)


def v_spider(i):
    ks = np.cumsum(R.uniform(0.018, 0.034, 6))
    return mix(*[(lp(rec(IS + 'Woodblock/wood_click_pp*', 1.3 + R.uniform(-0.2, 0.3), 0.05, k), 4500), R.uniform(0.35, 0.8), t) for k, t in enumerate(ks)], (air(0.2, [(0, 2600), (1, 1700)], 0.4, i) * bell(0.2, 0.3), 0.18))


def v_bones(i):
    return mix(*[(lp(rec(IS + 'Claves/Claves2_Hit_v1*', R.uniform(0.4, 0.72), 0.1), 2800), R.uniform(0.3, 0.8), t) for t in np.cumsum(R.uniform(0.03, 0.06, 5))])


def v_slime(i):
    return mix(*[(on_slime(k), 0.7 - 0.15 * k, 0.07 * k) for k in range(2 + i)])


def v_drake(i):
    f = [470, 540][i % 2]
    return lp(voice(0.3, [(0, f), (0.25, f * 1.3), (1, f * 0.75)], [(900, 200, 1), (1900, 260, 0.5), (3000, 300, 0.12)], rough=0.55, breath=0.35, seed=50 + i), 4000)


def roar(_):
    y = voice(1.3, [(0, 74), (0.25, 104), (1, 56)], [(420, 110, 1), (880, 150, 0.55), (2100, 300, 0.12)], rough=0.8, breath=0.45, env=bell(1.3, 0.22, 1.0), seed=60)
    return lp(mix((y, 0.8), (rec(DID + 'Didgeridoo1_BarkDown2*', 0.72, 1.3) * bell(1.3, 0.2), 0.6), (drop(80, 42, 1.0, 0.35), 0.4)), 3400)


def roar_dragon(_):
    y = voice(2.5, [(0, 58), (0.18, 92), (0.5, 84), (1, 40)], [(340, 100, 1), (760, 140, 0.6), (1700, 260, 0.2), (2900, 400, 0.05)], rough=0.9, breath=0.6, env=bell(2.5, 0.2, 0.9), seed=70)
    return lp(mix((y, 0.85), (rec(DID + 'Didgeridoo1_BarkDown2*', 0.5, 2.4) * bell(2.4, 0.2), 0.7), (air(2.3, [(0, 500), (0.3, 1300), (1, 400)], 0.7, 4) * bell(2.3, 0.3), 0.35, 0.1), (drop(70, 34, 2.0, 0.7), 0.45)), 3600)


def howl(_):
    y = voice(1.7, [(0, 230), (0.22, 415), (0.6, 440), (1, 330)], [(430, 90, 1), (860, 110, 0.35), (1500, 200, 0.05)], breath=0.12, env=np.clip(t_(1.7) / 0.16, 0, 1) * np.clip((1.7 - t_(1.7)) / 0.7, 0, 1) ** 1.4, seed=80, tilt=1.5, vib=0.006)
    return lp(y, 2600)


def growl(_):
    return lp(voice(0.7, [(0, 82), (0.4, 96), (1, 70)], [(450, 110, 1), (1000, 150, 0.5)], rough=0.9, breath=0.3, env=bell(0.7, 0.35, 1.0), seed=85), 2400)


def shout(_):
    # Боевой клич: трое мужчин разом
    return lp(mix(*[(voice(0.75, [(0, f), (0.25, f * 1.25), (1, f * 0.9)], [(700, 120, 1), (1150, 140, 0.55), (2500, 260, 0.12)], rough=0.15, breath=0.12, env=bell(0.75, 0.25, 1.0), seed=int(f)), 0.45, d) for f, d in [(165, 0), (139, 0.02), (196, 0.035)]]), 3400)


def ugh(i):
    f = [150, 132][i % 2]
    return lp(voice(0.2, [(0, f), (0.2, f * 1.1), (1, f * 0.75)], [(560, 110, 1), (1050, 130, 0.45)], rough=0.12, breath=0.2, env=bell(0.2, 0.2, 1.2), seed=90 + i), 2200)


def hurt(i):
    # Герою больно: глухой толчок в грудь и короткий выдох
    return mix((lp(rec(MS + 'Bass Drum 1/BDrumNew_hit_v2*', 1.35, 0.32, i), 380), 1.0), (lp(rec(FD + 'HDrumL_HitMuted_v3*', 0.9, 0.2, i), 900), 0.55), (ugh(i), 0.28, 0.015))


# ------------------------------------------------------------------ стихии

def boom_small(i):
    return mix((lp(rec(MS + 'Bass Drum 1/BDrumNew_hit_v5*', 1.12 + 0.08 * i, 0.55, i), 420) * dec(0.55, 0.16), 1.0), (lp(air(0.6, [(0, 1300), (0.15, 620), (1, 170)], 0.9, i), 2600) * dec(0.6, 0.14, 0.004), 0.95), (crackle(0.6, 40, 700, 4200, i) * dec(0.6, 0.25), 0.22, 0.04))


def boom_big(i):
    return mix((lp(rec(MS + 'Bass Drum 1/BDrumNew_hit_v7*', 0.86, 1.1, i), 340) * dec(1.1, 0.35), 1.1), (lp(air(1.4, [(0, 1200), (0.1, 480), (1, 90)], 0.9, 20 + i), 2200) * dec(1.4, 0.33, 0.006), 1.0), (rubble(0), 0.35, 0.16), (crackle(1.0, 40, 600, 3800, 30 + i) * dec(1.0, 0.4), 0.2, 0.08))


def rubble(i):
    y = []
    for k, t in enumerate(np.sort(R.uniform(0, 0.55, 13))):
        y.append((lp(rec(IS + 'Woodblock/wood_click_pp*', R.uniform(0.28, 0.55), 0.09, k), 1900), R.uniform(0.2, 0.7) * (1 - t), t))
    return mix(*y, (lp(rec(M1 + 'brick_scrape2*', 0.8 + 0.1 * i, 0.6), 1800) * bell(0.6, 0.15), 0.35))


def ignite(i):
    return mix((lp(air(0.6, [(0, 260), (0.3, 1200), (1, 350)], 0.8, i), 3000) * bell(0.6, 0.28, 1.3), 1.0), (crackle(0.6, 50, 900, 4500, 60 + i) * bell(0.6, 0.4), 0.25))


def frost(i):
    g = lp(rec(M1 + 'glass_break%d.wav' % (6 + i), 0.72, 0.5), 5200) * dec(0.5, 0.12, 0.006)
    return mix((sparkle(0.45, 16, 1200, 3300, 110 + i, 0.13, -1), 0.5), (g, 0.2), (air(0.5, [(0, 3200), (1, 1300)], 0.5, i) * dec(0.5, 0.13, 0.01), 0.35), (drop(150, 70, 0.3, 0.09), 0.5))


def shatter(i):
    return mix((lp(rec(M1 + 'glass_break%d.wav' % (4 + i), 0.66, 0.6), 5600) * dec(0.6, 0.16, 0.003), 0.42), (sparkle(0.35, 12, 1300, 3800, 130 + i, 0.1), 0.5), (drop(190, 70, 0.3, 0.08), 0.8))


def zap(i):
    rnd = np.random.default_rng(140 + i)
    n = int(0.42 * SR)
    gate = np.interp(np.arange(n), np.arange(0, n, 420), (rnd.uniform(0, 1, len(np.arange(0, n, 420))) > 0.45) * rnd.uniform(0.4, 1, len(np.arange(0, n, 420))))
    y = lp(air(0.42, [(0, 3000), (0.4, 1900), (1, 1000)], 0.6, i), 5000) * gate * dec(0.42, 0.13)
    return mix((y, 0.8), (drop(240, 60, 0.4, 0.1), 0.6), (lp(rec(IS + 'Slapstick/slapstick_quiet*', 0.7, 0.12, i), 3500), 0.22))


def thunder(_):
    rnd = np.random.default_rng(150)
    n = int(1.9 * SR)
    am = np.interp(np.arange(n), np.linspace(0, n, 26), rnd.uniform(0.3, 1, 26)) * dec(1.9, 0.6, 0.01)
    return mix((lp(rnd.normal(0, 1, n), 210, n=3) * am * 1.3, 1.0), (lp(rec(MS + 'Bass Drum 1/BDrumNew_hit_v7*', 0.7, 1.2, 1), 260), 0.7), (lp(air(0.5, [(0, 1600), (1, 300)], 0.8, 3), 2600) * dec(0.5, 0.09), 0.5))


def dark(i):
    # Тень: воздух втягивается внутрь
    return mix((air(0.55, [(0, 280), (0.75, 900 + 150 * i), (1, 300)], 0.6, i) * bell(0.55, 0.75, 1.8), 1.0), (lp(rev(rec(IS + 'Gong 1/gong_p*', 1.6, 0.5)), 1500) * bell(0.5, 0.85), 0.45), (drop(130, 62, 0.35, 0.1), 0.6, 0.38))


def gust(i):
    return air(0.8, [(0, 300), (0.4, 850 + 150 * i), (0.7, 650), (1, 260)], 0.6, 7 + i) * bell(0.8, 0.4, 1.3)


def dash(i):
    return mix((air(0.32, [(0, 350), (0.35, 1300 + 150 * i), (1, 420)], 0.6, i) * bell(0.32, 0.3, 1.4), 1.0), (lp(rec(FD + 'HDrumL_HitMuted_v2*', 0.95, 0.2, i), 500), 0.45))


def holy(_):
    return mix((chorus([62, 66, 69, 74], 1.5, 0.12, 0.9, 5), 0.8), (sparkle(0.5, 9, 1100, 2900, 160, 0.25, 1), 0.35), (drop(147, 147, 1.0, 0.3), 0.3))


def quake(i):
    n = int(1.0 * SR)
    r = lp(np.random.default_rng(170 + i).normal(0, 1, n), 160, n=3) * dec(1.0, 0.3, 0.004) * 1.5
    return mix((r, 0.9), (lp(rec(MS + 'Bass Drum 1/BDrumNew_hit_v5*', 0.8, 0.8, i), 320), 1.0), (rubble(i), 0.42, 0.05))


def wood_crack(i):
    return mix((lp(rec(IS + 'Slapstick/slapstick_quiet*', 0.52 + 0.06 * i, 0.16, i), 2800), 0.55), (rec(IS + 'Slit Drum/LogDrumLo_MedM_v2*', 0.9 + 0.1 * i, 0.3) * dec(0.3, 0.08), 0.8), (lp(rec(WOO + 'guiro_long.wav', 0.5, 0.35), 1700) * bell(0.35, 0.2), 0.25, 0.03))


def creak(i):
    return lp(mix((rec(WOO + 'guiro_superlong.wav', 0.42 + 0.08 * i, 0.7) * bell(0.7, 0.4), 0.7), (voice(0.6, [(0, 90), (0.5, 120 + 20 * i), (1, 84)], [(620, 90, 1), (1250, 120, 0.4)], rough=0.9, breath=0.0, env=bell(0.6, 0.4), seed=180 + i), 0.18)), 2300)


def web(i):
    t = t_(0.3)
    f = 340 + 240 * np.sin(2 * np.pi * 3.0 * t) * np.exp(-t / 0.1)
    return mix((np.sin(2 * np.pi * np.cumsum(f) / SR) * dec(0.3, 0.08) * 0.4, 0.5), (air(0.24, [(0, 1700), (0.4, 900), (1, 500)], 0.6, i) * bell(0.24, 0.25), 0.8))


def bubble(i):
    t = t_(0.09)
    f = (260 + 90 * i) * 2 ** (t / 0.09 * 1.1)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * bell(0.09, 0.3, 1.2) * 0.4


def rattle(_):
    y = [(lp(rec(IS + 'Claves/Claves%d_Hit_v1*' % (1 + k % 2), R.uniform(0.36, 0.7), 0.1), 2600), R.uniform(0.25, 0.8), t) for k, t in enumerate(np.cumsum(R.uniform(0.028, 0.075, 11)))]
    return mix(*y)


def ghost(i):
    return lp(mix(*[(voice(0.9, [(0, f), (0.5, f * 1.08), (1, f * 0.86)], [(400, 90, 1), (820, 110, 0.35)], breath=0.7, env=bell(0.9, 0.45, 1.3), seed=190 + int(f) + i, tilt=1.6), 0.5, d) for f, d in [(233 + 30 * i, 0), (311 + 30 * i, 0.09)]]), 2200)


def rise(_):
    return mix((air(0.9, [(0, 300), (1, 2600)], 0.5, 8) * np.linspace(0, 1, int(0.9 * SR)) ** 1.6 * np.clip((0.9 - t_(0.9)) / 0.12, 0, 1), 0.55), (sparkle(0.9, 18, 700, 3600, 210, 0.16, 1), 0.45))


def fall(_):
    return mix((air(0.8, [(0, 1700), (1, 260)], 0.5, 9) * dec(0.8, 0.28, 0.02), 0.5), (sparkle(0.7, 11, 500, 2300, 215, 0.16, -1), 0.4))


def beam(_):
    # Луч: гудит и чуть переливается
    y = ring([294, 440, 587, 881], [9] * 4, [1, 0.6, 0.45, 0.2], 1.0, 4)
    return mix((y * bell(1.0, 0.2, 1.0) * (0.8 + 0.2 * np.sin(2 * np.pi * 9 * t_(1.0))), 0.5), (air(1.0, [(0, 900), (0.2, 1900), (1, 900)], 0.5, 12) * bell(1.0, 0.2, 1.1), 0.4))


def turret(_):
    return mix((lp(rec(IS + 'Ratchet/*', 0.7, 0.3), 3200) * bell(0.3, 0.5), 0.22), (lp(rec(IS + 'Cajon/Cajon_hit1_mp*', 0.9, 0.2), 1200), 0.7, 0.26), (steel(1, 0.35), 0.5, 0.27))


def poof(i):
    # Моб исчез: лёгкое облачко, а не хлопок
    return mix((lp(air(0.3, [(0, 850), (0.3, 520), (1, 260)], 0.7, i), 1800) * dec(0.3, 0.08, 0.008), 0.9), (drop(230 - 20 * i, 85, 0.2, 0.06), 0.45))


# ------------------------------------------------------------------ алхимик: вода, стекло, пар

def blub(f0, sec, up=1.3, a=0.4):
    """Пузырь: тон взлетает и тут же гаснет."""
    t = t_(sec)
    return np.sin(2 * np.pi * np.cumsum(f0 * 2 ** ((t / sec) ** 1.6 * up)) / SR) * bell(sec, 0.22, 1.2) * a


def potion_hit(i):
    # Алхимик: упругий ком густой жидкости — «блюм», за ним два пузырька и тёплая нота стеклянной палочки
    f = [523, 587, 659, 784][i % 4]
    y = [(lp(rec(MS + 'Conga/Tumba_HitN_v2*', 1.0 + 0.06 * i, 0.24, i), 850) * dec(0.24, 0.07), 0.75), (blub(190 + 16 * i, 0.13, 1.2), 0.9, 0.004),
         (blub(330 + 40 * i, 0.075, 1.0), 0.5, 0.085), (blub(450 + 50 * i, 0.06, 0.9), 0.34, 0.14 + 0.01 * i),
         (lp(air(0.16, [(0, 1700), (0.4, 900), (1, 500)], 0.7, 300 + i), 2600) * dec(0.16, 0.045, 0.004), 0.42),
         (ring([f, f * 2.01, f * 3.9], [0.13, 0.06, 0.02], [1, 0.2, 0.06], 0.4, i) * np.clip(t_(0.4) / 0.006, 0, 1), 0.3, 0.018)]
    return mix(*y)


def splash(i):
    # Плеск: вода рассыпается каплями
    rnd = np.random.default_rng(310 + i)
    y = [(lp(air(0.34, [(0, 2100), (0.25, 1300), (1, 600)], 0.8, 312 + i), 3400) * dec(0.34, 0.09, 0.012), 0.75), (drop(230, 100, 0.2, 0.06), 0.45)]
    for k in range(9):
        y.append((blub(rnd.uniform(420, 1100), rnd.uniform(0.035, 0.07), rnd.uniform(0.5, 1.1)), rnd.uniform(0.16, 0.5) * (1 - 0.06 * k), 0.05 + 0.03 * k + rnd.uniform(0, 0.02)))
    return mix(*y)


def flask_pop(i):
    # Склянка лопнула: тонкое стекло без острого верха и глухой хлопок пробки
    return mix((lp(rec(M1 + 'glass_break*', 0.8 + 0.1 * i, 0.4, i), 5200) * dec(0.4, 0.085), 0.36), (sparkle(0.24, 8, 1500, 3600, 320 + i, 0.07, -1), 0.34, 0.012), (lp(rec(MS + 'Bongos/BongoL_HitMuted2_v1*', 0.8 + 0.06 * i, 0.16, i), 1100), 0.6))


def boil(_):
    # Кипит: пузыри всё чаще и чуть выше, сквозь них шипит пар
    rnd = np.random.default_rng(330)
    y = [(lp(air(1.0, [(0, 900), (0.5, 1500), (1, 1000)], 0.7, 331), 3000) * bell(1.0, 0.4, 1.3), 0.34)]
    for k in range(20):
        c = (k / 20) ** 0.8
        y.append((blub(rnd.uniform(200, 380) * (1 + 0.5 * c), rnd.uniform(0.05, 0.1), rnd.uniform(0.8, 1.3)), rnd.uniform(0.25, 0.6) * np.sin(np.pi * (0.15 + 0.8 * c)), 0.9 * c + rnd.uniform(0, 0.03)))
    return mix(*y)


def heal_wave(i):
    # Целебная волна: поющий край бокала, под ним тёплая терция, сверху капли света
    g = rec('Idiophones/Friction Idiophones/Wine Glasses/Sustains/Fast/glass%d*' % (1 + 2 * i), 1.0, 1.1, 0, -40)
    b = [262, 311][i % 2]
    return mix((lp(g, 3400) * bell(1.1, 0.22, 1.2), 0.45), (ring([b, b * 1.5, b * 2], [0.5, 0.42, 0.3], [1, 0.6, 0.4], 1.2, i) * np.clip(t_(1.2) / 0.05, 0, 1), 0.42), (sparkle(0.55, 11, 900, 2900, 340 + i, 0.14, 1), 0.38, 0.05), (lp(air(0.6, [(0, 500), (0.4, 1200), (1, 700)], 0.7, 342 + i), 2400) * bell(0.6, 0.3), 0.3))


# ------------------------------------------------------------------ интерфейс, лавка, поселение

def click(i):
    return mix((lp(rec(IS + 'Woodblock/wood_click_pp*', 0.9 + 0.08 * i, 0.1, i), 3400), 0.5), (ring([880 + 70 * i, 1760], [0.03, 0.015], [1, 0.25], 0.12), 0.3))


def coin(i):
    # Монетки: тёплый звон, без писка
    f = [1480, 1661, 1865, 1319][i % 4]
    a = ring([f, f * 1.51, f * 2.34], [0.12, 0.07, 0.03], [1, 0.5, 0.18], 0.4, i)
    b = ring([f * 1.26, f * 1.9], [0.16, 0.06], [1, 0.35], 0.45, i + 5)
    return lp(mix((a, 0.55), (b, 0.7, 0.055), (lp(rec(IS + 'Triangles/Triangle3_HitFM_v1*', 0.7, 0.12, i), 5000), 0.1)), 6500)


def purse(_):
    y = [(coin(k), R.uniform(0.35, 0.7), t) for k, t in enumerate([0.0, 0.05, 0.11, 0.16, 0.25])]
    return mix(*y, (lp(rec(IS + 'Shaker, Small/Mid_ShakerLowFaster_Down*', 0.7, 0.2), 3000), 0.3))


def coins(i):
    # Осыпь монет: горсть, что раскатывается и стихает
    rnd = np.random.default_rng(90 + i)
    y = [(lp(rec(IS + 'Shaker, Small/Mid_ShakerLowFaster_Down*', 0.6 + 0.08 * i, 0.3), 2800), 0.3)]
    for k in range(26):
        t = 0.72 * (k / 26) ** 1.35 + rnd.uniform(0, 0.02)
        f = 1046 * 2 ** (rnd.choice([0, 2, 4, 7, 9, 12, 14]) / 12)
        a = (0.85 - 0.6 * k / 26) * rnd.uniform(0.35, 0.75)
        y.append((lp(ring([f, f * 1.51, f * 2.34], [0.1, 0.05, 0.025], [1, 0.45, 0.14], 0.3, 40 * i + k), 5600), a * 0.4, t))
    return mix(*y)


def iron(_):
    # Пудовая гиря: глухой чугун и долгий низкий звон
    return mix((lp(rec(IS + 'Anvil/Anvil_Hit2_v1*', 0.34, 0.9), 2300) * dec(0.9, 0.24), 0.5), (ring([147, 221, 352, 523], [0.42, 0.3, 0.16, 0.08], [1, 0.55, 0.3, 0.12], 0.9, 3), 0.42), (lp(rec(FD + 'HDrumL_Hit_v2*', 0.7, 0.5), 500) * dec(0.5, 0.16), 1.0), (drop(120, 46, 0.4, 0.12), 0.7))


def firework(i):
    # Хлопушка: тёплый хлопок и тающая искристая россыпь
    return mix((lp(rec(MS + 'Bongos/BongoL_HitMuted2_v1*', 0.62 + 0.08 * i, 0.2, i), 1100), 0.8), (lp(air(0.2, [(0, 1100), (0.3, 600), (1, 260)], 0.7, i), 1900) * dec(0.2, 0.045), 0.8), (crackle(0.55, 70, 1200, 3600, 20 + i) * dec(0.55, 0.2), 0.22, 0.05), (sparkle(0.5, 9, 1100, 2800, 60 + i, 0.09), 0.3, 0.04))


def card(i):
    return mix((air(0.09, [(0, 1500), (0.6, 3200), (1, 2200)], 0.5, i) * bell(0.09, 0.6), 0.7), (lp(rec(IS + 'Woodblock/wood_click_pp*', 0.6, 0.06, i), 1800), 0.25, 0.07))


def equip(_):
    return mix((lp(rec(FD + 'HDrumS_Hand_v1*', 0.7, 0.25), 1700), 0.5), (steel(0, 0.4), 0.5, 0.09), (lp(rec(M1 + 'chain_grind*', 0.8, 0.25), 4200), 0.14, 0.05))


def build(_):
    y = []
    for t in (0.0, 0.19, 0.38):
        y += [(lp(rec(IS + 'Slit Drum/LogDrumHi_MedM_v2*', 1.25, 0.2), 1800) * dec(0.2, 0.06), 0.7, t), (lp(rec(IS + 'Woodblock/wood_click_pp*', 0.6, 0.1), 2600), 0.35, t)]
    return mix(*y, (steel(2, 0.5), 0.3, 0.38))


def gate_open(_):
    return mix((creak(1), 0.7), (lp(rec(M1 + 'chain_loop*', 0.7, 0.8), 3000) * bell(0.8, 0.5), 0.2, 0.05), (lp(rec(IS + 'Cajon/Cajon_hit1_mp*', 0.7, 0.25), 700), 0.5, 0.62))


def gate_shut(_):
    return mix((creak(0), 0.35), (lp(rec(MS + 'Bass Drum 1/BDrumNew_hit_v5*', 1.0, 0.6), 360), 0.9, 0.3), (wood_crack(0), 0.4, 0.3))


def grate(_):
    return mix((lp(rec(M1 + 'chaingrindLoop*', 0.8, 0.9), 2600) * bell(0.9, 0.5), 0.5), (steel(1, 0.4), 0.3, 0.75))


def bell_soft(_):
    return lp(rec(IS + 'Hand Bells, Nepalese/HB_1*', 0.5, 2.4), 3200) * dec(2.4, 0.8)


def no(_):
    return mix((drop(233, 220, 0.16, 0.07), 0.6), (drop(196, 185, 0.22, 0.09), 0.7, 0.11), (lp(rec(IS + 'Woodblock/wood_click_pp*', 0.5, 0.08), 1300), 0.3, 0.11))


def down(_):
    # Герой пал
    return mix((lp(rec(MS + 'Bass Drum 1/BDrumNew_hit_v5*', 0.75, 1.1), 260), 1.0), (lp(rec(FD + 'HDrumL_Hit_v3*', 0.7, 0.8), 600), 0.6, 0.02), (air(0.9, [(0, 900), (1, 180)], 0.6, 13) * dec(0.9, 0.3, 0.05), 0.35))


# ------------------------------------------------------------------ природа: петли и редкие голоса

def looped(x, start, want, xf):
    """Петля из шума: конец плавно переходит в то, что звучало перед началом."""
    k = int(xf * SR)
    a = max(int(start * SR), k)
    b = min(a + int(want * SR), len(x) - 1)
    y = x[: b].copy()
    g = np.linspace(0, np.pi / 2, k)
    y[b - k: b] = y[b - k: b] * np.cos(g) + x[a - k: a] * np.sin(g)
    y = y[a - k:]
    return np.concatenate([y, x[a: a + int(0.02 * SR)]]), k / SR, (k + b - a) / SR


def sea(_):
    x = load(find(BASE, 'Membranophones/Other Membranophones/Ocean Drum/OceanDrum_Sus_3*')[0])[int(2 * SR): int(20 * SR)]
    return looped(lp(hp(x, 90), 2600), 1.2, 6.5, 0.8)


def wind(_):
    x = air(9.0, [(0, 330), (0.2, 520), (0.4, 380), (0.6, 600), (0.8, 400), (1, 480)], 0.5, 31)
    return looped(lp(x, 1500), 1.0, 5.5, 0.8)


def embers(_):
    x = mix((lp(air(7.0, [(0, 260), (0.5, 340), (1, 280)], 0.7, 33), 900), 0.35), (crackle(7.0, 16, 700, 5000, 34), 0.75))
    return looped(x, 0.6, 5.0, 0.4)


def lava(_):
    rnd = np.random.default_rng(35)
    n = int(8 * SR)
    x = lp(rnd.normal(0, 1, n), 130, n=3) * (0.7 + 0.3 * np.interp(np.arange(n), np.linspace(0, n, 30), rnd.uniform(-1, 1, 30))) * 1.6
    y = [(x, 0.8)]
    for t in rnd.uniform(0.2, 7.4, 13):
        f = rnd.uniform(60, 130)
        z = t_(0.2)
        y.append((np.sin(2 * np.pi * np.cumsum(f * 2 ** (z * 4)) / SR) * bell(0.2, 0.3) * 0.5, rnd.uniform(0.2, 0.7), t))
    return looped(mix(*y), 0.8, 5.6, 0.8)


def crowd(_):
    # Гул трибун: много далёких голосов, слов не разобрать
    rnd = np.random.default_rng(37)
    y = np.zeros(int(6.5 * SR))
    for k in range(46):
        s = rnd.uniform(0.35, 0.9)
        f = rnd.choice([rnd.uniform(105, 165), rnd.uniform(190, 270)])
        z = voice(s, [(0, f), (0.4, f * rnd.uniform(0.95, 1.2)), (1, f * 0.9)], [(rnd.uniform(400, 750), 110, 1), (rnd.uniform(900, 1700), 160, 0.45)], breath=0.3, env=bell(s, 0.4, 1.2), seed=300 + k)
        i = rnd.integers(0, len(y) - len(z))
        y[i: i + len(z)] += z * rnd.uniform(0.3, 1)
    return looped(lp(y, 1300) + 0.35 * lp(air(6.5, [(0, 500), (1, 520)], 0.8, 38), 1200), 0.7, 4.4, 0.8)


def bird(i):
    y = []
    for k in range([3, 4, 2][i % 3]):
        s = 0.09 + 0.02 * (i % 3)
        t = t_(s)
        f = [2700, 3300, 2300][i % 3] * (1 + 0.16 * np.sin(np.pi * t / s * (1 + i % 2)) - 0.03 * k)
        y.append((np.sin(2 * np.pi * np.cumsum(f) / SR) * bell(s, 0.4, 1.5) * 0.3, 0.9 - 0.15 * k, 0.15 * k))
    return mix(*y)


def drip(i):
    t = t_(0.16)
    f = (820 + 260 * i) * (1 + 0.5 * np.exp(-t / 0.012))
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * dec(0.16, 0.035) * 0.4


def cheer(_):
    rnd = np.random.default_rng(39)
    y = np.zeros(int(2.0 * SR))
    for k in range(30):
        s = rnd.uniform(0.6, 1.2)
        f = rnd.choice([rnd.uniform(150, 230), rnd.uniform(260, 360)])
        z = voice(s, [(0, f * 0.85), (0.3, f * 1.15), (1, f)], [(750, 140, 1), (1200, 160, 0.6), (2500, 260, 0.1)], breath=0.4, env=bell(s, 0.3, 1.0), seed=400 + k)
        i = int(rnd.uniform(0, 0.75) * SR)
        y[i: i + len(z)] += z[: len(y) - i] * rnd.uniform(0.3, 1)
    return lp(y, 2600) + 0.5 * lp(air(2.0, [(0, 700), (0.4, 1100), (1, 700)], 0.8, 40), 2400) * bell(2.0, 0.35)


# имя: (функция, сколько разных, громкость дБ по самому громкому куску). Чем чаще звучит, тем тише и разнообразнее.
SOUNDS = {
    'warblade': (war_blade, 4, -15), 'warblunt': (war_blunt, 3, -15), 'warpierce': (war_pierce, 3, -15),
    'magehit': (mage_hit, 4, -16), 'archerhit': (archer_hit, 4, -15), 'ravenhit': (raven_hit, 4, -16), 'spirithit': (summon_hit, 4, -16),
    'wolfclaw': (wolf_claw, 4, -15), 'wolffist': (wolf_fist, 3, -15), 'dwarfhit': (dwarf_hit, 4, -15), 'pursehit': (purse_hit, 4, -15), 'belly': (belly_bump, 2, -16), 'shadowhit': (shadow_hit, 4, -15), 'strings': (strings, 2, -18), 'tick': (tick, 2, -20), 'catcry': (cat_cry, 2, -17), 'steel': (soft_steel, 3, -21),
    'swing': (swing, 3, -22), 'swingbig': (swing_big, 3, -21), 'swinglight': (swing_light, 3, -23),
    'bow': (bow, 3, -20), 'crossbow': (crossbow, 3, -20), 'gun': (gun, 3, -18), 'gunbig': (gun_big, 2, -17), 'bolt': (bolt, 3, -21), 'spirit': (spirit, 3, -21),
    'flesh': (on_flesh, 2, -20), 'bone': (on_bone, 2, -21), 'slime': (on_slime, 2, -20), 'metal': (on_metal, 3, -22), 'wood': (on_wood, 2, -20), 'fire': (on_fire, 2, -22),
    'crit': (crit, 3, -16),
    'goblin': (v_goblin, 3, -21), 'orc': (v_orc, 3, -20), 'beast': (v_beast, 2, -20), 'spider': (v_spider, 2, -23), 'bones': (v_bones, 2, -22),
    'slimev': (v_slime, 2, -21), 'drake': (v_drake, 2, -21), 'roar': (roar, 1, -15), 'dragon': (roar_dragon, 1, -13), 'howl': (howl, 1, -18),
    'growl': (growl, 1, -19), 'shout': (shout, 1, -17), 'hurt': (hurt, 2, -16),
    'boom': (boom_small, 2, -14), 'boombig': (boom_big, 1, -12), 'rubble': (rubble, 1, -19), 'ignite': (ignite, 2, -17), 'frost': (frost, 2, -17), 'shatter': (shatter, 2, -16),
    'zap': (zap, 2, -17), 'thunder': (thunder, 1, -14), 'dark': (dark, 2, -17), 'gust': (gust, 2, -20), 'dash': (dash, 2, -19), 'holy': (holy, 1, -17),
    'quake': (quake, 2, -14), 'crack': (wood_crack, 2, -17), 'creak': (creak, 2, -21), 'web': (web, 2, -19), 'bubble': (bubble, 3, -22), 'rattle': (rattle, 1, -20),
    'ghost': (ghost, 2, -19), 'rise': (rise, 1, -19), 'fall': (fall, 1, -20), 'beam': (beam, 1, -18), 'turret': (turret, 1, -18), 'poof': (poof, 3, -21),
    'click': (click, 2, -23), 'coin': (coin, 4, -22), 'purse': (purse, 1, -19), 'coins': (coins, 2, -20), 'iron': (iron, 1, -14), 'firework': (firework, 3, -20), 'card': (card, 2, -22), 'equip': (equip, 1, -19), 'build': (build, 1, -18),
    'gateopen': (gate_open, 1, -19), 'gateshut': (gate_shut, 1, -17), 'grate': (grate, 1, -20), 'bell': (bell_soft, 1, -20), 'no': (no, 1, -20), 'down': (down, 1, -15),
    'sea': (sea, 1, -22), 'wind': (wind, 1, -24), 'embers': (embers, 1, -24), 'lava': (lava, 1, -20), 'crowd': (crowd, 1, -22),
    'bird': (bird, 3, -26), 'drip': (drip, 2, -25), 'cheer': (cheer, 1, -18),
    'potionhit': (potion_hit, 4, -15), 'splash': (splash, 2, -19), 'flask': (flask_pop, 2, -19), 'boil': (boil, 1, -21), 'healwave': (heal_wave, 2, -18),
}


def loudness(x, sr):
    """Громкость самого громкого куска в 60 мс на слух: низ и самый верх весят меньше середины."""
    y = shelf(hp(x, 110, sr, 1), 1500, 3, sr)
    n = int(0.06 * sr)
    return 10 * np.log10((mean_sq(y, n).max() if len(y) > n else np.mean(y * y)) + 1e-12)


DEEP = {'boom', 'boombig', 'quake', 'thunder', 'down', 'dragon', 'gateshut'}


def warm(y, most):
    """Самый низ телефон не сыграет: переводим часть его в обертоны (их слышно везде), а сам низ слегка убавляем."""
    p = np.abs(np.fft.rfft(y)) ** 2
    f = np.fft.rfftfreq(len(y), 1 / SR)
    lowp = p[f < 150].sum() / p.sum()
    if 10 * np.log10(lowp + 1e-9) < most:
        return y
    b = lp(y, 190)
    b /= np.abs(b).max() + 1e-9
    over = lp(hp(np.tanh(b * 2.6), 190), 900) * np.abs(y).max()
    for db in range(0, 13):
        z = shelf(y, 190, -db, high=False) + over * 0.5
        p = np.abs(np.fft.rfft(z)) ** 2
        if 10 * np.log10(p[f < 150].sum() / p.sum()) <= most:
            break
    return z


def make(name):
    fn, n, db = SOUNDS[name]
    out = []
    for i in range(n):
        z = fn(i)
        y, a, b = z if isinstance(z, tuple) else (z, None, None)
        if a is None:
            y = warm(hp(y, 40), -2.4 if name in DEEP else -4.2)
            y = fade_out(fade_in(y, SR, 0.001), SR, min(0.06, len(y) / SR * 0.2))
            # Хвост тише −52 дБ не храним
            e = np.nonzero(mean_sq(y, 400, True) > mean_sq(y, 400).max() * 10 ** -5.2)[0]
            y = y[: e[-1] + 300] if len(e) else y
        y = signal.resample_poly(y, 320, 441)
        y = y * 10 ** ((db - loudness(y, RATE)) / 20)
        pk = np.abs(y).max()
        if pk > 0.9:
            y = np.tanh(y / 0.9) * 0.9 if pk < 1.6 else np.tanh(y / pk * 1.7) * 0.9
        out.append((y, a, b))
    return name, out


if __name__ == '__main__':
    if not BASE:
        sys.exit(__doc__)
    from multiprocessing import Pool
    with Pool(4) as p:
        done = dict(p.imap_unordered(make, SOUNDS))
    buf = [np.zeros(int(HEAD * RATE))]
    c = int(CLICK * RATE)
    buf[0][c - 6: c + 7] = 0.85 * (1 - np.abs(np.arange(-6, 7)) / 7)
    pos = len(buf[0])
    lines = ['// Собрано tools/sound/build_sfx.py — руками не править.\n', '/** Где лежит звук в дорожке: o — начало, d — длина, a..b — петля, с. */']
    lines.append('export type Clip = { o: number; d: number; a?: number; b?: number };')
    lines.append('export type Fx = ' + ' | '.join("'%s'" % k for k in SOUNDS) + ';')
    lines.append('export const FX: Record<Fx, Clip[]> = {')
    for k in SOUNDS:
        cs = []
        for y, a, b in done[k]:
            s = 'o: %.4f, d: %.4f' % (pos / RATE, len(y) / RATE)
            cs.append('{ ' + s + (', a: %.5f, b: %.5f' % (a, b) if a is not None else '') + ' }')
            buf += [y, np.zeros(int(GAP * RATE))]
            pos += len(y) + int(GAP * RATE)
        lines.append('  %s: [%s],' % (k, ', '.join(cs)))
    lines.append('};\n')
    x = np.concatenate(buf + [np.zeros(int(0.2 * RATE))])
    path = os.path.join(OUT, 'bank/fx.mp3')
    encode(x, path, RATE, 64)
    open(os.path.join(OUT, 'fxbank.ts'), 'w').write('\n'.join(lines))
    print('fx: %.0f с, %d звуков, %d КБ, в памяти %.1f МБ' % (len(x) / RATE, sum(len(v) for v in done.values()), os.path.getsize(path) // 1024, len(x) * 4 / 1e6))
    if '--wav' in sys.argv:
        # Для проверки: каждый звук отдельным файлом
        import soundfile as sf
        d = sys.argv[sys.argv.index('--wav') + 1]
        os.makedirs(d, exist_ok=True)
        for k, v in done.items():
            for i, (y, *_) in enumerate(v):
                sf.write(os.path.join(d, '%s%d.wav' % (k, i)), y, RATE)
