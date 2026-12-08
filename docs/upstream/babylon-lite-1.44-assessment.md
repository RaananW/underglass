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
