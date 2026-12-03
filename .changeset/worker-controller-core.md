---
"@underglass/core": patch
"@underglass/react": patch
---

`WorkerCanvasController`, the main-thread controller of the experimental worker compositor, moved from `@underglass/react/experimental-worker` to `@underglass/core/experimental-worker`, which now exports it with its `WorkerControllerOptions`, `WorkerControllerState` and `WorkerSurfaceLayout` types. `@underglass/react/experimental-worker` re-exports it, so React code is unchanged. `state()` now has a declared type. Disabling or a failure no longer sets the ordinary host's inline `display` to `block`: the host gets back the inline value it had before admission hid it.
