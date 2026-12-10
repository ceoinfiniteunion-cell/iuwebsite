# `<iu-mascot>` (Unit v8)

```js
import { defineMascot } from '/assets/3d/<hash>/iu-mascot.js';
defineMascot({ glb: '/assets/3d/unit-v8-0ba88696.glb', renders: '/assets/img/unit/' });
```
Markup is the same as in the mockups: `<iu-mascot theme="dark" pose="wave" expression="happy" yaw="0.3" follow></iu-mascot>`, `<iu-mascot static="d-point"></iu-mascot>`.
Its size comes from CSS. Set width + height, or width + `aspect-ratio: 720/1000`. The element never resizes itself.

**Attributes:** `theme` dark|light · `expression` neutral happy wink heart thinking loading surprised inf off code telegram crm chart seo content redesign · `pose` idle wave point pointR reach think cheer present hold type · `yaw` (rad) · `follow` · `frame` full|bust · `static` (still only, never WebGL) · `poster` (still shown until 3D is ready and used as the fallback) · `alt` · `eager` (still gets loading=eager + fetchpriority=high) · `crop` (still uses cover/top) · `lite` (pixel ratio 1) · `ratio` (pixel ratio override).
**API:** `el.jump()`, `el.flip()`, `el.talk(ms)`, `el.spin` (extra yaw), `el.live` (read-only). Events (they bubble): `ready` fires on the first 3D frame; `fallback` fires when the element stays a still.

**Stills:** `assets/img/unit/<name>[-360].{avif,webp}`, 720×1000 and 360×500. They are rendered as `<picture>` with width/height attributes. Without `poster` or `static`, the still is chosen by theme, expression and pose: `l-srv1…7` for the service icons on light, `l-case` for other light ones, `d-heart` for heart, else `d-<pose>` (falling back to `d-idle`).

**What runs:** a single shared WebGLRenderer, so there is one context. It draws through an OffscreenCanvas into per-element `bitmaprenderer` canvases (or uses 2D `drawImage` where that is missing). The GLB is loaded once and cloned per element. There is one PMREM environment per theme, and no shadows.
- An element starts only once it is within 200 px of the viewport and after `load` + `requestIdleCallback`. Materials are compiled with `compileAsync` before the first frame.
- At most 2 elements animate at once. Any others show their still until a slot frees up.
- The rAF loop runs only while a live element intersects the viewport and the tab is visible. Otherwise it stops completely.
- Pixel ratio is min(dpr, 1.5) on coarse-pointer or < 820 px screens and min(dpr, 2) elsewhere. The face canvas is 512×448 there (1024×896 on desktop). It is redrawn only when the picture changes (expression, blink, thinking dots, loading spinner, talk).

**The still is used, and WebGL never starts, when:** the user prefers reduced motion, `saveData` is on, `deviceMemory <= 4`, WebGL is unavailable or the GLB fails to load, or the context is lost. A further case: if FPS falls below 40 over the first ~2 s, the renderer is disposed, every element switches to its still, and `sessionStorage['iu-mascot-lowfps']` keeps 3D off for the rest of the session.

**Re-export the GLB** (when `unit-v8.js` changes): `node scripts/export-mascot.mjs [--src <mockup dir>] [--error 0.0008] [--ratio 0.1] [--keep]`.
It runs one headless Chromium with three r185 from `design/vendor` and GLTFExporter from `node_modules/three`, all served through `page.route` (no network). It then applies gltf-transform: dedup → weld → meshopt simplify → WebP textures ≤ 512 px → Draco (pos 12 / normal 11 bit). The build tools install into `$MASCOT_TOOLS` (default `<tmp>/iu-mascot-tools`).
The output is deterministic: `assets/3d/unit-v8-<sha256:8>.glb`, and the script fails if the file is ≥ 800 KB. Afterwards, update the `glb` URL and delete the old file by hand.
