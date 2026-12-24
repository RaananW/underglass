/**
 * Unit tests for the `underglass` agent skill (`skills/underglass`): that `SKILL.md` follows the Agent Skills
 * specification (https://agentskills.io/specification) and links every reference file, and that the committed
 * references are what `docs/` generates now (`scripts/skill-references.mjs`). Reads files relative to the
 * repository root, so run from the root with `npm run test:unit`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { basename } from "node:path";
import { repository, routes, site } from "../../examples/docs/pages.mjs";
import { buildReferences, reference, referenceFile, referenceLink, referencePages, referencesDirectory, skill } from "../../scripts/skill-references.mjs";

const map = routes(await readdir("docs/ui-library/components"));
/** A committed file with the line endings Git stores (a checkout may hold CRLF). */
const committed = async path => (await readFile(path, "utf8")).replace(/\r\n/g, "\n");

test("the skill's SKILL.md follows the Agent Skills specification", async () => {
  const text = await committed(`${skill}/SKILL.md`);
  const match = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  assert.ok(match, "SKILL.md starts with YAML frontmatter");
  const fields = new Map(match[1].split("\n").map(line => {
    const at = line.indexOf(": ");
    assert.ok(at > 0, `frontmatter line is "key: value": ${line}`);
    return [line.slice(0, at), line.slice(at + 2)];
  }));
  // The name is 1 to 64 lower-case letters, digits and single hyphens, and is the folder's name.
  assert.match(fields.get("name"), /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.ok(fields.get("name").length <= 64);
  assert.equal(fields.get("name"), basename(skill));
  // The description says what the skill does and when to use it, in at most 1024 characters and without tags.
  const description = fields.get("description");
  assert.ok(description.length >= 100 && description.length <= 1024, `${description.length} characters`);
  assert.ok(/\bUse when\b/.test(description) && !/[<>]/.test(description));
  assert.deepEqual([...fields.keys()].filter(key => !["name", "description", "license", "compatibility", "metadata", "allowed-tools"].includes(key)), []);
  assert.ok(match[2].split("\n").length < 500, "the body stays under 500 lines");
});

test("the skill's SKILL.md links every reference file, and only files that exist", async () => {
  const text = await committed(`${skill}/SKILL.md`);
  const files = (await readdir(referencesDirectory)).sort();
  const linked = new Set([...text.matchAll(/\]\((references\/[^)#\s]+)(?:#[^)\s]*)?\)/g)].map(match => match[1].slice("references/".length)));
  for (const file of linked) assert.ok(files.includes(file), `SKILL.md links references/${file}, which does not exist`);
  for (const file of files) assert.ok(linked.has(file), `SKILL.md does not say when to read references/${file}`);
  // Every other link is absolute: a relative one would leave the installed skill's folder.
  for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) assert.match(target, /^(?:references\/|https:\/\/)/, target);
});

test("the skill's references are the Guide and Reference pages, with links between them made local", () => {
  assert.deepEqual(referencePages.slice(0, 2), [["guide/html-in-canvas.md", "guide/html-in-canvas"], ["guide/getting-started.md", "guide/getting-started"]]);
  assert.ok(referencePages.some(([source]) => source === "api.md") && !referencePages.some(([source]) => source.startsWith("ui-library/")));
  assert.equal(referenceFile("guide/effects"), "guide-effects.md");
  assert.equal(referenceFile("reference/effects"), "reference-effects.md");

  const source = "guide/getting-started.md";
  const link = target => referenceLink(target, source, map);
  assert.equal(link("concepts.md"), "guide-concepts.md");
  assert.equal(link("../api.md#canvas-inside-a-layer"), "reference-api.md#canvas-inside-a-layer");
  // A published page the skill does not hold goes to the site, and an unpublished file to GitHub.
  assert.equal(link("../ui-library/components/knob.md"), `${site}/docs/strata/components/knob`);
  assert.equal(link("../architecture.md#gpu-first-contract"), `${repository}/blob/main/docs/architecture.md#gpu-first-contract`);
  for (const target of ["https://underglass.dev/", "#install", "chrome://flags/#canvas-draw-element"]) assert.equal(link(target), target);

  const short = reference("# Motion\r\n\r\nSee [concepts](concepts.md) and `[x](concepts.md)`.\r\n", "guide/motion.md", map);
  assert.equal(short, [
    "<!-- Generated from docs/guide/motion.md by `npm run build:skills`. Do not edit: change the source and run it again. -->",
    "# Motion",
    "",
    `Online: ${site}/docs/guide/motion`,
    "",
    "See [concepts](guide-concepts.md) and `[x](concepts.md)`.",
    "",
  ].join("\n"));
  // A long page lists its sections, without the headings inside fenced code.
  const long = reference(`# API\n\n## One\n\n\`\`\`md\n## Not a section\n\`\`\`\n\n## Two\n${"\nline\n".repeat(60)}`, "api.md", map);
  assert.ok(long.includes(`Online: ${site}/docs/reference/api\n\nSections:\n\n- One\n- Two\n\n## One\n`), long.slice(0, 300));
});

test("the skill's committed references are what docs/ generates now", async () => {
  const built = await buildReferences();
  const hint = "run `npm run build:skills` and commit the result";
  assert.deepEqual((await readdir(referencesDirectory)).sort(), [...built.keys()].sort(), `${referencesDirectory} holds other files than docs/ generates: ${hint}`);
  for (const [file, content] of built) {
    // `assert.ok`, not `assert.equal`: the diff of a whole page would bury the hint.
    assert.ok(await committed(`${referencesDirectory}/${file}`) === content, `${referencesDirectory}/${file} is out of date: ${hint}`);
  }
});
