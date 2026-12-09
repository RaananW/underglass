# Babylon Lite 1.39.2 to 1.43.0 and lite-gl 1.26 to 1.27.1: upgrade

`packages/core` moves from `@babylonjs/lite` **1.39.2** to **1.43.0**, and the playground from `@babylonjs/lite-gl`
**1.26.0** to **1.27.1**. Written on 2026-12-08. It continues
[babylon-lite-1.39-assessment.md](babylon-lite-1.39-assessment.md). Findings are numbered as in
[babylon-lite.md](babylon-lite.md).

**Core stops at 1.43.0 on purpose.** 1.43.1 (and 1.44.0, the newest release) replaces the prefilter of HDR environments,
which changes how brushed and rough Instrument parts look. See [Why not 1.43.1 or 1.44.0](#why-not-1431-or-1440).
That step followed a day later: [babylon-lite-1.44-assessment.md](babylon-lite-1.44-assessment.md).

## Sources

- npm registry: `@babylonjs/lite` 1.39.3 (2026-11-12), 1.40.0 (11-16), 1.40.1 (11-18), 1.40.2 (11-20), 1.41.0 (11-23),
  1.42.0 (11-26), 1.43.0 (11-30), 1.43.1 (12-03), 1.44.0 (12-07); `@babylonjs/lite-gl` 1.27.1 (12-07).
- The `CHANGELOG.md` inside the 1.44.0 tarball, and the shipped 1.39.2, 1.43.0, 1.43.1 and 1.44.0 tarballs. The modules
  core depends on were diffed between 1.39.2 and 1.44.0; the prefilter, the shadow fit and the error codes were also
  checked in 1.43.0 and 1.43.1.
- Not read: the pull requests themselves.

## Changes that affected Underglass

| Change | Effect on Underglass | Done |
| --- | --- | --- |
| 1.40.1: directional shadow maps are fitted to the bounds of thin instances (#919) | **Core had a workaround for the missing fit (L14):** it wrote the union of a part kind's placements into the mesh's `boundMin` and `boundMax`. Lite now applies every instance's matrix to those bounds, so each placement counted twice and the map was fitted to too large an area. Nothing fails to compile | The workaround is removed. Lite computes the same box from the mesh's own bounds, skips hidden instances (zero matrices) and ignores a kind with none placed, which core did by hand |
| Error codes renumbered again | "WebGPU adapter not available" is `#70` (it was `#54`). Without the change, a browser with `navigator.gpu` but no adapter would show the opaque code. The unit test that decodes the code caught it | `LITE_NO_ADAPTER_CODE = 70` |

The playground's shadow probe and the Instrument prototype had copied the same bounds workaround, and no longer do.

The exports removed between 1.39.2 and 1.44.0 (`addTextRenderable`, `addDepthHostedSpriteLayer` and the two billboard
`add…` functions) are not used here. The effect renderer, which draws every layer, changed only in its error numbers and
import order.

## Findings

- **L1 (prefiltered mips turned 180°):** unchanged in 1.43.0, whose prefilter shader is identical to 1.39.2's. Fixed in
  1.43.1, see below.
- **L6 (transmission inside a layer scene):** partly fixed. The frame now passes WebGPU validation and GPU stays on, but
  Lite still clears everything drawn before it, and its grab is still 1024². Core keeps its own glass shader. The probe
  that records this (`ui-probe-instrument-materials`) expected the validation error, and now expects the cleared page.
- **L14 (the shadow fit of thin instances):** fixed by #919.
- **L30:** `surface.js` still marks the swapchain target `_eager`, and the PCF generator still keeps its map in
  `_depthTexture`, so core's release through that field still applies.
- Others: not reassessed.

## Why not 1.43.1 or 1.44.0

1.43.1 moved the GGX prefilter of `loadHdrEnvironment` to a shared `prefilterCubeTexture`, whose face table follows
WebGPU's cube convention. Mips 1 and up then agree with mip 0, which is the fix L1 asks for.

The Rendering Model (2D.5, `environmentTurn`) describes the turned mips, and the Instrument materials were calibrated
with them. With correct mips, rough and brushed parts reflect a different part of the studio, so their look changes.
Taking 1.43.1 or later therefore means changing the Rendering Model, its reference implementation and conformance data,
and reviewing the materials. That is a change of its own, tracked in
[#420](https://github.com/RaananW/underglass/issues/420).

## Results

On Windows 11 with Chrome Canary 161.0.8208.0, on 2026-12-08, headless unless stated:

| Check | Result |
| --- | --- |
| `test:browser` | 1,341 passed, 4 skipped |
| `test:browser:probes` | 61 passed, 1 skipped, 1 failed: the L6 experiment, which expected the old validation error. Its file passes with the updated expectation (3 tests) |
| Headed Canary window: `surface`, `core-layer-exactness`, `core-scene-media-change`, `core-instrument`, `ui-instrument-conformance`, `ui-probe-instrument-shadows` | 60 passed |
| `test:showcase`, `test:package` (React 18 and 19) | passed |

**The shadow fix is covered by existing tests.** With 1.43.0 and the old bounds workaround, `core-post` (broken shadows on
the thin plates) and `ui-instrument-conformance` fail at DPR 1 and 2. Without the workaround they pass.

**GPU cost:** no consistent difference. `core-post` measures 300 animated frames per setting; it ran twice on each version,
alternating. With the default stages, the sum of the layers' median GPU times was:

| | 1.39.2 | 1.43.0 |
| --- | --- | --- |
| DPR 1 | 2.62 and 2.69 ms | 2.82 and 2.62 ms |
| DPR 2 | 4.39 and 3.93 ms | 4.52 and 3.67 ms |

CPU time per frame and phones were not measured.
