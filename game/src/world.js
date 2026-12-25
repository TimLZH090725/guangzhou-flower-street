'use strict';
// The Blender set is static except for cloth, the canopy and the seasonal planting.
// Its irradiance field is sampled in world space by all four levels of detail.
window.createWorld = async function ({ THREE: T, scene, renderer, bytes }) {
    const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
    const meta = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + size)));
    let head = (size + 7) & ~3;
    const uniforms = {
        clock: { value: 0 }, sun: { value: 0 }, moon: { value: 0 },
        reflection: { value: 0 }, mirror: { value: null }, 
        mirrorMatrix: { value: new T.Matrix4() }
    };
    const textures = meta.images.map(async ([name, length]) => {
        const image = new Image();
        const printed = name === 'arcade' || name === 'market';
        const url = URL.createObjectURL(new Blob([bytes.subarray(head, head + length)],
            {type: printed ? 'image/webp' : 'image/jpeg'}));
        head = (head + length + 3) & ~3;
        image.src = url;
        try { await image.decode(); } finally { URL.revokeObjectURL(url); }
        const texture = new T.Texture(image);
        texture.flipY = printed;
        texture.anisotropy = printed ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : 1;
        if (name === 'field') {
            texture.minFilter = T.LinearFilter;
            texture.generateMipmaps = false;
        }
        texture.needsUpdate = true;
        uniforms[name] = { value: texture };
    });

    const vertex = `
        attribute vec4 pigment, surfaceData;
        varying vec4 color, props;
        varying vec3 pos, norm;
        varying vec2 texcoord;
        uniform float clock;
        void main(){
            mat4 placement = modelMatrix;
            #ifdef USE_INSTANCING
                placement = modelMatrix * instanceMatrix;
            #endif
            vec3 p = (placement * vec4(position,1.)).xyz;
            vec3 center = placement[3].xyz;
            float kind = surfaceData.z;
            float phase = clock*1.35 + dot(center.xz,vec2(.55,.41));
            if(kind==8.){
                float weight = clamp(.31 + center.y - p.y,0.,.86);
                p.x += weight*(.046*sin(phase)+.027*sin(.65*phase));
                p.z += weight*.022*sin(phase*1.09);
            } else if (kind==6. || kind==4.) {
                float wind = sin(dot(p.xz, vec2(.93,.68))+1.64*clock);
                p.xz += vec2(.012,.006)*wind*min(1.7,p.y*.46);
            }
            pos = p;
            color = pigment;
            props = surfaceData;
            texcoord = uv;
            norm = vec3(0.);
            if(surfaceData.x>0.){
                vec2 f = (surfaceData.xy - 128.) / 127.;
                vec3 n=vec3(f,1.-abs(f.x)-abs(f.y));
                if(n.z<0.) n.xy=(1.-abs(f.yx))*sign(f.xy+.000001);
                mat3 rot=mat3(placement);
                vec3 scale=vec3(dot(rot[0],rot[0]),dot(rot[1],rot[1]),dot(rot[2],rot[2]));
                norm=normalize(rot*(n/max(scale,vec3(1.e-17))));
            }
            gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`;
    const lightField = `
        uniform sampler2D field;
        vec2 groundUV(vec3 p){
            return clamp((p.xz+vec2(112.,116.))/224.,vec2(.002),vec2(.998));
        }
        vec3 layer(vec2 at,float k){
            vec2 tile=vec2(mod(k,4.),floor(k*.25));
            return texture2D(field,(tile+at)*.25).rgb;
        }
        vec3 lightAt(vec3 p){
            vec2 at=groundUV(p);
            float k=clamp(sqrt(max(p.y,0.))/.35,0.,14.99);
            vec3 sampleLight=mix(layer(at,floor(k)),layer(at,floor(k)+1.),fract(k));
            return vec3(1.-sampleLight.r,4.*sampleLight.gb*sampleLight.gb);
        }
    `;
    const common = `
        uniform float sun, moon, clock, reflection;
        uniform sampler2D surface, ground;
        vec3 horizon(vec3 dir){
            float alt = smoothstep(-.05,.80,dir.y);
            vec3 glow=mix(vec3(.77,.74,.71),vec3(.69,.78,.85),sun);
            vec3 air=mix(vec3(.29,.347,.445),vec3(.22,.49,.79),sun);
            glow=mix(glow,vec3(.19,.21,.32),moon);
            air=mix(air,vec3(.034,.064,.133),moon);
            return mix(glow,air,pow(alt,.57));
        }
        vec3 mist(vec3 c,vec3 direction,float d){
            float k=max(0.,d-7.);
            float a=1.-exp(-.0022*k-.000052*k*k);
            vec3 farColor=mix(horizon(direction),vec3(.47,.515,.59),.28*(1.-moon));
            float dusk=1.-sun-moon;
            vec3 street=mix(vec3(.195,.223,.275),farColor,smoothstep(.025,.41,direction.y));
            return mix(c,mix(farColor,street,dusk),a*(1.-.18*dusk));
        }
        ${lightField}
        vec3 lights(vec3 l,vec3 n){
            float a=clamp(l.x,0.,1.);
            vec3 base=mix(vec3(.23,.193,.164),vec3(.365,.43,.57),n.y*.5+.5);
            float dusk=1.-sun-moon;
            base*=mix(.45,1.05,a)*(1.+sun*.64-moon*.78);
            base*=mix(vec3(1.),vec3(.28,.396,.55),dusk);
            vec3 tungsten=vec3(l.y,.28*l.y+.68*l.z,l.z);
            float rim=clamp(.65+n.y*.34,0.,1.);
            vec3 key=vec3(1.,.817,.60)*max(0.,dot(n,normalize(vec3(.43,.88,-.54))));
            tungsten*=1.-dusk*(.59-.23*smoothstep(.48,1.69,l.y));
            key*=1.-.38*dusk;
            return base+tungsten*(.62+rim*.59)*(1.04-.62*sun-.26*moon)
                  +key*(.06+a*(.24+sun*.76-moon*.23));
        }
        vec3 film(vec3 x){
            x=max(x,0.);
            // Shoulder for illuminated paper, gentle lift on the unlit side.
            vec3 r=(x*(1.71*x+.14))/(x*(1.66*x+.73)+.173);
            vec3 display=pow(r,vec3(.47));
            float luma=dot(display,vec3(.25,.64,.11));
            float curve=.565+.60*smoothstep(.014,.514,luma)-.215*smoothstep(.53,.96,luma);
            vec3 dusk=mix(display,vec3(luma),.11+.16*smoothstep(.48,.89,luma))*curve;
            return clamp(mix(dusk,display,sun+moon),0.,1.);
        }
        vec3 detail(vec2 tile,vec2 at){
            return texture2D(surface,(tile+.006+.988*fract(at))*vec2(.25,.5)).rgb;
        }
    `;
    const fragment = common + `
        uniform sampler2D arcade, market;
        #ifdef GLAZING
            uniform sampler2D mirror;
            uniform mat4 mirrorMatrix;
        #endif
        varying vec3 pos, norm;
        varying vec2 texcoord;
        varying vec4 color,props;
        void main(){
            vec3 V=cameraPosition-pos;
            float d=length(V);
            V/=max(.001,d);
            vec3 flatN=normalize(cross(dFdx(pos),dFdy(pos)));
            vec3 N=dot(norm,norm)>.03?normalize(norm):flatN;
            if(dot(N,V)<0.) N=-N;
            float k=floor(props.z+.5);
            float rough=mod(floor(props.w+.5),16.)/15.;
            float metal=floor((props.w+.5)/16.)/15.;
            float emit=pow(2.55*color.a,2.);
            vec3 tint=color.rgb;
            if(k==11.)tint=texture2D(arcade,texcoord).rgb;
            if(k==12.)tint=texture2D(market,texcoord).rgb;
            vec3 albedo=tint*tint;
            if(d<34. && k>0. && k<8.){
                vec3 a=abs(N);
                vec2 st = a.y>.68 ? pos.xz : (a.x>a.z ? vec2(pos.z,-pos.y) : vec2(pos.x,-pos.y));
                float grain=1.;
                if(k==1.)grain=detail(vec2(0.,0.),st*.38).r*1.9;
                if(k==2.)grain=detail(vec2(1.,0.),st*vec2(.63,.37)).r*1.92;
                if(k==3.)grain=detail(vec2(2.,0.),st*.37).r*3.55;
                if(k==4.)grain=.96+.05*sin(590.*st.x)*sin(546.*st.y);
                if(k==5.)grain=detail(vec2(0.,0.),st*.5).r*.68+.65;
                if(k==6.)grain=.78+.38*abs(N.y);
                if(k==7.)grain=detail(vec2(1.,1.),st*.4).r*2.7;
                albedo*=mix(1.,clamp(grain,.39,1.58),(1.-smoothstep(7.,34.,d)));
            }
            float dusk=1.-sun-moon;
            vec3 l=lightAt(pos+N*.22);
            vec3 irradiance=lights(l,N);
            if(k==6.)irradiance+=.073*(1.-.7*moon-.67*dusk);
            float view=max(0.,dot(V,N));
            vec3 R=reflect(-V,N);
            float fresnel=pow(1.-view,4.);
            vec3 env=mix(vec3(.13,.092,.073),horizon(R)*.78+.12,smoothstep(-.6,.6,R.y));
            env*=(.29+.7*l.x+.22*l.y)*(1.-.49*dusk);
            vec3 spec=mix(vec3(.036),albedo,metal);
            vec3 diffuse=albedo*irradiance*(1.-metal*.65);
            // The stone below the two covers receives diffuse light from the LED rails.
            diffuse=mix(diffuse,.58*diffuse+albedo*vec3(.119,.097,.069),smoothstep(0.,.54,-pos.y));
            float sunDot=max(0.,dot(R,normalize(vec3(.43,.88,-.54))));
            float highlight=pow(sunDot,10.+128.*(1.-rough))*(.36+1.6*sun)*l.x;
            vec3 c=diffuse+(spec+fresnel*(.32-.21*metal))*(env*(1.11-rough*.83)+highlight);
            // The arcade tiles sit above the wet road and use a different material.
            if(pos.y<.24 && N.y>.62){
                float shade=texture2D(ground,groundUV(pos)).r;
                c*=mix(.29+.71*shade*shade,1.,smoothstep(.08,.24,pos.y));
            }
            // Coloured paper diffuses the bulb. The grazing rim sees more layers.
            float core = view*view*(1.-.46*abs(N.y));
            float glow = smoothstep(.22,.94,emit)*dusk;
            c+=albedo*emit*(1.81-.92*sun+.54*moon)*(1.+glow*(.83*core-.59));
            c+=glow*albedo.r*vec3(.24,.069,.061)*core;
            c+=emit*emit*albedo.r*vec3(.05,.037,.025);
            if(k==11. || k==12.) c+=albedo*(.11-.08*dusk);
            if(k==8.){
                c+=albedo*vec3(.31,.142,.065)*(1.-.59*sun);
                vec3 paper=c*vec3(.66,.5,.408)+dot(c,vec3(.025,.052,.019))*vec3(.92,.82,.73);
                c=mix(c,paper*.89,dusk);
            }
            float opacity=1.;
            #ifdef GLAZING
                vec3 display=film(mix(c,env,.4+fresnel*.43));
                opacity=clamp(.145+fresnel*.57,.14,.73);
                if(pos.y<.09 && N.y>.9){
                    vec3 reflected=horizon(R)*.37;
                    if(reflection>.5 && d<46.){
                        vec4 q=mirrorMatrix*vec4(pos.x,-pos.y,pos.z,1.);
                        vec2 uv=q.xy/q.w*.5+.5;
                        float fade=smoothstep(0.,.036,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
                        reflected=mix(reflected,texture2D(mirror,uv).rgb,fade*(1.-smoothstep(34.,46.,d)));
                    }
                    display=reflected*vec3(.79,.88,.98)+vec3(.05,.06,.073);
                    opacity=.103+.32*fresnel;
                }
            #else
                vec3 display=film(c);
            #endif
            gl_FragColor=vec4(mist(display,-V,d),opacity);
        }
    `;
    const wet = common + `
        uniform sampler2D mirror;
        uniform mat4 mirrorMatrix;
        varying vec3 pos;
        varying vec4 color;
        void main(){
            vec3 V=cameraPosition-pos;
            float d=length(V);
            V/=max(.001,d);
            vec2 p=pos.xz;
            vec3 map=texture2D(ground,groundUV(pos)).rgb;
            vec3 l=lightAt(pos);
            l.x=1.-map.g;
            vec3 light=lights(l,vec3(0.,1.,0.))*(1.-.24*map.b*sun);
            float texture1=detail(vec2(0.,1.),p*.218).r;
            float texture2=detail(vec2(0.,0.),p*.11+vec2(.64,.77)).g;
            float variation=sin(p.x*.89+p.y*.41)*cos(p.y*1.28-p.x*.18);
            float puddle=smoothstep(.47,.69,texture2+.115*variation+.28*(texture1-.46));
            vec3 tint=mix(color.rgb,vec3(dot(color.rgb,vec3(.32,.54,.14))),.54);
            float contact=.19+.81*map.r;
            vec3 c=tint*tint*(.42+.85*texture1)*light*vec3(.86,.92,1.)*(1.-.33*puddle);
            float gloss=.092+.23*puddle+.21*pow(1.-abs(V.y),4.);
            vec3 image=horizon(-V)*.38+vec3(.178,.102,.056)*l.y;
            if(reflection>.5 && d<54.){
                vec4 q=mirrorMatrix*vec4(pos,1.);
                vec2 uv=q.xy/q.w*.5+.5;
                vec2 delta=vec2(texture2-.51,texture1-.5)*vec2(.011,.072)*(.96-.72*puddle);
                vec2 spread=vec2(.0013,.013)*(.99-.72*puddle);
                vec2 projected=clamp(uv+delta,.008,.992);
                vec3 viewCol=texture2D(mirror,projected).rgb*.5;
                viewCol+=texture2D(mirror,projected+spread).rgb*.25;
                viewCol+=texture2D(mirror,projected-spread).rgb*.25;
                float trim=smoothstep(0.,.035,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
                image=mix(image,viewCol,trim*(1.-smoothstep(37.,54.,d)));
            }
            float dusk=1.-sun-moon;
            c*=mix(vec3(1.),vec3(2.6,2.21,1.67),dusk);
            gloss+=dusk*(.017+.128*puddle-.045*pow(1.-abs(V.y),4.));
            // Reduce coloured glints in rough areas and keep elongated lamp reflections.
            float gleam=dot(image,vec3(.27,.62,.11));
            image=mix(image,vec3(gleam),dusk*(.49-.2*puddle));
            vec3 outColor=mix(film(c),image,gloss);
            outColor+=max(image-.6,0.)*(.14+.27*puddle);
            outColor+=vec3(1.,.92,.83)*dusk*smoothstep(.45,.9,gleam)*(.14+.17*puddle);
            outColor*=sqrt(contact);
            gl_FragColor=vec4(mist(outColor,-V,d),1.);
        }
    `;
    const material = (frag,transparent=false) => new T.ShaderMaterial({
        uniforms, vertexShader: vertex, fragmentShader: frag,
        defines: transparent ? {GLAZING:1} : {},
        extensions: {derivatives:true}, side: T.DoubleSide,
        transparent, depthWrite:!transparent, fog:false
    });
    const lit=material(fragment), ground=material(wet), glass=material(fragment,true);
    const sky=new T.Mesh(new T.SphereGeometry(246,36,16),new T.ShaderMaterial({
        uniforms, side:T.BackSide, depthWrite:false, depthTest:true,
        vertexShader:`varying vec3 dir; void main(){dir=position;
            // Keep the sky behind the excavated ground and the far end of the street.
            gl_Position=(projectionMatrix*modelViewMatrix*vec4(position,1.)).xyww;}`,
        fragmentShader:common+`varying vec3 dir; void main(){
            vec3 D=normalize(dir);
            vec2 uv=D.xz/(abs(D.y)+.24);
            float w=detail(vec2(0.,0.),uv*.28+vec2(clock*.00036,0.)).r;
            vec3 c=horizon(D)+.18*(w-.51)*smoothstep(.0,.32,D.y)*(1.-moon*.77);
            c+=vec3(.034,.009,-.016)*pow(max(0.,dot(D,normalize(vec3(.15,.16,-1.)))),12.);
            c+=vec3(-.022,.025,.048)*(1.-moon)*smoothstep(.03,.46,D.y);
            gl_FragColor=vec4(c,1.);
        }`
    }));
    sky.renderOrder=900;
    sky.name='越秀 · 天色';
    sky.frustumCulled=false;
    scene.add(sky);
    const root=new T.Group();
    root.name='2027 · 北京路与西湖路';
    scene.add(root);
    const ranges={
        lettering:[14,21,35,77], floor:[8,14,32,89], base:[1,1,1,250], gate:[10,24,55,142],
        city:[9,19,40,124], hero:[8,18,42,110],
        // Keep window openings on the distant blocks along the long market sightline.
        skyline:[5,16,132,180],
        shops:[7,15,32,86], stall:[3.8,8,18,57], lamp:[6.5,12,24,79],
        leaves:[7,13,28,92], firefly:[5,10,19,46], trunk:[6,14,29,92],
        border:[3.4,8,16,41], peach:[6,12,25,74]
    };
    // At high detail, the paired archways frame a long view of the other end
    // of Xihu Road. Keep tall shopfronts and canopies, leaving their small
    // fittings to the usual, shorter visibility ranges.
    const avenue={shops:154,leaves:122,trunk:122,lamp:142,peach:91,stall:95,floor:112};
    function alongStreet(family,box){
        const edge=Math.max(box.min.x,-box.max.x);
        const height=box.max.y-box.min.y;
        if (edge>=9) return 0;
        if (family==='shops' && height<=(edge<6?2:5)) return 0;
        if (family==='stall' && (edge>=2 || box.max.y<=2.3)) return 0;
        return avenue[family]||0;
    }
    function read(Type, count, channels, diff=false) {
        const stride=Type.BYTES_PER_ELEMENT*channels;
        const array=new Type(count*channels);
        const dst=new Uint8Array(array.buffer);
        for(let i=0;i<stride;i++) {
            for(let j=i;j<dst.length;j+=stride)dst[j]=bytes[head++];
        }
        if(diff)for(let i=channels; i<array.length; i++)array[i]+=array[i-channels];
        return array;
    }
    function batch([family,transparent,n,repeats,sizes,unit,extent,textured]){
        const position=new T.BufferAttribute(read(Int16Array,n,3,true),3);
        const tint=new T.BufferAttribute(read(Uint8Array,n,4),4,true);
        const params=new T.BufferAttribute(read(Uint8Array,n,4),4);
        const uv=textured?new T.BufferAttribute(read(Uint16Array,n,2),2,true):null;
        const floor=family==='floor'||family==='base';
        const paint=floor ? ground : transparent ? glass : lit;
        const models=[],levels=[],instances=[],geometries=[];
        const IndexType=n>65535?Uint32Array:Uint16Array;
        const localBounds=new T.Vector3().fromArray(extent);
        for (const count of sizes) {
            if(!count){levels.push(models.length-1);continue;}
            const geo=new T.BufferGeometry();
            geo.setAttribute('position',position);
            geo.setAttribute('pigment',tint);
            geo.setAttribute('surfaceData',params);
            if(uv)geo.setAttribute('uv',uv);
            geo.setIndex(new T.BufferAttribute(read(IndexType,count,1,true),1));
            geo.boundingSphere=new T.Sphere(new T.Vector3(),localBounds.length()/unit);
            const mesh=repeats>1 ? new T.InstancedMesh(geo,paint,repeats):new T.Mesh(geo,paint);
            if(mesh.isInstancedMesh)mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
            mesh.name=family+' · '+models.length;
            mesh.frustumCulled=false;
            mesh.matrixAutoUpdate=false;
            mesh.visible=false;
            levels.push(models.length);
            models.push(mesh);
            geometries.push(geo);
        }
        head=(head+3)&~3;
        for(let j=0;j<repeats;j++){
            const mat=new T.Matrix4().set(...new Float32Array(bytes.buffer,bytes.byteOffset+head,12),0,0,0,1);
            head+=48;
            const volume=new T.Box3(localBounds.clone().negate(),localBounds.clone()).applyMatrix4(mat);
            const bounds=volume.getBoundingSphere(new T.Sphere());
            bounds.radius+=.1;
            mat.scale(new T.Vector3(unit,unit,unit));
            instances.push({mat,volume,bounds,lod:-1,far:alongStreet(family,volume)});
            if(repeats===1)for(const model of models)model.matrix.copy(mat);
        }
        if(repeats>1)root.add(...models);
        else root.add(models[0]);
        return {family,levels,models,geometries,instances,floor,limits:ranges[family]};
    }
    const cells=meta.items.map(batch);
    // The small service trolley clears the seated diner's elbow. Dimensions in
    // millimetres keep the stone top at .960 m and the castors on the arcade tiles.
    function teaTrolley(){
        const points=[],pigment=[],surface=[],indices=[];
        const wood=[0x77412e,2,8],rail=[0x4d281e,2,9],trim=[0xc08d4e,0,149];
        const china=[0xe8dfcc,5,4],blue=[0x284364,5,4],cane=[0xcd8d4e,2,9];
        function part(geo,x,y,z,[color,kind,finish]){
            const offset=points.length/3;
            points.push(...geo.translate(x,y,z).attributes.position.array);
            for(const i of geo.index.array)indices.push(offset+i);
            for(let i=0;i<geo.attributes.position.count;i++){
                pigment.push(color>>16,(color>>8)&255,color&255,0);
                surface.push(0,0,kind,finish);
            }
        }
        const box=(x,y,z,w,h,d,material)=>part(new T.BoxGeometry(w,h,d),x,y,z,material);
        const round=(x,y,z,a,b,h,material,open=false)=>part(new T.CylinderGeometry(a,b,h,16,1,open),x,y,z,material);
        for(const side of [-1,1]){
            const x=side*169;
            for(const z of [-92,92]){
                const wheel=(r,w,c)=>part(new T.CylinderGeometry(r,r,w,16).rotateZ(Math.PI/2),x,55,z,c);
                wheel(35.875,21,[0x221d1b,0,13]);
                wheel(19,23,trim);
                box(x,76,z,29,46,10,rail);
                round(x,115,z,10,10,34,trim,true);
                box(x,540,z,28,778,28,wood);
                for(const y of [185,862])box(x,y,z,30,12,30,trim);
            }
            box(0,424,side*92,338,26,17,rail);
            for(const y of [435,830])box(x,y,0,18,26,184,rail);
            for(const z of [-43,0,43])box(x,632,z,12,376,12,wood);
        }
        for(const y of [151,925]){
            box(0,y,0,386,38,266,wood);
            box(0,y-7,0,390,5,270,trim);
        }
        box(0,952,0,380,16,260,[0xe8ddc9,1,6]);
        for(let i=0;i<2;i++){
            const y=195+50*i;
            round(61,y,8,87,87,50,cane,true);
            for(const h of [-19,18])round(61,y+h,8,89,89,5,wood);
        }
        round(61,277,8,86,88,14,cane);
        box(61,290,8,41,12,11,rail);
        for(const z of [-50,44])for(let i=0;i<4;i++){
            const y=192+18*i;
            round(-89,y,z,24,39,44,china,i<3);
            round(-89,y-17,z,39,40,3,blue);
        }
        const geo=new T.BufferGeometry();
        geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
        geo.setAttribute('pigment',new T.Uint8BufferAttribute(pigment,4,true));
        geo.setAttribute('surfaceData',new T.Uint8BufferAttribute(surface,4));
        geo.setIndex(indices);
        const mesh=new T.Mesh(geo,lit);
        mesh.name='莲香楼 · 茶车';
        mesh.position.set(26.755,0,88.275);
        mesh.scale.setScalar(.001);
        root.add(mesh);
        const volume=new T.Box3().setFromObject(mesh);
        return {models:[mesh],geometries:[geo],levels:[0],limits:ranges.border,
            instances:[{volume,bounds:volume.getBoundingSphere(new T.Sphere()),lod:-1}]};
    }
    cells.push(teaTrolley());
    if(bytes.length!==head)throw Error('模型分块长度不匹配 '+head+' / '+bytes.length);
    bytes=null;
    await Promise.all(textures);
    const planes=new T.Frustum(), vp=new T.Matrix4();
    const mirrorCamera=new T.PerspectiveCamera(), direction=new T.Vector3();
    const roadPlane=new T.Plane(), clip=new T.Vector4(), farCorner=new T.Vector4();
    function clipReflection(cam){
        // Move the near plane to street level. The underside of the historic
        // road must not occlude buildings seen in the glass and wet stone.
        cam.updateMatrixWorld();
        roadPlane.setComponents(0,1,0,-.068).applyMatrix4(cam.matrixWorldInverse);
        const n=roadPlane.normal;
        clip.set(n.x,n.y,n.z,roadPlane.constant);
        farCorner.set(Math.sign(clip.x),Math.sign(clip.y),1,1).applyMatrix4(cam.projectionMatrixInverse);
        const extent=clip.dot(farCorner);
        if(extent<.001)return;
        clip.multiplyScalar(2/extent);
        const p=cam.projectionMatrix.elements;
        p[2]=clip.x;p[6]=clip.y;p[10]=clip.z+1;p[14]=clip.w;
        cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    }
    const reflectionBuffer=new T.WebGLRenderTarget(496,284,{depthBuffer:true});
    const skyLight=new T.HemisphereLight(0xfffdfa,0xc0ad9c,1.35);
    const keyLight=new T.DirectionalLight(0xffe6c6,1.55);
    keyLight.position.set(.47,.89,.53);
    scene.add(skyLight,keyLight);
    let quality='medium', mode='dusk', mirrorActive=false;
    const counts={draws:0,triangles:0,visible:0};
    function select(cam,mirror=false){
        cam.updateMatrixWorld();
        planes.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
        const point=cam.position;
        sky.position.copy(point);
        const ratio=(quality==='low'?.45:quality==='medium'?.76:1.22)
            *Math.max(.83,Math.min(1.7,62/cam.fov))*(mirror?.41:1);
        const reach=(quality==='low'?.73:1)*(mirror?(quality==='high'?.52:.41):1);
        const pixelLimit=(mirror?.021:quality==='low'?.010:quality==='medium'?.0054:.0031);
        counts.draws=counts.triangles=counts.visible=0;
        const extended=quality==='high'&&!mirror;
        for(const cell of cells){
            const {models,instances,levels,limits,floor}=cell;
            const cutoff=extended && cell.family==='lamp' ? .0013 : pixelLimit;
            const instanced=instances.length>1;
            if(instanced){
                for(const model of models){
                    model.visible=false;
                    model.count=0;
                }
            }else models[0].visible=false;
            if(mirror && (floor||cell.family==='firefly'))continue;
            for(const inst of instances){
                const {bounds,volume,mat}=inst;
                if(!planes.intersectsSphere(bounds)||!planes.intersectsBox(volume))continue;
                const d=volume.distanceToPoint(point);
                if(d*cutoff>bounds.radius)continue;
                if(d>limits[3]*reach && !(extended && d<=inst.far))continue;
                if(mirror&&d>17&&cell.family==='lettering'&&quality!=='high')continue;
                let tier=0;
                while(tier<3 && d>limits[tier]*ratio)tier++;
                if(mirror)tier=quality==='high'&&d<10?Math.max(tier,2):3;
                else if(inst.lod>=0 && Math.abs(inst.lod-tier)===1){
                    const threshold=limits[Math.min(inst.lod,tier)]*ratio;
                    if(Math.abs(d-threshold)<.09*threshold)tier=inst.lod;
                }
                if(!mirror)inst.lod=tier;
                const id=levels[Math.min(levels.length-1,tier)];
                const model=models[id];
                counts.visible++;
                counts.triangles+=cell.geometries[id].index.count/3;
                if(instanced){
                    model.setMatrixAt(model.count++,mat);
                    model.visible=true;
                }else{
                    models[0].geometry=cell.geometries[id];
                    models[0].visible=true;
                    counts.draws++;
                }
            }
            if(instanced)for(const m of models){
                if(m.count){m.instanceMatrix.needsUpdate=true;counts.draws++;}
            }
        }
    }
    function setQuality(q){
        quality=q;
        reflectionBuffer.setSize(q==='high'?688:388,q==='high'?402:218);
        mirrorActive=false;
    }
    function setMode(slot){
        mode=slot;
        const noon=slot==='day',night=slot==='night';
        uniforms.sun.value=noon?1:0;
        uniforms.moon.value=night?1:0;
        skyLight.color.set(night?0xc0ceff:noon?0xf9fcff:0xfff8ef);
        skyLight.intensity=noon?1.83:night?.99:1.42;
        keyLight.intensity=noon?1.94:night?1.13:1.53;
        scene.fog=new T.FogExp2(night?0x292f44:noon?0xc5d5e0:0x273849,.013);
        mirrorActive=false;
    }
    function update(camera,time){
        uniforms.clock.value=time;
        camera.updateMatrixWorld();
        if(quality!=='low' && camera.position.y>.22 && camera.position.y<18){
            const ref=mirrorCamera;
            ref.position.copy(camera.position);
            ref.position.y*=-1;
            camera.getWorldDirection(direction);
            direction.y*=-1;
            ref.lookAt(direction.add(ref.position));
            ref.near=camera.near;
            ref.far=camera.far;
            ref.fov=camera.fov;
            ref.aspect=camera.aspect;
            ref.updateProjectionMatrix();
            clipReflection(ref);
            select(ref,true);
            uniforms.mirrorMatrix.value.copy(vp);
            uniforms.mirror.value=null;
            uniforms.reflection.value=0;
            const prior=renderer.getRenderTarget();
            renderer.setRenderTarget(reflectionBuffer);
            renderer.render(scene,ref);
            renderer.setRenderTarget(prior);
            mirrorActive=true;
        }else mirrorActive=false;
        uniforms.mirror.value=mirrorActive?reflectionBuffer.texture:null;
        uniforms.reflection.value=mirrorActive?1:0;
        select(camera,false);
    }
    setMode('dusk');
    setQuality('medium');
    const lighting={source:lightField,field:uniforms.field,sun:uniforms.sun,moon:uniforms.moon};
    return {root,counts,setMode,setQuality,update,skyLight,keyLight,lighting};
};
