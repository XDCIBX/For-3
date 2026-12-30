# Звук Triom

Музыку игра исполняет сама, по нотам из `client/src/audio/themes.ts`; инструменты и звуки — отрывки из двух открытых библиотек
записей. Обе — CC0 (общественное достояние): можно использовать в платной игре, упоминать авторов не обязательно, но мы упоминаем
(`client/src/legal/third-party-notices.txt`).

| Библиотека | Адрес |
|---|---|
| VSCO 2 Community Edition | https://github.com/sgossner/vsco-2-ce |
| Versilian Community Sample Library (VCSL) | https://github.com/sgossner/vcsl |

## Пересобрать дорожки

Нужны git, ffmpeg и Python с `numpy scipy soundfile pyloudnorm matplotlib`. Записи (несколько гигабайт) — в папку вне репозитория:

```bash
mkdir ~/samples && cd ~/samples
git clone --depth 1 https://github.com/sgossner/vsco-2-ce
git clone --depth 1 https://github.com/sgossner/vcsl
cd -                                              # корень Triom
python3 tools/sound/build_music.py ~/samples      # core.mp3, epic.mp3, bank.ts
python3 tools/sound/build_sfx.py ~/samples        # fx.mp3, fxbank.ts
```

| Файл | Что делает |
|---|---|
| `build_music.py` | Инструменты: выбор нот, точная высота, бесшовные петли, две дорожки — основная и «грозная» (логово, дракон, осада) |
| `build_sfx.py` | Звуки: удары, оружие, стихии, голоса, интерфейс, природа. Таблица `SOUNDS`: имя, функция, сколько вариантов, громкость. `--wav ПАПКА` — ещё и отдельными файлами |
| `sheet_sfx.py` | Лист звуков из этой папки: длина, пик, скорость начала, яркость, доля режущих частот, картинки |
| `analyze.py` | «Слух в цифрах» для записи `tools/browser/sound.cjs`: громкость, пик, баланс частот, щелчки, картинка (`--png ПАПКА`) |
| `check_score.py` | Ноты: мелодия против аккордов, диапазоны, трения соседних голосов |
| `dsp.py` | Общие приёмы обработки |

## Как проверить на слух

`cd client && npx vite --port 5173`, открыть `http://localhost:5173/dev/sound.html` — или саму игру. Замером:

```bash
node tools/browser/sound.cjs out way '{"len":60,"set":[[0,"battle",{"round":2}],[20,"lair"],[40,"dragon"]],"heat":[[0,0.6]]}'
python3 tools/sound/analyze.py out/way.f32 --png out
```
