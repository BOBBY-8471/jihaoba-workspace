"""Build the optional original 3-D illustrations with Blender 4.5 (bpy)."""
import bpy,sys,os,math
from mathutils import Vector,Quaternion
from math import pi,sin,cos,radians,sqrt
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.render.resolution_percentage=100
scene.cycles.samples=28
scene.cycles.use_denoising=True
scene.cycles.max_bounces=6
scene.render.threads_mode='FIXED'
scene.render.threads=10
scene.render.film_transparent=True
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGBA'
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
world=bpy.data.worlds.new('Studio')
scene.world=world
world.use_nodes=True
world.node_tree.nodes.get('Background').inputs[0].default_value=(.57,.69,.75,1)
world.node_tree.nodes.get('Background').inputs[1].default_value=.67

def mat(name,base,metal=.0,rough=.29,spec=.45,coat=.18,emission=0):
    m=bpy.data.materials.new(name=name)
    m.use_nodes=True
    main=m.node_tree.nodes.get('Principled BSDF')
    main.inputs['Base Color'].default_value=(*base,1)
    main.inputs['Metallic'].default_value=metal
    main.inputs['Roughness'].default_value=rough
    main.inputs['Specular IOR Level'].default_value=spec
    main.inputs['Coat Weight'].default_value=coat
    main.inputs['Coat Roughness'].default_value=.19
    if emission:
        main.inputs['Emission Color'].default_value=(*base,1)
        main.inputs['Emission Strength'].default_value=emission
    return m
white=mat('Porcelain',(.875,.96,.98),.18,.23,.38,.35)
glass=mat('Obsidian',(.003,.019,.038),.35,.235,.32,.34)
black=mat('Deep base',(.006,.025,.042),.77,.2,.6)
rim=mat('Metal',(.355,.56,.58),.77,.22,.5,.4)
green=mat('Jade',(.001,.52,.325),.3,.23,.45,.37)
dark=mat('Royal jade',(.002,.27,.15),.65,.17,.48,.3)
light=mat('Eye',(.001,.90,.49),.1,.17,.3,.18,1.95)
mint=mat('Sea foam',(.13,.97,.62),.32,.27,.45,.36)
silver=mat('Opal',(.8,.91,.96),.74,.25,.45,.26)
def setup(o,material,parent=None):
    o.data.materials.append(material)
    if parent:o.parent=parent
    return o
def smooth(o):
    for p in o.data.polygons:p.use_smooth=True
def cube(pt,dim,bevel,material,par=None):
    bpy.ops.mesh.primitive_cube_add(size=1,location=pt)
    o=bpy.context.object
    o.dimensions=dim
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel>0:
        b=o.modifiers.new('Bevel','BEVEL')
        b.width=bevel
        b.segments=16
        b.harden_normals=True
        smooth(o)
        o.modifiers.new('Normals','WEIGHTED_NORMAL')
    return setup(o,material,par)
def root(loc=(0,0,0),rot=(0,0,0),parent=None):
    o=bpy.data.objects.new('Group',None)
    bpy.context.collection.objects.link(o)
    o.location=loc
    o.rotation_euler=tuple(radians(v) for v in rot)
    if parent:o.parent=parent
    return o
def sphere(pt,scale,material,par=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64,ring_count=32,location=pt)
    o=bpy.context.object
    o.scale=scale
    smooth(o)
    return setup(o,material,par)
def cyl(pt,rad,height,material,par=None,edge=.025,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=96,radius=rad,depth=height,location=pt,rotation=tuple(radians(a) for a in rot))
    o=bpy.context.object
    if edge>0:
        b=o.modifiers.new('Bevel','BEVEL')
        b.width=edge
        b.segments=7
        b.harden_normals=True
    smooth(o)
    o.modifiers.new('WeightedNormal','WEIGHTED_NORMAL')
    return setup(o,material,par)
