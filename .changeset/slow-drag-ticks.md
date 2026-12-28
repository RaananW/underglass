---
"@underglass/ui": patch
---

Keep the haptic pulses of a slow gesture on a Strata control. A pulse was given only within a second of the press, so a rotary selector, knob, fader or jog wheel turned slowly stopped ticking part way through the drag, and a switch held for longer than a second did not pulse as it was let go. A gesture now lasts as long as the pointer is held and moving, and to its release. Haptics stay off by default.
