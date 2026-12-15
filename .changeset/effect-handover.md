---
"@underglass/core": minor
"@underglass/react": minor
"@underglass/vue": minor
---

Effect handover: one call takes a layer out through a transition effect while another comes in.

- `controller.effectHandover(from, to, effect, { duration, delay?, easing?, offset? })` runs the two effect
  transitions on one clock and returns one `{ finished, cancel }`. Both layers change in the same frames, a hidden tab
  or a shader that still compiles holds both, and the frames capture and upload nothing, so a page or a card can be
  swapped for another without sequencing two calls by hand.
- `effect` is one transition effect for both layers, or `{ out, in }` for each its own. `offset` starts the arriving
  layer that many milliseconds after the leaving one (0 by default; negative starts it first).
- The layer that left ends gone and held, as after `effectTransition` with `direction: "out"`, so removing it when
  `finished` resolves shows no frame of it in between; the layer that arrived ends as it is, interactive.
- `cancel` ends both runs and leaves each layer as it is. A handover in the other direction with the same effect
  turns both layers round from where they are. A call that is refused for either layer changes neither.
- New types: `HandoverEffect` and `EffectHandoverOptions`, also exported from `@underglass/react` and
  `@underglass/vue`.
