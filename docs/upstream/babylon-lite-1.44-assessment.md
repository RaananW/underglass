# Babylon Lite 1.43.0 to 1.44.0: upgrade

`packages/core` moves from `@babylonjs/lite` **1.43.0** to **1.44.0**. Written on 2026-12-09. It continues
[babylon-lite-1.43-assessment.md](babylon-lite-1.43-assessment.md), which left this step out because it changes how some
Instrument parts look ([#420](https://github.com/RaananW/underglass/issues/420)). Findings are numbered as in
[babylon-lite.md](babylon-lite.md).

Sources: the `CHANGELOG.md` and the shipped modules of 1.43.0, 1.43.1 and 1.44.0. The pull requests were not read.

## What changes

**L1 is fixed (1.43.1).** Lite blurs the studio environment into a chain of mips, and rough materials reflect the blurred
ones. Up to 1.43.0 every blurred mip was turned 180° against the sharp one. The shared `prefilterCubeTexture` that replaced
the old prefilter uses WebGPU's own cube-face directions, so all mips agree.

The [Rendering Model](../ui-library/rendering-model.md#change-log) followed the turn on purpose and now drops it.

No source change was needed in core. "WebGPU adapter not available" is still `#70`.

## Who sees a difference

Core builds a reflection cube of its own for a layer that reflects the page (`environment.page`), and blurs it itself with
the correct directions. Those layers never saw the turn. Lite's mips are used by the other Instrument layers:

- every layer past the limit of four page probes on a stage (status `budget`);
- layers with `environment.page` off, or whose probe could not be built.

On a stage with more than four Instrument layers, the same brushed metal therefore looked different from layer to layer.

**The showcase's Instrument gallery, 1.43.0 against 1.44.0** (headless, DPR 1, light and dark):

- Wave 1, 2 and 3, Everyday forms and Input forms: at most 1 level, the same as between two runs of one version.
- The synthesiser, which has more than four layers: about 1.3 to 1.5% of its pixels change. In the premium character's
  light theme, the one that was mapped, they are all in the Modulation and the Pads and keys panels. Their knobs are
  brighter and their edges look more like those of the other panels.

The materials and the studio were not retuned.

## Results

Tested on Canary 161.0.8209.0 with one RTX 3080, on 2026-12-09.

- `npm run typecheck`, `npm run test:unit` (482 passed, 1 skipped) and `npm run test:compiler:unit` (129 passed).
- `npm run test:browser`: 1341 passed, 4 skipped. `npm run test:browser:probes`: 62 passed, 1 skipped.
- A headed Canary window (`surface`, `core-layer-exactness`, `core-scene-media-change`, `core-instrument`,
  `ui-instrument-conformance`, `ui-probe-instrument-shadows`): 60 passed.
- `npm run test:package`: React 18 and 19 passed.
- `npm run test:showcase` passed twice. The first attempt, while the machine was busy, failed with "Native refresh did
  not settle within 3000 ms" on the Instrument gallery's first settle. It did not fail again on a quiet machine.
- The Rendering Model suite passes against 1.44.0 and fails against 1.43.0 (see
  [its change log](../ui-library/rendering-model.md#change-log)).

**GPU cost per frame** (`core-post`, the sum of the layers' median GPU times in ms, mean of two runs each):

| Setting | DPR 1, 1.43.0 | DPR 1, 1.44.0 | DPR 2, 1.43.0 | DPR 2, 1.44.0 |
| --- | --- | --- | --- | --- |
| defaults | 2.88 | 2.88 | 3.70 | 4.10 |
| TAA | 3.60 | 3.24 | 4.62 | 4.55 |
| contact shadows | 3.64 | 3.18 | 5.18 | 5.21 |
| SSGI | 3.51 | 2.75 | 4.49 | 4.46 |

The GPU timer counts in steps of 0.066 ms, and the two runs of one version differ by up to 1.1 ms. None of these
differences goes beyond that noise. CPU cost and phones were not measured.

The playground's gzipped JavaScript grows by about 4.7 KB (825,964 to 830,638 bytes, about 0.6%).
