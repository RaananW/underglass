/**
 * Focused unit tests for `@underglass/core` lazy 3D Instrument code-splitting and
 * build-time WGSL comment/whitespace stripping (`packages/core/wgsl-strip.mjs`,
 * `packages/core/src/renderer.ts`, and emitted `packages/core/dist/library/*.js`).
 *
 * Run with `npm run test:unit`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";

import { stripWgslPlugin, stripWgslSource, transformWgslTemplates } from "../../packages/core/wgsl-strip.mjs";

function transpileCoreTs(url) {
  const filePath = fileURLToPath(url.split("?")[0]);
  const source = readFileSync(filePath, "utf8");
  return {
    format: "module",
    source: stripTypeScriptTypes(source, { mode: "transform", sourceUrl: filePath }),
    shortCircuit: true,
  };
}

const sourceImports = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.includes("/core/src/") && specifier.startsWith("./") && specifier.endsWith(".js")) {
      return next(specifier.replace(/\.js$/, ".ts"), context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith("file://") && url.includes("/core/src/") && url.split("?")[0].endsWith(".ts")) {
      return transpileCoreTs(url);
    }
    return next(url, context);
  },
});

const { createLazyInstrumentSlot } = await import("../../packages/core/src/renderer.ts");

test.after(() => sourceImports.deregister());

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test("wgsl-strip removes line comments, nested block comments, and redundant whitespace while keeping tokens intact", () => {
  const input = [
    "  // Leading line comment",
    "  struct VertexOutput {",
    "    /* outer /* nested */ comment */",
    "    @builtin(position)   position:   vec4f,",
    "  };",
    "",
    "  @fragment fn main(input: VertexOutput) -> @location(0) vec4f {",
    "    let validW = w > 1e-6; // trailing comment",
    "    return vec4f(1.0/*inline*/+ 0.0);",
    "  }",
  ].join("\n");

  const stripped = stripWgslSource(input);
  assert.ok(!stripped.includes("Leading line comment"));
  assert.ok(!stripped.includes("nested"));
  assert.ok(!stripped.includes("trailing comment"));
  assert.ok(!stripped.includes("inline"));
  assert.ok(stripped.includes("let validW = w > 1e-6;"));
  assert.ok(stripped.includes("return vec4f(1.0 + 0.0);"), "block comment between tokens collapses to space, never merging tokens");
  assert.ok(!stripped.includes("\n\n"), "blank lines are dropped");
  assert.ok(!stripped.includes("   "), "runs of spaces/indentation are collapsed");
});

test("wgsl-strip handles ${...} interpolations, nested wgsl templates, and leaves non-WGSL strings/URLs untouched", () => {
  const source = [
    'const endpoint = "https://example.com/a//b/*keep*/";',
    "const plain = `  // keep untagged template\n  https://example.com/path`;",
    "const regex = /https:\\/\\/example\\.com/g;",
    "function build(n, cond) {",
    "  return /* wgsl */ `",
    "    // Outer shader comment",
    "    @group(0) @binding(${n * 2}) var tex: texture_2d<f32>;",
    "    ${cond ? /* wgsl */ `",
    "      /* Inner comment */",
    "      let c = vec4f(${{ a: 1 }.a}.0);",
    "    ` : \"\"}",
    "    let x = ${n} + 1;",
    "  `;",
    "}",
  ].join("\n");

  const out = transformWgslTemplates(source);
  assert.ok(out.includes('"https://example.com/a//b/*keep*/"'), "regular string URL is untouched");
  assert.ok(out.includes("  // keep untagged template\n  https://example.com/path"), "untagged template is untouched");
  assert.ok(out.includes("/https:\\/\\/example\\.com/g"), "regex literal is untouched");
  assert.ok(!out.includes("Outer shader comment"), "outer WGSL comment is stripped");
  assert.ok(!out.includes("Inner comment"), "nested /* wgsl */ template comment is stripped");
  assert.ok(out.includes("@group(0) @binding(${n * 2}) var tex: texture_2d<f32>;"));
  assert.ok(out.includes("let c = vec4f(${{ a: 1 }.a}.0);"));
  assert.ok(out.includes("let x = ${n} + 1;"), "spaces around ${expr} token boundaries are preserved");
});

test("wgsl-strip bails out safely when ${...} appears inside an open WGSL comment", () => {
  const withLineCommentExpr = "const s = /* wgsl */ `// comment with ${expr}\nlet a = 1;`;";
  const lineOut = transformWgslTemplates(withLineCommentExpr);
  assert.ok(lineOut.includes("`// comment with ${expr}\nlet a = 1;`"), "template body is preserved verbatim on line-comment bailout");

  const withBlockCommentExpr = "const s = /* wgsl */ `/* block ${expr} */ let a = 1;`;";
  const blockOut = transformWgslTemplates(withBlockCommentExpr);
  assert.ok(blockOut.includes("`/* block ${expr} */ let a = 1;`"), "template body is preserved verbatim on block-comment bailout");
});

