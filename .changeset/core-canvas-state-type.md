---
"@underglass/core": patch
"@underglass/react": patch
"@underglass/vue": patch
---

`controller.state()` now has a named type, `CanvasState`, exported with `CanvasAdmissionState` and `CanvasLayerState`. Its documented fields (mode, reason, admission, layers and a few flags) are the stable part. The counters and renderer details are typed as `CanvasDiagnostics`: they are for tests and bug reports, and may change in any release. Nothing changes at runtime.
