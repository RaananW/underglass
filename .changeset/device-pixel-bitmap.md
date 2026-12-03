---
"@underglass/core": patch
---

At fractional display scaling (125%, 150%, 175%), the GPU output canvas's bitmap now matches the canvas's real device pixels (`devicePixelContentBoxSize`), so the browser no longer stretches it by up to a device pixel. Browsers without that box, and emulated DPR, keep the previous rounded size.
