# @underglass/css-compiler

## 1.2.3

### Patch Changes

- Updated dependencies [a897c15]
- Updated dependencies [05cb891]
- Updated dependencies [4e416d5]
  - @underglass/core@1.2.3

## 1.2.2

### Patch Changes

- Updated dependencies [7e31858]
- Updated dependencies [688978b]
- Updated dependencies [d1e95f5]
- Updated dependencies [7f9f91e]
  - @underglass/core@1.2.2

## 1.2.1

### Patch Changes

- 6788cbd: Update `@babylonjs/lite` to 1.48.0 in `@underglass/core` and `magic-string` to 1.5.3 in `@underglass/css-compiler`. The Underglass API and behaviour are unchanged.
- Updated dependencies [a339165]
- Updated dependencies [6788cbd]
  - @underglass/core@1.2.1

## 1.2.0

### Patch Changes

- Updated dependencies [4720ec1]
  - @underglass/core@1.2.0

## 1.1.0

### Patch Changes

- 25b4bbf: Update PostCSS to 8.5.35, which reads `! important` with a space or a comment in it, and whitespace after a hex escape, correctly.
- Updated dependencies [c0f8d3c]
- Updated dependencies [268b670]
- Updated dependencies [88f247f]
- Updated dependencies [bcea39c]
- Updated dependencies [21d65a2]
  - @underglass/core@1.1.0

## 1.0.0

### Major Changes

- 6e2f66a: Underglass is stable. From this release on, a breaking change to the public API comes only in a major version.
  
  Nothing has to change in an application that runs on 0.9. The worker and build entries and Strata's reference and conformance entries are advanced and may still change in a minor release. Diagnostics, exact pixels and the lowest browser version for GPU are not part of the promise. [Versioning and stability](https://github.com/RaananW/underglass/blob/main/docs/api.md#versioning-and-stability) has the details.

### Patch Changes

- Updated dependencies [6e2f66a]
  - @underglass/core@1.0.0

## 0.9.3

### Patch Changes

- 3c07c00: Fix the Vite plugin placing its compiled programs before `"use client"`, `"use server"` or a directive that follows a comment when a chunk uses them more than once, which turned the directive off.
- Updated dependencies [5d7bd1a]
- Updated dependencies [8451c40]
- Updated dependencies [a77b384]
- Updated dependencies [00dd465]
- Updated dependencies [75fe26b]
  - @underglass/core@0.9.3

## 0.9.2

### Patch Changes

- df953cc: Harden `@underglass/core` and `@underglass/css-compiler` safety:
  - Cap glTF node hierarchy visits against DAG fanout and validate GLB headers/chunks, buffer views, strides, and byte alignment.
  - Clean up partially allocated pass renderers, background wrappers, and textures when pass creation, presentation, or reconciliation throws.
  - Use `WeakMap` interning for `passShaders` to avoid retaining dropped effects and guard projective `w <= 1e-6` near/behind the horizon.
  - Make `enable({ whenVisible: true })` thresholds probe-aware and layout-responsive so compact or boundary-positioned stages do not stall.
  - Replace cross-realm `instanceof` checks in `createCanvasHosts` and `createMountBoundary` with realm-safe HTML element checks.
  - Hoist a single compiled IIFE per chunk in the Vite CSS compiler plugin and remove deprecated `css.devSourcemap` overrides.
- Updated dependencies [df953cc]
- Updated dependencies [30275c0]
- Updated dependencies [dabfc79]
- Updated dependencies [f8ef532]
- Updated dependencies [3a84a36]
  - @underglass/core@0.9.2

## 0.9.1

### Patch Changes

- Updated dependencies [865e701]
- Updated dependencies [79605db]
  - @underglass/core@0.9.1

## 0.9.0

### Patch Changes

- Updated dependencies [1eb6dcc]
- Updated dependencies [dc1f311]
- Updated dependencies [7cda87d]
- Updated dependencies [887473d]
  - @underglass/core@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [0f1e4ff]
  - @underglass/core@0.8.0

## 0.7.1

### Patch Changes

- Updated dependencies [7e3da5d]
  - @underglass/core@0.7.1

## 0.7.0

### Patch Changes

- f34ee42: Underglass no longer calls itself experimental; the README of each package is updated. The packages stay 0.x, so the API may still change between minor versions.
- Updated dependencies [f0ea56b]
- Updated dependencies [5d07ff0]
- Updated dependencies [f489a7c]
- Updated dependencies [080e759]
- Updated dependencies [f34ee42]
- Updated dependencies [b84c7e9]
- Updated dependencies [24b6ae7]
- Updated dependencies [d74ea00]
- Updated dependencies [56c77d2]
- Updated dependencies [af7d540]
- Updated dependencies [47b6eb2]
- Updated dependencies [e1cf0f3]
  - @underglass/core@0.7.0

## 0.6.2

### Patch Changes

- 77e4886: Update dependencies: `postcss` 8.5.34 in the CSS compiler.
- @underglass/core@0.6.2

## 0.6.1

### Patch Changes

- Updated dependencies [2067b0e]
  - @underglass/core@0.6.1

## 0.6.0

### Patch Changes

