"""Offline originals for the workspace. Render with Blender's Python package (4.5) and Pillow."""
import bpy as b
from math import radians as rad, sin, cos, pi
from mathutils import Vector, Euler
from pathlib import Path
from PIL import Image
from tempfile import TemporaryDirectory
import sys

out=Path(__file__).resolve().parent.parent/'src'/'art'
out.mkdir(exist_ok=True,parents=True)
b.ops.wm.read_factory_settings(use_empty=True)
ctx=b.context
scene=ctx.scene
scene.render.engine='CYCLES'
scene.render.film_transparent=True
scene.cycles.samples=20
scene.cycles.max_bounces=5
scene.cycles.use_denoising=True
scene.cycles.use_adaptive_sampling=True
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGBA'
scene.render.threads_mode='FIXED'
scene.render.threads=8
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
try:
    p=ctx.preferences.addons['cycles'].preferences
    p.compute_device_type='OPTIX'
    p.get_devices()
    if any(d.type=='OPTIX' for d in p.devices):
        for d in p.devices: d.use=(d.type=='OPTIX')
        scene.cycles.device='GPU'
except Exception: pass
def col(h):
    return tuple(((int(h[k:k+2],16)/255+.055)/1.055)**2.4 for k in (0,2,4))+(1,)
def paint(h,m=0,r=.32,shine=.15,glow=0):
    a=b.data.materials.new(h)
    a.use_nodes=True
    bs=a.node_tree.nodes.get("Principled BSDF")
    bs.inputs['Base Color'].default_value=col(h)
    bs.inputs['Metallic'].default_value=m
    bs.inputs['Roughness'].default_value=r
    bs.inputs['Coat Weight'].default_value=shine
    bs.inputs['Coat Roughness'].default_value=.18
    if glow:
        bs.inputs['Emission Color'].default_value=col(h)
        bs.inputs['Emission Strength'].default_value=glow
    return a
def orient(o,target=(0,0,0)):
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
scene.world=b.data.worlds.new('studio')
scene.world.use_nodes=True
bg=scene.world.node_tree.nodes['Background']
bg.inputs[0].default_value=col('DCE7FF')
bg.inputs[1].default_value=.57
def area(pos,energy,size,hex,shape='DISK',length=2):
    b.ops.object.light_add(type='AREA',location=pos)
    obj=ctx.object
    obj.data.energy=energy
    obj.data.color=col(hex)[:3]
    obj.data.shape=shape
    obj.data.size=size
    if shape=='RECTANGLE':obj.data.size_y=length
    orient(obj)
area((-4,-4,6),620,5,'FFF9F4')
area((4,-2,2.8),230,4,'E3E8FF')
area((3,3,5),850,3,'ECF0FF','RECTANGLE',6)
area((-3,1,1),140,2,'FFFFFF','RECTANGLE',4)
area((0,-3,-3),60,4,'ECE6FF')
b.ops.object.camera_add(location=(0,-12,2.1))
cam=ctx.object
orient(cam)
scene.camera=cam
cam.data.type='ORTHO'
def em(parent=None,pos=(0,0,0),rot=(0,0,0)):
    o=b.data.objects.new('pivot',None)
    ctx.collection.objects.link(o)
    o.parent=parent
    o.location=pos
    o.rotation_euler=Euler(tuple(rad(i) for i in rot),'XYZ')
    return o
def finish(o,parent,mat,pos,rot=(0,0,0),bevel=0,smooth=True):
    o.location=pos
    o.parent=parent
    o.rotation_euler=Euler(tuple(rad(i) for i in rot),'XYZ')
    o.data.materials.append(mat)
    if bevel:
        be=o.modifiers.new('soft','BEVEL')
        be.width=bevel
        be.segments=10
        be.harden_normals=True
    if smooth and o.type=='MESH':
        for poly in o.data.polygons:poly.use_smooth=True
        if bevel or len(o.data.polygons)<180:
            no=o.modifiers.new('smooth','WEIGHTED_NORMAL')
            no.keep_sharp=True
    return o
def ball(parent,mat,x,y,z,w,h,d,rot=(0,0,0)):
    b.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=32)
    o=ctx.object
    o.scale=(w/2,h/2,d/2)
    return finish(o,parent,mat,(x,y,z),rot)
def box(parent,mat,x,y,z,w,h,d,bevel=.04,rot=(0,0,0)):
    b.ops.mesh.primitive_cube_add()
    o=ctx.object
    o.dimensions=(w,h,d)
    b.ops.object.transform_apply(location=False,rotation=False,scale=True)
    return finish(o,parent,mat,(x,y,z),rot,bevel)
