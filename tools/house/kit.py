"""Small architectural modelling kit for Blender. Metres, Y up, +Z south."""
import bpy, bmesh, math, random, os
from collections import defaultdict
from contextlib import contextmanager
from functools import lru_cache
from math import pi, sin, cos, sqrt
from pathlib import Path
import numpy as np
from mathutils import Vector

out = Path(__file__).resolve().parent / 'build'
out.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(142)
rand = random.uniform
tau = 2*pi
# The shader's surface classes also control specular response and microstructure.
plaster = '0e9e2d6'
chalk = '0f7f4eb'
oak = '1be9065'
walnut = '1805034'
smoke = '15a3624'
ash = '1d5b28e'
linen = '2dccbb5'
cream = '2efe9dc'
oat = '2c6ac8b'
moss = '275785a'
clay = '2a45332'
stone = '3cdb598'
black = '4212020'
gold = '4b28550'
bronze = '4615142'
porcelain = '5f1eadf'
bulb = '6ffdfac'
# 7 oak boards, 8 rug, 9 leaves, A ribbed wood, B translucent cloth,
# C smoked glass, D perforated board, E thin book spines, F brushed wall art.
parquet = '7cda77d'
rug = '8e3d6bf'
slat = 'A98694a'
drape = 'Bfff8e9'
screen = 'C161819'
perforated = 'Db58960'
paper = '0ede4d5'
art = 'Ff2e5d0'

parts = defaultdict(list)
lamps = []
active = 'House'
basis = np.eye(3)
offset = np.zeros(3)
def yaw(a):
    return np.array(((cos(a),0,sin(a)), (0,1,0),(-sin(a),0,cos(a))))
def pitch(a):
    return np.array(((1,0,0),(0,cos(a),-sin(a)),(0,sin(a),cos(a))))
def roll(a):
    return np.array(((cos(a),-sin(a),0),(sin(a),cos(a),0),(0,0,1)))

@contextmanager
def at(x=0,y=0,z=0,a=0,name=None,tilt=0,slope=0):
    global basis, offset, active
    old = offset,basis,active
    offset = offset + basis @ [x,y,z]
    basis = basis @ yaw(a) @ pitch(tilt) @ roll(slope)
    if name: active = name
    yield
    offset,basis,active = old

def lamp(x,y,z,power,radius):
    lamps.append([*(offset + basis @ [x,y,z]),power,radius])

def place(material,verts,faces,center=(0,0,0),smooth=False,unwrap=False):
    pts = (np.asarray(verts)+center) @ basis.T + offset
    parts[active].append((material,pts,faces,smooth,unwrap))

