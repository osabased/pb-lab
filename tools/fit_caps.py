# Run from the project root: uv run --with scipy --with numpy python tools/fit_caps.py
import json,numpy as np
from scipy.optimize import linprog
n='cs dl dd sd mr tp mv ft pa bh pc id pd ls st bl rb sp ac sr vt sm'.split()
cats=['Slim','Narrow','Built','Bulky','Post-Scoring','Defense','Finishing','Shooting','Playmaking','Agility','Narrow+Defense','Built+Defense','Bulky+Defense','Slim+Defense']
# Columns: base, 3 sizes, cats, 3 extra sizes on Defense bodies, the tall step, extra height on Shooting bodies.
EXTRA=4+len(cats);K=EXTRA+5
def f(h,w,l,b,a):
    H,W,L=origin
    return np.array([1,h-H,w-W,(l-L)/5]+[float(c in(b,a,b+'+'+a)) for c in cats]+[x*(a=='Defense') for x in((l-L)/5,h-H,w-W)]+[float(a=='None' and b!='Narrow' and h>=tall),(h-H)*(a=='Shooting')])
# limits: highest cap any body can have, any body with that anomaly, that body type with it, or that height. tall: height from which bodies other than Narrow, without an anomaly, get a Strength step.
# Height limits are only listed where a reading shows one; the game does not follow a fixed step per inch.
# flat: stats where Defense ignores wingspan and treats Slim, Narrow and Normal alike, with any other body-type effects fixed there.
# steep: stats where height counts extra on Shooting bodies. Three measured bodies need it for Block, but weight would explain them as well.
# prior: position whose effects are used where this one's data leaves room. published: caps from guides. presets: in-game preset stats, which their body's caps must allow.
POS={'SG':dict(origin=(77,79,200),limits={'id':80,'sr':91},tall=99,flat={},prior=None,
    published=[((77,77,185),dict(tp=99,bh=89,dd=74,pd=85,bl=61)),((80,85,180),dict(tp=89,bh=76,dd=88,pd=95,bl=75))],
    presets=[(77,77,185,'Slim','None','77-86-25-25-98-97-86-53-88-89-25-55-81-88-25-25-25-95-81-66-25-94'),(79,79,180,'Slim','None','77-86-25-25-97-97-86-80-81-86-25-59-90-87-25-25-25-94-80-66-25-92'),(75,77,185,'Slim','None','35-65-25-25-98-97-86-55-88-88-25-51-81-90-84-25-25-96-80-55-25-94'),(80,85,180,'Slim','None','35-65-87-25-87-88-75-50-81-74-25-65-95-86-72-25-25-93-90-67-89-87')]),
  'PG':dict(origin=(73,75,180),limits={'id':70,'Finishing':{'st':89},'Post-Scoring':{'st':89},'Defense':{'pd':96},'Built+Defense':{'pd':95},'Bulky+Defense':{'pd':94}},tall=76,
    flat={'pd':{'Built':-1,'Bulky':-2},'ls':{},'sp':{},'ac':{},'vt':{}},prior='SG',published=[],
    presets=[(74,74,175,'Slim','None','77-86-25-25-93-93-81-52-96-96-25-49-80-96-90-25-25-98-90-61-25-92'),(78,78,160,'Narrow','None','40-70-78-25-91-91-81-55-96-90-25-53-81-99-84-25-25-99-85-56-75-89'),(77,81,160,'Slim','None','77-91-25-25-87-86-75-80-96-86-25-56-85-99-97-25-25-97-95-61-25-92'),(75,75,160,'Normal','Finishing','64-90-89-25-75-76-45-54-81-90-25-52-80-94-89-25-25-99-95-71-89-92')]),
  'SF':dict(origin=(79,81,230),limits={'bl':95},tall=99,flat={},steep=['bl'],prior='SG',published=[],
    presets=[(80,80,200,'Slim','None','40-60-95-25-87-85-57-60-81-83-25-78-95-88-25-85-25-89-80-71-95-84'),(82,82,200,'Slim','Shooting','31-60-89-25-95-91-65-60-71-74-25-78-97-83-25-89-25-86-84-71-89-87'),(79,79,200,'Narrow','Playmaking','51-81-84-25-87-84-75-60-81-96-25-68-81-87-25-25-25-95-85-52-85-84'),(82,87,200,'Narrow','None','25-50-96-25-81-76-51-55-71-70-25-84-97-88-25-94-82-89-80-71-95-82')]),
  'PF':dict(origin=(81,83,260),limits={'sp':90,'ac':90,'83':{'bh':88},'84':{'bh':86}},tall=99,flat={},prior='SF',published=[],presets=[]),
  'C':dict(origin=(84,86,275),limits={'sp':85,'ac':85,'ls':90,'81':{'bh':92},'82':{'bh':90},'83':{'bh':88},'84':{'bh':86},'85':{'ls':88},'86':{'ls':86},'87':{'ls':84}},tall=99,flat={},prior='PF',published=[],presets=[])}