def cyl(parent,mat,x,y,z,w,h,rot=(0,0,0),bevel=.03):
    b.ops.mesh.primitive_cylinder_add(vertices=80,radius=w/2,depth=h)
    return finish(ctx.object,parent,mat,(x,y,z),rot,bevel)
def tube(parent,mat,pts,r):
    c=b.data.curves.new('tube','CURVE')
    c.dimensions='3D'
    c.resolution_u=20
    c.bevel_depth=r
    c.bevel_resolution=5
    c.use_fill_caps=True
    s=c.splines.new(type='BEZIER')
    s.bezier_points.add(len(pts)-1)
    for p,pt in zip(s.bezier_points,pts):
        p.co=pt
        p.handle_left_type='AUTO'
        p.handle_right_type='AUTO'
    o=b.data.objects.new('line',c)
    ctx.collection.objects.link(o)
    finish(o,parent,mat,(0,0,0))
    for pt in [pts[0],pts[-1]]:ball(parent,mat,*pt,r*2,r*2,r*2)
def text(parent,mat,body,pos,size,extrude=.025,bev=.008,font='arialbd.ttf',rot=(90,0,0)):
    cu=b.data.curves.new('letters','FONT')
    cu.body=body
    cu.font=b.data.fonts.load('C:/Windows/Fonts/'+font,check_existing=True)
    cu.align_x='CENTER'
    cu.align_y='CENTER'
    cu.size=size
    cu.extrude=extrude
    cu.bevel_depth=bev
    cu.bevel_resolution=5
    cu.resolution_u=14
    obj=b.data.objects.new('title',cu)
    ctx.collection.objects.link(obj)
    return finish(obj,parent,mat,pos,rot)
def render(name,scale,width=380,crop=False,boost=1.0):
    cam.data.ortho_scale=scale
    scene.render.resolution_x=scene.render.resolution_y=width
    scene.render.resolution_percentage=100
    with TemporaryDirectory() as t:
        scene.render.filepath=str(Path(t)/'r.png')
        b.ops.render.render(write_still=True)
        im=Image.open(scene.render.filepath).convert('RGBA')
        if crop: im=im.crop(im.getbbox())
        if boost!=1:
            from PIL import ImageEnhance
            im=ImageEnhance.Color(im).enhance(boost)
        if width<500: im.thumbnail((240,240),Image.Resampling.LANCZOS)
        im.save(out/(name+'.webp'),quality=94,method=6)
    for o in list(scene.objects):
        if o.type not in ('CAMERA','LIGHT'):
            b.data.objects.remove(o,do_unlink=True)
    print(name,'ready',flush=True)
