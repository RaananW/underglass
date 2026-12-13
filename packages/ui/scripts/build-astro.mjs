/**
 * Builds the `@underglass/ui/astro` entry into `dist/astro/`, so the package ships JavaScript and declarations
 * instead of raw TypeScript. Runs from `npm run build` in this package, after `vite build` and `tsc`.
 *
 * Astro components are source by nature: the consumer's Astro build compiles `.astro` files. So `src/astro/*.astro`
 * files are copied with their relative `.ts` specifiers rewritten to `.js`, and `src/astro/*.ts` modules are
 * transpiled to ES2022 JavaScript (`dist/astro/index.js`, with `dist/astro/index.d.ts` listing the components).
 *
 * Shared modules outside `src/astro/` (`shared`, `dom`, `tokens`) are not duplicated into `dist/astro/lib/`:
 * imports resolve directly to Vite's already-built modules in `dist/` (`../shared/*.js`, `../dom/*.js`,
 * `../tokens/*.js`), and `import type` dependencies are never traced or emitted at runtime. Every non-type
 * import targeting `dist/` is verified against the built module's exports so missing exports fail the build.
 */
import { access, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { transformWithOxc } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const src = join(root, "src");
const dist = join(root, "dist");
const astroSource = join(src, "astro");
const out = join(dist, "astro");

const statementPattern = /^([ \t]*(?:import|export)\b)([ \t]+type\b)?([^;"'\n]*(?:\{[^};"']*\}[^;"'\n]*)?\bfrom[ \t]*|[ \t]+)(["'])(\.[^"'\n]+)\4/gm;
const frontmatterPattern = /^(---[ \t]*\r?\n)([\s\S]*?)(\r?\n---(?=[ \t]*(?:\r?\n|$)))/;

async function collectFiles(dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) result.push(...await collectFiles(full));
    else result.push(full);
  }
  return result.sort();
}

const isInside = (parent, target) => {
  const rel = relative(parent, target);
  return rel !== "" && !rel.startsWith("..") && rel !== target;
};

/** Maps a source path under `src/` to its built path under `dist/`. */
function distPath(sourceFile) {
  if (!isInside(src, sourceFile)) throw new Error(`${relative(root, sourceFile)}: import escapes src/`);
  return join(dist, relative(src, sourceFile)).replace(/\.ts$/, ".js");
}

/** Extracts runtime named exports required from an import/export clause, or `null` if the statement is type-only. */
function runtimeBindings(typeKeyword, clause) {
  if (typeKeyword) return null;
  const trimmed = clause.trim();
  if (!trimmed || trimmed === "from") return []; // side-effect import
  const braceMatch = trimmed.match(/\{([\s\S]*?)\}/);
  if (!braceMatch) return []; // default or namespace import
  const beforeBrace = trimmed.slice(0, braceMatch.index).replace(/,/g, "").trim();
  const names = [];
  let hasAny = false;
  for (const item of braceMatch[1].split(",")) {
    const entry = item.trim();
    if (!entry) continue;
    hasAny = true;
    if (/^type\s+/.test(entry)) continue;
    names.push(entry.split(/\s+as\s+/)[0].trim());
  }
  if (!beforeBrace && hasAny && names.length === 0) return null;
  return names;
}

const loadedModules = new Map();
async function verifyDistTarget(fromFile, sourceTarget, bindings) {
  const targetJs = distPath(sourceTarget);
  if (bindings === null) {
    // Type-only import: never loaded at runtime; ensure its declaration (or module) exists in `dist/`.
    const targetDts = targetJs.replace(/\.js$/, ".d.ts");
    try { await access(targetDts); return; } catch {}
    try { await access(targetJs); return; } catch {}
    throw new Error(`${relative(root, fromFile)}: missing dist declaration for type import ${relative(root, sourceTarget)}`);
  }
  try { await access(targetJs); }
  catch { throw new Error(`${relative(root, fromFile)}: missing built module ${relative(root, targetJs)}`); }
  if (!bindings.length) return;
  let mod = loadedModules.get(targetJs);
  if (!mod) {
    mod = await import(pathToFileURL(targetJs).href);
    loadedModules.set(targetJs, mod);
  }
  for (const name of bindings) {
    if (!(name in mod)) {
      throw new Error(`${relative(root, fromFile)}: ${relative(root, targetJs)} does not export '${name}' (add it as an entry in packages/ui/vite.config.ts)`);
    }
  }
}

