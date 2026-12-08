---
"@underglass/core": patch
"@underglass/ui": patch
---

Brushed and rough Instrument parts reflect the studio the right way up. Babylon Lite 1.44.0 fixes a 180° turn in its blurred reflections. You can see the difference on layers that don't reflect the page: every Instrument layer after the first four on a stage, and layers with `environment.page` off. Their brushed metal is mostly brighter, and looks more like the layers that do reflect the page. Polished parts and glass look the same.

The Rendering Model's draft version 4 drops the turn too, so the expected colours in `instrument-4.json` change. `environmentTurn` in `@underglass/ui/reference` is deprecated and no longer used.
