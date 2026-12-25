"""Все размеры иконки из client/assets/icon-*.png: Android, iOS, ПК. Скругления берутся из прежних файлов. Затем — capsules.py (Steam)."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'client/assets'
only = Image.open(SRC / 'icon-only.png').convert('RGB')
fg = Image.open(SRC / 'icon-foreground.png').convert('RGBA')
bg = Image.open(SRC / 'icon-background.png').convert('RGB')

for f in sorted((ROOT / 'client/android/app/src/main/res').glob('mipmap-*dpi/ic_launcher*.png')):
    old = Image.open(f)
    if 'background' in f.name:
        out = bg.resize(old.size, Image.LANCZOS)
    elif 'foreground' in f.name:
        out = fg.resize(old.size, Image.LANCZOS)
    else:
        mask = old.convert('RGBA').getchannel('A')
        x0, y0, x1, y1 = mask.getbbox()
        out = Image.new('RGB', old.size)
        out.paste(only.resize((x1 - x0, y1 - y0), Image.LANCZOS), (x0, y0))
        out = out.convert('RGBA')
        out.putalpha(mask)
    out.save(f, optimize=True)

only.save(ROOT / 'client/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', optimize=True)
for name, size in (('icon.png', 512), ('icon-256.png', 256)):
    only.resize((size, size), Image.LANCZOS).convert('RGBA').save(ROOT / 'desktop/build' / name, optimize=True)
only.convert('RGBA').save(ROOT / 'desktop/build/icon.ico', sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)])
print('иконки обновлены')
