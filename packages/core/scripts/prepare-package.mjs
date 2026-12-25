// Prepack step for `@underglass/core`: copies the repository's agent skill, `skills/underglass` (its
// `SKILL.md` and `references/`), into `packages/core/skills/underglass` so the packed tarball ships it
// (it is listed in the manifest's `files`). `npx skills sync` then gives a project the skill of the
// version it installed. The copy is generated and git-ignored: `skills/underglass` at the repository
// root is the only source. Run by the package's `prepack` script after `npm run build`; it takes no
// arguments and replaces the whole copy, so a reference that left the skill leaves the package too.
import { cp, rm } from "node:fs/promises";

const copy = new URL("../skills/underglass/", import.meta.url);
await rm(copy, { recursive: true, force: true });
await cp(new URL("../../../skills/underglass/", import.meta.url), copy, { recursive: true });
