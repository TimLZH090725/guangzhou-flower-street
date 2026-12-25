// Street details and the local mix share the film model's coordinates, in metres.
window.createLife = async function ({ THREE, scene, bytes, quality = 'medium' }) {
    const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true);
    const { plants, pots, clips } = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + header)));
    const eye = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
    const listener = new THREE.Vector3();
    const clamp = x => Math.max(0, Math.min(1, x));
    const tau = Math.PI * 2;
    let seed = 20270206;
    function random() {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return seed / 4294967296;
    }

    // One indexed mesh per effect. Only send the visible prefix of each buffer.
    function batch(name, count, vertices, face, map) {
        const geo = new THREE.BufferGeometry();
        const pos = new THREE.BufferAttribute(new Float32Array(count * vertices * 3), 3);
        const col = new THREE.BufferAttribute(new Float32Array(count * vertices * (map ? 4 : 3)), map ? 4 : 3);
        geo.setAttribute('position', pos.setUsage(THREE.DynamicDrawUsage));
        geo.setAttribute('color', col.setUsage(THREE.DynamicDrawUsage));
        const index = [];
        for (let i = 0; i < count; i++) {
            for (const j of face) index.push(i * vertices + j);
        }
        geo.setIndex(index);
        if (map) {
            const uv = new Float32Array(count * 8);
            for (let i = 0; i < count; i++) uv.set([0, 0, 1, 0, 1, 1, 0, 1], 8 * i);
            geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        }
        const mat = new THREE.MeshBasicMaterial({
            map, vertexColors: true, side: map ? THREE.FrontSide : THREE.DoubleSide,
            transparent: !!map, depthWrite: !map, toneMapped: false
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = name;
        mesh.frustumCulled = false;
        mesh.visible = false;
        scene.add(mesh);
        return {
            pos, col, mat,
            show(n) {
                mesh.visible = n > 0;
                geo.setDrawRange(0, n * face.length);
                if (!n) return;
                pos.updateRange.count = n * vertices * 3;
                col.updateRange.count = n * vertices * col.itemSize;
                pos.needsUpdate = col.needsUpdate = true;
            },
            dispose() {
                scene.remove(mesh);
                if (map) map.dispose();
                geo.dispose();
                mat.dispose();
            }
        };
    }

    // The folds stand proud of the centre vein. A petal, a blade and a paper slip
    // have different silhouettes even when viewed edge-on against the pavement.
    const pink = [[1, .38, .4], [1, .59, .55], [.99, .12, .24], [1, .68, .63]];
    const olive = [[.26, .35, .083], [.49, .48, .09], [.68, .41, .065]];
    const red = [[.84, .028, .012], [.59, .011, .005], [1, .51, .068]];
    const petalShape = [.09, .72, 1, .93, .42];
    const leafShape = [.03, .62, .99, .55, .025];
    const paperShape = [.79, .87, .88, .9, .87];
    const pieces = [];
    for (const z of [48, 38, 28, 21, 12, 5, -3, -13, -23, -32, -47, -57, -68]) {
        for (const sign of [-1, 1]) plants.push(['paper', sign * (z > 25 ? 2.2 : 3.1), .39, z]);
    }
    for (const [kind, x, y, z] of plants) {
        const paper = kind === 'paper', leaf = kind === 'leaf', cut = kind === 'cut';
        const palette = paper ? red : leaf ? olive : pink;
        const count = (cut || paper) ? 1 : leaf ? 2 : 5;
        for (let i = 0; i < count; i++) {
            const r = cut ? .12 : paper ? .7 : leaf ? 2.1 : 1.17;
            const drift = (cut ? Math.sign(x) : -Math.sign(x)) * (.84 + random() * (cut ? .67 : 2.65));
            const height = y * (.87 + random() * .34);
            const fall = paper ? 1.6 : height / ((leaf ? .75 : .52) + random() * .36);
            const period = fall + 2.8 + random() * (cut || paper ? 11 : 6);
            pieces.push({
                x: x + (random() - .5) * r * 1.5, z: z + (random() - .5) * r * 2, height,
                drift, wind: (random() - .72) * (cut ? 1.4 : 4.6), fall, period,
                phase: period * random(), roll: random() * tau,
                spin: (random() < .5 ? -1 : 1) * (1.43 + 2.25 * random()),
                size: (leaf ? .049 : paper ? .028 : .031) * (.76 + random() * .5),
                shape: paper ? paperShape : leaf ? leafShape : petalShape,
                width: leaf ? .4 : paper ? .56 : .78, paper, rank: i === 0 ? (cut ? random() : 0) : i / count,
                color: palette[Math.floor(random() * palette.length)]
            });
        }
    }
    const faces = [];
    for (let row = 0; row < 4; row++) {
        const j = row * 3;
        faces.push(j, j + 3, j + 4, j, j + 4, j + 1, j + 1, j + 4, j + 5, j + 1, j + 5, j + 2);
    }
    const petals = batch('Xihu · peach petals, leaves and red paper', pieces.length, 15, faces, null);
    function scatter(t, detail, light) {
        const range = detail === 2 ? 23 : detail === 1 ? 18 : 13;
        const rank = detail === 2 ? 1 : detail === 1 ? .66 : .32;
        let count = 0;
        for (const p of pieces) {
            if (p.rank >= rank || Math.abs(p.x - eye.x) > range + 5 || Math.abs(p.z - eye.z) > range + 5) continue;
            const age = (t + p.phase) % p.period;
            if (age > p.fall + 2.65) continue;
            const u = Math.min(1, age / p.fall);
            const a = p.roll + p.spin * Math.min(p.fall, age) + .8 * Math.sin((t - age) * .73 + p.x);
            const gust = Math.sin(2.4 * u + p.z * .17 + .5 * (t - age));
            const x = p.x + u * (p.drift + .38 * gust) + .27 * Math.sin(a);
            const z = p.z + u * (p.wind + .48 * gust) + .22 * Math.cos(a);
            const dist = Math.hypot(x - eye.x, z - eye.z);
            if (dist > range) continue;
            const y = .006 + (p.paper ? p.height * Math.sin(u * Math.PI) ** 2 :
                (1 - u) * p.height * (1 + .032 * Math.sin(a * 1.6)));
            const size = p.size * clamp((range - dist) / 4) * clamp(age * 3.5) *
                clamp((p.fall + 2.65 - age) * 1.8) * clamp((Math.hypot(dist, y - eye.y) - .5) * 2);
            if (size < .001) continue;
            const pitch = (.25 + .98 * Math.sin(1.59 * a)) * clamp((y - .006) * 6);
            const c = Math.cos(a), s = Math.sin(a), cp = Math.cos(pitch), sp = Math.sin(pitch);
            const shade = light * (.76 + .24 * cp);
            let v = count++ * 15;
            for (let row = 0; row < 5; row++) {
                const along = row * .5 - 1;
                for (let side = -1; side <= 1; side++) {
                    const cross = side * p.shape[row] * p.width;
                    const fold = .12 * along * along + (side ? .14 : 0);
                    const rad = along * cp - fold * sp;
                    petals.pos.setXYZ(v, x + size * (c * rad - s * cross),
                        y + size * (along * sp + fold * cp), z + size * (s * rad + c * cross));
                    const k = shade * (.85 + .11 * along + .1 * side);
                    petals.col.setXYZ(v++, p.color[0] * k, p.color[1] * k, p.color[2] * k);
                }
            }
        }
        petals.show(count);
    }

    // A curved, soft-edged density field, generated locally once for all outlets.
    function mist() {
        const data = new Uint8Array(64 * 64 * 4).fill(255);
        for (let i = 0; i < 4096; i++) {
            const u = (i % 64 - 31.5) / 32, v = (Math.floor(i / 64) - 31.5) / 32;
            const w = u + .14 * Math.sin(v * 5) + .05 * Math.cos(u * 5 + 11 * v);
            const density = clamp(1 - (w * w * 1.65 + v * v) * 1.06);
            data[i * 4 + 3] = Math.round(255 * density * density * (.82 + .18 * Math.sin(w * 14 + v * 7)));
        }
        const map = new THREE.DataTexture(data, 64, 64, THREE.RGBAFormat);
        map.magFilter = THREE.LinearFilter;
        map.minFilter = THREE.LinearMipmapLinearFilter;
        map.generateMipmaps = map.needsUpdate = true;
        return map;
    }
    const vapor = batch('Beijing Road · steam at the tea and dessert counters',
        pots.length * 6, 4, [0, 1, 2, 0, 2, 3], mist());
    function steam(t, detail, light) {
        let count = 0;
        const layers = 2 + detail * 2;
        for (const [x, y, z, scale] of pots) {
            const distance = Math.hypot(eye.x - x, eye.y - y, eye.z - z);
            if (distance >= 15 || distance <= .36) continue;
            const fade = clamp((15 - distance) / 6) * clamp((distance - .36) * 1.6);
            const clock = t * (.65 + .082 * Math.sin(x * 4)) + x;
            for (let i = 0; i < layers; i++) {
                const u = (clock + i / layers) % 1;
                const phase = x * 4.3 + i * 4 + t * 2.2;
                const px = x + scale * u * (.104 + .103 * Math.sin(phase + u * 2));
                const py = y + scale * (.012 + .65 * u);
                const pz = z + scale * u * (.07 * Math.cos(phase) - .055);
                const alpha = (.57 / layers) * fade * Math.sin(Math.PI * Math.pow(u, .71));
                const width = scale * (.081 + u * .235), height = scale * (.12 + u * .235);
                const twist = Math.sin(phase) * .55;
                let v = count++ * 4;
                for (let j = 0; j < 4; j++) {
                    const a = (j === 1 || j === 2 ? width : -width), b = j > 1 ? height : -height;
                    const xx = a - twist * b, yy = b + twist * a;
                    vapor.pos.setXYZ(v, px + xx * right.x + yy * up.x,
                        py + xx * right.y + yy * up.y, pz + xx * right.z + yy * up.z);
                    vapor.col.setXYZW(v++, 1, .86, .69, alpha);
                }
            }
        }
        vapor.mat.color.setScalar(.59 + .41 * light);
        vapor.show(count);
    }

    // No AudioContext is created until a user gesture. A mute or focus loss fades
    // the complete graph before suspending it, retaining the music's position.
    const sounds = Object.create(null), loops = Object.create(null), active = new Set();
    const cooldown = new Map(), nearby = new Set();
    // Both sides of these five stalls always have a seller in people.js.
    const counters = [19.375, 7.375, 2.125, -11.625, -18.625];
    let lastCounter;
    let context, master, timer, pendingCue, enabled = false, paused = false, blurred = false, closed = false;
    let lastStep = 0, nextMix = 0, nextCall = 0, nextCup = 0, duckUntil = 0;
    const audible = () => enabled && !closed && !paused && !blurred && !document.hidden;
    function power() {
        if (!context || closed) return;
        clearTimeout(timer);
        const on = audible(), now = context.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setTargetAtTime(on ? .88 : 0, now, on ? .04 : .016);
        if (on) {
            nextMix = 0;
            if (context.state !== 'running') context.resume().catch(() => {});
        } else {
            pendingCue = null;
            for (const source of active) source.stop(now + .085);
            timer = setTimeout(() => {
                if (!closed && !audible()) context.suspend().catch(() => {});
            }, 100);
        }
    }
    const blur = () => { blurred = true; power(); };
    const focus = () => { blurred = false; power(); };
    window.addEventListener('blur', blur);
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', power);

    function voice(name, gain, pitch = 1, delay = 0, pan = 0, span = 0, point = null) {
        if (!sounds[name] || (!span && (!audible() || active.size >= 18))) return;
        const source = context.createBufferSource(), level = context.createGain();
        source.buffer = sounds[name];
        source.playbackRate.value = pitch;
        level.gain.value = gain;
        source.connect(level);
        let balance;
        if ((pan || span || point) && context.createStereoPanner) {
            balance = context.createStereoPanner();
            balance.pan.value = pan;
            level.connect(balance);
            balance.connect(master);
        } else level.connect(master);
        if (span) {
            source.loop = true;
            source.loopStart = Math.max(0, (source.buffer.duration - span) / 2);
            source.loopEnd = source.loopStart + span;
            loops[name] = { source, volume: level.gain, pan: balance && balance.pan };
        } else {
            active.add(source);
            if (point) {
                point.volume = level.gain;
                point.pan = balance && balance.pan;
                nearby.add(point);
            }
            source.onended = () => {
                source.disconnect();
                level.disconnect();
                if (balance) balance.disconnect();
                active.delete(source);
                if (point) nearby.delete(point);
            };
        }
        source.start(context.currentTime + delay, source.loopStart);
    }
    async function decode() {
        let offset = header + 4;
        const queue = clips.map(([name, size, span]) => {
            const begin = offset;
            offset += size;
            return { name, begin, size, span };
        }).sort((a, b) => a.size - b.size);
        async function worker() {
            while (!closed && queue.length) {
                const { name, begin, size, span } = queue.shift();
                try {
                    const start = bytes.byteOffset + begin;
                    const clip = await context.decodeAudioData(bytes.buffer.slice(start, start + size));
                    if (closed) return;
                    sounds[name] = clip;
                    if (span) voice(name, 0, 1, 0, 0, span);
                    if (pendingCue && phrases[pendingCue].every(hit => sounds[hit[0]])) {
                        cue(pendingCue);
                        pendingCue = null;
                    }
                } catch (_) { /* A missing codec should not interrupt the walk. */ }
            }
        }
        await Promise.all([worker(), worker()]);
        bytes = null;
    }
    function enable(on) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        enabled = !!on && !!Audio && !closed;
        if (!enabled || context) { power(); return; }
        try {
            context = new Audio({ latencyHint: 'interactive', sampleRate: 32000 });
        } catch (_) {
            try { context = new Audio(); } catch (_) { enabled = false; return; }
        }
        master = context.createGain();
        master.gain.value = 0;
        master.connect(context.destination);
        power();
        decode();
    }
    function panAt(x, z) {
        const dx = x - listener.x, dz = z - listener.z;
        return .83 * (right.x * dx + right.z * dz) / Math.max(2, Math.hypot(dx, dz));
    }
    function layer(track, volume, pan = 0) {
        if (!track) return;
        track.volume.setTargetAtTime(volume, context.currentTime, .19);
        if (track.pan) track.pan.setTargetAtTime(pan, context.currentTime, .095);
    }
    function mix(now, state) {
        const x = listener.x, z = listener.z;
        const marketZ = Math.max(-75, Math.min(z, 21));
        const arcadeX = Math.max(17, Math.min(x, 32));
        const tea = clamp(1 - Math.hypot(x - arcadeX, z - 89) / 13);
        const market = clamp(1 - Math.hypot(x, z - marketZ) / 32);
        const water = clamp(1 - Math.hypot(x - 7.55, z - 77) / 10);
        const quiet = state.mode === 'night' ? .8 : 1;
        if (sounds.call && market > .69 && now > nextCall && !state.action) {
            const stall = counters.reduce((a, b) => Math.abs(a - z) < Math.abs(b - z) ? a : b);
            const side = x < 0 ? -1 : 1, sx = .68 * side, sz = stall + .045 * side;
            if (stall !== lastCounter && Math.hypot(x - sx, sz - z) < 9) {
                voice('call', .26, .973 + random() * .048, 0, panAt(sx, sz), 0,
                    { x: sx, z: sz, gain: .413 });
                lastCounter = stall;
                nextCall = now + 38 + random() * 31;
                duckUntil = now + 2.06;
            }
        }
        if (sounds.cup && tea > .41 && now > nextCup) {
            const table = x < 24 ? 21.7 : x < 28 ? 26 : 30;
            voice('cup', tea * .31, .89 + random() * .25, 0, panAt(table, 88.8), 0,
                { x: table, z: 88.8, gain: .32 });
            nextCup = now + 3.9 + random() * 6.7;
        }
        // A shout stays at the stall as the listener moves or turns the camera.
        for (const point of nearby) {
            const distance = Math.hypot(point.x - x, point.z - z);
            layer(point, point.gain * clamp(1 - distance / 17), panAt(point.x, point.z));
        }
        const duck = now < duckUntil ? .62 : 1;
        layer(loops.spring, (.264 - .115 * tea) * duck);
        layer(loops.street, (.265 - .089 * market - .103 * tea) * quiet);
        layer(loops.market, .283 * market * quiet * duck, panAt(0, marketZ + 1));
        layer(loops.tea, .349 * tea * quiet, panAt(arcadeX, 89));
        layer(loops.clock, .215 * water, panAt(7.55, 77));
    }
    function sound(dt, state) {
        const data = state.player.userData;
        const moving = state.speed > .08;
        const steps = Number.isFinite(data.steps) ? data.steps :
            lastStep + (moving ? dt * state.speed / (state.run ? 1.28 : .68) : 0);
        if (context && audible()) {
            if (moving && Math.floor(steps) > Math.floor(lastStep)) {
                const side = Math.floor(steps) % 2;
                const sample = side + 2 * Math.floor(random() * 4);
                const level = (.25 + .118 * clamp(state.speed / 4)) * (state.carry ? 1.07 : 1);
                voice('step' + sample, level, (state.run ? 1.07 : .93) + random() * .104, 0, side ? .11 : -.11);
            }
            if (context.currentTime >= nextMix) {
                nextMix = context.currentTime + .067;
                mix(context.currentTime, state);
            }
        }
        lastStep = steps;
    }

    // Short motifs use notes of the film score. Entries are sample, level, rate, delay.
    const phrases = {
        photo: [['block', .48, .8], ['brush', .157, 1.74, .012], ['snap', .44, .92, .094]],
        talk: [['pluck', .36, 1.005], ['pluck', .27, 1.342, .117]],
        select: [['block', .39, 1.32]],
        earn: [['pluck', .37, 1.342], ['pluck', .32, 1.508, .106], ['chime', .22, 1, .222]],
        stamp: [['stamp', .45, 1.14], ['block', .39, .82, .012], ['brush', .17, 1.31, .09]],
        finish: [['pluck', .4, 1.005], ['pluck', .4, 1.342, .14], ['pluck', .36, 1.508, .28],
            ['pluck', .36, 2.01, .45], ['chime', .32, 1, .695]],
        error: [['snap', .39, .82], ['block', .35, .64, .103]],
        sprint: [['brush', .23, 1.07]],
        bell: [['chime', .32, 1]],
        porcelain: [['cup', .24, .97]],
        tea: [['cup', .41, 1.02], ['pluck', .24, 1.342, .17]]
    };
    function cue(type) {
        if (!context || !audible() || !Array.isArray(phrases[type])) return;
        if (bytes && phrases[type].some(hit => !sounds[hit[0]])) {
            pendingCue = type;
            return;
        }
        const now = context.currentTime;
        if (now < (cooldown.get(type) || 0)) return;
        cooldown.set(type, now + (type === 'finish' ? 1.65 : type === 'sprint' ? .62 : .094));
        if (type === 'finish' || type === 'earn') duckUntil = Math.max(duckUntil, now + 1.3);
        for (const hit of phrases[type]) voice(...hit);
    }
    function update(dt, time, state) {
        if (closed || paused || !state.camera || !state.player) return;
        state.camera.updateWorldMatrix(true, false);
        eye.setFromMatrixPosition(state.camera.matrixWorld);
        right.setFromMatrixColumn(state.camera.matrixWorld, 0).normalize();
        up.setFromMatrixColumn(state.camera.matrixWorld, 1).normalize();
        state.player.getWorldPosition(listener);
        const q = state.quality || quality;
        const detail = q === 'high' ? 2 : q === 'low' ? 0 : 1;
        const light = state.mode === 'day' ? 1 : state.mode === 'night' ? .51 : .76;
        scatter(time, detail, light);
        steam(time, detail, light);
        sound(dt, state);
    }
    function dispose() {
        if (closed) return;
        closed = true;
        clearTimeout(timer);
        window.removeEventListener('blur', blur);
        window.removeEventListener('focus', focus);
        document.removeEventListener('visibilitychange', power);
        petals.dispose();
        vapor.dispose();
        for (const source of active) source.stop();
        for (const track of Object.values(loops)) track.source.stop();
        if (context) context.close().catch(() => {});
        active.clear();
        nearby.clear();
        for (const name of Object.keys(loops)) delete loops[name];
        for (const name of Object.keys(sounds)) delete sounds[name];
        bytes = null;
    }
    return { update, cue, enable, pause(on) { paused = !!on; power(); }, dispose };
};
