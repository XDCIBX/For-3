"""Голова из модели MakeHuman (CC0) → форма, кожа, волоски для игры."""
from core import *
from scipy import ndimage as ndi
from PIL import Image, ImageDraw
from collections import defaultdict
import json
TS=1024
CA='expression/units/caucasian/'
# ------------------------------------------------------------------ сетка
par={}
def find(a):
    while par.get(a,a)!=a: a=par[a]
    return a
for k in hf:
    f=FT[k]
    for a in f[1:]: par[find(f[0])]=find(a)
cav_id=None
for k in hf:
    if 673 in F[k]: cav_id=find(FT[k][0]); break
cavity=[k for k in hf if find(FT[k][0])==cav_id]
faces=[k for k in hf]
cavset=set(cavity)
# Развёртка: цилиндр вокруг головы, лицу — три четверти ширины
NEU=V0.copy(); macro(NEU,{'caucasian':1},1,.55)
lo=NEU[hv][:,1].max(); CROWN0=lo
EYE=[np.unique([i for f,g in zip(F,G) if g==h for i in f]) for h in('helper-l-eye','helper-r-eye')]
EYE=[np.array([i for i in e]) for e in EYE]
LASH=[(np.unique([i for f,g in zip(F,G) if g==h for i in f]),[F[k] for k,g in enumerate(G) if g==h]) for h in('helper-l-eyelashes-1','helper-l-eyelashes-2','helper-r-eyelashes-1','helper-r-eyelashes-2')]
def eyes(V):
    out=[]
    for e in EYE:
        p=V[e]; A=np.c_[2*p,np.ones(len(p))]; b=(p**2).sum(1); s=np.linalg.lstsq(A,b,rcond=None)[0]
        out.append((s[:3],np.sqrt(s[3]+(s[:3]**2).sum())))
    return out
CHIN=747
def frame(V,wide=1.1,deep=1.0):
    """Из мер MakeHuman в оси головы игры: макушка 0,452, подбородок −0,455."""
    top=V[hv][:,1].max(); s=0.907/(top-V[CHIN][1])
    e=eyes(V); fz=V[[164]][:,2].mean() if False else V[hv][(V[hv][:,1]>e[0][0][1]+.25)][:,2].max()
    bz=V[hv][:,2][V[hv][:,1]>e[0][0][1]-.2].min()
    S=np.array([s*wide,s,s*deep]); O=np.array([0,.452-top*s,-.008-(fz+bz)/2*s*deep])
    return S,O
SN,ON=frame(NEU); Q=NEU*SN+ON
def uvof(p):
    th=np.arctan2(p[:,0],p[:,2]+.02)/np.pi; a=np.abs(th)
    # |θ| ≤ 0,45π — 0,78 ширины
    u=np.where(a<.45,a/.45*.78,.78+(a-.45)/.55*.22)*np.sign(th)
    y=p[:,1]
    kx=[-.80,-.5,.22,.46]; ky=[0,.07,.86,1]
    return np.c_[.5+u*.496,np.interp(y,kx,ky)*.99+.005]
UVN=uvof(Q)
key={};vid=[];vuv=[];tris=[]
def corner(i,u,v):
    k=(i,round(u,4),round(v,4))
    if k not in key: key[k]=len(vid); vid.append(i); vuv.append((u,v))
    return key[k]
DARK=(.004,.004)
for k in faces:
    f=F[k]; q=UVN[f].copy()
    if q[:,0].max()-q[:,0].min()>.5: q[q[:,0]<.5,0]+=1
    if k in cavset: q[:]=DARK
    c=[corner(i,*uv) for i,uv in zip(f,q)]
    tris.append(c[:3])
    if len(c)==4: tris.append([c[0],c[2],c[3]])
# Рот изнутри: зубы двумя дугами и язык — видны, когда герой кричит. Рисунок зубов — полоса внизу развёртки (там кожи нет)
NSKIN=len(tris); ROW=(.005,.036); TEETH=(.06,.46)
MOUTH={h:[F[k] for k,g in enumerate(G) if g==h] for h in('helper-upper-teeth','helper-lower-teeth','helper-tongue')}
for h,fs in MOUTH.items():
    v=np.unique([i for f in fs for i in f]); p=V0[v]; back=p[:,2].min(); up=h[7]=='u'; ang=lambda q:np.arctan2(q[:,0],q[:,2]-back+.02)
    if 'teeth' in h:
        out_=np.hypot(p[:,0]/.31,(p[:,2]-back)/.545)>.93; o=p[out_]; o=o[np.argsort(ang(o))]; a=ang(o)   # наружная дуга
        bins=np.linspace(a.min(),a.max(),33); mid=(bins[1:]+bins[:-1])/2; near=[np.abs(a-m)<.16 for m in mid]
        hi=np.array([o[n][:,1].max() for n in near]); lo_=np.array([o[n][:,1].min() for n in near]); ax_=np.array([o[n][:,[0,2]].mean(0) for n in near])
        arc=np.r_[0,np.cumsum(np.hypot(*np.diff(ax_,axis=0).T))]; arc/=arc[-1]
    for f in fs:
        if 'teeth' in h:
            q=V0[f]; aa=ang(q); u=np.interp(aa,mid,arc); t=(q[:,1]-np.interp(aa,mid,lo_))/(np.interp(aa,mid,hi)-np.interp(aa,mid,lo_)); t=np.clip(t if up else 1-t,0,1)
            if (np.hypot(q[:,0]/.31,(q[:,2]-back)/.545)<.85).any(): t=t*0+.45   # изнанка
            uv=np.c_[TEETH[0]+u*(TEETH[1]-TEETH[0]),ROW[0]+t*(ROW[1]-ROW[0])]
        else: uv=np.full((len(f),2),DARK[0])
        c=[corner(i,*w) for i,w in zip(f,uv)]; tris.append(c[:3])
        if len(c)==4: tris.append([c[0],c[2],c[3]])
vid=np.array(vid);vuv=np.array(vuv);tris=np.array(tris); cavtri=np.array([vuv[t].max()<.01 for t in tris]); cavtri[NSKIN:]=True
NV=len(vid); INNER=np.array([vuv[i].max()<.01 for i in range(NV)]); INNER[np.unique(tris[NSKIN:])]=True
tv={h:np.isin(vid,np.unique([i for f in fs for i in f])) for h,fs in MOUTH.items()}
# ------------------------------------------------------------------ маски частей лица (из самих правок MakeHuman)
def mag(names):
    m=np.zeros(len(V0))
    for n in names:
        i,x=T(n); m[i]=np.maximum(m[i],np.linalg.norm(x,axis=1))
    return m/m.max()
both=lambda n:[n.replace('*',s) for s in 'lr']
M={'ear':np.maximum(mag(both('ears/*-ear-trans-up')),mag(both('ears/*-ear-trans-backward'))),   # сдвиг трогает всё ухо вместе с раковиной
   'bag':mag(both('eyes/*-eye-bag-incr')),'tip':mag(['nose/nose-point-width-incr']),'ala':mag(['nose/nose-flaring-incr']),
   'cheek':mag(both('cheek/*-cheek-volume-incr')),'age':mag(['head/head-age-incr'])}
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
# мимика
MORPH={'blink':{CA+'eye-left-closure':1,CA+'eye-right-closure':1},
       'angry':{CA+'eyebrows-left-down':.9,CA+'eyebrows-right-down':.9,CA+'nose-compression':.35,CA+'eye-left-slit':.35,CA+'eye-right-slit':.35},
       'shout':{CA+'mouth-open':.75,CA+'mouth-upward-retraction':.25,CA+'eyebrows-left-down':.5,CA+'eyebrows-right-down':.5},
       'pain':{CA+'eye-left-slit':.9,CA+'eye-right-slit':.9,CA+'eyebrows-left-inner-up':.8,CA+'eyebrows-right-inner-up':.8,CA+'mouth-retraction':.5},
       'smile':{CA+'mouth-corner-puller':.7,CA+'eye-left-slit':.2,CA+'eye-right-slit':.2}}
def morphs():
    out={}
    for n,d in MORPH.items():
        X=np.zeros_like(V0)
        for t,w in d.items():
            i,x=T(t); X[i]+=x*w
        out[n]=X
    return out
MD=morphs()
# Язык опускается вместе с нижней челюстью (в исходных правках он остаётся у нёба)
_lt=np.unique([i for f in MOUTH['helper-lower-teeth'] for i in f]); _tg=np.unique([i for f in MOUTH['helper-tongue'] for i in f])
MD['shout'][_tg]+=MD['shout'][_lt].mean(0)*(.75+.75*sm(.7,1.3,V0[_tg][:,2]))[:,None]
@njit(cache=True)
def seen(P,N,q,zb,S,R,d,acc,bias):
    k=max(0.0,1.0)
    for i in range(len(P)):
        c=N[i,0]*d[0]+N[i,1]*d[1]+N[i,2]*d[2]
        if c<=0: continue
        acc[i,1]+=c
        x=int(q[i,0]+.5);y=int(q[i,1]+.5)
        if x<0 or y<0 or x>=S or y>=S: acc[i,0]+=c; continue
        if q[i,2]>=zb[y,x]-bias*(1+2*(1-c)): acc[i,0]+=c
