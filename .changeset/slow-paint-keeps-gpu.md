---
"@underglass/core": patch
---

A browser that renders no frame for a while no longer ends GPU. Core gave the browser 1.5 s to paint the canvas after a change, and a busy machine or a stalled GPU process that took longer put the page back on the ordinary DOM until the next `enable()`. Now `state().reason` reports `GPU paint slow` after 1.5 s (with a console warning, counted in `metrics.slowPaints`), the last frame stays on screen, and the next frame shows the change. Only a browser that goes on rendering without painting the canvas, for 30 frames, still falls back with `native paint timed out`.

`settle()`, and starting GPU, no longer fail with "Native refresh did not settle" because the browser rendered no frame for 3 s.

Checked with Canary 162.0.8247.0 on Windows 11; WICG HTML-in-Canvas proposal `dc97a598` (2026-12-04).
