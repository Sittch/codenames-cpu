import sys,os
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
