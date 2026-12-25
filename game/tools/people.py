"""Build the offline cast. Blender reads selected packed actors. Pillow packs their texture atlas.

    blender -b -t 2 -P game/tools/people.py -- film-2027/Yuexiu-2027.blend /tmp/yx-game/people
    python3 game/tools/people.py /tmp/yx-game/people /tmp/yx-game/assets/people.bin
"""
from pathlib import Path
import sys, json, struct
import numpy as np

ROSTER = [401,332,333,343,402,154,224,15,400,349,7,5,1,14]
PROPS = {'citrus':(332,'orange',4500), 'orchid':(346,'orchid',4400),
         'photo':(225,'phone',800), 'bag':(402,'bag2',980),
         'windmill':(154,'stick',230),'vane':(154,'spinning vane',800),'cup':(1,'cup',1600)}
ROLES = {'talk':134,'idle':107,'seller':224,'phone':103,'citrus':332,'sit':2,'sip':1}
WEAVE = {'male_casualsuit05':.049,'male_casualsuit03':.031,'toigo_fisherman_sweater':.078,
         'male_casualsuit01':.063,'toigo_wool_pants':.047,'male_worksuit01':.76}


def read(items, field, n, dtype='f'):
    a=np.empty(len(items)*n,dtype=dtype)
    items.foreach_get(field,a)
    return a.reshape(-1,n) if n>1 else a


def ambient(v,n,f):
    # Five short hemisphere tests per vertex give the knitted cuffs, collar
    # and hairline their own contact shading without per-frame shadow maps.
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    tmp=BVHTree.FromPolygons(v.tolist(),f.tolist(),all_triangles=True)
    axes=[Vector(x) for x in np.vstack((np.eye(3),-np.eye(3)))]
    out=np.ones(len(v),'f')
    for i,(p,normal) in enumerate(zip(v,n)):
        h=Vector(normal)
        a=Vector(p)+h*.002
        blocked=total=0.
        for direction in axes:
            if direction.dot(h)<-.51:
                continue
            r=tmp.ray_cast(a,h+direction,.115)[3]
            if r is not None:
                blocked+=1.-r/.12
            total+=1
        out[i]=1.-.58*blocked/total
    return out


