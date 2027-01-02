# Рецепты лиц: 5 вариантов каждому герою. Возраст (age) в мере MakeHuman: .5 — 25 лет, .75 ≈ 57, 1 — 90.
CAU={'caucasian':1}
def mix(**k): return k
R={}
def add(cls,n,**k): k.setdefault('seed',n*13+len(cls)); R[f'{cls}-{n}']=k
NH='nose/nose-';CH='chin/chin-';HD='head/head-';MO='mouth/mouth-';FO='forehead/forehead-';EB='eyebrows/eyebrows-';EY='eyes/*-eye-';CK='cheek/*-cheek-';ER='ears/*-ear-'
# ---------------- воин: рыцарь
WH=lambda c:dict(col=c,low=-.10,front=.30)
add('warrior',1,age=.60,muscle=.8,weight=.5,skin='#c99072',lines=.22,stubble=.5,stubcol='#3a2a20',hair=WH('#4a2e1a'),brow=dict(col='#38261a',th=.36,ang=.16),
    beard=dict(col='#3a2617',col2='#6e4a2c',len=.038,n=2600,fill=.6),eye=dict(iris='#46606e',iris2='#8fa9b4'),lip='#a8645a',
    t={HD+'square':.35,CH+'width-incr':.25,CH+'cleft-incr':.5,NH+'hump-incr':.25,NH+'scale-horiz-decr':.15,CK+'bones-incr':.35,EY+'height2-incr':.25})
add('warrior',2,age=.68,muscle=.9,weight=.62,skin='#bd8262',lines=.42,stubble=.95,stubcol='#2c2622',hair=WH('#2c211b'),brow=dict(col='#241a15',th=.44,ang=.05,arch=.22,dens=1.15),
    eye=dict(iris='#4c3a24',iris2='#8a6a40'),lip='#9c5e52',scars=[dict(p=[(.115,.155),(.125,.115),(.13,.085)],w=.010),dict(p=[(-.205,-.10),(-.17,-.15),(-.15,-.20)],w=.009)],
    t={HD+'rectangular':.5,CH+'width-incr':.7,CH+'jaw-drop-incr':.3,NH+'width2-incr':.5,NH+'trans-in':.12,NH+'curve-convex':.35,CK+'volume-decr':.25,FO+'nubian-incr':.2,EB+'trans-down':.3})
add('warrior',3,age=.53,muscle=.65,weight=.46,skin='#dba588',lines=.06,blush=.38,hair=WH('#b98a4c'),brow=dict(col='#74593c',th=.30,ang=.20),freckles=.25,
    eye=dict(iris='#3f7196',iris2='#a9cfe2'),lip='#b86f66',stubble=.22,stubcol='#7a5a3a',
    t={HD+'oval':.5,CH+'cleft-incr':.3,NH+'scale-horiz-decr':.25,NH+'point-up':.15,CK+'bones-incr':.2,EY+'scale-incr':.12,EY+'height2-incr':.35,MO+'lowerlip-volume-incr':.2})
add('warrior',4,race=mix(african=.75,caucasian=.25),age=.60,muscle=.85,weight=.52,skin='#7a4a33',lines=.18,blush=.14,dark=.24,hair=WH('#15100e'),brow=dict(col='#120d0b',th=.36,ang=.10),
    tan=.95,beard=dict(col='#120c0a',col2='#2c211c',len=.024,n=3000,w=.0026,fill=.70,curlr=.55,mess=.35,lift=.16),eye=dict(iris='#2e1c10',iris2='#6a4526'),lip='#7e4a40',
    t={HD+'square':.3,CH+'width-incr':.3,CK+'bones-incr':.4,NH+'scale-horiz-decr':.15,EY+'height2-incr':.2})
add('warrior',5,age=.76,muscle=.75,weight=.5,skin='#cb977b',lines=.75,blush=.34,hair=WH('#8d8a86'),brow=dict(col='#6b655f',th=.40,ang=.10,dens=.9),
    beard=dict(col='#8b8680',col2='#d8d4cc',len=.055,n=3200,fill=.55,mus=.05),eye=dict(iris='#4e6a78',iris2='#a3bcc4'),lip='#a2675c',scars=[dict(p=[(-.05,.24),(-.075,.18),(-.085,.13)],w=.009)],
    t={HD+'rectangular':.3,CK+'inner-decr':.4,CK+'volume-decr':.3,NH+'scale-vert-incr':.2,NH+'hump-incr':.3,EY+'bag-incr':.3})
