---
"@underglass/core": patch
---

`controller.invalidate(layerId)` now recaptures only the layer it names. Its paint can name no changed element, and core used to read
that as "anything may have changed" and recapture every layer. Core now remembers that it asked only for the layers it marked. A paint
core did not ask for still refreshes every layer it cannot attribute.
