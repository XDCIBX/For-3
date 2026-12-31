# Головы героев

Настоящая анатомия: форма головы — базовая модель и правки MakeHuman (данные под CC0 1.0, код MakeHuman не используется), кожа, волоски,
ресницы, щетина и шерсть считаются здесь. Волчьи головы (`wolf.py`) — свои, поле расстояний.

    pip install numpy scipy pillow numba scikit-image fast-simplification
    git clone --depth 1 https://github.com/makehumancommunity/makehuman
    MH_DATA=…/makehuman/makehuman/data python make.py base warrior-1 mage-3 werewolf-2

Пишет в `client/dev/heads/`: `base.bin` (сетка, развёртка и мимика — общая для людей), на каждую голову `<id>.bin` (вершины, волоски, размеры),
`<id>.webp` (цвет), `<id>-n.webp` (рельеф и блеск). Рецепты — `specs.py` (люди и полулюди), `WR` в `wolf.py` (волки).

Смотреть — `tools/browser/studio.cjs` с `m=warrior@2` (номер варианта), лист для выбора — `sheet.py`.
