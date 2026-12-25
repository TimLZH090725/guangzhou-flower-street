'use strict';
// World north is +X and east is +Z. Radar follows the camera. The full atlas
// remains north up for picking an entrance or an arbitrary point on the street.
window.createAtlas = function (nav,stops,canvas) {
    const legal=new Path2D(),tau=2*Math.PI;
    const c=canvas.getContext('2d');
    for(const ring of nav.outlines){
        legal.moveTo(ring[0][1],-ring[0][0]);
        for(let i=1;i<ring.length;i++)legal.lineTo(ring[i][1],-ring[i][0]);
        legal.closePath();
    }
    const label=(ctx,x,y,s,size,col,weight=500)=>{
        ctx.font=weight+' '+size+'px "PingFang SC","Microsoft YaHei",sans-serif';
        ctx.fillStyle=col;
        ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillText(s,x,y);
    };
    const dot=(ctx,x,y,r,color,line=0,edge='')=>{
        ctx.fillStyle=color;
        ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
        if(line){ctx.strokeStyle=edge;ctx.lineWidth=line;ctx.stroke();}
    };
    function arrow(ctx,x,y,r,angle){
        ctx.save();ctx.translate(x,y);ctx.rotate(angle);
        ctx.beginPath();ctx.moveTo(0,-r);ctx.lineTo(.68*r,.79*r);ctx.lineTo(0,.51*r);ctx.lineTo(-.68*r,.79*r);ctx.closePath();
        ctx.lineWidth=r*.16;ctx.strokeStyle='#032b2b';ctx.stroke();ctx.fillStyle='#fffcde';ctx.fill();
        ctx.restore();
    }
    function pin(ctx,x,y,r,tint){
        ctx.save();ctx.translate(x,y);ctx.rotate(Math.PI*.25);
        ctx.lineWidth=r*.29;ctx.strokeStyle='#ffe6a3';ctx.fillStyle='#bf3124';
        ctx.fillRect(-r,-r,r*2,r*2);ctx.strokeRect(-r,-r,r*2,r*2);
        ctx.fillStyle=tint;ctx.fillRect(-r*.34,-r*.34,r*.68,r*.68);ctx.restore();
    }
    // Render once into a reusable chart. Walls and passages are the actual walkable contours.
    const basemap=document.createElement('canvas'), unit=14;
    basemap.width=basemap.height=224*unit;
    const g=basemap.getContext('2d');
    g.translate(112*unit,112*unit);g.scale(unit,unit);
    g.fillStyle='#0b2427';g.fillRect(-112,-112,224,224);
    g.strokeStyle='#214042';g.lineWidth=.11;
    for(let i=-110;i<=110;i+=5){
        g.beginPath();g.moveTo(-112,i);g.lineTo(112,i);g.moveTo(i,-112);g.lineTo(i,112);g.stroke();
    }
    g.lineWidth=.72;g.strokeStyle='#1f3839';g.stroke(legal);
    g.fillStyle='#49665f';g.fill(legal,'evenodd');
    g.strokeStyle='#889886';g.lineWidth=.12;g.stroke(legal);
    g.save();g.clip(legal,'evenodd');
    g.fillStyle='#617a6f';
    g.fillRect(-89,-8,158,16);g.fillRect(68,-93,17,172);g.fillRect(-49,-54,12,108);
    for(const [x,z,r] of [[0,58,4.7],[0,-43,5.1],[6.4,77,2.4]]){
        dot(g,z,-x,r,'#304d48',.21,'#ad9c68');
    }
    g.fillStyle='#203c39';
    for(let z=66;z>=-87;z-=5.9)for(let side of [-1,1]){
        const x=side*8.95;
        if(nav.clear(x,z,.05))dot(g,z,-x,.47,'#245046',.09,'#729465');
    }
    for(let x=-66;x<=81;x+=7)for(let z of [69.2,84.8]){
        if(nav.clear(x,z,.15))dot(g,z,-x,.46,'#255047',.1,'#739465');
    }
    g.restore();
    g.fillStyle='#a65943';
    for(const [a,b] of [[-86,-54.4],[-33,-15.5],[-11,1],[3.3,11.1],[13.2,22.2]])g.fillRect(a,-1.12,b-a,2.24);
    for(const x of [-6.25,0,6.25])g.fillRect(27.5,x-.46,5.1,.92);
    g.fillStyle='#4b797e';g.fillRect(74.85,-25.5,4.35,12.85);g.fillRect(74.85,-52.5,4.35,22.4);

    function streets(ctx,player,angle,scale,cx,cy,route,small){
        ctx.save();ctx.translate(cx,cy);ctx.rotate(angle);
        ctx.scale(scale,scale);ctx.translate(-player.z,player.x);
        ctx.drawImage(basemap,-112,-112,224,224);
        if(route?.length>1){
            ctx.beginPath();
            ctx.moveTo(route[0].z,-route[0].x);
            for(let i=1;i<route.length;i++)ctx.lineTo(route[i].z,-route[i].x);
            ctx.lineCap=ctx.lineJoin='round';
            ctx.lineWidth=(small?11:5)/scale;ctx.strokeStyle='#124840';ctx.stroke();
            ctx.lineWidth=(small?6:2.7)/scale;ctx.strokeStyle='#76ecc1';ctx.stroke();
        }
        ctx.restore();
    }
    const busy=['tea','orchid','windmill','citrus','goats','gate','garden','temple','water','heritage','peach','sign'];
    function radar(p,yaw,target,route,hit){
        const center=210, angle=Math.PI/2+yaw,scale=7.65;
        const cs=Math.cos(yaw),sn=Math.sin(yaw);
        c.clearRect(0,0,420,420);
        dot(c,center,center,209,'#09242a',2,'#d7b26d');
        c.save();c.beginPath();c.arc(center,center,197,0,tau);c.clip();
        streets(c,p,angle,scale,center,center,route,true);
        function symbol(t,selected,visited) {
            const x=t.x-p.x,z=t.z-p.z;
            const a=(cs*x-sn*z)*scale,b=(sn*x+cs*z)*scale;
            const length=Math.hypot(a,b);
            const compress=Math.min(1,169/(length||1));
            if(!selected&&length>181)return;
            if(selected)pin(c,center+a*compress,center+b*compress,12.2,'#ffe194');
            else dot(c,center+a,center+b,7.2,visited?'#69d6b3':'#f3d288',2.4,'#0e3334');
        }
        for(const key of busy){
            if(key!==target?.key)symbol(stops[key],false,hit.includes(key));
        }
        if(target)symbol(target,true);
        arrow(c,center,center,23,0);
        c.restore();
        c.beginPath();c.arc(center,center,198,0,tau);c.strokeStyle='#d3b77b';c.lineWidth=2;c.stroke();
        for(let j=0;j<48;j++){
            const a=yaw+tau*j/48;
            c.beginPath();c.moveTo(center+Math.cos(a)*204,center+Math.sin(a)*204);
            c.lineTo(center+Math.cos(a)*(j%6===0?189:198),center+Math.sin(a)*(j%6===0?189:198));
            c.strokeStyle=j%6===0?'#ffe9b0':'#a58c64';c.lineWidth=j%6===0?3.5:2;c.stroke();
        }
        const nx=center+cs*187,ny=center+sn*187;
        dot(c,nx,ny,20,'#0c2828');
        label(c,nx,ny+1,'北',24,'#fee8aa',600);
    }
    function chart(canvas,p,yaw,chosen,hit,route,pick){
        const ctx=canvas.getContext('2d');
        const w=canvas.clientWidth,h=canvas.clientHeight,ratio=Math.min(2,window.devicePixelRatio||1.5);
        if(w<2||h<2)return;
        canvas.width=w*ratio;canvas.height=h*ratio;
        ctx.scale(ratio,ratio);
        ctx.fillStyle='#0b2427';ctx.fillRect(0,0,w,h);
        const scale=Math.min((w-19)/200,(h-45)/164),cx=w/2-8*scale,cy=(h-25)/2+7*scale;
        streets(ctx,{x:0,z:0},0,scale,cx,cy,route,false);
        const X=z=>cx+z*scale,Y=x=>cy-x*scale;
        const small=w<430;
        const pts=[];
        for(const [key,t] of Object.entries(stops)) {
            const x=X(t.z),y=Y(t.x);pts.push([x,y,t]);
            dot(ctx,x,y,small?3.25:4.15,hit.includes(key)?'#86d5ac':'#f0c684',1.45,'#0c302f');
        }
        const labels=[
            ['北京路',63,65],['千年古道',51,43],['莲香楼',33,55],
            ['五羊献穗',18,56],['牌楼',16,19],['西湖路',-19,4],
            ['年花档',16,-7],['木棉灯亭',11,-67],['教育路',-37,-60],['大佛古寺',-20,48]
        ];
        for(const [s,x,z] of labels){
            if(small&&['北京路','年花档','牌楼'].includes(s))continue;
            label(ctx,X(z),Y(x),s,small?10:12.5,'#c7dac9');
        }
        arrow(ctx,X(p.z),Y(p.x),small?9:11,-Math.PI/2-yaw);
        if(chosen)pin(ctx,X(chosen.z),Y(chosen.x),7.25,'#ffe9a4');
        label(ctx,23,20,'北',12,'#ffdea0',600);arrow(ctx,23,41,9,0);
        canvas.onclick=e=>{
            const b=canvas.getBoundingClientRect();
            const mx=e.clientX-b.left,my=e.clientY-b.top;
            const near=pts.map(([x,y,t])=>({d:Math.hypot(mx-x,my-y),t})).sort((a,b)=>a.d-b.d)[0];
            if(near.d<(small?11:15))return pick(near.t);
            const t=nav.nearest((cy-my)/scale,(mx-cx)/scale,.36);
            if(t&&Math.hypot(mx-X(t.z),my-Y(t.x))<28)pick({...t,title:'自选地点',radius:.55});
        };
    }
    return {radar,chart};
};

