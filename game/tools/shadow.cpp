// Parallel projection into several sun/shade depth maps. Coordinates in metres.
#include <algorithm>
#include <cmath>
using namespace std;
struct Point { float x, y, z; };
static inline float det(float x,float y,float u,float v){ return x*v-y*u; }

extern "C" void project(float* maps, int size, const float* tilt, int layers,
                        const Point* vertices, const int* indices, int count){
    float s=size/224.f;
    for(int l=0;l<layers;l++){
        float* buffer=maps+size*size*l;
        const float kx=tilt[l*2], kz=tilt[l*2+1];
        auto iso=[=](Point p){return Point{(p.x+kx*p.y+112)*s,p.y,(p.z+kz*p.y+116)*s};};
        for(int t=0;t<count;t++){
            Point a=iso(vertices[indices[3*t]]), b=iso(vertices[indices[3*t+1]]), c=iso(vertices[indices[3*t+2]]);
            if(max({a.y,b.y,c.y})<=.043f) continue;
            if(l==0 && min({a.y,b.y,c.y})>=3)continue;
            float hi=max({a.y,b.y,c.y});
            int left=max(0,(int)min({a.x,b.x,c.x})), right=min(size-1,(int)max({a.x,b.x,c.x}));
            int top=max(0,(int)min({a.z,b.z,c.z})), bottom=min(size-1,(int)max({a.z,b.z,c.z}));
            if(left>right || top>bottom)continue;
            float ux=b.x-a.x,uz=b.z-a.z,vx=c.x-a.x,vz=c.z-a.z;
            float divisor=det(ux,uz,vx,vz);
            if(abs(divisor)<.00001f)continue;
            for(int z=top;z<=bottom;z++)for(int x=left;x<=right;x++){
                float& cell=buffer[z*size+x];
                if(l && hi<=cell)continue;
                float dx=x+.5f-a.x,dz=z+.5f-a.z;
                float u=det(dx,dz,vx,vz)/divisor,v=det(ux,uz,dx,dz)/divisor;
                if(u>=0 && v>=0 && u+v<=1){
                    float h=a.y+(b.y-a.y)*u+(c.y-a.y)*v;
                    if(l==0 && h>.043f)cell=min(cell,h);
                    if(l)cell=max(cell,h);
                }
            }
        }
    }
}