# ---------------- маг: старый мудрец (длинная борода и шляпа — свои)
MH=dict(col='#d8d2c6',low=-.15,front=.30)
MB=dict(col='#b9b3a8',col2='#ece7dd',len=.085,n=2300,w=.0024,fill=.6,mus=.04)
add('mage',1,age=.88,muscle=.45,weight=.45,skin='#d9a88c',lines=.85,blush=.42,hair=MH,brow=dict(col='#d9d3c8',th=.46,len=1.35,long=1.5,lift=.3,fill=.35,wide=1.2),beard=MB,eye=dict(iris='#3f74a8',iris2='#b4d8ee'),lip='#b47468',
    t={NH+'scale-vert-incr':.35,NH+'hump-incr':.45,NH+'point-down':.25,CK+'bones-incr':.3,EY+'bag-incr':.25,EY+'height2-incr':.3})
add('mage',2,age=.92,muscle=.35,weight=.34,skin='#cfa288',lines=1.0,blush=.25,dark=.3,hair=MH,brow=dict(col='#b9b3aa',th=.38,len=1.3,long=1.4,ang=.35,lift=.25,fill=.3),beard=MB,eye=dict(iris='#6a7a52',iris2='#b9c69a'),lip='#a06a60',
    t={HD+'triangular':.0,CK+'volume-decr':.6,CK+'inner-decr':.5,CK+'bones-incr':.6,NH+'scale-vert-incr':.5,NH+'curve-convex':.45,NH+'scale-horiz-decr':.3,EB+'angle-up':.4})
add('mage',3,age=.82,muscle=.5,weight=.72,skin='#dfa98d',lines=.6,blush=.75,hair=MH,brow=dict(col='#e6e1d8',th=.5,len=1.3,long=1.4,lift=.28,fill=.4,wide=1.2),beard=MB,eye=dict(iris='#3f7590',iris2='#9fc6d2',old=.7),lip='#bd7468',
    t={HD+'round':.45,CK+'volume-incr':.4,NH+'point-width-incr':.45,NH+'point-up':.25,NH+'volume-incr':.3,MO+'angles-up':.4,EY+'height2-incr':.25})
add('mage',4,race=mix(african=.45,caucasian=.55),age=.84,muscle=.5,weight=.45,skin='#8c5a40',lines=.7,blush=.15,dark=.28,hair=MH,brow=dict(col='#cfc9be',th=.42,len=1.2,long=1.3,lift=.25,fill=.35),beard=MB,eye=dict(iris='#4a2f18',iris2='#9a6c3a'),lip='#85504a',
    t={CK+'bones-incr':.5,NH+'scale-vert-incr':.2,NH+'hump-incr':.25,EY+'height2-incr':.2})
add('mage',5,race=mix(asian=.8,caucasian=.2),age=.86,muscle=.4,weight=.42,skin='#d2a37c',lines=.75,blush=.22,hair=MH,brow=dict(col='#ded8cc',th=.36,len=1.4,long=1.7,ang=-.02,lift=.25,fill=.3),beard=MB,eye=dict(iris='#33241a',iris2='#7a5836'),lip='#a8705e',
    t={CK+'bones-incr':.5,CK+'volume-decr':.25,NH+'scale-vert-incr':.15})
# ---------------- лучник: молодой стрелок в капюшоне
AH=dict(col='#5a2c16',low=-.12,front=.30)
add('archer',1,age=.52,muscle=.6,weight=.44,skin='#d9a184',lines=.05,blush=.42,freckles=.75,hair=AH,brow=dict(col='#5a3018',th=.32,ang=.18),stubble=.35,stubcol='#6a4022',eye=dict(iris='#4e7038',iris2='#a9c07a'),lip='#b56e62',
    t={HD+'oval':.4,CK+'bones-incr':.3,NH+'scale-horiz-decr':.2,NH+'point-up':.1,EY+'height2-incr':.25,CH+'triangle':.2})
