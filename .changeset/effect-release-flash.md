---
"@underglass/core": patch
"@underglass/react": patch
"@underglass/vue": patch
---

Fix one frame of the old content after an exit through an effect. `Presence` removes its children in a commit after
the exit effect has taken them away, and released the layer in that commit, while the layer's texture still held the
children until the browser had painted the layer without them: for one frame they were shown again, whole. Cancelling
the handle of a layer that has gone (a completed `out` of `effectTransition` or `effectHandover`) now takes effect
with the capture of content that changed in the same task, so the layer is released in the first frame that shows the
new content. With the content unchanged it is released when the task ends, and a running transition is cancelled at
once, as before.
