// Optional offline browser smoke test. Requires local Playwright and Chrome.
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');
const {chromium}=require('playwright');

(async()=>{
    const browser=await chromium.launch({channel:'chrome',headless:true});
    try{
        const page=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true});
        const errors=[];
        const current=()=>page.evaluate(()=>HX.game);
        const tap=name=>page.locator('[data-do="'+name+'"]:visible').first().tap();
        await page.context().setOffline(true);
        page.on('pageerror',err=>errors.push(err.message));
        page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())});
        page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('remote request')});
        await page.goto(pathToFileURL(resolve(process.argv[2]||resolve(__dirname,'../index.html'))).href);
        await page.waitForFunction(()=>window.HX?.stats.frames>3&&document.querySelector('#loading').hidden);
        // Exercise both the mirror pass and the direct path on a fresh page.
        const lights=await page.evaluate(async()=>{
            const {renderer,quality,timeSlot}=HX;
            const gl=renderer.getContext(),samples=[];
            for(const level of ['low','medium','high']){
                HX.setQuality(level);
                for(const mode of ['day','night','dusk']){
                    HX.applyTimeSlot(mode);
                    await new Promise(resolve=>requestAnimationFrame(resolve));
                    const pixels=new Uint8Array(32*32*4);
                    gl.readPixels((gl.drawingBufferWidth>>1)-16,(gl.drawingBufferHeight>>1)-16,
                        32,32,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                    if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL error in '+level+' '+mode);
                    samples.push(pixels.reduce((sum,x,i)=>sum+(i%4===3?0:x),0));
                }
            }
            HX.applyTimeSlot(timeSlot);
            HX.setQuality(quality);
            return samples;
        });
        for(let i=0;i<lights.length;i+=3){
            assert.ok(lights.slice(i,i+3).every(v=>v>0));
            assert.equal(new Set(lights.slice(i,i+3)).size,3);
        }
        await page.mouse.move(665,151);
        await page.mouse.down();
        await page.mouse.move(135,160,{steps:4});
        await page.mouse.up();
        for(const [width,height] of [[844,390],[667,375],[568,320],[390,844]]){
            await page.setViewportSize({width,height});
            await page.waitForFunction(()=>document.querySelector('#target').classList.contains('side'));
            await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
            const clear=await page.evaluate(()=>{
                const box=id=>document.querySelector(id).getBoundingClientRect();
                const t=box('#target');
                return t.width>0&&t.top>=0&&t.bottom<=innerHeight&&
                    ['#radar','#stick','#pad','#objective'].every(id=>{
                        const r=box(id);
                        return t.top>=r.bottom||t.bottom<=r.top||t.left>=r.right||t.right<=r.left;
                    });
            });
            assert.ok(clear,'Direction indicator at '+width+'x'+height);
        }
        await page.setViewportSize({width:844,height:390});
        // Place the fixture at the pavilion to isolate the two ways of entering the race.
        await page.evaluate(()=>{
            const t=HX.nav.pois.garden;
            HX.player.position.set(t.x,HX.nav.ground(t.x,t.z),t.z);
        });
        await page.waitForFunction(()=>HX.game.context==='garden');
        await tap('interact');
        await tap('challenge');
        await tap('run-race');
        const before=await current();
        await page.waitForTimeout(1400);
        assert.ok(Math.abs((await current()).yaw-before.yaw)<.01,'Camera turned back to pavilion');
        await page.keyboard.press('b');
        await tap('stop-race');
        for(const op of ['photo','album','journal','challenge','run-race'])await tap(op);
        const start=await current();
        assert.equal(start.photo,false);
        assert.equal(start.race,0);
        await page.keyboard.down('w');
        await page.waitForFunction(z=>HX.game.z>z+1,start.z,{timeout:4000});
        await page.keyboard.up('w');

        // A move should take effect immediately, while the upper body finishes the sip.
        await page.addInitScript(()=>{
            const reward=sessionStorage.getItem('test-reward')==='gift';
            localStorage.setItem('yuexiu.flowerstreet.2027.journey',sessionStorage.getItem('prior-service')||JSON.stringify({
                ...(reward?{stage:5,stamps:['herbal'],bag:['gift'],equipped:'gift'}:{stage:0}),
                coins:100,position:{x:34.7,z:87.39,yaw:Math.PI}
            }));
        });
        await page.reload();
        await page.waitForFunction(()=>window.HX?.game.context==='herbal'&&document.querySelector('#loading').hidden);
        await tap('interact');
        await tap('buy');
        function inspectProps(){
            window.counterCup=()=>{
                const m=HX.scene.getObjectByName('手持 · cup');
                const pose=new HX.THREE.Matrix4();
                for(let i=0;i<m.count;i++){
                    m.getMatrixAt(i,pose);
                    if(m.geometry.attributes.outfit.getW(i)===127&&Math.abs(pose.elements[12]-34.4)<.001&&
                        Math.abs(pose.elements[13]-.95607)<.0002&&Math.abs(pose.elements[14]-88.48)<.001)return true;
                }
                return false;
            };
            window.holdingProp=name=>{
                const props=HX.scene.getObjectByName('手持 · '+name);
                for(let i=0;i<props.count;i++){
                    if(props.geometry.attributes.outfit.getW(i)===0)return true;
                }
                return false;
            };
        }
        await page.evaluate(inspectProps);
        await page.waitForFunction(()=>holdingProp('cup'),null,{timeout:5000});
        await page.waitForTimeout(520);
        const held=await page.evaluate(async()=>{
            document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyS',bubbles:true}));
            await new Promise(resolve=>requestAnimationFrame(resolve));
            return holdingProp('cup')&&HX.game.speed>0;
        });
        assert.ok(held,'Cup disappeared on the first moving frame');
        await page.waitForFunction(()=>!holdingProp('cup'),null,{timeout:5000});
        await page.keyboard.up('s');
        assert.equal((await current()).coins,103);
        // Delivering the pot equips the reward. A purchase must still show the bowl.
        await page.evaluate(()=>sessionStorage.setItem('test-reward','gift'));
        await page.reload();
        await page.waitForFunction(()=>window.HX?.game.context==='herbal'&&document.querySelector('#loading').hidden);
        await page.evaluate(inspectProps);
        await page.waitForFunction(()=>counterCup()&&holdingProp('windmill'),null,{timeout:5000});
        await tap('interact');
        await tap('buy');
        await page.waitForFunction(()=>holdingProp('cup')&&!counterCup()&&!holdingProp('windmill'),null,{timeout:6000});
        const stance=await current();
        assert(Math.hypot(stance.x-34.41,stance.z-88.01)<.001);
        await page.waitForFunction(()=>counterCup()&&!holdingProp('cup')&&holdingProp('windmill'),null,{timeout:8000});
        assert.equal((await current()).coins,95);
        assert.equal((await current()).stage,5);
        assert.deepEqual((await current()).bag,['gift']);
        // Repeat from eye level. Both arms must reach an actual cup on the service cart.
        await page.evaluate(()=>{
            const key='yuexiu.flowerstreet.2027.journey';
            const data=JSON.parse(localStorage.getItem(key));
            data.position={x:26.76,z:88.09,yaw:Math.PI};
            sessionStorage.setItem('prior-service',JSON.stringify(data));
        });
        await page.reload();
        await page.waitForFunction(()=>window.HX?.game.context==='tea'&&document.querySelector('#loading').hidden);
        await page.evaluate(inspectProps);
        const saved=await current();
        assert(Math.hypot(saved.x-26.76,saved.z-88.09)<.6);
        assert(await page.evaluate(()=>HX.nav.clear(HX.game.x,HX.game.z)&&!!HX.scene.getObjectByName('莲香楼 · 茶车')));
        await page.keyboard.press('c');
        await tap('interact');
        const stamped=await current();
        assert.equal(stamped.coins,saved.coins+8);
        await tap('buy');
        await page.waitForFunction(()=>HX.game.first&&holdingProp('cup'),null,{timeout:6000});
        await page.waitForFunction(()=>HX.game.first&&!holdingProp('cup'),null,{timeout:8000});
        assert.equal((await current()).coins,stamped.coins-8);
        // A back-step at eye level used to swing both sleeves out of view.
        await tap('interact');
        await tap('buy');
        await page.waitForFunction(()=>HX.game.first&&holdingProp('cup'),null,{timeout:6000});
        await page.waitForTimeout(530);
        const turns=await page.evaluate(async()=>{
            document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyS',bubbles:true}));
            const cosines=[];
            const end=performance.now()+5000;
            while(holdingProp('cup')&&performance.now()<end){
                await new Promise(resolve=>requestAnimationFrame(resolve));
                if(holdingProp('cup')&&HX.game.speed>0){
                    cosines.push(Math.cos(HX.player.rotation.y-HX.camera.rotation.y));
                }
            }
            return cosines;
        });
        await page.keyboard.up('s');
        console.log('Eye-level departure',turns.length,'held frames, alignment',Math.min(...turns));
        assert.ok(turns.length>1&&Math.min(...turns)>.99,'Bowl turned away during a first-person back-step');
        assert.ok(!await page.evaluate(()=>holdingProp('cup')));
        assert.equal((await current()).coins,stamped.coins-16);
        assert.deepEqual(errors,[]);
        console.log('PASS  offline launch, touch targets, race starts, moving, counter pickup, reward, first-person tea, back-step and saved positions');
    }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
