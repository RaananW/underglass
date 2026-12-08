---
"@underglass/core": patch
---

Transforms follow the element's `transform-box`. With `transform-box: content-box` (or `fill-box`) on an element with padding or borders, GPU-owned motion turned and scaled about the wrong point, and so did ordinary DOM for a layer with a rotation, scale or tilt, so it jumped when GPU turned on or off. Both now pivot where the browser does. Compiled motion on such an element, whose shader can only turn about the top left corner, is refused instead of drawn in the wrong place.
