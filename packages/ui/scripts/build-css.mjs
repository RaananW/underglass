/**
 * Writes the stylesheets and `dist/tokens.json` from the token source, after validating it against the design
 * language's invariants, and copies the scene schema to `dist/scene.schema.json` (`@underglass/ui/scene.schema.json`).
 * Any broken invariant fails the build. Runs from `npm run build` in this package.
 *
 * - `dist/css/tokens.css`: the token custom properties (`strata.tokens` layer) and the characters (`strata.theme` layer).
 * - `dist/css/components.css`: the Tier A components (`strata.components` layer).
 * - `dist/css/strata.css`: both; the token stylesheet declares the layer order first.
 */
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { transform } from "lightningcss";
import { segmentsFontFace, segmentsGhostUrl } from "../src/shared/segments.ts";
import { charactersToCss, layerOrder, strataTokens, tokensToCss, validateTokens } from "../src/tokens/index.ts";

/** Minifies a built stylesheet while preserving `@layer` ordering and CSS semantics. */
function minifyCss(filename, css) {
  const { code, warnings } = transform({ filename, code: Buffer.from(css), minify: true });
  if (warnings.length) {
    for (const warning of warnings) console.error(`strata css (${filename}): ${warning.message}`);
    process.exit(1);
  }
  return Buffer.from(code);
}

const issues = validateTokens(strataTokens);
if (issues.length) {
  for (const { path, message } of issues) console.error(`strata tokens: ${path}: ${message}`);
  process.exit(1);
}
const dist = new URL("../dist/", import.meta.url);
// The characters' blocks (`data-strata-character`) follow the tokens, in the theme layer.
const tokens = `${tokensToCss(strataTokens)}
${charactersToCss().replace(`${layerOrder}
`, "")}`;
// Every stylesheet declares the layer order first, so the layers rank the same whichever one loads first.
// The Display's `segments` face is drawn by Strata (`shared/segments.ts`) and embedded as a data URI: no font file ships and no third-party font is taken on.
const components = `${layerOrder}

${segmentsFontFace()}
${(await readFile(new URL("../src/css/components.css", import.meta.url), "utf8")).replace("__SEGMENTS_GHOST__", segmentsGhostUrl())}`;
await mkdir(new URL("css/", dist), { recursive: true });
await writeFile(new URL("css/tokens.css", dist), minifyCss("tokens.css", tokens));
await writeFile(new URL("css/components.css", dist), minifyCss("components.css", components));
await writeFile(new URL("css/strata.css", dist), minifyCss("strata.css", `${tokens}\n${components}`));
await writeFile(new URL("tokens.json", dist), `${JSON.stringify(strataTokens, null, 2)}\n`);
await copyFile(new URL("../src/tokens/strata-scene.schema.json", import.meta.url), new URL("scene.schema.json", dist));
console.log("strata tokens: valid; wrote minified dist/css/strata.css, tokens.css, components.css, dist/tokens.json and dist/scene.schema.json");
