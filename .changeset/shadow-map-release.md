---
"@underglass/core": patch
---

An Instrument layer's shadow map (64 MB at the default size) is still released with its scene if a Babylon Lite update renames the internal field that holds it.
