---
"@underglass/ui": patch
---

Strip W3C Design Tokens `$description` prose from compiled runtime JS token and character modules (`dist/tokens/strata.tokens.json.js` and `dist/tokens/characters/*.json.js`) and emit compact `JSON.parse` payloads while preserving full `$description` prose in source JSONs and the published `@underglass/ui/tokens.json`. Also de-barrel internal GPU and scope token imports and make `characterNames` tree-shakeable so GPU and `StrataScope` consumers do not pull unused built-in character payloads.
