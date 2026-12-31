# Волчья голова оборотня: форма — поле расстояний, окрас по месту, шерсть — волосками по ходу роста
from bake import *
import fast_simplification
from skimage.measure import marching_cubes
from scipy.spatial import cKDTree
V=lambda *a:np.array(a,float)
def smin(a,b,k): h=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
def smax(a,b,k): return -smin(-a,-b,k)
def ell(p,c,r,rx=0,ry=0,rz=0):
    q=p-V(*c)
    if ry: s,t=np.sin(ry),np.cos(ry); q=np.stack([q[...,0]*t-q[...,2]*s,q[...,1],q[...,0]*s+q[...,2]*t],-1)
    if rx: s,t=np.sin(rx),np.cos(rx); q=np.stack([q[...,0],q[...,1]*t-q[...,2]*s,q[...,1]*s+q[...,2]*t],-1)
    if rz: s,t=np.sin(rz),np.cos(rz); q=np.stack([q[...,0]*t-q[...,1]*s,q[...,0]*s+q[...,1]*t,q[...,2]],-1)
    r=V(*r); k0=np.linalg.norm(q/r,axis=-1); k1=np.linalg.norm(q/r**2,axis=-1); return k0*(k0-1)/np.maximum(k1,1e-6)
def cap(p,a,b,ra,rb):
    a,b=V(*a),V(*b); d=b-a; h=np.clip(((p-a)@d)/(d@d),0,1); return np.linalg.norm(p-a-h[...,None]*d,axis=-1)-(ra+(rb-ra)*h)
class Wolf:
    def __init__(w,s):
        w.s=s; g=s.get('g',{}); w.L=g.get('snout',1.); w.W=g.get('width',1.)
        w.zt=.44+.30*w.L      # кончик морды
        w.er=.050*g.get('eye',1.); w.yaw=g.get('yaw',.40); w.E=V(g.get('ex',.140),g.get('ey',.078),.30); w.noeye=True
        q=V(np.sin(w.yaw),0,np.cos(w.yaw)); ts=np.linspace(-.14,.08,111); f=w.field(w.E+q*ts[:,None]); w.E=w.E+q*np.interp(-.58*w.er,f,ts); w.noeye=False
    def ym(w,z): return np.interp(z,[.10,.24,.45,w.zt],[-.155,-.152,-.140,-.112])  # линия рта
    def gap(w,z): return np.interp(z,[.22,.30,w.zt],[.0,.004,.006])+w.s.get('maw',0)*np.interp(z,[.2,w.zt],[0,.05])
    def eyeang(w,p):
        q=p-w.E; s,c=np.sin(w.yaw),np.cos(w.yaw); x=q[...,0]*c-q[...,2]*s; z=q[...,0]*s+q[...,2]*c; rho=np.linalg.norm(q,axis=-1)
        return np.arctan2(x,z),np.arctan2(q[...,1],np.hypot(x,z)),rho
    def edge(w,az):
        A=.92; h=np.sqrt(np.clip(1-(az/A)**2,0,1)); c=.02+.30*az; o=w.s.get('open',1.); return c+.46*o*h,c-.36*h
    def field(w,p):
        p=p.copy(); p[...,0]=np.abs(p[...,0]); W=w.W; zt=w.zt; z=p[...,2]
        d=ell(p,(0,.075,-.07),(.285*W,.27,.31))
        d=smin(d,ell(p,(0,.10,.13),(.20*W,.17,.19)),.10)
        d=smin(d,ell(p,(.185*W,-.075,.05),(.13,.165,.19)),.10)      # жевательные мышцы и скулы
        d=smin(d,ell(p,(.165*W,-.02,.215),(.075,.06,.10)),.06)
        d=smin(d,ell(p,(.115,.158,.235),(.085,.036,.075),rz=.28),.045)   # надбровья
        d=smin(d,cap(p,(0,.045,.24),(0,-.022,zt-.055),.098,.050),.075)      # спинка морды
        d=smin(d,cap(p,(.060,-.052,.28),(.036,-.062,zt-.045),.074,.046),.045) # губы и подушечки усов
        d=smin(d,cap(p,(.0,-.24,-.13),(0,-.62,-.10),.26,.315),.14)
        d=smax(d,-ell(p,(0,.17,.30),(.028,.07,.15)),.05)                      # бороздка по лбу
        d=smax(d,-(ell(p,(.115,.045,.365),(.030,.045,.085),ry=-.3)),.045)     # впадина перед глазом
        jaw=cap(p,(.055,-.185,.12),(.022,-.158,zt-.105),.066,.036); jaw=smin(jaw,cap(p,(0,-.205,.10),(0,-.170,zt-.12),.062,.034),.05)
        up=smax(d,w.ym(z)-p[...,1]+w.gap(z)*.5,.010); lo=smax(smin(jaw,d,.05),p[...,1]-w.ym(z)+w.gap(z)*.5,.010)
        k=np.clip((z-.20)/.05,0,1); d=np.where(z<.20,smin(d,jaw,.06),smin(up,lo,.0008)*k+smin(d,jaw,.06)*(1-k))
        # полость рта
        d=smax(d,-ell(p,(0,w.ym(.42)-.012,.40),(.045,.020,.22)),.012)
        d=smin(d,ell(p,(0,-.030,zt-.020),(.050,.037,.034)),.012)              # мочка носа
        d=smax(d,-ell(p,(.030,-.040,zt+.004),(.013,.010,.018),ry=.5),.007)
        d=smax(d,-cap(p,(.036,-.047,zt-.004),(.050,-.052,zt-.022),.005,.004),.005)
        d=smax(d,-cap(p,(0,-.058,zt+.010),(0,-.100,zt-.002),.004,.004),.006)
        if getattr(w,'noeye',False): return d
        # глазница, яблоко и веки
        az,el,rho=w.eyeang(p); d=smin(d,np.maximum(rho-w.er*1.10,-9),.030); d=smax(d,-(rho-w.er*1.045),.006); u,l=w.edge(az)
        # Разрез век: клин по направлению взгляда
        q=p-w.E; fw=q[...,0]*np.sin(w.yaw)+q[...,2]*np.cos(w.yaw)
        out=np.maximum(np.maximum((el-u),(l-el)),np.abs(az)-.92)*w.er; out=np.where(fw>0,np.maximum(out,rho-w.er*1.75),1)
        d=smax(d,-out,.006)
        return d
    def grad(w,P,e=.004):
        N=np.stack([w.field(P+np.eye(3)[k]*e)-w.field(P-np.eye(3)[k]*e) for k in range(3)],-1); return N/np.maximum(1e-9,np.linalg.norm(N,axis=-1,keepdims=True))
