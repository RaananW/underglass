---
"@underglass/core": patch
"@underglass/react": patch
"@underglass/vue": patch
---

`enable({ whenVisible: true })` waits until enough of the stage is in the viewport for the admission probe (96 CSS pixels per axis, or all of a smaller stage), admits then, and waits again if the stage leaves the viewport while the probe runs. While it waits, `state().admission.waiting` is `"visible"`, and `disable()`, `dispose()` or another `enable()` end the wait. An admission refused because the stage is off screen now carries `state().admission.reasonCode: "offscreen"`, so a page no longer has to match the reason's text. The new `EnableOptions` and `AdmissionReasonCode` types are exported from core and both adapters.
