---
"@underglass/core": patch
---

Lazily code-split the 3D Instrument stack (`instrument-pass.js`) out of the initial `@underglass/core` entry bundle so 2D, Relief, and Objects consumers only download and parse it on demand, and strip comments and redundant whitespace from embedded WGSL shaders at build time.