- @underglass/core@0.6.0

## 0.5.0

### Patch Changes

- Updated dependencies [edc754a]
- Updated dependencies [967461b]
- Updated dependencies [64a8357]
  - @underglass/core@0.5.0

## 0.4.1

### Patch Changes

- @underglass/core@0.4.1

## 0.4.0

### Patch Changes

- 4054e2f: The npm pages of all five packages link https://underglass.dev as their homepage.
- Updated dependencies [cfac7eb]
- Updated dependencies [0c21def]
- Updated dependencies [4054e2f]
  - @underglass/core@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [29e1c82]
  - @underglass/core@0.3.0

## 0.2.5

### Patch Changes

- 4083e92: Updates `magic-string` to 1.4.5 and `postcss` to 8.5.32.
- Updated dependencies [e487884]
  - @underglass/core@0.2.5

## 0.2.4

### Patch Changes

- @underglass/core@0.2.4

## 0.2.3

### Patch Changes

- Updated dependencies [d920425]
- Updated dependencies [55f7c0b]
  - @underglass/core@0.2.3

## 0.2.2

### Patch Changes

- 73fa6e1: Package READMEs: no stale version in the first line, install commands, links to underglass.dev and the repository, and absolute documentation links that work on npm. The Strata README describes everything the package ships, not only its first tier.
- Updated dependencies [73fa6e1]
  - @underglass/core@0.2.2

## 0.2.1

### Patch Changes

- Updated dependencies [4631168]
  - @underglass/core@0.2.1

## 0.2.0

### Minor Changes

- e2e3f58: Add `setMaterial(id, descriptor)`: a persistent, colour-only material on any enrolled layer, interactive or decorative (`interaction: "material"`). The layer's controls keep taking input. The runtime evaluates the material on a neutral grey, never on the captured pixels, and scales the layer by one brightness factor limited to `interior.max` (at most 0.1), so text and its background change together and contrast holds. A material runs before the effect chain in the same pass, persists across ordinary DOM and readmission, and is reported in `runtimeResources.materials` and `state().materials`. The per-layer uniform block grows from 44 to 52 floats (`LAYER_BLOCK_FLOATS`), and compiled program sets are now version 3: rebuild them with the matching CSS compiler.
- dc94e5b: Add tilted layers: `Transform` gains `tiltX`, `tiltY` (at most ±60 degrees, as CSS `rotateX`/`rotateY`) and `perspective` (default 1600 px), in `setTransform`, `animate` and typed motion. On the GPU, pixels and native hits follow the projection; in ordinary DOM the same matrix is applied as `matrix3d`. Admission proves projective hit testing on the installed browser before tilt is allowed on the GPU. A tilted layer must not be clipped by a viewport or its own overflow (crbug.com/573454036, WICG html-in-canvas#186). The per-layer uniform block grows to 56 floats and compiled program sets move to version 4: rebuild them with the matching CSS compiler.

### Patch Changes

- e2eb8aa: Update the PostCSS dependency to 8.5.31.
- 5e867f3: Prepare the packages for their first npm release: the five library packages are no longer marked `"private"` (they still publish nothing until the Release workflow is enabled), and their READMEs no longer describe them as private or unpublished. `@underglass/css-compiler`'s README no longer names a stale `0.0.0` version. `@underglass/ui` no longer ships TypeScript source: its `./astro` export is now `dist/astro/astro/index.js` with declarations, with the `.astro` components copied beside the JavaScript they import (your Astro build still compiles the `.astro` files), and the tarball carries only `dist`, the stylesheets, the scene schema and the conformance JSON, plus `dist/shared/*.d.ts` that the published declarations import.
- Updated dependencies [2bd3b69]
- Updated dependencies [9af1bff]
- Updated dependencies [6e53ffc]
- Updated dependencies [942a333]
- Updated dependencies [26c2aac]
- Updated dependencies [e4075a9]
- Updated dependencies [ac51e29]
- Updated dependencies [d8e22cc]
- Updated dependencies [eb867b1]
- Updated dependencies [6a258dc]
- Updated dependencies [e2e3f58]
- Updated dependencies [b333aca]
- Updated dependencies [b849f12]
- Updated dependencies [bac6bf3]
- Updated dependencies [af9921c]
- Updated dependencies [672d0b2]
- Updated dependencies [d44dbc5]
- Updated dependencies [1cefae6]
- Updated dependencies [c3a1d47]
- Updated dependencies [dc94e5b]
- Updated dependencies [bd6af09]
- Updated dependencies [aac065c]
- Updated dependencies [5e867f3]
- Updated dependencies [1ee5716]
- Updated dependencies [38eca1d]
  - @underglass/core@0.2.0

## 0.1.0

Baseline development version. Never published; recorded here so the first published release has a
starting point. Earlier development used version 0.0.0; the package now shares one version with the
other Underglass packages.

- Opt-in build-time compiler for selected CSS animations listed in `underglass.config.json`,
  producing literal WGSL and matching native-geometry samplers in `virtual:underglass/compiled`.
- Vite (`./vite`) and webpack (`./webpack`) integrations that reuse the application's own CSS, Sass,
  PostCSS and CSS Modules pipeline.
