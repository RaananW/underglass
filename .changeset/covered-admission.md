---
"@underglass/core": patch
---

A page element over the stage's top left corner, such as a fixed header's link, no longer turns tilted layers off. `enable()` now makes its hit-test checks where the stage is free. If no place is free for the tilt check, `metrics.admission.last.projective.result` is the new value `"covered"` instead of `"failed"`: tilt stays refused, and the next tilt checks again. A browser whose hits are wrong on the free stage still reads `"failed"`.

Checked with Canary 162.0.8242.0 on Windows 11; WICG HTML-in-Canvas proposal `dc97a598` (2026-12-04).
