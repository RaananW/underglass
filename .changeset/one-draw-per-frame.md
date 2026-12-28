---
"@underglass/core": patch
---

A frame that changes the DOM and is drawn anyway (motion, a write, a playing effect) is drawn once instead of twice. The browser presents a WebGPU draw made in its native paint event only with the next frame, where core's next draw replaced it. The paint now uploads the new pixels and leaves their draw to the next frame, which makes it only when nothing else is drawn first. What is presented, and when, does not change. `settle()` waits for that draw.

Checked with Canary 162.0.8242.0 on Windows 11; WICG HTML-in-Canvas proposal `dc97a598` (2026-12-04). Of the Chromium hotlist only the first rows could be read.