def fnoise(P,cell,seed,oct=3):
    o=np.zeros((1,len(P))); vnoise(P[None],np.ones((1,len(P)),bool),cell,oct,.55,seed,o); return o[0]
def coat(w,P,N,seed=5):
    """Окрас по месту: тёмный верх, светлые щёки, губы и горло, маска у глаз, пятна над бровями."""
    s=w.s; D,M,Lt,Tn=[lin(srgb(c)) for c in s['coat']]; x,y,z=np.abs(P[:,0]),P[:,1],P[:,2]; f=fnoise(P,.07,seed); f2=fnoise(P,.018,seed+3,2); zt=w.zt
    g=lambda v,q:np.exp(-(v/q)**2); mixc=lambda c,t,k:c*(1-np.clip(k,0,1)[:,None])+t*np.clip(k,0,1)[:,None]
    c=np.repeat(M[None],len(P),0)
    c=mixc(c,D,.85*sm(.10,.75,N[:,1]+.18*f)*sm(.34,.10,z)+.55*sm(-.1,-.35,z)*sm(-.1,.2,y))
    c=mixc(c,Tn,.75*sm(.45,.95,N[:,1]+.12*f)*sm(.26,.40,z)+.5*g(x-.24,.09)*g(y-.02,.11)*sm(.0,.12,z))
    c=mixc(c,Lt,.92*sm(-.045,-.085,y+.010*f)*sm(.20,.34,z)+.9*sm(-.02,-.13,y+.03*f-.10*(x-.2))*sm(-.12,.08,z)*sm(.38,.24,z)+.85*sm(-.17,-.24,y+.03*f))
    c=mixc(c,Lt,.8*g(x-.112,.032)*g(y-.196,.020)*sm(.12,.2,z)*s.get('spots',1))
    c=mixc(c,D,.7*g(x,.022)*g(y-.17,.10)*sm(.1,.2,z)+.35*g(x,.03)*sm(.32,.42,z)*sm(.5,.9,N[:,1]))
    az,el,rho=w.eyeang(np.c_[x,y,z]); k=lin(srgb('#0d0a0a')); r=rho/w.er
    u,l=w.edge(az); ob=np.maximum(np.maximum(el-u,l-el),np.abs(az)-.92); ob=np.where(r<1.6,ob,9); c=mixc(c,D*.6,.7*g(r-1.0,.55)); c=mixc(c,k,sm(.30,.16,ob+.05*f2))
    # слёзная дорожка от внутреннего уголка вдоль морды
    t=np.clip((z-.34)/.10,0,1); c=mixc(c,D*.5,.8*g(x-(.105-.03*t),.016)*g(y-(.052-.03*t),.018)*sm(.31,.35,z)*sm(.47,.40,z))
    lipm=sm(.030,.012,np.abs(y-w.ym(z)))*sm(.19,.25,z); c=mixc(c,k,.95*lipm)
    nose=sm(.012,-.002,ell(np.c_[x,y,z],(0,-.032,zt-.018),(.054,.041,.040))); c=mixc(c,lin(srgb(s.get('nose','#120e10'))),nose)
    ins=(sm(.0,.5,np.abs(N[:,1]))*sm(w.gap(z)*.5+.006,w.gap(z)*.5-.001,np.abs(y-w.ym(z)))*sm(.24,.30,z)*(x<.055)); c=mixc(c,lin(srgb('#5a1a1c')),ins)
    bare=np.clip(nose*1.5+sm(.34,.24,ob)+1.0*sm(.018,.010,np.abs(y-w.ym(z)))*sm(.2,.26,z)+ins*2,0,1)
    return np.clip(c*(1+.10*f+.08*f2)[:,None],0,1),bare
