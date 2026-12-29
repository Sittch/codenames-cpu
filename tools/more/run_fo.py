# foreign words near English ones, from the shared ConceptNet space, and dictionary translations beyond the packs
import sys,os
part,NP=int(sys.argv[1]),4
os.environ['OPENBLAS_NUM_THREADS']='1'
import numpy as np,json,pickle,re,unicodedata,time
from collections import defaultdict
sys.path[:0]=[os.environ['REPO']+'/tools'];sys.path.append('../lang/py')
import wordfreq,iso639
from opencc import OpenCC
from build_words import AVOID,VAGUE
R=os.environ['REPO']+'/public/data/';meta=json.load(open(R+'vocab.json'));EN=meta['words'].split(' ');IX={w:i for i,w in enumerate(EN)};CLUE=set(meta['clues'])
BAD={w.strip().lower() for w in open('../dl/bad.txt')}|AVOID
IDX=[r[0] for r in json.load(open(R+'lang/index.json'))];HAVE=set(IDX)
t2s,s2t=OpenCC('t2s'),OpenCC('s2t')
GROUP={"cmn":"zho","arb":"ara","pes":"fas","swh":"swa","ekk":"est","lvs":"lav","zsm":"msa","nob":"nor","als":"sqi","npi":"nep","ory":"ori","khk":"mon","azj":"aze","uzn":"uzb","plt":"mlg","ydd":"yid","gug":"grn","srp":"hbs","hrv":"hbs","bos":"hbs","quz":"que","kmr":"kur","pbt":"pus","gaz":"orm","tgl":"fil"}
I3={}
def iso3(c):
    if c not in I3:
        try:x=iso639.Language.match(c).part3
        except Exception:x=c if len(c)==3 else None
        I3[c]=GROUP.get(x,x)
    return I3[c]
def code(iso,w):
    if iso=='zho':
        if not re.search('[\u3400-\u9fff]',w):return None
        return 'zho-Hans' if t2s.convert(w)==w else 'zho-Hant'
    if iso=='hbs' and re.search('[а-яђјљњћџ]',w):return 'srp-Cyrl'
    for sc,rx in(('Arabic','[\u0600-\u06ff]'),('Cyrillic','[\u0400-\u04ff]'),('Hebrew','[\u0590-\u05ff]'),('Devanagari','[\u0900-\u097f]'),('Latin','[a-z]')):
        if f'{iso}-{sc}' in HAVE and re.search(rx,w):return f'{iso}-{sc}'
    return iso if iso in HAVE else None
from functools import lru_cache
def tidy(w,sp=False):
    w=unicodedata.normalize('NFC',w).strip().lower().replace('_',' ').replace('’',"'").replace('i̇','i')
    w=w.strip("-‐–*?!.,;:…=~\"' ")
    if not w or len(w)>22 or len(w)<2 and not re.match('[\u3400-\u9fff]',w) or w.count(' ')>(1 if sp else 0):return None
    return w if all(unicodedata.category(c)[0] in 'LM' or c in "'-·\u200c\u200d " for c in w) and unicodedata.category(w[0])[0]=='L' else None
um=lambda w:unicodedata.normalize('NFC',''.join(c for c in unicodedata.normalize('NFD',w) if unicodedata.category(c)[0]!='M' and c not in "'’ʼʻ-"))
FO=[str(l) for l in sorted({l.split('/')[2] for l in open('nbm.words',encoding='utf8')})]
cn=pickle.load(open('../lang/conceptnet.pickle','rb'))
import glob
LDN={}
for f in glob.glob('../lang/bad/*'):
    if os.path.isfile(f):LDN[os.path.basename(f)]={x.strip().lower() for x in open(f,encoding='utf8',errors='ignore')}
packed={}
def inpack(c):
    if c not in packed:packed[c]=set(json.load(open(R+f'lang/{c}.json'))['words'].split(','))
    return packed[c]
langs=sorted(set(cn)|set(FO));out=open(f'fo{part}.tsv','w',encoding='utf8');stat=defaultdict(int)
size=defaultdict(int)
rows=defaultdict(list)
for i,l in enumerate(open('nbm.words',encoding='utf8')):
    p=l.rstrip('\n').split('/');rows[p[2]].append((i,p[3]))
