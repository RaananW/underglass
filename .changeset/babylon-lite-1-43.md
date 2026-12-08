---
"@underglass/core": patch
---

Babylon Lite 1.43.0. Lite now fits shadow maps to instanced parts itself, so core no longer does. A browser that exposes WebGPU but has no adapter is still reported as "WebGPU adapter unavailable": Lite renumbered that error from `#54` to `#70`.
