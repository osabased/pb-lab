import subprocess,sys,json,re,cv2,numpy as np
from concurrent.futures import ThreadPoolExecutor
S,V=sys.argv[1:3]
W,H=1920,1080
p=subprocess.Popen(['ffmpeg','-v','error','-threads','4','-i',V,'-vf','fps=10','-pix_fmt','gray','-f','rawvideo','-'],stdout=subprocess.PIPE)
rows=[slice(90,160),slice(207,277),slice(323,393),slice(440,510),slice(556,626),slice(673,743)]
sig=lambda a:np.concatenate([np.vstack([a[r,100:640] for r in rows]).ravel()>200,(a[80:880,1780:1870]>170).ravel()])
seg=[];prev=None;start=0;i=0;hold=None
while True:
    b=p.stdout.read(W*H)
    if len(b)<W*H:break
    a=np.frombuffer(b,np.uint8).reshape(H,W);s=sig(a)
    if prev is None or (s!=prev).sum()>90:
        if hold is not None:seg.append((start,i-1,hold))
        start=i;hold=a
    else:hold=a
    prev=s;i+=1
seg.append((start,i-1,hold))
seg=[x for x in seg if x[1]-x[0]>=1]
print('frames',i,'stable screens',len(seg))
from rapidocr_onnxruntime import RapidOCR
o=RapidOCR()
names=['Close Shot','Driving Layup','Driving Dunk','Standing Dunk','Mid-Range Shot','Three-Point Shot','Moving Shot','Free Throw','Pass Accuracy','Ball Handle','Post Control','Interior Defense','Perimeter Defense','Lateral Speed','Steal','Block','Rebound','Speed','Acceleration','Strength','Vertical','Stamina']
yy=[97,127,155,185,259,288,317,347,418,446,475,545,573,600,628,656,683,756,783,810,836,863]
def one(c,sc=3):
    im=cv2.resize(cv2.copyMakeBorder(c,8,8,12,12,cv2.BORDER_REPLICATE),None,fx=sc,fy=sc,interpolation=cv2.INTER_CUBIC)
    r,_=o(cv2.cvtColor(im,cv2.COLOR_GRAY2BGR),use_det=False,use_cls=False);return r[0][0] if r else ''
out=[]
for k,(a0,a1,a) in enumerate(seg):
    L=[one(a[r.start+6:r.stop-6,100:640],1) for r in rows]
    caps=[one(a[y-12:y+12,1800:1834]) for y in yy]
    dl=[]
    for y in yy:
        c=a[y-13:y+15,1829:1868];dl.append(one(c) if c.max()>int(np.median(c))+45 else '')
    out.append(dict(t=a0/10,n=a1-a0+1,left=L,caps=caps,delta=dl))
    cv2.imwrite(f'{S}/v4/s{k:02d}.png',np.hstack([a[60:900,80:660],a[60:900,1430:1900]]))
    print(k,out[-1]['t'],out[-1]['n'],L[1:],' '.join(caps),'|',' '.join(x or '0' for x in dl))
json.dump(out,open(S+'/v4/read.json','w'))
