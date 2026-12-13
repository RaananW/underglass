---
"@underglass/core": patch
---

Optimize `@underglass/core` 2D compositor GPU sampling, uniform staging, shader caching, and animation `seek()`:
- Add a 1-tap fast path in WGSL `filtered()` for pixel-aligned texels and deduplicate RGB sampling in `layerBody()` when chromatic aberration is inactive (reducing 12 texture taps per pixel to 1 tap on aligned layers and 4 taps on rotated/scaled layers), plus early exits for zero-amplitude `warp()` and empty effect slots.
- Compute tight conservative projected bounding boxes (`pad = 4`) for compiled-motion passes using `writeProjectedBounds()` with a full-frame horizon fallback (`w <= 1e-6`), and replace per-frame `DOMMatrix` / temporary array allocations with direct 2D affine inversion and reusable per-pass `Float32Array` uniform buffers (`layerUniforms` / `compositionUniforms` `out` parameter).
- Cache generated WGSL per `PassShaders` key and per-`GPUDevice` shader validation promises in `WeakMap`s in `createSurfaceRenderer()`, avoiding repeated `layerShader()` / `createShaderModule()` work without retaining disposed definitions or devices.
- Eliminate duplicate `timeline.sample()` and ownership `check()` calls during `prepareAnimation()` initialization and `playback.seek()`.

Upstream and browser verification record:
- WICG HTML-in-Canvas proposal (`WICG/html-in-canvas` `main`): `dc97a5982adc7df0e09ac96323198abc21d485f0` (`2026-12-04T01:15:57Z`).
- Chromium hotlist `https://issues.chromium.org/hotlists/6783002`: Google Issue Tracker returned a client-side JS shell over plain HTTP fetch; issue list and statuses could not be inspected from this environment.
- Tested browser build: `Google Chrome 159.0.8152.0 canary` (headless and `--headed` on macOS).