F=lambda r:f(r['height'],r['wingspan'],r['weight'],r['body'],r['anomaly'])
# Defense does not simply add to size and body type. Each stat uses the fewest of the Defense terms that let it fit.
# The last step cancels wingspan on Defense bodies: Perimeter Defense stays at 96-98 there, and too few of them are measured to fit both height and wingspan.
def nearest(target,A,b,bounds,margin,eq):
    # Of all coefficients that keep the margin, the ones closest to the prior position's.
    J=range(1,EXTRA+3);k=len(J)
    G=[np.r_[a[:-1],np.zeros(k)] for a in A];h=[v-margin for v in b]
    for q,j in enumerate(J):
        for sign in(1,-1):
            z=np.zeros(K+k);z[j]=sign;z[K+q]=-1;G.append(z);h.append(sign*target[j])
    return linprog(np.r_[np.zeros(K),np.ones(k)],A_ub=G,b_ub=h,bounds=bounds+[(0,None)]*k,A_eq=[np.r_[e,np.zeros(k)] for e,_ in eq] or None,b_eq=[v for _,v in eq] or None).x[:K]
def fit(rows,ext=True):
    P=[];M=[]
    for i,a in enumerate(n):
        A=[];b=[]
        def add(x,c,cap,lower=False):
            A.append(np.r_[-x,1]);b.append(-(c-.5))
            if c<cap and not lower:A.append(np.r_[x,1]);b.append(c+.5)
        for r in rows:add(F(r),r['caps'][i],ce(a,r['body'],r['anomaly'],r['height']))
        if ext:
            for (h,w,l),e in pub:
                if a in e:add(f(h,w,l,'Slim','None'),e[a],99)
            for h,w,l,b_,a_,v in low:add(f(h,w,l,b_,a_),int(v.split('-')[i]),99,True)
        free,off=(None,None),(0,0);step=[free if a=='sr' and tall<99 else off,free if a in steep else off]
        main=[free]*8+[free if c in anomalies else off for c in cats[4:10]]
        if prior is None:
            for extra in ([off]*7,[off]*4+[free,off,off],[free]*5+[off]*2,[free]*7):
                cancel=dict(A_eq=[[float(j in(2,EXTRA+2)) for j in range(K+1)]],b_eq=[0]) if extra[-1]==free else {}
                r=linprog(np.r_[np.zeros(K),-1],A_ub=A,b_ub=b,bounds=main+extra+step+[(None,.5)],**cancel)
                if r.x[-1]>.03:break
            P.append(r.x[:K]);M.append(r.x[-1]);continue
        eq=[]
        if a in flat:
            for all_,on,total in [(2,EXTRA+2,0),(4,4+cats.index('Slim+Defense'),0),(5,4+cats.index('Narrow+Defense'),0)]+[(4+cats.index(t),4+cats.index(t+'+Defense'),v) for t,v in flat[a].items()]:eq.append((np.array([float(j in(all_,on)) for j in range(K)]),total))
        for extra in ([free]*7,) if eq else ([off]*7,[free]*7):
            bounds=main+extra+step
            r=linprog(np.r_[np.zeros(K),-1],A_ub=A,b_ub=b,bounds=bounds+[(None,.5)],A_eq=[np.r_[e,0] for e,_ in eq] or None,b_eq=[v for _,v in eq] or None)
            if r.x[-1]>.015:break
        P.append(nearest(prior[i],A,b,bounds,.7*r.x[-1],eq) if r.x[-1]>0 else r.x[:K]);M.append(r.x[-1])
    return np.array(P),M
