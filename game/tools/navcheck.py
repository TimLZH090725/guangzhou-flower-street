"""Run with python3 game/tools/navcheck.py. No Blender or browser required."""
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
CHECK = r"""
const assert = require('node:assert/strict');
const THREE = require(process.argv[2]);
global.window = global;
for (const name of ['nav', 'drive', 'journey']) require('./src/' + name + '.js');
const nav = createNavigation(), race = createJourney(nav).path;
const camera = new THREE.PerspectiveCamera(57, 16 / 9, .06, 200);
const point = (x, z) => ({x, z});
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const entry = new THREE.Object3D();
createDrive({THREE, nav, camera, player: entry});
const stops = {
    ...nav.pois, start: entry.position, north: point(3.32, 26.3), south: point(-3.32, 26.3),
    tearoom: point(28, 93), shop: point(-15, 0), alley: point(38, 102),
};
for (const [x, z] of [[0, 30], [0, 58], [6.85, 77], [0, -43], [19, 77], [44.5, 77], [0, 16]]) {
    assert(!nav.clear(x, z), 'Solid landmark should stop the player');
    const p = nav.nearest(x, z);
    assert(nav.clear(p.x, p.z));
}
for (const x of [-3.32, 3.32]) assert(nav.visible(x, 35, x, 25, .37));
for (let i = 1; i < race.length; i++) {
    const a = race[i-1], b = race[i];
    assert(nav.visible(a.x, a.z, b.x, b.z, .37), a.label + ' to ' + b.label);
}
let complete = 0, frames = 0;
for (const hz of [18, 30, 60]) {
    for (const [from, a] of Object.entries(stops)) {
        assert(nav.clear(a.x, a.z), from);
        for (const [to, b] of Object.entries(stops)) {
            if (from === to) continue;
            const label = from + ' to ' + to + ' at ' + hz + ' Hz';
            const player = new THREE.Object3D(), p = player.position;
            const drive = createDrive({THREE, nav, camera, player, restore: {...a, yaw: 0}});
            let path = nav.route(p.x, p.z, b.x, b.z, .37);
            if (!path.length) path = nav.route(p.x, p.z, b.x, b.z);
            assert(path.length >= 2, label);
            drive.guide(true);
            for (let j = 0; j < hz * 100 && drive.control.guide && distance(p, b) > .24; j++) {
                while (path.length > 2 && distance(p, path[1]) < .06) path.splice(1, 1);
                drive.tick(1 / hz, path, false);
                assert(nav.clear(p.x, p.z), label);
                frames++;
            }
            assert(distance(p, b) <= .24, label);
            complete++;
        }
    }
}
console.log({three: THREE.REVISION, stops: Object.keys(stops).length, complete, frames});
"""

if __name__ == '__main__':
    source = (ROOT / 'index.html').read_text()
    vendor = re.search(r'<script id="three-vendor">(.*?)</script>', source, re.S)
    assert vendor
    with TemporaryDirectory() as temp:
        module = Path(temp) / 'three.cjs'
        module.write_text(vendor.group(1))
        subprocess.run(['node', '-', str(module)], cwd=ROOT, input=CHECK, text=True, check=True)
