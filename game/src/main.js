'use strict';
(async function main(){
    const $=id=>document.getElementById(id);
    const T=window.THREE;
    const touch=matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints>0;
    document.body.classList.toggle('touch',touch);
    const storage='yuexiu.flowerstreet.2027';
    const get=key=>{try{return JSON.parse(localStorage.getItem(storage+key))||{};}catch{return {};}};
    const set=(key,value)=>{try{localStorage.setItem(storage+key,JSON.stringify(value));return true;}catch{return false;}};
    const prior=get('.journey');
    const slots={day:'日间',dusk:'黄昏',night:'夜晚'};
    const levels={low:'流畅',medium:'均衡',high:'精细'};
    let mode=Object.hasOwn(slots,prior.mode)?prior.mode:'dusk';
    let quality=Object.hasOwn(levels,prior.quality)?prior.quality:touch?'low':'medium';
    let wantsSound=prior.sound===true,enabled=false;
    const icon=(name)=>'<svg aria-hidden="true"><use href="#i-'+name+'"/></svg>';
    const progress=(percent,label)=>{$('bar').style.width=percent+'%';$('status').textContent=label;};
    if(!('DecompressionStream'in window))throw Error('请用新版 Chrome、Edge 或 Safari 打开游戏。');
    progress(13,'铺开北京路与西湖路');
    const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance',alpha:false});
    renderer.outputEncoding=T.sRGBEncoding;
    renderer.info.autoReset=false;
    const canvas=renderer.domElement;
    canvas.setAttribute('aria-label','行花街三维游戏，可拖动环视');
    $('stage').append(canvas);
    const scene=new T.Scene();
    const camera=new T.PerspectiveCamera(57,innerWidth/innerHeight,.052,282);
    const nav=createNavigation();
    // The rig reaches 47 cm ahead, with the cup foot 4 mm above its origin.
    const counters={
        herbal:{x:34.41,z:88.01},
        sweet:{x:18.41,z:88.01},
        tea:{x:26.77,z:87.74,cart:true}
    };
    const common={THREE:T,scene,camera,renderer,nav,quality,counters};
    const world=await createWorld({...common,bytes:await unpack('world')});
    progress(51,'点亮花灯，打开骑楼');
    const people=await createPeople({...common,lighting:world.lighting,bytes:await unpack('people')});
    const life=await createLife({...common,bytes:await unpack('life')});
    const player=people.player,p=player.position;
    const drive=createDrive({...common,player,restore:prior.position});
    const ctrl=drive.control;
    const journey=createJourney(nav,prior);
    const {stops,save,chapters}=journey;
    const atlas=createAtlas(nav,stops,$('mini'));
    const trail=createTrail(T,scene,nav);
    const lens=createLens(common);
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    const lengthOf=path=>path.reduce((sum,t,i)=>sum+(i?dist(t,path[i-1]):0),0);
    const state={camera,player,speed:0,run:false,action:'',actionTime:0,carry:'',firstPerson:false,quality,mode};
    let elapsed=0,previous=0,nextMap=0,nextSave=2,context=null,lastHud='';
    let target=null,custom=null,way=[],nextPath=0,viewBefore=null,photoSubject=null;
    let fromWest=p.z<27.45,justVisited=null;
    const mainStop=()=>journey.nextMain(p.x,fromWest);
    let race=null,activeStop=null,selected=null,menu='',frozen=false,dirty=true;
    let hudHidden=false,screenTime=0,frames=0,fps=0,lastNotice;
    let photos=get('.roll');
    photos=Array.isArray(photos)?photos.slice(0,4).filter(t=>t&&Object.hasOwn(stops,t.key||'goats')&&
        typeof t.data==='string'&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(t.data)):[];
    const actionLength={photo:1.6,trade:1.25,wave:2.5,drink:3,serve:people.serveSeconds};
    const drinking=()=>state.action==='serve'||state.action==='drink';
    let teaExit=0, actionRate=1, cupMargin=0;
    function act(action){
        // Leave the errand and equipped item intact while both hands use the bowl.
        cupMargin=action==='serve'&&journey.inHand().item ? .48 : 0;
        state.action=action;state.actionTime=-cupMargin;
        teaExit=0;actionRate=1;state.takeAway=false;
    }
    function lowerCup(){
        if(state.action!=='serve'||teaExit)return;
        const t=state.actionTime;
        state.takeAway=Math.min(t,actionLength.serve-t)>=.5;
        // Walking away with the bowl brings it to the chest first. Never reach
        // back to a counter that is already behind the player.
        teaExit=t<actionLength.serve*.5 ? -1.6 : 1.6;
        if(state.takeAway)teaExit=-teaExit;
        if(!state.takeAway&&teaExit<0)actionRate=0;
    }
    function notice(message,type='flower',seconds=2.8){
        const el=$('toast');
        el.innerHTML=icon(type);el.append(document.createTextNode(message));el.hidden=false;
        clearTimeout(lastNotice);
        lastNotice=setTimeout(()=>{el.hidden=true;},seconds*1000);
    }
    function persist(){
        set('.journey',{...save,position:{x:p.x,z:p.z,yaw:ctrl.yaw},quality,mode,sound:wantsSound});
    }
    function resize(){
        camera.aspect=innerWidth/innerHeight;
        camera.updateProjectionMatrix();
        const budget=quality==='high'?2650000:quality==='medium'?1550000:765000;
        const ratio=Math.min(quality==='high'?2:1.5,devicePixelRatio||1,Math.sqrt(budget/(innerWidth*innerHeight)));
        renderer.setPixelRatio(ratio);renderer.setSize(innerWidth,innerHeight,false);
        lens.resize(quality);
        nextMap=0;dirty=true;
        if(menu==='map')requestAnimationFrame(paintChart);
    }
    function setQuality(q){
        if(!Object.hasOwn(levels,q))return;
        quality=state.quality=q;world.setQuality(q);people.setQuality(q);
        resize();persist();
    }
    function applyTimeSlot(slot){
        if(!Object.hasOwn(slots,slot))return;
        mode=state.mode=slot;world.setMode(mode);
        persist();dirty=true;
    }
    function sound(on){
        enabled=!!on;
        life.enable(enabled);
        $('sound').innerHTML=icon(enabled?'volume':'quiet');
        $('sound').setAttribute('aria-pressed',String(enabled));
    }
    function gesture(e){
        const toggle=e.target.closest?.('[data-do="audio"]')||e.code==='KeyV';
        if(wantsSound&&!enabled&&!toggle)sound(true);
        document.removeEventListener('keydown',gesture,true);
        document.removeEventListener('pointerdown',gesture,true);
    }
    document.addEventListener('keydown',gesture,true);
    document.addEventListener('pointerdown',gesture,true);
    function district(){
        if(p.z>86&&p.x>13&&p.x<40)return '北京路骑楼';
        if(p.z>62)return p.x>27?'千年古道':'北京路';
        if(p.z>35)return p.x< -6?'大佛古寺':'五羊花坛';
        if(p.z>25)return '西湖花市牌楼';
        if(p.z> -34)return '西湖路花市';
        if(p.z> -52)return '教育路';
        return '西湖路西';
    }
    function guide(on){
        if(on)lowerCup();
        drive.guide(on);
        document.querySelectorAll('[data-do="navigate"]').forEach(b=>b.classList.toggle('on',on));
        document.querySelector('.route-label').textContent=on?'停下':'带路';
        lastHud='';
    }
    function pathTo(t){
        if(!t)return [];
        const room=Math.min(.37,nav.clearance(p.x,p.z)-.02,nav.clearance(t.x,t.z)-.02);
        const withRoom=room>=.28?nav.route(p.x,p.z,t.x,t.z,room):[];
        return withRoom.length?withRoom:nav.route(p.x,p.z,t.x,t.z);
    }
    function refresh(force=false){
        const t=race?journey.path[race.index]:custom===false?null:custom||mainStop();
        if(t!==target){force=true;target=t;}
        if(!t){way=[];return;}
        if(force||(!ctrl.guide&&elapsed>nextPath)){
            way=pathTo(t);nextPath=elapsed+.42;
        }
        if(way.length>1){
            way[0]={x:p.x,z:p.z};
            while(way.length>2 && dist(p,way[1])<.06)way.splice(1,1);
        }
    }
    function startGuide(t){
        if(race){notice('挑战中请亲自跑完路线','flag');return;}
        if(t!==undefined)custom=t;
        refresh(true);
        if(!target){showMap();return;}
        if(way.length<2||dist(p,target)<.38){guide(false);return interact();}
        guide(true);life.cue('select');notice('正在带路，移动即可接管','compass',1.85);
    }
    function manual(){
        goingToRace=false;
        lowerCup();
        if(ctrl.guide)guide(false);
        if(drive.review)drive.orbit.enter();
    }
    function toggleGuide(){
        if(ctrl.guide){guide(false);return;}
        if(race){showRaceMenu();return;}
        startGuide();
    }
    function arrive(){
        guide(false);drive.halt();
        if(!target)return;
        if(!target.key){
            custom=null;notice('已到标记地点','pin');refresh(true);return;
        }
        const t=target;
        if(goingToRace&&t.key==='garden'){goingToRace=false;showRaceMenu();return;}
        if(Number.isFinite(t.lookX)){
            drive.aim(t);
        }
        life.cue('bell');notice('已到达 · '+t.label,'pin',1.6);
    }
    function updateGoal(){
        refresh();
        context=journey.nearby(p,target?.key);
        if(context?.key!==justVisited)justVisited=null;
        if(race){
            const station=journey.path[race.index];
            if(dist(p,station)<1.76){
                race.index++;life.cue('bell');lastHud='';
                if(race.index===journey.path.length)return finishRace(true);
                refresh(true);
            }
            if(race&&elapsed>=race.until)return finishRace(false);
            return;
        }
        const through=Math.abs(p.x)>1.24&&Math.abs(p.x)<5.98;
        const passed=fromWest?p.z>=32.55&&p.z<33.7:p.z<=27.45&&p.z>26.3;
        if(custom!==false&&save.stage===1&&through&&passed){
            if(journey.advance('gate')){
                if(custom?.key==='gate')custom=null;
                earned('双拱迎春 · 已穿过牌楼');
                refresh(true);
            }
        }
        if(save.stage===1&&(p.z<26.25||p.z>33.75))fromWest=p.z<30;
        if(ctrl.guide&&(way.length<2||!target||dist(p,target)<.24))arrive();
    }
    function earned(message,amount=0){
        life.cue('stamp');notice(message+(amount?'　+'+amount:''),amount?'coin':'flower',3.2);
        lastHud='';nextMap=0;persist();
    }
    function setContext(){
        const chapter=custom===false?null:chapters[save.stage];
        const area=district();
        const offerNext=!!(justVisited&&context?.key===justVisited&&chapter&&!custom&&custom!==false);
        const label=race||drinking()?'':context&&!ctrl.guide?offerNext?'带我去下一站':(
            context.key===chapter?.key&&context.key!=='gate'?chapter.action:
            context.price?'逛逛'+context.title:'看看'+context.title):'';
        const hand=journey.inHand();
        const id=[save.stage,save.coins,save.stamps.length,label,area,custom?.title,ctrl.guide,race?.index,hand.name,ctrl.first].join('|');
        if(lastHud===id)return;
        lastHud=id;
        $('money').textContent=save.coins;
        $('stamps').innerHTML=save.stamps.length+'<small>/'+Object.keys(stops).length+'</small>';
        $('district').textContent=area;
        $('context').hidden=!label;
        $('context').querySelector('button').dataset.do=offerNext?'navigate':'interact';
        $('verb').textContent=label;
        $('cargo').hidden=!hand.item;
        $('cargo').innerHTML=icon('bag')+hand.name;
        document.querySelector('.route-label').textContent=race?'挑战':ctrl.guide?'停下':'带路';
        $('chapter').textContent=race?'穿花快跑':custom?'地图标记':chapter?'阿嫲的花单':'自在行街';
        $('progress').innerHTML=(!custom&&!race?chapters:[]).map((_,i)=>'<i class="'+(i===save.stage?'active':i<save.stage?'done':'')+'"></i>').join('');
        $('mission').textContent=race?(race.index+1)+' / '+journey.path.length+'　'+target.label:custom?custom.title:chapter?.title||'花街任我行';
        $('guide').textContent=race?'跑到下一个金色路标':ctrl.guide?'正在带路 · 移动可接管':custom?'打开地图切换目的地':chapter?.hint||(save.stage<5?'从手札恢复花单':'收花印，或挑战穿花快跑');
        $('timer').hidden=!race;
        document.querySelectorAll('[data-do="view"]').forEach(b=>b.classList.toggle('on',ctrl.first));
    }
    const marker=new T.Vector3();
    const pin=$('target');
    const miniIcon=pin.querySelector('use');
    let side=false;
    function projectTarget(){
        if(!target||drive.review||(!race&&dist(p,target)<(target.radius||.85))){
            pin.hidden=true;return;
        }
        pin.hidden=false;
        const n=marker.set(target.x,.84,target.z);
        n.project(camera);
        const w=innerWidth,h=innerHeight;
        const compact=touch&&h<=550;
        const maxX=w*.5-40,minY=Math.min(167,h*.27),maxY=h-(compact?140:touch?166:91);
        let x=n.x*w*.5,y=h*.5-n.y*h*.5;
        const clipped=n.z>1||n.z< -1||Math.abs(x)>maxX||y<minY||y>maxY;
        let rotation=0;
        if(clipped){
            const dx=target.x-p.x,dz=target.z-p.z;
            const a=ctrl.yaw;
            const ax=Math.cos(a)*dx-Math.sin(a)*dz,ay=Math.sin(a)*dx+Math.cos(a)*dz;
            rotation=Math.atan2(ax,-ay);
            x=Math.sign(ax||1)*maxX;
            y=T.MathUtils.clamp(h*.5+Math.cos(rotation)*-h*.21,minY,maxY);
        }
        // On short touchscreens the radar is above the marker instead of below it.
        if(compact&&(x+w*.5<141||w*.5-x<210)){
            if(h<320)x=Math.sign(x||1)*Math.max(0,w*.5-154);
            y=T.MathUtils.clamp(y,178,Math.max(178,maxY));
        }else if(touch&&!compact&&x+w*.5<180){
            y=Math.min(y,h-338);
        }
        if(side!==clipped){
            miniIcon.setAttribute('href',clipped?'#i-compass':'#i-marker');
            pin.classList.toggle('side',clipped);side=clipped;
        }
        pin.firstElementChild.style.transform='rotate('+rotation+'rad)';
        pin.style.transform='translate3d('+Math.round(x+w/2)+'px,'+Math.round(y+Math.sin(elapsed*2.7)*3)+'px,0) translate(-50%,-55%)';
        const label=Math.max(1,Math.round(lengthOf(way)||dist(p,target)))+' 米';
        if($('distance').textContent!==label)$('distance').textContent=label;
    }
    const quietPanel=name=>!!name&&!['talk','result','finish','bag'].includes(name);
    function showPanel(name,html,style=''){
        menu=name;
        const dialog=$('dialog');
        dialog.className=style;
        dialog.innerHTML='<button data-do="close" class="round close" aria-label="关闭">'+icon('close')+'</button>'+html;
        dialog.scrollTop=0;
        $('overlay').hidden=false;
        $('hud').hidden=true;$('photo').hidden=true;
        drive.halt();
        releasePointers();
        life.pause(quietPanel(name));
        if(name==='talk')life.cue('talk');
    }
    function close(){
        menu='';
        $('overlay').hidden=true;
        $('dialog').replaceChildren();
        $('hud').hidden=ctrl.photo||hudHidden;
        $('photo').hidden=!ctrl.photo;
        drive.halt();life.pause(false);previous=performance.now();dirty=true;
        if(ctrl.guide)refresh(true);
    }
    const actionButton=(doWhat,text,type='secondary',symbol='')=>
        '<button class="'+type+'" data-do="'+doWhat+'">'+(symbol?icon(symbol):'')+text+'</button>';
    const actions=content=>'<div class="actions">'+content+'</div>';
    const header=(name,heading,symbol='flower')=>'<div class="eyebrow">'+icon(symbol)+name+'</div><h2>'+heading+'</h2>';
    const optionRow=(title,choices,current,prefix)=>'<div class="row"><span>'+title+'</span><div class="switch">'+
        Object.entries(choices).map(([k,v])=>actionButton(prefix+k,v,current===k?'selected':'')).join('')+'</div></div>';
    function pause(){
        if(ctrl.photo)return leavePhoto();
        const keys=touch?'<p>左手摇杆移动，右手滑动环视。轻点路面前往该处，点小地图选目的地。靠近花档即可互动。</p>':
            '<div class="keylist">'+[['WASD','移动'],['Shift','跑步'],['拖动','环视'],['滚轮','镜头远近'],['E','互动'],['F','拍照'],['C','切换视角'],['空格','挥手'],['R','带路或停止'],['M','地图'],['J','花市手札'],['H','隐藏界面'],['B','行囊'],['G','相册']].map(([key,label])=>'<span><kbd>'+key+'</kbd> '+label+'</span>').join('')+'</div>';
        showPanel('pause',header('广州越秀 · 丁未羊年','歇一歇')+
            optionRow('天色',slots,mode,'time-')+optionRow('画质',levels,quality,'level-')+
            '<div class="row"><span>街声与音乐</span><button data-do="audio" class="minor">'+icon(enabled?'volume':'quiet')+(enabled?'已开启':'已关闭')+'</button></div>'+
            keys+'<p class="fine">轻点路面也能步行。进度和相片仅保存在当前浏览器。街景为 2027 年花市三维概念设计。</p>'+
            actions(actionButton('reset','重新开始','minor')+actionButton('full','全屏','secondary','screen')+actionButton('close','继续行街','primary','go')));
    }
    function confirmReset(){
        showPanel('reset',header('本地存档','重新行一次花街？')+
            '<p>角色将回到北京路。花单、花印、花钱、行囊、计时成绩和本机的游戏相册都会清空。</p>'+
            actions(actionButton('pause','取消')+actionButton('erase','清空并重来','primary')));
    }
    const tabs=name=>'<nav class="tabbar">'+[
        ['map','地图','map'],['journal','手札','book'],['bag','行囊','bag'],['album','相册','album']
    ].map(([id,title,svg])=>actionButton(id,title,name===id?'active':'',svg)).join('')+'</nav>';
    function paintChart(){
        const area=$('plan');
        if(!area||menu!=='map')return;
        const path=selected?pathTo(selected):[];
        atlas.chart(area,p,ctrl.yaw,selected,save.stamps,path,t=>{selected=t;mapDetail();});
    }
    function mapDetail(){
        const t=selected,main=mainStop();
        const here=main&&t.key===main.key;
        const route=pathTo(t);
        const meters=Math.round(lengthOf(route));
        const active=here?chapters[save.stage]:null;
        const choices=Object.values(stops).map(a=>'<option value="'+a.key+'" '+(a.key===t.key?'selected':'')+'>'+a.label+'</option>');
        const text=active?.text||t.line||'已选中可到达的街面。沿小地图上的青绿色路线步行，或让角色带路。';
        $('detail').innerHTML='<div class="eyebrow">'+icon(here?'flower':'pin')+(here?'阿嫲的花单':t.key?save.stamps.includes(t.key)?'已盖花印':'尚未盖印':'自由探索')+'</div>'+
            '<h3>'+(t.label||t.title)+'</h3><div class="fact">'+icon('run')+(route.length?'步行约 '+meters+' 米':'这段路暂时不通')+'</div>'+
            '<p>'+text+'</p><select id="where" aria-label="选目的地">'+(!t.key?'<option selected disabled>自选地点</option>':'')+choices.join('')+'</select>'+
            actions(actionButton('track','标记')+actionButton('take','带我去','primary','compass'))+
            '<div class="row">'+actionButton('main-route',main?'跟随花单':'继续探索','minor','flower')+actionButton('roam','自由行走','minor')+'</div>';
        if(!route.length){
            $('detail').querySelectorAll('[data-do="track"],[data-do="take"]').forEach(b=>b.disabled=true);
        }
        $('where').onchange=e=>{
            const key=e.target.value;
            selected=main?.key===key?main:stops[key];
            mapDetail();
        };
        requestAnimationFrame(paintChart);
    }
    function showMap(t){
        if(race)return showRaceMenu();
        selected=t||target||stops.gate;
        showPanel('map',tabs('map')+
            '<div class="mapLayout"><div class="mapArea"><canvas id="plan" aria-label="点选街面或地标"></canvas>'+
            '<div class="legend"><span><i></i>花印</span><span><i style="background:#76ecc1"></i>路线</span><span>点选目的地</span></div></div>'+
            '<div class="detail" id="detail"></div></div>','wide');
        mapDetail();
    }
    function journal(){
        if(race)return showRaceMenu();
        const ch=chapters[save.stage];
        const stamps=Object.values(stops).map(s=>actionButton('poi-'+s.key,s.title,'listing'+(save.stamps.includes(s.key)?' got':''),'flower')).join('');
        const score=save.best?'　最快 '+save.best.toFixed(2)+' 秒':'';
        showPanel('journal',tabs('journal')+'<div class="store">'+
            header(ch?'阿嫲的花单　'+(save.stage+1)+' / 5':'花单已集齐',ch?.title||'羊城好意头')+
            '<p>'+(ch?.text||'年桔已送到莲香楼。拿着如意风车继续逛，试试集齐十八枚花印。')+'</p>'+
            actions((ch?actionButton('main-route','跟随花单','primary','compass'):'')+actionButton('challenge','穿花快跑'+score,'secondary','flag')+actionButton('roam','自由行走','minor'))+
            '<div class="row"><h3>花街印记</h3><div class="fact">'+save.stamps.length+' / '+Object.keys(stops).length+'</div></div>'+
            '<p class="fine">初访盖印可得 8 枚花钱。点印记可在地图中查看位置。</p><div class="stampGrid">'+stamps+'</div></div>','wide');
    }
    function showAlbum(){
        const cards=photos.map((photo,i)=>'<figure><img alt="花街留影" src="'+photo.data+'">'+
            '<figcaption>'+((photo.key&&stops[photo.key]?.title)||'行花街')+
            '<a class="minor" download="Yuexiu-2027-'+(i+1)+'.jpg" href="'+photo.data+'">'+icon('download')+'保存相片</a></figcaption></figure>');
        showPanel('album',tabs('album')+'<div class="store">'+header('本机相册','花街留影','camera')+
            (cards.length?'<p class="fine">保留最近四张相片，点击保存可下载原尺寸照片。</p><div class="albumGrid">'+cards.join('')+'</div>':'<p>还没有照片。走近五羊、花档或茶楼，举起相机拍下你的花市。</p>')+
            actions(actionButton('photo','去拍照','primary','camera'))+'</div>','wide');
    }
    function showBag(){
        if(ctrl.photo)leavePhoto();
        if(race)return showRaceMenu();
        const holding=save.stage===3||save.stage===4;
        const items=save.bag.map(k=>actionButton('equip-'+k,journey.inventory[k].name,
            'secondary'+(save.equipped===k?' chosen':''),save.equipped===k?'check':'bag')).join('');
        const colors=Object.entries(journey.coats).map(([id,[label,min]])=>{
            const locked=save.stamps.length<min;
            const attr=locked?'disabled':'data-do="coat-'+id+'"';
            return '<button '+attr+' class="fabric '+id+(id===save.coat?' chosen':'')+'">'+
                '<i></i>'+label+(locked?'<small>'+min+' 印</small>':'')+'</button>';
        }).join('');
        showPanel('bag',header('花街行囊　·　'+save.coins+' 枚花钱','随身年货','bag')+
            '<p>'+(holding?'双手捧着年桔，送到莲香楼后即可换拿物品。':items?'点选随身物品，再点一次可收起。':'到花档挑一盆年花，或选一把转运风车。')+'</p>'+
            '<div class="items">'+items+'</div><div class="row"><h3>绣花短褂</h3><span class="fact">'+
            icon('flower')+save.stamps.length+' 枚花印</span></div><div class="fabrics">'+colors+'</div>'+
            actions(actionButton('journal','查看手札','secondary','book')+actionButton('close','继续行街','primary','go')),'talk bag');
        if(holding)$('dialog').querySelectorAll('[data-do^="equip-"]').forEach(b=>b.disabled=true);
        dirty=true;
    }
    function interact(){
        if(race)return;
        if(justVisited&&context?.key===justVisited&&chapters[save.stage]&&custom===null)return startGuide();
        if(!context){
            if(target&&dist(p,target)<.7&&!target.key){custom=null;refresh(true);}
            else notice('靠近花档或地标再互动','pin');
            return;
        }
        if(drinking())return;
        guide(false);drive.halt();activeStop=context;
        const t=activeStop,k=t.key,main=chapters[save.stage]?.key===k;
        drive.aim(t);dirty=true;
        if(main&&k==='goats')return enterPhoto(t);
        const tip=journey.stamp(k);
        if(tip){life.cue('stamp');persist();lastHud='';}
        let options=actionButton('close','再逛逛');
        let note=tip?'收下「'+t.title+'」花印，花钱 +8':'花钱余额　'+save.coins;
        const holding=save.stage===3||save.stage===4;
        if(main&&k==='tea')options+=actionButton('deliver','交给阿嫲','primary','flower');
        else if(main&&k==='garden')options+=actionButton('ribbon','系上红绸','primary','flower');
        else if(main&&k==='gate')options+=actionButton('through','穿过拱门','primary','go');
        else if(t.price){
            const cost=journey.price(k);
            if(!cost&&main){
                options+=actionButton('buy','包好已买的年桔','primary','flower');
            }else if(!cost){
                note+=holding&&k==='citrus'?' · 正捧着年桔':' · 已收入行囊';
                options+=actionButton('bag','查看行囊','primary','bag');
            }else if(save.coins>=cost+(k==='citrus'?0:journey.reserve())){
                if(holding&&t.item)note+=' · 先存入行囊';
                options+=actionButton('buy',t.product+'　'+t.price,'primary','coin');
            }else{
                note+=' · '+(save.coins>=t.price?'记得预留买年桔的 28 枚花钱':'集花印或跑花街可赚花钱');
                options+=actionButton('journal','查看手札','primary','book');
            }
        }else{
            if(k==='garden')options+=actionButton('challenge','跑花街','secondary','flag');
            options+=actionButton('photo','拍张照片','primary','camera');
        }
        const line=(k==='garden'&&!main)?'西湖路行到这里就和教育路相遇了。抬头看看，灯亭顶上开着木棉花。':t.line;
        showPanel('talk',header(t.vendor,t.label)+
            '<p>'+line+'</p><div class="fact">'+icon('flower')+note+'</div>'+actions(options),'talk');
    }
    function finishTalk(type){
        const t=activeStop;
        if(menu!=='talk'||!t)return;
        const oldStage=save.stage;
        close();activeStop=null;
        if(custom?.key===t.key)custom=null;
        if(type==='through')return startGuide(null);
        act('trade');
        if(type==='buy'){
            const cost=journey.price(t.key);
            if(!journey.purchase(t.key))return;
            life.cue(t.item?'earn':'tea');
            if(counters[t.key]){
                state.counter=counters[t.key];
                act('serve');
            }
            notice(cost?(t.item?'已买下':'尝了')+t.product+'　−'+cost:'已包好年桔','coin');
        }
        if(type==='ribbon'&&journey.advance('garden'))earned('桔枝系好了 · 回莲香楼吧');
        if(type==='deliver'&&journey.advance('tea')){
            life.cue('finish');
            showPanel('finish',header('阿嫲的花单 · 五项完成','花开富贵，岁岁如意')+
                '<p>阿嫲把年桔放在窗边，给你递来一把风车。「新年行好运，得闲返来饮茶！」</p>'+
                '<div class="fact">'+icon('coin')+'花钱 +66　·　获得如意风车</div>'+
                actions(actionButton('journal','看花印')+actionButton('close','继续行街','primary','go')));
        }
        if(save.stage!==oldStage)justVisited=t.key;
        persist();refresh(true);lastHud='';
    }
    function showRaceMenu(){
        if(race){
            showPanel('race',header('穿花快跑','挑战进行中','flag')+
                '<p>跑过七个标记点到达北京路口。移动时自动跑步，暂停时计时停止。</p>'+
                actions(actionButton('stop-race','退出挑战')+actionButton('close','继续','primary')));
            return;
        }
        const here=dist(p,stops.garden)<2.35;
        showPanel('race',header('木棉灯亭　—　北京路口','穿花快跑','flag')+
            '<p>从木棉灯亭出发，穿过花街和牌楼，在 46 秒内跑完七个金色路标。途中自动加速，请亲自掌握方向。</p>'+
            '<div class="fact">'+icon('coin')+'完成得 38 枚花钱'+(save.best?'　最佳 '+save.best.toFixed(2)+' 秒':'')+'</div>'+
            actions(actionButton('close','返回')+actionButton(here?'run-race':'to-race',here?'开始挑战':'带我去起点','primary','go')));
    }
    let goingToRace=false;
    function startRace(){
        if(dist(p,stops.garden)>2.35)return;
        close();
        if(ctrl.photo)leavePhoto();
        custom=null;guide(false);goingToRace=false;
        // Release the pavilion interaction before facing the first checkpoint.
        drive.orbit.reset();
        ctrl.yaw=Math.PI-.19;ctrl.pitch=.139;
        player.rotation.y=ctrl.yaw;
        race={index:0,start:elapsed,until:elapsed+46};
        refresh(true);lastHud='';
        life.cue('sprint');notice('出发 · 依次穿过金色路标','flag',1.8);
    }
    function endRace(){
        race=null;goingToRace=false;lastHud='';refresh(true);
        if(menu)close();
        notice('已回到花街','flower');
    }
    function finishRace(won){
        const seconds=elapsed-race.start;
        if(won){
            save.coins+=38;
            if(!save.best||seconds<save.best)save.best=seconds;
            persist();
        }
        life.cue(won?'finish':'error');
        race=null;lastHud='';refresh(true);
        showPanel('result',header('穿花快跑',won?'冲线成功':'时间到','flag')+
            '<p>'+(won?'本次用时 '+seconds.toFixed(2)+' 秒，收下 38 枚花钱。':'沿着小地图上的路线过弯，下一次会更快。')+'</p>'+
            actions(actionButton('challenge','再来一次')+actionButton('close','继续行街','primary')));
    }
    function enterPhoto(t){
        if(race)return;
        if(menu)close();
        if(ctrl.photo)return;
        manual();drive.halt();
        photoSubject=t||context;
        viewBefore={yaw:ctrl.yaw,pitch:ctrl.pitch};
        ctrl.photo=true;ctrl.zoom=55;
        if(photoSubject)drive.aim(photoSubject,true);
        $('photoName').textContent=photoSubject?.label||district();
        $('hud').hidden=true;$('photo').hidden=false;
        $('toast').hidden=true;dirty=true;
    }
    function leavePhoto(){
        if(viewBefore)Object.assign(ctrl,viewBefore);
        ctrl.photo=false;viewBefore=null;photoSubject=null;
        $('photo').hidden=true;$('hud').hidden=hudHidden;
        dirty=true;
    }
    function aligned(){
        if(!photoSubject)return false;
        const t=photoSubject;
        const test=marker.set(t.lookX,t.key==='goats'?2.15:1.75,t.lookZ).project(camera);
        return test.z>0&&test.z<1&&Math.abs(test.x)<.75&&Math.abs(test.y)<.8&&dist(p,t)<=t.radius;
    }
    function shutter(){
        if(!ctrl.photo||menu)return;
        const progress=photoSubject?.key==='goats'&&save.stage===0;
        const good=aligned();
        if(progress&&!good){
            drive.aim(photoSubject,true);
            life.cue('select');return;
        }
        draw(0);
        const data=canvas.toDataURL('image/jpeg',.915);
        photos.unshift({data,key:good?photoSubject.key:null});
        photos=photos.slice(0,4);
        const saved=set('.roll',photos);
        $('flash').animate([{opacity:1},{opacity:0}],{duration:380,easing:'ease-out'});
        life.cue('photo');
        if(good)journey.stamp(photoSubject.key);
        if(custom?.key===photoSubject?.key)custom=null;
        leavePhoto();act('photo');
        if(progress&&good){
            journey.advance('goats');
            justVisited='goats';
            earned(saved?'五羊留影完成 · 相片已收进相册':'五羊留影完成 · 本页暂存，请从相册下载');
        }else notice(saved?'相片已收进手札':'相片暂存在本页，可从相册下载','camera');
        persist();refresh(true);lastHud='';
    }
    function toggleView(){
        drive.orbit.enter();
        ctrl.first=!ctrl.first;ctrl.pitch=.069;
        nextMap=0;lastHud='';
        notice(ctrl.first?'第一人称':'第三人称','person',1.45);
    }
    function fullscreen(){
        const promise=document.fullscreenElement?document.exitFullscreen?.():document.documentElement.requestFullscreen?.();
        if(!promise){close();notice('可使用浏览器菜单进入全屏','screen');return;}
        promise.then(()=>close()).catch(()=>{close();notice('浏览器未允许全屏','screen');});
    }
    function dispatch(key){
        if(!key)return;
        if(key==='audio'){
            wantsSound=!enabled;sound(wantsSound);persist();
            if(menu==='pause')pause();
            if(enabled)life.cue('select');
            return;
        }
        if(key==='close'){
            if(menu)close();else if(ctrl.photo)leavePhoto();else pause();
            return;
        }
        if(key.startsWith('level-')){setQuality(key.slice(6));pause();return;}
        if(key.startsWith('time-')){applyTimeSlot(key.slice(5));pause();return;}
        if(key.startsWith('poi-'))return showMap(stops[key.slice(4)]);
        if(key==='map'||key==='objective')return showMap();
        if(key==='journal')return journal();
        if(key==='album')return showAlbum();
        if(key==='bag')return showBag();
        if(menu==='bag'&&key.startsWith('equip-')){
            const k=key.slice(6);
            if(save.bag.includes(k)&&save.stage!==3&&save.stage!==4){
                save.equipped=save.equipped===k?'':k;
                persist();life.cue('select');showBag();
            }
            return;
        }
        if(menu==='bag'&&key.startsWith('coat-')){
            const k=key.slice(5);
            if(Object.hasOwn(journey.coats,k)&&save.stamps.length>=journey.coats[k][1]){
                save.coat=k;persist();life.cue('select');showBag();
            }
            return;
        }
        if(key==='pause')return pause();
        if(key==='full')return fullscreen();
        if(key==='reset')return confirmReset();
        if(key==='erase'&&menu==='reset'){
            try{localStorage.removeItem(storage+'.journey');localStorage.removeItem(storage+'.roll');}catch{}
            resetting=true;location.reload();return;
        }
        if(key==='track'||key==='take'||key==='main-route'||key==='roam'){
            close();if(ctrl.photo)leavePhoto();guide(false);goingToRace=false;
            custom=key==='roam'?false:key==='main-route'||selected?.via||selected===mainStop()?null:selected;
            refresh(true);lastHud='';nextMap=0;
            if(key==='take')startGuide();
            else notice(key==='roam'?'自由行走 · 手札里可随时恢复花单':key==='track'?'已标记 · '+(custom?.title||selected.title):'跟随阿嫲的花单','map');
            return;
        }
        if(key==='challenge')return showRaceMenu();
        if(key==='to-race'){
            close();if(ctrl.photo)leavePhoto();
            goingToRace=true;return startGuide(stops.garden);
        }
        if(key==='run-race')return startRace();
        if(key==='stop-race')return endRace();
        if(key==='photo')return enterPhoto();
        if(key==='snap')return shutter();
        if(key==='in'||key==='out')return drive.zoom(key==='in'?-.18:.18);
        if(['buy','ribbon','through','deliver'].includes(key))return finishTalk(key);
        if(menu||ctrl.photo)return;
        if(key==='run'){
            ctrl.running=!ctrl.running;document.querySelector('[data-do="run"]').classList.toggle('on',ctrl.running);
        }
        if(key==='view')toggleView();
        if(key==='navigate')toggleGuide();
        if(key==='interact')interact();
        if(key==='wave'){act('wave');life.cue('talk');}
    }
    const hotkeys={
        KeyE:'interact',KeyF:'photo',KeyC:'view',KeyR:'navigate',KeyM:'map',KeyJ:'journal',KeyV:'audio',
        Escape:'close',Space:'wave',KeyP:'pause',Tab:'journal',KeyG:'album',KeyB:'bag'
    };
    const movement=['KeyA','KeyW','KeyS','KeyD','ShiftLeft','ShiftRight','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
    document.addEventListener('keydown',e=>{
        if(e.metaKey||e.ctrlKey||e.altKey||e.isComposing)return;
        const code=e.code;
        if(code==='Escape'){e.preventDefault();if(!e.repeat)dispatch('close');return;}
        if(menu){
            if(e.target.tagName==='SELECT')return;
            if((code==='KeyP'&&menu==='pause')||(code==='KeyM'&&menu==='map')||
                (['Tab','KeyJ'].includes(code)&&menu==='journal')||(code==='KeyG'&&menu==='album')||
                (code==='KeyB'&&menu==='bag')){
                if(!e.repeat)close();
                e.preventDefault();
            }else if(!e.repeat&&menu==='talk'&&(code==='KeyE'||code==='Enter')){
                $('dialog').querySelector('.primary')?.click();e.preventDefault();
            }
            return;
        }
        if(movement.includes(code)){
            e.preventDefault();
            if(!ctrl.photo&&(code.startsWith('Key')||code.startsWith('Arrow')))manual();
            if(!ctrl.photo||code.startsWith('Arrow'))ctrl.keys.add(code);
            return;
        }
        if(e.repeat)return;
        if(ctrl.photo){
            if(['Space','Enter','KeyF','KeyE'].includes(code)){e.preventDefault();shutter();}
            if(code==='Equal'||code==='Minus')drive.zoom(code==='Equal'?-.14:.14);
            return;
        }
        if(code==='KeyH'){hudHidden=!hudHidden;$('hud').hidden=hudHidden;return;}
        if(code==='KeyQ'){drive.orbit.reset();return;}
        if(code==='KeyI'){$('perf').hidden=!$('perf').hidden;return;}
        const key=hotkeys[code];
        if(key){e.preventDefault();dispatch(key);}
    });
    document.addEventListener('keyup',e=>ctrl.keys.delete(e.code));
    document.addEventListener('click',e=>{
        const trigger=e.target.closest('[data-do]');
        if(trigger){trigger.blur();dispatch(trigger.dataset.do);}
        else if(e.target===$('overlay'))close();
    });
    const stick=$('stick'),handle=$('handle');
    const contacts=new Map();
    let stickId=null,pinch=0;
    function centerStick(){
        stickId=null;ctrl.stickX=ctrl.stickY=0;handle.style.transform='';
    }
    function releasePointers(){centerStick();contacts.clear();pinch=0;}
    function thumb(e){
        const r=stick.getBoundingClientRect(),size=r.width*.329;
        const dx=(e.clientX-r.left-r.width/2)/size,dz=(e.clientY-r.top-r.height/2)/size;
        const k=Math.hypot(dx,dz),gain=k>.115?1/Math.max(1,k):0;
        ctrl.stickX=dx*gain;ctrl.stickY=dz*gain;
        handle.style.transform='translate('+ctrl.stickX*size+'px,'+ctrl.stickY*size+'px)';
    }
    stick.addEventListener('pointerdown',e=>{
        if(stickId!==null)return;
        manual();stickId=e.pointerId;stick.setPointerCapture(stickId);thumb(e);
    });
    stick.addEventListener('pointermove',e=>{if(stickId===e.pointerId)thumb(e);});
    for(const ev of ['pointerup','pointercancel','lostpointercapture'])stick.addEventListener(ev,e=>{
        if(stickId===e.pointerId)centerStick();
    });
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    canvas.addEventListener('pointerdown',e=>{
        if(menu)return;
        canvas.setPointerCapture(e.pointerId);
        contacts.set(e.pointerId,{x:e.clientX,y:e.clientY,moved:e.button!==0,total:0,t:performance.now()});
        if(contacts.size>1)for(const contact of contacts.values())contact.moved=true;
    });
    canvas.addEventListener('pointermove',e=>{
        const a=contacts.get(e.pointerId);if(!a||menu)return;
        const dx=e.clientX-a.x,dy=e.clientY-a.y;
        a.x+=dx;a.y+=dy;a.total+=Math.hypot(dx,dy);
        if(a.total>5)a.moved=true;
        if(contacts.size>=2){
            const [b,c]=Array.from(contacts.values()),d=Math.hypot(b.x-c.x,b.y-c.y);
            if(pinch>15&&d>15)drive.zoom(Math.log(pinch/d));
            pinch=d;
        }else if(a.moved){
            drive.look(dx*(e.pointerType==='touch'?1.56:1),dy*(e.pointerType==='touch'?1.56:1));
        }
    });
    canvas.addEventListener('pointerup',e=>{
        const a=contacts.get(e.pointerId);
        contacts.delete(e.pointerId);pinch=0;
        if(!a||a.moved||performance.now()-a.t>440||menu||ctrl.photo||race||drive.review)return;
        const pos=drive.pointOnGround(e.clientX,e.clientY);
        if(pos&&dist(p,pos)>.45){
            const near=journey.nearby(pos,target?.key);
            startGuide(near||{...pos,title:'自选地点',radius:.51});
        }
    });
    for(const ev of ['pointercancel','lostpointercapture'])canvas.addEventListener(ev,e=>{
        contacts.delete(e.pointerId);pinch=0;
    });
    canvas.addEventListener('wheel',e=>{
        e.preventDefault();if(!menu)drive.zoom(T.MathUtils.clamp(e.deltaY*.001,-.24,.24));
    },{passive:false});
    window.addEventListener('resize',resize);
    let resetting=false;
    function loseFocus(){
        drive.halt();releasePointers();
        if(!resetting)persist();
        life.pause(true);frozen=true;
    }
    function regainFocus(){
        if(document.hidden)return;
        frozen=false;previous=performance.now();life.pause(quietPanel(menu));dirty=true;
    }
    window.addEventListener('blur',loseFocus);
    window.addEventListener('focus',regainFocus);
    window.addEventListener('pagehide',loseFocus);
    window.addEventListener('pageshow',regainFocus);
    document.addEventListener('visibilitychange',()=>document.hidden?loseFocus():regainFocus());
    canvas.addEventListener('webglcontextlost',e=>{
        e.preventDefault();loseFocus();
        $('loading').hidden=false;$('loading').classList.remove('out');
        progress(90,'正在恢复画面');
    });
    canvas.addEventListener('webglcontextrestored',()=>{
        regainFocus();$('loading').hidden=true;
    });
    function draw(dt){
        ctrl.tracing=!!race;
        const t=state.actionTime;
        state.arms=ctrl.first&&!ctrl.photo&&!drive.review&&drinking()&&t>=0&&t<=actionLength[state.action];
        const serving=state.action==='serve'&&!teaExit;
        drive.position(dt,menu==='bag',serving?state.counter:null,
            serving&&t>actionLength.serve-.14,!!teaExit,serving?Math.min(t,actionLength.serve-t):0);
        state.speed=ctrl.speed;state.run=ctrl.speed>2.05;
        state.carry=journey.inHand().item;state.coat=save.coat;
        state.firstPerson=ctrl.obstructed||drive.review;
        people.update(dt,elapsed,state);
        life.update(dt,elapsed,state);
        trail.update(!drive.review&&!ctrl.photo&&!hudHidden&&(ctrl.guide||race||custom)&&!menu,p,way,target,elapsed,!!race);
        renderer.info.reset();
        world.update(camera,elapsed);
        lens.draw(mode);
    }
    const stats={fps:0,triangles:0,draws:0,frames:0};
    function paintHud(){
        if(ctrl.photo){
            const mission=save.stage===0&&photoSubject?.key==='goats';
            const hint=mission&&!aligned()?'五羊偏离画面 · 按快门重新对准':touch?'滑动取景 · 双指缩放':'拖动取景 · 滚轮缩放 · 空格拍摄';
            if($('photoStatus').textContent!==hint)$('photoStatus').textContent=hint;
            return;
        }
        if(menu||hudHidden)return;
        setContext();projectTarget();
        if(race)$('timer').textContent=Math.max(0,race.until-elapsed).toFixed(2)+' s';
        if(elapsed>=nextMap){atlas.radar(p,ctrl.yaw,target,way,save.stamps);nextMap=elapsed+.062;}
    }
    function frame(stamp){
        requestAnimationFrame(frame);
        if(frozen)return;
        const paused=menu&&menu!=='talk'&&menu!=='bag';
        if(paused&&!dirty){previous=stamp;return;}
        const dt=paused?0:Math.min(.075,Math.max(0,(stamp-previous)*.001));
        previous=stamp;dirty=false;
        elapsed+=dt;
        let ready=true;
        if(state.action==='serve'&&!teaExit){
            if(state.actionTime<=0)ready=drive.approach(dt,state.counter);
            if(!menu)updateGoal();
        }else if(!menu){
            drive.tick(dt,way,race);
            if(!ctrl.photo&&!drive.review)updateGoal();
        }
        if(state.action){
            if(state.takeAway&&state.action==='serve'&&Math.min(state.actionTime,actionLength.serve-state.actionTime)>=1.39){
                // The central three seconds share the ordinary grip and lip anchor.
                state.action='drink';
                state.actionTime-=(actionLength.serve-actionLength.drink)*.5;
                teaExit=state.actionTime<1.5 ? -1.6 : 1.6;
            }
            if(teaExit)actionRate+=(teaExit-actionRate)*(1-Math.exp(-dt*22));
            const prev=state.actionTime;
            state.actionTime+=dt*actionRate;
            if(!ready)state.actionTime=Math.min(0,state.actionTime);
            if(!teaExit&&state.action==='serve'&&prev<actionLength.serve-.535&&state.actionTime>=actionLength.serve-.535)life.cue('porcelain');
            if(state.actionTime < -cupMargin||state.actionTime>actionLength[state.action]+cupMargin){
                act('');
            }
        }
        draw(dt);paintHud();
        frames++;stats.frames++;
        if(stamp-screenTime>=900){
            fps=Math.round(1000*frames/(stamp-screenTime));
            Object.assign(stats,{fps,triangles:renderer.info.render.triangles,draws:renderer.info.render.calls});
            if(!$('perf').hidden)$('perf').textContent=fps+' FPS  ·  '+(stats.triangles/1e4).toFixed(1)+' 万面  ·  '+people.visible+' 人  ·  '+canvas.width+' × '+canvas.height;
            screenTime=stamp;frames=0;
        }
        if(elapsed>=nextSave&&!resetting){persist();nextSave=elapsed+4;}
    }
    progress(78,'请街坊入场');
    world.setMode(mode);world.setQuality(quality);resize();
    refresh(true);updateGoal();
    draw(1/60);
    $('hud').hidden=false;paintHud();
    progress(100,'花市开锣');
    window.HX={
        THREE:T,scene,camera,renderer,orbit:drive.orbit,applyTimeSlot,setQuality,
        togglePerf(on){$('perf').hidden=on===undefined?!$('perf').hidden:!on;},
        nav,world,people,player,stats,
        get quality(){return quality;},get timeSlot(){return mode;},
        get game(){
            return {stage:save.stage,stamps:[...save.stamps],coins:save.coins,carry:state.carry,
                x:p.x,z:p.z,yaw:ctrl.yaw,speed:ctrl.speed,area:district(),following:ctrl.guide,
                goal:target?.key||target?.label,context:context?.key,first:ctrl.first,photo:ctrl.photo,
                pictures:photos.length,menu,muted:!enabled,race:race?.index,best:save.best,
                bag:[...save.bag],coat:save.coat,route:way.map(t=>[t.x,t.z]),paused:frozen||!!menu};
        }
    };
    requestAnimationFrame(()=>{
        $('loading').classList.add('out');
        setTimeout(()=>{$('loading').hidden=true;},450);
        screenTime=previous=performance.now();
        requestAnimationFrame(frame);
    });
})().catch(error=>{
    console.error(error);
    document.getElementById('status').textContent='无法进入花街。请使用支持 WebGL 的新版浏览器，开启硬件加速后刷新。'+error.message;
});