// Small, depth-tested markers sit just above the stone. Only the active route
// and race need them, so the street is unobstructed for free play and photos.
window.createTrail=function(T,scene,nav){
    const group=new T.Group(), temp=new T.Object3D();
    group.name='花街引路';
    scene.add(group);
    const chevron=new T.Shape();
    chevron.moveTo(-.15,-.105);chevron.lineTo(0,.025);chevron.lineTo(.15,-.105);
    chevron.lineTo(.15,-.017);chevron.lineTo(0,.116);chevron.lineTo(-.15,-.017);chevron.closePath();
    const material=(color,alpha)=>new T.MeshBasicMaterial({
        color,transparent:true,opacity:alpha,depthWrite:false,side:T.DoubleSide,toneMapped:false
    });
    const steps=new T.InstancedMesh(new T.ShapeGeometry(chevron),material(0xffdb88,.86),16);
    steps.instanceMatrix.setUsage(T.DynamicDrawUsage);
    steps.renderOrder=4;steps.frustumCulled=false;group.add(steps);
    const halo=new T.Mesh(new T.RingGeometry(.82,.88,48),material(0xffd57c,.97));
    halo.rotation.x=-Math.PI/2;halo.renderOrder=4;group.add(halo);
    const band=new T.Mesh(new T.CylinderGeometry(.815,.815,.16,48,1,true),material(0xffb048,.18));
    group.add(band);
    function update(visible,p,path,target,time,race){
        group.visible=!!(visible&&target&&path.length>=2);
        if(!group.visible)return;
        steps.count=0;
        const gap=race?1.92:1.55;
        let until=1.1+(time*.9)%gap;
        for(let i=1;i<path.length&&steps.count<16;i++){
            const start=i>1?path[i-1]:p,dx=path[i].x-start.x,dz=path[i].z-start.z;
            const d=Math.hypot(dx,dz);
            if(d<.001)continue;
            temp.rotation.set(-Math.PI/2,Math.atan2(-dx,-dz),0,'YXZ');
            while(until<d&&steps.count<16){
                const x=start.x+dx*until/d,z=start.z+dz*until/d;
                const size=(race?1.3:1)*Math.min(1,(16-steps.count)*.22);
                if(Math.hypot(x-target.x,z-target.z)>.86){
                    temp.position.set(x,nav.ground(x,z)+.035,z);
                    temp.scale.setScalar(size);
                    temp.updateMatrix();
                    steps.setMatrixAt(steps.count++,temp.matrix);
                }
                until+=gap;
            }
            until-=d;
        }
        steps.instanceMatrix.needsUpdate=true;
        const h=nav.ground(target.x,target.z);
        halo.position.set(target.x,h+.035,target.z);
        band.position.set(target.x,h+.11,target.z);
        band.material.opacity=.22+.11*Math.sin(4.2*time);
        const radius=race?1.62:.74;
        halo.scale.setScalar(radius);band.scale.set(radius,1,radius);
    }
    return {update};
};