milk=paint('F9FBFF',.08,.24,.35)
vis=paint('101738',.35,.23,.28)
chrome=paint('C3CEEB',.72,.19)
dark=paint('282D46',.25,.35)
gold=paint('FFBD46',.38,.2)
def robot(i):
    a=['326AFF','8952FF','FA7F24','11BB9A','F35582','4486CA','EE9A19','6D77CF','0B96BC','E25283','7855EC','1178E6','8C59D9','08A484'][i]
    accent=paint(a,.12,.24,.45)
    face=paint(['70DFFF','D298FF','FFCE76','72FFE7','FF9DBE','7DDAFF','FFF093','A1BAFF','67F4FB','FFCDE5','D07BFF','8EE9FF','D6B6FF','6FFFF5'][i],.06,.27,glow=1.5)
    root=em(None,(0,0,-.14),(-3,[-6,5,-5,6,-5,6,-4,3,-4,5,-3,6,-4,3][i],[-13,14,-17,12,-10,12,-14,6,14,-15,12,-14,8,-12][i]))
    ball(root,accent,0,.03,-.65,1.05,.74,.82)
    ball(root,milk,0,-.1,-.63,.83,.68,.72)
    cyl(root,accent,0,-.45,-.61,.24,.04,(90,0,0))
    for s in [-1,1]:
        ball(root,milk,.58*s,0,-.68,.32,.45,.58,(10,-s*28,0))
    box(root,milk,0,0,.12,1.88,1.34,1.55,.6)
    glass=box(root,vis,0,-.551,.13,1.64,.57,1.44,.28)
    glass.scale.z=.66
    for s in [-1,1]:
        cyl(root,accent,s*.921,.01,.1,.64,.31,(0,90,0),.12)
        cyl(root,milk,s*1.065,.01,.1,.35,.055,(0,90,0))
        if i in [2,4,6,9,11,13]:
            tube(root,face,[(s*.41,-.837,.13),(s*.31,-.85,.25),(s*.21,-.843,.13)],.045)
        else:
            ball(root,face,s*.31,-.835,.165,.149,.056,.33)
        for j in [0,1]: ball(root,accent,s*(.51+j*.08),-.827,.016,.052,.024,.06)
    tube(root,face,[(-.09,-.842,.036),(0,-.847,-.018),(.09,-.842,.036)],.024)
    if i in [0,8]:
        tube(root,accent,[(-.94,0,.15),(-.75,0,.75),(-.19,0,.98),(.64,0,.83),(.94,0,.2)],.078)
        ball(root,accent,0,0,.915,.52,.52,.15)
        tube(root,chrome,[(0,0,.9),(.06,0,1.13)],.048)
        ball(root,accent,.065,0,1.16,.3,.3,.3)
    elif i in [1,6,10]:
        ball(root,accent,.09,0,.83,1.73,1.45,.62,(3,-7,2))
        cyl(root,accent,.17,0,1.12,.2,.16,(0,-15,0),.055)
        ball(root,gold,-.31,-.62,.89,.2,.12,.2)
    elif i in [2,11]:
        ball(root,accent,0,0,.7,1.76,1.4,.85)
        ball(root,accent,-.12,-.68,.64,1.6,.89,.16,(2,7,0))
        ball(root,milk,0,0,1.11,.24,.21,.11)
        text(root,milk,'#',(0,-.698,.85),.38,.014,.002)
    elif i in [3,12]:
        for s in [-1,1]:
            ball(root,accent,s*.45,.08,.93,.42,.36,.54,(0,s*24,0))
        box(root,accent,0,-.4,.79,.71,.41,.29,.1)
        for j in [-1,0,1]: box(root,milk,.19*j,-.62,.79,.075,.04,.24,.018,(0,-30,0))
    elif i in [4,13]:
        tube(root,accent,[(-.94,0,.15),(-.75,0,.75),(-.19,0,.99),(.64,0,.83),(.94,0,.2)],.1)
        tube(root,dark,[(.99,-.18,.1),(.93,-.48,-.18),(.6,-.8,-.29),(.34,-.85,-.26)],.04)
        ball(root,accent,.34,-.873,-.263,.3,.17,.165)
        for s in [-1,1]:ball(root,accent,-.53+s*.13,-.24,.95,.36,.3,.33,(0,s*25,0))
    else:
        tube(root,accent,[(-.15,0,.84),(-.42,0,1.12)],.065)
        ball(root,accent,-.45,0,1.14,.29,.28,.25)
    if i==9:
        ball(root,accent,.34,-.04,.9,.6,.49,.42,(4,12,0))
        ball(root,gold,.66,-.15,.88,.22,.32,.23)
    if i==8:
        for side in (-1,1):
            box(root,accent,side*.31,-.866,.16,.54,.045,.5,.117)
            box(root,vis,side*.31,-.889,.16,.458,.044,.403,.1)
            ball(root,face,side*.31,-.916,.16,.136,.06,.284)
        box(root,accent,0,-.86,.22,.118,.048,.073,.02)
    if i==10:
        for j in range(3):
            ball(root,[gold,milk,paint('FF4388')][j],-.31+.19*j,-.692,.888,.162,.12,.162)
    render('bot'+str(i),2.62,396,boost=1.17)
