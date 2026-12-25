"""Pack the production set into spatial batches and indexed, shared detail levels."""
import json
import math
import struct
import sys
from collections import defaultdict, Counter
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps
import meshoptimizer as mo

work = Path(sys.argv[1])
raw = work / 'raw'
db = json.loads((raw/'world.json').read_text())
objects = db['objects']
materials = db['materials']
sets = defaultdict(list)
batches = defaultdict(list)
stats = defaultdict(Counter)
np.seterr(over='raise',invalid='raise')

# The camera can pass directly through the two archways and close to fine print.
# Keep signs on their own vertices so simplification cannot join letters to walls.
def classify(name, group):
    if name.startswith('Signs '):return 'lettering'
    if name.startswith('Paving • ') and 'utility' not in name:return 'floor'
    if name.startswith('Masonry • outlying'):return 'base'
    if name.startswith('Lamp | bent ribs'):return 'lamp'
    if name.startswith('Lamp • warm pin'):return 'firefly'
    if name.startswith('Leaves •'):return 'leaves'
    if name.startswith('Banyan •'):return 'trunk'
    if name.startswith('Market | Peach'):return 'peach'
    if name.startswith('Market | Planted'):return 'border'
    if name.startswith('Market |'):return 'stall'
    if group.startswith('01 •'):return 'gate'
    if group.startswith(('04 •','05 •','05b •','09f •','03 •')):return 'hero'
    if group.startswith('08b'):return 'skyline'
    if name.startswith('Arcades ·'):return 'shops'
    return 'city'

def attributes(label,family):
    m=materials[label]
    d=m.get('base',m['color'])
    col=[round(255*(12.92*x if x<.0031308 else 1.055*x**(1/2.4)-.055)) for x in d]
    lower=' '.join([label]+m['images']).lower()
    typ=0
    if 'signwriting' in lower:typ=11
    elif 'ink on paper' in lower:typ=12
    elif m.get('alpha',1)<.8:typ=9
    elif family=='floor':typ=10
    elif family=='lamp':typ=8
    elif 'brick' in lower:typ=3
    elif 'wood' in lower:typ=2
    elif 'bark' in lower or family=='trunk':typ=7
    elif 'plaster' in lower or 'stone ·' in lower:typ=1
    elif 'glaze' in lower or 'enamel' in lower:typ=5
    elif 'bamboo' in lower:typ=2
    elif any(s in lower for s in ('petal','green','orchid','leaf')):typ=6
    elif 'fabric' in lower or 'canvas' in lower:typ=4
    if family=='leaves':typ=6 if '614b3a' not in lower else 7
    if typ in (11,12):col=[255,255,255]
    mr=round(m.get('rough',.5)*15)+16*round(m.get('metal',0)*15)
    return [*col,round(100*math.sqrt(m.get('strength',0))),typ,mr,m['vertex']]

def compact(indices,n):
    # Preserve the first-use order, giving small deltas even for abbreviated LODs.
    referenced,first=np.unique(indices,return_index=True)
    used=referenced[np.argsort(first)]
    index=np.empty(n,'u4')
    index[used]=np.arange(len(used),dtype='u4')
    return used,index

def normal_oct(n):
    # Reserve zero for derivative-based face normals.
    a=n/np.maximum(1.e-6,np.abs(n).sum(axis=1,keepdims=True))
    xy=np.where(a[:,2,None]<0,(1-np.abs(a[:,1::-1]))*np.where(a[:,:2]>=0,1,-1),a[:,:2])
    return np.round(xy*127+128).clip(1,255).astype('u1')

