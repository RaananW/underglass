---
"@underglass/ui": patch
---

Reduce `@underglass/ui` runtime CPU work, forced layout reads, and memory growth:

- Cache `getBoundingClientRect()` reads per sync and scene-extraction pass across `attachStrataGpu`, `extractScene`, `protectedRects`, and `instrumentScene` while keeping fresh layout geometry on every subsequent pass.
- Memoize `theme.css()`, `WeakMap`-cache the flattened token index and material preset set in `resolveStrataScope()`, and memoize derived CSS/scope attributes and styles in React and Vue `StrataProvider`/`StrataScope`.
- Convert the global `profileMesh` geometry cache in `@underglass/ui` to a bounded LRU cache so dynamic or animated profile parameters cannot grow memory without bound.
