---
"@underglass/ui": minor
---

`@underglass/ui` ships one JavaScript file per source module instead of one bundle per entry, so a page that imports one React component loads that component's modules only (a `Button` in a fresh Vite app: about 9 KB over React instead of about 175 KB).

Breaking: the rendering model's reference implementation (`validateScene`, `shadePoint`, `renderScene`, the Objects, Scene and Instrument functions and their types) moves from `@underglass/ui/tokens` to the new `@underglass/ui/reference`, and the conformance generators (`buildConformance`, `instrumentCases` and the rest) to the new `@underglass/ui/conformance`. `@underglass/ui/tokens` keeps the tokens, themes, characters, `sceneSettings` and `instrumentSettings`. `@underglass/ui/scene.schema.json` is now served from `dist`, and the Astro entry's files moved inside the package; both subpaths are unchanged.
