'use strict';
// Screen-space contact shading and a small diffusion pass for illuminated silk.
// Retain a direct path for low-power WebGL devices and avoid changing the vendor.
window.createLens = function ({ THREE: T, renderer, scene, camera }) {
    const gl2=renderer.capabilities.isWebGL2;
    const frame=new T.WebGLRenderTarget(1,1,{depthBuffer:true});
    frame.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
    const bloom=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
    const screen=new T.Scene(), flat=new T.OrthographicCamera(-1,1,1,-1,0,1);
    const uniforms={
        frame:{value:frame.texture}, depthMap:{value:frame.depthTexture}, blur:{value:bloom.texture},
        pixel:{value:new T.Vector2()}, bounds:{value:new T.Vector2()}, scale:{value:new T.Vector2()},
        intensity:{value:1}, night:{value:0}
    };
    function effect(source){
        return new T.ShaderMaterial({
            uniforms, depthTest:false, depthWrite:false,
            vertexShader:'varying vec2 p; void main(){p=uv; gl_Position=vec4(position.xy,0.,1.);}',
            fragmentShader:`
                varying vec2 p;
                uniform sampler2D frame, depthMap, blur;
                uniform vec2 pixel, bounds, scale;
                uniform float intensity, night;
                `+source
        });
    }
    const prefilter=effect(`
        vec3 bright(vec2 at) {
            vec3 c=texture2D(frame,at).rgb;
            float v=dot(c,vec3(.29,.57,.14));
            return c*smoothstep(.57,.98,v);
        }
        void main(){
            vec2 r=pixel*1.35;
            vec3 a=bright(p)*.2;
            a+=(bright(p+r)+bright(p-r)+bright(p+vec2(-r.x,r.y))+bright(p+vec2(r.x,-r.y)))*.2;
            gl_FragColor=vec4(a,1.);
        }`);
    const combine=effect(`
        float meters(vec2 at){
            float d=texture2D(depthMap,at).r;
            return bounds.x*bounds.y/(bounds.y-d*(bounds.y-bounds.x));
        }
        vec3 eye(vec2 at){
            return vec3((2.*at-1.)*scale,-1.)*meters(at);
        }
        float contact(){
            vec3 origin=eye(p);
            vec3 dx=dFdx(origin),dy=dFdy(origin);
            vec3 tangent=cross(dx,dy);
            vec3 N=normalize(tangent);
            float pixelHeight=scale.y*pixel.y*2.*abs(origin.z);
            if(origin.z< -40. || abs(dx.z)+abs(dy.z)>pixelHeight*9.)return 1.;
            float spiral=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.283;
            vec2 dir=vec2(cos(spiral),sin(spiral));
            vec2 reach=pixel*clamp(.47/pixelHeight,4.,84.);
            float sum=0.;
            for(int k=0;k<12;k++){
                float s=(float(k)+.5)/12.;
                vec2 at=p+dir*(pixel*1.4+reach*s*s);
                vec3 delta=eye(at)-origin;
                float r=length(delta);
                float attenuation=1.-smoothstep(.085,.61,r);
                sum+=max(0.,dot(N,delta)/(r+.0001)-.119)*attenuation;
                dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
            }
            return 1.-min(.47,sum*.129)*(1.-smoothstep(8.,41.,abs(origin.z)));
        }
        void main(){
            vec3 c=texture2D(frame,p).rgb;
            float ao=contact();
            vec3 glow=texture2D(blur,p).rgb*2.;
            for(int i=0;i<8;i++){
                float angle=6.283185*float(i)/8.+.39;
                vec2 d=vec2(cos(angle),sin(angle))*pixel;
                glow+=texture2D(blur,p+d*5.).rgb;
                glow+=texture2D(blur,p+d*12.).rgb*.34;
            }
            glow*=.078616;
            vec3 x=c*ao;
            x=mix(x,x*x*(3.-2.*x),.18);
            x+=vec3(.006,.019,.033)*pow(1.-c.g,2.);
            x*=vec3(1.,.992,.997);
            x+=glow*(.237+.111*night)*(1.-x*.88);
            vec2 q=p*2.-1.;
            x*=1.006-dot(q,q)*.070;
            gl_FragColor=vec4(x,1.);
        }`);
    const rect=new T.Mesh(new T.PlaneGeometry(2,2),prefilter);
    screen.add(rect);
    // Scene shaders already output display-referred values. Match Three's standard
    // material output when rendering the cast into a linear intermediate framebuffer.
    const seen=new Set();
    scene.traverse(obj=>{
        const mat=obj.material;
        if(!mat||mat.isShaderMaterial||seen.has(mat))return;
        seen.add(mat);
        const before=mat.onBeforeCompile;
        mat.onBeforeCompile=function(shader,ctx){
            before.call(this,shader,ctx);
            shader.fragmentShader=shader.fragmentShader.replace('#include <encodings_fragment>',
                'gl_FragColor = LinearTosRGB(gl_FragColor);');
        };
        mat.needsUpdate=true;
    });
    let enabled=false;
    function resize(quality){
        enabled=gl2 && quality!=='low';
        if(!enabled)return;
        const {x:w,y:h}=renderer.getDrawingBufferSize(new T.Vector2());
        frame.samples=quality==='high'?4:2;
        frame.setSize(w,h);
        bloom.setSize(Math.ceil(w/4),Math.ceil(h/4));
        uniforms.pixel.value.set(1/w,1/h);
    }
    function draw(mode){
        if(!enabled)return renderer.render(scene,camera);
        const pr=camera.projectionMatrix.elements;
        uniforms.bounds.value.set(camera.near,camera.far);
        uniforms.scale.value.set(1/pr[0],1/pr[5]);
        uniforms.night.value=mode==='night'?1:0;
        renderer.setRenderTarget(frame);
        renderer.render(scene,camera);
        renderer.setRenderTarget(bloom);
        rect.material=prefilter;
        renderer.render(screen,flat);
        renderer.setRenderTarget(null);
        rect.material=combine;
        renderer.render(screen,flat);
    }
    return {resize,draw};
};
