#include <algorithm>
#include <cmath>
#include <cstdint>

// Integrate the current exposure along a measured image-space direction.
// The colour of a neighbouring time is never used for this integration.
extern "C" void expose(const uint8_t *src, const float *flow, uint8_t *dst, int w, int h, float duration,float limit) {
    const int pitch=w*3;
    float sq[256];
    for (int j=0;j<256;++j) sq[j]=float(j*j);
    for (int y=0;y<h;y++) {
        for (int x=0;x<w;x++) {
            const int i=y*w+x;
            const uint8_t *p=src+3*i;
            uint8_t *q=dst+3*i;
            float u=flow[2*i], v=flow[2*i+1];
            const float len2=u*u+v*v;
            const float time2=len2*duration*duration;
            if (time2<=1.0f) {
                q[0]=p[0];q[1]=p[1];q[2]=p[2];
                continue;
            }
            // The source already integrates the area of the centre pixel.
            // Keep the change progressive for displacements of one or two pixels.
            float travel=std::sqrt(std::max(1.f,std::min(limit*limit,time2)-1.65f));
            const float amount=std::min(1.f,(time2-1.f)/2.25f);
            const int samples=std::min(18,2+2*int(travel*.595f));
            const float inc=travel/(std::sqrt(len2)*samples);
            float acc[]={0,0,0}, norm=0;
            for (int j=0;j<samples;j++) {
                const float t=float(j)-(samples-1)*.5f;
                float rx=std::clamp(t*inc*u,float(-x),float(w-1-x));
                float ry=std::clamp(t*inc*v,float(-y),float(h-1-y));
                int ax=std::min(int(std::floor(rx)),w-2-x);
                int ay=std::min(int(std::floor(ry)),h-2-y);
                float a=rx-ax,b=ry-ay;
                const int off=ay*w+ax;
                const uint8_t *r=p+3*off;
                const int nearest=2*(i+off+(a>.5f?1:0)+(b>.5f?w:0));
                const float du=flow[nearest]-u,dv=flow[nearest+1]-v;
                // Suppress disagreeing motion at thin outlines and disocclusions.
                const float weight=(3.f+.14f*len2)/(3.f+.14f*len2+du*du+dv*dv);
                norm+=weight;
                for (int k=0;k<3;k++) {
                    const float up=(1-a)*sq[r[k]]+a*sq[r[k+3]];
                    const float dn=(1-a)*sq[r[k+pitch]]+a*sq[r[k+pitch+3]];
                    acc[k]+=weight*((1-b)*up+b*dn);
                }
            }
            for (int k=0;k<3;k++) {
                float val=std::sqrt((1-amount)*sq[p[k]]+amount*(acc[k]/norm));
                q[k]=uint8_t(std::min(255.f,val+.5f));
            }
        }
    }
}
