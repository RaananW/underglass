---
"@underglass/core": minor
"@underglass/react": minor
"@underglass/vue": minor
---

Effect transitions: a layer with real controls can leave or arrive through an effect.

- `controller.effectTransition(id, effect, { duration, delay?, easing?, direction? })` runs a transition effect on a
  layer over time and returns `{ finished, cancel }`. The content is inert meanwhile and the frames capture and upload
  nothing. `out` (the default) ends with the layer gone and holds it so until it is removed, so removing it when
  `finished` resolves shows no frame of it in between; `in` ends with the layer as it is, interactive. A run of the
  same effect continues a running one from where it is. Reduced motion completes at once, and a hidden tab pauses it.
- Eight transitions, each a separate export that a bundler drops when it is not imported: `dissolveTransition`,
  `burnTransition`, `irisTransition`, `scanTransition`, `mosaicTransition`, `exposureTransition`,
  `blindsTransition` and `waterTransition`. They size themselves from the layer.
- `defineTransitionEffect` defines your own from 1 to 3 operations and a function of the progress.
- `Presence` (React and Vue) takes `{ effect, duration, delay?, easing? }` as its `enter` or `exit`.
