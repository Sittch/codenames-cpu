import sys,os
part,NP=int(sys.argv[1]),4
os.environ['OPENBLAS_NUM_THREADS']='1'
from en import *
import glob
# words other languages own: leave them to those languages unless an English dictionary has them too
taken=set()
for code,*_ in json.load(open(R+'lang/index.json')):
    if _[-1]: continue
    taken|={um(w) for w in json.load(open(R+f'lang/{code}.json'))['words'].split(',') if w.isascii()}
F={n:s[2] for n,s in SRC.items()};W={n:s[0] for n,s in SRC.items()}
ok=set()
for k,i in F['nben'].items():
    if W['nben'][i].count('_')<3: ok.add(k)
for n,lim in(('glove',200000),('ft',400000)):
    for k,i in F[n].items():
        if i<lim and '_' not in W[n][i] and k not in taken and sum(k in F[m] for m in F)>=2: ok.add(k)
for k,i in F['gn'].items():
    w=W['gn'][i];p=w.split('_')
    if k in taken: continue
    if len(p)==1:
        if sum(k in F[m] for m in F)>=2 and i<1000000: ok.add(k)
    elif len(p)<=3 and i<900000 and all(x[:1].isupper() for x in p): ok.add(k)
for k,i in F['tw'].items():
    if i<250000 and k not in taken and sum(k in F[m] for m in F)>=2: ok.add(k)
ok={k for k in ok if k not in IX and k not in BAD and len(k)<=22 and not any(b in k for b in('nigg','fagg','rapis'))}
ws=sorted(ok)[part::NP]
if part==0:print('english candidates',len(ok),flush=True)
t=time.time();o=open(f'en{part}.tsv','w');kept=0
for a in range(0,len(ws),1500):
    b=ws[a:a+1500]
    for w,(c,s) in zip(b,choose(sims(b))):
        if s>=.3:o.write(f"{w}\t{s:.2f}\t{'.'.join(map(str,c))}\n");kept+=1
print(part,kept,round(time.time()-t))
