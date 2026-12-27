---
"@underglass/core": patch
---

Starting GPU presentation no longer adds to a page's Cumulative Layout Shift. Chrome 158 to 160 recorded a layout shift for the root container when it moved into the output canvas, although nothing moved on screen: up to 0.12 on a page with a wide panel. The ordinary host is now hidden before the move instead of after it, so Chrome records nothing.

Checked with Chrome 159.0.8154.113 and Canary 162.0.8242.0 (which no longer has the bug) on Windows 11; WICG HTML-in-Canvas proposal `dc97a598` (2026-12-04). The Chromium hotlist was not checked.
