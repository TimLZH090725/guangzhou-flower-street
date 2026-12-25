# Working with the 2027 Blender projects

Extract the [project archive](https://github.com/TimLZH090725/guangzhou-flower-street/releases/download/v1.0.0/Yuexiu-2027-Blender.zip) beside the repository's `game/` directory. Keep the `film-2027/` directory structure. Open the files in Blender 5.3.0. The release copies use relative asset paths and embedded resources.

| Project | What's inside | First frame to try |
| --- | --- | --- |
| `Yuexiu-2027.blend` | Shared street, characters, cameras, materials and three audio stems | 3 |
| `process/Site.blend` | Street plan in orthographic view | 1 |
| `process/Assembly.blend` | Gate, five goats and pavilion assembly | 297 |
| `process/Walking.blend` | The same citrus carrier on three stages | 1950 |
| `process/Teacup.blend` | Reverse angle of the seated guest | 947 |

In the main project, open `00 · Start here` in the Text Editor. The scene selector switches between the 24 fps animation, the 60 fps film and eight alternate cameras. Each Blender unit is a metre. Positive X is north, positive Y is west and Z is up. The 60 fps scene starts at frame 3. Add two to any picture number from [Tour.csv](../film-2027/process/Tour.csv) when using the timeline. Use the numbers in `views/` directly in the stills scene. The three scenes share objects, so make a copy before editing them.

The main street has 6,792 objects and 493 armatures. There are 1,731 mesh data blocks, 842 actions, 1,064 materials, 95 packed images and three packed sound files. First use Solid mode and move directly to the frame of interest. For a view beyond the cut list, leave camera view with Numpad 0 or use one of the still cameras. Preview playback depends on the machine.

## A reproducible detail

1. Set `Yuexiu · Render 60 fps` to 947 to inspect the guest's wrist. Open the same frame in the teacup study. Check the [measurement table](../film-2027/process/Teacup.csv) at picture 945.
2. Try frame 722 to inspect the last view of the tea room sign. Its six columns share a single support mesh in the current model.
3. Use F12 to render a single image in Cycles. The viewport and rendered image use different lighting paths. Keep the project's packed media and save any renders to a new folder.

The main movie's render settings and the screening grade are separate. `Yuexiu.cube` is the display transform. If using the supplied directional shutter, save 3840 × 2160 RGB PNGs named by *picture* number, with `0001.png` corresponding to Blender frame 3. For example, on macOS with Python, NumPy, OpenCV and a C++17 compiler, run the following in `film-2027/process/` to process shot 05.

```sh
clang++ -std=c++17 -O3 -ffast-math -dynamiclib expose.cpp -o expose.dylib
python3 shutter.py /path/to/frames /path/to/new-output 5
```

The filter estimates movement between neighbouring pictures inside each shot and samples colour from the current image. Use it on sharp input frames. If Blender motion blur is already enabled, omit the filter. This optional step and the grade are separate from the downloadable street review. There are no precomputed 4K frame sequences in the archive.

The [browser build guide](../game/README.md) explains how to extract the shipped game data or export the scene again. The audio clips needed for offline playback are embedded in the HTML.
