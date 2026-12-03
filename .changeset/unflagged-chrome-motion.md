---
"@underglass/core": patch
---

GPU-owned motion works in Chrome as it ships. Chrome exposes `KeyframeEffect.iterationComposite` only with `--enable-experimental-web-platform-features`, and Underglass required it to read `"replace"`, so in Chrome 157 and later without that flag every animation handed to the GPU (`createMotion`, owned CSS and Web Animations) was refused. A missing `iterationComposite` now counts as the spec default, `"replace"`.
