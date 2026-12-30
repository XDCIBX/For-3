"""Слух в цифрах: громкость (LUFS), пики, яркость, резкость, щелчки — и картинка звука. python3 analyze.py файл.f32 … [--png папка]"""
import os
import sys

import numpy as np
import pyloudnorm as pyln
from scipy import signal

SR = 44100


def read(p):
    return np.fromfile(p, '<f4').reshape(-1, 2).astype('float64')


def clicks(m):
    """Щелчки: мгновенные всплески самого верха, которых нет у соседей."""
    h = signal.sosfilt(signal.butter(4, 12000, 'hp', fs=SR, output='sos'), m)
    n = 64
    e = np.sqrt(np.mean(h[: len(h) // n * n].reshape(-1, n) ** 2, 1)) + 1e-9
    med = signal.medfilt(e, 41) + 2e-5
    return np.nonzero((e > med * 14) & (e > 4e-4))[0] * n / SR


def stats(x):
    m = x.mean(1)
    met = pyln.Meter(SR)
    lufs = met.integrated_loudness(x) if len(x) > SR * 0.5 else float('nan')
    f, t, s = signal.stft(m, SR, nperseg=2048, noverlap=1024)
    p = np.abs(s) ** 2
    w = p.sum(0)
    cen = (p * f[:, None]).sum(0) / (w + 1e-12)
    cen = np.average(cen, weights=w + 1e-15)
    tot = p.sum() + 1e-12
    band = lambda a, b: 10 * np.log10(p[(f >= a) & (f < b)].sum() / tot + 1e-9)
    pk = 20 * np.log10(np.abs(x).max() + 1e-9)
    side = 10 * np.log10(np.mean(((x[:, 0] - x[:, 1]) / 2) ** 2) / (np.mean(m * m) + 1e-12) + 1e-9)
    return dict(lufs=lufs, peak=pk, center=cen, low=band(20, 150), mid=band(150, 1200), upper=band(1200, 4000), harsh=band(4000, 9000), side=side, clicks=clicks(m))


def png(x, path, title=''):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    m = x.mean(1)
    fig, ax = plt.subplots(2, 1, figsize=(15, 6), sharex=True, gridspec_kw=dict(height_ratios=[1, 3]))
    met = pyln.Meter(SR, block_size=0.4)
    n = int(0.4 * SR)
    lv = [met.integrated_loudness(np.tile(x[i:i + n], (2, 1))) for i in range(0, len(x) - n, n // 2)]
    ax[0].plot(np.arange(len(lv)) * 0.2, np.clip(lv, -60, 0))
    ax[0].set_ylim(-50, -8), ax[0].grid(alpha=0.3), ax[0].set_title(title)
    f, t, s = signal.stft(m, SR, nperseg=4096, noverlap=3072)
    ax[1].pcolormesh(t, f[:900], 20 * np.log10(np.abs(s[:900]) + 1e-6), vmin=-95, vmax=-25, shading='auto', cmap='magma')
    ax[1].set_yscale('symlog', linthresh=300), ax[1].set_ylim(40, 9000)
    fig.tight_layout(), fig.savefig(path, dpi=60), plt.close(fig)


if __name__ == '__main__':
    a = sys.argv[1:]
    out = a[a.index('--png') + 1] if '--png' in a else None
    files = [f for f in a if f.endswith('.f32')]
    print('%-18s %6s %6s %6s %6s %6s %6s %6s %6s %s' % ('', 'LUFS', 'пик', 'центр', 'низ', 'сер.', 'верх', 'резк.', 'шир.', 'щелчки'))
    for f in files:
        x = read(f)
        s = stats(x)
        k = os.path.basename(f)[:-4]
        print('%-18s %6.1f %6.1f %6.0f %6.1f %6.1f %6.1f %6.1f %6.1f %d %s' % (k, s['lufs'], s['peak'], s['center'], s['low'], s['mid'], s['upper'], s['harsh'], s['side'], len(s['clicks']), ' '.join('%.2f' % c for c in s['clicks'][:8])))
        if out:
            os.makedirs(out, exist_ok=True)
            png(x, os.path.join(out, k + '.png'), k)
