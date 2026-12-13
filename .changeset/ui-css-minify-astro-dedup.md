---
"@underglass/ui": patch
---

Minify built Strata stylesheets (`dist/css/strata.css`, `dist/css/components.css`, `dist/css/tokens.css`) with `lightningcss` while preserving `@layer` cascade ordering and CSS semantics, and deduplicate `dist/astro/` by importing Vite's shared `dist/` modules directly instead of emitting duplicate copies into `dist/astro/lib/` (skipping `import type` dependencies at runtime).
