'use strict';
// The same player and collision solver drive direct input and the on-foot guide.
window.createDrive = function ({THREE:T,nav,camera,player,restore}) {
    const clamp=T.MathUtils.clamp;
    const turn=(from,to,weight)=>from+Math.atan2(Math.sin(to-from),Math.cos(to-from))*weight;
    function follow(from,to,response,dt) {
        const target=turn(from,to,1-Math.exp(-response*dt));
        return from+clamp(target-from,-2.65*dt,2.65*dt);
    }
    const p=player.position, keys=new Set();
    const start={x:-5.15,z:65.5,yaw:-.222,pitch:.097};
    const control={keys,stickX:0,stickY:0,running:false,first:false,photo:false,
        yaw:start.yaw,pitch:start.pitch,radius:3.75,zoom:58,speed:0,guide:false,obstructed:false};
    const safe=restore&&Number.isFinite(restore.x)&&Number.isFinite(restore.z)&&
        nav.clear(restore.x,restore.z)&&Number.isFinite(restore.yaw);
    // Old local saves may land in the new trolley's footprint.
    const aisle=!safe&&Number.isFinite(restore?.yaw)&&Number.isFinite(restore.x)&&Number.isFinite(restore.z)&&
        Math.hypot(restore.x-26.755,restore.z-88.275)<.75&&nav.nearest(restore.x,restore.z);
    const origin=safe?restore:aisle?{...aisle,yaw:restore.yaw}:start;
    p.set(origin.x,nav.ground(origin.x,origin.z),origin.z);
    player.rotation.y=control.yaw=origin.yaw;
    let vx=0,vz=0,distance=control.radius,wait=0,stuck=0,shoulder=0;
    let focus=null,poseYaw=null,portrait=0,serviceView=0;
    const ray=new T.Vector3(),ground=new T.Plane(new T.Vector3(0,1,0),0);
    const pick=new T.Raycaster();
    let review=false;
    const orbit={
        theta:0,phi:1.45,radius:12,target:new T.Vector3(0,3.8,30),auto:false,camera,
        setView(v){
            if(Number.isFinite(v.theta))this.theta=v.theta;
            if(Number.isFinite(v.phi))this.phi=clamp(v.phi,.05,Math.PI-.05);
            if(Number.isFinite(v.radius))this.radius=clamp(v.radius,.15,160);
            if(v.target)this.target.fromArray(v.target);
            this.auto=false;review=true;control.guide=false;halt();this.update(0);
        },
        setAuto(on){if(on&&!review)this.setView({theta:control.yaw,phi:1.24,radius:6,target:[p.x,p.y+1.25,p.z]});this.auto=!!on;},
        rotate(x,y){if(review){this.theta-=x*.0042;this.phi=clamp(this.phi-y*.00386,.08,2.77);}else look(x,y);},
        dolly(delta){if(review)this.radius=clamp(this.radius*Math.exp(delta),.7,140);else zoom(delta);},
        gate(){this.setView({theta:.155,phi:1.48,radius:23.4,target:[0,7.9,30]});},
        enter(){review=this.auto=false;},
        reset(){this.enter();focus=null;control.yaw=player.rotation.y;control.pitch=start.pitch;control.radius=3.75;control.first=false;},
        update(dt){
            if(!review)return;
            if(this.auto)this.theta+=dt*.15;
            ray.setFromSphericalCoords(this.radius,this.phi,this.theta);
            camera.position.copy(this.target).add(ray);camera.position.y=Math.max(.35,camera.position.y);
            camera.lookAt(this.target);
            camera.updateMatrixWorld();
        }
    };
    function look(x,y){
        if(review){orbit.rotate(x,y);return;}
        focus=null;
        const factor=control.photo?.0033*control.zoom/57:.00395;
        control.yaw-=x*factor;
        control.pitch=clamp(control.pitch+y*factor,-1.34,1.34);
        wait=2.1;
    }
    function zoom(delta){
        if(review)return orbit.dolly(delta);
        if(control.photo)control.zoom=clamp(control.zoom*Math.exp(delta),24,88);
        else if(!control.first)control.radius=clamp(control.radius*Math.exp(delta),1.5,6.45);
    }
    function aim(t,photo=false){
        if(!t||!Number.isFinite(t.lookX))return;
        const x=p.x-t.lookX,z=p.z-t.lookZ;
        const y=({goats:2.25,gate:6.88,water:2.7,garden:4.15,heritage:.16,
            foundation:.1,temple:5.4,sign:2.6,tea:1.72})[t.key]??1.19;
        const yaw=Math.atan2(x,z);
        if(photo){
            control.yaw=yaw;
            control.pitch=Math.atan2(1.575-y,Math.max(.35,Math.hypot(x,z)));
            const width=({goats:7.5,gate:18,water:4.9,garden:8.4,temple:15})[t.key]||4.5;
            const degrees=2*Math.atan2(width*.57,Math.max(.01,Math.hypot(x,z))*camera.aspect)*180/Math.PI;
            control.zoom=clamp(Math.max(degrees,t.key==='gate'?67:t.key==='goats'?58:51),45,84);
        } else {
            const tilt=({garden:-.235,goats:-.052,gate:-.216,water:-.067,temple:-.147,tea:.047,
                foundation:.33,heritage:.33})[t.key]??.072;
            const field=({garden:69,gate:79,temple:67})[t.key]||57;
            focus={yaw,pitch:tilt,offset:t.price?.72:.46,field};
        }
        if(photo)player.rotation.y=turn(player.rotation.y,yaw,1);
    }
    function halt(){
        vx=vz=control.speed=control.stickX=control.stickY=0;
        keys.clear();
    }
    function pointOnGround(x,y){
        pick.setFromCamera({x:x/innerWidth*2-1,y:1-y/innerHeight*2},camera);
        const point=pick.ray.intersectPlane(ground,ray);
        if(!point || p.distanceTo(point)>46 || !nav.clear(point.x,point.z,.09))return null;
        return nav.nearest(point.x,point.z,.36);
    }
    function tick(dt,path,race){
        wait=Math.max(0,wait-dt);
        if(keys.has('ArrowLeft')||keys.has('ArrowRight')||keys.has('ArrowUp')||keys.has('ArrowDown'))focus=null;
        if(keys.has('ArrowLeft'))control.yaw+=dt*1.94;
        if(keys.has('ArrowRight'))control.yaw-=dt*1.94;
        if(control.photo&&keys.has('ArrowUp'))control.pitch-=dt*1.21;
        if(control.photo&&keys.has('ArrowDown'))control.pitch+=dt*1.21;
        const x=Number(keys.has('KeyD'))-Number(keys.has('KeyA'))+control.stickX;
        const z=Number(keys.has('KeyS')||keys.has('ArrowDown'))-Number(keys.has('KeyW')||keys.has('ArrowUp'))+control.stickY;
        const raw=Math.hypot(x,z);
        if(raw>.05){orbit.enter();control.guide=false;focus=null;}
        if(review||control.photo||dt===0){control.speed=0;return;}
        const sprint=control.running||keys.has('ShiftLeft')||keys.has('ShiftRight')||race;
        let dx=0,dz=0;
        if(control.guide&&path.length>1){
            const to=path[1];
            const len=Math.hypot(to.x-p.x,to.z-p.z);
            const left=len+path.slice(2).reduce((a,t,i)=>a+Math.hypot(t.x-path[i+1].x,t.z-path[i+1].z),0);
            const speed=Math.min(3.55,Math.max(.75,left*3.25),control.speed+dt*9.5);
            const f=Math.min(1,speed*dt/Math.max(.00001,len));
            vx=vz=0;
            dx=(to.x-p.x)*f;dz=(to.z-p.z)*f;
            let tx=to.x,tz=to.z;
            if(path.length>2 && len<1.6){
                const next=path[2],distance=Math.hypot(next.x-tx,next.z-tz);
                const weight=Math.min(1,(1.6-len)/Math.max(.01,distance));
                tx+=(next.x-tx)*weight;
                tz+=(next.z-tz)*weight;
            }
            if(wait<=0){
                control.yaw=follow(control.yaw,Math.atan2(p.x-tx,p.z-tz),4.4,dt);
                control.pitch+=(.175-control.pitch)*(1-Math.exp(-2.2*dt));
            }
        }else{
            const speed=(sprint?4.15:1.55)/Math.max(1,raw);
            const sin=Math.sin(control.yaw),cos=Math.cos(control.yaw);
            const alpha=1-Math.exp(-(raw>0?14.5:19)*dt);
            vx+=((x*cos+z*sin)*speed-vx)*alpha;
            vz+=((z*cos-x*sin)*speed-vz)*alpha;
            if(raw<.01&&Math.hypot(vx,vz)<.012)vx=vz=0;
            dx=vx*dt;dz=vz*dt;
        }
        const to=nav.move(p.x,p.z,dx,dz);
        const actualX=to.x-p.x,actualZ=to.z-p.z;
        control.speed=Math.hypot(actualX,actualZ)/dt;
        if(control.speed>.06){
            const angle=Math.atan2(-actualX,-actualZ);
            player.rotation.y=turn(player.rotation.y,angle,1-Math.exp(-dt*12.8));
        }
        p.set(to.x,nav.ground(to.x,to.z),to.z);
        stuck=control.guide&&control.speed<.18?stuck+dt:0;
        if(stuck>.52){control.guide=false;stuck=0;}
    }
    // The guide normally stops within 24 cm of a landmark. A hand on a bowl
    // needs the precise final step, using the same walkable route and ground.
    function approach(dt,counter){
        focus=poseYaw=null;
        const dx=counter.x-p.x,dz=counter.z-p.z;
        const left=Math.hypot(dx,dz);
        if(dt<=0)return false;
        const next=left>1e-5 ? nav.route(p.x,p.z,counter.x,counter.z)[1] : null;
        const target=next||counter;
        const x=target.x-p.x,z=target.z-p.z;
        const speed=Math.min(1.4,control.speed+7.5*dt,Math.max(.21,5*left));
        const f=Math.min(1,speed*dt/Math.max(.00001,Math.hypot(x,z)));
        const to=nav.move(p.x,p.z,x*f,z*f);
        control.speed=Math.hypot(to.x-p.x,to.z-p.z)/dt;
        p.set(to.x,nav.ground(to.x,to.z),to.z);
        const heading=turn(Math.PI,Math.atan2(-x,-z),clamp((left-.08)/.37,0,1));
        player.rotation.y=turn(player.rotation.y,heading,1-Math.exp(-dt*15));
        const error=turn(player.rotation.y,Math.PI,1)-player.rotation.y;
        if(left>.00001||Math.abs(error)>.001)return false;
        player.rotation.y+=error;
        return control.first?Math.cos(control.yaw-Math.PI)>.98:serviceView>=.64;
    }
    let anchor=null,ordinaryFov=null;
    const aimPoint=new T.Vector3();
    // Ease over the aisle and above the counter. The ordinary collision
    // field treats even a waist-high serving surface as a full wall.
    function serviceCamera(dt,counter,ending,leaving){
        if(counter)anchor=counter;
        const dx=anchor.x-p.x,dz=anchor.z-p.z;
        const settled=Math.hypot(dx,dz)<.86 && Math.cos(control.yaw-2.86)>.70;
        const up=counter&&!ending&&settled;
        serviceView=clamp(serviceView+dt*(up?.9:leaving?-1.28:-1.03),0,1);
        if(serviceView<=0)return;
        const u=serviceView*serviceView*(3-2*serviceView),v=1-u;
        const eye=camera.position;
        camera.getWorldDirection(aimPoint).multiplyScalar(distance).add(eye);
        aimPoint.lerp(ray.set(p.x-.005,p.y+1.228,p.z+.202),1-v*v);
        const bx=anchor.x,bz=anchor.z;
        const cart=anchor.cart;
        eye.x=bx+(eye.x-bx)*v*v*v+3*u*v*(cart?.82*v+.52*u:1.10*v+1.18*u)+1.16*u*u*u;
        eye.z=bz+(eye.z-bz)*v*v*v+3*u*v*(cart?-1.80*v+.96*u:-1.60*v+.59*u)+.80*u*u*u;
        eye.y+=(1.51-eye.y)*u+ (cart?.16:0)*4*u*v;
        const arc=eye.distanceTo(aimPoint);
        const field=clamp(30/camera.aspect,42,73);
        const lens=2*Math.atan(Math.tan(field*Math.PI/360)*1.34/Math.max(.7,arc))*180/Math.PI;
        ordinaryFov=camera.fov;
        camera.fov=Math.min(103,Math.max(camera.fov*v+field*u,lens));
        camera.updateProjectionMatrix();
        camera.lookAt(aimPoint);
        control.obstructed=arc<.52;
    }
    let eyeReach=0,wasFirst=false,carryTurn=null;
    function position(dt,show=false,counter=null,ending=false,leaving=false,reachTime=0){
        if(review){orbit.update(dt);return;}
        if(ordinaryFov!==null){
            camera.fov=ordinaryFov;
            ordinaryFov=null;
            camera.updateProjectionMatrix();
        }
        const wide=camera.aspect>1;
        const first=control.first||control.photo;
        if(first)serviceView=0;
        const sip=clamp((reachTime-1.25)/.62,0,1);
        const near=sip*sip*(3-2*sip);
        const watching=first&&counter&&!ending;
        const reach=watching?.085+.033*near:0, tilt=watching?.828-.314*near:.072;
        eyeReach+=(reach-eyeReach)*(1-Math.exp(-dt*8));
        // A cut during the grip goes straight to the matching view of the bowl.
        if(counter&&reachTime>0&&first!==wasFirst){
            if(first){
                control.yaw=Math.PI;control.pitch=tilt;eyeReach=reach;
            }else serviceView=1;
        }
        // Keep the sleeves facing the viewer's direction during a back-step.
        // Preserve any turn already under way without changing the input heading.
        if(first&&leaving&&!control.photo){
            if(!wasFirst)control.pitch=.66;
            if(carryTurn===null)carryTurn=wasFirst ? 0 : turn(0,player.rotation.y-control.yaw,1);
        }
        if(carryTurn!==null){
            carryTurn-=clamp(carryTurn,-4.2*dt,4.2*dt);
            if(leaving)player.rotation.y=control.yaw+carryTurn;
            else if(!first||control.photo||counter)carryTurn=null;
            else if(!focus&&wait<=0&&Math.abs(control.pitch-tilt)>.001){
                control.pitch+=(tilt-control.pitch)*(1-Math.exp(-dt*7));
            }else if(!carryTurn)carryTurn=null;
        }
        wasFirst=first;
        if(counter){
            control.yaw=follow(control.yaw,first?Math.PI:2.86,6.7,dt);
            control.pitch+=(tilt-control.pitch)*(1-Math.exp(-dt*7));
        }else if(focus&&!control.photo){
            const slew=1-Math.exp(-dt*7.9);
            control.yaw=follow(control.yaw,focus.yaw,6.1,dt);
            if(!show)player.rotation.y=turn(player.rotation.y,focus.yaw,1-Math.exp(-dt*8.4));
            control.pitch+=(focus.pitch-control.pitch)*slew;
        }
        const yaw=control.yaw+(first&&!control.photo ? carryTurn??0 : 0),r=control.radius;
        const preview=show&&!first&&!counter&&control.speed<.1;
        if(preview){
            poseYaw??=player.rotation.y;
            player.rotation.y=turn(player.rotation.y,yaw+2.72,1-Math.exp(-dt*5.2));
        }else if(poseYaw!==null){
            if(!focus&&control.speed<.1)player.rotation.y=turn(player.rotation.y,poseYaw,1-Math.exp(-8*dt));
            if(focus||control.speed>=.1||Math.abs(Math.sin(player.rotation.y-poseYaw))<.024)poseYaw=null;
        }
        portrait+=((preview?1:0)-portrait)*(1-Math.exp(-dt*5));
        const side=counter?.56:preview?(wide?.61:.08):control.guide||control.tracing?(wide?.61:.43):(focus?.offset||0);
        shoulder+=(side-shoulder)*(1-Math.exp(-dt*6.4));
        const min=first?-1.35:-Math.asin(Math.min(.97,1.05/r));
        control.pitch=clamp(control.pitch,min,first?1.38:.79);
        const pitch=control.pitch*(1-portrait)+.091*portrait,sin=Math.sin(yaw),cos=Math.cos(yaw);
        const fov=control.photo?control.zoom:(first?70:preview?(wide?44:56):Math.max(wide?57:71,focus?.field||0));
        if(camera.fov!==fov){
            const instant=first||dt===0||Math.abs(camera.fov-fov)<.08;
            camera.fov=instant?fov:camera.fov+(fov-camera.fov)*(1-Math.exp(-7.3*dt));
            camera.updateProjectionMatrix();
        }
        if(!first){
            // A thin ray snaps as a column enters the middle of the boom.
            // Use the distance field to reduce the reach before the first contact.
            const reach=(r*(1-portrait)+Math.min(2.54,r)*portrait)*Math.cos(pitch);
            let arm=reach;
            for(let d=.105;d<reach+.062;d+=.062){
                const free=nav.clearance(p.x+sin*d,p.z+cos*d)-.155;
                const buffer=Math.min(.70,.51*d);
                if(free<buffer)arm=Math.min(arm,d-.082+(reach-d+.082)*Math.max(0,free/buffer));
                if(d>arm+.082)break;
            }
            const cap=Math.min(r,arm/Math.cos(pitch));
            distance=cap<distance?cap:distance+Math.min(5.1*dt,(cap-distance)*(1-Math.exp(-dt*5.9)));
        }
        control.obstructed=first||distance<.92;
        if(first){
            camera.position.set(p.x-sin*eyeReach,p.y+1.568-.30*eyeReach,p.z-cos*eyeReach);
        }else{
            const horiz=distance*Math.cos(pitch);
            const x=p.x+sin*horiz,z=p.z+cos*horiz;
            const offset=clamp(nav.clearance(x,z)-.168,0,shoulder)*Math.min(1,distance);
            const lift=.183*clamp(1-distance,0,1);
            camera.position.set(x+cos*offset,p.y+1.385-.22*portrait+lift+distance*Math.sin(pitch),z-sin*offset);
        }
        camera.rotation.set(-pitch,yaw,0,'YXZ');
        if(!first&&(counter||serviceView))serviceCamera(dt,counter,ending,leaving);
        camera.updateMatrixWorld();
    }
    function guide(on){
        control.guide=!!on;
        if(on){focus=null;orbit.enter();halt();wait=0;stuck=0;}
    }
    return {control,tick,approach,position,halt,look,zoom,aim,guide,orbit,pointOnGround,get review(){return review;}};
};