async function rewriteCode(code, file) {
  const checks = [];
  const rewritten = code.replace(statementPattern, (all, lead, typeKw, clause, quote, spec) => {
    const target = resolve(dirname(file), spec);
    if (!/\.(ts|astro|js)$/.test(target)) {
      throw new Error(`${relative(root, file)}: unsupported relative import ${spec}`);
    }
    const fromOut = distPath(file);
    const toOut = distPath(target);
    if (!isInside(astroSource, target)) {
      checks.push(verifyDistTarget(file, target, runtimeBindings(typeKw, clause)));
    }
    let next = relative(dirname(fromOut), toOut).split(sep).join("/");
    if (!next.startsWith(".")) next = `./${next}`;
    return `${lead}${typeKw ?? ""}${clause}${quote}${next}${quote}`;
  });
  await Promise.all(checks);
  return rewritten;
}

/** Rewrites relative imports inside every `<script>` element of an `.astro` template body. */
async function rewriteScripts(body, file) {
  let outText = "";
  let cursor = 0;
  const lower = body.toLowerCase();
  while (cursor < body.length) {
    const open = lower.indexOf("<script", cursor);
    if (open === -1) break;
    const afterTag = body[open + 7];
    if (afterTag && !/[\s/>]/.test(afterTag)) {
      outText += body.slice(cursor, open + 7);
      cursor = open + 7;
      continue;
    }
    const openEnd = body.indexOf(">", open + 7);
    if (openEnd === -1) break;
    if (body[openEnd - 1] === "/") {
      outText += body.slice(cursor, openEnd + 1);
      cursor = openEnd + 1;
      continue;
    }
    let close = openEnd + 1;
    let closeEnd = -1;
    while (close < body.length) {
      close = lower.indexOf("</script", close);
      if (close === -1) break;
      const afterClose = body[close + 8];
      if (!afterClose || /[\s>]/.test(afterClose)) {
        closeEnd = body.indexOf(">", close + 8);
        break;
      }
      close += 8;
    }
    if (close === -1 || closeEnd === -1) break;
    outText += body.slice(cursor, openEnd + 1);
    outText += await rewriteCode(body.slice(openEnd + 1, close), file);
    outText += body.slice(close, closeEnd + 1);
    cursor = closeEnd + 1;
  }
  return outText + body.slice(cursor);
}

async function rewriteAstro(text, file) {
  const fm = text.match(frontmatterPattern);
  if (!fm) return rewriteScripts(text, file);
  const frontmatter = await rewriteCode(fm[2], file);
  const template = await rewriteScripts(text.slice(fm[0].length), file);
  return `${fm[1]}${frontmatter}${fm[3]}${template}`;
}

await rm(out, { recursive: true, force: true });
const files = await collectFiles(astroSource);
for (const file of files) {
  const text = await readFile(file, "utf8");
  const to = distPath(file);
  await mkdir(dirname(to), { recursive: true });
  if (file.endsWith(".ts")) {
    const { code } = await transformWithOxc(text, file, { target: "es2022" });
    await writeFile(to, await rewriteCode(code, file));
  } else if (file.endsWith(".astro")) {
    await writeFile(to, await rewriteAstro(text, file));
  } else {
    await writeFile(to, text);
  }
}

// The `.astro` components have no TypeScript declarations of their own: each is typed as an Astro component.
const names = [...(await readFile(join(astroSource, "index.ts"), "utf8")).matchAll(/export \{ default as (\w+) \}/g)].map(match => match[1]);
if (!names.length) throw new Error("no component exports found in src/astro/index.ts");
await writeFile(join(out, "index.d.ts"), `/** Strata's Astro components (\`@underglass/ui/astro\`); each takes its props as an attribute object. */
type StrataAstroComponent = (props: Record<string, any>) => any;
${names.map(name => `export declare const ${name}: StrataAstroComponent;`).join("\n")}
`);
console.log(`astro: ${files.length} files, ${names.length} components -> dist/astro`);