order=sorted(langs,key=lambda l:-(len(rows.get(l,()))*.35+len(cn.get(l,())))) ;mine=[l for k,l in enumerate(order) if (k%8 if k%8<4 else 7-k%8)==part]
exact=defaultdict(dict)
for l in mine:
    iso=iso3(l)
    if not iso or l=='en':continue
    bad=LDN.get(l,set())
    for w,en in cn.get(l,{}).items():
        t=tidy(w,iso=='vie')
        if not t or t in bad:continue
        if any(x.removeprefix('n:') in BAD for x in en):continue
        good=[e for e in en if e in IX]
        if t in good and len(good)>1 and en[t]<max(en[g] for g in good):good.remove(t)
        c=code(iso,t)
        if not c or t in inpack(c):continue
        if good:
            good.sort(key=lambda e:(-en[e],IX[e]));out.write(f"{c}\t{t}\t=\t{'.'.join(str(IX[e]) for e in good[:4])}\n");exact[l][t]=1;stat['exact']+=1
        else:
            far=sorted((e for e in en if not e.startswith('n:') and len(e)>2),key=lambda e:-en[e])[:2] # names and phrases, looked up in the English extras later
            if far:out.write(f"{c}\t{t}\t@\t{' '.join(e.replace('_','').replace('-','') for e in far)}\n");exact[l][t]=2;stat['via']+=1
print(part,dict(stat),flush=True)
del cn
V=np.memmap('nbm.vec',np.int8,'r').reshape(-1,300)
bw=open('nben.words').read().split('\n')[:-1];bi={w:i for i,w in enumerate(bw)};BV=np.memmap('nben.vec',np.int8,'r').reshape(-1,300)
pool=[i for i,w in enumerate(EN) if (i<22000 or i in CLUE) and w in bi and w not in BAD and w not in VAGUE and len(w)>2]
M=BV[[bi[EN[i]] for i in pool]].astype(np.float32);M/=np.linalg.norm(M,axis=1,keepdims=True);mu=M.mean(0);M-=mu;M/=np.linalg.norm(M,axis=1,keepdims=True)
MV=np.fromfile(R+'vectors.bin',np.int8).reshape(len(EN),-1).astype(np.float32)[pool]
for h in(slice(0,100),slice(100,200)):MV[:,h]/=np.linalg.norm(MV[:,h],axis=1,keepdims=True)
pa=np.array(pool);prior=np.array([.03 if i in CLUE else 0 for i in pool],np.float32)-np.log1p(pa)*.006
t0=time.time()
for l in mine:
    if l not in rows or l=='en':continue
    iso=iso3(l);fc={'no':'nb'}.get(l,l);f=wordfreq.get_frequency_dict(fc,'best') if fc in wordfreq.available_languages('best') else {}
    bad=LDN.get(l,set());todo=[]
    for i,w in rows[l]:
        t=tidy(w,iso=='vie')
        if not t or t in exact[l] and exact[l][t]==1 or t in bad:continue
        if (len(f)>40000 or l in('no','zh','da','ms','sl')) and t not in f and t not in exact[l]:continue
        if l=='la' and t not in exact[l]:continue
        c=code(iso,t) if iso else None
        if not c or t in inpack(c):continue
        todo.append((i,t,c))
    for a in range(0,len(todo),4000):
        b=todo[a:a+4000];x=V[[r[0] for r in b]].astype(np.float32);x/=np.linalg.norm(x,axis=1,keepdims=True)+1e-9;x-=mu;x/=np.linalg.norm(x,axis=1,keepdims=True)+1e-9
        T=x@M.T;P=T+prior;top=np.argpartition(-P,16,axis=1)[:,:16]
        for r,(i,t,c) in enumerate(b):
            q=top[r];s=T[r,q];o=np.argsort(-(P[r,q]));q,s=q[o],s[o]
            if s[0]<.35:stat['weak']+=1;continue
            if s[0]>.8:pick=[k for k in range(4) if s[k]>.8 or k==0];m='='
            else:
                m='~';pick=[0];G=MV[q]@MV[q].T/2
                while len(pick)<4:
                    v=s-.3*G[:,pick].max(1);v[pick]=-9;k=int(v.argmax())
                    if s[k]<.75*s[0]:break
                    pick.append(k)
            out.write(f"{c}\t{t}\t{m}\t{'.'.join(str(pa[q[k]]) for k in pick)}\n");stat[m]+=1
    print(part,l,len(todo),round(time.time()-t0),flush=True)
print(part,dict(stat),'finished')