def torus(pt,r,t,material,par=None,rot=(0,0,0)):
    bpy.ops.mesh.primitive_torus_add(major_segments=96,minor_segments=16,major_radius=r,minor_radius=t,location=pt,rotation=tuple(radians(a) for a in rot))
    o=bpy.context.object
    smooth(o)
    return setup(o,material,par)
def lightbox(pt,target,color,power,size,ratio=1):
    lamp=bpy.data.lights.new('Softbox',type='AREA')
    lamp.energy=power
    lamp.shape='RECTANGLE'
    lamp.size=size
    lamp.size_y=size*ratio
    lamp.color=color
    obj=bpy.data.objects.new('Softbox',lamp)
    bpy.context.collection.objects.link(obj)
    obj.location=pt
    obj.rotation_euler=(Vector(target)-Vector(pt)).to_track_quat('-Z','Y').to_euler()
    return obj
def camera(pt,target,size):
    data=bpy.data.cameras.new('camera')
    obj=bpy.data.objects.new('camera',data)
    bpy.context.collection.objects.link(obj)
    obj.location=pt
    obj.rotation_euler=(Vector(target)-Vector(pt)).to_track_quat('-Z','Y').to_euler()
    data.type='ORTHO'
    data.ortho_scale=size
    scene.camera=obj
    return obj
def spow(n,f):return math.copysign(abs(n)**f,n)
def rounded(pt,xyz,exp,material,par=None,taper=0):
    verts=[]
    faces=[]
    u,v=96,72
    for j in range(v+1):
        lat=pi*(j/v-.5)
        for i in range(u):
            lon=2*pi*i/u
            x=spow(cos(lon),exp[0])*spow(cos(lat),exp[1])
            y=spow(sin(lon),exp[0])*spow(cos(lat),exp[1])
            z=spow(sin(lat),exp[1])
            verts.append((xyz[0]*x*(1+z*taper),xyz[1]*y*(1+z*taper),xyz[2]*z))
            if j<v:
                a=j*u+i;b=j*u+(i+1)%u
                faces.append((a,b,b+u,a+u))
    mesh=bpy.data.meshes.new('Surface')
    mesh.from_pydata(verts,[],faces)
    o=bpy.data.objects.new('Surface',mesh)
    bpy.context.collection.objects.link(o)
    o.location=pt
    smooth(o)
    sub=o.modifiers.new('SubD','SUBSURF')
    sub.levels=1;sub.render_levels=1
    return setup(o,material,par)
def star(pt,r,material,par):
    v=[]
    for y in [-.035,.035]:
        for i in range(48):
            a=2*pi*i/48
            v.append((spow(cos(a),2.6)*r,y,spow(sin(a),2.6)*r))
    f=[list(range(48)),list(range(95,47,-1))]
    for i in range(48):
        j=(i+1)%48; f.append([i,48+i,48+j,j])
    mesh=bpy.data.meshes.new('Polaris');mesh.from_pydata(v,[],f)
    o=bpy.data.objects.new('Polaris',mesh)
    bpy.context.collection.objects.link(o)
    o.location=pt
    b=o.modifiers.new('Bevel','BEVEL');b.width=.012;b.segments=3
    return setup(o,material,par)
def render(name,w=720,h=720):
    scene.render.resolution_x=w;scene.render.resolution_y=h
    scene.render.filepath=os.path.abspath(name)
    bpy.ops.render.render(write_still=True)

