import json,re,sys,collections
S=sys.argv[1];R=json.load(open(S+'/v4/read.json'));n='cs dl dd sd mr tp mv ft pa bh pc id pd ls st bl rb sp ac sr vt sm'.split()
def inch(s):
    d=re.sub(r'\D','',s);f,r=int(d[0]),d[1:]
    if f==7:return 84+int(r[0])
    if r[:2] in('17','11'):return 83
    if r[:2]=='10':return 82
    return 72+int(r[0])
D={};seen=collections.Counter();T={};bad=chk=0;base=[int(re.sub(r'\D','',x)) for x in R[0]['caps']]
for k,r in enumerate(R):
    L=r['left'];h,w=inch(L[1]),inch(L[2]);lb=int(re.sub(r'\D','',L[3])[:3]);A=L[4].upper()
    an='Shooting' if 'SHOO' in A else 'Playmaking' if 'PLAY' in A else 'None';b='Normal' if L[5].upper().replace(' ','').startswith(('NOR','NOM')) else '?'+L[5]
    c=[int(re.sub(r'\D','',x)) for x in r['caps']]
    for a,x,y,d in zip(n,c,base,r['delta']):
        m=re.fullmatch(r'\s*[+-]?(\d+)\s*',d)
        if m and int(m[1]):
            chk+=1
            if int(m[1])!=abs(x-y):bad+=1;print('check',k,a,'cap',x,'default',y,'shown',d)
        elif x!=y and abs(x-y)>3 and d.strip() in('','0'):print('unread',k,a,x-y,repr(d))
    K=(h,w,lb,b,an);seen[K]+=1
    if K in D and D[K]!=c:print('CONFLICT',k,K,[(a,x,y) for a,x,y in zip(n,D[K],c) if x!=y])
    D.setdefault(K,c)
print('cross-checked',chk,'disagree',bad,'bodies',len(D),'seen twice+',sum(v>1 for v in seen.values()))
for K in sorted(D,key=str):print(K,seen[K],*D[K])
json.dump([dict(zip(('height','wingspan','weight','body','anomaly'),K),caps=c) for K,c in D.items()],open(S+'/sf_rows.json','w'))