add('archer',2,male=0,open=.05,age=.5,muscle=.5,weight=.42,skin='#dfab8e',lines=.0,blush=.5,freckles=.45,hair=AH,brow=dict(col='#6a3a1e',th=.24,arch=.42,ang=.20,len=.85),lashlen=1.15,eye=dict(iris='#3f7a52',iris2='#a6d0a0'),lip='#bf655c',pores=.4,relief=.7,moles=2,
    t={HD+'oval':.4,CK+'bones-incr':.35,EY+'scale-incr':.1,EY+'height2-incr':.25,MO+'lowerlip-volume-incr':.3,MO+'upperlip-volume-incr':.25,NH+'scale-horiz-decr':.15})
add('archer',3,age=.58,muscle=.65,weight=.46,skin='#bf8661',lines=.2,blush=.25,hair=dict(AH,col='#2e1a10'),brow=dict(col='#2a1a12',th=.36,ang=.12),beard=dict(col='#2a1a11',col2='#4e3220',len=.030,n=2200,fill=.55),eye=dict(iris='#5a3c1c',iris2='#b07c3c'),lip='#9f5f52',
    t={HD+'diamond':.4,CK+'bones-incr':.5,NH+'hump-incr':.35,NH+'scale-vert-incr':.1,EY+'corner2-up':.3,CH+'triangle':.3})
add('archer',4,race=mix(caucasian=.7,asian=.3),age=.51,muscle=.55,weight=.42,skin='#e0b092',lines=.02,blush=.34,hair=dict(AH,col='#c8a05a'),brow=dict(col='#8a6e48',th=.28,ang=.26,arch=.26),eye=dict(iris='#5c86a8',iris2='#c6e0ee'),lip='#bd776c',pores=.6,
    t={HD+'invertedtriangular':.35,CK+'bones-incr':.6,NH+'scale-horiz-decr':.3,EY+'corner2-up':.5,ER+'shape-pointed':.8,CH+'triangle':.4,FO+'scale-vert-incr':.15})
add('archer',5,age=.67,muscle=.65,weight=.48,skin='#b97e5c',lines=.5,blush=.3,hair=dict(AH,col='#6e5a46'),brow=dict(col='#4a3a2c',th=.38,ang=.08),stubble=.9,stubcol='#5a5048',eye=dict(iris='#3f5648',iris2='#8ba286'),lip='#9a5f52',scars=[dict(p=[(.155,-.02),(.185,-.07),(.20,-.12)],w=.009)],
    t={HD+'rectangular':.4,CK+'volume-decr':.35,CK+'bones-incr':.4,NH+'curve-convex':.3,EY+'bag-incr':.2,CH+'prominent-incr':.3})
# ---------------- вороний клинок: тёмные волосы, холодный взгляд
HH=dict(col='#17141b',low=-.13,front=.30,edge=620)
add('hunter',1,age=.55,muscle=.6,weight=.42,skin='#d6a78e',lines=.08,blush=.12,dark=.34,hair=HH,brow=dict(col='#17120f',th=.32,ang=.26,arch=.22),stubble=.3,stubcol='#2a2428',eye=dict(iris='#4d7fb0',iris2='#c4e2f4',glow=1.15),lip='#a56a62',
    t={HD+'invertedtriangular':.3,CK+'bones-incr':.65,CK+'volume-decr':.35,CH+'triangle':.3,NH+'scale-horiz-decr':.3,EY+'corner2-up':.25})
add('hunter',2,age=.62,muscle=.7,weight=.46,skin='#c4937a',lines=.28,blush=.12,dark=.42,hair=HH,brow=dict(col='#120e0e',th=.40,ang=.18,arch=.2),stubble=1.0,stubcol='#241f22',eye=dict(iris='#74889a',iris2='#d4e2ea',glow=1.1),lip='#95605a',scars=[dict(p=[(.105,.17),(.12,.09),(.13,.05)],w=.009),dict(p=[(.140,-.045),(.15,-.10),(.148,-.14)],w=.009)],
    t={HD+'rectangular':.35,CK+'bones-incr':.5,CK+'volume-decr':.45,NH+'hump-incr':.4,CH+'width-incr':.25,EB+'trans-down':.25})
add('hunter',3,race=mix(asian=.85,caucasian=.15),age=.54,muscle=.6,weight=.42,skin='#d4a27e',lines=.05,blush=.14,dark=.28,hair=HH,brow=dict(col='#120e0d',th=.32,ang=.26,arch=.16),stubble=.13,stubcol='#33292a',eye=dict(iris='#2c2018',iris2='#6c4c30'),lip='#a86c5e',
    t={CK+'bones-incr':.5,CK+'volume-decr':.3,CH+'triangle':.3,NH+'scale-horiz-decr':.2})