def human():
    skin=paint('E8A772',0,.52)
    hair=paint('242039',.0,.48)
    p=em(None,(0,0,.03),(-3,-3,-12))
    ball(p,paint('3957E5'),0,0,-1,1.9,1.1,1.4)
    ball(p,milk,0,-.2,-.7,1.02,.74,.55)
    cyl(p,skin,0,-.14,-.49,.54,.42)
    box(p,skin,0,0,.1,1.48,1.34,1.62,.63)
    for s in [-1,1]:
        ball(p,skin,s*.73,-.03,.02,.31,.28,.44)
        ball(p,hair,s*.305,-.66,.105,.125,.08,.18)
        tube(p,hair,[(s*.42,-.646,.309),(s*.299,-.672,.34),(s*.199,-.663,.322)],.03)
        ball(p,hair,s*.662,.057,.52,.28,1,.8)
        pts=[(s*.311+.275*cos(a*pi/8),-.721,.1+.223*sin(a*pi/8)) for a in range(17)]
        tube(p,hair,pts,.029)
        tube(p,hair,[(s*.58,-.72,.14),(s*.758,-.2,.174)],.03)
    tube(p,hair,[(-.04,-.725,.153),(.04,-.725,.153)],.025)
    ball(p,skin,0,-.67,-.018,.2,.21,.16)
    tube(p,paint('81341D'),[(-.144,-.646,-.19),(0,-.655,-.23),(.143,-.646,-.19)],.024)
    ball(p,hair,.04,.053,.762,1.59,1.33,.75)
    ball(p,hair,-.212,-.377,.818,1.3,.74,.612,(3,-17,0))
    ball(p,hair,.519,-.318,.74,.663,.679,.63)
    render('person',2.54,360,boost=1.12)
def teammate(k):
    skin=paint(['FDB484','EFA679','F7AE8B','DA9261'][k],0,.48)
    hair=paint(['3F2A36','201C30','6E342B','30213A'][k],.01,.36)
    shirt=paint(['4A7CFF','138E81','E94276','AD66EA'][k])
    p=em(None,(0,0,.03),(-3,[-5,4,4,-3][k],[12,-10,14,-11][k]))
    ball(p,shirt,0,.04,-1.03,1.97,1.17,1.4)
    ball(p,milk,0,-.18,-.67,.93,.67,.55)
    cyl(p,skin,0,-.14,-.49,.5,.45)
    box(p,skin,0,0,.12,1.46,1.34,1.57,.62)
    ball(p,hair,0,.108,.67,1.65,1.52,.96)
    for s in [-1,1]:
        ball(p,skin,s*.73,-.04,-.01,.31,.28,.42)
        ball(p,hair,s*.292,-.667,.055,.132,.085,.209)
        ball(p,milk,s*.292+.019,-.709,.091,.038,.013,.043)
        tube(p,hair,[(s*.396,-.646,.285),(s*.29,-.679,.313),(s*.198,-.661,.29)],.026)
        ball(p,paint('EA8175'),s*.434,-.643,-.064,.139,.023,.069)
        if k in [0,2]:
            ball(p,hair,s*.71,.147,.11,.36,1.16,1.54)
            ball(p,gold,s*.757,-.216,-.157,.118,.105,.14)
        else:
            ball(p,hair,s*.667,.127,.475,.26,1.04,.82)
    ball(p,skin,0,-.679,-.022,.16,.149,.15)
    tube(p,paint('85301C'),[(-.14,-.648,-.167),(0,-.654,-.22),(.141,-.648,-.167)],.026)
    if k==0:
        ball(p,hair,.42,.39,.962,.62,.65,.68)
        ball(p,hair,.035,.22,.14,1.7,1.26,1.98)
        ball(p,hair,-.354,-.366,.676,1.05,.764,.47,(3,-27,0))
        ball(p,hair,.396,-.347,.68,.881,.729,.516,(0,27,0))
    if k==1:
        for i in range(5): ball(p,hair,-.48+.24*i,-.36,.79,.64,.72,.54,(0,17,0))
    if k==2:
        ball(p,hair,.03,.22,.081,1.7,1.2,2.12)
        ball(p,hair,.236,-.354,.738,1.28,.772,.634,(2,24,0))
        ball(p,hair,-.56,-.334,.6,.555,.642,.708,(2,20,0))
        tube(p,shirt,[(-.81,-.1,.23),(-.63,-.28,.946),(0,-.331,1.093),(.644,-.28,.945),(.834,-.1,.23)],.071)
        for s in [-1,1]:cyl(p,shirt,s*.837,-.031,.16,.552,.26,(0,90,0),.106)
        tube(p,dark,[(.922,-.146,.09),(.79,-.617,-.216),(.417,-.828,-.258)],.036)
        ball(p,dark,.4,-.82,-.258,.19,.177,.151)
    if k==3:
        ball(p,hair,.226,-.41,.814,1.383,.78,.66,(0,19,0))
        ball(p,hair,-.58,-.34,.676,.56,.72,.69)
    render('staff'+str(k),2.61,320,boost=1.09)
if __name__=='__main__':
    for arg in sys.argv[1:]:
        if arg.startswith('bot'): robot(int(arg[3:]))
        if arg=='person': human()
        if arg.startswith('staff'): teammate(int(arg[-1]))
