"""Render the reusable, transparent foregrounds for the editorial covers."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from artwork import *
deep=paint('201B40',.48,.16)
white=paint('FFFBEF',.14,.24)
edge=paint('F2D395',.68,.22)
rubber=paint('1B2234',.01,.58)
def capsule(p,mat,x,y,z,w,d,h,r):
    o=box(p,mat,x,y,z,w,max(d,r*2.1),h,r)
    o.scale.y=d/max(d,r*2.1)
    return o
def sim(p,x,y,z,rot,trim,n,plate=False):
    s=em(p,(x,y,z),rot)
    mat=paint(trim,.22,.23)
    capsule(s,mat,0,0,0,3.65,.21,1.92 if not plate else 1.35,.21)
    if not plate:
        capsule(s,gold,-1.12,-.115,.22,.68,.06,.59,.094)
        for k in [-1,1]:
            box(s,deep,-1.12+k*.121,-.149,.228,.017,.006,.56,.001)
            box(s,deep,-1.12,-.15,.23+k*.109,.655,.008,.017,.001)
        for k in [1,2,3]:
            capsule(s,white,.82+k*.17,-.12,.305+k*.05,.086,.054,.065+.1*k,.03)
        text(s,white,n,(0,-.14,-.44),.5,.011,.004)
    else:
        for xx in [-1.54,1.54]:
            cyl(s,chrome,xx,-.12,0,.125,.05,(90,0,0),.023)
        text(s,white,n,(0,-.14,.024),.73,.018,.004)
    return s
def phone(i):
    p=em(None,(0,0,0),(-10,12 if i!=1 else -13,-24 if i!=1 else 24))
    capsule(p,chrome,0,0,0,1.9,.23,3.68,.316)
    capsule(p,dark,0,-.12,0,1.864,.12,3.64,.305)
    shell=paint(['36305C','184398','7F2F20'][i],.23,.24)
    capsule(p,shell,0,-.189,0,1.758,.036,3.53,.288)
    capsule(p,vis,0,-.232,1.549,.563,.034,.123,.06)
    ball(p,chrome,.197,-.256,1.55,.058,.018,.058)
    for z in [.94,.52]:
        box(p,chrome,-.966,0,z,.052,.077,.3,.021)
    if i!=2:
        for j in range(12):
            x=(j%3-1)*.456
            z=.29-(j//3)*.43
            cyl(p,paint('505377' if i==0 else '3E72B7',.08,.28),x,-.221,z,.36,.056,(90,0,0),.023)
            text(p,white,'123456789*0#'[j],(x,-.252,z+.012),.219,.008,.001)
        text(p,white,'***  '+('8888' if not i else '6666'),(0,-.22,1.0),.383,.008,.001)
        cyl(p,paint('16D598'),0,-.233,-1.39,.399,.087,(90,0,0),.022)
        q=em(p,(0,-.283,-1.39),(0,-38,0))
        tube(q,white,[(-.116,0,.034),(0,0,-.021),(.116,0,.034)],.025)
        for x in [-.102,.102]:box(q,white,x,0,.043,.074,.038,.067,.016)
    else:
        text(p,edge,'VIP',(0,-.25,.95),.54,.017,.008)
        text(p,white,'NO. 088',(0,-.25,.39),.21,.015,.007)
    sim(em(None,(.79 if i!=1 else -.81,-.95,-.67 if i!=2 else -.52),(2,-12 if i!=1 else 9,12 if i!=1 else -12)),0,0,0,(0,0,0),['5244FB','087572','AE3C1A'][i],['***  8888','***  6666','***  9999'][i]).scale=(.756,)*3
    render('product'+str(i),5.3,1080,True,1.28)
def numerals(i,num,hex,metal):
    p=em(None,(0,0,0),(-5,(-11 if i%2==0 else 9),-24 if i%2==0 else 25))
    face=paint(hex,metal,.214,.5)
    for j,letter in enumerate(num):
        text(p,face,letter,((j-(len(num)-1)*.5)*1.38,0,0),2.84,.251,.064)
    render('product'+str(i),len(num)*1.75+1.1,1160,True,1.35)
def plates():
    for i,(bg,fg) in enumerate([('191869','2548DF'),('2B2C38','109C74'),('323540','B57421')]):
        r=em(None,(0,0,0),(-2,0,0))
        sim(r,-.22,.2,.41,(4,8,20),bg,'A·6 6 6',True)
        sim(r,.18,-.41,-.37,(-5,-10,-22),fg,'A·8 8 8',True)
        render('product'+str(8+i),5,1070,True,1.28)
def car(i):
    p=em(None,(0,0,-.6),(0,0,-32 if i%2==0 else 33))
    body=paint(['EAB143','7885E9','F4F6FF'][i-11],.45,.2,.45)
    box(p,body,0,0,.43,2.16,3.89,.825,.357)
    box(p,body,0,.04,.316,2.17,4,.49,.22)
    box(p,vis,0,.16,.87,1.86,2.49,1.35,.59)
    box(p,body,0,.163,1.453,1.419,1.432,.216,.103)
    for s in [-1,1]:
        for end in [-1,1]:
            cyl(p,rubber,s*1.005,end*1.208,.203,.795,.355,(0,90,0),.102)
            cyl(p,chrome,s*1.189,end*1.208,.203,.55,.055,(0,90,0),.025)
            cyl(p,deep,s*1.22,end*1.208,.203,.404,.038,(0,90,0),.015)
            for j in range(5):
                cyl(p,chrome,s*1.25,end*1.208+.108*cos(pi*2/5*j),.203+.108*sin(pi*2/5*j),.069,.031,(0,90,0),.009)
        box(p,body,s*.91,.042,1.14,.073,.13,.741,.035)
        ball(p,body,s*1.028,-.73,1.016,.413,.23,.21)
        capsule(p,vis,s*.706,-1.91,.61,.46,.118,.241,.114)
        capsule(p,white,s*.706,-1.955,.61,.371,.107,.174,.081)
        box(p,chrome,s*.943,.502,1.073,.04,.22,.07,.014)
    capsule(p,rubber,0,-1.977,.395,.978,.13,.376,.081)
    sim(p,0,-2.072,.399,(0,0,0),'215DDC','A·8 8 8',True).scale=(.216,)*3
    render('product'+str(i),5.2,1120,True,1.22)
for i in range(3):phone(i)
for args in [(3,'888','FFC347',.68),(4,'666','6D5BF9',.4),(5,'520','F75C55',.42),(6,'168','FBD697',.72),(7,'8888','DED7FB',.52)]:
    numerals(*args)
plates()
for j in range(11,14):car(j)
