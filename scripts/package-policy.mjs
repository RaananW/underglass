/**
 * The exact file allowlists of the packed `@underglass/react`, `@underglass/core` and `@underglass/vue` archives.
 *
 * Not run directly: imported by `package-consumer.mjs` (`npm run test:package`), `release-validation.mjs`,
 * `worker-validation.mjs` and `tests/unit/package.unit.test.mjs`, which compare `npm pack --json` file
 * lists against them. Takes no flags or environment and writes nothing; a mismatch throws an assertion error.
 */
import assert from "node:assert/strict";

// Each package emits one ES module per package export.
const entries = ["index", "build", "worker", "worker-thread"].map(name => `dist/library/${name}.js`);
// Base names of the emitted `dist/library/*.d.ts` declaration files. A module that starts or stops
// emitting a declaration must be reflected here, or pack validation fails.
const coreDeclarations = [
  "admission", "affine", "animation", "build", "clone-data", "compiled", "compiler", "composition", "css-animation",
  "device-lifecycle", "effect-transition", "effects", "capture-probe", "emitters", "engine-failure", "enrollment", "hosts", "index", "instrument", "instrument-assets", "instrument-glass", "instrument-gltf", "instrument-mesh", "instrument-pass", "instrument-post", "instrument-scene", "module", "motion",
  "filters", "mount-boundary", "mutations", "native", "publication", "relief", "renderer", "ripple", "runtime", "stage", "state", "swap-cover", "timeline", "transitions-pack", "viewport",
  "worker", "worker-controller", "worker-thread", "worker-protocol",
];
const reactDeclarations = ["build", "first-render", "index", "react", "worker", "worker-thread"];
// The reference files of the `underglass` agent skill (`skills/underglass/references/`), without `.md`. A Guide
// or Reference page that joins or leaves the skill must be reflected here: `tests/unit/package.unit.test.mjs`
// compares this list with the folder.
const skillReferences = [
  "guide-astro", "guide-components", "guide-concepts", "guide-effects", "guide-frameworks", "guide-getting-started",
  "guide-html-in-canvas", "guide-motion", "guide-polyfill", "guide-server-rendering", "guide-troubleshooting",
  "reference-api", "reference-distribution", "reference-effects", "reference-worker",
];
/**
 * Sorted package-relative paths of the `underglass` agent skill inside the `@underglass/core` archive: a copy of
 * the repository's `skills/underglass`, made by `packages/core/scripts/prepare-package.mjs`. Only core carries
 * it. `npx skills sync` links a skill it finds in a project's direct dependencies and installs none of two
 * packages' copies of one skill, so the adapters name core in their manifest's `skills` field instead.
 */
export const skillFiles = [
  "skills/underglass/SKILL.md", ...skillReferences.map(name => `skills/underglass/references/${name}.md`),
].sort();
/** Sorted package-relative paths that every packed `@underglass/react` archive must contain, and nothing else. */
export const packageFiles = [
  "package.json", "README.md", "LICENSE", "CHANGELOG.md", "docs/distribution.md", ...entries,
  ...reactDeclarations.map(name => `dist/library/${name}.d.ts`),
].sort();
/** Sorted package-relative paths that every packed `@underglass/core` archive must contain, and nothing else. */
export const corePackageFiles = [
  "package.json", "README.md", "LICENSE", "CHANGELOG.md", ...entries,
  "dist/library/filters.js", "dist/library/instrument-pass.js", "dist/library/instrument-scene.js", ...skillFiles,
  ...coreDeclarations.map(name => `dist/library/${name}.d.ts`),
].sort();

/** Sorted package-relative paths that every packed `@underglass/vue` archive must contain, and nothing else. */
export const vuePackageFiles = ["package.json", "README.md", "LICENSE", "CHANGELOG.md", "dist/library/index.js", "dist/library/index.d.ts"].sort();

/**
 * Asserts that `files` (the `files` array of an `npm pack --json` result, entries with `path` and `size`)
 * lists exactly `expected` (by default the `@underglass/react` allowlist) and that every member has a
 * positive byte size.
 */
export function validatePackageContents(files, expected = packageFiles) {
  assert.deepEqual(files.map(file => file.path).sort(), expected, "Package contents must match the exact distribution allowlist");
  for (const file of files) assert.ok(Number.isSafeInteger(file.size) && file.size > 0, `Invalid packed size: ${file.path}`);
}