def source(i,family):
    with np.load(raw/f'{i}.npz') as d:
        v=d['v']
        f=d['f']
        slot=d['slot']
        props=np.array([attributes(k,family) for k in objects[i]['materials']],'i4').clip(0,255).astype('u1')
        kind=props[slot,4]
        printed=kind>=11
        # Split UV seams and hard material boundaries only. Flat faces share vertices.
        corners=f.ravel()
        smooth=np.repeat(d['smooth'],3)
        keys=((corners.astype('u8')*256+np.repeat(slot,3).astype('u8'))<<1)+smooth
        uv=None
        if printed.any():
            uv=np.rint(d['uv'].reshape(-1,2).clip(0,1)*65535).astype('<u2')
            uv[~np.repeat(printed,3)]=0
            keys=keys+(uv[:,0].astype('u8')<<32)+(uv[:,1].astype('u8')<<48)
        _,used,ix=np.unique(keys,return_index=True,return_inverse=True)
        vi=corners[used]
        faces=ix.reshape(-1,3).astype('u4')
        color=props[slot[used//3]]
        if 'col' in d:
            mask=color[:,6]>0
            color[mask,:3]=d['col'][vi[mask]]
        norms=np.zeros((len(vi),3),'f')
        if 'vn' in d:
            mask=smooth[used]
            norms[mask]=d['vn'][vi[mask]]
        return (v[vi],norms,color[:,:6],uv[used] if uv is not None else None,faces,kind)

def components(i,name,group,matrices):
    family=classify(name,group)
    v,n,col,uv,f,kind=source(i,family)
    multiple=(len(matrices)>=4 and len(f)>=360 or len(matrices)>1 and len(f)>5100)
    disjoint_list=[(matrices,True)] if multiple else [([m],False) for m in matrices]
    for transforms,local in disjoint_list:
        m=transforms[0][:3,:3]
        p=v if local else np.einsum('ij,nj->ni',m,v)+transforms[0][:3,3]
        normal=n if local else np.einsum('ij,nj->ni',np.linalg.inv(m).T,n)
        faces=f if np.linalg.det(m)>0 or local else f[:,::-1]
        # Split pedestrians' immediate surroundings into small, independently culled cells.
        cell=10 if family in ('shops','floor','stall','city') else 15
        split=not local and (np.ptp(p,axis=0).max()>cell*1.6 or len(f)>63000) and family!='base'
        groupid=(kind==9).astype('i8')
        if split:
            inds=np.floor((p[faces].mean(axis=1)+cell/2)/cell).astype('i8')
            groupid+=2*(inds[:,0]+256*inds[:,2]+65536*inds[:,1])
        for k in np.unique(groupid):
            mask=groupid==k
            tris=faces[mask]
            used,remap=compact(tris,len(p))
            pos=p[used]
            center=tuple(np.floor(pos.mean(axis=0)/cell+.5).astype(int))
            ident=('instance',i) if local else ('cell',*center)
            if family=='base':ident=('base',)
            bat=(family,bool(k%2),ident)
            batches[bat].append((pos,normal[used],col[used],uv[used] if uv is not None else None,
                                 remap[tris],transforms if local else None))

def simplify(f,v,ratio,error,fast=False):
    if ratio>=.999 or len(f)<42:return f
    flat=np.ascontiguousarray(f.ravel(),'u4')
    out=np.empty_like(flat)
    func=mo.simplify_sloppy if fast else mo.simplify
    count=func(out,flat,v,target_index_count=max(18,int(len(f)*ratio)*3),target_error=error)
    return out[:count].reshape(-1,3).copy() if count>=9 else f

def levels(f,v,props,family,glass):
    if glass or len(f)<100 or family in ('floor','base','lettering'):
        return [f]
    keep=props[f[:,0],4]>=11
    protected=f[keep]
    src=f[~keep]
    if len(src)<100:return [f]
    span=max(.01,float(np.ptp(v,axis=0).max()))
    presets={
        # Near triangles retain the curves of the gate, sheep and teapots.
        'gate':(.74,.004,.32,.105,.035),
        'hero':(.69,.0035,.31,.099,.03),
        'city':(.70,.013,.32,.115,.031),
        'shops':(.85,.006,.42,.15,.057),
        'skyline':(.36,.08,.12,.052,.033),
        'lamp':(.48,.004,.13,.045,.017),
        'trunk':(.35,.016,.15,.066,.027),
        'leaves':(.245,.045,.107,.035,.011),
        'peach':(.29,.018,.12,.038,.014),
        'border':(.44,.01,.15,.04,.012),
        'firefly':(.28,.019,.14,.058,.027),
        'stall':(.65,.003,.265,.098,.028),
    }
    near,loss,middle,far,last=presets[family]
    base=simplify(src,v,near,loss/span)
    natural=family in ('border','peach','leaves','lamp','firefly','trunk')
    if len(base)>len(src)*near*1.24 and natural:
        base=simplify(src,v,near,loss*3/span,True)
    def lod(factor,err,force):
        rel=min(1.,len(src)*factor/len(base))
        res=simplify(base,v,rel,err/span)
        if force and len(res)>max(45,len(src)*factor*1.28):
            res=simplify(base,v,rel,err*2/span,True)
        return res
    scale=max(.24,min(1.,span/5.0)) if family in ('stall','lamp','trunk','leaves','peach','border','firefly') else 1.
    reduced=[base,lod(middle,.055*scale,True),lod(far,.20*scale,True),lod(last,.5*scale,True)]
    result=[]
    for a in reduced:
        if result and len(a)+len(protected)>.91*len(result[-1]):
            result.append(result[-1])
        else:result.append(np.concatenate([a,protected]))
    return result

def batch_parts(records):
    units=[]
    count=0
    for record in records:
        if count and count+len(record[0])>64000:
            yield units
            count=0
            units=[]
        count+=len(record[0])
        units.append(record)
    if units:yield units

def join(rows,records):
    return np.concatenate([record[rows]for record in records])

def store(family,glass,records):
    if family=='base':
        # The stone paving is culled beyond the market. Carry the road bed
        # under the distant blocks, leaving both archaeological pits open.
        pos,_,paint,*_=records[0]
        stone=paint[pos[:,1].argmin()]
        faces=np.array([[0,2,1],[2,3,1]],'u4')
        for x0,x1,z0,z1 in [(-220,220,-207,70),(-220,220,84,207),
                            (-220,9,70,84),(58,220,70,84)]:
            bed=np.array([[x,-.1,z] for z in (z0,z1) for x in (x0,x1)],'f')
            records.append((bed,np.zeros_like(bed),np.tile(stone,(4,1)),None,faces,None))
    p=join(0,records).astype('<f4')
    n=join(1,records)
    props=join(2,records)
    normal=normal_oct(n)
    normal[np.all(n==0,axis=1)]=0
    uv=None
    if (props[:,4]>=11).any():
        uv=np.concatenate([r[3] if r[3] is not None else np.zeros((len(r[0]),2),'<u2')for r in records])
    offsets=np.cumsum([0]+[len(r[0]) for r in records[:-1]],dtype='u4')
    faces=np.concatenate([r[4]+offset for r,offset in zip(records,offsets)])
    transforms=records[0][-1] or [np.eye(4,dtype='f')]
    lods=levels(faces,p,props,family,glass)
    # Sloppy reduction can select other vertices near a collapsed edge.
    unique,index=compact(np.concatenate(lods),len(p))
    visible=p[unique]
    lo,hi=visible.min(0),visible.max(0)
    center=(hi+lo)*.5
    extent=(hi-lo)*.5
    unit=max(float(extent.max()),.0001)/32760
    # All data are little-endian. Signed normals share flags with surface parameters.
    packed=np.rint((visible-center)/unit).astype('<i2')
    attrs=np.column_stack([normal[unique],props[unique,4:6]])
    columns=[packed,props[unique,:4],attrs]
    if uv is not None:columns.append(uv[unique])
    sizes=[]
    big=len(unique)>65535
    for ix,tri in enumerate(lods):
        if ix and tri is lods[ix-1]:
            sizes.append(0)
            continue
        idx=index[tri].ravel().astype('<u4' if big else '<u2')
        assert int(idx.max())<len(unique)
        sizes.append(len(idx))
        columns.append(idx)
    # Delta encode coordinates/indices and group equal byte significance.
    # Reversal at load time is linear, leaving directly mappable GPU arrays.
    for j,col in enumerate(columns):
        if j==0:col=np.diff(col,axis=0,prepend=np.zeros_like(col[:1]))
        if col.ndim==1:col=np.diff(col,prepend=col.dtype.type(0))
        payload.write(col.view('u1').reshape(len(col),-1).T.tobytes())
    payload.write(bytes((-payload.tell())%4))
    for matrix in transforms:
        mat=np.array(matrix[:3,:4],'<f4')
        mat[:,3]+=np.einsum('ij,j->i',mat[:,:3],center)
        payload.write(mat.tobytes())
    info=[family,int(glass),len(unique),len(transforms),sizes,unit,extent.tolist(),int(uv is not None)]
    header['items'].append(info)
    st=stats[family]
    st['batch']+=1
    st['vertices']+=len(unique)
    st['instances']+=len(transforms)
    st['tri']+=len(faces)
    for ix in range(4):st[ix]+=len(lods[min(ix,len(lods)-1)])*len(transforms)

def texture(label,data):
    header['images'].append([label,len(data)])
    payload.write(data)
    payload.write(bytes((-payload.tell())%4))

def jpg(image,q):
    b=BytesIO()
    image.save(b,'JPEG',quality=q,optimize=True,subsampling=0 if q>90 else 2)
    return b.getvalue()

def textures():
    for label,source in (('arcade',4),('market',8)):
        b=BytesIO()
        Image.open(raw/f'image{source}').convert('RGB').save(b,'WEBP',quality=91,method=4)
        texture(label,b.getvalue())
    for label in ('ground','field'):
        texture(label,(work/f'assets/{label}.jpg').read_bytes())
    # Related tileable material studies in a single detail atlas.
    tile=512
    atlas=Image.new('RGB',(4*tile,2*tile))
    for j,i in enumerate([2,3,0,1,9,5,6,7]):
        pic=Image.open(raw/f'image{i}').convert('RGB')
        if i!=6 and i!=7:pic=ImageOps.grayscale(pic).convert('RGB')
        pic=pic.resize((tile,tile),Image.Resampling.LANCZOS)
        atlas.paste(pic,(tile*(j%4),tile*(j//4)))
    texture('surface',jpg(atlas,86))

header={'items':[],'images':[]}
payload=BytesIO()
textures()
print('Textures',header['images'],flush=True)
for i,name,group,m in db['instances']:
    if name.startswith('Arcades · Drifting steam'):continue
    sets[i].append(np.asarray(m,'f'))
for i,matrices in sets.items():
    name,group=next((n,g) for j,n,g,m in db['instances'] if j==i)
    components(i,name,group,matrices)
print('Raw batches',len(batches),flush=True)
for (family,glass,ident),records in batches.items():
    for part in batch_parts(records):store(family,glass,part)
print('Family | batches | vertices | instances | source | four draw levels')
for family,count in sorted(stats.items()):
    print(family,*(count[k]for k in ['batch','vertices','instances','tri',0,1,2,3]))
meta=json.dumps(header,separators=(',',':')).encode()
with open(work/'assets/world.bin','wb') as out:
    out.write(struct.pack('<I',len(meta)))
    out.write(meta)
    out.write(bytes((-len(meta))%4))
    out.write(payload.getbuffer())
print('Total',len(header['items']),payload.tell())
