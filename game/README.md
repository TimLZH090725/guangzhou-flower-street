# Walking the Flower Market

Open `index.html` directly in a recent WebGL browser. This is a single-player offline game. The browser must provide `DecompressionStream`. No installation, service worker, remote fonts, third-party API, storage account or build step is needed to play. See [Play-Guide.md](Play-Guide.md) for the Chinese controls and route.

## Editing

The distributed page carries Three.js r149 and the three compressed payloads. From the directory containing this README, run the following in a terminal with Python 3 and Node.js. Use a new scratch directory to protect any previously edited binaries.

```sh
work=$(mktemp -d)
python3 tools/build.py "$work" --extract
python3 tools/build.py "$work" --page "$work/Rebuilt.html"
cmp index.html "$work/Rebuilt.html"
node tools/journeycheck.cjs
python3 tools/navcheck.py
```

After editing the files in `src/`, repeat the second build command and test the temporary page. Omit `--page` to publish the result to `index.html`. The script preserves the embedded vendor block. The runtime uses the local storage keys `yuexiu.flowerstreet.2027.journey` and `yuexiu.flowerstreet.2027.roll`. Different file paths or browsers may have separate saves. Without local storage the game runs for the current session.

## Scene and actors

The film sets the coordinates, principal structures, inscriptions and props. The game maps Blender XYZ to X, Z, −Y in metres. North points along +X and west along −Z. The street crossing is at (0, 77), the goats at (0, 58), the gate at (0, 30) and the kapok pavilion at (0, −43) in game XZ. Spatial cells, shared indexed geometry, sampled lighting, distance levels and culling keep the map continuous. The browser uses a lighter rig and shading path than the Cycles film. The roster has 14 base figures. 357 non-player characters are distributed through the site, with only nearby actors rendered at high detail.

The street and skinned actors read the same baked light volume. Keep its height mapping in sync with `tools/light.py`. That tool samples the lanterns under the arcades and distributes the eave lighting along the gate. Medium and high quality use a clipped reflection camera for the pavement and display windows. Check the excavation while looking across it at a low angle. The lower paving should stay visible through the glazing as the reflection moves with the viewer. Low quality skips that camera.

The player walks to a serving position before reaching for the bowl at the herbal tea shop, dessert shop or tea cart. The 132 samples of the serving clip run at 30 Hz with interpolated translations and normalized quaternion interpolation on each browser tick. Keep the cup on the counter until the right hand grips it. The left hand moves under the lifted base. Reapply `levelTea` after writing the vessel joint to keep the liquid surface horizontal in its own palette slot. This models the surface tilt only. Walking away cancels the return to the counter and lowers the bowl before restoring the previous item. The seated visitor uses a separate clip.

The distant pedestrian meshes reuse the middle level's vertices and joints with a smaller index buffer. The player retains the full rig. Watch the waist of the one-piece casual suit from the front and back when updating the packed art. The trouser material follows two UV islands in this specific atlas. A height threshold once tinted the waistband as part of the shirt.

Download the [2027 Blender archive](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Yuexiu-2027-Blender.zip) for the optional art tools. Extract its film-2027 folder next to game/ and start in game/. Use a fresh workspace for each lighting bake. The production toolchain used Blender, Python with NumPy, Pillow, OpenCV and meshoptimizer 0.2.20a5, and a C++17 compiler named clang++.

```sh
film=../film-2027/Yuexiu-2027.blend
art=$(mktemp -d)
mkdir -p "$art/assets"
python3 tools/build.py "$art/assets" --extract
blender -b "$film" -P tools/export.py -- "$art/raw"
python3 tools/light.py "$art"
python3 tools/world.py "$art"
blender -b -t 2 -P tools/people.py -- "$film" "$art/people"
python3 tools/people.py "$art/people" "$art/assets/people.bin"
python3 tools/build.py "$art/assets" --page "$art/Street.html"
```

`navmesh.py` regenerates the occupancy data in `src/nav.js` when the architecture moves. Repeat navigation and play tests after changing it. The archived `life.bin` includes mixed audio clips and emitter coordinates. `life_assets.py` documents the original mix preparation from separate recording sessions, which requires SciPy, the uncut source recordings and FFmpeg. Those session files are unnecessary for a normal rebuild and are excluded from the archive.

## Checks

Use `window.HX.game`, `window.HX.stats`, `window.HX.orbit`, `window.HX.setQuality` and `window.HX.applyTimeSlot` for browser diagnostics. With local Chrome and Playwright available, `node tools/browsercheck.cjs` tests a network-disabled launch, three times of day at each quality level, four touchscreen sizes, both pavilion race entry paths, counter pickup and return, first-person drinking, stowing the reward, walking away during a sip, backing away with the sleeves aligned in first person and loading a position inside the new tea cart. Also check both gate openings, stamp and purchase order, camera obstruction, straight walking, a wall turn, focus loss and a completed errand. Validate the original root page independently when working inside the full project.

The game depicts a proposed festival. See the [media credits](../film-2027/Credits.md) and [license scope](../NOTICE.md). Shop positions, scale, crowd, audio and lighting are interpreted for the experience. The music and location recordings are assembled for this production. See the credits and Three.js notice supplied with the archive.
