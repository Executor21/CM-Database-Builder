# One-time scripts of 2026-12-31 that made src/core/seasons/cwc.json from "CWC Entrants.csv" (Historical Data/Cup Winners Cup). map_clubs.py first, then make_seasons.py; the paths are those of the work folder.
import csv,json,struct,re,unicodedata,collections,difflib,glob,os
N='src/core/seasons/'
D='/home/user/w/game/Data/'
T=lambda b,o,n=51:b[o:o+n].split(b'\0')[0].decode('latin1')
c=open(D+'club.dat','rb').read();nn=open(D+'nation.dat','rb').read()
nat=[T(nn,i+4) for i in range(0,len(nn),290)]
clubs=[]
for i in range(0,len(c),581):
    n=struct.unpack_from('<i',c,i+0x53)[0];clubs.append((i//581,T(c,i+4),T(c,i+0x38,26),nat[n] if 0<=n<len(nat) else '',struct.unpack_from('<h',c,i+0x80)[0]))
NAT={'Ireland':['Republic of Ireland'],'Netherlands':['Holland'],'Soviet Union':['Russia','Ukraine','Belarus','Georgia','Armenia','Azerbaijan','Latvia','Lithuania','Estonia','Moldova','Kazakhstan'],'West Germany':['Germany'],'East Germany':['Germany'],'Czechoslovakia':['Czech Republic','Slovakia'],'Yugoslavia':['Yugoslavia','Croatia','Slovenia','Bosnia-Herzegovina','Macedonia','FYR Macedonia'],'FYR Macedonia':['Macedonia'],'Macedonia':['Macedonia','FYR Macedonia'],'Faroe Islands':['Faroe Islands'],'Bosnia-Herzegovina':['Bosnia-Herzegovina'],}
def f(s):
    s=unicodedata.normalize('NFKD',s.replace('ø','o').replace('Ø','O').replace('ł','l').replace('Ħ','H').replace('ĳ','ij').replace('ß','ss').replace('æ','ae')).encode('ascii','ignore').decode().lower();return [w for w in re.split(r'[^a-z0-9]+',s) if w]
STOP={'fc','sc','fk','sk','cf','ac','as','if','bk','sv','kf','ks','ec','cd','sd','ca','1','club','de','the','afc','a','f','c','s','d','b','k','i','rc','sp','cs','ff','il','nk','hnk','ik','tj','ud','real','football','futbol','calcio','town','city','united','cl','rfc'}
rows=list(csv.DictReader(open('/mnt/project-files/Historical Data/Cup Winners Cup/CWC Entrants.csv',encoding='utf-8-sig')))
key=collections.OrderedDict()
for r in rows: key.setdefault((r['Club'],r['Country']),[]).append(r['Season'][:4])
json.dump([[a,b,s] for (a,b),s in key.items()],open('/tmp/keys.json','w'),ensure_ascii=False)
S={int(os.path.basename(p)[:4]):json.load(open(p)) for p in glob.glob(N+'[12]*.json')}
adds={}
for y,s in S.items():
    for a in s['add']: adds.setdefault((str(a[0]),str(a[2])),set()).add(y)
nations={x[3] for x in clubs}
sure={};open_=[]
alias=collections.defaultdict(set)     # row -> names of the seasons
for s in S.values():
    for k,l in s['names'].items():
        if k.isdigit(): alias[int(k)].update(l)
def score(q,name,short):
    a=f(q);A=set(a)-STOP or set(a);best=0
    for x in (name,short):
        B=set(f(x))-STOP or set(f(x))
        if not A or not B: continue
        m=sum(max(difflib.SequenceMatcher(None,p,w).ratio() if min(len(p),len(w))>3 else float(p==w) for w in B) for p in A)/len(A);m2=sum(max(difflib.SequenceMatcher(None,p,w).ratio() if min(len(p),len(w))>3 else float(p==w) for w in A) for p in B)/len(B)
        full=difflib.SequenceMatcher(None,' '.join(a),' '.join(f(x))).ratio()
        best=max(best,(m+m2)/2*.8+full*.2)
    return best
out=[]
for (q,co),ys in key.items():
    ns=NAT.get(co,[co]);cand=[]
    for i,n,sh,na,rep in clubs:
        if na in ns:
            sc=max([score(q,n,sh)]+[score(q,x,x) for x in alias.get(i,())]);cand.append((round(sc,3),rep,n,na))
    for (n,na),yy in adds.items():
        if na==co or na in ns: cand.append((round(score(q,n,n),3),0,'+'+n,na))
    cand.sort(reverse=True);out.append((q,co,ys,cand[:4]))
out.sort(key=lambda o:-(o[3][0][0] if o[3] else 0))
json.dump(out,open('/tmp/cand.json','w'),ensure_ascii=False)
print(len(out),sum(1 for o in out if o[3] and o[3][0][0]>.93 and (len(o[3])<2 or o[3][1][0]<o[3][0][0]-.12)));print(sorted({co for q,co,y,cc in out if not cc}))