def robot():
    lightbox((-4,-3,6),(0,0,1),(1,.99,.96),650,4,.67)
    lightbox((3.5,-2.7,3.6),(0,0,1),(.69,.91,1),365,2.7,.5)
    lightbox((3,2,2.5),(0,0,1),(.4,1,.79),560,2.6,1.2)
    lightbox((-3,1,3),(0,0,1),(.89,.98,1),450,3,.45)
    lightbox((0,-1,-3),(0,0,0),(.48,.91,1),120,2.6,.4)
    body=root((.04,0,-.65),(-6,1,-15))
    rounded((0,0,.0),(.65,.54,.68),(.83,.74),white,body,.22)
    cyl((0,0,.628),.43,.2,black,body)
    torus((0,0,.52),.426,.044,silver,body)
    torus((0,0,.65),.405,.029,green,body)
    star((0,-.549,.11),.184,green,body)
    for sign in [-1,1]:
        arm=root((sign*.85,0,.045),(9,-sign*24,0),body)
        rounded((0,0,0),(.205,.252,.424),(.91,.92),white,arm,.08)
        sphere((sign*-.125,0,.24),(.12,.178,.146),rim,arm)
    head=root((-.05,0,.753),(2,-10,-30))
    rounded((0,0,0),(1.229,.837,.873),(.68,.68),white,head)
    rounded((0,-.407,.001),(1.102,.527,.716),(.67,.69),rim,head)
    rounded((0,-.445,.005),(1.089,.539,.688),(.67,.69),glass,head)
    for sign in [-1,1]:
        e=root((sign*.408,-.982,.02),(0,0,sign*3.5),head)
        rounded((0,0,.01),(.090,.038,.208),(.9,.8),light,e)
        cyl((sign*1.201,.00,.002),.397,.143,dark,head,.045,(0,90,0))
        cyl((sign*1.279,.00,.002),.359,.217,green,head,.085,(0,90,0))
        torus((sign*1.368,0,.002),.261,.026,mint,head,(0,90,0))
        cyl((sign*1.392,0,.002),.207,.05,white,head,.024,(0,90,0))
    antenna=root((.71,.16,.64),(0,17,0),head)
    cyl((0,0,.247),.045,.49,dark,antenna)
    sphere((0,0,.51),(.146,.146,.146),green,antenna)
    camera((0,-10,1.95),(0,0,.35),3.71)
    render('resources/robot.png',720,720)
    head.rotation_euler.y=radians(2);head.rotation_euler.z=radians(-8)
    camera((0,-10,1.58),(0,0,.445),3.1)
    render('resources/head.png',480,480)

def mobile():
    lightbox((-3,-3,5),(0,0,0),(1,1,1),550,3,.35)
    lightbox((4,-1,1),(0,0,0),(.38,.73,1),230,4,.3)
    lightbox((-4,2,1),(0,0,0),(.1,1,.65),700,2.6,.3)
    lightbox((0,-1,-4),(0,0,0),(.25,.73,1),200,1.5,.1)
    g=root((0,0,0),(5,24,-24))
    a=mat('Graphite',(.045,.066,.072),.64,.21,.55,.42)
    back=mat('Ceramic',(.023,.054,.049),.48,.39,.48,.3)
    o=cube((0,0,0),(2,.44,4.15),.215,a,g);o.scale[1]=.44
    o=cube((0,-.081,0),(1.969,.45,4.116),.222,back,g);o.scale[1]=.105
    o=cube((-.294,-.129,1.342),(1.177,.48,1.18),.23,a,g);o.scale[1]=.22
    for x,z in [(-.593,1.625),(-.593,1.062),(-.105,1.343)]:
        cyl((x,-.196,z),.257,.11,rim,g,.019,(90,0,0))
        cyl((x,-.249,z),.243,.018,black,g,.011,(90,0,0))
        torus((x,-.26,z),.173,.01,a,g,(90,0,0))
        sphere((x,-.248,z),(.148,.033,.148),glass,g)
        sphere((x,-.269,z),(.078,.017,.078),black,g)
        sphere((x-.045,-.283,z+.078),(.019,.004,.019),rim,g)
    cyl((-.089,-.193,1.755),.102,.04,white,g,.018,(90,0,0))
    cyl((-.089,-.193,.936),.096,.04,glass,g,.018,(90,0,0))
    cube((1.005,0,.39),(.04,.083,.54),.018,rim,g)
    star((0,-.083,.07),.19,rim,g)
    camera((0,-10,2.1),(0,0,0),4.94)
    render('resources/mobile.png',1120,1120)
if 'mobile' in sys.argv: mobile()
else: robot()