def ao(P,N,V,t,n=160,S=420,c=(0,-.05,0),span=1.7,bias=.012):
    """Доля открытого неба в точках P: карты глубины с n сторон."""
    acc=np.zeros((len(P),2)); g=(1+5**.5)/2
    for k in range(n):
        y=1-2*(k+.5)/n; r=np.sqrt(1-y*y); a=2*np.pi*k/g; d=np.array([np.cos(a)*r,y,np.sin(a)*r])
        u=np.cross(d,[0,1,0] if abs(d[1])<.9 else [1,0,0]); u/=np.linalg.norm(u); w=np.cross(d,u)
        B=np.stack([u,w,d]); f=S/span
        pv=(V-np.array(c))@B.T; pv=np.c_[pv[:,0]*f+S/2,pv[:,1]*f+S/2,pv[:,2]]
        zb=np.full((S,S),-1e9); ib=np.zeros((S,S),np.int64); bc=np.zeros((S,S,3))
        raster(pv,t,S,S,zb,ib,bc)
        q=(P-np.array(c))@B.T; q=np.c_[q[:,0]*f+S/2,q[:,1]*f+S/2,q[:,2]]
        seen(P,N,q,zb,S,0,d,acc,bias)
    return acc[:,0]/np.maximum(1e-9,acc[:,1])
# ------------------------------------------------------------------ шум
@njit(cache=True,parallel=True)
def vnoise(P,mask,cell,oct,gain,seed,out):
    """Плавный шум по месту на коже (а не по развёртке) — по бокам головы не тянется."""
    H,W=mask.shape
    for j in prange(H):
        for i in range(W):
            if not mask[j,i]: continue
            a=1.0;tot=0.0;s=0.0;c=cell
            for o in range(oct):
                x=P[j,i,0]/c+31.7*o;y=P[j,i,1]/c+17.3*o;z=P[j,i,2]/c+5.1*o
                X=int(np.floor(x));Y=int(np.floor(y));Z=int(np.floor(z)); u=x-X;v=y-Y;w=z-Z
                u=u*u*(3-2*u);v=v*v*(3-2*v);w=w*w*(3-2*w); r=0.0
                for q in range(8):
                    p1=q&1;p2=(q>>1)&1;p3=(q>>2)&1
                    h=((X+p1)*73856093)^((Y+p2)*19349663)^((Z+p3)*83492791)^(seed+o*7919)
                    h=(h*1103515245+12345)&0x7fffffff; h=(h*1103515245+12345)&0x7fffffff
                    r+=(h/1073741823.5-1)*(u if p1 else 1-u)*(v if p2 else 1-v)*(w if p3 else 1-w)
                s+=a*r;tot+=a*a;a*=gain;c/=2.0
            out[j,i]=s/np.sqrt(tot)*2.2
@njit(cache=True)
def cells(P,mask,cell,seed,out):
    """Поры: на коже (в мерах головы, а не развёртки) — расстояние до ближайшей случайной точки, 0…1."""
    H,W=mask.shape
    for j in range(H):
        for i in range(W):
            if not mask[j,i]: continue
            x=P[j,i,0]/cell;y=P[j,i,1]/cell;z=P[j,i,2]/cell
            X=int(np.floor(x));Y=int(np.floor(y));Z=int(np.floor(z)); b=9.0; hh=0.0
            for a in range(-1,2):
                for c in range(-1,2):
                    for d in range(-1,2):
                        h=((X+a)*73856093)^((Y+c)*19349663)^((Z+d)*83492791)^seed
                        h=(h*1103515245+12345)&0x7fffffff; r1=h/2147483647.0
                        h=(h*1103515245+12345)&0x7fffffff; r2=h/2147483647.0
                        h=(h*1103515245+12345)&0x7fffffff; r3=h/2147483647.0
                        dd=(X+a+r1-x)**2+(Y+c+r2-y)**2+(Z+d+r3-z)**2
                        if dd<b: b=dd; hh=r1
            out[j,i,0]=np.sqrt(b); out[j,i,1]=hh
# ------------------------------------------------------------------ холст лица (вид спереди): брови, морщины, шрамы, веснушки
CS=2400; CW=1.0
def px(x,y): return ((x/CW+.5)*CS,(.5-(y+.02)/CW)*CS)
class Sheet:
    def __init__(s): s.im=Image.new('L',(CS,CS),0); s.d=ImageDraw.Draw(s.im)
    def line(s,pts,w0,w1=None,a=255,n=24,wm=None):
        """Плавная линия по точкам; ширина w0→wm→w1."""
        p=np.array(pts,float); t=np.linspace(0,1,len(p)); q=np.linspace(0,1,n)
        if len(p)>2:
            from scipy.interpolate import CubicSpline
            p=CubicSpline(t,p)(q)
        else: p=np.stack([np.interp(q,t,p[:,c]) for c in (0,1)],1)
        w1=w0 if w1 is None else w1; wm=(w0+w1)/2 if wm is None else wm
        w=np.interp(q,[0,.5,1],[w0,wm,w1])
        N=np.gradient(p,axis=0); N/=np.maximum(1e-9,np.linalg.norm(N,axis=1,keepdims=True)); N=np.c_[-N[:,1],N[:,0]]
        poly=np.r_[p+N*w[:,None]/2,(p-N*w[:,None]/2)[::-1]]
        s.d.polygon([px(*v) for v in poly],fill=int(a))
    def dot(s,x,y,r,a=255,e=1):
        X,Y=px(x,y); R=r/CW*CS; s.d.ellipse((X-R,Y-R*e,X+R,Y+R*e),fill=int(a))
    def get(s,XY,blur=0):
        a=np.asarray(s.im,float)/255
        if blur: a=ndi.gaussian_filter(a,blur/CW*CS)
        X=(XY[...,0]/CW+.5)*CS; Y=(.5-(XY[...,1]+.02)/CW)*CS
        return ndi.map_coordinates(a,[Y,X],order=1,mode='constant')
srgb=lambda h:np.array([int(h[i:i+2],16) for i in (1,3,5)])/255
lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
enc=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.clip(c,1e-9,1)**(1/2.4)-.055)
HB=np.array([.10,.95,.80]); ML=np.array([.42,.80,1.25])
def compose(s):
    V=V0.copy(); macro(V,s.get('race',{'caucasian':1}),s.get('male',1),s.get('age',.55),s.get('muscle',.6),s.get('weight',.5))
    for n,w in s.get('t',{}).items():
        if '*' in n:
            w=(w,w) if np.isscalar(w) else w
            for sd,ww in zip('lr',w): add(V,n.replace('*',sd),ww)
        else: add(V,n,w)
    # глаза чуть шире открыты: покойное лицо, а не сонное
    return V-MD['blink']*s.get('open',.13)
