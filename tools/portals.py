"""Original studio illustrations for the three workspace entry points."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from artwork import *

def rounded(p,mat,x,y,z,w,d,h,r,rot=(0,0,0)):
    thick=max(r*2.2,d)
    o=box(p,mat,x,y,z,w,thick,h,r,rot)
    o.scale.y=d/thick
    return o

def prism(p,mat,points,y,d,r=.05):
    mesh=b.data.meshes.new("motif")
    n=len(points)
    v=[(x,y+dy,z) for dy in (0,d) for x,z in points]
    faces=[tuple(range(n)),tuple(range(n,2*n))[::-1]]+[(i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n)]
    mesh.from_pydata(v,[],faces)
    mesh.update()
    o=b.data.objects.new('motif',mesh)
    ctx.collection.objects.link(o)
    return finish(o,p,mat,(0,0,0),bevel=r)
def sparkle(p,x,y,z,r,mat):
    pts=[]
    for i in range(8):
        f=r*(.39 if i%2 else 1)
        pts.append((x+f*cos(pi*i/4),z+f*1.13*sin(pi*i/4)))
    prism(p,mat,pts,y,.12,.037)
scene.cycles.samples=24
cream=paint("FFFDF8",.06,.26,.31)
sapphire=paint("265FF4",.11,.22,.32)
cyan=paint("7BDFFF",.05,.23,.38)
indigo=paint("4733D1",.28,.21,.36)
violet=paint("8855FF",.11,.19,.47)
peach=paint("FF7868",.1,.19,.37)
rose=paint("FB3762",.23,.23,.42)
burgundy=paint("990E56",.33,.24,.42)
amber=paint("FFB124",.25,.2,.28)
azure=paint("4384FF",.05,.24,.38)
def picture():
    p=em(None,(-.1,0,.02),(-10,-9,-17))
    back=em(p,(.12,.29,.03),(0,22,0))
    rounded(back,azure,0,.1,0,3,.31,2.42,.32)
    rounded(back,milk,0,-.08,0,2.85,.06,2.25,.24)
    rounded(p,cream,0,0,0,3,.36,2.42,.32)
    rounded(p,cyan,0,-.18,.025,2.73,.071,2.12,.24)
    cyl(p,amber,-.72,-.3,.51,.49,.18,(90,0,0),.087)
    prism(p,azure,[(-1.34,-.83),(-1.34,-.36),(-.59,.2),(.66,-.99),(-1.19,-.99)],-.36,.19,.09)
    prism(p,sapphire,[(-.96,-1.02),(.47,.43),(.61,.43),(1.36,-.4),(1.36,-.87),(1.21,-1.02)],-.43,.22,.09)
    pencil=em(p,(1.18,-.53,-.13),(0,37,0))
    cyl(pencil,amber,0,0,0,.39,1.86,bevel=.052)
    cyl(pencil,cream,0,0,.8,.405,.16,bevel=.028)
    cyl(pencil,peach,0,0,1.006,.39,.295,bevel=.075)
    b.ops.mesh.primitive_cone_add(vertices=48,radius1=.026,radius2=.186,depth=.45)
    finish(ctx.object,pencil,paint('FFECCB'),(0,0,-1.12),bevel=.018)
    ball(pencil,dark,0,0,-1.318,.098,.098,.167)
    sparkle(p,-1.66,-.25,1.27,.32,amber)
    ball(p,sapphire,-1.98,.05,.56,.23,.23,.23)
    render('entry-images',5.25,720,crop=True,boost=1.18)
def cinema():
    p=em(None,(.06,0,-.24),(-8,-9,16))
    rounded(p,indigo,0,0,-.03,3.17,.56,2.21,.34)
    rounded(p,violet,0,-.21,-.03,3.12,.34,2.2,.34)
    rounded(p,indigo,0,-.04,1.01,3.24,.57,.45,.115)
    q=em(p,(-1.57,0,1.28),(0,-15,0))
    rounded(q,indigo,1.59,-.034,.12,3.24,.57,.47,.111)
    for i in range(4):
        x=i*.762-1.13
        prism(p,cream,[(x-.23,.799),(x+.18,.799),(x+.41,1.205),(x,1.205)],-.35,.08,.018)
        prism(q,cream,[(x+1.58,-.075),(x+2,-.075),(x+1.78,.33),(x+1.36,.33)],-.349,.08,.019)
    cyl(p,chrome,-1.454,-.352,1.21,.243,.11,(90,0,0),.04)
    prism(p,cream,[(-.34,-.784),(.668,-.127),(-.34,.519)],-.657,.33,.127)
    sparkle(p,1.77,-.37,.48,.3,amber)
    ball(p,violet,1.94,.15,-.36,.26,.26,.26)
    ball(p,cyan,-1.95,.04,.02,.31,.31,.31)
    render('entry-video',5.5,720,crop=True,boost=1.18)
def live():
    p=em(None,(0,0,.13),(-7,9,-17))
    box(p,burgundy,0,0,-1.12,.29,.3,.86,.14)
    cyl(p,rose,0,0,-1.55,1.74,.21,bevel=.105)
    cyl(p,cream,0,0,-1.47,1.28,.16,bevel=.071)
    tube(p,peach,[(-1,0,.34),(-.98,0,-.38),(-.72,0,-.8),(0,0,-.98),(.72,0,-.8),(.98,0,-.38),(1,0,.34)],.13)
    r=em(p,(0,0,.42),(6,0,0))
    box(r,rose,0,0,0,1.51,1.35,2.34,.667)
    box(r,cream,0,-.04,.35,1.38,1.31,1.61,.613)
    for i in range(4):
        rounded(r,burgundy,0,-.691,.005+i*.2,.74-(i==3)*.15,.06,.093,.045)
    ball(r,amber,0,-.68,-.685,.2,.083,.2)
    for side in [-1,1]:
        cyl(p,cream,side,0,.34,.41,.33,(0,90,0),.1)
        cyl(p,amber,side*1.18,0,.34,.245,.089,(0,90,0),.04)
        for j in range(2):
            tube(p,rose if j==0 else peach,[(side*(1.25+.42*j),0,.49-.18*j),(side*(1.43+.42*j),0,.91),(side*(1.25+.42*j),0,1.33+.18*j)],.092)
    sparkle(p,1.42,-.07,-.61,.31,amber)
    render('entry-live',5,720,crop=True,boost=1.16)
picture()
cinema()
live()
