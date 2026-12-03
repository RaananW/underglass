---
"@underglass/core": minor
"@underglass/react": minor
"@underglass/vue": minor
---

Removed the deprecated APIs, ahead of 1.0. Each had a replacement or no effect:

- The `/experimental-worker` and `/experimental-worker/thread` subpaths of `@underglass/core` and `@underglass/react`: import `/worker` and `/worker/thread`, the same modules.
- The `captureHost` mount option: native capture happens on `outputCanvas`, and the option was unused. Remove it; the element you passed is no longer removed on `dispose()`.
- `admissionPolicy: "automatic"`: it behaved exactly like `"explicit"`, the default. It now throws; omit the option. `AdmissionPolicy` is now just `"explicit"`.
- `state().admission.pending` (always `false`), `state().admission.attempts` (always `0`) and `state().runtimeResources.readmissionFrames` (always `0`): count admission attempts with `state().metrics.admission.attempts`.
