/**
 * Unit test for `examples/starter`, the standalone StackBlitz/degit starter: it installs the published
 * `@underglass/react`, so its range must cover the version in `packages/react` (kept in step by
 * `scripts/sync-starter.mjs`, see docs/releasing.md), and it must stay outside the root workspaces.
 * Run from the repository root with `npm run test:unit`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const json = async path => JSON.parse(await readFile(path, "utf8"));
const parse = version => version.match(/^(\d+)\.(\d+)\.(\d+)$/)?.slice(1).map(Number);

// Caret semantics for the ranges the starter may use: ^X.Y.Z (X > 0: same major; 0.Y.Z: same minor) or an exact version.
function covers(range, version) {
  const wanted = parse(version);
  assert.ok(wanted, `Version ${version} is not plain X.Y.Z`);
  const base = parse(range.replace(/^\^/, ""));
  assert.ok(base, `Unsupported starter range ${range}; use ^X.Y.Z`);
  const differs = wanted.findIndex((part, index) => part !== base[index]);
  if (!range.startsWith("^")) return differs === -1;
  if (differs !== -1 && wanted[differs] < base[differs]) return false; // below the range's floor
  return base[0] > 0 ? wanted[0] === base[0] : wanted[0] === 0 && wanted[1] === base[1];
}

test("the starter's @underglass/react range covers the version in packages/react", async () => {
  const starter = await json("examples/starter/package.json");
  const react = await json("packages/react/package.json");
  const range = starter.dependencies["@underglass/react"];
  assert.ok(covers(range, react.version), `examples/starter asks for ${range} but packages/react is ${react.version}; run node scripts/sync-starter.mjs`);
  assert.ok(!covers("^0.6.0", "0.7.0") && !covers("^0.6.0", "0.5.9") && covers("^0.6.0", "0.6.3") && covers("^1.2.0", "1.9.0"));
});

test("the starter installs standalone, not as a workspace of the root", async () => {
  const starter = await json("examples/starter/package.json");
  const root = await json("package.json");
  assert.ok(!root.workspaces.some(path => path.startsWith("examples/starter")), "the starter must install standalone");
  assert.equal(starter.stackblitz.startCommand, "npm run dev");
});

// StackBlitz (the README's "Open in StackBlitz") cannot run every release. It replaces TypeScript 7's native binary
// with `@webassembly/typescript` of the same version, and its install fails when that version does not exist; and
// Vite 8's pre-bundling stalls there. So these two are held: see docs/releasing.md ("The starter") before raising them.
test("the starter holds TypeScript on an exact version and Vite on 7, which StackBlitz can run", async () => {
  const { devDependencies } = await json("examples/starter/package.json");
  assert.ok(parse(devDependencies.typescript), `typescript is ${devDependencies.typescript}; pin an exact version that @webassembly/typescript has`);
  assert.match(devDependencies.vite, /^\^7\.\d+\.\d+$/, "Vite 8 stalls in StackBlitz; keep the starter on ^7");
});
