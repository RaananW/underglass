---
"@underglass/core": patch
---

A frame that changes the DOM is drawn once instead of twice. The browser presents a WebGPU draw made in its native paint event only with the next frame, where core's next draw replaced it. The paint now uploads the new pixels and leaves their draw to the next frame's callback. What is presented, and when, does not change. `settle()` and `state().publication.pending` cover the draw that is still to come.

Checked with Canary 162.0.8242.0 on Windows 11; WICG HTML-in-Canvas proposal `dc97a598` (2026-12-04). Of the Chromium hotlist only the first rows could be read.
