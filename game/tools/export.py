"""Run in Blender on the packed film. Retain reusable meshes and original placement data."""
from pathlib import Path
import bpy,sys,json,math
from mathutils import Matrix
import numpy as np
args=sys.argv[sys.argv.index('--')+1:]
out=Path(args[0])
out.mkdir(exist_ok=True,parents=True)
s=bpy.data.scenes['Yuexiu · Render 60 fps']
s.frame_set(3)
bpy.context.window.scene=s
d=bpy.data
cache,instances,objects,materials,lights={},[],[],{},[]
basis=Matrix.Rotation(-math.pi/2,4,'X')
def read(items,field,n,dtype='f'):
    data=np.empty(len(items)*n,dtype=dtype)
    items.foreach_get(field,data)
    return data.reshape(-1,n) if n>1 else data
def rgb(a):
    return list(a)[:3]
def mat(m):
    name=m.name
    if name in materials:return
    nodes=m.node_tree.nodes if m.node_tree else []
    bsdf=next((n for n in nodes if n.type=='BSDF_PRINCIPLED'),None)
    info={'color':rgb(m.diffuse_color)}
    if bsdf:
        for key,field in (('Base Color','base'),('Roughness','rough'),('Metallic','metal'),('Alpha','alpha'),('Emission Color','emission'),('Emission Strength','strength'),('Transmission Weight','glass')):
            if key not in bsdf.inputs:continue
            val=bsdf.inputs[key].default_value
            info[field]=val if isinstance(val,(int,float)) else rgb(val)
    info['images']=[n.image.name for n in nodes if n.type=='TEX_IMAGE' and n.image]
    info['vertex']=any(n.type=='VERTEX_COLOR' for n in nodes)
    materials[name]=info
def mesh(o):
    me=o.data
    names=[slot.material.name if slot.material else '' for slot in o.material_slots]
    key=(me.name,tuple(names))
    if key in cache:return cache[key]
    i=len(cache);cache[key]=i
    for slot in o.material_slots:
        if slot.material:mat(slot.material)
    me.calc_loop_triangles()
    v=read(me.vertices,'co',3)
    f=read(me.loop_triangles,'vertices',3,'i')
    ply=read(me.loop_triangles,'polygon_index',1,'i')
    slot=read(me.polygons,'material_index',1,'i')[ply]
    smooth=read(me.polygons,'use_smooth',1,'?')[ply]
    extra={}
    if me.color_attributes:
        c=me.color_attributes[0]
        if c.domain=='POINT':
            extra['col']=np.rint(read(c.data,'color_srgb',4)[:,:3].clip(0.,1.)*255).astype('u1')
    if me.uv_layers:
        corners=read(me.loop_triangles,'loops',3,'i')
        extra['uv']=read(me.uv_layers.active.data,'uv',2)[corners]
    if smooth.any():extra['vn']=read(me.vertices,'normal',3)
    np.savez(out/f'{i}.npz',v=v,f=f,slot=slot,ply=ply,smooth=smooth,**extra)
    objects.append({'name':o.name,'mesh':me.name,'materials':names,'triangles':len(f),'size':len(v),'extra':list(extra)})
    return i
def process(o,world,group,depth=0):
    if depth>4 or o.hide_render or o.name.startswith('People'):return
    if o.type=='MESH' and len(o.data.polygons) and not any(t.name.startswith('People') for t in o.users_collection):
        i=mesh(o)
        instances.append([i,o.name,group,[list(row) for row in world]])
    elif o.type=='EMPTY' and o.instance_collection:
        c=o.instance_collection
        off=world @ Matrix.Translation(-c.instance_offset)
        for obj in c.all_objects:
            process(obj,off@obj.matrix_world,group+' / '+c.name,depth+1)
    elif o.type=='LIGHT':
        l=o.data
        lights.append([o.name,l.type,list(world.translation),list(l.color),l.energy,l.shadow_soft_size if hasattr(l,'shadow_soft_size') else l.size])
for ob in s.objects:
    group=ob.users_collection[0].name if ob.users_collection else ''
    if group.startswith('People'):continue
    process(ob,basis@ob.matrix_world,group)
sources=[]
for i in d.images:
    if not i.packed_file:continue
    if any(w in i.name for w in ['signwriting.png','Ink on paper','pavement_01_diff','Bark ·','dark_brick_wall_Diffuse','fine_grained_wood_Diffuse','grey_plaster_02_Diffuse','rosewood_veneer_02_Diffuse','chinese_hackberry_bark_diff','Botanical study']):
        name=f'image{len(sources)}'
        (out/name).write_bytes(i.packed_file.data)
        sources.append([i.name,name])
(out/'world.json').write_text(json.dumps(dict(instances=instances,objects=objects,materials=materials,lights=lights,sources=sources),ensure_ascii=False,separators=(',',':')))
print('EXPORT',len(instances),len(objects),len(materials),len(lights),len(sources),flush=True)
