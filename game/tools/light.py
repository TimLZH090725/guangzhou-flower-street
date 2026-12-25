"""Bake hemispherical visibility and lamp irradiance from the film's actual set."""
import ctypes
import json
import subprocess
import sys
from pathlib import Path
import numpy as np
import cv2

work = Path(sys.argv[1])
raw = work / 'raw'
db = json.loads((raw/'world.json').read_text())
cv2.setNumThreads(1)
np.seterr(under='ignore', invalid='raise')
size = 2048
dimensions = 512
# Elevations follow h = (index * .35)^2. Most landmarks are below 16 m.
levels = 16
directions = [[0,0],[0,0]] + [[r*np.cos(i*np.pi/4), r*np.sin(i*np.pi/4)]
                       for i,r in enumerate([.65,1.4]*4)]
tilt = np.array(directions, np.float32)
cache = work/'sky.npy'

def bake_depth():
    lib = work/'cast.so'
    subprocess.run(['clang++','-shared','-fPIC','-O3','-ffast-math','-std=c++17',
                    Path(__file__).with_name('shadow.cpp'),'-o',lib],check=True)
    project=ctypes.CDLL(str(lib)).project
    ptr=np.ctypeslib.ndpointer(flags='C_CONTIGUOUS')
    project.argtypes=[ptr,ctypes.c_int,ptr,ctypes.c_int,ptr,ptr,ctypes.c_int]
    project.restype=None
    maps=np.zeros((len(tilt),size,size),'f')
    maps[0,:,:]=3
    groups={}
    for i,name,group,matrix in db['instances']:
        if name.startswith(('Arcades · Drifting steam','Lamp • fine suspension','Paving •','Masonry • outlying')):continue
        groups.setdefault(i,[]).append(np.array(matrix,'f'))
    for i,transforms in groups.items():
        with np.load(raw/f'{i}.npz') as data:
            faces,positions=data['f'],data['v']
            opaque=np.array([db['materials'][k].get('alpha',1)>.8 for k in db['objects'][i]['materials']])
            faces=faces[opaque[data['slot']]]
            if not len(faces):continue
            for m in transforms:
                v=np.einsum('ij,nj->ni', m[:3,:3],positions)+m[:3,3]
                if v[:,1].max()>.04:
                    project(maps,size,tilt,len(tilt),np.ascontiguousarray(v),faces,len(faces))
    np.save(cache,maps)
    return maps

maps=np.load(cache) if cache.exists() else bake_depth()
print('Visibility projected',flush=True)
def blur(a,sigma):
    return cv2.GaussianBlur(a,(0,0),sigma)
def small(a):
    return cv2.resize(a,(dimensions,dimensions),interpolation=cv2.INTER_AREA)

# Store close contact, several-metre canopy and a raking afternoon sun.
floor=np.ones_like(maps[0])
for cutoff,bias,sigma in ((.18,.84,1.1),(.8,.49,3.8),(2.9,.38,10)):
    floor*=1-bias*blur(np.clip((cutoff-maps[0])*4,0,1),sigma)
shade=np.zeros_like(floor)
for layer in maps[1:]:shade+=blur(np.clip(layer,0,1),2)/(len(maps)-1)
suncast=blur(np.clip(maps[4]*4,0,1),1.9)
ground=np.stack([floor,shade,suncast],-1)
def save(name,a,q):
    cv2.imwrite(str(work/f'assets/{name}.jpg'),np.round(a[:,:,::-1].clip(0,1)*255).astype('u1'),[cv2.IMWRITE_JPEG_QUALITY,q])
save('ground',ground,91)
lights=[(p,c,e) for name,kind,p,c,e,rad in db['lights'] if e<1100 and p[1]<14 and 'open sky' not in name]
# Approximate the cove light along both faces. A single point at the origin
# of a wide area light leaves the curved ends of the gate unlit.
for name,kind,(x,y,z),tint,watts,_ in db['lights']:
    if not name.startswith('Eave wash'):continue
    half=7 if y<8 else 4 if y<12 else 3
    for u in range(-half,half+1):
        lights.append(([x+u,y,z],[1,.71,.43],.50*watts))
# Bake the warm bounce across the inscription. The area light above
# the roadway alone leaves a dark band several metres away at the lettering.
for h, power in [(2.62, 6.0), (3.92, 9.5)]:
    for z in (75.91,77.06,78.21):
        lights.append(((7.18,h,z),(1.,.8,0.27),power))
# Lantern pendants in the two overhead canopies are folded emissive meshes.
for i,name,group,m in db['instances']:
    if name.startswith('Lamp | bent ribs'):
        lights.append((np.array(m)[:3,3],[1,.39,.09],2.3))
    elif name.startswith('Arcades · Silk lantern and finial'):
        lights.append((np.array(m)[:3,3],[1,.74,.5],26.))
atlas=np.zeros((2048,2048,3),'f')
for k in range(levels):
    y=(k*.35)**2
    shadow=np.zeros((dimensions,dimensions),'f')
    for j,(dx,dz) in enumerate(directions[1:],start=1):
        delta=(np.array([dz,dx])*size*y/224).round().astype(int)
        lifted=np.clip((maps[j]-y-.04)*1.8,0,1)
        shadow+=small(np.roll(lifted,-delta,axis=(0,1)))/(len(maps)-1)
    shadow=blur(shadow,.67)
    warm=np.zeros_like(shadow)
    cool=np.zeros_like(shadow)
    for (x,h,z),tint,w in lights:
        radius=min(18.,max(1.6,np.sqrt(w)*.83))
        if abs(y-h)>radius:continue
        col,row=(x+112)*dimensions/224-.5,(z+116)*dimensions/224-.5
        r=radius*dimensions/224+1
        i0,i1=max(0,int(row-r)),min(dimensions,int(row+r+1))
        j0,j1=max(0,int(col-r)),min(dimensions,int(col+r+1))
        if i0>=i1 or j0>=j1:continue
        ii,jj=np.ogrid[i0:i1,j0:j1]
        distance=((jj-col)**2+(ii-row)**2)*(224/dimensions)**2+(h-y)**2
        val=.049*w*np.maximum(1-distance/(radius**2),0)**2/(distance+.16+.009*w)
        warm[i0:i1,j0:j1]+=val*tint[0]
        cool[i0:i1,j0:j1]+=val*tint[2]
    ys,xs=k//4*512,k%4*512
    atlas[ys:ys+512,xs:xs+512]=np.stack([shadow,np.sqrt(warm/4),np.sqrt(cool/4)],-1)
save('field',atlas,95)
print('Contact and lighting saved',np.percentile(atlas[:,:,1],[95,99,99.9]))
