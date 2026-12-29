from common import *
from collections import Counter
which=sys.argv[1]
os.makedirs('byiso',exist_ok=True)
ISOS={c.split('-')[0] if c!='srp-Cyrl' else 'hbs' for c in HAVE}
F={}
def put(iso,line,kind):
    k=(iso,kind)
    if k not in F:F[k]=[]
    F[k].append(line)
    if len(F[k])>20000:flush(k)
def flush(k):
    with open(f'byiso/{k[0]}.{k[1]}','a',encoding='utf8') as f:f.write('\n'.join(F[k])+'\n')
    F[k]=[]
SP={'be-tarask':'bel','be-x-old':'bel','zh-min-nan':'nan','zh-yue':'yue','zh-classical':'lzh','simple':None,'en':None,'nn':'nno','no':'nor','sh':'hbs','roa-rup':'rup','bat-smg':'sgs','fiu-vro':'vro','als':'gsw'}
if which=='wikt':
    for l in open('wikt.tsv',encoding='utf8'):
        if l[0]=='B' or len(l)<4:continue
        c=l[2:l.index('\t',2)]
        if c=='en':continue
        i=iso3(c)
        if i in ISOS:put(i,l.rstrip('\n'),'w')
        if i=='msa':put('ind',l.rstrip('\n'),'w') if 'ind' in ISOS else 0
else:
    cnt=Counter()
    import array
    N=100_000_000;cnt=np.zeros(N,np.uint16)
    for l in open('ll.tsv',encoding='utf8',errors='replace'):
        i=int(l[:l.index('\t')])
        if i<N:cnt[i]+=1
    big=cnt>=10;print('pages',int(big.sum()),flush=True)
    T={}
    for l in open('page.tsv',encoding='utf8',errors='replace'):
        p=l.rstrip('\n').split('\t');i=int(p[0])
        if i<N and big[i] and p[2]=='0':T[i]=p[1]
    print('titles',len(T),flush=True)
    iso={}
    for l in open('ll.tsv',encoding='utf8',errors='replace'):
        i,c,t=l.rstrip('\n').split('\t');i=int(i)
        if i not in T:continue
        if c not in iso:
            x=SP[c] if c in SP else iso3(c);iso[c]=x if x in ISOS else None
        x=iso[c]
        if x and t.count(' ')<4:put(x,f'{T[i]}\t{t}\t{cnt[i]}','l')
for k in list(F):
    if F[k]:flush(k)
print('ok')
