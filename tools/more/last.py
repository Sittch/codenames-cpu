import pickle,glob,re
foul=re.compile('nigg|fagg|retard(?!ant|ed?growth)|kike|fuck|cunt|rapist|bitch|cock(?=suck|head)|whore')
E=pickle.load(open('E.pickle','rb'))
with open('more.tsv','w',encoding='utf8') as f:
    for p in sorted(glob.glob('out/*.tsv')):f.write(open(p,encoding='utf8').read())
    for k,(s,i) in E.items():
        if foul.search(k) and s!='!':continue
        f.write(f"eng\t{k}\t~\t{'.'.join(map(str,i[:5 if s=='!' else 4 if s!=.6 else 3]))}\n")
