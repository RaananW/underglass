---
"@underglass/core": minor
---

GPU-owned motion follows the element's own `transform-origin`. `ownAnimation`, `ownCSSAnimation` and `createMotion(...).own()` used to refuse an element unless its origin was `0 0`, so an ordinary rotating or scaling animation, with the CSS default `50% 50%`, could not move to the GPU. Any 2D origin in pixels or percentages now works, and pixels and hits pivot where the browser's own animation does. Compiled motion still needs `0 0`.