test("createLazyInstrumentSlot loads once, deduplicates concurrent requests, and reuses the created controller", async () => {
  const gate = deferred();
  let loads = 0, creations = 0, readyCalls = 0, disposed = 0;
  const slot = createLazyInstrumentSlot(
    () => { loads++; return gate.promise; },
    () => { throw new Error("unexpected error"); },
  );

  assert.equal(slot.current, undefined);
  assert.equal(slot.loading, false);
  assert.equal(slot.acquire(() => ({ id: 1 }), () => { readyCalls++; }), undefined);
  assert.equal(slot.acquire(() => ({ id: 1 }), () => { readyCalls++; }), undefined);
  assert.equal(loads, 1, "concurrent acquire() calls share one dynamic import");
  assert.equal(slot.loading, true);

  gate.resolve(options => {
    creations++;
    return { options, dispose() { disposed++; } };
  });
  await gate.promise;
  await Promise.resolve();

  assert.equal(slot.loading, false);
  assert.equal(readyCalls, 1, "onReady fires once when the lazy chunk resolves");
  const controller = slot.acquire(() => ({ id: 42 }), () => { readyCalls++; });
  assert.ok(controller);
  assert.equal(controller.options.id, 42);
  assert.equal(slot.acquire(() => ({ id: 99 }), () => { readyCalls++; }), controller, "reuses existing controller");
  assert.equal(creations, 1);

  slot.reset();
  assert.equal(disposed, 1);
  assert.equal(slot.current, undefined);
});

test("createLazyInstrumentSlot coordinates preload() with in-flight acquire() and cached factories", async () => {
  const gate = deferred();
  let loads = 0, readyCalls = 0;
  const slot = createLazyInstrumentSlot(() => { loads++; return gate.promise; }, () => { throw new Error("unexpected"); });

  const preloadPromise = slot.preload();
  assert.equal(slot.loading, true);
  assert.equal(slot.acquire(() => ({ tag: "first" }), () => { readyCalls++; }), undefined);
  assert.equal(loads, 1, "acquire() joins the in-flight preload()");

  gate.resolve(options => ({ options, dispose() {} }));
  await preloadPromise;
  assert.equal(readyCalls, 1, "acquire() callback fires once preload() resolves");
  const created = slot.acquire(() => ({ tag: "ready" }), () => { readyCalls++; });
  assert.equal(created.options.tag, "ready");

  let cachedLoads = 0;
  const cachedFactory = options => ({ options, dispose() {} });
  const fastSlot = createLazyInstrumentSlot(
    () => { cachedLoads++; return Promise.resolve(cachedFactory); },
    () => {},
    () => cachedFactory,
  );
  const syncController = fastSlot.acquire(() => ({ tag: "sync" }), () => { throw new Error("should not defer"); });
  assert.equal(syncController.options.tag, "sync");
  assert.equal(cachedLoads, 0, "cached module factory instantiates synchronously without calling load()");
});

test("createLazyInstrumentSlot prevents stale in-flight loads from firing after reset() or cancelPending()", async () => {
  const gate1 = deferred();
  let readyCalls = 0, creations = 0;
  const slot = createLazyInstrumentSlot(() => gate1.promise, () => { throw new Error("unexpected"); });

  slot.acquire(() => ({}), () => { readyCalls++; });
  assert.equal(slot.loading, true);
  slot.reset();
  assert.equal(slot.loading, false);

  gate1.resolve(() => { creations++; return { dispose() {} }; });
  await gate1.promise;
  await Promise.resolve();
  assert.equal(readyCalls, 0, "reset() suppresses stale load notification");
  assert.equal(creations, 0, "reset() never instantiates a controller on a disposed renderer");

  const gate2 = deferred();
  const slot2 = createLazyInstrumentSlot(() => gate2.promise, () => { throw new Error("unexpected"); });
  slot2.acquire(() => ({}), () => { readyCalls++; });
  slot2.cancelPending();
  assert.equal(slot2.loading, false);
  gate2.resolve(() => ({ dispose() {} }));
  await gate2.promise;
  await Promise.resolve();
  assert.equal(readyCalls, 0, "cancelPending() suppresses stale load notification");
});

test("createLazyInstrumentSlot handles dynamic import failure cleanly and retries after clearFailure()", async () => {
  const errors = [];
  let attempt = 0;
  const slot = createLazyInstrumentSlot(
    () => {
      attempt++;
      if (attempt === 1) return Promise.reject(new Error("chunk network error"));
      return Promise.resolve(options => ({ options, dispose() {} }));
    },
    error => errors.push(error),
  );

  assert.equal(slot.acquire(() => ({}), () => {}), undefined);
  await slot.pending;
  assert.equal(slot.failed, true);
  assert.equal(slot.loading, false);
  assert.equal(errors.length, 1);
  assert.match(String(errors[0]), /chunk network error/);

  // Repeated acquire() calls while failed must not spam dynamic imports on every frame.
  assert.equal(slot.acquire(() => ({}), () => {}), undefined);
  assert.equal(attempt, 1);

  slot.clearFailure();
  assert.equal(slot.failed, false);
  let readyCalls = 0;
  assert.equal(slot.acquire(() => ({}), () => { readyCalls++; }), undefined);
  await slot.pending;
  assert.equal(attempt, 2);
  assert.equal(readyCalls, 1);
  assert.ok(slot.acquire(() => ({ ok: true }), () => {}));
});

