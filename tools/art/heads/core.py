import numpy as np, sys, os, functools, pickle
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from load import obj,target,D
from numba import njit, prange
import tempfile
P=tempfile.gettempdir()+'/triom-mh-base.pkl'
if os.path.exists(P): V0,VT,F,FT,G=pickle.load(open(P,'rb'))
else:
    V0,VT,F,FT,G=obj(); pickle.dump((V0,VT,F,FT,G),open(P,'wb'))
T=functools.lru_cache(None)(target)
def add(V,name,w):
    if abs(w)<1e-6: return
    i,x=T(name); V[i]+=x*w
def macro(V,race,male,age,muscle=.5,weight=.5):
    """age: .1875 — ребёнок лет десяти, 0.5 — молодой, 1 — старый; race: {'caucasian':1,...}"""
    kid=min(1,max(0,(.5-age)/.3125))
    ages={'child':kid,'young':1-kid-max(0,(age-.5)*2),'old':max(0,(age-.5)*2)}
    mus={'minmuscle':max(0,1-2*muscle),'averagemuscle':1-abs(muscle-.5)*2,'maxmuscle':max(0,2*muscle-1)}
    wei={'minweight':max(0,1-2*weight),'averageweight':1-abs(weight-.5)*2,'maxweight':max(0,2*weight-1)}
    for g,gw in (('male',male),('female',1-male)):
        for a,aw in ages.items():
            if gw*aw<=0: continue
            for r,rw in race.items(): add(V,f'macrodetails/{r}-{g}-{a}',gw*aw*rw)
            for m,mw in mus.items():
                for h,hw in wei.items():
                    if mw*hw>0: add(V,f'macrodetails/universal-{g}-{a}-{m}-{h}',gw*aw*mw*hw)
body=[k for k,g in enumerate(G) if g=='body']
CUT=5.9
hf=[k for k in body if all(V0[i][1]>CUT for i in F[k])]
# только связная часть — без внутренних стенок рта: их видно не бывает
hv=np.unique([i for k in hf for i in F[k]])
def tri(faces):
    t=[]
    for f in faces:
        t.append(f[:3])
        if len(f)==4: t.append([f[0],f[2],f[3]])
    return np.array(t)
@njit(cache=True)
def raster(p,t,W,H,zb,ib,bc):
    """p: x,y пиксели, z глубина (больше — ближе)"""
    for k in range(len(t)):
        a,b,c=t[k]
        x0,y0,z0=p[a];x1,y1,z1=p[b];x2,y2,z2=p[c]
        d=(y1-y2)*(x0-x2)+(x2-x1)*(y0-y2)
        if abs(d)<1e-12: continue
        for j in range(max(0,int(np.ceil(min(y0,y1,y2)))),min(H-1,int(np.floor(max(y0,y1,y2))))+1):
            for i in range(max(0,int(np.ceil(min(x0,x1,x2)))),min(W-1,int(np.floor(max(x0,x1,x2))))+1):
                l0=((y1-y2)*(i-x2)+(x2-x1)*(j-y2))/d
                l1=((y2-y0)*(i-x2)+(x0-x2)*(j-y2))/d
                l2=1-l0-l1
                if l0<-1e-6 or l1<-1e-6 or l2<-1e-6: continue
                z=l0*z0+l1*z1+l2*z2
                if z>zb[j,i]:
                    zb[j,i]=z; ib[j,i]=k; bc[j,i,0]=l0; bc[j,i,1]=l1; bc[j,i,2]=l2
def normals(V,t):
    n=np.zeros_like(V); f=np.cross(V[t[:,1]]-V[t[:,0]],V[t[:,2]]-V[t[:,0]])
    for c in range(3): np.add.at(n,t[:,c],f)
    return n/np.maximum(1e-12,np.linalg.norm(n,axis=1,keepdims=True))
def shot(V,t,yaw,size=420,span=3.4,cy=7.2,cz=.3,ss=2,col=None):
    S=size*ss; c,s=np.cos(yaw),np.sin(yaw)
    x=V[:,0]*c-(V[:,2]-cz)*s; z=V[:,0]*s+(V[:,2]-cz)*c
    p=np.stack([S/2+x/span*S,S/2-(V[:,1]-cy)/span*S,z],1)
    zb=np.full((S,S),-1e9); ib=np.full((S,S),-1,np.int64); bc=np.zeros((S,S,3))
    raster(p,t,S,S,zb,ib,bc)
    n=normals(V,t); n=np.stack([n[:,0]*c-n[:,2]*s,n[:,1],n[:,0]*s+n[:,2]*c],1)
    m=ib>=0; tt=t[ib[m]]; b=bc[m]
    N=sum(n[tt[:,k]]*b[:,k:k+1] for k in range(3)); N/=np.linalg.norm(N,axis=1,keepdims=True)
    L=np.array([-.45,.55,.7]);L/=np.linalg.norm(L); L2=np.array([.8,.1,.35]);L2/=np.linalg.norm(L2)
    d=np.clip(N@L,0,1)*.75+np.clip(N@L2,0,1)*.2+.12+.08*N[:,1]
    img=np.full((S,S,3),(.56,.65,.7)); base=np.array([.85,.62,.5]) if col is None else sum(col[tt[:,k]]*b[:,k:k+1] for k in range(3))
    img[m]=np.clip(base*d[:,None]*1.15,0,1)
    img=img.reshape(size,ss,size,ss,3).mean((1,3))
    return (np.clip(img,0,1)**(1/1.6)*255).astype(np.uint8)