add('hunter',4,male=0,open=.02,age=.53,muscle=.55,weight=.40,skin='#dbae96',lines=.0,blush=.16,dark=.36,hair=HH,brow=dict(col='#161011',th=.26,ang=.34,arch=.36,len=.85),lashlen=1.2,eye=dict(iris='#5b78b4',iris2='#cdd9f6',glow=1.15),lip='#8e4a52',pores=.35,relief=.7,moles=1,
    t={HD+'oval':.3,CK+'bones-incr':.6,CK+'volume-decr':.2,EY+'corner2-up':.4,MO+'lowerlip-volume-incr':.3,MO+'upperlip-volume-incr':.2,NH+'scale-horiz-decr':.2,CH+'triangle':.3})
add('hunter',5,race=mix(african=.35,caucasian=.65),age=.58,muscle=.7,weight=.44,skin='#9a6547',lines=.15,blush=.12,dark=.34,hair=HH,brow=dict(col='#120d0b',th=.36,ang=.16),beard=dict(col='#17110f',col2='#33271f',len=.020,n=2400,fill=.6,lowcheek=.03),lowcheek=.03,eye=dict(iris='#5c6e3e',iris2='#b8c088'),lip='#8a544a',
    t={HD+'square':.25,CK+'bones-incr':.55,CK+'volume-decr':.25,NH+'hump-incr':.2,CH+'width-incr':.2})
# ---------------- призыватель: тёмный отшельник-шаман, седая борода своя
SH=dict(col='#57525e',low=-.12,front=.30,edge=900)
SB=dict(col='#6e6a75',col2='#c2bec8',len=.075,n=2300,w=.0028,fill=.6,mus=.06)
BP=[dict(col='#e6dcc4',a=.8,w0=.012,w1=.006,wm=.012,lines=[[(0,.275),(0,.22),(0,.125)],[(.034,.262),(.040,.21),(.046,.15)],[(-.034,.262),(-.040,.21),(-.046,.15)]])]
add('summoner',1,age=.78,muscle=.5,weight=.4,skin='#b98a6e',lines=.75,blush=.14,dark=.5,hair=SH,brow=dict(col='#4e4a52',th=.42,ang=.18,len=1.15,long=1.2,lift=.2),beard=SB,eye=dict(iris='#7a4aa8',iris2='#d8b4f4',glow=1.3),lip='#8e5c56',paint=BP,
    t={CK+'volume-decr':.55,CK+'bones-incr':.5,NH+'scale-vert-incr':.3,NH+'hump-incr':.4,EY+'bag-incr':.3})
add('summoner',2,race=mix(african=.8,caucasian=.2),age=.78,muscle=.55,weight=.42,skin='#5e3a2a',lines=.6,blush=.08,dark=.3,hair=SH,brow=dict(col='#3c383e',th=.40,ang=.10),beard=SB,eye=dict(iris='#8a5a1c',iris2='#f0b850',glow=1.15),lip='#6a3f38',
    paint=[dict(col='#e6dcc4',a=.85,w0=.012,w1=.006,wm=.013,lines=[[(0,.275),(0,.22),(0,.125)],[(.17,-.045),(.175,-.09),(.17,-.135)],[(-.17,-.045),(-.175,-.09),(-.17,-.135)],[(.205,-.04),(.212,-.08),(.208,-.115)],[(-.205,-.04),(-.212,-.08),(-.208,-.115)]])],
    t={CK+'bones-incr':.55,CK+'volume-decr':.35,NH+'scale-vert-incr':.15,EY+'height2-incr':.2})
add('summoner',3,age=.70,muscle=.55,weight=.44,skin='#c79a80',lines=.45,blush=.12,dark=.55,hair=SH,brow=dict(col='#3a363e',th=.44,ang=.28,arch=.2),beard=SB,eye=dict(iris='#4d8a5a',iris2='#bfe8b4',glow=1.25),lip='#8c5a56',
    t={HD+'rectangular':.4,CK+'volume-decr':.4,NH+'curve-convex':.4,NH+'scale-horiz-decr':.2,EB+'trans-down':.35,CH+'prominent-incr':.3})
