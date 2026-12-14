"""Use Blender's topology and corner normals to build indexed meshes and light charts."""
import bpy, os, json, math
import numpy as np
from kit import out, parts, lamps, inventory
from mathutils import Vector

def build():
    mats={}
    scene=bpy.context.scene
    charts=[]
    groups={}
    vertices=[]
    triangles=[]
    opaque=[]
    for name,objects in parts.items():
        p=[]; faces=[]; tags=[]
        for color,pts,polys,smooth,uv in objects:
            if color not in mats:
                mat=bpy.data.materials.new('Finish '+color)
                mat.diffuse_color=[(int(color[k:k+2],16)/255)**2.2 for k in (1,3,5)]+[1.]
                mat.roughness=.28 if color[0]=='4' else .63
                mats[color]=mat
            count=len(p)
            p.extend(pts)
            for poly in polys:
                faces.append(tuple(i+count for i in poly))
                tags.append((color,smooth,uv))
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata([(x,-z,y) for x,y,z in p],[],faces)
        palette=list(dict.fromkeys(t[0] for t in tags))
        for key in palette: mesh.materials.append(mats[key])
        for f,(key,smooth,uv) in zip(mesh.polygons,tags):
            f.material_index=palette.index(key)
            f.use_smooth=smooth
        mesh.update()
        # Split hard edges on solids, preserve smooth shading on fabric and bevels.
        mesh.set_sharp_from_angle(angle=math.radians(57))
        obj=bpy.data.objects.new(name,mesh)
        scene.collection.objects.link(obj)
        mesh.calc_loop_triangles()
        vp=len(vertices); tp=len(triangles)
        seen={}
        for face in mesh.polygons:
            color,smooth,unwrap=tags[face.index]
            n=face.normal
            fn=(n.x,n.z,-n.y)
            ids=face.vertices[:]
            idx=[]
            # Planar rectangles receive a dedicated, padded chart. Curved and
            # small surfaces use irradiance at split vertices.
            chart=False
            # Exclude buried/exterior faces and mullions from the atlas.
            outside=(name in ('Foundation','GlassNorth','GlassSouth','GlassEast','GlassWest')
                     or (name=='Floor' and fn[1]<.98) or (name=='Ceiling' and fn[1]>-.98)
                     or (name=='North' and fn[2]<-.98) or (name=='South' and fn[2]>.98)
                     or (name=='West' and fn[0]<-.98) or (name=='East' and fn[0]>.98))
            if not outside and unwrap and len(ids)==4 and face.area>.038:
                a,b,c,d=[p[i] for i in ids]
                u=b-a; v=d-a
                if abs(u@v)<1e-5 and max(abs(c-(a+u+v)))<.0001:
                    chart=True
                    charts.append((len(vertices),a,u,v,fn))
            spec=[int(color[k:k+2],16) for k in (1,3,5)]+[int(color[0],16)]
            for loop,i in zip(face.loop_indices,ids):
                normal=mesh.corner_normals[loop].vector
                normal=(normal.x,normal.z,-normal.y)
                # Face normals on the interiors of bevelled millwork avoid
                # curved reflections over large flat surfaces.
                if unwrap and face.area>.001 and max(map(abs,fn))>.9999:
                    normal=fn
                sign=(i,*normal)
                if chart or sign not in seen:
                    vi=len(vertices)
                    vertices.append((*p[i],*normal,*spec))
                    if not chart: seen[sign]=vi
                else: vi=seen[sign]
                idx.append(vi)
            for k in range(1,len(ids)-1):
                triangles.append((idx[0],idx[k],idx[k+1]))
        if not name.startswith(("Glass","Object_")): opaque.extend(triangles[tp:])
        groups[name]=[vp,len(vertices)-vp,tp,len(triangles)-tp]
    np.asarray(opaque,dtype="<u4").tofile(out/"occluders.bin")
    verts=np.asarray(vertices,dtype='<f4')
    tris=np.asarray(triangles,dtype='<u4')
    side=int(os.getenv('SIZE','2048'))
    # Sort charts into rows, longest side horizontal.
    def pack(density):
        sizes=[]
        for idx,o,u,v,n in charts:
            swap=np.linalg.norm(u)<np.linalg.norm(v)
            if swap: u,v=v,u
            w,h=[int(math.ceil(np.linalg.norm(k)*density))+1 for k in (u,v)]
            sizes.append((w,h,idx,o,u,v,n,swap))
        x=y=row=0
        result=[]
        for w,h,idx,o,u,v,n,swap in sorted(sizes,key=lambda it:-it[1]):
            if x+w+4>side: y+=row; x=0; row=0
            if y+h+4>side or w+4>side: return []
            result.append((x+2,y+2,w,h,idx,o,u,v,n,swap))
            x+=w+4; row=max(row,h+4)
        return result
    density=side/14
    packed=pack(density)
    while not packed:
        density*=.96; packed=pack(density)
    uv=np.zeros((len(vertices),2),dtype='<f4')
    data=[]
    for x,y,w,h,i,o,u,v,n,swap in packed:
        uv[i:i+4]=(np.array([(0,0),(1,0),(1,1),(0,1)])[::,::-1 if swap else 1]*[w-1,h-1]+[x+.5,y+.5])/side
        data.append((x,y,w,h,*o,*u,*v,*n))
    print(len(vertices),'vertices',len(triangles),'triangles',len(parts),'groups',len(charts),'light charts at',round(density,1),'px/m')
    with open(out/'scene.bin','wb') as f:
        np.array([len(verts),len(tris),len(data),len(lamps),side],dtype='<u4').tofile(f)
        verts.tofile(f); tris.tofile(f); uv.tofile(f)
        np.asarray(data,dtype='<f4').tofile(f)
        np.asarray(lamps,dtype='<f4').tofile(f)
    (out/'nodes.json').write_text(json.dumps(groups))
    (out/'inventory.json').write_text(json.dumps(inventory))
    scene.unit_settings.system='METRIC'
    scene.unit_settings.length_unit='METERS'
    scene.view_settings.view_transform='AgX'
    scene.world=bpy.data.worlds.new('Morning')
    scene.world.color=(.8,.85,.95)
    for i,(x,y,z,p,r) in enumerate(lamps):
        ld=bpy.data.lights.new('Practical','POINT')
        ld.energy=p*45; ld.color=(1,.64,.36); ld.shadow_soft_size=r
        light=bpy.data.objects.new('Practical',ld)
        light.location=(x,-z,y); scene.collection.objects.link(light)
    sun=bpy.data.lights.new('Daylight','SUN')
    sun.energy=3;sun.angle=.04
    light=bpy.data.objects.new('Daylight',sun)
    light.rotation_euler=Vector((1,-.535,-.782)).to_track_quat('-Z','Y').to_euler()
    scene.collection.objects.link(light)
    cam=bpy.data.cameras.new('Axonometric')
    cam.type='ORTHO';cam.ortho_scale=15
    view=bpy.data.objects.new('Axonometric',cam)
    scene.collection.objects.link(view)
    view.location=(-5,-16,15)
    view.rotation_euler=(Vector((4.3,-3.3,1))-view.location).to_track_quat('-Z','Y').to_euler()
    scene.camera=view
    for key in ['Ceiling','South','West','GlassSouth','GlassWest','Partition','Divider','Board']:
        scene.objects[key].hide_render=True
        scene.objects[key].hide_set(True)
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'Lakehouse.blend'),compress=True)
