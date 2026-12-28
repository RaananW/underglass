---
"@underglass/core": patch
---

A layer that is resized keeps its native hits where its pixels are, in every frame, also when only its padding or border resized it. A layer that grew stayed on screen at its old size and place until its new capture was drawn (two frames, or all of a CSS transition), while its hits already had the new ones, and the draws of all layers waited for it. It is now drawn at its new place from its last capture at once, the part it gained takes hits when it is drawn, and the other layers move on meanwhile. Until then a rotated or tilted layer still takes hits in some or all of the part it gained: the browser cannot clip those exactly (WICG html-in-canvas#186).

Checked with Canary 162.0.8244.0 on Windows 11; WICG HTML-in-Canvas proposal `dc97a598` (2026-12-04). The Chromium hotlist page loaded without readable rows.