def ears(w,sd,nt=14,nf=8):
    s=w.s; B=V(.178*w.W,.285,-.055); H=.30*s.get('ear',1.); a=V(.26,1,-.12); a/=np.linalg.norm(a); f=V(.42,.02,1.); f-=a*(f@a); f/=np.linalg.norm(f); wd=np.cross(a,f)
    if wd[0]<0: wd=-wd
    pos=[];col=[];t_=[];inn=[]
    D,M,Lt,Tn=[lin(srgb(c)) for c in s['coat']]; pk=lin(srgb('#5b4642'))
    for side in(0,1):
        for i in range(nt+1):
            t=i/nt; W=.108*(1-t**2.1)**.62*(1-.10*np.exp(-(t/.14)**2)); W=max(W,.004)
            for j in range(nf+1):
                u=j/nf*2-1; cup=.72*W*(1-t*.45); p=B+a*(H*t-.035)+wd*W*u*(1-.10*side)-f*cup*(1-u*u)+a*.012*(1-u*u)*(t>.98)-f*(0 if side else .014*(1-abs(u)**4))
                p=p-f*.05*t*t; pos.append(p); inn.append(side)
                c=(pk*(1-.6*(1-u*u)*(1-t*.5)))*(.9) if side else (D*.75+M*.25)*(1-.35*t)+D*.35*t
                col.append(c)
    n=(nt+1)*(nf+1)
    for side in(0,1):
        for i in range(nt):
            for j in range(nf):
                q=side*n+i*(nf+1)+j; T1=[(q,q+nf+1,q+1),(q+1,q+nf+1,q+nf+2)]
                t_+=T1 if not side else [(x,z,y) for x,y,z in T1]
    pos=np.array(pos); 
    for i in range(nt):   # кромка
        for j in(0,nf):
            q=i*(nf+1)+j; r=q+n; e=[(q,r,q+nf+1),(r,r+nf+1,q+nf+1)]; t_+=e if j else [(x,z,y) for x,y,z in e]
    t_=np.array(t_)
    fn=np.cross(pos[t_[:,1]]-pos[t_[:,0]],pos[t_[:,2]]-pos[t_[:,0]]); out=np.array([(-f) if inn[x[0]]==0 and inn[x[2]]==0 else f for x in t_]); 
    if (np.einsum('ij,ij->i',fn[:nt*nf*2],out[:nt*nf*2])).mean()<0: t_=t_[:,[0,2,1]]
    if sd<0: pos=pos*V(-1,1,1); t_=t_[:,[0,2,1]]
    return pos,np.array(col),t_,np.array(inn),(B*V(sd,1,1),a*V(sd,1,1),f*V(sd,1,1),wd*V(sd,1,1),H)
