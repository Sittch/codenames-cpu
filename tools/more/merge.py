from common import *
from collections import Counter
from multiprocessing import Pool
import glob
E=pickle.load(open('E.pickle','rb'))
key=lambda w:um(re.sub(r'\(.*?\)','',w).lower().replace('_','').replace(' ','').replace(',',''))
stop=VAGUE|set("internet slang surname given name person people used something someone especially usually often one word term with from that this which who its his her their into for the and not any other kind sort type form small large having being made more most very female male act state quality various such when where are was were has have had can may be being by on in of or to as at an it language town city village".split())
def en_ids(w):
    """(exact?, ids) for an English word, name or phrase"""
    k=key(w)
    if k in BAD:return None
    if k in IX and k not in VAGUE:return True,[IX[k]]
    if k in E:return False,E[k][1]
def hits(txt):
    out=[]
    for x in re.split(r'[^a-z]+',txt.lower()):
        for y in(x,x.rstrip('s')):
            if y in IX and len(y)>2 and y not in stop and y not in BAD:
                if IX[y] not in out:out.append(IX[y])
                break
    return out
def gloss(g,ln):
    """a dictionary definition -> exact ids, or the words it leans on"""
    ex,near=[],[]
    for a,b in zip(g.split('|')[:4],(ln+'|||').split('|')):
        a=re.sub(r'\(.*?\)|\[.*?\]','',a)
        for q in re.split(r'[,;:]| or ',a)[:3]:
            q=re.sub(r'^(to be|to|the|a|an|be) ','',q.strip().rstrip('.').lower()).strip()
            if not q or q.count(' ')>2:continue
            if ' ' not in q:
                if q in IX and q not in VAGUE and q not in BAD:
                    if IX[q] not in ex:ex.append(IX[q])
            r=en_ids(q) if q not in IX else None
            if r and not near:near=r[1][:4]
        if not ex and not near and not re.search('surname|given name',a):
            h=hits(b)[:3] or []
            h+=[i for i in hits(a) if i not in h];near=h[:4] if len(h)>1 or b else []
    return ex[:4],near
