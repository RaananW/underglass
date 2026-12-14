---
"@underglass/ui": patch
---

Fix the first GPU scene of a Strata panel. When GPU turned on, a rocker, wall or slide switch could be drawn in the wrong place for up to half a second, because the panel was measured before its GPU styles applied. A panel with lights at the Relief or Objects level is also no longer marked as an Instrument panel, which could misplace a switch in it.