@lru_cache(None)
def block(w,h,d,r,n):
    bm=bmesh.new()
    bmesh.ops.create_cube(bm,size=1)
    for v in bm.verts:
        v.co.x*=w
        v.co.y*=h
        v.co.z*=d
    if r:
        bmesh.ops.bevel(bm,geom=list(bm.edges),offset=min(r,.48*min(w,h,d)),segments=n,profile=.5,affect='EDGES')
    bm.verts.index_update()
    verts=np.array([list(v.co) for v in bm.verts])
    faces=[tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return verts,faces

def box(m,x,y,z,w,h,d,r=0,n=2):
    assert min(w,h,d)>0,(w,h,d)
    verts,faces=block(w,h,d,r,n)
    place(m,verts,faces,(x,y,z),bool(r),True)

def lathe(m,x,y,z,profile,n=24,ratio=1):
    pts=[(r*cos(t*tau/n),v,r*ratio*sin(t*tau/n)) for r,v in profile for t in range(n)]
    faces=[]
    for k in range(len(profile)-1):
        for i in range(n):
            a=k*n+i
            b=k*n+(i+1)%n
            faces.append((a,a+n,b+n,b))
    if profile[0][0]>.0001: faces.append(tuple(range(n)))
    if profile[-1][0]>.0001: faces.append(tuple(reversed(range(len(pts)-n,len(pts)))))
    place(m,pts,faces,(x,y,z),True)

def cyl(m,x,y,z,r,h,n=24,r2=None,ratio=1):
    lathe(m,x,y,z,[(r,-h*.5),(r2 if r2 is not None else r,h*.5)],n,ratio)

def disc(m,x,y,z,r,h,ratio=1,n=48):
    b=min(.009,h*.25,r*.12)
    lathe(m,x,y,z,[(r-b,-h/2),(r,-h/2+b),(r,h/2-b),(r-b,h/2)],n,ratio)

def tube(m,coords,r=.008,sides=8):
    # Parallel transport a ring along a polyline.
    pts=[]; faces=[]
    prev=None
    for i,p in enumerate(coords):
        v=Vector(coords[min(i+1,len(coords)-1)])-Vector(coords[max(0,i-1)])
        v.normalize()
        a=v.orthogonal().normalized() if prev is None else (prev-v*prev.dot(v)).normalized()
        b=v.cross(a)
        prev=a
        for k in range(sides):
            angle=tau*k/sides
            pts.append(tuple(Vector(p)+(a*cos(angle)+b*sin(angle))*(r[i] if isinstance(r,list) else r)))
            if i:
                c=i*sides+k; d=i*sides+(k+1)%sides
                faces.append((c-sides,d-sides,d,c))
    faces += [tuple(reversed(range(sides))),tuple(range(len(pts)-sides,len(pts)))]
    place(m,pts,faces,smooth=True)

def rod(m,start,end,r=.008,n=10):
    tube(m,[start,end],r,n)

def grid(m,n,h,point,flip=False):
    pts=[point(i/n,j/h) for j in range(h+1) for i in range(n+1)]
    faces=[]
    for j in range(h):
        for i in range(n):
            a=j*(n+1)+i
            f=(a,a+1,a+n+2,a+n+1)
            faces.append(f[::-1] if flip else f)
    place(m,pts,faces,smooth=True)

def signed(x,e):
    return math.copysign(abs(x)**e,x)

def soft(m,x,y,z,w,h,d,e=.38,n=28,wrinkle=0):
    # Upholstered superellipsoid. Avoid duplicate poles for stable normals.
    pts=[]; faces=[]
    rows=max(8,n//2)
    for j in range(1,rows):
        b=pi*(j/rows-.5)
        for i in range(n):
            a=tau*i/n
            xx=signed(cos(a),e)*signed(cos(b),e)
            zz=signed(sin(a),e)*signed(cos(b),e)
            yy=signed(sin(b),e)
            delta=wrinkle*(cos(9*xx+4*yy)+sin(32*xx-7*zz)*.36+sin(21*zz+2*xx)*.4)
            pts.append((w*xx*.5+delta*xx,h*yy*.5+delta*yy,d*zz*.5+delta*zz))
            if j>1:
                u=(j-1)*n+i;v=(j-1)*n+(i+1)%n
                faces.append((u-n,u,v,v-n))
    pts.extend([(0,-h*.5,0),(0,h*.5,0)])
    for i in range(n):
        b=(i+1)%n
        faces.extend([(len(pts)-2,i,b),(len(pts)-1,(rows-2)*n+b,(rows-2)*n+i)])
    place(m,pts,faces,(x,y,z),True)

def sphere(m,x,y,z,r,n=16):
    soft(m,x,y,z,2*r,2*r,2*r,1,n)

# glTF extras carry the metric rack centres and the original bases of the
# movable objects. The browser can then re-parent objects without a second plan.
inventory = {}
def anchor():
    return {'centre': offset.round(5).tolist(), 'yaw': round(math.atan2(basis[0,2],basis[2,2]),7)}

def rack(key,layer,width,depth,height,items,box_id=None):
    meta={**anchor(),'key':key,'layer':layer,'size':[width,depth,height]}
    if box_id: meta['boxId']=box_id
    inventory.setdefault(active,{}).setdefault('racks',[]).append(meta)
    for i,(ident,model) in enumerate(items):
        with at(width*((i+.5)/len(items)-.5),name='Object_'+ident.replace('-','_')):
            inventory[active]={'prop':{**anchor(),'id':ident}}
            model()
