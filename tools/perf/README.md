# Load time and frame rate tools

The site in `pages-build212` loads small, versioned files (`*-b213.*`) built from the original models.
Assets are cached for 30 days, so **change the `-b213` suffix whenever a file's content changes** (in
`build-assets.mjs`, `assets/index-b213.js`, `track-selector.js` and `index.html`).

## How a track loads

| File | Holds | When |
| --- | --- | --- |
| `track-<id>-b213.glb` | road, kerbs, walls, light scenery, small scenery textures | needed before the start |
| `track-<id>-detail-b213.glb` | full scenery in 120 m tiles, sharper textures | background; attached one part per frame |

`asset-loader.js` owns the download queue. Physics uses only the first file. The scene extras of the first file
hold the original bounding box (`bounds`), because the game centres the track on it.

## Rebuild the assets

The originals are in the git history (last commit before the `-b213` files). With them in `<src>` and the packages
`@gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer draco3dgltf sharp puppeteer-core`
installed in `<modules>` (absolute path):

```bash
node tools/perf/build-assets.mjs --modules=<modules> --src=<src>/assets --out=pages-build212/assets --only='^track-spa$'
```

If a track file changes size, update its `assetByteLength` in `track-selector.js`.

## Shanghai corrections

The build 212 model shows one event logo on 28 sign materials, and its lawns are white. `shanghai-pictures` holds the
pictures of the author of the track; `materials.json` says which material gets which picture, which ones lie flat as
grass, and which panels move back from the sign in front of them. The game no longer rewrites the sign coordinates.

## Track authors

All tracks come from Sketchfab under CC BY 4.0, by Dave Love / Dave Bored (https://sketchfab.com/Tyler_Dave), changed for
this game. The links are in the `asset.extras` of the original files. The Shanghai file carries no such entry: confirm its
page before you credit it.

## Cockpit view and rear lights

| File in `pages-build212/assets` | Does |
| --- | --- |
| `cockpit-b213.js` | lifts the car's own steering wheel out of the model, puts the detailed one in; eye point and fit per car |
| `cockpit-wheel-b213.glb` | steering wheel and gloves, built by `build-cockpit-wheel.py` in Blender |
| `driver-arms-b213.js`, `suit-cloth-b213.js` | sleeves that follow the gloves, and their fabric |
| `cockpit-opening-b213.js` | moves the cockpit rim 2-3.6 cm outwards, so the arms fit |
| `driver-view-b213.js` | camera at the driver's eyes |
| `car-telemetry-b213.js`, `wheel-display-b213.js` | gear, revs, battery from speed and pedals; the screen and shift lights |
| `rear-lights-b213.js` | red lights that flash while the car recovers energy |

```bash
node --test tools/perf/car-telemetry.test.mjs
/Applications/Blender.app/Contents/MacOS/Blender -b -P tools/perf/build-cockpit-wheel.py -- --modules=<modules>
```

## Check the result

```bash
node tools/perf/serve.mjs pages-build212 8812
node tools/perf/measure.mjs --modules=<modules> --url=http://127.0.0.1:8812/ --track=spa --kbps=350 --quality=quality --steer
node tools/perf/compare.mjs --modules=<modules> --before='http://127.0.0.1:8811/?weather=noon' --after='http://127.0.0.1:8812/?weather=noon' --out=<dir>
```

`measure.mjs` plays a race in Chrome and reports load times and frame times. `compare.mjs` needs the original build on
port 8811; it compares ground heights along the racing line and takes matching screenshots. It also compares wall
contacts when both bundles expose the collider: replace `Ae = gA(x)` with
`Ae = globalThis.__COLLIDER__ = gA(x), globalThis.__V3__ = ra` in throwaway copies of the bundles.