def pred(P,r):
    v=np.floor(P@F(r)+.5);return np.array([max(25,min(ce(a,r['body'],r['anomaly'],r['height']),x)) for a,x in zip(n,v)])
out={}
for pos,cfg in POS.items():
    origin,limits,tall,flat,pub,low=(cfg[k] for k in('origin','limits','tall','flat','published','presets'))
    steep=cfg.get('steep',[]);prior=out[cfg['prior']][1] if cfg['prior'] else None
    ce=lambda a,b,an,h:min([limits.get(a,99)]+[limits.get(k,{}).get(a,99) for k in(an,b+'+'+an,str(h))])
    D=json.load(open(f'data/{pos.lower()}-caps.json'));anomalies={r['anomaly'] for r in D}
    P,M=fit(D);print(pos,'margins',dict(zip(n,np.round(M,2))))
    print('unreproduced',[(F(r)[1:4].tolist(),r['body'],r['anomaly'],{a:int(x) for a,x in zip(n,pred(P,r)-r['caps']) if x}) for r in D if (pred(P,r)!=r['caps']).any()])
    tot=[]
    for r in D[-14:]:
        Q,_=fit([x for x in D if x is not r]);e=pred(Q,r)-r['caps'];tot+=list(e);print('left out',r['height'],r['wingspan'],r['weight'],r['body'],r['anomaly'],'exact',int((e==0).sum()),{a:int(x) for a,x in zip(n,e) if x})
    t=np.abs(tot);print('overall exact %.0f%%, within 1 %.0f%%, max %d'%(100*(t==0).mean(),100*(t<=1).mean(),t.max()))
    print('stats using the extra terms',[a for a,p in zip(n,P) if abs(p[4+cats.index('Narrow+Defense'):]).sum()>1e-6])
    out[pos]=(D,P,origin,limits,tall)
js=lambda body:'{ '+', '.join(f'{p}: {body(*v)}' for p,v in out.items())+' }'
rows=lambda D:'[\n'+''.join(f"  [{r['height']}, {r['wingspan']}, {r['weight']}, '{r['body']}', '{r['anomaly']}', {json.dumps(r['caps'])}],\n" for r in D)+']'
coef=lambda P:'[\n'+''.join('  ['+', '.join(str(round(x,4)+0) for x in p)+f'], // {a}\n' for a,p in zip(n,P))+']'
open('engine/caps-data.js','w',encoding='utf8',newline='\n').write(f'''// Generated by tools/fit_caps.py from data/*-caps.json. Do not edit.
// MEASURED: read from in-game Player Profile screens. Row: height, wingspan, weight, body, anomaly, 22 caps in ATTRS order.
export const MEASURED = {js(lambda D,P,o,l,t:rows(D))};
// COEF columns: base, per inch of height, per inch of wingspan, per 5 lb, one per entry of TERMS, then extra per 5 lb, inch of height and inch of wingspan on Defense bodies, then the TALL step, then extra per inch of height on Shooting bodies.
export const TERMS = [{', '.join(f"'{c}'" for c in cats)}];
export const ORIGIN = {js(lambda D,P,o,l,t:'{ height: %d, wingspan: %d, weight: %d }'%o)};
export const COEF = {js(lambda D,P,o,l,t:coef(P))};
export const CEILING = {json.dumps({p:v[3] for p,v in out.items()})};
// Height from which bodies without an anomaly, except Narrow ones, get the second-last COEF column.
export const TALL = {json.dumps({p:v[4] for p,v in out.items()})};
''')
