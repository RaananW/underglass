---
"@underglass/ui": patch
---

Fix `useStrataGpu` in React and Vue when the `parts` option is written inline. Every render took all panels off the GPU and attached them again; now they stay attached until the contents of `parts` change. In Vue, any change to a value that reactive options read did the same; now only a changed option attaches again.
