import gzip,numpy as np,time
f=gzip.open('gn.gz','rb');n,d=map(int,f.readline().split());W=[];V=[];lim=1_600_000
for i in range(lim):
    b=bytearray()
    while True:
        c=f.read(1)
        if c==b' ':break
        if c!=b'\n':b+=c
    x=np.frombuffer(f.read(4*d),dtype='<f4');W.append(b.decode('utf8','ignore'));V.append(np.clip(np.round(x*(400/(np.linalg.norm(x)+1e-9))),-127,127).astype(np.int8))
np.stack(V).tofile('gn.vec');open('gn.words','w').write('\n'.join(W)+'\n');print('gn',len(W))