add('summoner',4,race=mix(asian=.7,caucasian=.3),age=.82,muscle=.45,weight=.40,skin='#b88660',lines=.85,blush=.14,dark=.35,hair=SH,brow=dict(col='#7a7680',th=.36,ang=.06,len=1.3,long=1.5,lift=.25),beard=SB,eye=dict(iris='#3a2a1c',iris2='#8c6a40'),lip='#94604e',paint=BP,
    t={CK+'bones-incr':.6,CK+'volume-decr':.4,NH+'scale-vert-incr':.2,NH+'hump-incr':.25})
add('summoner',5,throat=.15,nape=.22,age=.90,muscle=.4,weight=.33,skin='#a98672',lines=1.0,blush=.08,dark=.6,hair=SH,brow=dict(col='#8c8892',th=.40,ang=.24,len=1.35,long=1.5,lift=.3),beard=SB,eye=dict(iris='#8fa4b0',iris2='#e6f0f4',pupil='#5a6870',glow=1.2),lip='#80564e',scars=[dict(p=[(-.12,.19),(-.13,.10),(-.135,.055)],w=.011),dict(p=[(-.14,-.05),(-.15,-.10),(-.145,-.16)],w=.011)],
    t={CK+'volume-decr':.7,CK+'inner-decr':.5,CK+'bones-incr':.7,NH+'scale-vert-incr':.45,NH+'point-down':.35,NH+'scale-horiz-decr':.25})
# ---------------- гном: коренастый, широкое лицо, рыжая борода своя
DH=dict(col='#5e2c17',low=-.12,front=.30)
DB=dict(col='#5e220c',col2='#a84a1f',len=.075,n=2500,w=.0034,fill=.7,mus=.05)
DT={NH+'point-width-incr':.55,NH+'volume-incr':.5,NH+'width3-incr':.4}
add('dwarf',1,neck=1.06,wide=1.24,age=.68,muscle=.85,weight=.68,skin='#d0957a',lines=.4,blush=.85,hair=DH,brow=dict(col='#7c3515',th=.52,len=1.25,long=1.25,ang=.08,lift=.2,wide=1.2),beard=DB,eye=dict(iris='#6a4a20',iris2='#c89a4a'),lip='#b06a5c',
    t={**DT,HD+'square':.4,CK+'volume-incr':.3})
add('dwarf',2,neck=1.06,wide=1.26,age=.76,muscle=.8,weight=.72,skin='#c98a6e',lines=.75,blush=1.0,hair=DH,brow=dict(col='#8c3c1a',th=.58,len=1.3,long=1.35,ang=.02,lift=.25,wide=1.3),beard=DB,eye=dict(iris='#3f6a86',iris2='#a8d0e0'),lip='#a86054',
    t={NH+'point-width-incr':.9,NH+'volume-incr':.8,NH+'width3-incr':.7,NH+'scale-vert-decr':.15,HD+'round':.35,CK+'volume-incr':.4,EY+'bag-incr':.3})
add('dwarf',3,neck=1.06,wide=1.24,age=.58,muscle=.85,weight=.6,skin='#dba184',lines=.15,blush=.7,freckles=.6,hair=DH,brow=dict(col='#b4552a',th=.46,ang=.14,lift=.15,wide=1.15),beard=DB,eye=dict(iris='#4a7a3c',iris2='#b0d080'),lip='#b8705f',
    t={**DT,HD+'square':.3,NH+'point-up':.3,MO+'angles-up':.35})
add('dwarf',4,neck=1.06,wide=1.24,age=.66,muscle=.95,weight=.6,skin='#b97c5c',lines=.4,blush=.5,hair=DH,brow=dict(col='#7a3416',th=.56,ang=.20,arch=.16,dens=1.2,lift=.18,wide=1.2),beard=DB,eye=dict(iris='#4a2f16',iris2='#9a6a34'),lip='#9c5a4c',scars=[dict(p=[(.10,.18),(.125,.10),(.135,.055)],w=.011),dict(p=[(.15,-.045),(.165,-.10),(.16,-.14)],w=.011)],
    t={NH+'width2-incr':.6,NH+'trans-in':.2,NH+'curve-convex':.35,NH+'volume-incr':.3,HD+'square':.7,CH+'width-incr':.4,EB+'trans-down':.4})
