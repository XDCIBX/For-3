"""Логотип «TRIOM» → client/src/ui/logo.svg (один файл на всё: меню, загрузка, иконка, Steam).

Буквы — контуры шрифта Rubik Black (лицензия OFL), сняты один раз fontTools: логотипу не нужен загруженный шрифт.
«O» — круглый щит из трёх частей: трое героев (меч воина, звезда мага, стрела лучника).
"""
import math, os

T = 'M95 280Q90 280 87 277Q84 274 84 269V86H18Q13 86 10 83Q7 80 7 75V11Q7 6 10 3Q13 0 18 0H252Q256 0 260 3Q263 6 263 11V75Q263 80 260 83Q256 86 252 86H186V269Q186 274 182 277Q179 280 175 280Z'
R = 'M33 280Q28 280 25 277Q22 274 22 269V11Q22 6 25 3Q28 0 33 0H151Q209 0 241 26Q274 52 274 97Q274 124 261 144Q249 164 230 176L280 267Q281 269 281 271Q281 275 278 277Q276 280 272 280H190Q182 280 178 276Q174 272 173 269L138 193H122V269Q122 274 119 277Q116 280 111 280ZM122 117H151Q160 117 165 111Q170 104 170 96Q170 88 165 81Q161 74 151 74H122Z'
I = 'M33 280Q28 280 25 277Q22 274 22 269V11Q22 6 25 3Q28 0 33 0H114Q119 0 122 3Q125 6 125 11V269Q125 274 122 277Q119 280 114 280Z'
M = 'M33 280Q28 280 25 277Q22 274 22 269V11Q22 6 25 3Q28 0 33 0H96Q104 0 108 4Q112 9 113 11L171 107L229 11Q230 9 234 4Q238 0 246 0H310Q314 0 317 3Q320 6 320 11V269Q320 274 317 277Q314 280 310 280H237Q233 280 230 277Q226 274 226 269V160L200 203Q198 206 195 209Q191 213 185 213H157Q151 213 148 209Q144 206 142 203L116 160V269Q116 274 113 277Q110 280 105 280Z'
POS = [(T, 0), (R, 262), (I, 550), (M, 1006)]
CX, CY, RAD = 846, 140, 150
INK = '#1a0f0a'


def pt(r, deg):
    a = math.radians(deg)
    return f'{r * math.sin(a):.1f} {-r * math.cos(a):.1f}'


def sector(r, a, b):
    return f'M0 0L{pt(r, a)}A{r} {r} 0 0 1 {pt(r, b)}Z'


def badge(deg, d, r=66, k=1.0):
    """Знак героя в своей трети щита, стоймя."""
    a = math.radians(deg)
    return f'<path transform="translate({r * math.sin(a):.1f} {-r * math.cos(a):.1f}) scale({k})" d="{d}"/>'


SWORD = 'M0-40L7-31V8H18V16H5V31H-5V16H-18V8H-7V-31Z'
ARROW = 'M0-38L15-15H5V17L15 25V37L0 28L-15 37V25L-5 17V-15H-15Z'
STAR = 'M' + 'L'.join(pt(34 if i % 2 == 0 else 13, i * 45) for i in range(8)) + 'Z'


def logo():
    letters = ''.join(f'<path transform="translate({x})" d="{d}"/>' for d, x in POS)
    studs = ''.join(f'<circle cx="{pt(134, 20 + i * 40).split()[0]}" cy="{pt(134, 20 + i * 40).split()[1]}" r="6"/>' for i in range(9))
    third = [('tm-r', -60, 60), ('tm-g', 60, 180), ('tm-v', 180, 300)]
    return f'''<svg class="tm" xmlns="http://www.w3.org/2000/svg" viewBox="-28 -44 1396 386" role="img" aria-label="Triom">
<defs>
<linearGradient id="tm-f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3a8"/><stop offset=".36" stop-color="#ffd034"/><stop offset=".7" stop-color="#ff921c"/><stop offset="1" stop-color="#d8431a"/></linearGradient>
<linearGradient id="tm-m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6c0"/><stop offset=".5" stop-color="#e8a52c"/><stop offset="1" stop-color="#8a4a12"/></linearGradient>
<radialGradient id="tm-r" gradientUnits="userSpaceOnUse" cx="0" cy="-60" r="130"><stop offset="0" stop-color="#ff7a5c"/><stop offset="1" stop-color="#b22a1c"/></radialGradient>
<radialGradient id="tm-g" gradientUnits="userSpaceOnUse" cx="52" cy="30" r="130"><stop offset="0" stop-color="#7fe07a"/><stop offset="1" stop-color="#23803a"/></radialGradient>
<radialGradient id="tm-v" gradientUnits="userSpaceOnUse" cx="-52" cy="30" r="130"><stop offset="0" stop-color="#b594ff"/><stop offset="1" stop-color="#5a2fc4"/></radialGradient>
<clipPath id="tm-c">{letters}</clipPath>
</defs>
<g transform="translate(0 14)" fill="{INK}" stroke="{INK}" stroke-width="46" stroke-linejoin="round" opacity=".42">{letters}<circle cx="{CX}" cy="{CY}" r="{RAD}"/></g>
<g fill="{INK}" stroke="{INK}" stroke-width="42" stroke-linejoin="round">{letters}<circle cx="{CX}" cy="{CY}" r="{RAD}"/></g>
<path d="M372 62H440V130H372Z" fill="{INK}"/>
<g fill="url(#tm-f)">{letters}</g>
<g clip-path="url(#tm-c)"><path d="M-20-20H1360V74Q1030 118 690 96T-20 126Z" fill="#fff" opacity=".3"/></g>
<g transform="translate({CX} {CY})">
<circle r="{RAD}" fill="url(#tm-m)"/><circle r="119" fill="{INK}"/>
{''.join(f'<path d="{sector(113, a, b)}" fill="url(#{g})"/>' for g, a, b in third)}
<path d="M0 0L{pt(114, -60)}M0 0L{pt(114, 60)}M0 0L{pt(114, 180)}" stroke="{INK}" stroke-width="22"/>
<path d="M0 0L{pt(116, -60)}M0 0L{pt(116, 60)}M0 0L{pt(116, 180)}" stroke="#f0b63c" stroke-width="11"/>
<g fill="#fff8e2" stroke="{INK}" stroke-width="7" stroke-linejoin="round" paint-order="stroke">{badge(0, SWORD, 66)}{badge(120, ARROW, 70, .94)}{badge(240, STAR, 70)}</g>
<g fill="#fff0b0" stroke="#7a4210" stroke-width="2.5">{studs}</g>
<path d="M-112-64A129 129 0 0 1 64-112" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".55"/>
<circle r="25" fill="{INK}"/><circle r="19" fill="url(#tm-m)"/><circle cx="-6" cy="-7" r="5" fill="#fff" opacity=".8"/>
</g>
</svg>
'''


out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../client/src/ui/logo.svg')
open(out, 'w').write(logo())
print('client/src/ui/logo.svg', os.path.getsize(out))