STAT=['curated']
def do(iso):
    vie=iso=='vie';stat=Counter();P={}
    codes=[c for c in HAVE if c==iso or c.startswith(iso+'-') or (iso=='hbs' and c=='srp-Cyrl')]
    for c in codes:
        d=json.load(open(R+f'lang/{c}.json'));P[c]=dict(zip(d['words'].split(','),([int(x,36) for x in m.split('.')] for m in d['means'].split(' '))))
    p1=None
    try:p1=iso639.Language.from_part3(iso).part1
    except Exception:pass
    fc={'nor':'nb','hbs':'sh','fil':'fil'}.get(iso,p1);fr=wordfreq.get_frequency_dict(fc,'best') if fc in wordfreq.available_languages('best') else {}
    bad=set()
    for b in{p1,iso}:
        try:bad|={x.strip().lower() for x in open(f'../lang/bad/{b}',encoding='utf8',errors='ignore')}
        except Exception:pass
    X={};N={};NW={};FORM={};lem={}
    def exact(w,ids,s):
        v=X.setdefault(w,{})
        for r,i in enumerate(ids):v[i]=v.get(i,0)+s-.1*r
    def near(w,ids,s):
        if ids and s>NW.get(w,0):N[w]=ids[:3];NW[w]=s
    def rd(x):
        p=f'byiso/{iso}.{x}'
        return open(p,encoding='utf8') if os.path.exists(p) else ()
    for l in rd('w'):
        p=l.rstrip('\n').split('\t')
        w=tidy(p[2],vie)
        if not w or w in bad:continue
        if p[0]=='T':
            r=en_ids(p[3])
            if r:exact(w,r[1],1) if r[0] else near(w,r[1],3)
            continue
        if len(p)<8:continue
        if p[7]:
            if not p[5]:FORM.setdefault(w,p[7]);continue
        ex,ne=gloss(p[5],p[6])
        if ex:exact(w,ex,1.5)
        elif ne:near(w,ne,2.5)
        lem.setdefault(um(w),w)
    for l in rd('f'):
        c,w,m,i=l.rstrip('\n').split('\t')
        if w in bad or fr and w not in X and w not in N and fr.get(w,0)<(4e-7 if len(fr)>100000 else 1e-9):continue
        if not fr and w in FORM and w not in X:continue
        if m=='@':
            for e in i.split(' '):
                r=en_ids(e)
                if r:exact(w,r[1],.8) if r[0] else near(w,r[1],2);break
            continue
        ids=[int(x) for x in i.split('.')]
        if m=='~' and w in fr and fr[w]<(2e-7 if len(fr)>100000 else 0):continue
        exact(w,ids,.9 if m=='=' and w not in X else .6) if m=='=' else near(w,ids,1)
    # famous names, from what Wikipedia's articles are called
    vote=defaultdict(Counter);fame=Counter();latin=re.compile('[a-z]',re.I)
    for l in rd('l'):
        en,t,n=l.rstrip('\n').split('\t');n=int(n)
        en=re.sub(r'_\(.*?\)$','',en);t=re.sub(r'\s*[(（].*?[)）]$','',t)
        if t.count(', ')==1:t=' '.join(reversed(t.split(', '))) # Russian puts the surname first
        r=en_ids(en)
        toks=[x for x in re.split(r'[ ・·=＝]+',t) if x];et=en.split('_')
        if r and (len(toks)==1 and n>=(12 if r[0] else 30) or n>=80 and len(toks)<4):
            w=tidy(t.replace('・','').replace(' ',''),False)
            if w and w not in bad and w!=key(en) and um(w)!=key(en):
                if r[0] and n>=15:exact(w,r[1],1)
                else:near(w,r[1],1.5+min(n,100)/100)
        if len(toks)==len(et) and len(et) in(2,3) and not latin.search(t):
            for a,b in zip(toks,et):
                if b[:1].isupper() and len(a)>2 and len(b)>2:vote[a.lower()][b.lower()]+=n*(3 if len(et)==2 else 1);fame[a.lower()]=max(fame[a.lower()],n)
    for a,c in vote.items():
        b,n=c.most_common(1)[0]
        if n<.5*sum(c.values()) or fame[a]<(12 if a in fr else 25):continue
        w=tidy(a);k=um(b)
        if not w or w in X or w in bad:continue
        r=([IX[k]] if k in IX and k not in BAD and k not in VAGUE else E[k][1] if k in E else None)
        if r:near(w,r,1.2)
    lemma_of=lambda f:(lambda t:t if t and (t in X or t in N or any(t in d for d in P.values())) else lem.get(um(t)) if t else None)(tidy(f,vie))
    big=len(FORM)>40000
    for w,f in FORM.items():
        if w in X or w in N and NW[w]>1 or big and fr and w not in fr:continue
        t=lemma_of(f)
        if not t or (len(FORM)>15000 and not fr and not any(t in d for d in P.values())) or w in fr and fr[w]<1e-6 or not fr and len(FORM)>15000 and len(w)>10:continue
        for d in P.values():
            if t in d:X[w]={i:1-.1*k for k,i in enumerate(d[t])};break
        else:
            if t in X:X[w]=X[t]
            elif t in N:N[w]=N[t];NW[w]=3
    out=[]
    for w in set(X)|set(N):
        c=code(iso,w)
        if not c or c not in P or w in P[c]:continue
        if w in X:
            v=sorted(X[w].items(),key=lambda q:(-q[1],q[0]));top=v[0][1];ids=[i for i,s in v if s>=.45*top][:3];m='=';stat['=']+=1
        else:ids=N[w];m='~';stat['~']+=1
        if m=='~' and (len(w)>14 or len(w)<3 and w.isascii()):continue
        if m=='~' and um(w) in E and NW[w]<2.5:continue # the English entry says it
        out.append(f"{c}\t{w}\t{m}\t{'.'.join(map(str,ids))}")
    with open(f'out/{iso}.tsv','w',encoding='utf8') as f:f.write('\n'.join(out)+('\n' if out else ''))
    return iso,dict(stat)
if __name__=='__main__':
    os.makedirs('out',exist_ok=True)
    isos=sys.argv[1:]
    if not isos:
        isos=sorted({f.split('/')[1].rsplit('.',1)[0] for f in glob.glob('byiso/*')},key=lambda i:-sum(os.path.getsize(f) for f in glob.glob(f'byiso/{i}.*')))
    tot=Counter()
    with Pool(3,maxtasksperchild=40) as p:
        for i,s in p.imap_unordered(do,isos,chunksize=1 if len(isos)<50 else 4):
            tot.update(s)
            if len(isos)<30 or sum(s.values())>60000:print(i,s,flush=True)
    print('total',dict(tot))
