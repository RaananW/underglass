# Babylon Lite 1.44.0 to 1.45.0 and lite-gl 1.27.1 to 1.28.0: upgrade

`packages/core` moves from `@babylonjs/lite` **1.44.0** to **1.45.0**, and the playground from `@babylonjs/lite-gl`
**1.27.1** to **1.28.0**. Written on 2026-12-15. It continues
[babylon-lite-1.44-assessment.md](babylon-lite-1.44-assessment.md). Findings are numbered as in
[babylon-lite.md](babylon-lite.md).

Sources: the `CHANGELOG.md` inside the 1.45.0 tarball and the shipped modules of both versions, compared without comments
and error numbers. The pull requests were not read.

## What changes

51 modules of Lite differ, many of them only because the bundler renamed a chunk they import, and 13 are new apart from
those chunks. Most of the rest belong to features core does not use: Gaussian splats, particles, text, billboards and
glTF. No export was removed.

| Change | What it means here |
| --- | --- |
| Custom renderables can join a scene after `registerScene` | The scene modules were reorganised for it. Meshes and materials, the only things core adds, are still grouped and built the same way |
| `registerScene` runs its build queue again if a material swap adds work | No difference for core's scenes |
| A first HTML texture upload is retried on up to 8 paints | Not used: core captures its layers itself |
| Point light shadows, `prepareTextPipeline`, SPZ splats in glTF | Opt-in, not used |
| lite-gl: HTML-in-Canvas element textures | Opt-in, not used. Only the playground's backend probe uses lite-gl |

Many error numbers moved. "WebGPU adapter not available", which core recognises, is still `#70`.

None of the findings in [babylon-lite.md](babylon-lite.md) is named in the changelog, and no source change was needed.

## Results

Tested on Windows 11 with one RTX 3080, on 2026-12-15.

Before the effect transitions ([#457](https://github.com/RaananW/underglass/pull/457)) were merged, on Canary
161.0.8218.0, which updated itself to 161.0.8219.0 near the end of the browser suite:

- `npm run typecheck`, `npm run test:unit` (536 passed, 1 skipped) and `npm run test:compiler:unit` (130 passed).
- `npm run test:browser`: 1354 passed, 4 skipped. `npm run test:browser:probes`: 62 passed, 1 skipped.
- `npm run test:showcase`, `npm run test:package` (React 18 and 19) and `npm run test:worker` passed.

On top of them, on Canary 161.0.8219.0:

- Build, `npm run typecheck` and `npm run test:unit` (541 passed, 1 skipped).
- `effect-transitions`, `vanilla`, `surface`, `core-layer-exactness`, `core-scene-media-change`, `core-instrument` and
  `ui-instrument-conformance`: 91 passed, 4 skipped, both headless and in a headed window.

The playground's gzipped JavaScript grows by 444 bytes (976,606 to 977,050, about 0.05%). GPU and CPU cost per frame were
not measured: the modules that draw core's layers and parts did not change.
