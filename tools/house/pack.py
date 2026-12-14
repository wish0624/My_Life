"""Pack Blender mesh groups, surface swatches and prebaked light into a glTF 2.0 buffer."""
from pathlib import Path
import gzip,json,struct
import numpy as np
out=Path('build')
dest=Path('../../apps/design-preview/public/assets/house')
dest.mkdir(parents=True,exist_ok=True)
inventory=json.loads((out/'inventory.json').read_text())
groups=json.loads((out/'nodes.json').read_text())
with open(out/'scene.bin','rb') as f:
    n,t,_,_,size=np.fromfile(f,dtype='<u4',count=5)
    verts=np.fromfile(f,dtype='<f4',count=int(n)*10).reshape(-1,10)
    tris=np.fromfile(f,dtype='<u4',count=int(t)*3).reshape(-1,3)
    tex=np.fromfile(f,dtype='<f4',count=int(n)*2).reshape(-1,2)
lighting=np.fromfile(out/'vertex.rgb',dtype='u1').reshape(-1,3)
gl={'asset':{'version':'2.0','generator':'MyLife • Lakehouse'},'scene':0,
    'scenes':[{'nodes':[]}], 'nodes':[], 'meshes':[], 'accessors':[], 'bufferViews':[]}
data=bytearray()

def accessor(buf,dtype,kind,pos=False):
    idx=len(gl['accessors'])
    raw=np.asarray(buf,dtype=dtype)
    a={'bufferView':idx,'componentType':{'<f4':5126,'u1':5121,'<u2':5123,'<u4':5125}[dtype],
       'count':len(raw),'type':kind}
    if pos:
        a.update(min=raw.min(axis=0).tolist(),max=raw.max(axis=0).tolist())
    if dtype in ('u1','<u2') and kind!='SCALAR': a['normalized']=True
    gl['bufferViews'].append({'buffer':0,'byteOffset':len(data),'byteLength':raw.nbytes})
    gl['accessors'].append(a)
    data.extend(raw.tobytes())
    data.extend(bytes((-len(data))%4))
    return idx

for name,(vp,nv,tp,nt) in groups.items():
    idx=len(gl['meshes'])
    v=verts[vp:vp+nv]; tri=(tris[tp:tp+nt]-vp).flatten()
    assert tri.max()<nv
    # RGB are linear-coverage swatches sampled and linearised in the shader.
    color=v[:,6:10].copy(); color[:,3]=255
    irradiance=np.column_stack((lighting[vp:vp+nv],v[:,9]))
    attrs={'POSITION':accessor(v[:,:3].round(5),'<f4','VEC3',True),
           'NORMAL':accessor(v[:,3:6].round(4),'<f4','VEC3'),
           'COLOR_0':accessor(color,'u1','VEC4'),
           'TEXCOORD_0':accessor(np.round(tex[vp:vp+nv]*65535),'<u2','VEC2'),
           '_BAKE':accessor(irradiance,'u1','VEC4')}
    indices=accessor(tri,'<u2' if nv<65535 else '<u4','SCALAR')
    gl['meshes'].append({'name':name,'primitives':[{'attributes':attrs,'indices':indices}]})
    gl['nodes'].append({'mesh':idx,'name':name})
    if name in inventory:
        gl['nodes'][-1]['extras']=inventory[name]
    gl['scenes'][0]['nodes'].append(idx)
gl['buffers']=[{'byteLength':len(data)}]
doc=json.dumps(gl,ensure_ascii=False,separators=(',',':')).encode()
doc+=b' '*(-len(doc)%4)
glb=struct.pack('<4sIII4s',b'glTF',2,28+len(data)+len(doc),len(doc),b'JSON')+doc+struct.pack('<I4s',len(data),b'BIN\0')+data
(out/'Lakehouse.glb').write_bytes(glb)
(dest/'home.glb.gz').write_bytes(gzip.compress(glb,compresslevel=6,mtime=0))
print('Packed',n,'vertices',t,'faces, atlas',size)
