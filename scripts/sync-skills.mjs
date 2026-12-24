/**
 * Writes the reference files of the `underglass` agent skill, `skills/underglass/references/`, from `docs/`
 * (see `skill-references.mjs`). Run it with `npm run build:skills` after changing a Guide or Reference page, and
 * commit the result: the references are committed, and `npm run test:unit` fails while they are out of date.
 *
 * Replaces the whole folder, so a page that left the documentation leaves the skill too.
 */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { buildReferences, referencesDirectory } from "./skill-references.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const directory = join(root, referencesDirectory);
const built = await buildReferences(root);

await rm(directory, { recursive: true, force: true });
await mkdir(directory, { recursive: true });
for (const [file, content] of built) await writeFile(join(directory, file), content);
console.log(`Wrote ${built.size} reference files to ${referencesDirectory} from docs/`);
