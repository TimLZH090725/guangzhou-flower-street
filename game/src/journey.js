'use strict';
// Five linked errands, optional conversations and a foot race share real stops.
window.createJourney = function (nav, previous) {
    const notes={
        goats:['五羊献穗','迎春花坛','五羊衔穗的传说，给广州留下了羊城的名字。今年把稻穗和羊角一起做进花坛。'],
        gate:['西湖花市','羊角牌楼','抬头看，两道金色羊角勾住了骑楼山墙。穿过任意一边的拱门，就到了西湖路。'],
        orchid:['蝴蝶兰档','兰档 · 兰姨','花瓣一对对张开，像蝴蝶落在枝头。带回家搁在有散射光的窗边就好。',38,'蝴蝶兰','orchid'],
        citrus:['年桔档','花农 · 添叔','挑年桔，看看果子圆不圆、叶子精神不精神。桔同吉谐音，过年讨个好意头！',28,'年桔','citrus'],
        garden:['木棉灯亭','花市花艺师','木棉是广州的市花。灯亭顶上开着一朵，找得到吗？给你一条红绸，系在桔枝上。'],
        tea:['莲香楼','茶楼 · 阿嫲','来啦！茶已经冲好，先吃件点心。你细个嗰阵，每次行完花街都要来这里坐一坐。',8,'一盅两件'],
        heritage:['千年古道','古道玻璃窗','隔着脚下的玻璃，看看不同年代的路面。北京路有些地方，今天和很早以前的人走的是同一条街。'],
        water:['铜壶滴漏','北京路街心','铜壶让水慢慢落下，古人由此计时。春节的花街再热闹，壶里的水还是一滴一滴地走。'],
        temple:['大佛古寺','惠福东路一带','走到西湖路南侧，隔着花树看层叠的瓦檐。夜里灯一亮，又是另一幅景。'],
        sign:['北京路口','老城路牌','往西穿过双拱是花街，转身沿北京路向北走是古道和茶楼。先记住这块路牌，免得行到唔记得返。'],
        foundation:['拱北楼','拱北楼遗址','这里展示的是拱北楼基址，北边长条形的玻璃窗下才是古道。两处都在北京路上。'],
        windmill:['挥春风车','风车档 · 阿晴','新一年，转个好运！这把风车配了朱红、金和碧绿三种颜色。拿稳了，跑起来试试。',8,'风车','windmill'],
        peach:['桃花档','桃花档 · 阿棠','选枝有起伏、花苞没开尽的，插进高瓶里慢慢等，过年就有花看了。',18,'桃花','bag'],
        chrysanthemum:['菊花档','花档 · 芬姐','小菊放窗边，大菊摆门廊。团团圆圆一盆金黄，最衬门上的红挥春。',12,'金菊','bag'],
        narcissus:['水仙档','水仙档 · 阿荣','水仙用个浅盆就养得起。垫几颗小石子，把白白的根留给清水。',16,'水仙','bag'],
        dimsum:['点心档','点心师傅','虾饺刚刚揭笼，烧卖也上桌了。趁热吃，别顾着拍照呀。',12,'一笼点心'],
        herbal:['凉茶铺','凉茶铺 · 容叔','头啖有点苦，慢慢饮就回甘。你先坐低唞一唞，等朋友来齐再走。',5,'一碗凉茶'],
        sweet:['糖水铺','糖水铺 · 美姐','芝麻糊、红豆沙、姜撞奶，想吃边样？行了一晚花街，来碗热的吧。',8,'一碗糖水']
    };
    const chapters=[
        { key:'goats', title:'五羊留影', hint:'走近花坛，拍下五羊', action:'给五羊拍照', text:'阿嫲想看看今年的花市。先到五羊花坛正前方，拍张照片带给她。' },
        { key:'gate', title:'穿过羊角门', hint:'从任一拱门走进花街', action:'走进花市', text:'沿西湖路向西，走过写着「越秀西湖花市」的双拱牌楼。两边都能进。' },
        { key:'citrus', title:'挑一盆年桔', hint:'到年桔档找添叔', action:'挑选年桔', text:'阿嫲交代要挑一盆果子圆、叶子亮的年桔。去花街的年桔档找添叔。' },
        { key:'garden', title:'系上迎春红', hint:'带年桔到木棉灯亭', action:'给年桔系红绸', text:'带上年桔，去教育路口的木棉灯亭请花艺师系一条迎春红绸。' },
        { key:'tea', title:'莲香楼团聚', hint:'把年桔交给阿嫲', action:'送桔给阿嫲', text:'阿嫲已经在北京路骑楼下的莲香楼摆好茶具。把年桔送到她手里，共饮新年第一盅茶。' }
    ];
    const inventory={gift:{name:'如意风车',item:'windmill'}};
    for(const [key,n] of Object.entries(notes))if(n[5])inventory[key]={name:n[4],item:n[5]};
    const coats={red:['朱红',0],jade:['孔雀绿',3],plum:['梅紫',5],ivory:['月白',8]};
    const save={stage:0,coins:88,stamps:[],bag:[],equipped:'',coat:'red',best:0};
    if(previous){
        if(Number.isInteger(previous.stage)&&previous.stage>=0&&previous.stage<=5)save.stage=previous.stage;
        if(Number.isInteger(previous.coins)&&previous.coins>=0&&previous.coins<=100000)save.coins=previous.coins;
        if(Array.isArray(previous.stamps))save.stamps=Array.from(new Set(previous.stamps.filter(k=>Object.hasOwn(notes,k))));
        if(Array.isArray(previous.bag)){
            save.bag=Array.from(new Set(previous.bag.filter(k=>typeof k==='string'&&Object.hasOwn(inventory,k))));
            if(save.bag.includes(previous.equipped))save.equipped=previous.equipped;
        }else if(previous.keepsake){
            // Migrate the first offline preview, which had one item slot.
            const key=Object.keys(inventory).find(k=>inventory[k].name===previous.label);
            if(key){save.bag.push(key);save.equipped=key;}
        }
        if(Object.hasOwn(coats,previous.coat)&&save.stamps.length>=coats[previous.coat][1])save.coat=previous.coat;
        if(Number.isFinite(previous.best)&&previous.best>0)save.best=previous.best;
    }
    const stops={};
    for (const [k,value] of Object.entries(notes))stops[k]={...nav.pois[k],...{title:value[0],vendor:value[1],line:value[2],price:value[3],product:value[4],item:value[5]},key:k};
    const crossings=[26.3,33.7].map(z=>[-3.32,3.32].map(x=>({...stops.gate,x,z,radius:1.55,via:true})));
    const path=[
        {x:-3.1,z:-23,label:'西湖路西'},
        {...stops.peach},
        {x:-3.15,z:1.7,label:'年花长廊'},
        {x:-3.28,z:19.1,label:'兰花长廊'},
        {x:-3.3,z:34.8,label:'羊角门'},
        {x:-4.7,z:49.6,label:'古寺门前'},
        {...stops.sign}
    ];
    function stamp(k){
        if(!k || save.stamps.includes(k))return 0;
        save.stamps.push(k);
        save.coins+=8;
        return 8;
    }
    function nextMain(x,reverse=false){
        if(save.stage===1)return crossings[Number(reverse)][x<0?0:1];
        return stops[chapters[save.stage]?.key];
    }
    function advance(key){
        if(chapters[save.stage]?.key!==key)return false;
        stamp(key);
        save.stage++;
        if(save.stage===5){
            save.coins+=66;
            if(!save.bag.includes('gift'))save.bag.push('gift');
            save.equipped='gift';
        }
        return true;
    }
    function inHand(){
        if(save.stage===3 || save.stage===4)return {item:save.stage===4?'citrus-red':'citrus',name:save.stage===3?'年桔':'年桔 · 迎春红'};
        return inventory[save.equipped]||{item:'',name:''};
    }
    function reserve(){return save.stage<=2&&!save.bag.includes('citrus')?28:0;}
    function price(k){
        if(save.bag.includes(k)||k==='citrus'&&(save.stage===3||save.stage===4))return 0;
        return stops[k].price;
    }
    function purchase(k){
        const s=stops[k],main=k==='citrus'&&save.stage===2;
        const cost=price(k);
        if(!s.price||save.coins<cost+(k==='citrus'||!cost?0:reserve()))return false;
        save.coins-=cost;
        if(main){
            save.bag=save.bag.filter(id=>id!==k);
            if(save.equipped===k)save.equipped='';
            advance(k);
        }else if(s.item&&cost){
            save.bag.push(k);
            save.equipped=k;
        }
        return true;
    }
    function nearby(pos,preferred){
        let near=null,score=Infinity;
        for(const target of Object.values(stops)){
            let dist=Math.hypot(target.x-pos.x,target.z-pos.z);
            if(dist>target.radius || !nav.visible(pos.x,pos.z,target.x,target.z,.10))continue;
            if(target.key===preferred)dist-=1.4;
            if(dist<score){near=target;score=dist;}
        }
        return near;
    }
    return {save,stops,stamp,chapters,advance,inHand,nextMain,purchase,nearby,reserve,price,inventory,coats,path};
};