add('dwarf',5,neck=1.06,wide=1.25,age=.86,muscle=.7,weight=.62,skin='#d3a188',lines=.95,blush=.8,hair=DH,brow=dict(col='#b88a6a',th=.60,len=1.4,long=1.6,ang=.02,lift=.3,wide=1.3,fill=.4),beard=dict(DB,col2='#e0a070'),eye=dict(iris='#4e7a94',iris2='#bcdcea'),lip='#ac6c60',
    t={**DT,HD+'round':.3,CK+'volume-incr':.15,NH+'point-down':.3,NH+'scale-vert-incr':.2,EY+'bag-incr':.35})
# ---------------- купец: круглое весёлое лицо, нос грушей, румянец, двойной подбородок
TH=dict(col='#4a2814',low=-.12,front=.33)
TT={HD+'round':.55,HD+'fat-incr':.6,CK+'volume-incr':1.,CK+'inner-incr':.5,NH+'volume-incr':1.25,NH+'point-width-incr':1.5,NH+'scale-depth-incr':.85,NH+'scale-horiz-incr':.45,NH+'width3-incr':.9,'neck/neck-double-incr':.9,MO+'angles-up':1.25,MO+'laugh-lines-in':.6,MO+'scale-horiz-incr':.35}
add('trader',1,neck=1.04,wide=1.22,age=.64,muscle=.5,weight=.86,skin='#dfa383',lines=.34,blush=.9,hair=TH,brow=dict(col='#4f2b15',th=.56,len=1.25,long=1.25,ang=.06,arch=.56,y=1.22,lift=.22,wide=1.2),stubble=.14,stubcol='#6a4630',
    eye=dict(iris='#3a2210',iris2='#8a5a2c'),lip='#bd6c60',t={**TT,EY+'height2-incr':.75,EY+'bag-incr':.3,NH+'point-up':.25})
add('trader',2,neck=1.04,wide=1.24,age=.72,muscle=.45,weight=.95,skin='#d99676',lines=.5,blush=1.05,hair=TH,brow=dict(col='#55301a',th=.6,len=1.25,long=1.35,ang=.02,arch=.6,y=1.24,lift=.24,wide=1.2),stubble=.2,stubcol='#6a4630',
    eye=dict(iris='#35302a',iris2='#7f8a72'),lip='#b9685c',t={**TT,NH+'volume-incr':1.7,NH+'scale-vert-incr':.4,NH+'scale-depth-incr':1.2,NH+'scale-horiz-incr':.8,HD+'fat-incr':.8,EY+'bag-incr':.45,EY+'height2-incr':.8})
add('trader',3,neck=1.04,wide=1.20,age=.60,muscle=.5,weight=.80,skin='#cf9270',lines=.3,blush=.8,hair=TH,brow=dict(col='#3d2113',th=.56,len=1.2,long=1.25,ang=.08,arch=.5,y=1.2,lift=.22,wide=1.15),stubble=.2,stubcol='#5a3a28',
    eye=dict(iris='#30405a',iris2='#7d9cc0'),lip='#b0665a',t={**TT,NH+'scale-vert-incr':.5,NH+'curve-convex':.5,NH+'volume-incr':1.5,CK+'bones-incr':.3,EY+'height2-incr':.7})
# ---------------- Тень: ребёнок лет десяти с ночных крыш — большие глаза, вздёрнутый нос, сажа на щеке
UH=dict(col='#33231a',low=-.12,front=.30,edge=420)
US=[(-.185,-.125,.085,.034,.35,.80),(-.15,-.155,.05,.020,.5,.55),(.055,-.02,.045,.018,-.35,.55),(.215,-.20,.055,.024,-.7,.62),(.10,.20,.07,.022,.15,.45)]
UT={NH+'point-up':.25,NH+'scale-horiz-decr':.2,EY+'height2-incr':.45,EY+'scale-incr':.20,CH+'triangle':.35,CK+'volume-decr':.25}
add('umbra',1,male=.75,age=.29,wide=1.06,muscle=.5,weight=.36,open=.08,skin='#d2a184',tan=.84,lines=0,blush=.34,dark=.16,freckles=.5,hair=UH,brow=dict(col='#33231a',th=.34,ang=.26,arch=.24,len=.85,y=1.10),lashlen=1.08,pores=.3,relief=.6,moles=2,soot=US,
    eye=dict(iris='#6f7f8c',iris2='#d6e0e6',glow=1.08),lip='#b46f64',t={**UT,EY+'corner2-up':.2})
