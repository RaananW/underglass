---
"@underglass/core": patch
---

A React commit that updates several Surfaces now reconciles and checks the presentation policy once, not once per Surface. Each
`update()` used to run its own reconcile and a policy pass over every layer inside the commit; they now share the commit's
`requestReconcile()` microtask, which still runs before the browser renders or dispatches the next input event. Comparing transforms
no longer serializes them to JSON. Measured on a commit that moves four Surfaces, its median cost halves (about 3 ms to 1.5 ms, and
6.5 ms to 3 ms at a 4x CPU slowdown).
