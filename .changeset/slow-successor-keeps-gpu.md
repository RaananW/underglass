---
"@underglass/core": patch
---

A busy machine no longer ends GPU when a page adds a layer, enlarges one or changes a custom effect. The GPU had 1.5 s to prepare such an update, and a slower one fell back to the ordinary DOM until the next `enable()`. Now `state().reason` reports `GPU update slow` after 1.5 s (with a console warning, counted in `metrics.slowSuccessors`) and the update goes on; only one that is still not ready after 15 s falls back. GPU errors still fall back at once.

When an update is not ready after 250 ms, the layers already on screen go on without it: their content changes, their moves and a resized output are drawn, and their native hits stay where their pixels are. Before, the screen kept its last frame until the update was ready. While a layer shrinks, only the layers that changed are captured, no longer all of them.

Checked with Canary 162.0.8246.0 and 162.0.8247.0 on Windows 11; WICG HTML-in-Canvas proposal `dc97a598` (2026-12-04).
