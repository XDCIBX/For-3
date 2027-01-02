# Головы героев

Настоящая анатомия: форма головы — базовая модель и правки MakeHuman (данные под CC0 1.0, код MakeHuman не используется), кожа, волоски,
ресницы, щетина и шерсть считаются здесь. Волчьи головы (`wolf.py`) — свои, поле расстояний.

    pip install numpy scipy pillow numba scikit-image fast-simplification
    git clone --depth 1 https://github.com/makehumancommunity/makehuman
    MH_DATA=…/makehuman/makehuman/data python make.py base warrior-1 mage-3 werewolf-2

Пишет в `client/dev/heads/`: `base.bin` (сетка, развёртка и мимика — общая для людей), на каждую голову `<id>.bin` (вершины, волоски, размеры),
`<id>.webp` (цвет), `<id>-n.webp` (рельеф и блеск). Рецепты — `specs.py` (люди и полулюди), `WR` в `wolf.py` (волки).

В игру головы кладёт `pack.mjs`: `node tools/art/heads/pack.mjs warrior-4 mage-3` заменяет лица названных классов в `client/src/render/heads/faces.bin`, остальные
классы остаются как есть. Сейчас там warrior-4, mage-3, archer-5, hunter-3, summoner-5, werewolf-4, dwarf-1, trader-2, umbra-2, alchemist-1; невыбранные варианты удалены, их можно собрать заново.

Смотреть — `tools/browser/studio.cjs` с `m=warrior@2` (номер варианта), лист для выбора — `sheet.py`.

Голова — это кожа, глаза, зубы, язык, ресницы, брови, щетина, пух и короткая шерсть. Причёски, длинные бороды, усы и косы растут уже в игре — `client/src/render/hair.ts`. После правок здесь
пересобрать `base` и все десять голов, затем `pack.mjs`: порядок вершин у них общий.
