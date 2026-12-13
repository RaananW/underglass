---
"@underglass/core": patch
"@underglass/css-compiler": patch
---

Harden `@underglass/core` and `@underglass/css-compiler` safety:
- Cap glTF node hierarchy visits against DAG fanout and validate GLB headers/chunks, buffer views, strides, and byte alignment.
- Clean up partially allocated pass renderers, background wrappers, and textures when pass creation, presentation, or reconciliation throws.
- Use `WeakMap` interning for `passShaders` to avoid retaining dropped effects and guard projective `w <= 1e-6` near/behind the horizon.
- Make `enable({ whenVisible: true })` thresholds probe-aware and layout-responsive so compact or boundary-positioned stages do not stall.
- Replace cross-realm `instanceof` checks in `createCanvasHosts` and `createMountBoundary` with realm-safe HTML element checks.
- Hoist a single compiled IIFE per chunk in the Vite CSS compiler plugin and remove deprecated `css.devSourcemap` overrides.