add('umbra',2,male=.7,race=mix(caucasian=.7,asian=.3),age=.27,wide=1.07,muscle=.5,weight=.34,open=.08,skin='#cd9c7c',tan=.84,lines=0,blush=.3,dark=.18,freckles=.6,hair=dict(UH,col='#241a18'),brow=dict(col='#241914',th=.36,ang=.30,arch=.20,len=.85,y=1.08),lashlen=1.1,pores=.3,relief=.6,moles=1,
    eye=dict(iris='#7a4a18',iris2='#d99a44',glow=1.04),lip='#ae695d',t={**UT,EY+'corner2-up':.45,HD+'invertedtriangular':.25})
add('umbra',3,male=.6,age=.25,wide=1.08,muscle=.45,weight=.40,open=.07,skin='#bf8766',tan=.84,lines=0,blush=.34,dark=.14,freckles=.7,hair=dict(UH,col='#3d2415'),brow=dict(col='#3c2417',th=.34,ang=.18,arch=.30,len=.85,y=1.12),lashlen=1.1,pores=.3,relief=.6,moles=1,soot=US,
    eye=dict(iris='#4c6a3c',iris2='#b6cc86',glow=1.06),lip='#a86156',t={**UT,NH+'point-width-incr':.2})
# ---------------- алхимик: лекарь отряда. 1 — травница, 2 — перегонщик, 3 — учёный с юга, 4 — бабушка-зелейница, 5 — стекольница
add('alchemist',1,male=0,open=.06,age=.53,muscle=.5,weight=.46,skin='#dda78a',lines=.03,blush=.55,freckles=.75,hair=dict(col='#6e2c14',low=-.12,front=.30,edge=700),brow=dict(col='#7a3a1e',th=.27,arch=.40,ang=.16,len=.9),lashlen=1.15,pores=.4,relief=.7,moles=2,
    eye=dict(iris='#3f7a3e',iris2='#b2d68a',glow=1.05),lip='#c0665a',t={HD+'oval':.35,CK+'volume-incr':.2,CK+'bones-incr':.25,EY+'height2-incr':.35,EY+'scale-incr':.1,MO+'angles-up':.45,MO+'lowerlip-volume-incr':.25,NH+'point-up':.2,NH+'scale-horiz-decr':.15})
add('alchemist',2,age=.70,muscle=.5,weight=.52,skin='#c98f72',lines=.5,blush=.6,stubble=.35,stubcol='#4a3628',hair=dict(col='#5b3b24',low=-.12,front=.44),brow=dict(col='#5a3a22',th=.44,ang=.06,arch=.44,len=1.2,long=1.2,lift=.2,y=1.14),soot=[(.16,-.10,.08,.03,.4,.5),(-.20,-.02,.05,.022,-.4,.45)],
    eye=dict(iris='#2f6f78',iris2='#9fdce0',glow=1.05),lip='#a8665a',t={HD+'rectangular':.35,CK+'volume-decr':.2,CK+'bones-incr':.3,NH+'scale-vert-incr':.35,NH+'hump-incr':.5,NH+'point-width-incr':.3,EY+'height2-incr':.45,MO+'angles-up':.4,CH+'prominent-incr':.25})
add('alchemist',3,race=mix(african=.30,caucasian=.55,asian=.15),age=.62,muscle=.6,weight=.46,skin='#9a6444',lines=.25,blush=.16,dark=.30,hair=dict(col='#17110e',low=-.12,front=.30),brow=dict(col='#16100d',th=.38,ang=.18,arch=.28,len=1.05),beard=dict(col='#17110e',col2='#4a3a30',len=.034,n=3000,w=.0026,fill=.72,curlr=.25,mess=.14,lowcheek=.05),lowcheek=.05,
    eye=dict(iris='#3a2412',iris2='#9a6a34',glow=1.05),lip='#8c5548',t={HD+'oval':.35,CK+'bones-incr':.45,NH+'scale-vert-incr':.2,NH+'hump-incr':.35,NH+'scale-horiz-decr':.2,EY+'height2-incr':.3,CH+'triangle':.2,MO+'angles-up':.2})