def collect(path, work):
    import bpy
    from mathutils import Matrix
    sys.dont_write_bytecode=True
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    from people_motion import source, animate
    ids=set(ROSTER+list(ROLES.values())+[k for k,_,_ in PROPS.values()])
    with bpy.data.libraries.load(str(path)) as (src,dst):
        dst.objects=[name for name in src.objects if name.startswith('People · ') and
                     name[9:12].isdigit() and int(name[9:12]) in ids and not name.endswith(' · Hairline')]
    s=bpy.context.scene
    for o in dst.objects:
        s.collection.objects.link(o)
    s.frame_set(1000)
    rigs={int(o.name[9:12]):o for o in dst.objects if o.type=='ARMATURE'}
    refs={role:source(rigs[i]) for role,i in ROLES.items()}
    mats={}
    images={}
    manifest={'rigs':{},'mats':mats,'images':images,'meshes':{}}

    def register(mat):
        txt=mat.name
        if txt in mats:
            return
        base=txt.split(' · ')[1].split()
        kind=base[0]
        info={'kind':kind,'color':list(mat.diffuse_color[:3])}
        if kind in ('shirt','suit','skin','hair','eyes','lashes','brows','shoes','pants','glasses') and mat.node_tree:
            im=next((n.image for n in mat.node_tree.nodes if n.type=='TEX_IMAGE' and n.image and
                     n.image.colorspace_settings.name=='sRGB'),None)
            if im and im.packed_file:
                if im.name not in images:
                    label=f'texture{len(images)}'
                    (work/label).write_bytes(im.packed_file.data)
                    images[im.name]=label
                info.update(image=im.name,cut=base[1])
        mats[txt]=info

    def extract(model, goal, name, rig=None):
        obj=model.copy()
        obj.data=model.data.copy()
        obj.parent=None
        obj.matrix_world=Matrix.Identity(4)
        obj.animation_data_clear()
        obj.modifiers.clear()
        if obj.data.shape_keys:
            obj.shape_key_clear()
        s.collection.objects.link(obj)
        obj.data.calc_loop_triangles()
        ratio=goal/max(1,len(obj.data.loop_triangles))
        if ratio<1.:
            dec=obj.modifiers.new('Street distance','DECIMATE')
            dec.ratio=ratio
        bpy.context.view_layer.update()
        mesh=obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
        mesh.calc_loop_triangles()
        f=read(mesh.loop_triangles,'vertices',3,'i')
        flat=read(mesh.loop_triangles,'polygon_index',1,'i')
        v=read(mesh.vertices,'co',3)
        n=read(mesh.vertices,'normal',3)
        slots=[slot.material for slot in model.material_slots]
        slot=read(mesh.polygons,'material_index',1,'i')[flat]
        uv=np.zeros((len(f),3,2),'f')
        if mesh.uv_layers:
            corners=read(mesh.loop_triangles,'loops',3,'i')
            uv=read(mesh.uv_layers.active.data,'uv',2)[corners]
        color=np.ones((len(v),3),'f')
        bi=np.zeros((len(v),4),'u1')
        bw=np.zeros((len(v),4),'f')
        if rig and model.parent_type=='OBJECT':
            positions={g.index:rig.data.bones.find(g.name) for g in model.vertex_groups}
            for k,vert in enumerate(mesh.vertices):
                influence=sorted(((g.weight,positions[g.group]) for g in vert.groups
                                  if positions[g.group]>=0 and g.weight>.0001),reverse=True)
                assert influence
                for a,(w,b) in enumerate(influence[:4]):
                    bi[k,a]=b
                    bw[k,a]=w
            bw/=bw.sum(1,keepdims=True)
            complex_color=mesh.color_attributes.get('Complexion')
            if complex_color:
                color=read(complex_color.data,'color',4)[:,:3]
            occ=ambient(v,n,f) if goal>1800 else np.ones(len(v),'f')*.86
            # The object-space shape key for the plait becomes a compact
            # per-vertex offset signed along the performer's left/right axis.
            if model.data.shape_keys and goal>20000:
                keys=model.data.shape_keys.key_blocks
                hair_delta=read(keys[-1].data,'co',3)[:,0]-v[:,0]
            else:
                hair_delta=np.zeros(len(v))
        else:
            occ=np.ones(len(v),'f')
            hair_delta=np.zeros(len(v))
            if rig:
                k=model.parent_bone
                m=rig.data.bones[k].matrix_local @ rig.pose.bones[k].matrix.inverted() @ rig.matrix_world.inverted() @ model.matrix_world
                bi[:,0]=rig.data.bones.find(k)
            else:
                m=Matrix.Diagonal((*model.scale,1))
                bi[:,0]=37 if name=='vane' else 36
                if name=='vane':
                    m=Matrix.Scale(1.23,4)
            v=v @ np.array(m)[:3,:3].T+np.array(m)[:3,3]
            n=n @ np.linalg.inv(np.array(m)[:3,:3])
            n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-7)
            bw[:,0]=1
        names=[]
        for mat in slots:
            register(mat)
            names.append(mat.name)
        np.savez(work/(name+'.npz'),v=v,n=n,f=f,uv=uv,slot=slot,bones=bi,weights=bw,
                 tint=color,occ=occ,hair=hair_delta)
        data=obj.data
        bpy.data.objects.remove(obj,do_unlink=True)
        bpy.data.meshes.remove(data)
        manifest['meshes'][name]=names
        return len(f)

    for i in ROSTER:
        rig=rigs[i]
        body=next(o for o in rig.children if o.name.endswith(' · Outfit'))
        actions={'walk':40,'idle':24,'talk':27,'seller':24}
        if i in (332,333,343,402,15,400,349,1):
            actions.update(bag=16,citrus=17,photo=15)
        if i in (7,1,15,343,400,349,332,14):
            actions.update(sit=42)
        if i==14:
            actions={'sit':30,'cup':64}
        if i==401:
            actions=dict(walk=72,run=72,idle=38,citrus=32,orchid=32,wave=48,photo=18,trade=22)
        if i==15:
            actions.update(orchid=20)
        if i in (401,154,333,224,402,1,7):
            actions.update(windmill=23)
        if i==401:
            actions.update(bag=16,drink=90,serve=132)
        raw=read(body.data.vertices,'co',3)
        info,tracks=animate(rig,raw,refs,actions)
        info.update(clips=list(actions),parts=[])
        manifest['rigs'][i]=info
        np.savez(work/f'actor{i}.npz',**tracks)
        parts=[body]+[o for o in rig.children if o.parent_type=='BONE' and o.type=='MESH'
                      and i!=14 and o.name.split(' · ')[-1] in ('Woven neck wrap','Tea kitchen','Wool hat')]
        for j,budget in enumerate([80000] if i==401 else ([10500,2100] if i==14 else [5700,1380])):
            group=[]
            tris=0
            for index,o in enumerate(parts):
                label=f'{i}.{j}.{index}'
                tris+=extract(o,budget if not index else (430 if not j else 140),label,rig)
                group.append(label)
            info['parts'].append(group)
            print('Cast',i,j,tris,flush=True)
    for kind,(i,label,budget) in PROPS.items():
        model=next(o for o in rigs[i].children_recursive if o.name.endswith(' · '+label))
        print(kind,extract(model,budget,kind),flush=True)
    (work/'cast.json').write_text(json.dumps(manifest,ensure_ascii=False,default=float))