def tooth(at,d,L,r,bend,n=6):
    d=V(*d);d/=np.linalg.norm(d);u=np.cross(d,[0,0,1.]);u/=np.linalg.norm(u);v=np.cross(d,u);P=[];C=[]
    for t in(0,.4,.75):
        c=V(*at)+d*L*t+V(0,0,-1)*bend*t*t; k=r*(1-t*.75)
        for i in range(n): a=i/n*2*np.pi; P.append(c+(u*np.cos(a)+v*np.sin(a)*1.25)*k); C.append(lin(srgb('#b7a27c'))*(1-t)+lin(srgb('#efe6d0'))*t)
    P.append(V(*at)+d*L+V(0,0,-1)*bend); C.append(lin(srgb('#f4eedd'))); T=[]
    for k in range(2):
        for i in range(n): a,b=k*n+i,k*n+(i+1)%n; T+=[(a,b,a+n),(b,b+n,a+n)]
    T+=[(2*n+i,2*n+(i+1)%n,3*n) for i in range(n)]; T=np.array(T); P=np.array(P)
    c=P.mean(0); fn=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]); 
    if np.einsum('ij,ij->i',fn,P[T].mean(1)-c).mean()<0: T=T[:,[0,2,1]]
    return P,np.array(C),T
def build(s):
    w=Wolf(s); rng=np.random.default_rng(s.get('seed',1)); h=.0092; lo=V(-.47,-.60,-.46); n=(np.array([.94,1.12,.46+w.zt+.06])/h).astype(int)+1
    # половина головы (x>0), вторая — зеркало
    gx=lo[0]+h*np.arange(n[0]); gy=lo[1]+h*np.arange(n[1]); gz=lo[2]+h*np.arange(n[2]); F_=np.empty(n)
    for i,x in enumerate(gx): g=np.stack(np.meshgrid([x],gy,gz,indexing='ij'),-1); F_[i]=w.field(g)[0]
    v,t,_,_=marching_cubes(F_,0,spacing=(h,)*3); v+=lo; t=t[:,::-1]
    fn=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]]); G=w.grad(v[t].mean(1))
    if np.einsum('ij,ij->i',fn,G).mean()<0: t=t[:,::-1]
    keep=~((v[t].mean(1)[:,1]<-.50)); t=t[keep]
    # спрятанное внутри черепа (яблоко изнутри) не нужно
    v,t=fast_simplification.simplify(v.astype('f4'),t.astype('i4'),target_count=s.get('tris',11000),agg=3); v=v.astype(float)
    e=w.field(v); v-=w.grad(v)*np.clip(e,-.01,.01)[:,None]
    used=np.unique(t); mp=-np.ones(len(v),int); mp[used]=np.arange(len(used)); v=v[used]; t=mp[t]
    N=w.grad(v)
    # развёртка: угол вокруг оси морды × глубина
    ax=lambda z:np.interp(z,[-.3,.2,w.zt],[.0,-.02,-.05])
    U=np.arctan2(v[:,0],v[:,1]-ax(v[:,2]))/(2*np.pi)+.5; VV=.17+.81*np.clip((v[:,2]+.42)/(w.zt+.46),0,1)
    tu=U[t]; wrap=tu.max(1)-tu.min(1)>.5; ex={}; vid_=list(range(len(v))); uu=list(U)
    for k in np.where(wrap)[0]:
        for c in range(3):
            q=t[k,c]
            if U[q]<.5:
                if q not in ex: ex[q]=len(vid_); vid_.append(q); uu.append(U[q]+1)
                t[k,c]=ex[q]
    vid_=np.array(vid_); P=v[vid_]; N=N[vid_]; uv=np.c_[uu,VV[vid_]]; hn=len(P)
    # ---- картинки
    TS=1024; zb=np.full((TS,TS),-1e9); ib=np.full((TS,TS),-1,np.int64); bc=np.zeros((TS,TS,3)); rad=np.hypot(P[:,0],P[:,1])
    for sh in(0,-1): raster(np.c_[(uv[:,0]+sh)*TS-.5,(1-uv[:,1])*TS-.5,rad],t,TS,TS,zb,ib,bc)
    m=ib>=0; tt=t[ib[m]]; b=bc[m]; Pt=sum(P[tt[:,k]]*b[:,k:k+1] for k in range(3)); Nt=sum(N[tt[:,k]]*b[:,k:k+1] for k in range(3)); Nt/=np.linalg.norm(Nt,axis=1,keepdims=True)
    ct,bt=coat(w,Pt,Nt,s.get('seed',1)); allP=[P];allT=[t]; near=ndi.distance_transform_edt(~m,return_distances=False,return_indices=True)
    # шерстинки в рисунке: вытянутый вдоль роста шум
    r1=rng.normal(0,1,(TS,TS)); st=ndi.gaussian_filter(r1,(7,1.1),mode='wrap'); st/=st.std(); r2=ndi.gaussian_filter(rng.normal(0,1,(TS,TS)),(14,2.6),mode='wrap'); r2/=r2.std(); fur=.65*st+.5*r2
    bareT=np.zeros((TS,TS)); bareT[m]=bt; bareT=bareT[near[0],near[1]]; c=np.zeros((TS,TS,3)); c[m]=ct; c=c[near[0],near[1]]
    grain=np.zeros((TS,TS)); PP=np.zeros((TS,TS,3)); PP[m]=Pt; cc=np.zeros((TS,TS,2)); cells(PP,m,.0065,3,cc); grain=sm(.15,.6,cc[...,0])
    c=c*np.where(bareT[...,None]>.5,(.75+.35*grain)[...,None],np.clip(.72+.30*fur,.25,1.5)[...,None])
    H=np.where(bareT>.5,.0022*grain,.0016*fur); du=np.linalg.norm(np.gradient(PP,axis=1),axis=-1); dv=np.linalg.norm(np.gradient(PP,axis=0),axis=-1); du=np.clip(np.where(m,du,.002),4e-4,.01); dv=np.clip(np.where(m,dv,.002),4e-4,.01)
    nx=np.tanh(-np.gradient(H,axis=1)/du)*.8; ny=np.tanh(np.gradient(H,axis=0)/dv)*.8; nz=1/np.sqrt(1+nx*nx+ny*ny); down=lambda q:q.reshape(512,2,512,2,*q.shape[2:]).mean((1,3))
    img=(np.clip(enc(down(c)),0,1)*255+.5).astype(np.uint8); gl=np.where(bareT>.5,.88,.18); nrm=(np.clip(np.stack([down(nx*nz)*.5+.5,down(ny*nz)*.5+.5,down(gl)],-1),0,1)*255+.5).astype(np.uint8)
    # ---- уши, зубы, язык
    vc=[None]; UVs=[uv]; kind=[np.zeros(hn,int)]; Ns=[N]; off=hn; earI=[]; info=[]; W0=(.004,.004)
    def add(P_,C_,T_,kd):
        nonlocal off
        NN=np.zeros_like(P_); fn=np.cross(P_[T_[:,1]]-P_[T_[:,0]],P_[T_[:,2]]-P_[T_[:,0]]); [np.add.at(NN,T_[:,k],fn) for k in range(3)]; NN/=np.maximum(1e-9,np.linalg.norm(NN,axis=1,keepdims=True))
        allP.append(P_);allT.append(T_+off);vc.append(C_);UVs.append(np.tile(W0,(len(P_),1)));kind.append(np.full(len(P_),kd));Ns.append(NN);off+=len(P_)
    for sd in(1,-1):
        p,cl,tr,inn,inf=ears(w,sd); earI.append((off,p,inn)); add(p,cl,tr,1); info.append(inf)
    zt=w.zt; k=s.get('fang',1.)
    for sd in(1,-1):
        yb=lambda z:w.ym(z)
        add(*tooth((sd*.050,yb(zt-.10)+.018,zt-.095),(sd*.10,-1,.05),.078*k,.0125,.018),0)
        for i,(x,z,l) in enumerate([(.012,.032,.022),(.027,.040,.024),(.038,.055,.028)]): add(*tooth((sd*x,yb(zt-z)+.012,zt-z),(0,-1,.05),l,.0062,.002,5),0)
        for i in range(4): z=zt-.165-i*.055; add(*tooth((sd*(.062+i*.011),yb(z)+.012,z),(sd*.05,-1,0),.024+.004*(i%2)+.003*i,.0085,.004,5),0)
        add(*tooth((sd*.040,yb(zt-.12)-.016,zt-.065-.045),(sd*.10,1,.10),.066*k,.0105,.012),2)
        for i in range(3): z=zt-.175-i*.055; add(*tooth((sd*(.050+i*.010),yb(z)-.014,z),(sd*.05,1,0),.026+.004*i,.0075,.004,5),2)
    # язык
    a=np.linspace(0,np.pi*2,11)[:-1]; TP=[];TC=[]
    for i,q in enumerate(np.linspace(0,1,9)):
        z=.22+(zt-.15-.22)*q; W_=.036*np.sqrt(max(.02,1-max(0,(q-.72)/.29)**2)); y=w.ym(z)-w.gap(z)*.5-.004
        TP+= [(np.cos(x)*W_,y+np.sin(x)*.012-.004*abs(np.cos(x))*0-.006*np.exp(-(np.cos(x)*W_/.008)**2)*(np.sin(x)>0),z) for x in a]; TC+=[lin(srgb('#9a4a4c'))*(.45+.55*q)]*10
    TT=[]; 
    for i in range(8):
        for j in range(10): A,B=i*10+j,i*10+(j+1)%10; TT+=[(A,B,A+10),(B,B+10,A+10)]
    TP=np.array(TP);TT=np.array(TT); cn=TP.mean(0); fn=np.cross(TP[TT[:,1]]-TP[TT[:,0]],TP[TT[:,2]]-TP[TT[:,0]])
    if np.einsum('ij,ij->i',fn,(TP[TT].mean(1)-cn)*V(1,1,0)).mean()<0: TT=TT[:,[0,2,1]]
    add(TP,np.array(TC),TT,2)
    P=np.concatenate(allP);T_=np.concatenate(allT);N=np.concatenate(Ns);uv=np.concatenate(UVs);kd=np.concatenate(kind)
    eyeT=[];
    A_=ao(P,N,P,T_); vc[0]=np.clip(A_[:hn]**.9,.12,1)[:,None]**np.array([.85,1,1.05]); 
    for i in range(1,len(vc)): vc[i]=vc[i]*np.clip(A_[kd.size and sum(len(q) for q in allP[:i]):][:len(vc[i])],.25,1)[:,None]
    vc=np.concatenate(vc)
    # ---- мимика
    x=np.abs(P[:,0]); Q=np.c_[x,P[:,1],P[:,2]]; sd=np.sign(P[:,0]); hd=kd==0; hd&=np.arange(len(P))<hn
    def lids(k):
        az,el,rho=w.eyeang(Q); u,l=w.edge(az); sh=l+.05; fall=sm(2.1,1.15,rho/w.er)*sm(1.15,.75,np.abs(az)); f=np.where(el>sh,np.clip((u-sh),0,2)*np.exp(-np.clip(el-u,0,9)/.55),0)*k*fall*hd
        e2=el-f; # точка на той же сфере
        s_,c_=np.sin(w.yaw),np.cos(w.yaw); X=np.cos(e2)*np.sin(az)*rho; Z=np.cos(e2)*np.cos(az)*rho; Y=np.sin(e2)*rho; R=np.c_[X*c_+Z*s_,Y,-X*s_+Z*c_]+w.E; d=R-Q; d[fall*hd<=0]=0; d[:,0]*=np.where(sd==0,1,sd); return d
    def jaw(a):
        pv=V(0,-.13,.08); wt=np.where(kd==2,1.,0); y=P[:,1]-w.ym(P[:,2]); wt=np.where(hd,sm(.004,-.004,y)*sm(.10,.27,P[:,2])*sm(-.34,-.24,P[:,1]),wt); q=P-pv; r=np.c_[q[:,0],q[:,1]*np.cos(a)-q[:,2]*np.sin(a),q[:,1]*np.sin(a)+q[:,2]*np.cos(a)]; return (r-q)*wt[:,None]
    def earsback(a):
        d=np.zeros_like(P)
        for (o,p,_),(B,ax_,f,wd,H) in zip(earI,info):
            q=p-B; h=np.clip((q@ax_)/H,0,1); d[o:o+len(p)]=-f*(np.sin(a)*H*h)[:,None]*1.-ax_*((1-np.cos(a))*H*h)[:,None]
        return d
    g=lambda v,q:np.exp(-(v/q)**2); snarl=np.zeros_like(P); ka=(sm(.0,.05,P[:,1]-w.ym(P[:,2]))+.4)*g(P[:,1]-w.ym(P[:,2])-.02,.05)*sm(.26,.38,P[:,2])*hd*(P[:,1]>w.ym(P[:,2])); snarl[:,1]=.022*ka*np.clip(x/.05,0,1); 
    br=g(x-.10,.09)*g(P[:,1]-.16,.05)*sm(.12,.2,P[:,2])*hd; snarl[:,1]-=.020*br; snarl[:,2]+=.008*br
    noear=np.zeros_like(P)
    for (o,p,_),(B,ax_,f,wd,H) in zip(earI,info): noear[o:o+len(p)]=(B-ax_*.12)-p
    MO=[lids(1.),snarl+lids(.30)+earsback(.55),jaw(.42)+snarl*.7+earsback(.35),lids(.75)+earsback(.8),jaw(.16)+lids(.25),noear]
    # ---- шерсть
    area=np.linalg.norm(np.cross(P[T_[:,1]]-P[T_[:,0]],P[T_[:,2]]-P[T_[:,0]]),axis=1); ht=(T_.max(1)<hn); C0=P[T_].mean(1); X,Y,Z=np.abs(C0[:,0]),C0[:,1],C0[:,2]
    den=np.where(ht,1.,0)*(1+1.6*sm(.25,.40,Z)+.7*sm(.05,.2,Z))*sm(-.55,-.47,Y)*sm(-.44,-.36,Z+.0*Y)
    _,b0=coat(w,C0,np.where(ht[:,None],N[T_].mean(1),0)+1e-6); den*=1-b0
    pr=area*den; nS=s.get('n',7000); pk=rng.choice(len(T_),nS,p=pr/pr.sum()); r=rng.random((nS,2)); fl=r.sum(1)>1; r[fl]=1-r[fl]; ba=np.c_[1-r.sum(1),r]
    R=sum(P[T_[pk][:,k]]*ba[:,k:k+1] for k in range(3)); Nr=sum(N[T_[pk][:,k]]*ba[:,k:k+1] for k in range(3)); Nr/=np.linalg.norm(Nr,axis=1,keepdims=True)
    cr,_=coat(w,R,Nr,s.get('seed',1)); X,Y,Z=np.abs(R[:,0]),R[:,1],R[:,2]; sg=np.sign(R[:,0])
    ruff=sm(.22,.31,X)*sm(.24,.05,Y)*sm(.24,.06,Z); throat=sm(-.17,-.27,Y)*sm(.34,.10,Z)
    d=np.c_[sg*(.25+.9*ruff+.25*sm(.05,.2,X)),.25*sm(.05,.3,Y)*sm(.4,.1,Z)-.75*ruff-1.1*throat-.25*sm(.0,-.1,Y),-1.0+.35*throat+.25*ruff]
    # вокруг глаз шерсть расходится от глаза
    E2=np.c_[w.E[0]*sg,np.full(nS,w.E[1]),np.full(nS,w.E[2])]; q=R-E2; rr=np.linalg.norm(q,axis=1); ke=sm(2.6,1.3,rr/w.er)[:,None]; d=d*(1-ke*.7)+q/rr[:,None]*ke*1.0
    L=.030+.030*sm(.42,.20,Z)+.035*sm(.18,.0,Z)+.115*ruff+.10*throat-.012*sm(.36,.5,Z); L*=1-.55*ke[:,0]; L*=s.get('long',1.)
    wdt=.0048+.0032*sm(.4,.15,Z)+.0030*ruff; lift=.16+.12*sm(.3,.05,Z)+.22*ruff
    out=[]; gd=np.stack([fnoise(R,.035,70+k,2) for k in range(3)],1)
    d=d+gd*.22+rng.normal(0,.09,(nS,3)); D_=lin(srgb(s['coat'][0]))
    for i in range(nS):
        nn=Nr[i]; q=d[i]-nn*(d[i]@nn); q/=max(1e-6,np.linalg.norm(q)); l=L[i]*rng.uniform(.7,1.25); p0=R[i]-nn*.003; p1=p0+q*l*.5+nn*l*lift[i]; q2=q+V(0,-.35*ruff[i]-.2*throat[i],0); q2/=np.linalg.norm(q2); p2=p1+q2*l*.5+nn*l*(lift[i]*.15-.10)
        sidev=np.cross(q,nn); cc_=cr[i]*rng.uniform(.75,1.3); 
        if rng.random()<.14: cc_=cc_*.4+D_*.5
        out.append((p0,p1,p2,sidev,cc_,wdt[i]*rng.uniform(.8,1.25)))
    # уши: короткая шерсть по спинке и краю, длинная светлая — внутри
    Lt=lin(srgb(s['coat'][2]))
    for (o,p,inn),(B,ax_,f,wd,H) in zip(earI,info):
        k=0
        for _ in range(s.get('near',330)):
            j=rng.integers(0,len(p)//2); a_=p[j]; h_=((a_-B)@ax_)/H; u=((a_-B)@wd)/.11; nn=-f; q=ax_*.8+wd*np.sign(u)*.35*abs(u)+rng.normal(0,.12,3); q/=np.linalg.norm(q); l=(.055-.025*h_)*rng.uniform(.7,1.2)
            a_=a_+rng.normal(0,.010,3)*V(1,1,.3); p1=a_+q*l*.5+nn*l*.10; p2=p1+q*l*.5-nn*l*.05; out.append((a_,p1,p2,np.cross(q,nn),(D_*.8+lin(srgb(s['coat'][1]))*.2)*rng.uniform(.7,1.3),.0075))
        for _ in range(150):
            t_=rng.uniform(.0,.62); e=rng.choice([-1,1])*rng.uniform(.45,1); W_=.10*(1-t_**2.1)**.62; a_=B+ax_*(H*t_-.03)+wd*W_*e*.92; q=ax_*.75-wd*e*.55+f*.30+rng.normal(0,.12,3); q/=np.linalg.norm(q); l=rng.uniform(.06,.12)*(1-.4*t_); p1=a_+q*l*.5+f*l*.05; p2=p1+(q+ax_*.3)*l*.45; out.append((a_,p1,p2,np.cross(q,f),Lt*rng.uniform(.7,1.05),.0065))
    ok=np.arange(len(P)); tr=cKDTree(P); vi=tr.query(np.array([o[0] for o in out]))[1]
    return dict(w=w,s=s,P=P,N=N,T=T_,uv=uv,vc=vc,img=img,nrm=nrm,MO=MO,out=out,vi=vi,ear=np.where(kd==1)[0])
def pack(r,path):
    P,T_,uv=r['P'],r['T'],r['uv']; w=r['w']; s=r['s']; pad=lambda ps:b''.join(p+b'\0'*(-len(p)%4) for p in ps); K=30000
    can={}; dup=np.array([can.setdefault(tuple(np.round(p,6)),k) for k,p in enumerate(P)])
    ps=[np.array([len(P),len(T_),len(r['MO'])],'<u4').tobytes(),T_.astype('<u2').tobytes(),(np.clip(uv*32768,0,65535)).round().astype('<u2').tobytes(),dup.astype('<u2').tobytes()]
    for d in r['MO']:
        i=np.where(np.linalg.norm(d,axis=1)>.0012)[0]; ps+=[np.array([len(i)],'<u4').tobytes(),i.astype('<u2').tobytes(),q16(d[i],16000)]
    ps+=[np.array([0],'<u4').tobytes()]; open(path+'-base.bin','wb').write(pad(ps))
    out=r['out']; E=w.E; head=dict(kind='wolf',eyes=[[float(E[0]),float(E[1]),float(E[2]),w.er],[-float(E[0]),float(E[1]),float(E[2]),w.er]],yaw=w.yaw,uvk=2,scale=[1,1,1],mw=.12,my=-.14,tip=[0,-.03,w.zt],chin=[0,-.2,w.zt-.1],lip=[-.1,-.17],y=[-.62,.452],sk=[1,1],strands=len(out),lashes=0,skin=s['coat'][1],eye=s['eye'],beard=False,hair=s['coat'][0],coat=s['coat'])
    h=json.dumps(head,separators=(',',':')).encode(); h+=b' '*(-len(h)%4)
    S3=np.array([np.r_[o[0],o[1],o[2]] for o in out]); sd=np.array([o[3] for o in out]); sd/=np.maximum(1e-6,np.linalg.norm(sd,axis=1,keepdims=True)); cl=np.clip(enc(np.clip(np.array([o[4] for o in out]),0,1)),0,1); wd=np.array([o[5] for o in out])
    ps=[np.array([len(h)],'<u4').tobytes(),h,q16(P,40000),(np.sqrt(np.clip(r['vc'],0,1))*255).round().astype('u1').tobytes(),q16(np.array([[.38]]),40000),q16(S3,40000),np.clip((sd*127).round(),-127,127).astype('i1').tobytes(),(cl*255).round().astype('u1').tobytes(),np.clip((wd*20000).round(),1,255).astype('u1').tobytes(),r['vi'].astype('<u2').tobytes()]
    open(path+'.bin','wb').write(pad(ps)); img=r['img'].copy(); nr=r['nrm'].copy(); img[-12:,:12]=255; nr[-12:,:12]=(128,128,60)
    Image.fromarray(img).save(path+'.webp',quality=86,method=6); Image.fromarray(nr).save(path+'-n.webp',quality=86,method=6); return len(P),len(T_),len(out)
WR={
 1:dict(seed=3,coat=['#2e2f33','#74726e','#cfc8ba','#8a7258'],eye=dict(iris='#b8791c',iris2='#f7d46a',white='#2a1a10',glow=1.15)),
 2:dict(seed=8,g=dict(snout=.86,width=1.10,eye=.96,ey=.074),coat=['#121114','#2c2a2e','#5a5558','#3a2f2a'],spots=.35,ear=.92,long=1.12,fang=1.25,maw=.25,nose='#0b090a',eye=dict(iris='#a8280c',iris2='#ff8a2a',white='#1c0f0a',glow=1.3)),
 3:dict(seed=11,g=dict(snout=1.05,width=.93,eye=1.0,ey=.080),coat=['#8f939a','#cfcdc8','#f2ede2','#b8a88e'],spots=.6,ear=1.08,long=1.15,fang=.95,eye=dict(iris='#3f7fb4',iris2='#c8ecff',white='#2a2422',glow=1.25)),
}
