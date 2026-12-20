# Vaporwave World (Playable)

A playable vaporwave wireframe world rendered with **Three.js WebGPU + TSL** — GPU-driven
procedural terrain, multi-keyframe day cycle, bloom post-processing, photomode/free camera,
and a posed character with hat loadout.

**Play it:** https://lastnpcalex.github.io/vaporwave-world/

## Run locally

Any static file server works (ES modules + import maps require `http://`, not `file://`):

```bash
npx serve .
# or
python -m http.server 8080
```

Then open http://localhost:8080/.

Requires a WebGPU-capable browser (Chrome/Edge 113+, or Firefox with WebGPU enabled);
the page auto-falls back to WebGL where WebGPU is unavailable.

## Layout

| Path | What |
|---|---|
| `index.html` | Entry page (UI shell, import map) |
| `vaporwave_world.js` | World, terrain shaders, day cycle, camera/photomode, controls |
| `lib/` | Studio env, hat inventory, WebGPU props, lettering, post-FX filters |
| `synthwave/kong.js` | Procedural prop geometry (tomahawk / cowboy hat) |
| `models/` | Character GLB + prop GLBs |
| `accessories/` | Rigid eyewear GLB |
| `lab/vendor/node_modules/three` | Vendored three.js r186.1 (WebGPU build + addons), unmodified |

Part of the [Atelier](https://github.com/lastnpcalex) 3D character & WebGPU world system.