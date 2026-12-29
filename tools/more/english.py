# English: what each word outside the CPU's own vocabulary brings to mind
from common import *
import pickle
stop=VAGUE|set("internet slang surname given name person people used something someone especially usually often one word term with from that this which who its his her their into for the and not any other kind sort type form small large having being made more most very character fictional humorous generation reference female male informal act state quality various such when where are was were has have had can may be being by on in of or to as at an it".split())
key=lambda w:um(w.lower().replace(' ',''))
def hits(txt):
    out=[]
    for x in re.split(r'[^a-z]+',txt.lower()):
        for y in(x,x.rstrip('s'),re.sub('al$','',x)):
            if y in IX and len(y)>2 and y not in stop and y not in BAD:
                if IX[y] not in out:out.append(IX[y])
                break
    return out
E={}
for l in open(os.environ['REPO']+'/tools/extra-words.txt',encoding='utf8'):
    if l[0]=='#' or ':' not in l:continue
    a,b=l.split(':')
    for k in a.split(','):E[k.strip()]=('!',[IX[w] for w in b.split()])
for p in range(4):
    for l in open(f'en{p}.tsv'):
        w,s,i=l.rstrip('\n').split('\t')
        if w not in E and len(w)<19 and (float(s)>=.36 or len(w)<9 and float(s)>=.33):E[w]=(float(s),[int(x) for x in i.split('.')])
G={};FORM={}
for l in open('wikt.tsv',encoding='utf8'):
    if not l.startswith('G\ten\t'):continue
    _,_,w,pos,sl,g,ln,f=l.rstrip('\n').split('\t');k=key(w)
    if not k.isascii() or not k.isalpha() or len(k)<2 or k in IX or k in BAD or any(b in k for b in('nigg','fagg')):continue
    if f:
        if ' ' not in w:FORM.setdefault(k,key(f))
        continue
    if re.match(r'(A|An)( \w+)? (surname|male given name|female given name|given name)|A letter|Initialism|Abbreviation',g):continue
    ids=[]
    gs,ls=g.split('|'),ln.split('|')
    for a,b in zip(gs[:2],ls[:2]):
        for i in hits(b):
            if i not in ids:ids.append(i)
    if len(ids)<3:
        for i in hits(re.sub(r'\(.*?\)','',gs[0])):
            if i not in ids and len(ids)<4:ids.append(i)
    if ids:
        o=G.setdefault(k,[False,[]]);o[0]|=sl=='1'
        o[1]+=[i for i in ids[:4] if i not in o[1]]
used=0;new=0
for k,(sl,ids) in G.items():
    e=E.get(k)
    if e and (e[0]=='!' or e[0]>=(.5 if sl else .4)):continue
    used+=bool(e);new+=not e;E[k]=(.6,ids[:5] if not e or sl else (e[1][:2]+[i for i in ids if i not in e[1][:2]])[:5])
f=0
for k,l in FORM.items():
    if k.endswith('s') and (k[:-1]==l or k[:-2]==l):E.pop(k,None) if k in E and E[k][0]!='!' and l in E else 0;continue # the page tries the singular itself
    if k in E and E[k][0]!='!' and E[k][0]>=.4 or k in E and E[k][0]=='!':continue
    if l in E:E[k]=E[l];f+=1
    elif l in IX and l not in BAD:E[k]=(.6,[IX[l]]);f+=1
print('english extras',len(E),'from wiktionary: better',used,'new',new,'forms',f)
pickle.dump(E,open('E.pickle','wb'))
if __name__=='__main__':
    for w in 'poirot supersoaker yeet yeeted rizz skibidi delulu stonks fortnite spiderman mansplaining enshittification doomscrolling cottagecore pickleball simping bogan arvo chav wordle labubu himbo brainrot goblincore dumpsterfire hyperpop catio zoodles'.split():print(w,E.get(w) and [EN[i] for i in E[w][1]],end='; ')
