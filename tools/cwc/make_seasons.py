# One-time scripts of 2026-12-31 that made src/core/seasons/cwc.json from "CWC Entrants.csv" (Historical Data/Cup Winners Cup). map_clubs.py first, then make_seasons.py; the paths are those of the work folder.
import json,csv,struct,collections
o=json.load(open('/tmp/cand.json'))
FIX={k:v for k,v in [l.split('=') for l in '''Castilla CF=Real Madrid C.F. B
Ilves Tampere=FC Ilves Tampere|FC Tampere
Ilves (Tampere)=FC Ilves Tampere|FC Tampere
Vejle BK=Vejle Boldklub
FK Obilic (Beograd)=Obilic Belgrade
Borussia Dortmund=BV Borussia Dortmund
FC Lantana Tallinn=FC Lantana Tallinn
Lantana-Marlekor Tallinn=FC Lantana Tallinn
Norma Tallinn=
Nikol Tallinn=FC Lantana Tallinn
Tallinna Sadam=
Dinamo Moskva=Dinamo Moscow
Torpedo Moskva=Torpedo Moscow
Spartak Moskva=Spartak Moscow
Real Betis (Sevilla)=Real Betis Balompié
RoPS (Rovaniemi)=Rovaniemen Palloseura
FC Reipas (Lahti)=Reipas Lahti|Lahden Reipas|FC Lahti
Reipas (Lahti)=Reipas Lahti|Lahden Reipas|FC Lahti
Reipas Lahti=Reipas Lahti|Lahden Reipas|FC Lahti
Lahden Reipas=Reipas Lahti|Lahden Reipas|FC Lahti
FC Kuusysi (Lahti)=Kuusysi Lahti|FC Lahti
NEC (Nijmegen)=NEC
Olimpija Riga=
FC Universitate Riga=
FC Levski-Spartak=Levski Sofia
FC Vitosha (Sofia)=Levski Sofia
PSV (Eindhoven)=PSV
MP (Mikkeli)=Mikkelin Palloilijat|FC Mikkeli
Crvena Zvezda (Beograd)=Red Star Belgrade
Tsement Ararat=
Cork Hibernians=
FC Trakia (Plovdiv)=Botev Plovdiv
Pecsi Munkas SC=Pécsi Mecsek FC
FC Twente '65 (Enschede)=FC Twente
Newport County=Newport County
Swansea City=Swansea City
Swansea Town=Swansea City
Cardiff City=Cardiff City
Wrexham=Wrexham
Merthyr Tydfil=Merthyr Tydfil
Jeunesse Hautcharage=
Union Luxembourg=US Luxembourg
Vitoria FC (Setubal)=Vitória Futebol Clube
Vitoria SC (Guimaraes)=Vitória Sport Club
B93 (Københaben)=Boldklubben af 1893
17 Nentori (Tirana)=Tirana
KS 17 Nentori (Tirane)=Tirana
ASK Vorwärts (Berlin)=FC 91 Viktoria Frankfurt
1.FC Cologne=1.FC Köln
Austria/WAC=FK Austria Vienna
CSU Galati=
Kastoria=Kastoria
Pezoporikos (Larnaca)=AEK Larnaca
Pezoporikos (Lárnaka)=AEK Larnaca
Constructorul Chisinau=
Fandok Bobruisk=Fandok
IBA (Akureyri)=Knattspyrnufélag Akureyrar
Beerschot VAV=Beerschot VAC|Germinal Beerschot Antwerpen
Waterschei THOR=KRC Genk
Waterschei SV Thor=KRC Genk
SC Krems=SC Krems
Ikast FS=Football Club Midtjylland 1999
Llansantffraid=Total Network Solutions
Czarni Zagan=Czarni Zagan
Chimia Rimnicu Vilcea=
KTP Kotka=Kotkan TP
KTP (Kotka)=Kotkan TP
Gzira United=
FC Vaduz=FC Vaduz
B36 (Torshavn)=Bóitfelagið 36
B71 (Sandur)=
Sileks Kratovo=Sileks
Sloga Jugomagnat Skopje=
Sloga Jugomagnat (Skopje)=
Vardar Skopje=Vardar
FK Jablonec nad Nisou=FK Jablonec 97'''.split('\n')]}
D='/home/user/w/game/Data/';T=lambda b,o,n=51:b[o:o+n].split(b'\0')[0].decode('latin1')
c=open(D+'club.dat','rb').read();live=collections.defaultdict(bool)
for i in range(0,len(c),581): live[T(c,i+4)]|=struct.unpack_from('<i',c,i+0x53)[0]>=0
M={}
for q,co,ys,cc in o: M[(q,co)]=FIX.get(q) if q in FIX else (cc[0][2] if cc else '')
used=set(q for q,_,_,_ in o); assert set(FIX)<=used,set(FIX)-used
out=collections.OrderedDict();no=[]
for r in csv.DictReader(open('/mnt/project-files/Historical Data/Cup Winners Cup/CWC Entrants.csv',encoding='utf-8-sig')):
    v=M[(r['Club'],r['Country'])];l=out.setdefault(r['Season'][:4],[])
    if v:
        for a in v.split('|'): assert a[0]=='+' or a in live,a
        if v in l: print('twice',r['Season'],r['Club'],v)
        else: l.append(v)
    if not v or not any(a[0]=='+' or live[a] for a in v.split('|')): no.append((r['Season'][:4],r['Club']))
json.dump(out,open('src/core/seasons/cwc.json','w',encoding='utf8'),ensure_ascii=False,indent=0)
print({k:len(v) for k,v in out.items()});print(len(no),collections.Counter(a for a,_ in no));print(no)
