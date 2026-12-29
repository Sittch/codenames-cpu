import subprocess,orjson,sys
from multiprocessing import Pool
BADT={'misspelling','slur','offensive','derogatory','vulgar','abbreviation-of-obsolete'}
def clean(s): return s.replace('\t',' ').replace('\n',' ')[:160]
def work(b):
    out=[]
    for l in b.split(b'\n'):
        if not l:continue
        try:d=orjson.loads(l)
        except Exception:continue
        w=d.get('word');c=d.get('lang_code');pos=d.get('pos','')
        if not w or not c or pos in('character','symbol','suffix','prefix','affix','punct','letter','romanization','phrase','proverb','prep_phrase','infix','interfix','combining_form','soft-redirect'):continue
        k=w.count(' ')
        if c=='en':
            for t in d.get('translations',()) if k<=2 else ():
                x=t.get('word');y=t.get('lang_code') or t.get('code')
                if x and y and x.count(' ')<=(1 if y=='vi' else 0) and len(x)<24:out.append(f"T\t{y}\t{clean(x)}\t{clean(w)}")
        if k>(2 if c=='en' else 1 if c=='vi' else 0) or len(w)>26 or any(ch.isdigit() for ch in w):continue
        G=[];L=[];form='';sl=0;bad=0
        for s in d.get('senses',())[:4]:
            tg=set(s.get('tags',()))
            f=s.get('form_of') or s.get('alt_of')
            if f and not G and not form:form=f[0].get('word','')
            if f:continue
            if tg&BADT:bad+=1;continue
            g=s.get('glosses')
            if not g:continue
            G.append(clean(g[-1]));L.append(','.join(clean(x[0]) for x in s.get('links',())[:8] if x));sl|=bool(tg&{'slang','Internet','neologism','colloquial'})
        if G or form:out.append(f"G\t{c}\t{clean(w)}\t{pos}\t{sl}\t{'|'.join(G)}\t{'|'.join(L)}\t{clean(form)}")
        elif bad:out.append(f"B\t{c}\t{clean(w)}")
    return '\n'.join(out)
def chunks(f,n=24<<20):
    rest=b''
    while True:
        b=f.read(n)
        if not b:
            if rest:yield rest
            return
        i=b.rfind(b'\n')
        if i<0:rest+=b;continue
        yield rest+b[:i];rest=b[i+1:]
if __name__=='__main__':
    p=subprocess.Popen(['zcat','wikt.jsonl.gz'],stdout=subprocess.PIPE,bufsize=1<<20)
    n=0
    with Pool(3) as P,open('wikt.tsv','w',encoding='utf8') as o:
        for r in P.imap(work,chunks(p.stdout),chunksize=1):o.write(r+'\n');n+=1
    print('chunks',n)
