---
"@underglass/core": patch
---

`admissionPolicy: "automatic"` is deprecated: it behaves exactly like `"explicit"`, the default, so omit the option.
`state().admission.pending`, `state().admission.attempts` and `state().runtimeResources.readmissionFrames` are
deprecated with it (always `false`, `0` and `0`); admission attempts are counted in `state().metrics.admission.attempts`.
Under either policy, a diagnosed fallback from GPU now reports `state().admission.intent` as `"blocked"` with its reason,
as a refused `enable()` already did; before, only `"automatic"` did. The dead readmission hooks are removed.
