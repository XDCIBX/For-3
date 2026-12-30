"""Лист звуков: длительность, пик, скорость начала, яркость, доля «режущих» частот — и картинки. python3 sheet_sfx.py папка_wav [лист.png] [имена…]"""
import glob
import os
import re
import sys

import numpy as np
import soundfile as sf
from scipy import signal

d = sys.argv[1]
fs = sorted(glob.glob(d + '/*.wav'))
if len(sys.argv) > 3:
    fs = [f for f in fs if re.sub(r'\d+\.wav$', '', os.path.basename(f)) in sys.argv[3:]]
rows = []
for f in fs:
    x, sr = sf.read(f)
    e = np.sqrt(np.convolve(x * x, np.ones(64) / 64, 'same'))
    k = int(e.argmax())
    a = np.nonzero(e > e.max() * 0.2)[0][0]
    fr, p = signal.periodogram(x, sr)
    c = (fr * p).sum() / p.sum()
    sharp = 10 * np.log10(p[(fr > 2500) & (fr < 7000)].sum() / p.sum() + 1e-9)
    low = 10 * np.log10(p[fr < 150].sum() / p.sum() + 1e-9)
    rows.append((os.path.basename(f)[:-4], len(x) / sr, 20 * np.log10(np.abs(x).max()), (k - a) / sr * 1000, c, sharp, low, x, sr))
for r in rows:
    flag = ('  < режет' if r[5] > -4 and r[4] > 2400 else '') + ('  < нет середины (телефон не услышит)' if r[6] > -0.6 else '')
    print('%-12s %5.2f с  пик %5.1f  атака %4.0f мс  центр %5.0f  резкие %5.1f  низ %5.1f%s' % (*r[:7], flag))
if len(sys.argv) > 2:
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    n = len(rows)
    w = 8
    h = -(-n // w)
    fig, ax = plt.subplots(h * 2, w, figsize=(w * 2.4, h * 2.6), gridspec_kw=dict(height_ratios=[1, 2] * h))
    for a in ax.flat:
        a.axis('off')
    for i, r in enumerate(rows):
        x, sr = r[7][: int(1.2 * r[8])], r[8]
        a, b = ax[i // w * 2, i % w], ax[i // w * 2 + 1, i % w]
        a.plot(x, lw=0.4), a.set_ylim(-1, 1), a.set_title(r[0], fontsize=8, pad=1)
        f, t, s = signal.stft(np.pad(x, 600), sr, nperseg=512, noverlap=400)
        b.pcolormesh(t, f, 20 * np.log10(np.abs(s) + 1e-6), vmin=-85, vmax=-20, cmap='magma'), b.set_ylim(0, 8000)
    fig.tight_layout(pad=0.2), fig.savefig(sys.argv[2], dpi=62)
