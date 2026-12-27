---
"@underglass/core": patch
---

Resizing the frame no longer turns GPU off for good when a rotated layer crosses its edge. The presentation check made between the resize and the next layout pass compared the new frame with the output canvas's old size and refused the layer (`Viewport clipping requires positive axis-aligned layer transforms`). It now measures the canvas again before it refuses. A canvas that really does not end where the frame does is still refused.

Checked with Canary 162.0.8242.0 on Windows 11; WICG HTML-in-Canvas proposal `dc97a598` (2026-12-04). The Chromium hotlist showed only its first rows.
