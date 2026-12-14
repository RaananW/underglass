/**
 * Regression tests for edge cases in the compiler's CSS analysis (selector overlap, shorthand reset order,
 * CSS-wide keywords, vendor prefixes and easing canonicalization). No browser; run with `node --test`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import postcss from "postcss";
import { compileStylesheet } from "../../packages/css-compiler/src/index.mjs";
import { underglass } from "../../packages/css-compiler/src/vite.mjs";
import { sameEasing } from "../../packages/core/src/compiled.ts";

// Minimal keyframes (translate and fade) named `name`.
const frames = (name = "float") => `@keyframes ${name} {
  from { transform: translate(0px, 0px) rotate(0deg) scale(1); opacity: 1; }
  to { transform: translate(10px, 0px) rotate(0deg) scale(1); opacity: 0.5; }
}`;
// Helpers: `compile` returns the parsed animations; `refused` asserts a `CssSyntaxError` raised by the compiler.
const entry = (name = "float") => ({ id: "card", stylesheet: "./card.css", selector: ".card", animations: [name] });
const compile = (css, name = "float") => compileStylesheet(css, [entry(name)], { filename: "/p/card.css" });
const refused = css => assert.throws(() => compile(css), error => error.name === "CssSyntaxError" && error.message.includes("Underglass:"));

test("overlap check compares selector boundaries, not substrings", () => {
  const base = `.card { animation: float 1s linear both; }\n${frames()}`;
  assert.equal(compile(`${base}\n.card-header { transform: none; }`).length, 1);
  assert.equal(compile(`${base}\n.card2 { opacity: 0.5; }`).length, 1);
  refused(`${base}\n.card { opacity: 0.5; }`.replace(".card { opacity", ".card:hover { opacity"));
  refused(`${base}\n.wrap .card.hot { opacity: 0.5; }`);
  refused(`${base}\n.a, .card { opacity: 0.5; }`);
});

test("animation shorthand resets earlier longhands per the cascade", () => {
  const ok = compile(`.card { animation-duration: 2s; animation: float 1s linear both; }\n${frames()}`);
  assert.equal(ok[0].timing.duration, 1000);
  refused(`.card { animation-duration: 2s; animation: float linear both; }\n${frames()}`);
  const later = compile(`.card { animation: float 1s linear both; animation-duration: 2s; }\n${frames()}`);
  assert.equal(later[0].timing.duration, 2000);
  const reset = compile(`.card { animation-iteration-count: 5; animation: float 1s linear both; }\n${frames()}`);
  assert.equal(reset[0].timing.iterations, 1);
});

test("CSS-wide keywords match whole tokens only", () => {
  const named = compile(`.card { animation: initial-fade 1s linear both; }\n${frames("initial-fade")}`, "initial-fade");
  assert.equal(named[0].name, "initial-fade");
  for (const keyword of ["initial", "inherit", "unset", "revert", "revert-layer"]) {
    refused(`.card { animation: float 1s linear both; animation-duration: ${keyword}; }\n${frames()}`);
  }
});

test("vendor-prefixed animation declarations in a selected target fail clearly", () => {
  assert.throws(() => compile(`.card { animation: float 1s linear both; -webkit-animation-duration: 2s; }\n${frames()}`),
    error => /Vendor-prefixed -webkit-animation-duration/.test(error.message));
});

test("cubic-bezier easings are canonical numbers and compare numerically with browser serialization", () => {
  const css = `.card { animation: float 1s cubic-bezier(.1, .8, .7, 1) both; }\n${frames()}`;
  const [animation] = compile(css);
  assert.equal(animation.frames[0].easing, "cubic-bezier(0.1,0.8,0.7,1)");
  assert.ok(sameEasing("cubic-bezier(0.1, 0.8, 0.7, 1)", animation.frames[0].easing));
  assert.ok(sameEasing("ease", "cubic-bezier(0.25, 0.1, 0.25, 1)"));
  assert.ok(sameEasing("linear", "cubic-bezier(0,0,1,1)"));
  assert.ok(!sameEasing("ease-in", "ease-out"));
  assert.ok(!sameEasing("steps(2)", "linear"));
});

test("Vite plugin hoists a single IIFE on repeated placeholder occurrences and omits deprecated css.devSourcemap", async () => {
  const dir = await mkdtemp(join(tmpdir(), "underglass-vite-"));
  try {
    const cssPath = join(dir, "card.css");
    const cssText = `.card { animation: float 1s linear both; }\n${frames()}`;
    await writeFile(cssPath, cssText);
    await writeFile(join(dir, "underglass.config.json"), JSON.stringify({
      version: 1,
      target: "webgpu",
      unsupported: "error",
      entries: [{ id: "card", stylesheet: "./card.css", selector: ".card", animations: ["float"] }],
    }));

    const plugin = underglass();
    const inlineCfg = await plugin.config({ root: dir, css: { postcss: { plugins: [] } } }, { command: "build" });
    assert.equal("devSourcemap" in (inlineCfg?.css ?? {}), false, "must not inject deprecated css.devSourcemap");

    const fileCfg = await plugin.config({ root: dir }, { command: "build" });
    assert.equal("devSourcemap" in (fileCfg?.css ?? {}), false, "must not inject deprecated css.devSourcemap");
    await plugin.buildStart.call({
      async resolve(specifier) { return { id: specifier, external: false }; },
      addWatchFile() {},
    });
    const postcssPlugin = fileCfg.css.postcss.plugins.at(-1);
    await postcss([postcssPlugin]).process(cssText, { from: cssPath });

    // Unquoted marker (e.g. inside a comment) must return null without fabricating a sourcemap.
    assert.equal(plugin.renderChunk("// __UNDERGLASS_BUILD_PROGRAMS__\nexport const n = 1;"), null);

    // Single occurrence replaces inline with one IIFE and produces a non-empty sourcemap.
    const single = plugin.renderChunk('const a = "__UNDERGLASS_BUILD_PROGRAMS__";\nconst tail = 1;\n');
    assert.equal(single.code.match(/\(\(\)=>\{/g)?.length, 1);
    assert.ok(single.map?.mappings?.length > 0);

    // Repeated occurrences hoist one IIFE after the directive prologue so both references share one instance.
    const chunk = '"use strict";\nconst __underglass_compiled__ = 0;\nconst a = "__UNDERGLASS_BUILD_PROGRAMS__";\nconst b = \'__UNDERGLASS_BUILD_PROGRAMS__\';\nreturn [a, b, __underglass_compiled__];\n';
    const multi = plugin.renderChunk(chunk);
    assert.equal(multi.code.match(/\(\(\)=>\{/g)?.length, 1, "IIFE must only be emitted once per chunk");
    assert.ok(multi.code.startsWith('"use strict";\n'), "directive prologue stays first");
    assert.ok(multi.map?.mappings?.length > 0, "sourcemap mappings are preserved");
    const [a, b, original] = new Function(multi.code)();
    assert.equal(a, b, "all placeholder references evaluate to the same compiled object");
    assert.equal(original, 0, "existing identifiers do not collide with the hoisted binding");
    assert.equal(a.animations[0].id, "card/float");

    // Leading shebang + whitespace + directive prologue stays intact in linear time.
    const shebangChunk = `#!/usr/bin/env node\n${" ".repeat(4000)}'use strict';\nconst x = "__UNDERGLASS_BUILD_PROGRAMS__";\nconst y = "__UNDERGLASS_BUILD_PROGRAMS__";\n`;
    const withShebang = plugin.renderChunk(shebangChunk);
    assert.ok(withShebang.code.startsWith(`#!/usr/bin/env node\n${" ".repeat(4000)}'use strict';\nconst __underglass_compiled__=`));

    // Every directive stays in the prologue, whatever comments surround it and however its statement ends.
    const body = 'const x = "__UNDERGLASS_BUILD_PROGRAMS__";\nconst y = "__UNDERGLASS_BUILD_PROGRAMS__";\n';
    for (const [head, kept = head] of [
      ['"use client";\n'], ["'use server';"], ['"use client"\n'], ['/*! license */\n"use client";\n'], ['// note\n"use strict";\n"use client";\n'],
      ['"use client" // why\n'], ['"use client"; // why\n', '"use client"; '], ['/* a */ "use strict" /* b */;'], ['"it\\"s";\n'],
    ]) {
      const { code } = plugin.renderChunk(head + body);
      assert.ok(code.startsWith(`${kept}const __underglass_compiled__=`), `${JSON.stringify(head)} stays first: ${JSON.stringify(code.slice(0, 80))}`);
      const [x, y] = new Function(`${code}\nreturn [x, y];`)();
      assert.equal(x, y);
    }
    // A string that starts an expression is no directive: the binding goes before it.
    for (const head of ['"a".length;\n', '"a"\n  .length;\n', '"a" + 1;\n', '"a"\n  in {};\n']) {
      const { code } = plugin.renderChunk(head + body);
      assert.ok(code.startsWith("const __underglass_compiled__="), JSON.stringify(head));
      new Function(code)();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
