# Quorum hardware

![Three rack servers with metal drive trays and teal patch cables](../docs/media/poster.webp)

Open [Quorum.blend](Quorum.blend) in Blender 5.2 to edit the rack. The scene includes the geometry, materials, lights and orthographic camera. Press F12 to render the follower. The other roles use the same camera and geometry so the server stays in place during an election or outage.

The lab loads [four transparent WebP renders](../public/hardware). It draws the floor, shadows, labels and moving messages in SVG. Both dragging across a cable and positioning a packet use the same path in [Stage.tsx](../src/Stage.tsx). Running the app or building it for production requires no Blender installation.

## Rebuild the rack

Run these commands from the repository root with Blender 5.2 and the WebP command-line tools installed. On macOS, the script also finds Blender in the standard Applications folder. Set `BLENDER` to the executable path for a custom installation.

```sh
./art/render.sh
```

[rack.py](rack.py) builds the scene from scratch, saves a copy in `.capture/Quorum.blend` and renders each state with Cycles. The script replaces the four files under `public/hardware/`. Edits made directly to the checked-in scene stay independent of the generator.

For a quick lighting test, render only the follower and leader into `.capture/` at reduced resolution.

```sh
blender --background --factory-startup --python-exit-code 1 --python art/rack.py -- draft
```

## Rebuild the cover and screenshots

[studio.py](studio.py) starts from the saved model, arranges three cabinets on a reflective floor and renders the background for the cover. To use a newly generated scene, substitute `.capture/Quorum.blend` in the first command. The gallery script captures the live application and the saved partition with Chromium, then composites the cover text and writes all three WebP images to `docs/media/`.

After the [local setup](../README.md#run-locally), run the following with `blender` and `cwebp` on your path.

```sh
blender --background art/Quorum.blend --python-exit-code 1 --python art/studio.py
npx playwright install chromium
npm run build
node scripts/gallery.mjs
```
