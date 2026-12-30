"""Проверка нот: мелодия на сильных долях должна дружить с аккордом, голоса — не выходить из диапазона записей,
соседние голоса — не тереться малой секундой. python3 check_score.py score.json (его пишет tools/browser/sound.cjs … score)"""
import json
import re
import sys
from collections import defaultdict

N = ['до', 'до#', 'ре', 'ми-б', 'ми', 'фа', 'фа#', 'соль', 'соль#', 'ля', 'си-б', 'си']
name = lambda m: '%s%d' % (N[int(m) % 12], int(m) // 12 - 1)
bank = open('client/src/audio/bank.ts').read()
rng = {}
for k, body in re.findall(r"^  (\w+): \{ f: '\w+', z: \[(.*)\] \},$", bank, re.M):
    ms = [float(x) for x in re.findall(r'm: ([\d.]+)', body)]
    if ms and max(ms) > 1:
        rng[k] = (min(ms), max(ms))
LONG = {'violins', 'celli', 'violin', 'flute', 'oboe', 'clarinet', 'recorder', 'horn', 'trombone', 'trumpet', 'choir', 'tremlow', 'tremhi', 'bass'}
seen = set()
clash, out, rub = defaultdict(list), defaultdict(list), defaultdict(list)
for s in json.load(open(sys.argv[1])):
    ev = [e for e in s['ev'] if e.get('i')]
    def at(b):
        c = s['chords'][0]['c']
        for x in s['chords']:
            if x['b'] <= b + 0.05:
                c = x['c']
        return c
    for e in ev:
        lo, hi = rng.get(e['i'], (0, 127))
        if e['m'] < lo - 5 or e['m'] > hi + 6:
            out[(s['kind'], e['i'], e['m'])].append(s['name'])
    held = [e for e in ev if e['i'] in LONG and e['d'] >= 0.45]
    for e in held:
        b = round(e['b'] * 4) / 4
        c = at(b)
        # Чужой аккорду звук, который долго стоит на сильной доле
        if b % 1 < 0.01 and e['d'] >= 1.4 and int(e['m']) % 12 not in c['pcs'] and int(e['m']) % 12 != c['bass']:
            clash[(s['kind'], s['name'].split('/')[0], b, e['i'], name(e['m']), '-'.join(N[p] for p in c['pcs']))].append(s['name'])
    for x in held:
        for y in held:
            if y['m'] <= x['m']:
                continue
            ov = min(x['b'] + x['d'], y['b'] + y['d']) - max(x['b'], y['b'])
            d = y['m'] - x['m']
            if ov >= 0.8 and d in (1, 13):
                rub[(s['kind'], s['name'].split('/')[0], round(max(x['b'], y['b']), 1), x['i'] + ' ' + name(x['m']), y['i'] + ' ' + name(y['m']))].append(round(ov, 1))
print('ВНЕ ДИАПАЗОНА'); [print('  ', *k, len(v)) for k, v in sorted(out.items())]
print('ЧУЖОЙ АККОРДУ ДОЛГИЙ ЗВУК'); [print('  ', *k) for k in sorted(clash)]
print('ТРЕНИЕ (малая секунда/нона)'); [print('  ', *k, v[0]) for k, v in sorted(rub.items())]
