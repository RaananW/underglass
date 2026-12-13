---
"@underglass/ui": patch
---

Fix `@underglass/ui` React/Vue GPU hooks and DOM/GPU lifecycle cleanup:

- Forward all `StrataGpuOptions` fields in React `useStrataGpu` and prevent post-unmount microtask attach leaks.
- Defer Vue `useStrataGpu` watcher startup to `onMounted` for SSR safety, accept reactive `Ref<StrataGpuOptions | undefined>`, and watch explicit keys without deep-walking controller or binary parts.
- Make `attachStrata()` dialog dismissal synchronous on `detach()`, track per-document dialog layers and Escape listeners, and resolve trigger targets via `doc.getElementById`.
- Cancel active jog-wheel coasting and meter peak-hold `requestAnimationFrame` loops when their document delegates release.
- Validate `attachStrataGpu()` `panels` selectors up front, roll back partial side effects if initial `sync()` fails, abort in-flight HDR environment fetches on `detach()`, and avoid leaving CSS face/dome modes applied when initial `setMaterial()` fails.
