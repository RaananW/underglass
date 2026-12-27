---
"@underglass/ui": patch
---

Fix a Strata Dialog's machined parts flickering while it opens or closes at the Instrument level. On some stage sizes the depth motion's 1.5% scale changed the shape of the plate's rim or of the keys, so the whole layer was built again and drawn at the Relief level for a few frames in the middle of the motion. The parts are now sized for the panel at rest.
