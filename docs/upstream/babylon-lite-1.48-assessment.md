# Babylon Lite 1.45.0 to 1.48.0 and lite-gl 1.28.0 to 1.30.0: upgrade

`packages/core` moves from `@babylonjs/lite` **1.45.0** to **1.48.0**, and the playground from `@babylonjs/lite-gl`
**1.28.0** to **1.30.0**. Written on 2026-12-25. It continues
[babylon-lite-1.45-assessment.md](babylon-lite-1.45-assessment.md). Findings are numbered as in
[babylon-lite.md](babylon-lite.md).

Sources: the `CHANGELOG.md` inside the 1.48.0 tarball and the shipped modules of both versions, compared without comments
and error numbers. The pull requests were not read.

## What changes

53 modules of Lite differ and 29 are new. Most belong to features core does not use: glTF (neural textures,
specular-glossiness), Havok physics, particles, sprites and compute tasks. No module and no export was removed.

The exports core imports reach 258 modules. Nine of them differ, and none is new:

| Change | What it means here |
| --- | --- |
| Thin-instance GPU culling supports vertex-animation meshes: the culling shader was restructured and its parameter block has a new `vat` flag | Core turns GPU culling on for the Instrument's PBR part meshes. They have no vertex animation, so the flag is 0 and the shader multiplies and tests each instance as before |
| A scene node keeps its own matrix for position, rotation and scale instead of sharing a scratch matrix (the fix for physics on parented nodes) | Same values for core's meshes and cameras |
| Transparent sorting takes a draw distance from a renderable that has no world centre; the tie-break by `order` moved into a helper | For particles. Core's meshes sort as before |
| Specular-glossiness materials: the F0 code is chosen before the reflectance extension, and a renamed occlusion flag | Only glTF materials with that extension. Core builds its PBR materials itself and none uses it |
| `engine/version.js`, `error-messages.js` | The version, and messages for the new errors |

"WebGPU adapter not available", which core recognises, is still `#70`.

None of the findings in [babylon-lite.md](babylon-lite.md) is named in the changelog, and no source change was needed.

## Results

Tested on Windows 11 with one RTX 3080, on 2026-12-25, on Canary 162.0.8237.0, together with the other dependency
updates of [#487](https://github.com/RaananW/underglass/pull/487):

- `npm run typecheck`, `npm run test:unit` (546 passed, 7 skipped) and `npm run test:compiler:unit` (130 passed).
- `npm run test:compiler` and the release build (`node scripts/release-validation.mjs build-only`) passed.
- `npm run test:browser`: 1403 passed, 5 skipped, 1 failed. The failure is in `showcase-instrument` ("the character,
  the theme and the pointer light keep GPU and the built layers"): right after the switch to the studio character the
  `syn-sound` layer was not ready. It did not happen again: the test passed 15 times out of 15 afterwards, alone and
  with the rest of its file. Whether it also happens with Lite 1.45.0 was not checked.
- `npm run test:showcase`, `npm run test:package` (React 18 and 19) and `npm run test:worker` passed.

Not run: `npm run test:browser:probes`, and no suite in a headed window.

The playground's gzipped JavaScript grows by 723 bytes (978,758 to 979,481, about 0.07%), measured with both builds on
the other updated dependencies. GPU and CPU cost per frame were not measured: of the modules that draw core's layers
and parts, only thin-instance culling changed, and for core's meshes it does the same work.
