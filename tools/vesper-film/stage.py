"""Blender 4.3. Build four camera-projected sets and flight paths for the film renderer."""
import bpy
import numpy as np
from math import cos, sin, pi
from pathlib import Path

root = Path(__file__).resolve().parent
out = root / 'build'
out.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.resolution_x, scene.render.resolution_y = 1600, 900
scene.render.fps, scene.frame_end = 30, 720
scene.view_settings.view_transform = 'Standard'
N = 400
x, y = np.meshgrid(np.linspace(0, 1, N+1), np.linspace(0, 1, N//2+1))
def ramp(k):
    k = k.clip(0, 1)
    return k*k*(3-2*k)

# Distances along the camera axis in metres. The profile of each set is independent.
def landscape(i):
    if i == 0:
        hill = np.interp(x,[0,.18,.33,.4,.45,.49,.55,.62,1],[.51,.55,.56,.61,.64,.71,.88,1.1,1.4])
        roof = np.interp(x,[0,.094,.104,.2,.29,.355,.366,.4,.42,.44,1],
                              [.17,.2,.27,.185,.164,.269,.52,.457,.6,.98,1.2])
        near = ramp((y-hill+.02)*16)
        temple = np.minimum(roof, hill)
        wall = 10+5*np.abs(x-.19)-near*(2.8+4*ramp((y-.59)*2.4))
        sky = 62-25*ramp((y-.47)*2)
        return sky+(wall-sky)*ramp((y-temple+.04)*14)
    if i == 1:
        # Canyon mouth, rock face and the lens-side tree canopy
        river = 1/(.013+np.maximum(y-.74,0)*1.15)
        ledge = np.interp(y,[0,.27,.58,.79,1],[.60,.54,.46,.38,.3])
        back = 68-28*ramp(y*1.5)
        cliff = back+(12+14*(.83-x)-back)*ramp((x-ledge+.05)*8)
        canopy = .15-.06*y+.22*np.exp(-y*10)+.4*ramp((y-.65)*3)
        return np.minimum(cliff,river)*(1-ramp((canopy-x+.035)*10))+4*ramp((canopy-x+.035)*10)
    if i == 2:
        # Concave coffers, receding side colonnade and reflecting floor
        radius = np.sqrt((x-.24)**2+((y-.21)*.67)**2)
        return np.minimum(16.0-10*radius+1.9*np.cos(4*radius), 1/(.04+np.maximum(0, y-.84)*1.4))
    coast = 72-55*ramp((np.abs(x-.48)-.08)*2.5)*ramp((y-.3)*3.1)
    return np.minimum(coast, 1/(.012+np.maximum(0,y-.70)*.95))

ids = np.arange(x.size).reshape(x.shape)[:-1,:-1].ravel()
faces = np.stack([ids,ids+N+1,ids+N+2,ids+1],-1)
# Four different ribbons, sampled with their full depth for the dust trajectories.
def track(i,t):
    if i==0:
        return 1.57*t, .23*sin(3.7*t+.35)+.23*t-.09, 1.0+.28*sin(4.2*t)
    if i==1:
        return -1.58*t+.19*sin(5*t), .1-.28*cos(4*t)-.20*sin(2.7*t), 1.1+.35*cos(3*t+1.3)
    if i==2:
        a = t*3.55+1.15
        return 1.02*cos(a)-.05, .48*sin(a), 1.05+.43*t
    return 1.66*t, .24*cos(4.25*t+1)+.12*t, .97-.26*cos(t*5-.4)

for i,title in enumerate(['Eos','Cascade','Oculus','Borealis']):
    stage = bpy.data.collections.new(title)
    scene.collection.children.link(stage)
    origin = i*180
    depth = landscape(i)
    verts = np.stack(((2*x-1)*depth,(.5-y)*depth,-depth),-1).reshape(-1,3)
    verts.astype('<f4').tofile(out/f'set{i}.mesh')
    mesh = bpy.data.meshes.new(title)
    mesh.from_pydata(verts.tolist(), [], faces.tolist())
    mesh.update()
    surface = bpy.data.objects.new('Projection • '+title, mesh)
    stage.objects.link(surface)
    surface.location.x = origin
    tex = bpy.data.images.load(str(root/'assets'/('dawn.png' if i<2 else 'sky.png')),check_existing=True)
    uv = np.stack((x,1-(i%2+.006+y*.988)/2),-1).reshape(-1,2)
    mesh.uv_layers.new().data.foreach_set('uv',uv[faces].astype('float32').ravel())
    mat = bpy.data.materials.new(title)
    mat.use_nodes = True
    nodes,links = mat.node_tree.nodes, mat.node_tree.links
    color = nodes.new('ShaderNodeTexImage')
    color.image = tex
    glow = nodes.new('ShaderNodeEmission')
    links.new(color.outputs[0],glow.inputs[0])
    links.new(glow.outputs[0],nodes.get('Material Output').inputs[0])
    surface.data.materials.append(mat)

    cam = bpy.data.cameras.new(title)
    obj = bpy.data.objects.new('Dolly • '+title,cam)
    stage.objects.link(obj)
    cam.lens,cam.sensor_width,cam.clip_end=21.7,36,110
    cam.dof.focus_distance=10
    cam.dof.aperture_fstop=2.8
    poses = []
    for frame in range(-150,151):
        t=frame/30
        dx=[.063,-.057,.058,-.045][i]*t
        dy=[.012,.02,-.022,.007][i]*t
        dz=[.145,.13,.102,.085][i]*t
        roll=[.002,-.002,-.009,.003][i]*t
        obj.location=(origin+dx,dy,-dz)
        obj.rotation_euler=(0,0,roll)
        start=i*180+25
        if frame%15 == 0:
            keys=[start+frame]
            if not i and -90 <= frame <= 0:
                keys.append(start+frame+720)
            for key in keys:
                obj.keyframe_insert('location',frame=key)
                obj.keyframe_insert('rotation_euler',frame=key)
        poses.append([dx,dy,dz,roll,cam.lens/36])
    np.asarray(poses,dtype='<f4').tofile(out/f'camera{i}.bin')
    marker=scene.timeline_markers.new(title,frame=max(1,i*180-65))
    marker.camera=obj
    if not i: scene.camera=obj
    path=bpy.data.curves.new('Flow • '+title,'CURVE')
    path.dimensions='3D'
    path.bevel_depth=.005
    spine=path.splines.new('POLY')
    samples=[track(i,k/2048-1) for k in range(4097)]
    spine.points.add(len(samples)-1)
    for p,(px,py,pz) in zip(spine.points,samples):
        p.co=(px,py,-pz,1)
    guide=bpy.data.objects.new('Particle guide • '+title,path)
    stage.objects.link(guide)
    guide.location.x=origin
    guide.hide_render=True
    np.asarray([(p.co.x,p.co.y,-p.co.z) for p in spine.points],dtype='<f4').tofile(out/f'guide{i}.bin')

scene.timeline_markers.new('Loop',frame=655).camera=scene.camera
scene.frame_set(1)
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(out/'Vesper.blend'),compress=True)
