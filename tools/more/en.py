import os
import numpy as np,json,re,unicodedata,sys,time
sys.path.insert(0,os.environ['REPO']+'/tools')
from build_words import AVOID,VAGUE
R=os.environ['REPO']+'/public/data/';meta=json.load(open(R+'vocab.json'));EN=meta['words'].split(' ');IX={w:i for i,w in enumerate(EN)}
BAD={w.strip().lower() for w in open('../dl/bad.txt')}|AVOID
um=lambda w:unicodedata.normalize('NFC',re.sub("[\u0300-\u036f'’_-]",'',unicodedata.normalize('NFD',w)))
def source(n,d):
    W=[w for w in open(n+'.words',encoding='utf8',errors='replace').read().split('\n')[:-1]];V=np.memmap(n+'.vec',np.int8,'r').reshape(-1,d);assert len(W)==len(V),(n,len(W),len(V))
    first={}
    for i,w in enumerate(W):
        if len(w)<36 and '#' not in w:
            k=um(w).lower()
            if 2<=len(k)<=24 and k.isascii() and k.isalpha() and k not in first and w.count('_')<4:first[k]=i
    return W,V,first
D=dict(nben=300,gn=300,tw=100,ft=300,glove=300);WT=dict(nben=1.3,gn=1,tw=.7,ft=.7,glove=.8)
SRC={n:source(n,d) for n,d in D.items()}
CLUE=set(meta['clues'])
okpool=np.array([w not in BAD and len(w)>2 and w not in VAGUE for w in EN])
ref={}
for n,(W,V,F) in SRC.items():
    idx=np.array([F.get(w,-1) for w in EN]);M=V[np.maximum(idx,0)].astype(np.float32);mu=(M[idx>=0]/np.linalg.norm(M[idx>=0],axis=1,keepdims=True)).mean(0)
    M=M/np.linalg.norm(M,axis=1,keepdims=True)-mu;M/=np.linalg.norm(M,axis=1,keepdims=True);M[(idx<0)|~okpool]=0;ref[n]=(M.astype(np.float32),mu)
MV=np.fromfile(R+'vectors.bin',np.int8).reshape(len(EN),-1).astype(np.float32)
for h in(slice(0,100),slice(100,200)):MV[:,h]/=np.linalg.norm(MV[:,h],axis=1,keepdims=True)
prior=np.array([.03 if i in CLUE else 0 for i in range(len(EN))],np.float32)-np.log1p(np.arange(len(EN)))*.006
def sims(ws):
    T=np.zeros((len(ws),len(EN)),np.float32);w8=np.zeros((len(ws),1),np.float32)
    for n,(W,V,F) in SRC.items():
        r=[(j,F[w]) for j,w in enumerate(ws) if w in F]
        if not r:continue
        j,i=map(np.array,zip(*r));o=np.argsort(i);j,i=j[o],i[o];x=V[i].astype(np.float32);M,mu=ref[n];x/=np.linalg.norm(x,axis=1,keepdims=True);x-=mu;x/=np.linalg.norm(x,axis=1,keepdims=True)
        T[j]+=WT[n]*(x@M.T);w8[j]+=WT[n]
    return T/np.maximum(w8,1e-6)
def choose(T,k=6,cand=40):
    """ids whose own vectors, averaged, sit where the word does: near neighbours, but not six of the same"""
    P=T+prior;top=np.argpartition(-P,cand,axis=1)[:,:cand];out=[]
    for r in range(len(T)):
        c=top[r];s=P[r,c];o=np.argsort(-s);c,s=c[o],s[o];pick=[0];G=MV[c]@MV[c].T/2
        while len(pick)<k:
            v=s-.35*G[:,pick].max(1);v[pick]=-9;b=int(v.argmax())
            if T[r,c[b]]<.72*T[r,c[0]] :break
            pick.append(b)
        out.append((c[pick],float(T[r,c[0]])))
    return out
if __name__=='__main__':
    ws="poirot supersoaker yeet pikachu voldemort fortnite selfie tiktok hercule harrypotter gandalf skywalker lightsaber beyonce tardis hogwarts minecraft roblox lego nerf ikea starbucks oreo netflix bitcoin zelda yoda mordor kryptonite batman sherlock godzilla titanic frisbee velcro covid emoji hashtag rizz yolo simp noob lol twerk hangry stonks bae skibidi hufflepuff tupperware jacuzzi xbox nintendo coachella mansplain ghosting tesla spacex elsa shrek barbie narnia katniss rickroll spongebob glamping vape brexit kardashian messi ronaldo".split()
    for w,(c,s) in zip(ws,choose(sims(ws))):print(f"{w:12}{s:.2f} {'+'.join(n for n in SRC if w in SRC[n][2]):24}",' '.join(EN[i] for i in c))
