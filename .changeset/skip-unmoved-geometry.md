---
"@underglass/core": patch
---

A frame that moves one layer no longer recomputes and reads back the native geometry of the others. A layer's matrix, clip and applied transform are checked again after any change to the page, the frame or the layer, and after every native paint; in between, the browser still holds what was read back. Nothing visible changes.