def embroidery(source):
    """Place five-petal kapok sprays and double piping on the actual pattern pieces."""
    from PIL import Image,ImageDraw
    from math import sin,cos,tau
    s=source.width
    base=np.array(source.convert('RGB'),dtype='f')/255
    light=np.maximum(.07,np.sum(base*[.2,.69,.11],axis=2)/.231)**1.37
    # The tucked fabric beneath the lapels has unpainted source texels.
    # Give those the same shaded wool as the turned-back collar.
    lapels=light[round(.66*s):,round(.59*s):]
    lapels[lapels<.065]=.48
    coat=np.array([183,42,37])*light[:,:,None]
    img=Image.fromarray(np.clip(coat,0,255).astype('u1'))
    trim=Image.new('RGBA',(1920,1920))
    pen=ImageDraw.Draw(trim)
    gold='#f2c270'
    def border(points,color=gold,w=2):
        pen.line([(4*x,4*y) for x,y in points],fill=color,width=w,joint='curve')
    def dot(x,y,r,c):
        pen.ellipse(tuple(4*q for q in [x-r,y-r,x+r,y+r]),fill=c)
    def kapok(x,y,r):
        for i in range(5):
            a=i*tau/5-.31
            def petal(u,v):
                return 4*(x+r*(u*cos(a)-v*sin(a))),4*(y+r*(u*sin(a)+v*cos(a)))
            pen.polygon([petal(*p) for p in [(0,0),(.46,-.39),(.88,-.32),(1.,-.1),
                         (.98,.13),(.73,.35),(.42,.36)]],fill='#da6150',outline=gold,width=3)
            pen.line([petal(.1,0),petal(.72,0)],fill='#ffe3a0',width=2)
        dot(x,y,r*.235,'#96312a')
        for i in range(7):
            dot(x+.214*r*cos(tau*i/7),y+.214*r*sin(tau*i/7),.072*r,'#ffda73')
    for branch in [
        [(22,243),(28,235),(36,232),(38,226),(48,221),(56,213),(61,198),(75,184),(82,162)],
        [(37,230),(28,220),(26,210)],[(39,225),(48,209),(41,197)],
        [(50,218),(63,221),(69,216),(77,216)],[(57,211),(73,204),(82,191)],
        [(68,191),(57,189),(51,182)],[(76,184),(77,173),(69,163)],
        [(62,220),(78,227),(87,238)],[(74,225),(73,236),(60,242)],
        [(304,458),(317,451),(328,428),(340,421)],[(319,446),(309,435)],
        [(360,254),(355,235),(335,228),(329,210)],[(353,236),(367,215),(365,202)]]:
        border(branch,'#612117',5)
        border(branch,gold,2)
    for flower in [(27,213,5),(41,197,7),(50,220,10),(58,190,4),(72,179,8),(82,162,4),
                   (78,213,7),(68,237,6),(85,236,3),(309,435,4),(335,422,6),
                   (334,222,6),(365,205,5),(355,234,7)]:
        kapok(*flower)
    for y in [153,156,246,250]:
        border([(16,y),(101,y)],'#edb95e',2 if y%2==0 else 4)
    for x in range(24,96,7):
        dot(x,154.5,.54,'#edb95e')
    for x in [368,389]:
        border([(x,391),(x,468)],gold,3)
    for y in [382,390,398,406,414,422,430,438,446]:
        dot(368,y,1.5,gold)
    for x in range(84,109,8):
        kapok(x,324,2.3)
    trim=trim.resize((s,s),Image.Resampling.LANCZOS)
    img.paste(trim,(0,0),trim)
    # The upper-left atlas tile uses its alpha channel for the dye mask.
    # Preserve the striped blouse, collar, kapok petals and gilt edging.
    dye=Image.fromarray(255-(np.array(trim.getchannel('A'))//2))
    pen=ImageDraw.Draw(dye)
    for rect in [(0,80,113,117),(0,128,150,155),(393,0,487,214),
                 (582,171,695,391),(416,387,563,456)]:
        pen.rectangle(tuple(round(i*s/700) for i in rect),fill=128)
    img.putalpha(dye)
    return img


def atlas(spec,work):
    from PIL import Image,ImageDraw
    from io import BytesIO
    dim=2048
    sheet=Image.new('RGBA',(dim,dim),'white')
    items={mat['image']:mat for mat in spec['mats'].values() if 'image' in mat}
    coat=next(k for k in items if 'male_casualsuit05' in k)
    items['kapok']=items[coat]
    def pixels(key):
        if key=='kapok': return 1024
        if any(k in key for k in ('young_lightskinned','braid01','casualsuit05','shirt-knit','casualsuit03')): return 512
        if items[key]['kind'] in ('lashes','brows','shoes'): return 128
        return 256
    top=[0]*(dim//128)
    rect={}
    for k in sorted(items,key=lambda key:-pixels(key)):
        size=pixels(k)
        slots=size//128
        y,start=min((max(top[i:i+slots]),i) for i in range(0,len(top),slots))
        x=start*128
        top[start:start+slots]=[y+size]*slots
        assert y+size<=dim
        w=size-12
        mat=items[k]
        kind=mat['kind']
        name=spec['images'][mat['image']]
        with Image.open(work/name) as src:
            im=src.convert('RGBA').resize((w,w),Image.Resampling.LANCZOS)
        if k=='kapok':
            im=embroidery(im)
        else:
            a=np.array(im)
            rgb=a[:,:,:3].astype('f')/255.
            linear=rgb**2.2
            luma=np.sum(linear*[.21,.72,.07],axis=2)
            if kind=='skin':
                rgb=np.clip(rgb*[1.07,1.046,1.008],0.,1.)
            if kind in ('shirt','pants','suit'):
                level=WEAVE.get(mat['cut'],.101)
                gain=(luma/level)**(.43 if mat['cut']=='male_casualsuit03' else .74)
                rgb=np.repeat((np.clip(gain,.24,2.4)/2.4)**(1/2.2),3).reshape(*luma.shape,3)
            if kind=='hair':
                neutral=np.percentile(luma[a[:,:,3]>100],66)
                intensity=(luma/max(.004,neutral))**.29
                rgb=np.clip(intensity[:,:,None]*np.array([.19,.127,.103]),.042,.32)
                a[:,:,3]=np.clip(a[:,:,3].astype(float)*1.16,0,255)
            if kind in ('glasses','brows','lashes'):
                rgb[:]=[.16,.086,.064]
                a[:,:,3]=np.clip((a[:,:,3].astype(float)-38)*1.65,0,255)
            if kind=='eyes':
                rgb=np.clip(rgb*1.15,0.,1.)
            if kind not in ('hair','brows','lashes','glasses'):
                a[:,:,3]=255
            a[:,:,:3]=(np.clip(rgb,0.,1.)*255).astype('u1')
            im=Image.fromarray(a)
            if kind=='eyes':
                pen=ImageDraw.Draw(im)
                for u,v in [(.269,.327),(.678,.736)]:
                    pen.ellipse((w*(u-.018),w*(1.-v-.018),w*(u+.018),w*(1.-v+.018)),fill='#fffbee')
        pad=Image.fromarray(np.pad(np.array(im),((6,6),(6,6),(0,0)),mode='edge'))
        sheet.paste(pad,(x,y))
        rect[k]=(x+6,y+6,w)
    assert top[-1]<dim and rect['kapok']==(6,6,1012)
    data=BytesIO()
    sheet.save(data,format='WEBP',quality=88,method=4)
    return rect,data.getvalue()


def geometry(parts,desc,work,rect):
    # Corners that share the position, island and material share a single skin.
    index,vertices=[],[]
    count=0
    for name in parts:
        with np.load(work/(name+'.npz')) as obj:
            d=dict(obj)
        f=d['f'].ravel()
        uv=np.rint(d['uv'].reshape(-1,2).clip(0,1)*65535).astype('i')
        tag=np.repeat(d['slot'],3)
        items, remap=np.unique(np.column_stack([f,uv,tag]),axis=0,return_inverse=True)
        ids,labels=items[:,0],items[:,3]
        pos=d['v'][ids].copy()
        bones=d['bones'][ids]
        n=d['n'][ids]
        tile=np.full((len(ids),2),2044./2048.)
        shade=d['occ'][ids,None]*np.ones((len(ids),3))
        tint=np.zeros(len(ids),'u1')
        for i,label in enumerate(desc['meshes'][name]):
            m=desc['mats'][label]
            kind=m['kind']
            region=labels==i
            pic=m.get('image')
            if kind in ('shirt','suit','pants'):
                shade[region]*=.792
                if kind=='shirt' and name=='401.0.0':
                    pic='kapok'
                elif kind=='pants':
                    shade[region]*=np.array(m['color'])*2.4
                else:
                    tint[region]=255
                    if kind=='suit' and m['cut']=='male_casualsuit01':
                        # Both trouser islands occupy the middle UV column at either detail level.
                        # Vertices at the belt share a height with the tucked shirt.
                        u=items[:,1]/65535
                        trousers=region & (u>.35) & (u<.713)
                        tint[trousers]=0
                        shade[trousers]*=np.array([.044,.045,.057])*2.4
            elif kind=='skin':
                shade[region]*=d['tint'][ids[region]]*np.array([.755,.695,.657])
            elif kind=='eyes':
                shade[region]=1.
            elif kind=='hair':
                # Very low LOD scalps can poke through a thin hair shell.
                if name[0].isdigit() and not name.startswith('401.'):
                    head=desc['rigs'][name.split('.')[0]]['rest'][4]
                    anchor=np.array([0.,head[2]+.025,head[1]+.045])
                    axis=pos[region]-anchor
                    axis[:,2]=np.maximum(axis[:,2],-.015)
                    strength=np.clip((axis[:,2]+.085)/.075,0.,1.)
                    hat=name.startswith(('400.','154.','5.'))
                    if hat:
                        top=np.clip((axis[:,2]-.008)/.042,0.,1.)
                        pos[region]-=axis*top[:,None]*.16
                    else:
                        pos[region]+=axis*strength[:,None]*.077
                if name.startswith(('349.','14.')):
                    shade[region]=[2.2,2.5,3.1]
            elif not pic:
                key=label.split('| ')[-1].split('.')[0]
                pigment={'Glaze':'ab6221','Foil':'ffda73','Soil':'39241c','Bark':'553023',
                         'Reed':'7c5027','Leaf':'1c7135','Green':'369749','Fruit':'ff9a0e',
                         'Silk':'d52319','Paper':'ffeece','Print':'bf2816','Bamboo':'99895b',
                         'Orchid':'d72d76','Petal':'ff9fcb'}.get(key)
                if name=='vane' and 'paper' in label:
                    pigment=['c53020','f1c15f','e6ad3e','268462','c83225','efc361','208d66'][i]
                if pigment:
                    shade[region]*=(np.array(list(bytes.fromhex(pigment)))/255.)**2.2
                    shade[region]*=(.88+.12*np.sin(pos[region,:1]*156))
                else:
                    shade[region]*=m['color']
            if name=='cup':
                if 'Jasmine' in label:
                    # Keep the surface level when the porcelain tips towards the lip.
                    bones[region,0]=37
                height=pos[region,2]
                blue=(np.sin(height*504)>.71) & (height>-.008)
                shade[region]=[.18,.065,.016] if 'Jasmine' in label else np.where(blue[:,None],[.038,.14,.365],[.90,.84,.71])
            if pic:
                x,y,w=rect[pic]
                tile[region]=([x,y]+(np.array([0,1])+items[region,1:3]/65535.*[1,-1])*w)/2048.
        weight=np.rint(d['weights'][ids]*255).astype('i')
        weight[:,0]+=255-weight.sum(1)
        assert weight.min()>=0 and weight.max()<=255
        values=[
            np.rint(pos[:,[0,2,1]]*[-15000.,15000.,15000.]).astype('<i2'),
            np.rint(tile*65535).astype('<u2'),
            np.rint(n[:,[0,2,1]]*[-127,127,127]).astype('i1'),
            np.rint(np.sqrt(shade.clip(0,3.)/3.)*255).astype('u1'),
            tint[:,None], np.rint(d['hair'][ids,None]*7500).clip(0,255).astype('u1'),
            bones,weight.astype('u1')]
        vertices.append(values)
        index.append(remap.ravel()+count)
        count+=len(ids)
    assert count<65536
    return [np.concatenate(chunk).tobytes() for chunk in zip(*vertices)]+[np.concatenate(index).astype('<u2').tobytes()]


def ribbon():
    # The branch passes through the centre of a double-folded silk bow.
    # Each ribbon is a continuous strip with a narrow woven edge.
    from math import tau,pi,sin,cos
    verts,colors,faces=[],[],[]
    def strip(path,width,side,count):
        start=len(verts)
        for k in range(count+1):
            t=k/count
            p=np.array(path(t))
            axis=np.array(side(t))
            axis=axis/np.linalg.norm(axis)
            for x in (-1.,-.77,.77,1.):
                verts.append(p+x*.5*width*axis)
                colors.append([.94,.45,.068] if abs(x)==1 else [.78,.014,.009])
            if k:
                for j in range(3):
                    a=start+(k-1)*4+j
                    faces.extend([[a,a+4,a+1],[a+1,a+4,a+5]])
    for sign in (-1,1):
        strip(lambda t:(sign*(.01+.097*sin(pi*t)),.279+(.041 if sign<0 else .024)*sin(pi*t)+.014*sin(t*tau),-.121-.021*sin(t*tau)),
              .028,lambda t:(-.22*sign,cos(t*tau),sin(t*tau)),20)
        strip(lambda t:(sign*(.011+.072*t+.012*sin(6*t)),.274-(.149+.019*sign)*t,-.122-.024*sin(pi*t)-.021*t),
              .028,lambda t:(1.,.32*sign,.41*sin(4*t)),17)
    strip(lambda t:(.017*cos(t*tau),.278,-.119+.028*sin(t*tau)),.032,lambda t:(0.,1.,0.),18)
    strip(lambda t:(0.,.267,-.123*t),.013,lambda t:(1.,0.,0.),12)
    verts=np.array(verts)
    f=np.array(faces)
    e=np.cross(verts[f[:,1]]-verts[f[:,0]],verts[f[:,2]]-verts[f[:,0]])
    n=np.zeros_like(verts)
    for k in range(3):
        np.add.at(n,f[:,k],e)
    n/=np.maximum(1e-8,np.linalg.norm(n,axis=1,keepdims=True))
    count=len(verts)
    arrays=[np.rint(verts*15000).astype('<i2'),np.full((count,2),65406,'<u2'),
            np.rint(n*127).astype('i1'),np.rint(np.sqrt(np.array(colors)/3)*255).astype('u1'),
            np.zeros(count,'u1'),np.zeros(count,'u1'),
            np.tile(np.array([36,0,0,0],'u1'),(count,1)),
            np.tile(np.array([255,0,0,0],'u1'),(count,1)),f.astype('<u2')]
    return [x.tobytes() for x in arrays]


def pack(work, out):
    spec=json.loads((work/'cast.json').read_text())
    buf=bytearray()
    def span(chunk):
        start=len(buf)
        buf.extend(chunk)
        buf.extend(b'\0'*(-len(buf)%4))
        return [start,len(chunk)]
    cells,texture=atlas(spec,work)
    meta=dict(sheet=span(texture),rigs={},props={})
    def mesh(names):
        chunks=geometry(names,spec,work,cells)
        return [span(x) for x in chunks]
    def distant(body):
        # Reuse the texture seams, skin weights and rest pose of the middle mesh.
        # A separate index buffer avoids storing another copy of the vertices.
        import meshoptimizer as mo
        offset,size=body[0]
        pos=np.frombuffer(buf,'<i2',size//2,offset).reshape(-1,3).astype('f')/15000
        offset,size=body[-1]
        src=np.frombuffer(buf,'<u2',size//2,offset).astype('u4')
        reduced=np.empty_like(src)
        n=mo.simplify(reduced,src,pos,target_index_count=int(len(src)*.41),target_error=.012)
        assert 0<n<=len(src) and n%3==0 and int(reduced[:n].max())<len(pos)
        return body[:-1]+[span(reduced[:n].astype('<u2').tobytes())]
    for key,rig in spec['rigs'].items():
        bind=np.rint(np.array(rig['rest'])*15000).astype('<i2')
        assert len(bind)==36
        if not meta['rigs']:
            meta['parents']=rig['parents']
            meta['bones']=rig['names']
        assert rig['parents']==meta['parents'] and rig['names']==meta['bones']
        entry=dict(bind=span(bind.tobytes()),stride=rig['stride'],runStride=rig['runStride'],
                   mesh=[mesh(parts) for parts in rig['parts']],clips={})
        if key=='401':
            entry['soles']=rig['soles']
        else:
            entry['mesh'].append(distant(entry['mesh'][-1]))
        with np.load(work/('actor'+key+'.npz')) as tracks:
            for name,p in tracks.items():
                assert np.isfinite(p).all() and abs(p).max()<2.
                p[:,:6]*=15000
                p[:,6:]*=32767
                entry['clips'][name]=span(np.rint(p).astype('<i2').tobytes())
        meta['rigs'][key]=entry
    for prop in PROPS:
        if prop!='vane':
            meta['props'][prop]=mesh([prop,'vane'] if prop=='windmill' else [prop])
    meta['props']['ribbon']=[span(x) for x in ribbon()]
    header=json.dumps(meta,separators=(',',':')).encode()
    header+=b' '*(-len(header)%4)
    complete=struct.pack('<I',len(header))+header+buf
    out.write_bytes(complete)
    print('Packed',len(complete),'bytes incl.',len(texture),'bytes of colour maps')


if __name__=='__main__':
    if '--' in sys.argv:
        source,stage=map(Path,sys.argv[sys.argv.index('--')+1:])
        stage.mkdir(exist_ok=True,parents=True)
        collect(source.resolve(),stage.resolve())
    else:
        stage,target=map(Path,sys.argv[1:])
        pack(stage,target)
