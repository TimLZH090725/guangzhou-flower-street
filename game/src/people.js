// All figures share one palette of current joint transforms. One draw per visible wardrobe and level.
window.createPeople = async function ({ THREE: T, scene, bytes, nav, lighting, counters:servicePoints, quality = 'medium' }) {
    const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
    const spec = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + size)));
    const payload = bytes.subarray(4 + size);
    function data([start, length], Type = Uint8Array) {
        const offset = payload.byteOffset + start;
        if (offset % Type.BYTES_PER_ELEMENT) return new Type(payload.slice(start, start + length).buffer);
        return new Type(payload.buffer, offset, length / Type.BYTES_PER_ELEMENT);
    }
    const sheet = new Image();
    sheet.src = URL.createObjectURL(new Blob([data(spec.sheet)], {type:'image/webp'}));
    try { await sheet.decode(); } finally { URL.revokeObjectURL(sheet.src); }
    const map = new T.Texture(sheet);
    map.flipY = false;
    map.encoding = T.sRGBEncoding;
    map.anisotropy = 4;
    map.needsUpdate = true;

    const tau = Math.PI * 2;
    const clamp = a => Math.min(1, Math.max(0, a));
    const smooth = t => clamp(t) ** 2 * (3 - 2 * clamp(t));
    const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
    let seed = 270206;
    const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
    const pick = list => list[Math.floor(random() * list.length)];
    const player = new T.Group(), crowd = new T.Group();
    player.name = '行花街 · 红棉';
    player.userData.steps = 0;
    crowd.name = '西湖花市 · 街坊';
    scene.add(player, crowd);

    // 38 affine matrices x 3 RGBA texels. An entire person fits one aligned row.
    const rows = 128, rowSize = 512;
    const poses = new Float32Array(rows * rowSize);
    const palette = new T.DataTexture(poses, rowSize / 4, rows, T.RGBAFormat, T.FloatType);
    // Only the coat occupies the top-left quarter. Its alpha stores the
    // woven area, leaving the blouse and embroidered trim in their own dyes.
    const coat = new T.Vector3(-1,0,0);
    const dyes = {
        red: [-1,0,0], jade: [.022,.358,.249],
        plum: [.508,.040,.258], ivory: [1.055,.851,.578]
    };
    const material = new T.MeshLambertMaterial({
        map, vertexColors: true, alphaTest: .29, side: T.DoubleSide
    });
    material.customProgramCacheKey = () => 'yuexiu-cast-v2';
    material.onBeforeCompile = shader => {
        shader.uniforms.coat = { value: coat };
        shader.uniforms.castPalette = { value: palette };
        shader.uniforms.field=lighting.field;
        shader.uniforms.sun=lighting.sun;
        shader.uniforms.moon=lighting.moon;
        shader.vertexShader = `
            ${lighting.source}
            uniform float sun, moon;
            uniform highp sampler2D castPalette;
            attribute vec4 joints;
            attribute vec4 weights;
            attribute vec4 outfit;
            attribute float cloth;
            attribute float plait;
            varying float coverage;
            mat4 joint(float id) {
                vec2 uv = vec2((3.0 * id + .5) / 128., (outfit.w + .5) / 128.);
                vec4 a = texture2D(castPalette, uv);
                vec4 b = texture2D(castPalette, uv + vec2(1. / 128., 0.));
                vec4 c = texture2D(castPalette, uv + vec2(2. / 128., 0.));
                return mat4(vec4(a.xyz, a.w), vec4(b.xyz, b.w), vec4(c.xyz, c.w), vec4(0., 0., 0., 1.));
            }
            ` + shader.vertexShader
            .replace('#include <color_vertex>', `
                vec3 effects = texture2D(castPalette, vec2(127.5/128., (outfit.w+.5)/128.)).xyz;
                coverage = joints.x >= 36. ? effects.z : effects.y;
                // A first-person order keeps the same skin and bowl, hiding the head at the eye.
                if (coverage<0.) coverage=joints.x>=16. && joints.x<30. ? 1. : -1.;
                vColor = color * color * 3.0 * mix(vec3(1.), outfit.rgb, cloth);
                mat4 skin = joint(joints.x) * weights.x;
                if (weights.y > .0) skin += joint(joints.y) * weights.y;
                if (weights.z > .0) skin += joint(joints.z) * weights.z;
                if (weights.w > .0) skin += joint(joints.w) * weights.w;
            `)
            .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal * mat3(skin);')
            .replace('#include <begin_vertex>', `
                vec3 p = position;
                if (plait > .0) p.x -= plait * effects.x;
                vec3 transformed = (vec4(p,1.) * skin).xyz;
                // Sample after skinning so the cup and both hands share the shop light.
                mat4 location = modelMatrix * instanceMatrix;
                vec3 point = (location * vec4(transformed,1.)).xyz;
                vec3 facing = normalize(mat3(location) * objectNormal);
                vec3 light = lightAt(point + .16 * facing);
                vec3 warm = vec3(light.y, .28*light.y + .68*light.z, light.z);
                vec3 sky = vec3(.211,.246,.30) + vec3(.26,.34,.46)*light.x;
                vec3 local = sky + min(warm,vec3(1.2))*(.53+.23*facing.y);
                vColor *= mix(local,vec3(.83+.26*light.x),sun) + .16*moon;
            `);
        // Ordered screen-door coverage preserves depth and avoids sorting every sleeve.
        shader.fragmentShader = 'varying float coverage; uniform vec3 coat;\n' + shader.fragmentShader
            .replace('#include <map_fragment>', `
                #include <map_fragment>
                if (coat.r >= 0. && vUv.x < .5 && vUv.y < .5) {
                    float fabric = clamp(2. * diffuseColor.a - 1., 0., 1.);
                    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.r * coat, fabric);
                    diffuseColor.a = 1.;
                }
            `)
            .replace('#include <alphatest_fragment>', `
                #include <alphatest_fragment>
                if (coverage < 1.) {
                    vec2 pixel = floor(gl_FragCoord.xy);
                    if (coverage < fract(52.982 * fract(dot(pixel, vec2(.06711, .005837))))) discard;
                }
            `);
    };

    const batches = [];
    function batch(parts, name, main = false) {
        const [coords,uv,normal,color,cloth,plait,bones,weights,index] = parts;
        const shape = new T.BufferGeometry();
        const positions = Float32Array.from(data(coords, Int16Array), x => x / 15000);
        shape.setAttribute('position', new T.BufferAttribute(positions, 3));
        shape.setAttribute('uv', new T.BufferAttribute(data(uv, Uint16Array), 2, true));
        shape.setAttribute('normal', new T.BufferAttribute(data(normal, Int8Array), 3, true));
        shape.setAttribute('color', new T.BufferAttribute(data(color), 3, true));
        shape.setAttribute('cloth', new T.BufferAttribute(data(cloth), 1, true));
        shape.setAttribute('plait', new T.BufferAttribute(data(plait), 1, true));
        shape.setAttribute('joints', new T.BufferAttribute(data(bones), 4));
        shape.setAttribute('weights', new T.BufferAttribute(data(weights), 4, true));
        shape.setIndex(new T.BufferAttribute(data(index, Uint16Array), 1));
        const limit = main ? 1 : rows;
        const tint = new T.InstancedBufferAttribute(new Float32Array(limit*4),4);
        shape.setAttribute('outfit', tint.setUsage(T.DynamicDrawUsage));
        const mesh = new T.InstancedMesh(shape, material, limit);
        mesh.name = name;
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        (main ? player : crowd).add(mesh);
        batches.push(mesh);
        return mesh;
    }
    const models = {};
    const props = {};
    const w = spec.bones.length;
    const slots = 6 + 4*(w+1);
    const base = new Float32Array(slots), aux = new Float32Array(slots);
    const rest = s => s.map(x => new T.Vector3(...x));
    const footProbes = spec.rigs[401].soles.map(rest);
    for (const [key, rig] of Object.entries(spec.rigs)) {
        const clips = {};
        for (const [action, span] of Object.entries(rig.clips)) {
            const p = data(span, Int16Array);
            const values = Float32Array.from(p, (x,i) => x / (i % slots < 6 ? 15000 : 32767));
            clips[action] = { values, frames: values.length / slots };
        }
        const binding = data(rig.bind, Int16Array);
        const points = Array.from({length:w}, (_,j) => new T.Vector3().fromArray(binding,3*j).multiplyScalar(1/15000));
        const offsets = points.map((p,j) => j ? p.clone().sub(points[spec.parents[j]]) : p.clone());
        models[key] = {
            stride: rig.stride, runStride: rig.runStride, clips, points, offsets,
            bodies: rig.mesh.map((v,i) => batch(v, '商街 · '+key+' · '+i, key==='401'))
        };
    }
    for (const [key, items] of Object.entries(spec.props)) props[key] = batch(items, '手持 · '+key);
    const identity = new T.Matrix4(), placement = new T.Matrix4();
    const tmpP = new T.Vector3(), tmpQ = new T.Quaternion(), deltaQ = new T.Quaternion();
    const spinAxis = new T.Vector3(0,0,1);
    const bones = Object.fromEntries(spec.bones.map((name,i) => [name,i]));
    const joints = Array.from({length:w+2}, () => new T.Vector3());
    const rotation = Array.from({length:w+2}, () => new T.Quaternion());
    const skin = new T.Matrix4();
    const zero = new T.Vector3();
    function writeJoint(j, index, bind) {
        tmpP.copy(bind).applyQuaternion(rotation[j]).negate().add(joints[j]);
        skin.makeRotationFromQuaternion(rotation[j]).setPosition(tmpP);
        const m = skin.elements;
        for (let k=0; k<3; ++k) {
            poses[index++] = m[k]; poses[index++] = m[k+4];
            poses[index++] = m[k+8]; poses[index++] = m[k+12];
        }
    }
    // Slot 37 carries the tea surface. Cancel the ceramic's slope and
    // shift its edge slightly up the tapered inside wall as the bowl tips.
    function levelTea(first) {
        const m=skin.elements;
        const dx=-m[1]/m[5], dz=-m[9]/m[5];
        let n=first+(w+1)*12;
        for (let j=0;j<3;j++) {
            const x=m[j]+dx*m[4+j], z=m[8+j]+dz*m[4+j];
            poses[n++]=x;
            poses[n++]=m[4+j];
            poses[n++]=z;
            poses[n++]=m[12+j]+.006*(dx*x+dz*z);
        }
    }
    function sample(clip, phase, target) {
        const t = (phase-Math.floor(phase))*clip.frames;
        const i = Math.floor(t), f = t-i;
        const a = i*slots, b = ((i+1)%clip.frames)*slots, p = clip.values;
        for (let k=0; k<6; ++k) target[k] = p[a+k]*(1-f)+p[b+k]*f;
        for (let k=6; k<slots; k+=4) {
            const x = a+k, y = b+k;
            const t = p[x]*p[y]+p[x+1]*p[y+1]+p[x+2]*p[y+2]+p[x+3]*p[y+3] < 0 ? -f : f;
            for (let m=0; m<4; ++m) target[k+m] = p[x+m]*(1-f)+p[y+m]*t;
        }
    }
    function mix(start, end, weight) {
        for (let k=6+4*start; k<6+4*end; k+=4) {
            const f = base[k]*aux[k]+base[k+1]*aux[k+1]+base[k+2]*aux[k+2]+base[k+3]*aux[k+3] < 0 ? -weight : weight;
            for (let m=k; m<k+4; ++m) base[m] = base[m]*(1-weight) + aux[m]*f;
        }
    }
    function place(mesh, matrix, tint, row) {
        const i = mesh.count++;
        mesh.setMatrixAt(i,matrix);
        mesh.geometry.attributes.outfit.setXYZW(i,tint.r,tint.g,tint.b,row);
    }
    const hero = models[401];
    const gaits = [hero.clips.walk,...Array.from({length:7},(_,i)=>hero.clips['pace'+(i+1)]),hero.clips.run];
    // A small analogue-stick input shortens each step. Preserve the clearance
    // of the swinging shoe while the other one supports the player's weight.
    const shortPose=new Float32Array(slots);
    const shortAxis=new T.Vector3(), pole=new T.Vector3(), from=new T.Vector3(), to=new T.Vector3();
    const knee=new T.Vector3(), ankle=new T.Vector3(), foot=new T.Vector3();
    function shortStep(side, amount) {
        const j=side ? bones['Foot.R'] : bones['Foot.L'];
        const rig=hero, origin=joints[j-2], joint=joints[j-1];
        tmpQ.fromArray(shortPose,6).normalize();
        foot.fromArray(shortPose).add(rig.points[0]);
        for(let i=j-2;i<=j;i++) {
            foot.add(tmpP.copy(rig.offsets[i]).applyQuaternion(tmpQ));
            tmpQ.multiply(deltaQ.fromArray(shortPose,6+i*4)).normalize();
        }
        let source=2, projected=2;
        for (const point of footProbes[side]) {
            source=Math.min(source,tmpP.copy(point).sub(rig.points[j]).applyQuaternion(tmpQ).y);
            projected=Math.min(projected,tmpP.copy(point).sub(rig.points[j]).applyQuaternion(rotation[j]).y);
        }
        ankle.copy(joints[j]);
        ankle.y=.0007-projected+Math.max(0,foot.y+source-.0007)*Math.sqrt(amount);
        const first=rig.offsets[j-1].length(), second=rig.offsets[j].length();
        const length=shortAxis.subVectors(ankle,origin).length();
        shortAxis.normalize();
        const d=Math.min(length,first+second-.0001);
        const along=(first*first-second*second+d*d)/(2*d);
        pole.subVectors(joint,origin);
        pole.addScaledVector(shortAxis,-pole.dot(shortAxis)).normalize();
        knee.copy(origin).addScaledVector(shortAxis,along).addScaledVector(pole,Math.sqrt(Math.max(0,first*first-along*along)));
        ankle.copy(origin).addScaledVector(shortAxis,d);
        rotation[j-2].premultiply(tmpQ.setFromUnitVectors(from.subVectors(joint,origin).normalize(),to.subVectors(knee,origin).normalize()));
        rotation[j-1].premultiply(tmpQ.setFromUnitVectors(from.subVectors(joints[j],joint).normalize(),to.subVectors(ankle,knee).normalize()));
        joint.copy(knee);
        joints[j].copy(ankle);
    }

    // The prop follows the carrying pelvis in the animated root frame. Its
    // translation stays locked to both palms during walk/run crossfades.
    function pose(person, row, time, lod, action, blend, phase, item, itemAlpha=1) {
        const rig = person.rig, moving = person.moving;
        const body = rig.bodies[lod];
        const idle = time*person.tempo+person.offset;
        sample(rig.clips[person.idle], idle, base);
        if (moving>0) {
            const r=person.run*8, i=Math.floor(r);
            const upper=(r-i)*moving;
            const lower=(moving-upper)/(1-upper);
            sample(i ? gaits[i] : rig.clips.walk, person.cycle, aux);
            mix(0,w,lower);
            for (let j=0;j<3;j++) base[j] += lower*(aux[j]-base[j]);
            if (upper>0) {
                sample(gaits[i+1],person.cycle,aux);
                mix(0,w,upper);
                for (let j=0;j<3;j++) base[j] += upper*(aux[j]-base[j]);
            }
        }
        const withProp = item && props[item] && itemAlpha>0 && blend>(action==='drink' ? .88 : .37);
        if (action && blend>0) {
            sample(rig.clips[action],phase,aux);
            // Reach the authored grip before the porcelain appears. Release after it fades.
            const grip=action==='drink' ? smooth(phase*3/.29)*smooth((1-phase)*3/.29) : blend;
            mix(1,item==='windmill'||item==='bag' ? bones['Arm.R'] : bones['Thigh.L'],grip);
            if (action==='serve') {
                // Hold the authored pelvis and stance fixed while the bowl touches stone.
                const planted=blend*(1-smooth(moving*1.85));
                mix(0,1,planted);
                mix(bones['Thigh.L'],w,planted);
                for (let j=0;j<3;j++) base[j]+=planted*(aux[j]-base[j]);
            }
            if (withProp) {
                deltaQ.fromArray(aux,6).normalize().invert().premultiply(tmpQ.fromArray(base,6).normalize());
                joints[w].fromArray(aux,3).sub(rig.points[0]).sub(tmpP.fromArray(aux))
                    .applyQuaternion(deltaQ).add(rig.points[0]).add(tmpP.fromArray(base));
                rotation[w].fromArray(aux,6+w*4).premultiply(deltaQ).normalize();
            }
        }
        const first = row * rowSize;
        const blink = Math.max(0,1-Math.abs(((time+person.offset*8)%person.blink)-.10)/.096);
        for (let j=0; j<w; ++j) {
            const q=rotation[j], p=joints[j], parent=spec.parents[j];
            q.fromArray(base,6+4*j).normalize();
            if (!row && !withProp && action!=='serve' && j===bones.Chest) q.multiply(tmpQ.setFromAxisAngle(spinAxis,-person.turn*.113));
            if (j===bones.Head) q.multiply(tmpQ.setFromAxisAngle(T.Object3D.DEFAULT_UP, item==='cup'||action==='serve' ? .07*person.glance : person.glance));
            if (blink>0 && (j===bones['Lid.L'] || j===bones['Lid.R'])) {
                q.x = -.285*blink;
                q.normalize();
            }
            if (!j) p.fromArray(base).add(rig.points[0]);
            else {
                p.copy(rig.offsets[j]).applyQuaternion(rotation[parent]).add(joints[parent]);
                q.premultiply(rotation[parent]);
            }
        }
        // Keep the lowest supporting shoe at the pavement while blending into rest.
        if (!row) {
            if (moving>.0001 && moving<.99999 && person.run<.0001) {
                sample(rig.clips.walk, person.cycle, shortPose);
                shortStep(0,moving);
                shortStep(1,moving);
            }
            let low=2;
            for (let side=0;side<2;++side) {
                const j=side ? bones['Foot.R'] : bones['Foot.L'];
                for (const point of footProbes[side]) {
                    const y=tmpP.copy(point).sub(rig.points[j]).applyQuaternion(rotation[j]).y + joints[j].y;
                    if (y<low) low=y;
                }
            }
            const correction=(.0007-low)*(low<.0007 ? 1 : 1-smooth(person.run*3.1));
            for (const p of joints) p.y+=correction;
        }
        for (let j=0;j<w;++j) writeJoint(j,first+j*12,rig.points[j]);
        poses[first+509]=person.alpha;
        poses[first+510]=action==='drink' ? smooth((blend-.88)/.12) : person.alpha*itemAlpha;
        poses[first+508]=(moving*(.72*Math.sin(tau*person.cycle-.94)+.21*Math.sin(tau*person.cycle*2-.33))
            +.087*Math.sin(time*1.8)+person.turn)*.034;
        if (!row) placement.copy(player.matrixWorld);
        else placement.makeRotationY(person.yaw).scale(tmpP.setScalar(person.scale)).setPosition(person.x,person.y,person.z);
        place(body,row ? placement : identity,person.color,row);
        if (withProp) {
            writeJoint(w,first+w*12,zero);
            if (item==='cup') levelTea(first);
            if (item==='windmill') {
                joints[w+1].set(0,.305,-.023).applyQuaternion(rotation[w]).add(joints[w]);
                rotation[w+1].setFromAxisAngle(spinAxis,person.spin).premultiply(rotation[w]);
                writeJoint(w+1,first+(w+1)*12,zero);
            }
            place(props[item],placement,person.color,row);
            if (!row && item==='citrus' && person.ribbon) place(props.ribbon,placement,person.color,row);
        }
        contacts(person,row,lod);
    }

    const disc = document.createElement('canvas');
    disc.width = disc.height = 96;
    const ctx = disc.getContext('2d');
    const blur = ctx.createRadialGradient(48,48,0,48,48,48);
    blur.addColorStop(0,'rgba(6,6,12,.66)');
    blur.addColorStop(.45,'rgba(6,6,12,.40)');
    blur.addColorStop(1,'rgba(6,6,12,0)');
    ctx.fillStyle = blur;
    ctx.fillRect(0,0,96,96);
    const shadow = new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),
        new T.MeshBasicMaterial({map:new T.CanvasTexture(disc), transparent:true, depthWrite:false,
            opacity:.67, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2}),rows*3);
    shadow.name='石板 · 足影';
    shadow.frustumCulled=false;
    shadow.instanceMatrix.setUsage(T.DynamicDrawUsage);
    crowd.add(shadow);
    const shadowMatrix = new T.Matrix4();
    function footprint(x,z,width,length,y) {
        shadowMatrix.makeScale(width,1,length);
        shadowMatrix.setPosition(x,y,z).premultiply(placement);
        shadow.setMatrixAt(shadow.count++,shadowMatrix);
    }
    function contacts(person,row,lod) {
        if (person.idle==='sit' || person.alpha<.45) return;
        footprint(.01,.015,.83,.76,.011);
        if (lod) return;
        for (let j=bones['Foot.L']; j<=bones['Foot.R']; j+=3) {
            const foot=joints[j];
            const lift = Math.max(0,foot.y-person.rig.points[j].y);
            const weight = clamp(1.2-lift*8);
            if (weight<.06) continue;
            footprint(foot.x,foot.z-.055,.235*weight,.46*weight,.013);
        }
    }

    const shirts = [0x99332e,0x23464c,0xe0ac59,0xf0daba,0x567e82,0x556881,
        0x3e505f,0x8a564b,0x69384b,0x29403d,0xb15334,0xd19f94,0x62745e];
    const actors=[];
    const street = [332,333,343,402,224,15,400,349,1];
    const carriers = [332,333,343,402,15,400,349,1];
    function actor(id,x,z,yaw,idle='idle',tint) {
        const rig=models[id];
        return {
            id,rig,x,z,y:0,yaw,hx:x,hz:z,baseYaw:yaw,scale:1,turn:0,glance:0,alpha:1,
            moving:0,run:0,cycle:random(),tempo:.18+random()*.113,offset:random(),
            blink:2.81+random()*3.04,idle,color:new T.Color(tint ?? pick(shirts)),
            spin:random()*tau, walk:null, item:'', anchored:false, distance:0, pace:0
        };
    }
    const lead=actor(401,0,0,0,'idle',0xffffff);
    lead.cycle=0;
    lead.offset=.31;
    const safe = (x,z,r) => !nav || nav.clear(x,z,r);
    const level = (x,z) => nav ? nav.ground(x,z) : 0;
    function station(id,x,z,yaw,kind,dye,fixed=false,item='') {
        if (!fixed && !safe(x,z,.28)) return;
        if (actors.some(a => (x-a.x)**2+(z-a.z)**2 < .47)) return;
        const p=actor(id,x,z,yaw,kind,dye);
        p.anchored=fixed;
        p.item=item;
        p.scale=kind==='sit' ? 1 : .975+random()*.052;
        p.floor=fixed ? (z>87 ? .024 : .005) : level(x,z);
        actors.push(p);
    }
    // The opening between the two stall fronts is reserved for staff.
    const counters = [21.125,19.375,17.625,16,9.125,7.375,5.625,3.875,2.125,
        .375,-1.375,-3.125,-9.875,-11.625,-13.375,-15.125,-16.875,-18.625,
        -20.375,-22.125,-23.875,-27.375,-29.125,
        -55.875,-57.625,-59.375,-61.125,-62.875,-64.625,-66.375,-68.125,
        -69.875,-71.625,-73.375,-75.125];
    // Match the speakers in journey.js to named counters. The friendly florist
    // stays beside the pavilion's clear approach, outside the footrace lane.
    const speakers = [
        [15,1,19.375,0x966164,''], [7,1,16,0xba6742,''],
        [224,1,7.375,0x42716e,''], [400,1,2.125,0x2d594d,'citrus'],
        [1,1,-3.125,0xb0463d,'windmill'], [333,-1,-13.375,0x9b5064,'']
    ];
    for (const [id,side,z,c,item] of speakers) {
        station(id,.716*side,z+.044,-side*Math.PI/2,'seller',c,true,item);
    }
    station(7,1.04,-38.22,2.58,'talk',0xd99845);
    for (const side of [-1,1]) {
        let last=0;
        for (let j=0;j<counters.length;++j) {
            const z=counters[j];
            if (random()<.34 && ![19.375,7.375,2.125,-11.625,-18.625].includes(z)) continue;
            const id=pick([7,224,15,400,402,343].filter(id=>id!==last));
            last=id;
            station(id,.68*side,z+.045*side,-side*Math.PI/2+random()*.23-.115,'seller',undefined,true);
            if (random()<.54) station(pick(carriers),side*2.43,z-.13,side*Math.PI/2-.12,
                pick(['talk','idle']),undefined,false,random()<.18?'photo':'');
        }
    }
    for (const [id,x,z,yaw] of [[5,22.16,89.51,.225],[7,17.89,89.52,0],[349,33.89,89.52,.08],[5,27.65,95.80,.85]]) {
        station(id,x,z,yaw,'seller',id===5?0xf0dec6:0x395b57,true);
    }
    for (const [id,x,z,s] of [[14,25.29,88.85,1],[400,26.71,88.85,-1],[343,30.71,88.85,-1],
            [332,29.29,88.85,1],[15,29.66,93.12,1],[343,31.08,93.16,-1],
            [1,28.68,95.9,1],[349,30.06,96.10,-1]]) {
        station(id,x,z,-s*Math.PI/2,'sit',id===14?0x9d3e42:undefined,true,id===14?'cup':'');
    }
    for (const [x,z,dir] of [[-10.6,73.60,1],[9.2,73.68,1],[16.84,73.71,1],
        [42.2,80.42,-1],[-16.8,80.36,-1],[-13,80.33,-1],[19.32,80.29,-1],
        [1.85,53.07,1],[-1.2,52.81,1],[-5.22,48.9,-1],[6.28,48.94,-1],
        [-.5,-37.8,-1],[-4.7,-40.8,-1],[2.93,-37.1,-1]]) {
        station(pick(carriers),x,z,dir>0?Math.PI-.07:.08,'idle',undefined,false,'photo');
    }
    for (const [x,z,axis] of [[-6.35,50.46,1],[5.42,39.5,1],[-5.4,34.2,-1],[6.66,22.65,-1],
        [6.47,12.1,1],[-6.37,4.7,1],[-6.66,-15.1,-1],[6.92,-25.2,1],[-5.46,-35.64,-1],
        [-4.65,-47.71,1],[4,-48.25,-1],[3.67,64.81,1],[20.46,87.18,1],
        [29.8,86.33,-1],[43.7,87.09,1],[-29.6,86.81,1],[8.62,68.85,1],[-14.4,68.61,1],
        [-24.48,84.09,-1],[-45.8,69.83,1],[54.11,84.52,1],[16.58,73.1,1]]) {
        const a=pick(street);
        station(a,x,z,.21,'talk');
        station(pick(street.filter(b=>b!==a)),x-.18,z-1.04,Math.PI+.24,'talk');
        if (random()<.56) station(154,x+.74*axis,z-.47,axis*1.56,'idle',undefined,false,'windmill');
    }

    // Walk both portals along opposite sides of the display. Smooth loops have
    // no teleports and remain defined when a person leaves the camera frustum.
    const target = new T.Vector3();
    function loop(points,count,aisle=0) {
        const curve=new T.CatmullRomCurve3(points.map(([x,z])=>new T.Vector3(x,0,z)),true);
        const length=curve.getLength();
        const path=curve.getSpacedPoints(Math.ceil(length/.43));
        path.pop();
        const spacing=length/path.length;
        let prior=0;
        for (let i=0; i<count; ++i) {
            const k=Math.floor((i+.19+random()*.56)*path.length/count);
            const p=path[k], q=path[(k+2)%path.length];
            if (!safe(p.x,p.z,.27)) continue;
            const id=pick(street.filter(key=>key!==prior));
            prior=id;
            const guest=actor(id,p.x,p.z,Math.atan2(p.x-q.x,p.z-q.z));
            guest.scale=.952+random()*.105;
            guest.walk={path,spacing,index:k,direction:1,aisle};
            guest.pace=.86+random()*.34;
            guest.moving=1;
            if (id===15 && i%3===0) guest.item='orchid';
            else if (id===332 && i%4===0) {
                guest.item='citrus';
                guest.color.setHex(0xcf9e97);
            } else if (guest.rig.clips.bag && random()<.21) guest.item='bag';
            else if (guest.rig.clips.windmill && random()<.22) guest.item='windmill';
            if(actors.some(other => other.id===id && other.color.equals(guest.color) &&
                Math.hypot(guest.x-other.x,guest.z-other.z)<9)) guest.color.setHex(pick(shirts));
            if (Math.hypot(guest.x+5.15,guest.z-65.5)<2.51) continue;
            actors.push(guest);
        }
    }
    for (const sign of [-1,1]) {
        loop([[3.23,-34],[2.92,-26],[3.05,-13],[2.96,-2],[3.06,12],[3.02,21],
            [2.44,27],[2.44,33],[2.83,42],[3.78,52],[3.83,57],[3.88,63],[4.69,66],
            [5.94,65],[5.82,52],[5.38,43],[4.09,34],[3.82,31],[3.89,27],
            [5.01,20],[5.18,8],[5.28,-8],[5.26,-22],[5.02,-33],[4.04,-35]]
            .map(([x,z])=>[sign*x,z]),37,sign);
    }
    for (const z of [71.4,81.17]) {
        loop([[-59,z],[-35,z+.06],[-12,z],[9,z+.06],[37,z],[67,z],[68,z+.66],
            [67,z+1.49],[32,z+1.4],[5,z+1.34],[-24,z+1.61],[-59,z+1.5],[-60,z+.68]],37);
    }
    for (const sign of [-1,1]) {
        loop([[3.12,-80],[3.22,-70],[3.36,-57],[4.42,-50],[4.6,-43],[4.56,-39],
            [5.92,-37],[6.68,-40],[6.55,-52],[5.94,-66],[5.36,-80],[4.3,-82]]
            .map(([x,z])=>[x*sign,z]),13,sign);
        loop([[7,-41],[18,-40.5],[35,-41],[38,-42],[36,-44.3],[24,-44.5],[10,-45],[7,-43.5]]
            .map(([x,z])=>[x*sign,z]),10);
        station(1,sign*8.15,-47.6,Math.PI,'talk');
        station(343,sign*8.15,-46.48,0,'talk');
    }

    // Fan out between the stalls and shops, and follow the narrower route under the arch.
    const groups=actors.filter(b=>!b.walk && Math.abs(b.hx)>4 && Math.abs(b.hx)<7 && b.hz>-33 && b.hz<26);
    function aisleX(a,p) {
        if (!a.walk.aisle || p.z<=-33 || p.z>=26) return p.x;
        const room=smooth(Math.min(p.z+33,26-p.z)/6);
        const bend=.26*Math.sin(.17*p.z+1.2*a.walk.aisle);
        const drift=.45*Math.sin(tau*a.offset)+.18*Math.sin(.235*p.z+21*a.offset);
        const home=Math.abs(p.x), inner=home<3.6;
        const shift=inner ? .53+.92*drift : .16+drift;
        let lane=home+shift+bend;
        // Leave space for people standing in the aisle before reaching their shoulders.
        for (const b of groups) if (b.hx*p.x>0) {
            lane=Math.min(lane,Math.abs(b.hx)-(inner?1.77:.91)+.062*(b.hz-p.z)**2);
        }
        return p.x+a.walk.aisle*room*(lane-home);
    }
    // Keep the original cast and random stream intact before moving the starting points.
    for (const a of actors) {
        if (!a.walk?.aisle) continue;
        const x=aisleX(a,a);
        if (safe(x,a.z,.27) && !actors.some(b=>a!==b && (x-b.x)**2+(a.z-b.z)**2<.61)) a.x=x;
    }

    // Assign once at spawn. Keep neighbouring walkers distinct without
    // consuming another random value or recolouring anyone during play.
    for (const a of actors) {
        if (!a.walk) continue;
        const nearby=actors.filter(b=>b!==a && (a.x-b.x)**2+(a.z-b.z)**2<25);
        if (!nearby.some(b=>b.color.equals(a.color))) continue;
        const first=Math.floor(a.offset*shirts.length);
        for (let j=0;j<shirts.length;++j) {
            const tint=shirts[(first+j)%shirts.length];
            if (!nearby.some(b=>b.color.getHex()===tint)) {
                a.color.setHex(tint);
                break;
            }
        }
    }

    const limits = { high:[55,11.8,117,47], medium:[41,8.5,84,12], low:[27,5.6,49,6] };
    let radius, detail, maximum, depth;
    const reach = p => p.walk?.aisle ? radius+depth : radius;
    function setQuality(q) {
        [radius,detail,maximum,depth]=limits[q] || limits.medium;
        quality=q;
    }
    setQuality(quality);

    const previousPosition = new T.Vector3(), velocity = new T.Vector3();
    let yaw=0, stepCount=0, lastCarry='', holding=0;
    const stations=Object.values(servicePoints),serveSeconds=hero.clips.serve.frames/30;
    const empty=new Set();
    function updatePlayer(dt,time,state) {
        const amount=smooth(state.speed/.14)*Math.pow(clamp(state.speed/1.28),.60);
        const running=smooth((state.speed-1.6)/2.45);
        const ease=1-Math.exp(-dt*17);
        lead.moving+=ease*(amount-lead.moving);
        lead.run+=ease*(running-lead.run);
        const stride=hero.stride*Math.max(.195,lead.moving)+(hero.runStride-hero.stride)*lead.run;
        stepCount+=2*dt*state.speed/stride;
        player.userData.steps=stepCount;
        lead.cycle=stepCount*.5;
        lead.turn+=(clamp(.5+wrap(yaw-player.rotation.y)/Math.max(.01,dt)*.039)-.5-lead.turn)*ease;
        lead.glance=.061*Math.sin(time*.91)+.027*Math.sin(time*.37+.2)-.45*lead.turn;
        lead.spin+=dt*(2.9+Math.min(5,state.speed)*2.1+.44*Math.sin(time*1.56));
        yaw=player.rotation.y;
        velocity.subVectors(player.position,previousPosition).multiplyScalar(dt>0 ? 1/dt : 0).clampLength(0,4.35);
        previousPosition.copy(player.position);
        player.updateMatrixWorld(true);
        coat.fromArray(Object.hasOwn(dyes,state.coat) ? dyes[state.coat] : dyes.red);
        lead.ribbon=state.carry==='citrus-red';
        const carry=lead.ribbon ? 'citrus' : state.carry ? (hero.clips[state.carry] ? state.carry : 'bag') : '';
        const t=state.actionTime || 0;
        if (carry) lastCarry=carry;
        holding+=clamp(dt*10)*(Number(!!carry)-holding);
        let action=lastCarry, item=lastCarry, blend=holding, phase=time*.36, itemAlpha=1;
        const serving=state.action==='serve', duration=serving ? serveSeconds : 3;
        let onStone=true;
        if ((state.action==='drink'||serving) && (t<0 || t>duration)) {
            // Keep the item and spinning vane together until the carrying grip is ready.
            const reach=Math.max(-t,t-duration);
            blend*=smooth(reach/.32);
            itemAlpha=smooth((reach-.32)/.16);
        } else if (serving) {
            const reach=Math.min(t,duration-t);
            phase=t/duration;
            action='serve';
            onStone=reach<.5;
            item=onStone ? '' : 'cup';
            blend=smooth(reach/.30);
        } else if (state.action==='drink') {
            phase=t/3;
            action='drink';
            item='cup';
            blend=smooth(t/.37)*smooth((3-t)/.37);
        } else if (state.action==='photo') {
            phase=t/1.6;
            action=item='photo';
            blend=smooth(t/.29)*smooth((1.6-t)/.33);
        } else if (state.action==='trade') {
            phase=t/1.25;
            const offer=smooth(t/.27)*smooth((1.25-t)/.31);
            if (!carry || carry==='citrus') {
                action='trade';
                blend=Math.max(holding,offer);
            }
            lead.glance-=.09*offer;
        } else if (state.action==='wave' && !carry) {
            action='wave';
            item='';
            blend=smooth(t/.41)*smooth((2.5-t)/.49);
            phase=t/2.5;
        }
        if (!carry && holding<.01) lastCarry='';
        if (!state.firstPerson||state.arms) {
            pose(lead,0,time,0,action,blend,phase,item,itemAlpha);
            if (state.arms) poses[509]=-1;
        }
        if (state.takeAway) empty.add(state.counter);
        else if (serving) empty.delete(state.counter);
        for (const counter of stations) {
            if (Math.hypot(player.position.x-counter.x,player.position.z-counter.z)>12) {
                empty.delete(counter);
                continue;
            }
            if (empty.has(counter) || (counter===state.counter && !onStone)) continue;
            // Reserve the last palette row for the cup at rest. Swap rows only
            // while the hand and the support share the same world transform.
            const row=rows-1,first=row*rowSize;
            joints[w].set(0,0,0);
            rotation[w].identity();
            writeJoint(w,first+w*12,zero);
            levelTea(first);
            poses[first+510]=1;
            placement.makeRotationY(Math.PI).setPosition(counter.x-.01,.95607,counter.z+.47);
            place(props.cup,placement,lead.color,row);
            footprint(0,0,.10,.10,.00435);
        }
    }

    function walk(person,dt,time) {
        const a=person, route=a.walk;
        if (a.anchored) return;
        let dx=a.hx-a.x, dz=a.hz-a.z;
        if (route) {
            const path=route.path, n=path.length;
            const speed=a.pace+.038*Math.sin(time*.83+a.offset*15);
            route.index=(route.index+route.direction*speed*dt/route.spacing+n)%n;
            const q=route.index|0;
            target.copy(path[q]).lerp(path[(q+1)%n],route.index-q);
            const c=path[(q+n+2*route.direction)%n];
            target.x=aisleX(a,target);
            const tx=aisleX(a,c)-target.x,tz=c.z-target.z;
            const bob=.077*Math.sin(time*.66+a.offset*17);
            dx=target.x-a.x+.73*tx+bob*tz;
            dz=target.z-a.z+.73*tz-bob*tx;
            const stretch=Math.hypot(dx,dz);
            if (stretch>1.86) {
                route.index=(q-route.direction*2+n)%n;
            }
            const m=speed/Math.max(.7,stretch);
            dx*=m; dz*=m;
        } else {
            dx*=1.33; dz*=1.33;
        }
        const px=a.x-player.position.x, pz=a.z-player.position.z;
        // Predict which side of the player's path has space. A customer
        // backed against a stall can step out instead of pushing into it.
        const near=px*px+pz*pz;
        if (near<16) {
            const speed=Math.hypot(velocity.x,velocity.z);
            if (speed>.16) {
                const ux=velocity.x/speed, uz=velocity.z/speed;
                const along=px*ux+pz*uz, across=pz*ux-px*uz;
                const gap=1.045, span=1.68+speed*.51;
                if (Math.abs(across)<gap && along>-.24 && along<span) {
                    let side=across>0 ? 1 : -1;
                    const shift=side*gap-across;
                    if (!safe(a.x-uz*shift,a.z+ux*shift,.273)) side*=-1;
                    const urge=smooth((span-along)/1.14);
                    const speedSide=Math.max(-2.2,Math.min(2.2,(gap*side-across)*5.35));
                    const correction=urge*(speedSide-dz*ux+dx*uz);
                    dx-=uz*correction;
                    dz+=ux*correction;
                }
            }
            const r=Math.sqrt(near);
            if (r<1.14) {
                const push=(1.14-r)*2.64/Math.max(.16,r);
                dx+=px*push;
                dz+=pz*push;
                if (route && speed<.4 && dx*px+dz*pz<.05) {
                    dx-=pz*.77;
                    dz+=px*.77;
                }
            }
        }
        if (a.distance<reach(a)+5) {
            for (const b of actors) {
                if (a===b || Math.abs(a.x-b.x)>.97 || Math.abs(a.z-b.z)>.97) continue;
                const x=a.x-b.x, z=a.z-b.z;
                const d=x*x+z*z;
                if (d>=.75) continue;
                const dist=Math.sqrt(d);
                const weight=(.867-dist)*2.47/Math.max(.17,dist);
                dx+=x*weight;
                dz+=z*weight;
            }
        }
        const pace=Math.hypot(dx,dz);
        const scale=Math.min(1,(near<5?2.36:1.81)/Math.max(.01,pace));
        let x=dx*dt*scale, z=dz*dt*scale;
        if (nav && pace>.015 && !safe(a.x+x,a.z+z,.265)) {
            const p=nav.move(a.x,a.z,x,z,.265);
            x=p.x-a.x; z=p.z-a.z;
            if (route && Math.hypot(x,z)<.28*dt) {
                route.direction*=-1;
                route.index=(Math.floor(route.index)+route.direction*3+route.path.length)%route.path.length;
            }
        }
        a.x+=x; a.z+=z;
        const ds=Math.hypot(x,z);
        const motion=dt ? ds/dt : 0;
        if (dt) {
            a.moving+=(smooth(motion/.74)-a.moving)*(1-Math.exp(-dt*19));
            a.cycle+=ds/(a.rig.stride*a.scale);
            const yaw=motion>.28 ? Math.atan2(-x,-z) : (route ? a.yaw : a.baseYaw);
            a.yaw+=Math.max(-dt*3.86,Math.min(dt*3.86,wrap(yaw-a.yaw)*(1-Math.exp(-dt*12.7))));
        }
    }

    const frustum=new T.Frustum(), vp=new T.Matrix4(), sphere=new T.Sphere(new T.Vector3(),1.18);
    const visible=[];
    let active=0, samples=0;
    function update(dt,time,state) {
        if (state.quality && state.quality!==quality) setQuality(state.quality);
        dt=Math.min(.085,Math.max(0,dt));
        const cam=state.camera;
        if (cam) {
            cam.updateMatrixWorld();
            frustum.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
        }
        for (const batch of batches) batch.count=0;
        shadow.count=0;
        updatePlayer(dt,time,state);
        // The movable stand was absent when the street light field was baked.
        if (Math.hypot(player.position.x-26.755,player.position.z-88.275)<12) {
            placement.makeTranslation(26.755,.02,88.275);
            footprint(0,0,.71,.52,0);
            for (const x of [-.169,.169]) for (const z of [-.092,.092]) footprint(x,z,.106,.16,0);
        }
        visible.length=0;
        for (const p of actors) {
            p.distance=Math.hypot(p.x-player.position.x,p.z-player.position.z);
            if (dt>0) walk(p,dt,time);
            if (p.distance>reach(p)) continue;
            p.y=p.anchored ? p.floor : level(p.x,p.z);
            if (cam) {
                sphere.center.set(p.x,p.y+.88,p.z);
                if (!frustum.intersectsSphere(sphere)) continue;
                // Clear only the camera-to-player corridor. Keep bystanders on either side.
                const dx=p.x-cam.position.x, dz=p.z-cam.position.z;
                const d2=dx*dx+dz*dz;
                if (d2<25 && !state.firstPerson) {
                    const vx=player.position.x-cam.position.x, vz=player.position.z-cam.position.z;
                    const length=Math.sqrt(vx*vx+vz*vz)||1;
                    const u=Math.min(1,3.8/length,Math.max(0,(dx*vx+dz*vz)/(length*length)));
                    const y=cam.position.y+(player.position.y+1.05-cam.position.y)*u;
                    const h=Math.max(0,y-p.y-1.66);
                    const line=Math.sqrt((dx-u*vx)**2+(dz-u*vz)**2+h*h);
                    const lens=Math.sqrt(d2+Math.max(0,cam.position.y-p.y-1.67)**2);
                    p.alpha=Math.min(smooth((line-.52)/.29),smooth((lens-.88)/.33));
                } else p.alpha=state.firstPerson ? smooth((Math.sqrt(d2)-.38)/.315) : 1;
                p.alpha*=smooth((reach(p)-p.distance)/6);
                if (p.alpha<.06) continue;
            } else p.alpha=1;
            visible.push(p);
        }
        visible.sort((a,b)=>a.distance-b.distance);
        active=Math.min(visible.length,maximum);
        const distant=42*Math.max(.78,57/(cam?.fov||57));
        for (let i=0;i<active;++i) {
            const p=visible[i];
            p.glance=.122*Math.sin(time*.83+tau*p.offset)+.043*Math.sin(time*1.55+p.offset*17);
            if (p.distance<2.8 && !p.anchored) {
                const angle=wrap(Math.atan2(p.x-player.position.x,p.z-player.position.z)-p.yaw);
                p.glance+=.34*Math.sin(angle)*smooth((2.8-p.distance)/1.8);
            }
            p.spin=time*(3.52+p.offset*2.15)+.85*Math.sin(time*.88+p.offset);
            const lod=p.distance>distant ? 2 : Number(p.distance>detail);
            pose(p,i+1,time,lod,p.item,p.item?1:0,time*(p.item==='cup'?.127:.363)+p.offset,p.item);
        }
        samples=0;
        for (const mesh of batches) {
            mesh.visible=mesh.count>0;
            if (!mesh.visible) continue;
            samples+=mesh.geometry.index.count*mesh.count/3;
            mesh.instanceMatrix.updateRange.count=mesh.count*16;
            mesh.instanceMatrix.needsUpdate=true;
            const attr=mesh.geometry.attributes.outfit;
            attr.updateRange.count=mesh.count*4;
            attr.needsUpdate=true;
        }
        shadow.visible=shadow.count>0;
        shadow.instanceMatrix.updateRange.count=shadow.count*16;
        shadow.instanceMatrix.needsUpdate=true;
        palette.needsUpdate=true;
    }
    function dispose() {
        scene.remove(player,crowd);
        map.dispose(); palette.dispose(); material.dispose();
        shadow.material.map.dispose(); shadow.material.dispose(); shadow.geometry.dispose();
        shadow.dispose();
        for (const mesh of batches) { mesh.dispose(); mesh.geometry.dispose(); }
    }
    return { player,update,setQuality,serveSeconds,count:actors.length,
        get visible() { return active; }, get triangles() { return samples; }, dispose };
};
