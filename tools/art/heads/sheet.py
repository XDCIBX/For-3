# Лист вариантов героя для выбора: sheet.py <класс> <снимок.png> <куда.png>. Снимок — studio.cjs:
#   node tools/browser/studio.cjs снимок "m=warrior@1,warrior@2,warrior@3,warrior@4,warrior@5&rots=0,0.75&view=face&detail=3&layout=cols&zoom=1.3" 2200x960
import sys
from PIL import Image,ImageDraw,ImageFont
T=dict(warrior='Воин',mage='Маг',archer='Лучник',hunter='Вороний клинок',summoner='Призыватель',dwarf='Гном',werewolf='Оборотень')
D=dict(warrior=['Зрелый рыцарь','Суровый ветеран','Молодой, светлый','Темнокожий боец','Седой, опытный'],
 mage=['Мудрый старец','Сухой и строгий','Добрый, румяный','Смуглый мудрец','Восточный старец'],
 archer=['Веснушчатый парень','Девушка','Смуглый, с бородкой','Светлый, острые уши','Бывалый следопыт'],
 hunter=['Бледный, холодный','Шрамы и щетина','Восточные черты','Девушка','Смуглый, зеленоглазый'],
 summoner=['Лиловые глаза','Тёмная кожа, белая краска','Зелёный взгляд','Восточный шаман','Слепой старец'],
 dwarf=['Крепкий мастер','Нос картошкой','Молодой, веснушки','Воин со шрамами','Старый гном'],
 werewolf=['Серый волк','Чёрный волк','Белый волк','Получеловек-волк','Дикий человек, клыки'])
F='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'; 
import os
if not os.path.exists(F): F=[l.split(':')[0] for l in os.popen('fc-list :lang=ru').read().split('\n') if 'Bold' in l][0]
c=sys.argv[1]; im=Image.open(sys.argv[2]).convert('RGB'); w=im.width; H=96; B=64; o=Image.new('RGB',(w,im.height+H+B),'#1d2430'); d=ImageDraw.Draw(o); o.paste(im,(0,H+B))
d.text((28,20),T[c],font=ImageFont.truetype(F,48),fill='#f2e6c8'); 
for i in range(5):
    x=i*w/5; f=ImageFont.truetype(F,40); d.ellipse((x+14,H+6,x+66,H+58),fill='#e0a83c'); d.text((x+40,H+32),str(i+1),font=f,fill='#1d2430',anchor='mm'); s=22; t=D[c][i]
    while ImageFont.truetype(F,s).getlength(t)>w/5-90: s-=1
    d.text((x+78,H+32),t,font=ImageFont.truetype(F,s),fill='#e8ecf2',anchor='lm')
o.save(sys.argv[3])
