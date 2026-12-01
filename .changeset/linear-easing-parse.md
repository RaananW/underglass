---
"@underglass/core": patch
"@underglass/ui": patch
---

A timeline's `cubic-bezier(...)` easing is now parsed in linear time, so a long run of spaces in it can no longer stall the parse, and the Select's reading of a server-rendered `<option>` run checks the markup between options in one pass. Both accept and reject the same inputs as before.