add('alchemist',4,male=.12,age=.90,muscle=.4,weight=.78,wide=1.14,skin='#dca98f',lines=.95,blush=.85,hair=dict(col='#c9c4bc',low=-.13,front=.31,edge=700),brow=dict(col='#c2bcb2',th=.32,len=1.1,long=1.1,arch=.5,ang=.04,y=1.14,lift=.18,fill=.35),lashlen=.9,moles=3,
    eye=dict(iris='#4a86a8',iris2='#bfe2ee',old=.6,glow=1.05),lip='#bd7068',t={HD+'round':.6,HD+'fat-incr':.3,CK+'volume-incr':.7,NH+'point-width-incr':.55,NH+'volume-incr':.5,NH+'point-up':.3,MO+'angles-up':1.0,MO+'laugh-lines-in':.5,EY+'height2-incr':.3,EY+'bag-incr':.25})
add('alchemist',5,male=0,race=mix(asian=.55,caucasian=.45),open=.04,age=.50,muscle=.5,weight=.40,skin='#e2b596',lines=.0,blush=.40,hair=dict(col='#2a1d1a',low=-.12,front=.30,edge=700),brow=dict(col='#2e201b',th=.26,arch=.34,ang=.22,len=.9),lashlen=1.2,pores=.3,relief=.6,moles=1,
    eye=dict(iris='#2f9a8c',iris2='#b6f4e2',glow=1.2),lip='#c06a66',t={HD+'oval':.45,CK+'bones-incr':.45,EY+'scale-incr':.14,EY+'height2-incr':.3,EY+'corner2-up':.3,NH+'scale-horiz-decr':.25,MO+'lowerlip-volume-incr':.3,MO+'upperlip-volume-incr':.2,CH+'triangle':.25,MO+'angles-up':.2})
# ---------------- оборотень: полулюди (4, 5); волчьи головы 1–3 — в wolf.py
WT={ER+'shape-pointed':1.5,ER+'scale-vert-incr':1.8,ER+'scale-incr':.7,ER+'wing-incr':.9,ER+'rot-backward':.4,ER+'trans-up':.8,NH+'width3-incr':.6,NH+'flaring-incr':.4,NH+'width1-incr':.6,NH+'width2-incr':.8,CK+'bones-incr':1.,CH+'width-incr':.5}
add('werewolf',4,wide=1.16,muzzle=.11,open=.22,age=.60,muscle=1.,weight=.40,tan=1,skin='#6e5c52',lines=.2,blush=.03,dark=.45,grey=.35,nosecol='#141010',under='#35312e',coat=['#26272b','#5e5c5a','#b9b1a2','#75604c'],
    fur=dict(col=['#232327','#605d5b','#a89f90'],cover=.92,n=5900,down=1900,ears=2000,len=.066,w=.0044),brow=dict(col='#1c1a1b',th=.62,ang=.60,arch=.10,y=.88,len=1.4,long=1.6,lift=.25),eye=dict(iris='#b8791c',iris2='#f7d46a',white='#1c120c',glow=1.25),lip='#33211f',fangs=[(1,.046,.052,0),(-1,.046,.052,0),(1,.030,.034,1),(-1,.030,.034,1)],
    t={**WT,NH+'point-width-incr':1.,NH+'scale-horiz-incr':.7,NH+'compression-compress':.6,NH+'point-up':.5,EB+'trans-down':1.2,EB+'angle-up':1.,FO+'nubian-incr':.5,EY+'corner2-up':1.})
add('werewolf',5,wide=1.12,muzzle=.012,open=.03,age=.57,muscle=.95,weight=.40,skin='#b38468',lines=.25,blush=.12,dark=.6,under='#3a3029',coat=['#2e2620','#6e5a49','#b9a588','#7d6040'],
    fur=dict(col=['#1f1813','#5c4836','#7e6850'],cover=.22,n=1100,len=.070,front=.285),brow=dict(col='#1e1713',th=.46,ang=.50,arch=.14,y=.95,len=1.15,long=1.2,lift=.15),eye=dict(iris='#c07a18',iris2='#ffd878',glow=1.35),lip='#8a5a50',fangs=[(1,.036,.030,0),(-1,.036,.030,0)],scars=[dict(p=[(-.12,.19),(-.13,.10),(-.135,.055)],w=.012),dict(p=[(-.14,-.05),(-.15,-.10),(-.145,-.16)],w=.012)],
    t={**WT,CH+'width-incr':.3,NH+'hump-incr':.4,EB+'trans-down':.8,EB+'angle-up':.6,CK+'volume-decr':.7,EY+'corner2-up':.4,NH+'width2-incr':.3,NH+'width3-incr':.2,MO+'scale-horiz-decr':.3})
