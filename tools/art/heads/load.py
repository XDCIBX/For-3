import numpy as np, os
# Данные MakeHuman (папка data из репозитория github.com/makehumancommunity/makehuman, лицензия данных CC0)
D=os.environ.get('MH_DATA','/home/user/makehumancommunity/makehuman/makehuman/data/').rstrip('/')+'/'
def obj():
    V=[];T=[];F=[];FT=[];G=[];g=None
    for l in open(D+'3dobjs/base.obj'):
        p=l.split()
        if not p: continue
        if p[0]=='v': V.append([float(x) for x in p[1:4]])
        elif p[0]=='vt': T.append([float(x) for x in p[1:3]])
        elif p[0]=='g': g=p[1]
        elif p[0]=='f':
            a=[q.split('/') for q in p[1:]]
            F.append([int(q[0])-1 for q in a]); FT.append([int(q[1])-1 for q in a]); G.append(g)
    return np.array(V),np.array(T),F,FT,G
def target(name):
    f=D+'targets/'+name+'.target'
    I=[];X=[]
    for l in open(f):
        if l.startswith('#') or not l.strip(): continue
        p=l.split(); I.append(int(p[0])); X.append([float(q) for q in p[1:4]])
    return np.array(I,int),np.array(X).reshape(-1,3)
