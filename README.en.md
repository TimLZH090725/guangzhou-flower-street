# Walking the Flower Street · Guangzhou 2027

[中文](README.md) · [Play in a browser](https://timlzh090725.github.io/guangzhou-flower-street/game/) · [Download the offline game](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Yuexiu-2027-Game.zip) · [Blender projects](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Yuexiu-2027-Blender.zip)

[![The player approaches the Five Goats garden on Beijing Road](media/game.jpg)](https://timlzh090725.github.io/guangzhou-flower-street/media/walkthrough.mp4)

Grandma is waiting at Lianxianglou. Photograph the Five Goats, cross the double arch on Xihu Road, buy a potted kumquat and tie a red ribbon at the kapok pavilion. Bring the plant back to the tea room to earn a pinwheel. Come back for a bowl of herbal tea, collect 18 location stamps or try the seven-marker race.

This independent reconstruction interprets Guangzhou's Yuexiu flower market for the Year of the Goat. It combines a shortened route, original festival architecture and staged characters. The game is in Chinese.

| Gameplay | From model to film | Street tour review |
| --- | --- | --- |
| [![Kumquat stall](media/stalls.jpg)](https://timlzh090725.github.io/guangzhou-flower-street/media/walkthrough.mp4) | [![Double-arch assembly](media/assembly.jpg)](https://timlzh090725.github.io/guangzhou-flower-street/media/making.mp4) | [![The main gate at dusk](media/gate.jpg)](https://timlzh090725.github.io/guangzhou-flower-street/media/tour.mp4) |
| [Original recording](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Walkthrough-60s.mp4) | [Original making-of](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Yuexiu-2027-Making.mp4) | [Original review](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Tour-Review-HD.mp4) |

The three films run for one minute each at 1080p60. The tour review predates the last correction to the tea room's columns. The [4K gate sequence](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Native-Gate-UHD.mp4) is a separate excerpt. The game recording samples a fixed clock. Live performance varies with the device.

## Play

Open `game/index.html` in a recent WebGL-capable browser, or extract the portable ZIP and open the included `index.html`. The game stores progress and photos locally. The root `index.html` in the repository is an earlier procedural viewer.

- **WASD** to move, drag to look, **C** to change perspective and **Shift** to run. Touch devices have an on-screen joystick.
- **R** follows the route, **M** opens the map and **E** interacts. At the garden, use **E** and **Space** to take the photo.
- **J** opens the journal and race, **B** opens the bag, **F** enters photo mode, **G** opens the album and **V** toggles sound.
- **Esc** opens settings. Select 流畅 to reduce the rendering load.

## How it was made

![The same walking action shown on a rig, an untextured figure and a clothed shopper](media/gait.jpg)

The project started as a procedural browser scene. A Blender reconstruction followed, using historical references for the arcades and market. Five goats carrying grain and a kapok crown distinguish the 2027 concept. An orthographic plan, assembly sequence and walking study lead into the finished shots. The 60 Hz film evaluates shared 24 fps actions every 0.4 animation frames.

The browser version exports the street into spatial cells and converts Blender coordinates from XYZ to X, Z, −Y. It uses shared meshes, multiple levels of detail, baked lighting and a reflection camera. There are 357 non-player characters, including 193 walkers. The original page packages the world, people and audio into one offline file.

- [Illustrated production diary in Chinese](docs/Production.md) · [Research sources](docs/References.md)
- [Film production notes](film-2027/Iteration-Log.md) · [Walking study](film-2027/process/Walking-Notes.md) · [Tea action study](film-2027/process/Teacup-Notes.md)
- [Blender projects and camera guide](docs/Blender.md) · [Game source, build and tests](game/README.md) · [Game iteration log in Chinese](game/Iteration-Log.md)

Future ideas include arranging a bouquet and making a card for Grandma, running a flower stall, and prototyping the arcade and ancient road in Unreal Engine 5. The current game runs on Three.js r149.

The [MIT license](LICENSE) covers the project's original code. See the [license scope](NOTICE.md), [asset credits](film-2027/Credits.md) and [Three.js notice](game/Three-License.txt).
