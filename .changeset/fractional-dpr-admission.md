---
"@underglass/core": patch
---

GPU admission no longer fails at 125%, 150% and 175% display scaling. The output bitmap is the frame size times the
device pixel ratio, rounded, so on an axis where that rounds up the browser draws an element slightly larger than its
size times the ratio (at 150% and 721 CSS pixels, 1082 device pixels instead of 1081.5). The admission probe sized its
texture by the ratio alone, found the browser's image one pixel larger and fell back to ordinary DOM: every odd window
width or height at 150%, and about half of all window sizes at 125% and 175%. The probe texture now follows the
canvas's own bitmap-to-CSS scale.
