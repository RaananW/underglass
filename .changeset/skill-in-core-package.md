---
"@underglass/core": patch
"@underglass/react": patch
"@underglass/vue": patch
---

Ship the `underglass` agent skill inside the packages, so an AI coding agent reads the documentation of the version a project installed. Run `npx skills sync` in a project that depends on `@underglass/react`, `@underglass/vue` or `@underglass/core`: the `skills` CLI links the skill from `node_modules`, and it is updated with the package. `@underglass/core` carries the files (`skills/underglass`: a `SKILL.md` and the Guide and Reference pages, about 260 KB unpacked, never imported by an entry), and the adapters name it in the `skills` field of their manifests.
