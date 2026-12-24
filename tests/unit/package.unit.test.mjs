/**
 * Unit test for the published-package allowlists in `scripts/package-policy.mjs`. Run with `npm run test:unit`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { packageFiles, corePackageFiles, vuePackageFiles, skillFiles, validatePackageContents } from "../../scripts/package-policy.mjs";

test("distribution allowlist rejects demos, evidence, source maps and private artifacts", () => {
  for (const expected of [packageFiles, corePackageFiles, vuePackageFiles]) {
    const valid = expected.map(path => ({ path, size: 1 }));
    assert.doesNotThrow(() => validatePackageContents(valid, expected));
    for (const path of ["src/demo.tsx", "dist/library/index.js.map", "dist/library/extra.js",
      "evidence/report.json", "node_modules/react/index.js", "session/files/private.json"]) {
      assert.throws(() => validatePackageContents([...valid, { path, size: 1 }], expected), /allowlist/);
    }
    assert.throws(() => validatePackageContents(valid.slice(1), expected), /allowlist/);
    assert.throws(() => validatePackageContents(valid.map(file => ({ ...file, size: NaN })), expected), /Invalid packed size/);
  }
  // The React archive carries only its adapter; the runtime declarations belong to core.
  assert.ok(packageFiles.includes("dist/library/react.d.ts") && !packageFiles.includes("dist/library/runtime.d.ts"));
  assert.ok(corePackageFiles.includes("dist/library/runtime.d.ts") && !corePackageFiles.includes("dist/library/react.d.ts"));
});

// `npx skills sync` gives a project the skill of the Underglass version it installed. It links a skill found in a
// direct dependency, and installs neither copy when two dependencies ship the same skill. So one package, core,
// carries the skill, and each adapter (the package an application installs) names core in its `skills` field.
test("the core archive carries the whole agent skill, and each adapter points at core for it", async () => {
  const manifest = async name => JSON.parse(await readFile(`packages/${name}/package.json`, "utf8"));
  const skill = (await readdir("skills/underglass", { recursive: true }))
    .filter(path => path.endsWith(".md")).map(path => `skills/underglass/${path.replaceAll("\\", "/")}`).sort();
  assert.deepEqual(skillFiles, skill, "scripts/package-policy.mjs must list exactly the files of skills/underglass");
  for (const path of skillFiles) assert.ok(corePackageFiles.includes(path), `core must ship ${path}`);
  for (const expected of [packageFiles, vuePackageFiles]) assert.ok(!expected.some(path => path.startsWith("skills/")));

  const core = await manifest("core");
  assert.ok(core.files.includes("skills/underglass"));
  assert.match(core.scripts.prepack, /^npm run build && node scripts\/prepare-package\.mjs$/);
  assert.equal(core.skills, undefined);
  for (const name of ["react", "vue"]) {
    const adapter = await manifest(name);
    assert.deepEqual(adapter.skills, [`npm:${core.name}`], `@underglass/${name} must name core's skill`);
    assert.ok(Object.hasOwn(adapter.dependencies, core.name) && !adapter.files.some(path => path.startsWith("skills")));
  }
  // The copy inside the package is generated at pack time; the repository holds the skill once.
  assert.ok((await readFile(".gitignore", "utf8")).split(/\r?\n/).includes("/packages/core/skills/"));
});
