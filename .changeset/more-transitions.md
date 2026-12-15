---
"@underglass/core": minor
"@underglass/react": minor
"@underglass/vue": minor
---

Four more built-in transition effects for `controller.effectTransition` and `Presence`, each a separate export that a
bundler drops when it is not imported:

- `pixelateTransition`: the layer breaks into blocks that grow, then drop out one after the other.
- `glitchTransition`: horizontal slices tear sideways, the colour channels part, and bands drop out.
- `genieTransition`: the layer is drawn into a funnel and poured through a point at the middle of its bottom edge.
- `foldTransition`: the layer folds up like a sheet of paper, into four panels that close on its top edge.

Like the others they size themselves from the layer and need WebGPU.
