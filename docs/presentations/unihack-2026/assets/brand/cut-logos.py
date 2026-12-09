# Cut UNIHACK brand marks out of the organiser's AVIF cards into transparent PNGs.
import numpy as np, sys
from PIL import Image
SRC=sys.argv[1]; OUT=sys.argv[2]
def load(n): return np.asarray(Image.open(f'{SRC}/{n}.png').convert('RGB')).astype(float)
def white(a):   # white marks: alpha from the darkest channel (red blocks have a dark G/B, so they drop out)
    m=a.min(axis=2); return np.clip((m-45)/(200-45),0,1)
def redwhite(a):  # avalanche: white text + red triangle on a near-black ground
    w=white(a); r=np.clip((a[...,0]-a[...,1:].max(axis=2)-60)/(140-60),0,1); return np.maximum(w,r)
def red(a):     # UNIHACK: bright red over a darker red block
    r=np.clip((a[...,0]-150)/(215-150),0,1)*(a[...,1]<120); return r
def cut(n,box,name,mode='white',pad=6):
    a=load(n); x0,y0,x1,y1=box; c=a[y0:y1,x0:x1]
    al={'white':white,'red':red,'redwhite':redwhite}[mode](c)
    ys,xs=np.where(al>0.35); c,al=c[ys.min()-pad if ys.min()>pad else 0:ys.max()+pad, xs.min()-pad if xs.min()>pad else 0:xs.max()+pad], al[ys.min()-pad if ys.min()>pad else 0:ys.max()+pad, xs.min()-pad if xs.min()>pad else 0:xs.max()+pad]
    rgb=np.full(c.shape,255.0)
    if mode!='white':
        rgb=np.clip(c/np.maximum(al[...,None],1e-3),0,255)
        rgb=np.where((al>0)[...,None]&(c.min(axis=2)>150)[...,None],255,rgb)
    out=np.dstack([rgb,al*255]).astype(np.uint8); Image.fromarray(out,'RGBA').save(f'{OUT}/{name}.png'); print(name,out.shape[1],'x',out.shape[0])
cut('125',(500,250,1140,345),'team1-vietnam','redwhite')
cut('125',(250,390,1390,600),'unihack','red')
cut('125',(660,1255,950,1320),'avalanche','redwhite')
cut('126',(650,380,960,640),'mexc-ventures')
cut('124',(470,1030,780,1190),'herond')
cut('124',(790,1030,1150,1190),'vnuhcm-innovation-hub')
cut('129',(460,410,900,610),'greenwich')
cut('128',(540,420,1060,600),'duy-tan')
cut('130',(470,410,1130,610),'hust-idte')
cut('123',(925,548,1030,608),'vku')
cut('127',(200,400,620,560),'sqrdao')
cut('127',(680,380,980,580),'danang-fintech-lab')
cut('127',(1040,370,1390,580),'pixel-partner')
