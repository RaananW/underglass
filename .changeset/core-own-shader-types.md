---
"@underglass/core": patch
"@underglass/react": patch
"@underglass/vue": patch
---

`CompiledProgramSet` and `WorkerProgram` are now described by Underglass's own types, `ShaderProgram` and `ShaderBinding`, instead of types from Babylon Lite. An engine update can no longer change them. `bindings` is now a required field, as the runtime has always required it. Programs made by the CSS compiler and `workerCompositorProgram` are unaffected.