test("wgsl-strip normalizes Windows paths and CRLF line endings identically to POSIX", () => {
  const crlfSource = [
    "export const shader = /* wgsl */ `\r\n",
    "  // Windows CRLF comment\r\n",
    "  /* multiline\r\n",
    "     block comment */\r\n",
    "  @fragment fn main() -> @location(0) vec4f {\r\n",
    "    let x = ${value} + 1.0; // trailing\r\n",
    "    return vec4f(x);\r\n",
    "  }\r\n",
    "`;\r\n",
  ].join("");
  const lfSource = crlfSource.replace(/\r\n/g, "\n");

  const strippedCrlf = transformWgslTemplates(crlfSource);
  const strippedLf = transformWgslTemplates(lfSource);
  assert.ok(!strippedCrlf.includes("Windows CRLF comment"));
  assert.ok(!strippedCrlf.includes("block comment"));
  assert.ok(!strippedCrlf.includes("trailing"));
  assert.equal(
    strippedCrlf.replace(/\r\n/g, "\n"),
    strippedLf,
    "CRLF WGSL output matches LF output",
  );

  // Vite on Windows passes POSIX-style `D:/...` ids while `import.meta.dirname` produces `D:\...` roots.
  const plugin = stripWgslPlugin("D:\\a\\underglass\\packages\\core/src");
  const fromPosixId = plugin.transform(crlfSource, "D:/a/underglass/packages/core/src/composition.ts");
  assert.ok(fromPosixId && !fromPosixId.code.includes("Windows CRLF comment"), "matches POSIX id against Windows root");

  const fromLowerDriveWinId = plugin.transform(crlfSource, "d:\\a\\underglass\\packages\\core\\src\\relief.ts?raw");
  assert.ok(fromLowerDriveWinId && !fromLowerDriveWinId.code.includes("Windows CRLF comment"), "matches backslash id and drive casing");

  const outsideRoot = plugin.transform(crlfSource, "D:/a/underglass/packages/react/src/index.ts");
  assert.equal(outsideRoot, null, "ignores files outside srcRoot");
});

test("built @underglass/core splits 3D Instrument stack out of index.js and strips WGSL comments", t => {
  const dir = new URL("../../packages/core/dist/library/", import.meta.url);
  const indexPath = new URL("index.js", dir);
  if (!existsSync(indexPath)) {
    t.skip("packages/core/dist not built");
    return;
  }
  const passPath = new URL("instrument-pass.js", dir);
  const scenePath = new URL("instrument-scene.js", dir);
  assert.ok(existsSync(passPath), "packages/core/dist/library/instrument-pass.js must exist");
  assert.ok(existsSync(scenePath), "packages/core/dist/library/instrument-scene.js must exist");

  const indexJs = readFileSync(indexPath, "utf8");
  const passJs = readFileSync(passPath, "utf8");
  const sceneJs = readFileSync(scenePath, "utf8");

  assert.match(indexJs, /import\(["']\.\/instrument-pass\.js["']\)/, "index.js dynamically imports instrument-pass.js");
  for (const forbidden of [
    "underglass-capture-probe",
    "CAPTURE_WGSL",
    "function createInstrumentController",
    "underglass-instrument-",
    "Only glTF 2.0",
    "containmentFrontier",
  ]) {
    assert.ok(!indexJs.includes(forbidden), `index.js must not statically bundle 3D Instrument code (${forbidden})`);
    assert.ok(!sceneJs.includes(forbidden), `instrument-scene.js must not statically bundle 3D Instrument code (${forbidden})`);
  }
  assert.ok(passJs.includes("createInstrumentController"), "instrument-pass.js contains createInstrumentController");
  assert.ok(passJs.includes("underglass-capture-probe"), "instrument-pass.js contains capture-probe");

  // Worker and build sub-entries must never pull in the 3D Instrument chunk.
  for (const entry of ["build.js", "worker.js", "worker-thread.js"]) {
    const code = readFileSync(new URL(entry, dir), "utf8");
    assert.ok(!code.includes("instrument-pass"), `${entry} must not reference instrument-pass`);
  }

  // WGSL comments from tagged shaders must be stripped in the built bundles.
  assert.ok(!indexJs.includes("A displacement draws nothing from outside the layer's visible box"), "composition.ts WGSL comment stripped");
  assert.ok(!sceneJs.includes("Strata Rendering Model"), "relief.ts WGSL comment stripped");
});