def build(s,view=False):
    rng=np.random.default_rng(s.get('seed',1))
    V=compose(s); S,O=frame(V,s.get('wide',1.1),s.get('deep',1.0)); A=V*S+O
    ey=[(c*S+O,r*S[1]) for c,r in eyes(V)]
    mz=s.get('muzzle',0)
    if mz:
        x,y,z=A[:,0],A[:,1],A[:,2]; ty,cy_=A[201][1],A[5162][1]; w=np.exp(-(x/.115)**4)*sm(ty+.17,ty-.01,y)*sm(cy_-.10,cy_+.06,y)*sm(.02,.22,z)
        A=A.copy(); A[:,2]+=mz*w; A[:,1]+=mz*.12*w; A[:,0]*=1-.10*w*mz/.08
    # Шея книзу не расходится к плечам: она уходит столбиком в ворот любой одежды, иначе кожа вылезает сквозь воротники
    nk=s.get('neck',1.); x,y,z=A[:,0],A[:,1],A[:,2]+.045; e=np.hypot(x/(.222*nk),z/(.19*nk)); w=sm(-.33,-.47,y)*sm(.25,.15,z)*(e>1); q=1+w*(1/np.maximum(e,1)-1)
    A=A.copy(); A[:,0]*=q; A[:,2]=z*q-.045
    # Нижнее и верхнее веко прижать к яблоку не нужно: у MakeHuman они уже по нему; губы — сомкнуть
    P=A[vid]; t=tris
    Nn=normals(A,tri([F[k] for k in hf]+sum(MOUTH.values(),[]))); N=Nn[vid]
    # глазные яблоки закрывают небо глазнице
    allV=A; eyet=tri([F[k] for k,g in enumerate(G) if g in('helper-l-eye','helper-r-eye')]); allT=np.r_[tri([F[k] for k in hf]),eyet]
    # ---- карта развёртки: точка и нормаль под каждым текселем
    zb=np.full((TS,TS),-1e9); ib=np.full((TS,TS),-1,np.int64); bc=np.zeros((TS,TS,3))
    rad=np.hypot(P[:,0],P[:,2]+.02)+.25*P[:,1]*0
    UV=np.c_[vuv[:,0]*TS-.5,(1-vuv[:,1])*TS-.5,rad]
    raster(UV,t[~cavtri],TS,TS,zb,ib,bc); m=ib>=0; tt=t[~cavtri][ib[m]]; b=bc[m]
    ip=lambda q:sum(q[tt[:,k]]*(b[:,k:k+1] if q.ndim>1 else b[:,k]) for k in range(3))
    def full(q,fill=0.):
        f=ip(q); o=np.full((TS,TS)+q.shape[1:],fill,float); o[m]=f; return o
    PP=full(P); NN=full(N); NN/=np.maximum(1e-6,np.linalg.norm(NN,axis=-1,keepdims=True))
    near=ndi.distance_transform_edt(~m,return_distances=False,return_indices=True)
    fill=lambda q:q[near[0],near[1]]
    # ---- небо (затенение)
    aoT=np.ones((TS,TS)); st=2; ms=m[::st,::st]; small=ao(PP[::st,::st][ms],NN[::st,::st][ms],allV,allT)
    q=np.ones(ms.shape); q[ms]=small; nn=ndi.distance_transform_edt(~ms,return_distances=False,return_indices=True); q=q[nn[0],nn[1]]
    aoT=ndi.gaussian_filter(ndi.zoom(q,st,order=1)[:TS,:TS],1.2)
    aoV=ao(P,N,allV,allT)
    # Веко в покое сложено под бровью и закрыто от света — закрытое было бы чёрным. Его свет снимаем с почти закрытого глаза
    clo=MD['blink']*S*(s.get('open',.13)+.8); Ac=A+clo; Nc=normals(Ac,tri([F[k] for k in hf]+sum(MOUTH.values(),[])))[vid]; Pc=Ac[vid]; mv=np.linalg.norm(clo[vid],axis=1)
    lidT=full(sm(.006,.016,mv)[:,None])[...,0]; near_=(lidT>.02)&m; q=np.zeros((TS,TS)); PC,NC=full(Pc),full(Nc); NC/=np.maximum(1e-6,np.linalg.norm(NC,axis=-1,keepdims=True))
    q[near_]=ao(PC[near_],NC[near_],Ac,allT); q=ndi.gaussian_filter(q,1.); aoT=np.maximum(aoT,lidT*np.minimum(.85,q)); lv=mv>.006; aoV[lv]=np.maximum(aoV[lv],(sm(.006,.016,mv[lv])*np.minimum(.85,ao(Pc[lv],Nc[lv],Ac,allT))))
    # ---- черты
    X,Y,Z=PP[...,0],PP[...,1],PP[...,2]; ax=np.abs(X); front=sm(.05,.35,NN[...,2])
    ex,eyy,er=abs(ey[0][0][0]),ey[0][0][1],ey[0][1]
    tip=A[201]; lipU=A[455]; lipM=(A[474]+A[523])/2; lipD=A[492]; chin=A[5162]; corner=A[MC]
    mw=abs(corner[0]); my=lipM[1]
    mk={k:full(v[vid]) for k,v in M.items()}; mk['ear']=ndi.gaussian_filter(ndi.maximum_filter(sm(.35,.8,mk['ear']),5),1.)
    lipm=full(LIP[vid])
    def noise(k,cell,oct=4,gain=.5):
        o=np.zeros((TS,TS)); vnoise(PP,m,cell,oct,gain,s.get('seed',1)*97+k,o); return o
    f1=noise(1,.16); f2=noise(2,.045); f3=noise(3,.012,3)
    g=lambda v,w:np.exp(-(v/w)**2)
    age=s.get('lines',.2); male=s.get('male',1)
    # ---- кровь и загар
    h=.02+.05*f1+.045*f2+.03*f3
    h+=s.get('blush',.28)*(.75*g(ax-.185,.075)*g(Y-(eyy-.135),.062)+.8*g(ax,.05)*g(Y-tip[1],.045)+.5*mk['ala'])*front
    h+=.20*mk['ear']+.14*g(ax,.07)*g(Y-chin[1],.05)*front
    h+=.07*g(ax-ex,.075)*g(Y-(eyy+.005),.045)*front
    h+=.12*g(ax-mw*.9,.05)*g(Y-my-.06,.05)*front
    mel=.03*f1+.02*f2+.05*sm(.12,.3,Y)
    mel+=s.get('dark',.16)*(.8*g(ax-ex+.012,.055)*g(Y-(eyy-.052),.02)+.9*g(ax-ex+.045,.03)*g(Y-(eyy+.005),.035)+.35*g(ax-ex,.06)*g(Y-(eyy+.045),.022))*front
    # щетина: тень под кожей и точки
    stb=s.get('stubble',0)
    def beardmask(lowcheek=.0,mus=1.):
        """Где растёт борода: скулы ниже линии ухо — угол рта, подбородок, усы, шея до середины."""
        # край бороды на щеке: от угла рта полого к уху
        line=my+np.interp(ax,[mw*1.1,mw*1.7,.235,.30,.345],[.0,.022,.06,.13,.30])-lowcheek
        side=sm(.055,-.050,Y-line+.016*f2+.010*f3)*sm(mw*1.02,mw*1.35,ax)
        soul=1-.75*g(ax-.046,.020)*g(Y-(lipD[1]-.030),.018)
        low=sm(lipD[1]-.004,lipD[1]-.022,Y)*soul*sm(mw*1.6,mw*1.3,ax)
        th=s.get('throat',0); a=np.maximum(side,low)*sm(my-.37+th,my-.27+th,Y+.01*f2)
        yu=lipU[1]+.006-.020*(ax/mw)**2
        u=sm(mw*1.34,mw*.92,ax+.004*f2)*sm(yu-.004,yu+.012,Y+.004*f3)*sm(tip[1]-.040,tip[1]-.066,Y+.004*f2)*(1-.6*g(ax,.009))
        br=sm(mw*1.02,mw*1.12,ax)*sm(mw*1.42,mw*1.22,ax)*sm(lipD[1]-.06,lipD[1]-.03,Y)*sm(lipU[1]+.03,lipU[1]+.008,Y)
        nb=s.get('nape',0); neck=sm(-.30+nb,-.12+nb,PP[...,2])
        return np.clip(np.maximum(a,mus*np.maximum(u,br)),0,1)*(1-mk['ear'])*(lipm<.3)*neck
    bm=beardmask(s.get('lowcheek',0),s.get('mus',1.))
    tone=np.ones((TS,TS,3))
    if stb:
        c=np.zeros((TS,TS,2)); cells(PP,m,.0052,77+s.get('seed',1),c)
        dots=sm(.42,.2,c[...,0])*(c[...,1]>.25)
        sc=srgb(s.get('stubcol','#3a2c24')); shade=bm*stb
        tone*=1-shade[...,None]*.5*(1-lin(srgb('#8d8a92')))*.62
    # веснушки, родинки, шрамы, морщины — на холсте лица
    XY=np.stack([X,Y],-1)
    wr=Sheet()
    if age>0:
        for i,yy in enumerate((.135,.175,.215,.252)):
            a=age*(255 if i<3 else 160); w=rng.normal(0,.003,6)
            wr.line([(-.155+i*.012,yy+eyy-.004+w[0]),(-.08,yy+eyy+.007+w[1]),(-.02,yy+eyy+.001+w[2]),(.03,yy+eyy+.002+w[3]),(.09,yy+eyy+.008+w[4]),(.15-i*.012,yy+eyy-.004+w[5])],.001,.001,a*rng.uniform(.6,1),40,.0055)
        for sd in(-1,1):
            for i in range(4):
                a0=.5-i*.33+rng.normal(0,.05); L=.045+.02*rng.random(); x0=ex+er*1.18; 
                wr.line([(sd*x0,eyy+.006-i*.01),(sd*(x0+L*.5),eyy+.006-i*.01+L*.5*np.sin(a0)*.8),(sd*(x0+L),eyy+.006-i*.01+L*np.sin(a0))],.003,.0008,220*age,12)
            wr.line([(sd*.018,eyy+.065),(sd*.022,eyy+.09),(sd*.017,eyy+.125)],.001,.001,230*age,14,.005)
            for i in range(2): wr.line([(sd*(ex-er*.9),eyy-.05-i*.013),(sd*ex,eyy-.068-i*.016),(sd*(ex+er),eyy-.052-i*.012)],.0008,.0008,150*age,20,.004)
            wr.line([(sd*(mw+.008),my+.004),(sd*(mw+.018),my-.03),(sd*(mw+.014),my-.06)],.003,.001,170*age,14)
    fold=wr.get(XY,.0012)*front
    fr=Sheet()
    for i in range(int(260*s.get('freckles',0))):
        x=rng.normal(0,.12); y=eyy-.10+rng.normal(0,.045)-abs(x)*.05
        if abs(x)>.27 or (abs(abs(x)-ex)<er and abs(y-eyy)<er*.7): continue
        fr.dot(x,y,rng.uniform(.0014,.0042),rng.uniform(90,235),rng.uniform(.7,1.2))
    for i in range(s.get('moles',3)):
        fr.dot(rng.uniform(-.24,.24),rng.uniform(my-.08,eyy+.2),rng.uniform(.002,.0038),240)
    mel+=.55*fr.get(XY,.0007)*front
    scar=np.zeros((TS,TS)); scarN=np.zeros((TS,TS))
    if s.get('scars'):
        sh=Sheet()
        for sc_ in s['scars']: sh.line(sc_['p'],.002,.002,255,30,sc_.get('w',.009))
        scar=sh.get(XY,.0012)*front; scarN=sh.get(XY,.003)*front
    # поры
    c2=np.zeros((TS,TS,2)); cells(PP,m,.0085,5,c2); c3=np.zeros((TS,TS,2)); cells(PP,m,.0045,9,c3)
    pz=np.clip(.35+.9*g(ax,.11)*g(Y-(tip[1]+.02),.09)+.6*g(ax-.14,.08)*g(Y-(eyy-.12),.07)+.4*g(Y-(eyy+.17),.08),0,1.3)*(1-.8*g(ax-ex,.08)*g(Y-eyy,.05))
    pore=sm(.42,.1,c2[...,0])*pz*s.get('pores',1)
    # ---- губы
    lp=sm(.12,.42,lipm)*front**.3
    ln=Sheet()
    for i in range(110):
        x=rng.uniform(-mw,mw)*.94; k=1.05+rng.normal(0,.06); up=rng.random()<.45
        y0=my+(.004 if up else -.004); y1=(lipU[1]+.004) if up else lipD[1]-.004
        ln.line([(x,y0),(x*k,(y0*.4+y1*.6)),(x*k*1.02,y1)],.0022,.0004,rng.uniform(80,220),8)
    lips=ln.get(XY,.0006)*lp
    # ---- брови
    br=s.get('brow',{}); BS=Sheet(); Bh=[]
    bx0,bx1=ex-er*br.get('in',1.0),ex+er*br.get('out',1.62)
    by=eyy+er*br.get('y',1.05); arch=er*br.get('arch',.34); th=er*br.get('th',.36); ang=er*br.get('ang',.22)
    path=lambda u:(bx0+(bx1-bx0)*u,by+ang*(u-.0)*1.0+arch*np.sin(np.clip(u*1.06,0,1)*np.pi)**1.0-ang*1.6*max(0,u-.62)**1.4-(.28*er)*max(0,u-.7))
    thick=lambda u:th*(.62+.38*sm(0,.25,u))*(1-.80*sm(.5,1,u)); soft=lambda u:thick(u)*(.12+.88*sm(-.02,.30,u))
    under=Sheet()
    for sd in(-1,1):
        up=[path(u) for u in np.linspace(0,1,30)]
        poly=[(sd*x,y+soft(u)*.40) for u,(x,y) in zip(np.linspace(0,1,30),up)]+[(sd*x,y-soft(u)*.40) for u,(x,y) in list(zip(np.linspace(0,1,30),up))[::-1]]
        under.d.polygon([px(*v) for v in poly],fill=255)
        for i in range(int(330*br.get('dens',1))):
            u=rng.beta(1.05,1.15)
            if rng.random()>.10+.90*sm(-.02,.34,u): continue
            x,y=path(u); hh=thick(u); v=rng.uniform(-.5,.5)*(.55+.45*sm(0,.2,u)+.25*(rng.random()<.1))
            dirn=(1.35-2.2*u if u<.35 else .58-.75*(u-.35))-.5*(v>.2)*(u>.12)+br.get('ang',.22)*.4+rng.normal(0,.13)
            L=er*(.34+.22*rng.random())*(1-.25*u)*(.75+.25*sm(0,.2,u))*br.get('len',1)
            p0=np.array([x+rng.normal(0,.002),y+v*hh]); p1=p0+L*.5*np.array([np.cos(dirn),np.sin(dirn)]); p2=p1+L*.5*np.array([np.cos(dirn-.5),np.sin(dirn-.5)])
            BS.line([(sd*a,b_) for a,b_ in (p0,p1,p2)],.0024,.0004,rng.uniform(110,235),8)
            Bh.append((sd,p0,p1,p2))
    bu=under.get(XY,.009)*front*br.get('fill',.5); bh=BS.get(XY,.0005)*front
    # ---- цвет
    skin=lin(srgb(s['skin']))*s.get('tan',.80); skin=skin*(1-s.get('grey',.17))+(skin@np.array([.3,.59,.11]))*s.get('grey',.17)*1.02; col=skin*np.exp(-np.clip(h,-.2,2)[...,None]*HB*1.0-np.clip(mel,-.15,3)[...,None]*ML)
    col*=tone
    lipc=lin(srgb(s.get('lip','#b0665a'))); lf=np.clip(1+.10*f2+.06*f3,.6,1.4)[...,None]
    col=col*(1-lp[...,None]*.82)+lipc*lf*lp[...,None]*.82
    seam=Sheet()
    seam.line([(-mw*1.02,A[MC][1]-.001),(-mw*.5,my+.002),(0,my-.001),(mw*.5,my+.002),(mw*1.02,A[MC][1]-.001)],.003,.003,255,50,.006)
    sl=seam.get(XY,.0016)*front; col*=1-.62*sl[...,None]*np.array([.75,1,1])
    col*=1-lips[...,None]*np.array([.12,.2,.2])
    col*=1-fold[...,None]*np.array([.16,.30,.32])
    col*=1-pore[...,None]*np.array([.07,.13,.14])
    if stb:
        k=(dots*shade)[...,None]*.8; col=col*(1-k)+lin(sc)*k
    if s.get('scars'):
        sk=srgb(s.get('scarcol','#d99a86')); col=col*(1-scar[...,None]*.7)+lin(sk)*scar[...,None]*.7
    if s.get('nosecol'):
        nz_=np.sqrt((ax/.062)**2+((Y-(tip[1]-.004))/.040)**2)+.05*f2; k=np.clip(sm(1.08,.86,nz_)*sm(tip[2]-.10,tip[2]-.05,Z),0,1)[...,None]*s.get('nosea',.9); col=col*(1-k)+lin(srgb(s['nosecol']))*(1+.25*f3)[...,None]*k
    if s.get('under'):   # кожа под шерстью
        k=furmask(s,PP,NN,ey,tip,mw,lipU,lipD,lipm,mk['ear'],f1,f2)[...,None]*.88; col=col*(1-k)+lin(srgb(s['under']))*(np.clip(.8+.35*f3+.15*f2,.2,1.5)*(1+1.6*mk['ear']))[...,None]*k
    bc_=lin(srgb(br.get('col','#3a281c')))
    col=col*(1-bu[...,None])+(bc_*1.2+col*.12)*bu[...,None]
    col=col*(1-bh[...,None]*.94)+bc_*bh[...,None]*.94
    hs=s.get('hair'); scalp=0.
    phi=np.arctan2(ax,PP[...,2]+.01)
    if hs:
        # край волос: та же линия, что у шапки волос (headwear.ts), с висками и пушком
        line=hs.get('front',.30)+(hs.get('low',-.12)-hs.get('front',.30))*sm(.75,1.5,phi)-.1*sm(1.9,2.8,phi)
        v=Y-line+.012*f2+.010*f3; st1=np.zeros((TS,TS)); Q=PP.copy(); Q[...,1]*=.16; vnoise(Q,m,.012,2,.6,311,st1)
        k=(np.clip(sm(.006,.044,v+.009*st1)*(.95+.06*st1),0,1)*(1-mk['ear']))[...,None]*hs.get('a',.97); scalp=k[...,0]
        col=col*(1-k)+lin(srgb(hs['col']))*(.55+.25*st1[...,None])*k
    bd=s.get('beard')
    if bd:
        k=np.clip(bm**.8*(.86+.16*f3+.1*f2),0,1)[...,None]*bd.get('fill',.72)
        col=col*(1-k)+lin(srgb(bd['col']))*np.clip(.5+.3*f3+.1*f2,.15,1)[...,None]*k
    for q_ in s.get('paint',[]):
        sh=Sheet(); 
        for l in q_['lines']: sh.line(l,q_.get('w0',.01),q_.get('w1',.006),255,24,q_.get('wm',.014))
        k=(sh.get(XY,.0016)*front*np.clip(.92+.25*f3+.15*f2,0,1))[...,None]*q_.get('a',.85); col=col*(1-k)+lin(srgb(q_['col']))*k
    for q_ in s.get('soot',[]):   # мазок сажи: (x, y), полуоси, наклон, плотность
        c_,s_=np.cos(q_[4]),np.sin(q_[4]); u_,v_=(X-q_[0]),(Y-q_[1]); d_=np.sqrt(((u_*c_+v_*s_)/q_[2])**2+((v_*c_-u_*s_)/q_[3])**2)+.22*f2+.10*f3
        k=(sm(1.15,.35,d_)*front*np.clip(.75+.35*f3,0,1)*(1-lp))[...,None]*q_[5]; col=col*(1-k)+lin(srgb('#2b2624'))*k
    # под веками и в складках кровь ближе — тени тёплые
    a_=np.clip(aoT,0,1)[...,None]; warm=a_**np.array([.80,.96,1.02])
    sh_=warm/(.97)
    col=col*np.clip(sh_,0,1.03)
    # щель между губами: там, где губа смотрит вниз или прямо вверх, света нет
    slit=lp*np.maximum(sm(.80,.99,-NN[...,1]),sm(.90,1.,NN[...,1])); col=col*(1-.75*slit[...,None]*np.array([.9,1.,1.]))
    col=fill(col); col=np.clip(col,0,1)
    # ---- рельеф: высоты в мерах головы → нормаль
    H=-.0009*pore-.0005*sm(.5,.05,c3[...,0])*pz+.00028*f3-.0042*fold-.0013*lips-.003*sl+.0012*scarN*(1)-.0022*scar*.0
    H+=.0013*bh+.0016*bu
    if stb: H+=.0009*dots*bm*stb
    H=fill(H)
    # размер текселя на коже — чтобы наклон был настоящим
    du=np.linalg.norm(np.gradient(PP,axis=1),axis=-1); dv=np.linalg.norm(np.gradient(PP,axis=0),axis=-1)
    du=np.clip(fill(du),2e-4,.01); dv=np.clip(fill(dv),2e-4,.01)
    k=s.get('relief',1.0)
    nx=-np.gradient(H,axis=1)/du*k; ny=np.gradient(H,axis=0)/dv*k
    lim=lambda q:np.tanh(q/1.2)*1.2
    nx,ny=lim(nx),lim(ny); nz=1/np.sqrt(1+nx**2+ny**2); nx*=nz;ny*=nz
    # блеск: лоб, нос, губы маслянистее; щетина, брови матовые
    gl=.5+.16*g(ax,.09)*g(Y-(tip[1]+.03),.12)+.10*g(ax,.16)*g(Y-(eyy+.18),.09)+.30*lp-.16*bm*(stb>0)-.2*np.clip(bu+bh,0,1)-.10*mk['cheek']+.05*f2-.12*pore
    # блеск меньше 0,2 — место закрыто от неба: ни отражений, ни света по краю (realhead.ts)
    gl=np.clip(gl*(1-scalp),.22,1)*sm(.25,.62,aoT)*(1-slit)
    gl=fill(np.clip(gl,0,1))
    teethstrip(col,nx,ny,gl,s)
    down=lambda q:q.reshape(TS//2,2,TS//2,2,*q.shape[2:]).mean((1,3))
    img=(np.clip(enc(down(col)),0,1)*255+.5).astype(np.uint8)
    nrm=np.stack([down(nx)*.5+.5,down(ny)*.5+.5,down(gl)],-1); nrm=(np.clip(nrm,0,1)*255+.5).astype(np.uint8)
    # ---- вершины: затенение того, чего нет в развёртке (ноздри, изнанка век и губ, полость рта)
    ui=np.clip((vuv[:,0]*TS-.5).astype(int),0,TS-1); vi=np.clip(((1-vuv[:,1])*TS-.5).astype(int),0,TS-1)
    vc=np.clip(aoV/np.maximum(.08,aoT[vi,ui]),0,1)[:,None]**np.array([1.,1,1] if s.get('under') else [.7,1,1.1]); vc=np.repeat(vc[:,:1],1,1)*1. if vc.shape[1]==1 else vc
    cv=INNER; vc[cv]=np.array([.20,.045,.04])*np.clip(aoV[cv],.12,1)[:,None]
    for h,v in tv.items():
        z=P[v][:,2]; k=sm(z.min()-.02,z.max(),z)[:,None]; vc[v]=(np.array([.52,.50,.48]) if 'teeth' in h else np.array([.20,.052,.048]))*(.05+.95*k**1.6)
    nk=m&(PP[...,1]<-.34)&(PP[...,2]>-.05)&(bm<.05); skN=np.median(col[nk],0) if nk.sum()>200 else skin*.93
    hx='#%02x%02x%02x'%tuple((np.clip(enc(skN*[.96,.84,.76]),0,1)*255).round().astype(int))
    return dict(hex=hx,A=A,P=P,N=N,Nn=Nn,vc=vc,img=img,nrm=nrm,ey=ey,spec=s,brows=Bh,bm=bm,S=S,O=O,mw=mw,my=my,tip=tip,lipU=lipU,lipD=lipD,chin=A[CHIN],PP=PP,NN=NN,m=m,rng=rng,ear=M['ear'][vid],aoT=aoT,lipm=lipm,earT=mk['ear'])
# угол рта: крайняя по x вершина линии рта
_l=mag(['mouth/mouth-upperlip-volume-incr']); _d=mag(['mouth/mouth-lowerlip-volume-incr'])
LIP=np.maximum(_l,_d)
MC=max([i for i in hv if LIP[i]>.0 and NEU[i][0]>0 and abs(NEU[i][1]-NEU[474][1])<.12 and NEU[i][2]>1.1],key=lambda i:NEU[i][0])
def look(r,yaw,size=520,span=1.25,cy=-.02,eyecol='#4a6a86'):
    """Быстрый просмотр: форма + кожа + рельеф, без движка."""
    P=r['P'];t=tris; ss=2;S=size*ss; c,s=np.cos(yaw),np.sin(yaw)
    rot=lambda q:np.stack([q[...,0]*c-q[...,2]*s,q[...,1],q[...,0]*s+q[...,2]*c],-1)
    p=rot(P); q=np.stack([S/2+p[:,0]/span*S,S/2-(p[:,1]-cy)/span*S,p[:,2]],1)
    zb=np.full((S,S),-1e9); ib=np.full((S,S),-1,np.int64); bc=np.zeros((S,S,3)); raster(q,t,S,S,zb,ib,bc)
    m=ib>=0; tt=t[ib[m]]; b=bc[m]; ip=lambda a:sum(a[tt[:,k]]*b[:,k:k+1] for k in range(3))
    uv=ip(vuv); W=r['img'].shape[0]
    smp=lambda T_:np.stack([ndi.map_coordinates(T_[...,k].astype(float),[(1-uv[:,1])*W-.5,uv[:,0]*W-.5],order=1,mode='nearest') for k in range(3)],1)/255
    col=lin(smp(r['img']))*ip(r['vc']); nm=smp(r['nrm'])
    n=ip(r['N']); n/=np.linalg.norm(n,axis=1,keepdims=True)
    # касательная: по азимуту
    tx=np.c_[n[:,2],np.zeros(len(n)),-n[:,0]]; tx/=np.maximum(1e-6,np.linalg.norm(tx,axis=1,keepdims=True)); ty=np.cross(n,tx)
    a=nm[:,0:1]*2-1; b2=nm[:,1:2]*2-1; n=n*np.sqrt(np.clip(1-a*a-b2*b2,.05,1))+tx*a+ty*b2; n=rot(n)
    img=np.tile(lin(np.array([.56,.65,.7])),(S,S,1)); out=np.zeros_like(col)
    vdir=np.array([0,0,1.])
    for L,I in(((-.5,.6,.75),2.1),((.9,.15,.3),.5)):
        L=np.array(L);L=L/np.linalg.norm(L); d=n@L; w=np.array([.35,.12,.06]); dif=np.clip((d[:,None]+w)/(1+w),0,1)**(1+w)
        h=L+vdir;h/=np.linalg.norm(h); sp=np.clip(n@h,0,1); rgh=.62-.32*nm[:,2]; e=2/rgh**4-2; sp=(e+2)/8*sp**e*.028*np.clip(d,0,1)
        out+=I*(col*dif+sp[:,None])
    out+=col*(.34+.12*n[:,1:2]); img[m]=out
    zz=zb.copy()
    # глаза
    for ec,er in r['ey']:
        e=rot(ec[None])[0]; yy,xx=np.mgrid[0:S,0:S]; X=(xx-S/2)/S*span; Y=-(yy-S/2)/S*span+cy
        d2=(X-e[0])**2+(Y-e[1])**2; R=er*.985; k=d2<R*R; z=np.where(k,e[2]+np.sqrt(np.maximum(0,R*R-d2)),-9); k&=z>zz
        nx=(X-e[0])/R;ny=(Y-e[1])/R;nz=np.sqrt(np.maximum(0,1-nx*nx-ny*ny)); nn=np.stack([nx,ny,nz],-1)[k]
        f=rot(np.array([[0,0,1.]]))[0]; cs=nn@f; an=np.arccos(np.clip(cs,-1,1)); ir=lin(srgb(eyecol)); cc=np.tile(lin(np.array([.90,.86,.83])),(len(nn),1))
        cc=np.where((an<.50)[:,None],ir*(.6+1.1*sm(.5,.2,an))[:,None],cc); cc*=(1-.75*np.exp(-((an-.5)/.05)**2))[:,None]; cc=np.where((an<.21)[:,None],.01,cc)
        lid=np.clip(.35+.65*sm(.75,-.1,nn[:,1]),0,1)
        L=np.array([-.5,.6,.75]);L/=np.linalg.norm(L); sh=.45+1.4*np.clip(nn@L,0,1); hh=L+vdir;hh/=np.linalg.norm(hh); sp=np.clip(nn@hh,0,1)**900*3
        img[k]=cc*(sh*lid)[:,None]+sp[:,None]
    img=img.reshape(size,ss,size,ss,3).mean((1,3)); img=img/(1+img*.18)*1.05
    return (np.clip(enc(img),0,1)*255).astype(np.uint8)
# ------------------------------------------------------------------ волоски: ресницы, брови, борода
def teethstrip(col,nx,ny,gl,s):
    """Зубы: 14 в ряд, у десны уже и темнее, между ними тень; сверху — десна. Клыки острее у зверя."""
    r0,r1=int(TS*(1-ROW[1]))-2,int(TS*(1-ROW[0]))+2; c0,c1=int(TS*TEETH[0])-3,int(TS*TEETH[1])+3
    v=(1-(np.arange(r0,r1)+.5)/TS-ROW[0])/(ROW[1]-ROW[0]); u=((np.arange(c0,c1)+.5)/TS-TEETH[0])/(TEETH[1]-TEETH[0]); U,VV=np.meshgrid(u,v)
    w=np.cumsum([8.8,6.6,7.6,7.4,7.5,9,9]); e=np.r_[-w[::-1],0,w]; e=(e-e[0])/(e[-1]-e[0])
    k=np.clip(np.searchsorted(e,U,side='right')-1,0,13); x=(U-e[k])/(e[k+1]-e[k])*2-1; rng=np.random.default_rng(s.get('seed',1)); tone=rng.uniform(.93,1.03,14)[k]
    gum=.74+.16*np.abs(x)**2.2; old=float(np.clip(s.get('age',.5)*1.1,0,1)); iv=np.array([.80,.74,.60])*(1-old)+np.array([.66,.56,.38])*old
    if s.get('fur'): iv=np.array([.70,.62,.44])
    body=(1-.55*sm(.72,1.,np.abs(x)))*(1-.28*sm(.45,.78,VV))*(1-.18*sm(.12,0,VV))*tone; c=iv*body[...,None]
    c=c*(1-.92*sm(.80,.97,np.abs(x))[...,None]); g_=sm(gum-.03,gum+.03,VV)[...,None]; c=c*(1-g_)+np.array([.42,.13,.12])*(.75+.25*(1-np.abs(x)))[...,None]*g_
    col[r0:r1,c0:c1]=c; nx[r0:r1,c0:c1]=.45*x*np.abs(x); ny[r0:r1,c0:c1]=0; gl[r0:r1,c0:c1]=.85
def furmask(s,P,N,ey,tip,mw,lipU,lipD,lipm,ear,f1,f2):
    """Где на лице растёт шерсть: по краям лица гуще, вокруг глаз, на носу и губах — голая кожа. cover 0…1."""
    c=s.get('fur',{}).get('cover',.5); ax=np.abs(P[...,0]); Y=P[...,1]; ex,eyy,er=abs(ey[0][0][0]),ey[0][0][1],ey[0][1]; g=lambda v,w:np.exp(-(v/w)**2)
    d=np.sqrt((ax/.255)**2+((Y-.03)/.285)**2)+.045*f1+.03*f2                     # от середины лица к краю
    a=sm(1.02-.50*c,1.16-.42*c,d); a=np.maximum(a,sm(lipD[1]-.01,lipD[1]-.05,Y)*(1-g(ax,.012)*.0)); a=np.maximum(a,sm(-.05,-.2,P[...,2]))
    if c>.6: a=np.maximum(a,.9*sm(tip[1]+.02,tip[1]+.09,Y)*np.maximum(sm(.030,.055,ax),sm(eyy+.03,eyy+.10,Y))*(c-.4)*1.6)
    a=a*(1-.98*np.clip(1.5*g(ax-ex,er*1.7)*g(Y-eyy,er*.95),0,1)); a=a*(1-sm(.10,.3,lipm))*(1-.95*g(ax,.055)*sm(tip[1]-.05,tip[1]-.03,Y)*sm(eyy+.03,eyy-.03,Y))
    return np.clip(np.maximum(a,.97*ear),0,1)*sm(-.56,-.48,Y)
def strands(r):
    s=r['spec']; rng=np.random.default_rng(s.get('seed',1)+500); out=[]  # (p0,p1,p2,side,col,width,vid,both)
    A,P,N=r['A'],r['P'],r['N']; from scipy.spatial import cKDTree
    ok=np.where(~INNER)[0]; tree=cKDTree(P[ok])
    br=s.get('brow',{}); hair=srgb(br.get('col','#3a281c'))
    lidv=[]   # корень верхней ресницы держится за ту точку века, что движется как край века
    bl=MD['blink']*r['S']; t6=cKDTree(np.c_[P[ok],bl[vid][ok]*3])
    lash=srgb(s['lash']) if 'lash' in s else np.clip(hair*.5,.03,.55)
    # ресницы: корни по краю века
    for gi,(vs,_) in enumerate(LASH):
        ec,er=r['ey'][gi//2]; upper=gi%2==1; p=A[vs]; d=np.linalg.norm(p-ec,axis=1); low_=d<np.quantile(d,.42); base=p[low_]; db=bl[vs][low_]
        az=np.arctan2(base[:,0]-ec[0],base[:,2]-ec[2]); o=np.argsort(az); az=az[o]; base=base[o]; db=db[o]
        n=int((74 if upper else 36)*s.get('lashes',1)); sd=np.sign(ec[0])
        for i in range(n):
            u=(i+.5+rng.normal(0,.25))/n; a=np.interp(u,[0,1],[az[0],az[-1]]); q=np.array([np.interp(a,az,ndi.uniform_filter1d(base[:,c],5)) for c in range(3)])
            rad=q-ec; rad/=np.linalg.norm(rad); out_=np.clip(sd*np.sin(a)*1.6,-1,1)  # к внешнему уголку длиннее
            L=er*(.36+.15*out_)*(1 if upper else .45)*s.get('lashlen',1)*rng.uniform(.7,1.15)*(1-.35*abs(2*u-1)**4); tw=.10*np.sin(i*1.9+gi)+rng.normal(0,.10); fan=np.array([np.sin(a*1.35+tw)*1.35,0,np.cos(a)]); fan/=np.linalg.norm(fan)
            up=np.array([0,1. if upper else -1.,0]); q=q-rad*er*.02; lidv.append(t6.query(np.r_[q,3*np.array([np.interp(a,az,db[:,c]) for c in range(3)])])[1])
            m=q+fan*L*.60+up*L*(.02 if upper else .16); t=m+fan*L*.34+up*L*(.36 if upper else .22)+np.array([tw*.35*L,0,0])
            side=np.cross(up,fan); out.append((q,m,t,side/np.linalg.norm(side),lash*rng.uniform(.8,1.2),.0017 if upper else .0011,None,1))
    def put(p0,d,L,col,w,curl,lift,nrm):
        d=d-nrm*(d@nrm); d/=max(1e-6,np.linalg.norm(d)); p1=p0+d*L*.5+nrm*L*lift; d2=d+curl; d2=d2-nrm*(d2@nrm)*.6; d2/=np.linalg.norm(d2); p2=p1+d2*L*.5+nrm*L*lift*.2
        side=np.cross(d,nrm); out.append((p0-nrm*.002,p1,p2,side/np.linalg.norm(side),col,w,None,0))
    # брови
    zf=lambda x,y:None
    PP,NN,m=r['PP'],r['NN'],r['m']; front=(NN[...,2]>.1)&m; ij=np.argwhere(front[::2,::2])*2; xy=PP[ij[:,0],ij[:,1]]; t2=cKDTree(xy[:,:2])
    for k,(sd,p0,p1,p2) in enumerate(r['brows']):
        if k%max(1,int(round(1/br.get('hair3d',.8)))) : continue
        _,q=t2.query([sd*p0[0],p0[1]]); a=xy[q]; n=NN[ij[q][0],ij[q][1]]; L=np.linalg.norm(p1-p0)+np.linalg.norm(p2-p1); d=np.array([sd*(p1-p0)[0],(p1-p0)[1],0])
        tone=rng.uniform(.75,1.35)
        put(a,d,L*br.get('long',1),np.clip(hair*tone,0,1),.0021*br.get('wide',1)*rng.uniform(.7,1.2),np.array([sd*.5,-.35,0]),br.get('lift',.10),n)
    # борода
    bd=s.get('beard')
    if bd:
        dens=r['bm']; w=dens*(m); area=np.linalg.norm(np.cross(np.gradient(PP,axis=1),np.gradient(PP,axis=0)),axis=-1)*m; area=np.minimum(area,np.quantile(area[m],.995))
        pr=(w**1.7*area).ravel(); pr/=pr.sum(); n=bd.get('n',640); pick=rng.choice(len(pr),n,p=pr); c1=srgb(bd['col']); c2=srgb(bd.get('col2',bd['col'])); my,mw,chin=r['my'],r['mw'],r['chin']; tip=r['tip']; gd=np.stack([ndi.gaussian_filter(rng.normal(0,1,(TS,TS)),TS*.006)*TS*.021 for _ in range(3)],-1)
        for q in pick:
            j,i=divmod(q,TS); a=PP[j,i]; nn=NN[j,i]; x,y,z=a
            mus=y>r['lipU'][1]-.02 and abs(x)<mw*1.4
            if mus: d=np.array([np.sign(x)*(.75+1.2*abs(x)/mw),-.75,.1]); L=bd.get('mus',bd['len']*.8)
            else:
                down=np.array([-x*.35,-1,.12+.5*np.exp(-((y-chin[1])/.06)**2)]); d=down; L=bd['len']*(1+bd.get('chin',.5)*np.exp(-(x/.13)**2)*sm(my-.03,my-.12,y))*(1-.55*sm(my-.02,my+.16,y))
            d=d+gd[j,i]*bd.get('clump',.28)+rng.normal(0,bd.get('mess',.10),3); k=rng.random(); k=k*.6+.4*float(np.clip(.5+gd[j,i,0]*.5,0,1)); col=np.clip((c1*(1-k)+c2*k)*rng.uniform(.8,1.2),0,1)
            put(a,d,L*rng.uniform(.65,1.25)*(.35+.65*dens[j,i]),col,bd.get('w',.0030)*rng.uniform(.8,1.2),np.array([-x*.8,-.5,.0])*bd.get('curl',.6)+rng.normal(0,bd.get('curlr',.15),3),bd.get('lift',.16),nn)
    fu=s.get('fur')
    if fu:
        f0=np.zeros((TS,TS)); vnoise(PP,m,.10,3,.5,s.get('seed',1)*31+7,f0); fm=furmask(s,PP,NN,r['ey'],r['tip'],r['mw'],r['lipU'],r['lipD'],r['lipm'],r['earT'],f0,f0*0)*m
        area=np.linalg.norm(np.cross(np.gradient(PP,axis=1),np.gradient(PP,axis=0)),axis=-1)*m; area=np.minimum(area,np.quantile(area[m],.995)); X,Y,Z=PP[...,0],PP[...,1],PP[...,2]; ax=np.abs(X); phi=np.arctan2(ax,Z+.01)
        ln=fu.get('front',.27)+(-.10-fu.get('front',.27))*sm(.75,1.5,phi)-.15*sm(1.9,2.8,phi); sc=sm(-.015,.03,Y-ln+.02*f0)*(1-r['earT'])*m*(1-.85*sm(.29,.33,ax)*sm(-.16,-.10,Z)*sm(.10,.05,Z))
        gd=np.stack([ndi.gaussian_filter(rng.normal(0,1,(TS,TS)),TS*.006)*TS*.021 for _ in range(3)],-1); cs=[srgb(c) for c in fu['col']]   # тёмная, средняя, светлая
        def lay(w,n,Lf,wd,lift,fall,mane,short=0):
            pr=(w*area).ravel(); pr/=pr.sum()
            for q in rng.choice(len(pr),n,p=pr):
                j,i=divmod(q,TS); a=PP[j,i]; nn=NN[j,i]; x,y,z=a; ax_=abs(x); top=sm(.10,.30,y); sg=np.sign(x)
                if mane: d=np.array([x*(1.1-.9*sm(.22,.32,ax_)),.35*top*sm(-.1,.25,z)-1.25*(1-top)-.8*sm(-.15,-.35,z),-1.15*sm(-.38,-.1,z)])
                else:
                    low=sm(.02,-.16,y); d=np.array([sg*(.35+1.5*sm(.06,.2,ax_)*(1-low*.6)),.55*top-.85*low-.15,-.55*sm(.1,.24,ax_)]); 
                    if ax_<.07 and y>r['tip'][1]: d=np.array([x*3,1.0,-.2])
                d=d+gd[j,i]*fu.get('clump',.3)+rng.normal(0,.14,3); k=np.clip(.45+.55*f0[j,i]+rng.normal(0,.16),0,1); lt=0 if mane else sm(-.02,-.22,y)*.75+.35*np.exp(-((ax_-.2)/.05)**2)*np.exp(-((y+.05)/.08)**2)
                if not mane and y>.08: k=max(k,.38)   # на лбу без чёрных «палочек»: волос чуть темнее подшёрстка
                if short: k=.35+.65*k; d=d+rng.normal(0,.10,3)
                c=cs[0]*(1-k)+cs[1]*k; c=c*(1-lt)+cs[2]*lt; e_=(.35+.65*sm(.25,.95,w[j,i])) if mane else 1; L=Lf(x,y,z)*rng.uniform(.65,1.25)*(.55+.45*e_)*(1-.6*r['earT'][j,i]); put(a,d,L,np.clip(c*rng.uniform(.8,1.2),0,1),wd*e_*rng.uniform(.8,1.25),np.array([x*.3,-fall,-.1]),lift,nn)
        lay(fm*(1-sc*.85)*(1-r['earT']),fu.get('n',1500),lambda x,y,z:fu.get('len',.05)*(.72+.28*sm(.05,.22,abs(x))+.55*sm(-.05,-.25,y)),fu.get('w',.0050),.20,.35,False)
        # подшёрсток: короткий и густой на лбу и скулах — между длинными волосами не видно голой кожи
        lay(fm*(1-sc*.5)*(.25+sm(.06,.14,Y))*(1-r['earT']),fu.get('down',2600),lambda x,y,z:fu.get('len',.05)*.55,fu.get('w',.0050)*.72,.12,.30,False,1)
        # уши: развёртка видит только одну их сторону, поэтому корни берём прямо с треугольников — к кончику и назад, внутри реже
        te=tris[(r['ear'][tris].min(1)>.5)&~cavtri]; q0,q1,q2=(P[te[:,k]] for k in range(3)); cr=np.cross(q1-q0,q2-q0); ar=np.linalg.norm(cr,axis=1); nt=cr/np.maximum(ar,1e-9)[:,None]
        up=np.array([.2,1.,-.25])/np.linalg.norm([.2,1.,-.25]); cm=(q0+q1+q2)/3; al=np.abs(nt@up)                # на самом краю волоску некуда лечь — там он торчал бы иглой
        we=ar*np.where(nt[:,2]>.15,.35,1.)*sm(-.17,-.08,cm[:,1])*sm(.75,.5,al)
        for q in rng.choice(len(te),fu.get('ears',1500),p=we/we.sum()):
            u,v=np.sort(rng.random(2)); a=q0[q]*u+q1[q]*(v-u)+q2[q]*(1-v); k=np.clip(.35+rng.normal(0,.22)-.45*sm(.16,.30,a[1]),-.5,1); c=cs[1]*(1-abs(k))+(cs[2] if k>0 else cs[0])*abs(k)
            put(a,np.array([np.sign(a[0])*.2,1.,-.25])+rng.normal(0,.09,3),fu.get('len',.05)*rng.uniform(.55,.95),np.clip(c*rng.uniform(.8,1.2),0,1),fu.get('w',.0050)*rng.uniform(.95,1.45),np.array([0,.1,-.1]),.02,nt[q])
    ha=s.get('hair') or {}
    if ha.get('edge'):   # пушок по линии роста: тонкие короткие волоски, чтобы край был не нарисован
        f0=np.zeros((TS,TS)); vnoise(PP,m,.03,3,.5,s.get('seed',1)*17+3,f0); X,Y,Z=PP[...,0],PP[...,1],PP[...,2]; phi=np.arctan2(np.abs(X),Z+.01); ln=ha['front']+(ha['low']-ha['front'])*sm(.75,1.5,phi)-.1*sm(1.9,2.8,phi)
        area=np.linalg.norm(np.cross(np.gradient(PP,axis=1),np.gradient(PP,axis=0)),axis=-1)*m; area=np.minimum(area,np.quantile(area[m],.995))
        v=Y-ln+.010*f0; w=np.exp(-((v-.006)/.013)**2)*sm(1.42,1.15,phi)*(ndi.maximum_filter(r['earT'],9)<.05)*m*area; pr=w.ravel()/w.sum(); hc=srgb(ha['col'])
        for q in rng.choice(len(pr),ha['edge'],p=pr):
            j,i=divmod(q,TS); a=PP[j,i]; x,y,z=a; k=sm(.75,1.5,phi[j,i]); d=np.array([np.sign(x)*(.25+.5*abs(x))*(1-k),1.0*(1-k)-.35*k,-.15-1.1*k])+rng.normal(0,.22,3); e_=sm(-.016,.012,v[j,i])
            put(a,d,(.020+.050*e_)*rng.uniform(.6,1.3),np.clip(hc*rng.uniform(.6,1.2),0,1),.0016+.0022*e_,np.array([0,.1*(1-k)-.3*k,-.5]),.10,NN[j,i])
    for sd,x,L,up in s.get('fangs',[]):
        y0=(r['lipU'][1]+r['my'])/2 if not up else (r['lipD'][1]+r['my'])/2; _,q=t2.query([sd*x,y0]); a=xy[q]; n=NN[ij[q][0],ij[q][1]]; dy=1 if up else -1; iv=srgb('#e9dfc6')
        T_=np.array([1,0,-n[0]/max(.3,n[2])]); T_/=np.linalg.norm(T_)
        for u in np.linspace(-1,1,7):
            h=1-abs(u)**1.6*.62; p0=a+n*(.004+.004*(1-u*u))+T_*u*.0085-np.array([0,dy*.010,0]); e=p0+np.array([0,dy*L*h,0])-T_*u*.0075+n*.002
            out.append((p0,(p0*.45+e*.55)+n*.003,e,T_,iv*(.80+.25*(1-abs(u-.2))),.0085,None,0))
    P0=np.array([o[0] for o in out]); vidx=ok[tree.query(P0)[1]]; vidx[:len(lidv)]=ok[np.array(lidv)]
    return out,vidx
def skull(r,nu=64,nv=48):
    """Череп без ушей как высота над осью: азимут × высота (для волос и шлемов)."""
    P=r['P']; keep=np.array([r['ear'][t].max()<.02 and not c for t,c in zip(tris,cavtri)]); W,H=nu*4,nv*4
    th=np.arctan2(P[:,0],P[:,2]+.01); t=tris[keep]; rad=np.hypot(P[:,0],P[:,2]+.01); Y0,Y1=-.62,.452
    q=np.c_[(th/np.pi*.5+.5)*W,(P[:,1]-Y0)/(Y1-Y0)*(H-1),rad]
    a=q[t]; wr=(a[:,:,0].max(1)-a[:,:,0].min(1))>W/2
    zb=np.full((H,W),-1e9); ib=np.full((H,W),-1,np.int64); bc=np.zeros((H,W,3)); raster(q,t[~wr],W,H,zb,ib,bc)
    for sh in(-1,1):
        pts=q[t[wr]].copy(); lo=pts[:,:,0]<W/2; pts[:,:,0]=np.where(lo,pts[:,:,0]+W,pts[:,:,0]); pts[:,:,0]-= W*(sh>0)
        raster(pts.reshape(-1,3),np.arange(len(pts)*3).reshape(-1,3),W,H,zb,ib,bc)
    z=np.where(zb>-1,zb,np.nan); tri3=np.concatenate([z,z,z],1); idx=np.isnan(tri3)
    nn=ndi.distance_transform_edt(idx,return_distances=False,return_indices=True); f=tri3[nn[0],nn[1]]
    g=ndi.gaussian_filter(np.where(idx,f,tri3),4); f=np.where(idx,g,tri3); f=ndi.gaussian_filter(f,1.2)[:,W:2*W]
    return f[2::4,::4][:nv,:nu],(Y0,Y1)
EU,EW=27,17   # сетка глазного яблока: азимут ±100°, высота ±64°
def eyegrid(r):
    """Сколько неба видит глазное яблоко между веками — мягкая тень век на белке."""
    t=tri([F[k] for k in hf]); out=[]
    az,el=np.meshgrid(np.linspace(-100,100,EU)*np.pi/180,np.linspace(-64,64,EW)*np.pi/180); d=np.stack([np.sin(az)*np.cos(el),np.sin(el),np.cos(az)*np.cos(el)],-1).reshape(-1,3)
    for c,er in r['ey']:
        near=t[(np.linalg.norm(r['A'][t]-c,axis=-1)<er*3).any(1)]
        out.append(np.clip(ao(c+d*er*.985,d,r['A'],near,240,300,c,er*6,er*.05),0,1))
    return np.array(out)
def q16(a,k): return np.clip(np.round(np.asarray(a)*k),-32767,32767).astype('<i2').tobytes()
UVK=1.3
def pack_base(path):
    can={}; dup=np.array([can.setdefault(int(v),k) for k,v in enumerate(vid)])
    parts=[np.array([NV,len(tris),len(MORPH)],'<u4').tobytes(),tris.astype('<u2').tobytes(),(vuv/UVK*65536).round().astype('<u2').tobytes(),dup.astype('<u2').tobytes()]
    ear=np.where(M['ear'][vid]>.35)[0]
    for n in MORPH:
        d=MD[n][vid]; i=np.where(np.linalg.norm(d,axis=1)>.0015)[0]
        parts+=[np.array([len(i)],'<u4').tobytes(),i.astype('<u2').tobytes(),q16(d[i],16000)]
    parts+=[np.array([len(ear)],'<u4').tobytes(),ear.astype('<u2').tobytes()]
    # длины выровнять: каждый кусок дополняется до 4 байт
    out=b''
    for p in parts: out+=p+b'\0'*(-len(p)%4)
    open(path,'wb').write(out); return len(out)
def pack(r,path):
    out,vi=strands(r); sk,yr=skull(r); e=r['ey']
    head=dict(eyes=[[*(c.round(5).tolist()),round(float(q),5)] for c,q in e],scale=r['S'].round(6).tolist(),mw=round(float(r['mw']),4),my=round(float(r['my']),4),tip=r['tip'].round(4).tolist(),chin=r['chin'].round(4).tolist(),lip=[round(float(r['lipU'][1]),4),round(float(r['lipD'][1]),4)],y=list(yr),sk=list(sk.shape),strands=len(out),lashes=sum(1 for o in out if o[7]),open=r['spec'].get('open',.13),skin=r['hex'],eye=r['spec'].get('eye',{}),beard=bool(r['spec'].get('beard')),uvk=UVK,eg=[EU,EW],hair=r['spec'].get('hair',{}).get('col'),**({'coat':r['spec']['coat']} if 'coat' in r['spec'] else {}))
    h=json.dumps(head,separators=(',',':')).encode(); h+=b' '*(-len(h)%4)
    S3=np.array([np.r_[o[0],o[1],o[2]] for o in out]); sd=np.array([o[3] for o in out]); cl=np.array([o[4] for o in out]); wd=np.array([o[5] for o in out])
    parts=[np.array([len(h)],'<u4').tobytes(),h,q16(r['P'],40000),(np.sqrt(np.clip(r['vc'],0,1))*255).round().astype('u1').tobytes(),q16(sk,40000),q16(S3,40000),np.clip((sd*127).round(),-127,127).astype('i1').tobytes(),(cl*255).round().astype('u1').tobytes(),np.clip((wd*20000).round(),1,255).astype('u1').tobytes(),vi.astype('<u2').tobytes(),(eyegrid(r)*255).round().astype('u1').tobytes()]
    o=b''
    for p in parts: o+=p+b'\0'*(-len(p)%4)
    open(path+'.bin','wb').write(o)
    img=r['img'].copy(); nr=r['nrm'].copy(); img[-12:,:12]=255; nr[-12:,:12]=(128,128,60)
    Image.fromarray(img).save(path+'.webp',quality=86,method=6); Image.fromarray(nr).save(path+'-n.webp',quality=88,method=6)
    return len(o)
