---
"@underglass/core": patch
---

Core compiles ahead of time with fewer changes. A few patterns a static compiler cannot type or a non-browser host cannot run are written another way: objects handed to Babylon Lite name their fields instead of spreading, `state()` copies its metrics without `structuredClone`, and matrices are compared by their fields instead of through `toFloat64Array()`. Nothing changes in a browser.
